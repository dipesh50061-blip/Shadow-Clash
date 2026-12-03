import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AdaptiveFighterAI } from './ai';
import { createFightingArena, PLAYABLE_ARENA_RADIUS } from './arena';
import { SoundEngine } from './audio';
import { CombatEventSystem } from './combatEvents';
import { createFighterRig, disposeFighterRig, FighterRig, updateFighterPose } from './fighters';
import {
  AttackKind,
  Difficulty,
  FighterHudState,
  FighterId,
  GameHudSnapshot,
  GamePhase,
  MatchComparisonRecord,
  MOVE_DATA,
  MoveType,
} from './types';
import { CombatVfxPool } from './vfx';

import type { CombatEvent } from './types';

// Pre-allocated math helpers for zero-GC render loop
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _midPoint = new THREE.Vector3();
const _dirVec = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

export interface MatchCompletionPayload {
  localMatchId: string;
  difficulty: Difficulty;
  events: CombatEvent[];
  adaptationLevel: number;
  aiDefensePct: number | null;
  aiBlockSuccessPct: number | null;
  aiDodgeSuccessPct: number | null;
  aiCounterSuccessPct: number | null;
  strategyChangesSummary: string;
}

export interface EngineCallbacks {
  onMatchStarted?: (difficulty: Difficulty) => void;
  onRoundCompleted?: (eventsSnapshot: CombatEvent[]) => void;
  onMatchCompleted?: (payload: MatchCompletionPayload) => void;
}

interface FighterRuntime {
  id: FighterId;
  rig: FighterRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facingYaw: number;
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  meter: number;
  specialCooldown: number;
  move: MoveType;
  moveTime: number;
  moveDuration: number;
  hitApplied: boolean;
  bufferedAttack: AttackKind | null;
  dodgeIframes: number;
  dodgeEvaded: boolean;
  wakeupInvulnTimer: number;
  knockdownGetupQueued: boolean;
  canCounterTimer: number;
  comboCount: number;
  comboDamage: number;
  lastMoveLabel: string;
  hitFlash: number;
  walkCycle: number;
  specialAura: number;
  isBlocking: boolean;
  blockHoldDuration: number;
}

export class ShadowClashEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private maxAnisotropy: number;

  private arena: ReturnType<typeof createFightingArena>;
  private vfx: CombatVfxPool;
  public sound: SoundEngine;
  private ai: AdaptiveFighterAI;

  private hero: FighterRuntime;
  private rival: FighterRuntime;

  private phase: GamePhase = 'menu';
  private difficulty: Difficulty = 'medium';
  private round = 1;
  private maxRounds = 3;
  private roundTimer = 99;
  private heroRoundsWon = 0;
  private rivalRoundsWon = 0;
  private winner: FighterId | 'draw' | null = null;
  private phaseTimer = 0;
  private calloutText = '';
  private calloutAccent: 'amber' | 'red' | 'cyan' | 'white' = 'amber';
  private calloutTimer = 0;

  private eventSystem = new CombatEventSystem();

  private matchHistory: MatchComparisonRecord[] = [];
  private lastAiStrategy = 'Ready';

  private clock = new THREE.Clock();
  private elapsed = 0;
  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private cameraShake = 0;
  private camCurrentPos = new THREE.Vector3(0, 2.8, 7.2);
  private camCurrentTarget = new THREE.Vector3(0, 1.1, 0);
  private camOrbitBias = 0;

  private keysHeld = new Set<string>();
  private virtualMove = { x: 0, z: 0 };
  private virtualBlock = false;

  private frameId = 0;
  private disposed = false;
  private hudThrottle = 0;
  private inputSuspended = false;
  private onHudUpdate: (snapshot: GameHudSnapshot) => void;
  private callbacks?: EngineCallbacks;
  private contextLost = false;
  private envMap: THREE.Texture | null = null;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: GameHudSnapshot) => void,
    callbacks?: EngineCallbacks
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.callbacks = callbacks;
    this.matchHistory = [];

    // Detect software WebGL (SwiftShader/llvmpipe/WARP) accurately
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.1, 180);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envMap;
    pmremGenerator.dispose();

    this.arena = createFightingArena(this.scene, this.maxAnisotropy, this.isSoftwareGl);
    this.vfx = new CombatVfxPool(this.scene);
    this.sound = new SoundEngine();
    this.ai = new AdaptiveFighterAI();

    const heroRig = createFighterRig('hero', this.maxAnisotropy);
    const rivalRig = createFighterRig('rival', this.maxAnisotropy);
    this.scene.add(heroRig.joints.root, rivalRig.joints.root);

    this.hero = this.createRuntime('hero', heroRig, -2.35, 0);
    this.rival = this.createRuntime('rival', rivalRig, 2.35, 0);
    this.syncTransforms();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.attachEvents();
    this.emitHud();
    this.tick();
  }

  public setMatchHistory(records: MatchComparisonRecord[]) {
    this.matchHistory = records.slice(0, 15);
    this.emitHud();
  }

  public replaceMatchHistoryEntry(localMatchId: string, verifiedRecord: MatchComparisonRecord) {
    const idx = this.matchHistory.findIndex((m) => m.matchId === localMatchId);
    if (idx >= 0) {
      this.matchHistory[idx] = verifiedRecord;
    } else {
      this.matchHistory = [verifiedRecord, ...this.matchHistory].slice(0, 15);
    }
    this.emitHud();
  }

  public clearMatchHistory() {
    this.matchHistory = [];
    this.emitHud();
  }

  private createRuntime(id: FighterId, rig: FighterRig, x: number, z: number): FighterRuntime {
    return {
      id,
      rig,
      x,
      y: 0,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      facingYaw: id === 'hero' ? Math.PI / 2 : -Math.PI / 2,
      health: 100,
      maxHealth: 100,
      stamina: 100,
      maxStamina: 100,
      meter: 25,
      specialCooldown: 0,
      move: 'idle',
      moveTime: 0,
      moveDuration: 0.5,
      hitApplied: false,
      bufferedAttack: null,
      dodgeIframes: 0,
      dodgeEvaded: false,
      wakeupInvulnTimer: 0,
      knockdownGetupQueued: false,
      canCounterTimer: 0,
      comboCount: 0,
      comboDamage: 0,
      lastMoveLabel: '',
      hitFlash: 0,
      walkCycle: 0,
      specialAura: 0,
      isBlocking: false,
      blockHoldDuration: 0,
    };
  }

  private attachEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = () => {
    this.contextLost = false;
  };

  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleBlur = () => {
    this.keysHeld.clear();
    this.virtualMove = { x: 0, z: 0 };
    this.virtualBlock = false;
  };

  public setInputSuspended(suspended: boolean) {
    this.inputSuspended = suspended;
    if (suspended) {
      this.keysHeld.clear();
      this.virtualMove = { x: 0, z: 0 };
      this.virtualBlock = false;
    }
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (
      this.inputSuspended ||
      (target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable))
    ) {
      return;
    }

    const code = e.code;
    if (
      ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;

    this.sound.unlock();

    if (code === 'Escape' || code === 'KeyP') {
      if (this.phase === 'fighting' || this.phase === 'round_intro') {
        this.pauseGame();
        return;
      } else if (this.phase === 'paused') {
        this.resumeGame();
        return;
      }
    }

    if (this.phase === 'menu' && (code === 'Enter' || code === 'Space')) {
      this.startMatch(this.difficulty);
      return;
    }

    this.keysHeld.add(code);

    if (this.phase !== 'fighting') return;

    if (code === 'Space') this.triggerPlayerAction('jump');
    else if (code === 'ShiftLeft' || code === 'ShiftRight') this.triggerPlayerAction('dodge');
    else if (code === 'KeyJ') this.triggerPlayerAction('light_punch');
    else if (code === 'KeyU') this.triggerPlayerAction('heavy_punch');
    else if (code === 'KeyL') this.triggerPlayerAction('left_kick');
    else if (code === 'KeyI') this.triggerPlayerAction('right_kick');
    else if (code === 'KeyG') this.triggerPlayerAction('grab');
    else if (code === 'KeyE') this.triggerPlayerAction('special');
    else if (code === 'KeyR') this.triggerPlayerAction('finisher');
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keysHeld.delete(e.code);
  };

  public setDifficulty(diff: Difficulty) {
    this.difficulty = diff;
    if (this.phase === 'menu') {
      this.ai.resetMatch(diff);
    }
    this.emitHud();
  }

  public setMuted(muted: boolean) {
    this.sound.setMuted(muted);
    this.emitHud();
  }

  public toggleMute() {
    this.sound.setMuted(!this.sound.isMuted());
    this.emitHud();
  }

  public setVirtualMove(x: number, z: number) {
    this.virtualMove.x = x;
    this.virtualMove.z = z;
  }

  public setVirtualBlock(held: boolean) {
    this.virtualBlock = held;
  }

  public startMatch(diff?: Difficulty) {
    if (diff) this.difficulty = diff;
    this.sound.unlock();
    this.round = 1;
    this.heroRoundsWon = 0;
    this.rivalRoundsWon = 0;
    this.winner = null;
    const nextNum = this.matchHistory.length > 0 ? this.matchHistory[0].matchNumber + 1 : 1;
    this.eventSystem.startNewMatch(nextNum);
    this.ai.resetMatch(this.difficulty);
    this.setupRound(1);
    this.sound.startMusic();
    this.callbacks?.onMatchStarted?.(this.difficulty);
  }

  public restartMatch() {
    this.startMatch(this.difficulty);
  }

  public returnToMenu() {
    this.phase = 'menu';
    this.sound.stopMusic();
    this.resetFighterForRound(this.hero, -2.35);
    this.resetFighterForRound(this.rival, 2.35);
    this.calloutText = '';
    this.emitHud();
  }

  public pauseGame() {
    if (this.phase === 'fighting' || this.phase === 'round_intro') {
      this.phase = 'paused';
      this.keysHeld.clear();
      this.emitHud();
    }
  }

  public resumeGame() {
    if (this.phase === 'paused') {
      this.phase = 'fighting';
      this.clock.getDelta();
      this.emitHud();
    }
  }

  private setupRound(roundNum: number) {
    this.round = roundNum;
    this.roundTimer = 99;
    this.hitstopTimer = 0;
    this.slowMoTimer = 0;
    this.cameraShake = 0;
    this.resetFighterForRound(this.hero, -2.35);
    this.resetFighterForRound(this.rival, 2.35);
    this.eventSystem.resetFighterCombo('hero');
    this.eventSystem.resetFighterCombo('rival');
    this.ai.resetRound(); // Preserves accumulated match memory across rounds!
    this.sound.setRoundIntensity(roundNum);

    this.phase = 'round_intro';
    this.phaseTimer = 1.65;
    this.setCallout(`ROUND ${roundNum}`, 'amber', 1.1);
    this.sound.playGong();
    this.emitHud();
  }

  private resetFighterForRound(f: FighterRuntime, xPos: number) {
    f.x = xPos;
    f.y = 0;
    f.z = 0;
    f.vx = 0;
    f.vy = 0;
    f.vz = 0;
    f.facingYaw = f.id === 'hero' ? Math.PI / 2 : -Math.PI / 2;
    f.health = f.maxHealth;
    f.stamina = f.maxStamina;
    f.meter = Math.max(f.meter, 25);
    f.specialCooldown = 0;
    f.move = 'idle';
    f.moveTime = 0;
    f.moveDuration = 0.4;
    f.hitApplied = false;
    f.bufferedAttack = null;
    f.dodgeIframes = 0;
    f.dodgeEvaded = false;
    f.wakeupInvulnTimer = 0;
    f.knockdownGetupQueued = false;
    f.canCounterTimer = 0;
    f.comboCount = 0;
    f.comboDamage = 0;
    f.hitFlash = 0;
    f.specialAura = 0;
    f.isBlocking = false;
    f.blockHoldDuration = 0;
  }

  private setCallout(text: string, accent: 'amber' | 'red' | 'cyan' | 'white', duration = 1.0) {
    this.calloutText = text;
    this.calloutAccent = accent;
    this.calloutTimer = duration;
  }

  public triggerPlayerAction(action: 'jump' | 'dodge' | 'block' | AttackKind) {
    this.sound.unlock();
    if (this.phase !== 'fighting') return;

    if (action === 'block') {
      this.virtualBlock = true;
      window.setTimeout(() => {
        this.virtualBlock = false;
      }, 360);
      return;
    }

    this.executeFighterAction(this.hero, this.rival, action);
  }

  private isBusyNonCombo(f: FighterRuntime): boolean {
    return (
      f.move === 'hitstun' ||
      f.move === 'blockstun' ||
      f.move === 'knockdown' ||
      f.move === 'getup' ||
      f.move === 'victory' ||
      f.move === 'dodge'
    );
  }

  private isAttackMove(m: MoveType): m is AttackKind {
    return m in MOVE_DATA;
  }

  private executeFighterAction(
    actor: FighterRuntime,
    target: FighterRuntime,
    action: 'jump' | 'dodge' | AttackKind
  ) {
    // Allow responsive dodge out of blockstun or late attack recovery
    const canDodgeCancel =
      action === 'dodge' &&
      (actor.move === 'blockstun' ||
        (this.isAttackMove(actor.move) &&
          actor.moveTime >=
            MOVE_DATA[actor.move].startup +
              MOVE_DATA[actor.move].active +
              MOVE_DATA[actor.move].recovery * 0.42));

    if (this.isBusyNonCombo(actor) && !canDodgeCancel) return;

    // Jump
    if (action === 'jump') {
      if (actor.y <= 0.02 && !this.isAttackMove(actor.move)) {
        actor.vy = 7.4;
        actor.y = 0.03;
        actor.move = 'jump';
        actor.moveTime = 0;
        actor.moveDuration = 0.7;
        this.vfx.spawnDustPuff(actor.x, actor.z, 7);
        this.sound.playWhoosh(false);
      }
      return;
    }

    // Dodge / Sidestep with responsive timing & i-frames
    if (action === 'dodge') {
      if (actor.y <= 0.05 && actor.stamina >= 13 && actor.move !== 'dodge') {
        if (this.isAttackMove(actor.move) && !actor.hitApplied) {
          actor.hitApplied = true;
          this.eventSystem.recordAttackMissed(
            this.round,
            this.elapsed,
            actor.id,
            target.id,
            actor.move
          );
          if (actor.id === 'hero') {
            this.ai.recordPlayerAttackOutcome('whiffed');
          }
        }
        actor.stamina -= 13;
        actor.move = 'dodge';
        actor.moveTime = 0;
        actor.moveDuration = 0.34;
        actor.dodgeIframes = 0.3;
        actor.dodgeEvaded = false;
        actor.isBlocking = false;
        actor.blockHoldDuration = 0;
        actor.bufferedAttack = null;

        const toTargetX = target.x - actor.x;
        const toTargetZ = target.z - actor.z;
        const dist = Math.hypot(toTargetX, toTargetZ) || 1;
        const nx = toTargetX / dist;
        const nz = toTargetZ / dist;
        const side = Math.random() > 0.5 ? 1 : -1;
        actor.vx = (-nz * side * 0.78 - nx * 0.46) * 9.8;
        actor.vz = (nx * side * 0.78 - nz * 0.46) * 9.8;

        if (this.isAttackMove(target.move) && dist < 3.1) {
          actor.canCounterTimer = 0.65;
        }
        this.vfx.spawnDustPuff(actor.x, actor.z, 9);
        this.sound.playDodge();
      }
      return;
    }

    // Air kick if airborne
    let resolvedAttack: AttackKind = action;
    if (
      actor.y > 0.25 &&
      (action === 'left_kick' || action === 'right_kick' || action === 'light_punch')
    ) {
      resolvedAttack = 'jump_kick';
    }

    // Upgrade to Counter Strike if counter window is open
    if (
      actor.canCounterTimer > 0 &&
      resolvedAttack !== 'special' &&
      resolvedAttack !== 'finisher' &&
      resolvedAttack !== 'grab' &&
      !this.isAttackMove(actor.move)
    ) {
      resolvedAttack = 'counter';
      actor.canCounterTimer = 0;
      if (actor.id === 'hero') {
        this.setCallout('COUNTER!', 'cyan', 0.75);
      }
    }

    // Special & Finisher meter + cooldown checks
    if (resolvedAttack === 'special') {
      if (actor.meter < 45 || actor.specialCooldown > 0) return;
      actor.meter -= 45;
      actor.specialCooldown = 5.0;
      actor.specialAura = 1.0;
      this.sound.playSpecialCue();
      if (actor.id === 'hero') this.setCallout('TEMPEST FLURRY!', 'cyan', 0.85);
    } else if (resolvedAttack === 'finisher') {
      const canFinish = actor.meter >= 85 || (target.health <= 30 && actor.meter >= 50);
      if (!canFinish) return;
      actor.meter = Math.max(0, actor.meter - 85);
      actor.specialAura = 1.2;
      this.sound.playSpecialCue();
      this.slowMoTimer = 0.65;
      if (actor.id === 'hero') this.setCallout('SHADOW DRAGON FINISHER!', 'amber', 1.15);
    }

    const frame = MOVE_DATA[resolvedAttack];
    if (actor.stamina < frame.staminaCost * 0.5) return;

    // Combo buffering (including automatic Cyclone Combo Finisher when chaining 2+ hits)
    if (this.isAttackMove(actor.move)) {
      const curFrame = MOVE_DATA[actor.move];
      const nextAllowed = curFrame.nextCombo ?? [];
      if (resolvedAttack === 'light_punch' && actor.move === 'light_punch') {
        resolvedAttack = 'light_punch_2';
      } else if (
        actor.comboCount >= 2 &&
        (resolvedAttack === 'heavy_punch' || resolvedAttack === 'right_kick') &&
        nextAllowed.includes('combo_finisher')
      ) {
        resolvedAttack = 'combo_finisher';
      }
      if (nextAllowed.includes(resolvedAttack)) {
        actor.bufferedAttack = resolvedAttack;
      }
      return;
    }

    this.startAttack(actor, target, resolvedAttack);
  }

  private startAttack(actor: FighterRuntime, target: FighterRuntime, atk: AttackKind) {
    const frame = MOVE_DATA[atk];
    actor.stamina = Math.max(0, actor.stamina - frame.staminaCost);
    actor.move = atk;
    actor.moveTime = 0;
    actor.moveDuration = frame.startup + frame.active + frame.recovery;
    actor.hitApplied = false;
    actor.bufferedAttack = null;
    actor.isBlocking = false;
    actor.blockHoldDuration = 0;
    actor.lastMoveLabel = frame.label;

    const dx = target.x - actor.x;
    const dz = target.z - actor.z;
    const dist = Math.hypot(dx, dz) || 1;
    actor.facingYaw = Math.atan2(dx, dz);
    actor.vx = (dx / dist) * frame.lungeSpeed;
    actor.vz = (dz / dist) * frame.lungeSpeed;

    if (atk === 'finisher') {
      actor.vy = 3.2;
    }

    this.eventSystem.recordAttackStarted(this.round, this.elapsed, actor.id, target.id, atk);
    this.sound.playWhoosh(frame.isHeavy);
  }

  private checkAttackHit(attacker: FighterRuntime, defender: FighterRuntime) {
    if (
      !this.isAttackMove(attacker.move) ||
      attacker.hitApplied ||
      !this.eventSystem.hasPendingAttack(attacker.id)
    ) {
      return;
    }
    const frame = MOVE_DATA[attacker.move];
    if (attacker.moveTime < frame.startup || attacker.moveTime > frame.startup + frame.active) {
      return;
    }

    if (
      defender.wakeupInvulnTimer > 0 ||
      defender.move === 'knockdown' ||
      defender.move === 'getup'
    ) {
      return;
    }

    const dx = defender.x - attacker.x;
    const dz = defender.z - attacker.z;
    const dist = Math.hypot(dx, dz);
    if (dist > frame.range) return;

    // Height check: jumping over low kicks
    if (frame.height === 'low' && defender.y > 0.45) return;

    // Facing angle check
    const fwdX = Math.sin(attacker.facingYaw);
    const fwdZ = Math.cos(attacker.facingYaw);
    const dirX = dist > 0.001 ? dx / dist : fwdX;
    const dirZ = dist > 0.001 ? dz / dist : fwdZ;
    const dot = fwdX * dirX + fwdZ * dirZ;
    if (dot < Math.cos(frame.hitAngle)) return;

    // Dodge invulnerability frames
    if (defender.dodgeIframes > 0) {
      attacker.hitApplied = true;
      if (!defender.dodgeEvaded) {
        defender.dodgeEvaded = true;
        this.eventSystem.recordDodgeSuccess(
          this.round,
          this.elapsed,
          attacker.id,
          defender.id,
          attacker.move
        );
      } else {
        this.eventSystem.recordAttackMissed(
          this.round,
          this.elapsed,
          attacker.id,
          defender.id,
          attacker.move
        );
      }

      if (attacker.id === 'hero') {
        this.ai.recordPlayerAttackOutcome('dodged');
        this.ai.recordDefenseOutcome('dodge', true);
      } else {
        if (attacker.move === 'counter') this.ai.recordCounterOutcome(false);
        else if (attacker.move === 'grab') this.ai.resolveDecisionOutcome('grab', false);
        else this.ai.resolveDecisionOutcome('attack', false);
        this.setCallout('EVADED!', 'cyan', 0.55);
      }
      return;
    }

    attacker.hitApplied = true;

    const hitX = (attacker.x + defender.x) * 0.5;
    const hitY = Math.max(0.55, defender.y + (frame.height === 'low' ? 0.45 : 1.28));
    const hitZ = (attacker.z + defender.z) * 0.5;

    // Check active block (Grabs break blocks!)
    const blocked =
      !frame.breaksBlock &&
      defender.isBlocking &&
      defender.move !== 'hitstun' &&
      !this.isAttackMove(defender.move);

    if (blocked) {
      if (attacker.id === 'hero') {
        this.ai.recordPlayerAttackOutcome('blocked');
        this.ai.recordDefenseOutcome('block', true);
      } else {
        if (attacker.move === 'counter') this.ai.recordCounterOutcome(false);
        else if (attacker.move === 'grab') this.ai.resolveDecisionOutcome('grab', false);
        else this.ai.resolveDecisionOutcome('attack', false);
      }

      const isPerfectBlock = defender.blockHoldDuration <= 0.2;
      if (isPerfectBlock) {
        defender.move = 'blockstun';
        defender.moveTime = 0;
        defender.moveDuration = Math.max(0.1, frame.blockstun - 0.04);
        defender.canCounterTimer = 0.8;
        defender.vx = dirX * frame.knockback * 0.35;
        defender.vz = dirZ * frame.knockback * 0.35;
        defender.meter = Math.min(100, defender.meter + 16);
        attacker.moveDuration += 0.14;

        this.eventSystem.recordBlockSuccess(
          this.round,
          this.elapsed,
          attacker.id,
          defender.id,
          true,
          0,
          attacker.move
        );

        if (defender.id === 'hero') {
          this.setCallout('PERFECT BLOCK!', 'cyan', 0.75);
        }

        this.vfx.spawnHitSparks(hitX, hitY, hitZ, true, true);
        this.sound.playPerfectBlock();
        this.hitstopTimer = 0.045;
        this.cameraShake = Math.max(this.cameraShake, 0.12);
        return;
      }

      const actualChip = Number(
        Math.min(frame.chipDamage, Math.max(0, defender.health - 1)).toFixed(1)
      );
      defender.health = Math.max(1, Number((defender.health - actualChip).toFixed(1)));
      defender.stamina = Math.max(0, defender.stamina - 8);
      defender.move = 'blockstun';
      defender.moveTime = 0;
      defender.moveDuration = frame.blockstun;
      defender.canCounterTimer = 0.55;
      defender.vx = dirX * frame.knockback * 0.55;
      defender.vz = dirZ * frame.knockback * 0.55;

      attacker.meter = Math.min(100, attacker.meter + frame.meterGain * 0.4);
      defender.meter = Math.min(100, defender.meter + 8);

      this.eventSystem.recordBlockSuccess(
        this.round,
        this.elapsed,
        attacker.id,
        defender.id,
        false,
        actualChip,
        attacker.move
      );

      this.vfx.spawnHitSparks(hitX, hitY, hitZ, false, true);
      this.sound.playBlock();
      this.hitstopTimer = 0.028;
      this.cameraShake = Math.max(this.cameraShake, 0.08);
      return;
    }

    // Clean Hit!
    if (defender.move === 'dodge' && !defender.dodgeEvaded) {
      defender.dodgeEvaded = true;
      this.eventSystem.recordDodgeFailed(
        this.round,
        this.elapsed,
        attacker.id,
        defender.id,
        attacker.move
      );
      if (defender.id === 'rival') {
        this.ai.recordDefenseOutcome('dodge', false);
      }
    }

    if (this.isAttackMove(defender.move) && !defender.hitApplied) {
      defender.hitApplied = true;
      this.eventSystem.recordAttackMissed(
        this.round,
        this.elapsed,
        defender.id,
        attacker.id,
        defender.move
      );
      if (defender.id === 'hero') {
        this.ai.recordPlayerAttackOutcome('whiffed');
      } else {
        if (defender.move === 'counter') this.ai.recordCounterOutcome(false);
        else if (defender.move === 'grab') this.ai.resolveDecisionOutcome('grab', false);
        else if (defender.move === 'light_punch') this.ai.resolveDecisionOutcome('interrupt', false);
        else this.ai.resolveDecisionOutcome('attack', false);
      }
    }

    // Detect Punish Attack (landing during opponent's recovery frames)
    const isPunish =
      this.isAttackMove(defender.move) &&
      defender.moveTime >
        MOVE_DATA[defender.move].startup + MOVE_DATA[defender.move].active;

    const brokeGuard = Boolean(frame.breaksBlock && defender.isBlocking);

    if (attacker.id === 'hero') {
      this.ai.recordPlayerAttackOutcome('hit');
      if (brokeGuard) {
        this.ai.recordDefenseOutcome('guard_broken', false);
      } else {
        const failedPendingBlock = this.ai.resolveDecisionOutcome('block', false);
        if (failedPendingBlock) {
          this.eventSystem.recordBlockFailed(
            this.round,
            this.elapsed,
            attacker.id,
            defender.id,
            attacker.move,
            'hit_through_attempt'
          );
        }
        this.ai.resolveDecisionOutcome('dodge', false);
      }
    } else {
      if (attacker.move === 'counter') this.ai.recordCounterOutcome(true);
      else if (attacker.move === 'grab') this.ai.resolveDecisionOutcome('grab', true);
      else if (attacker.move === 'light_punch') this.ai.resolveDecisionOutcome('interrupt', true);
      this.ai.resolveDecisionOutcome('attack', true);
    }

    const activeAttackerCombo = this.eventSystem.getActiveCombo(attacker.id).hits;
    const comboMult = activeAttackerCombo >= 3 ? 0.92 : 1.0;
    const punishMult = isPunish ? 1.25 : 1.0;
    const dmg = Math.round(frame.damage * comboMult * punishMult);

    defender.health = Math.max(0, defender.health - dmg);
    defender.hitFlash = 1.0;
    defender.vx = dirX * frame.knockback;
    defender.vz = dirZ * frame.knockback;
    defender.bufferedAttack = null;
    defender.isBlocking = false;
    defender.blockHoldDuration = 0;

    attacker.meter = Math.min(100, attacker.meter + frame.meterGain);
    defender.meter = Math.min(100, defender.meter + 6);

    const hitRes = this.eventSystem.recordCleanHit({
      round: this.round,
      timestamp: this.elapsed,
      attackerId: attacker.id,
      defenderId: defender.id,
      attackType: attacker.move,
      damage: dmg,
      isPunish,
      brokeGuard,
    });
    attacker.comboCount = hitRes.comboCount;
    attacker.comboDamage = hitRes.comboDamage;
    defender.comboCount = 0;
    defender.comboDamage = 0;

    if (attacker.id === 'hero') {
      if (attacker.move === 'grab') {
        this.setCallout(brokeGuard ? 'GUARD BREAK THROW!' : 'SHOULDER THROW!', 'amber', 0.8);
      } else if (isPunish) {
        if (attacker.move !== 'finisher') {
          this.setCallout('PUNISH!', 'amber', 0.72);
        }
      } else if (attacker.move === 'combo_finisher') {
        this.setCallout('CYCLONE FINISHER!', 'amber', 0.82);
      }
    }

    this.vfx.spawnHitSparks(hitX, hitY, hitZ, frame.isHeavy, false);
    this.sound.playHit(
      attacker.move === 'finisher' || attacker.move === 'combo_finisher'
        ? 'finisher'
        : frame.isHeavy
        ? 'heavy'
        : attacker.move.includes('kick')
        ? 'kick'
        : 'punch'
    );

    this.hitstopTimer = frame.hitstop;
    this.cameraShake = Math.max(
      this.cameraShake,
      attacker.move === 'finisher' ? 0.42 : frame.isHeavy ? 0.24 : 0.1
    );

    if (defender.health <= 0) {
      defender.move = 'knockdown';
      defender.moveTime = 0;
      defender.moveDuration = 1.8;
      defender.knockdownGetupQueued = false;
      this.slowMoTimer = 1.05;
      this.handleRoundFinish(attacker.id);
    } else if (frame.causesKnockdown) {
      defender.move = 'knockdown';
      defender.moveTime = 0;
      defender.moveDuration = 0.68;
      defender.knockdownGetupQueued = true;
    } else {
      defender.move = 'hitstun';
      defender.moveTime = 0;
      defender.moveDuration = frame.hitstun;
    }
  }

  private handleRoundFinish(roundWinner: FighterId | 'draw') {
    if (this.phase !== 'fighting') return;

    this.eventSystem.completeRound(this.round, this.elapsed, roundWinner);

    if (roundWinner === 'hero') {
      this.heroRoundsWon++;
      this.hero.move = 'victory';
      this.hero.moveTime = 0;
      this.hero.moveDuration = 2.0;
      this.setCallout('K.O.!', 'amber', 2.0);
    } else if (roundWinner === 'rival') {
      this.rivalRoundsWon++;
      this.rival.move = 'victory';
      this.rival.moveTime = 0;
      this.rival.moveDuration = 2.0;
      this.setCallout('DEFEATED', 'red', 2.0);
    } else {
      this.setCallout('TIME OVER', 'white', 2.0);
    }

    this.sound.playGong();

    if (this.heroRoundsWon >= 2 || this.rivalRoundsWon >= 2 || this.round >= this.maxRounds) {
      this.phase = 'match_over';
      this.phaseTimer = 2.4;
      this.winner =
        this.heroRoundsWon > this.rivalRoundsWon
          ? 'hero'
          : this.rivalRoundsWon > this.heroRoundsWon
          ? 'rival'
          : 'draw';

      // Record completed match in persistent cross-match history using authoritative CombatEventSystem
      const statsSnap = this.eventSystem.computeFighterStats('hero');
      const telemetry = this.ai.getTelemetry(this.round, this.eventSystem);
      const validation = this.eventSystem.validateMatch();
      const roundSummaries = this.eventSystem.getRoundSummaries();
      const nextNum =
        this.matchHistory.length > 0 ? this.matchHistory[0].matchNumber + 1 : 1;
      const entry: MatchComparisonRecord = {
        matchId: this.eventSystem.getMatchId(),
        matchNumber: nextNum,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        difficulty: this.difficulty,
        winner: this.winner,
        score: `${this.heroRoundsWon} - ${this.rivalRoundsWon}`,
        adaptationLevel: telemetry.adaptationLevel,
        playerAccuracyPct: statsSnap.accuracyPct,
        playerSuccessRatePct: telemetry.playerSuccessRatePct,
        aiDefensePct: telemetry.aiDefenseCombinedPct,
        aiBlockSuccessPct: telemetry.aiBlockSuccessPct,
        aiDodgeSuccessPct: telemetry.aiDodgeSuccessPct,
        aiCounterSuccessPct: telemetry.aiCounterSuccessPct,
        mostCommonPlayerAttack: telemetry.mostCommonPlayerAttack,
        strategyChangesSummary: this.ai.getStrategyEvolutionSummary(),
        damageDealt: statsSnap.damageDealt,
        maxCombo: statsSnap.maxCombo,
        hitsLanded: statsSnap.hitsLanded,
        attacksAttempted: statsSnap.attacksAttempted,
        validationPassed: validation.passed,
        roundSummaries,
      };
      this.matchHistory = [entry, ...this.matchHistory].slice(0, 15);
      this.callbacks?.onMatchCompleted?.({
        localMatchId: entry.matchId,
        difficulty: this.difficulty,
        events: this.eventSystem.getAllEvents(),
        adaptationLevel: telemetry.adaptationLevel,
        aiDefensePct: telemetry.aiDefenseCombinedPct,
        aiBlockSuccessPct: telemetry.aiBlockSuccessPct,
        aiDodgeSuccessPct: telemetry.aiDodgeSuccessPct,
        aiCounterSuccessPct: telemetry.aiCounterSuccessPct,
        strategyChangesSummary: entry.strategyChangesSummary,
      });

      this.sound.playResult(this.winner === 'hero');
    } else {
      this.phase = 'round_over';
      this.phaseTimer = 2.5;
      this.callbacks?.onRoundCompleted?.(this.eventSystem.getAllEvents());
    }
    this.emitHud();
  }

  private updateFighterPhysics(
    f: FighterRuntime,
    other: FighterRuntime,
    moveX: number,
    moveZ: number,
    wantBlock: boolean,
    dt: number
  ) {
    f.hitFlash = Math.max(0, f.hitFlash - dt * 5.2);
    f.specialAura = Math.max(0, f.specialAura - dt * 1.3);
    f.dodgeIframes = Math.max(0, f.dodgeIframes - dt);
    f.wakeupInvulnTimer = Math.max(0, f.wakeupInvulnTimer - dt);
    f.canCounterTimer = Math.max(0, f.canCounterTimer - dt);
    f.specialCooldown = Math.max(0, f.specialCooldown - dt);

    const activeCombo = this.eventSystem.getActiveCombo(f.id);
    f.comboCount = activeCombo.hits;
    f.comboDamage = activeCombo.damage;

    // Stamina regeneration when not attacking/blocking/dodging
    if (!this.isAttackMove(f.move) && f.move !== 'dodge') {
      const regen = f.isBlocking ? 8 : 22;
      f.stamina = Math.min(f.maxStamina, f.stamina + regen * dt);
    }

    f.moveTime += dt;

    if (this.isAttackMove(f.move)) {
      const frame = MOVE_DATA[f.move];
      if (f.bufferedAttack && f.moveTime >= frame.startup + frame.active * 0.85) {
        if (!f.hitApplied) {
          f.hitApplied = true;
          this.eventSystem.recordAttackMissed(this.round, this.elapsed, f.id, other.id, f.move);
          if (f.id === 'hero') {
            this.ai.recordPlayerAttackOutcome('whiffed');
          }
        }
        const next = f.bufferedAttack;
        this.startAttack(f, other, next);
      } else if (f.moveTime >= f.moveDuration) {
        if (!f.hitApplied) {
          f.hitApplied = true;
          if (f.id === 'hero') {
            this.eventSystem.recordAttackMissed(this.round, this.elapsed, 'hero', 'rival', f.move);
            this.ai.recordPlayerAttackOutcome('whiffed');
          } else {
            if (other.move === 'dodge' && !other.dodgeEvaded) {
              other.dodgeEvaded = true;
              this.eventSystem.recordDodgeSuccess(
                this.round,
                this.elapsed,
                'rival',
                'hero',
                f.move
              );
              this.setCallout('EVADED!', 'cyan', 0.55);
            } else {
              this.eventSystem.recordAttackMissed(
                this.round,
                this.elapsed,
                'rival',
                'hero',
                f.move
              );
            }
            if (f.move === 'counter') this.ai.recordCounterOutcome(false);
            else if (f.move === 'grab') this.ai.resolveDecisionOutcome('grab', false);
            else if (f.move === 'light_punch') this.ai.resolveDecisionOutcome('interrupt', false);
            else this.ai.resolveDecisionOutcome('attack', false);
          }
        }
        f.move = 'idle';
        f.moveTime = 0;
        f.moveDuration = 0.4;
      }
    } else if (f.move === 'knockdown' && f.knockdownGetupQueued && f.moveTime >= f.moveDuration) {
      f.knockdownGetupQueued = false;
      f.move = 'getup';
      f.moveTime = 0;
      f.moveDuration = 0.45;
      f.wakeupInvulnTimer = 0.55;
    } else if (
      (f.move === 'hitstun' || f.move === 'blockstun' || f.move === 'dodge' || f.move === 'getup') &&
      f.moveTime >= f.moveDuration
    ) {
      f.move = 'idle';
      f.moveTime = 0;
      f.moveDuration = 0.4;
    }

    // Responsive blocking: allow canceling late attack recovery straight into guard
    const inLateRecovery =
      this.isAttackMove(f.move) &&
      f.moveTime >=
        MOVE_DATA[f.move].startup +
          MOVE_DATA[f.move].active +
          MOVE_DATA[f.move].recovery * 0.52;

    const freeToMove =
      f.move === 'idle' ||
      f.move === 'walk' ||
      f.move === 'block' ||
      f.move === 'jump' ||
      (wantBlock && inLateRecovery);

    if (freeToMove) {
      const dx = other.x - f.x;
      const dz = other.z - f.z;
      const targetYaw = Math.atan2(dx, dz);
      let diff = targetYaw - f.facingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      f.facingYaw += diff * (1 - Math.exp(-16 * dt));

      if (wantBlock && f.y <= 0.05) {
        if (!f.isBlocking) {
          f.blockHoldDuration = 0;
        } else {
          f.blockHoldDuration += dt;
        }
        f.isBlocking = true;
        f.move = 'block';
        f.vx *= Math.exp(-16 * dt);
        f.vz *= Math.exp(-16 * dt);
      } else {
        f.isBlocking = false;
        f.blockHoldDuration = 0;
        const mag = Math.hypot(moveX, moveZ);
        if (mag > 0.05) {
          const speed = 4.6;
          const nx = moveX / Math.max(1, mag);
          const nz = moveZ / Math.max(1, mag);
          f.vx = THREE.MathUtils.damp(f.vx, nx * speed, 18, dt);
          f.vz = THREE.MathUtils.damp(f.vz, nz * speed, 18, dt);
          if (f.y <= 0.05) {
            f.move = 'walk';
            f.walkCycle += dt * 12.2;
          }
        } else {
          f.vx = THREE.MathUtils.damp(f.vx, 0, 18, dt);
          f.vz = THREE.MathUtils.damp(f.vz, 0, 18, dt);
          if (f.y <= 0.05) {
            f.move = 'idle';
          }
        }
      }
    } else {
      f.isBlocking = false;
      f.blockHoldDuration = 0;
      f.vx *= Math.exp(-8.5 * dt);
      f.vz *= Math.exp(-8.5 * dt);
    }

    f.x += f.vx * dt;
    f.z += f.vz * dt;

    if (f.y > 0 || f.vy > 0) {
      f.vy -= 21.5 * dt;
      f.y += f.vy * dt;
      if (f.y <= 0) {
        f.y = 0;
        f.vy = 0;
        this.vfx.spawnDustPuff(f.x, f.z, 6);
        if (f.move === 'jump' || f.move === 'jump_kick') {
          f.move = 'idle';
          f.moveTime = 0;
        }
      }
    }

    const r = Math.hypot(f.x, f.z);
    if (r > PLAYABLE_ARENA_RADIUS) {
      const scale = PLAYABLE_ARENA_RADIUS / r;
      f.x *= scale;
      f.z *= scale;
    }
  }

  private resolvePushboxSeparation() {
    const dx = this.rival.x - this.hero.x;
    const dz = this.rival.z - this.hero.z;
    const dist = Math.hypot(dx, dz);
    const minDist = 0.88;
    if (dist < minDist) {
      const nx = dist > 0.001 ? dx / dist : 1;
      const nz = dist > 0.001 ? dz / dist : 0;
      const overlap = (minDist - dist) * 0.5;
      this.hero.x -= nx * overlap;
      this.hero.z -= nz * overlap;
      this.rival.x += nx * overlap;
      this.rival.z += nz * overlap;
    }
  }

  private readPlayerInput(): { worldX: number; worldZ: number; block: boolean } {
    let rawX = this.virtualMove.x;
    let rawZ = this.virtualMove.z;

    if (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft')) rawX -= 1;
    if (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight')) rawX += 1;
    if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) rawZ += 1;
    if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) rawZ -= 1;

    const block = this.virtualBlock || this.keysHeld.has('KeyK');

    this.camera.getWorldDirection(_camFwd);
    _camFwd.y = 0;
    if (_camFwd.lengthSq() < 0.001) _camFwd.set(0, 0, -1);
    _camFwd.normalize();
    _camRight.crossVectors(_camFwd, _worldUp).normalize();

    const worldX = _camRight.x * rawX + _camFwd.x * rawZ;
    const worldZ = _camRight.z * rawX + _camFwd.z * rawZ;
    return { worldX, worldZ, block };
  }

  private updateCamera(dt: number) {
    if (this.phase === 'menu') {
      const angle = this.elapsed * 0.24;
      _camDesired.set(Math.sin(angle) * 6.4, 2.35, Math.cos(angle) * 6.4);
      _camTarget.set(0, 1.15, 0);
      this.camCurrentPos.lerp(_camDesired, 1 - Math.exp(-3.5 * dt));
      this.camCurrentTarget.lerp(_camTarget, 1 - Math.exp(-4.5 * dt));
      this.camera.position.copy(this.camCurrentPos);
      this.camera.lookAt(this.camCurrentTarget);
      return;
    }

    _midPoint.set(
      (this.hero.x + this.rival.x) * 0.5,
      1.05 + Math.max(this.hero.y, this.rival.y) * 0.35,
      (this.hero.z + this.rival.z) * 0.5
    );

    _dirVec.set(this.rival.x - this.hero.x, 0, this.rival.z - this.hero.z);
    const sep = Math.max(_dirVec.length(), 1.1);
    _dirVec.normalize();

    const perpX = -_dirVec.z;
    const perpZ = _dirVec.x;

    const curSide =
      (this.camCurrentPos.x - _midPoint.x) * perpX +
      (this.camCurrentPos.z - _midPoint.z) * perpZ;
    const sign = curSide >= 0 ? 1 : -1;

    const isFinisher =
      this.hero.move === 'finisher' ||
      this.rival.move === 'finisher' ||
      this.hero.move === 'special' ||
      this.rival.move === 'special' ||
      this.hero.move === 'combo_finisher' ||
      this.rival.move === 'combo_finisher';

    const dist = isFinisher
      ? THREE.MathUtils.clamp(3.8 + sep * 0.5, 4.2, 6.2)
      : THREE.MathUtils.clamp(4.4 + sep * 0.72, 4.8, 8.6);
    const height = isFinisher ? 1.85 : 2.25 + sep * 0.14;

    this.camOrbitBias = THREE.MathUtils.damp(
      this.camOrbitBias,
      isFinisher ? 0.32 : 0.12,
      4,
      dt
    );

    _camDesired.set(
      _midPoint.x + (perpX * sign - _dirVec.x * this.camOrbitBias) * dist,
      height,
      _midPoint.z + (perpZ * sign - _dirVec.z * this.camOrbitBias) * dist
    );

    this.camCurrentPos.lerp(_camDesired, 1 - Math.exp(-5.5 * dt));
    this.camCurrentTarget.lerp(_midPoint, 1 - Math.exp(-8.5 * dt));

    this.camera.position.copy(this.camCurrentPos);

    if (this.cameraShake > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake * 0.8;
      this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 14, dt);
    } else {
      this.cameraShake = 0;
    }

    this.camera.lookAt(this.camCurrentTarget);
  }

  private syncTransforms() {
    this.hero.rig.joints.root.position.set(this.hero.x, this.hero.y, this.hero.z);
    this.hero.rig.joints.root.rotation.y = this.hero.facingYaw;
    this.hero.rig.joints.contactShadow.position.y = -this.hero.y + 0.015;
    this.hero.rig.joints.contactShadow.scale.setScalar(Math.max(0.5, 1 - this.hero.y * 0.22));

    this.rival.rig.joints.root.position.set(this.rival.x, this.rival.y, this.rival.z);
    this.rival.rig.joints.root.rotation.y = this.rival.facingYaw;
    this.rival.rig.joints.contactShadow.position.y = -this.rival.y + 0.015;
    this.rival.rig.joints.contactShadow.scale.setScalar(Math.max(0.5, 1 - this.rival.y * 0.22));
  }

  private stepSimulation(rawDt: number) {
    const dt = Math.min(rawDt, 0.05);
    if (this.phase === 'paused') return;

    this.elapsed += dt;
    this.arena.update(this.elapsed);

    if (this.calloutTimer > 0) {
      this.calloutTimer -= dt;
      if (this.calloutTimer <= 0) {
        this.calloutText = '';
      }
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateCamera(dt * 0.35);
      return;
    }

    let simDt = dt;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= dt;
      simDt = dt * 0.32;
    }

    if (this.phase === 'round_intro') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0.45 && this.calloutText !== 'FIGHT!') {
        this.setCallout('FIGHT!', 'cyan', 0.65);
      }
      if (this.phaseTimer <= 0) {
        this.phase = 'fighting';
      }
    } else if (this.phase === 'fighting') {
      this.roundTimer = Math.max(0, this.roundTimer - simDt);
      if (this.roundTimer <= 0) {
        const heroPct = this.hero.health / this.hero.maxHealth;
        const rivalPct = this.rival.health / this.rival.maxHealth;
        this.handleRoundFinish(
          heroPct > rivalPct ? 'hero' : rivalPct > heroPct ? 'rival' : 'draw'
        );
      } else {
        this.eventSystem.tickComboTimers(simDt);
        const pInput = this.readPlayerInput();
        this.updateFighterPhysics(
          this.hero,
          this.rival,
          pInput.worldX,
          pInput.worldZ,
          pInput.block,
          simDt
        );

        const dx = this.hero.x - this.rival.x;
        const dz = this.hero.z - this.rival.z;
        const dist = Math.hypot(dx, dz) || 1;
        const fwdX = dx / dist;
        const fwdZ = dz / dist;
        const rightX = -fwdZ;
        const rightZ = fwdX;

        const aiBusy =
          this.isBusyNonCombo(this.rival) ||
          (this.isAttackMove(this.rival.move) &&
            this.rival.moveTime <
              MOVE_DATA[this.rival.move].startup + MOVE_DATA[this.rival.move].active * 0.85);

        const playerInRecovery =
          this.isAttackMove(this.hero.move) &&
          this.hero.moveTime >
            MOVE_DATA[this.hero.move].startup + MOVE_DATA[this.hero.move].active;

        const decision = this.ai.update({
          distance: dist,
          aiHealthRatio: this.rival.health / this.rival.maxHealth,
          aiStamina: this.rival.stamina,
          aiMeter: this.rival.meter,
          aiSpecialCooldown: this.rival.specialCooldown,
          aiMove: this.rival.move,
          aiCanCounter: this.rival.canCounterTimer > 0,
          aiBusy,
          playerMove: this.hero.move,
          playerMoveTime: this.hero.moveTime,
          playerIsBlocking: this.hero.isBlocking,
          playerHealthRatio: this.hero.health / this.hero.maxHealth,
          playerIsAttacking:
            this.isAttackMove(this.hero.move) &&
            this.hero.moveTime < MOVE_DATA[this.hero.move].startup + 0.12,
          playerInRecovery,
          round: this.round,
          difficulty: this.difficulty,
          elapsed: this.elapsed,
          dt: simDt,
        });

        if (decision.action !== 'none' && decision.action !== 'block') {
          this.executeFighterAction(this.rival, this.hero, decision.action);
        }

        const aiWorldX = fwdX * decision.moveZ + rightX * decision.moveX;
        const aiWorldZ = fwdZ * decision.moveZ + rightZ * decision.moveX;
        this.updateFighterPhysics(
          this.rival,
          this.hero,
          aiWorldX,
          aiWorldZ,
          decision.holdBlock,
          simDt
        );

        this.resolvePushboxSeparation();
        this.checkAttackHit(this.hero, this.rival);
        this.checkAttackHit(this.rival, this.hero);
        this.lastAiStrategy = decision.strategyLabel;
      }
    } else if (this.phase === 'round_over') {
      this.phaseTimer -= dt;
      this.updateFighterPhysics(this.hero, this.rival, 0, 0, false, simDt);
      this.updateFighterPhysics(this.rival, this.hero, 0, 0, false, simDt);
      if (this.phaseTimer <= 0) {
        this.setupRound(this.round + 1);
      }
    } else if (this.phase === 'match_over') {
      this.updateFighterPhysics(this.hero, this.rival, 0, 0, false, simDt);
      this.updateFighterPhysics(this.rival, this.hero, 0, 0, false, simDt);
    }

    this.syncTransforms();

    const computeForwardSign = (f: FighterRuntime) => {
      const sp = Math.hypot(f.vx, f.vz);
      if (sp < 0.25) return 1;
      const fwdX = Math.sin(f.facingYaw);
      const fwdZ = Math.cos(f.facingYaw);
      return (f.vx * fwdX + f.vz * fwdZ) / sp;
    };

    updateFighterPose(
      this.hero.rig,
      {
        move: this.hero.move,
        moveTime: this.hero.moveTime,
        moveDuration: this.hero.moveDuration,
        walkCycle: this.hero.walkCycle,
        moveSpeedNorm: Math.min(1, Math.hypot(this.hero.vx, this.hero.vz) / 4.4),
        facingForwardSign: computeForwardSign(this.hero),
        isAirborne: this.hero.y > 0.05,
        hitFlash: this.hero.hitFlash,
        specialAura: this.hero.specialAura,
        elapsed: this.elapsed,
      },
      simDt
    );

    updateFighterPose(
      this.rival.rig,
      {
        move: this.rival.move,
        moveTime: this.rival.moveTime,
        moveDuration: this.rival.moveDuration,
        walkCycle: this.rival.walkCycle,
        moveSpeedNorm: Math.min(1, Math.hypot(this.rival.vx, this.rival.vz) / 4.4),
        facingForwardSign: computeForwardSign(this.rival),
        isAirborne: this.rival.y > 0.05,
        hitFlash: this.rival.hitFlash,
        specialAura: this.rival.specialAura,
        elapsed: this.elapsed,
      },
      simDt
    );

    this.vfx.update(simDt, this.camera.position);
    this.updateCamera(dt);

    this.hudThrottle += dt;
    if (this.hudThrottle >= 0.045) {
      this.hudThrottle = 0;
      this.emitHud();
    }
  }

  private toFighterHud(f: FighterRuntime): FighterHudState {
    const activeCombo = this.eventSystem.getActiveCombo(f.id);
    return {
      health: Math.ceil(f.health),
      maxHealth: f.maxHealth,
      stamina: Math.round(f.stamina),
      maxStamina: f.maxStamina,
      meter: Math.round(f.meter),
      specialCooldown: Number(f.specialCooldown.toFixed(1)),
      comboCount: activeCombo.hits,
      comboDamage: activeCombo.damage,
      lastMoveLabel: f.lastMoveLabel,
      isBlocking: f.isBlocking,
      canCounter: f.canCounterTimer > 0,
      move: f.move,
    };
  }

  private emitHud() {
    this.onHudUpdate({
      matchId: this.eventSystem.getMatchId(),
      phase: this.phase,
      difficulty: this.difficulty,
      round: this.round,
      maxRounds: this.maxRounds,
      roundTimer: Math.ceil(this.roundTimer),
      heroRoundsWon: this.heroRoundsWon,
      rivalRoundsWon: this.rivalRoundsWon,
      calloutText: this.calloutText,
      calloutAccent: this.calloutAccent,
      winner: this.winner,
      hero: this.toFighterHud(this.hero),
      rival: this.toFighterHud(this.rival),
      aiStrategyLabel: this.lastAiStrategy,
      aiTelemetry: this.ai.getTelemetry(this.round, this.eventSystem),
      matchHistory: [...this.matchHistory],
      combatEvents: this.eventSystem.getRecentEvents(80),
      combos: this.eventSystem.getCombos(),
      roundSummaries: this.eventSystem.getRoundSummaries(),
      validation: this.eventSystem.validateMatch(),
      stats: this.eventSystem.computeFighterStats('hero'),
      muted: this.sound.isMuted(),
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const rawDt = this.clock.getDelta();
    if (!this.contextLost) {
      this.stepSimulation(rawDt);
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.sound.dispose();
    this.vfx.dispose();
    this.arena.dispose();
    disposeFighterRig(this.hero.rig);
    disposeFighterRig(this.rival.rig);
    this.envMap?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
