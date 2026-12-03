import * as THREE from 'three';
import {
  createBeigeTrousersTexture,
  createBlueSweaterTextures,
  createContactShadowTexture,
  createDarkPantsTexture,
  createFaceTexture,
  createRedHenleyTexture,
} from './textures';
import { FighterId, MOVE_DATA, MoveType } from './types';

export interface FighterJoints {
  root: THREE.Group;
  bodyPivot: THREE.Group; // Hips / Center of Mass
  pelvis: THREE.Group;
  torso: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  hairGroup: THREE.Group;

  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  leftHand: THREE.Group;

  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  rightHand: THREE.Group;

  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  leftFoot: THREE.Group;

  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  rightFoot: THREE.Group;

  contactShadow: THREE.Mesh;
  strikeGlowLeftHand: THREE.Mesh;
  strikeGlowRightHand: THREE.Mesh;
  strikeGlowRightFoot: THREE.Mesh;
  auraRing: THREE.Mesh;
}

export interface FighterRig {
  id: FighterId;
  joints: FighterJoints;
  flashMaterials: THREE.MeshStandardMaterial[];
  baseEmissive: THREE.Color[];
  disposables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
  };
}

export interface FighterPoseInput {
  move: MoveType;
  moveTime: number;
  moveDuration: number;
  walkCycle: number;
  moveSpeedNorm: number;
  facingForwardSign: number; // +1 moving forward, -1 backward
  isAirborne: boolean;
  hitFlash: number;
  specialAura: number;
  elapsed: number;
}

function createLatheLimb(
  topRadius: number,
  midRadius: number,
  bottomRadius: number,
  length: number,
  radialSegments = 14
): THREE.LatheGeometry {
  // Points go from y = 0 (top pivot) down to y = -length
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(topRadius * 0.92, -length * 0.04),
    new THREE.Vector2(topRadius, -length * 0.16),
    new THREE.Vector2(midRadius, -length * 0.48),
    new THREE.Vector2(bottomRadius * 1.04, -length * 0.84),
    new THREE.Vector2(bottomRadius * 0.9, -length * 0.97),
    new THREE.Vector2(0.001, -length),
  ];
  return new THREE.LatheGeometry(pts, radialSegments);
}

function createSculptedTorsoGeometry(
  waistR: number,
  chestR: number,
  height: number
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.025),
    new THREE.Vector2(waistR * 1.02, 0.0),
    new THREE.Vector2(waistR, height * 0.16),
    new THREE.Vector2(waistR * 1.09, height * 0.48),
    new THREE.Vector2(chestR, height * 0.78),
    new THREE.Vector2(chestR * 0.82, height * 0.94),
    new THREE.Vector2(0.001, height),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.scale(1.18, 1.0, 0.76); // Wider shoulders/chest than depth
  geo.computeVertexNormals();
  return geo;
}

function createSneakerGroup(
  upperColor: number,
  soleColor: number,
  accentColor: number,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[]
): THREE.Group {
  const foot = new THREE.Group();

  const soleMat = new THREE.MeshStandardMaterial({
    color: soleColor,
    roughness: 0.75,
    metalness: 0.05,
  });
  const upperMat = new THREE.MeshStandardMaterial({
    color: upperColor,
    roughness: 0.55,
    metalness: 0.08,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.45,
    metalness: 0.2,
  });
  materials.push(soleMat, upperMat, accentMat);

  const soleGeo = new THREE.BoxGeometry(0.105, 0.032, 0.24);
  const upperGeo = new THREE.BoxGeometry(0.098, 0.062, 0.205);
  const toeGeo = new THREE.SphereGeometry(0.05, 10, 8);
  toeGeo.scale(1.0, 0.65, 1.2);
  const stripeGeo = new THREE.BoxGeometry(0.102, 0.018, 0.11);
  geometries.push(soleGeo, upperGeo, toeGeo, stripeGeo);

  const sole = new THREE.Mesh(soleGeo, soleMat);
  sole.position.set(0, -0.074, 0.045);
  sole.castShadow = true;
  sole.receiveShadow = true;

  const upper = new THREE.Mesh(upperGeo, upperMat);
  upper.position.set(0, -0.034, 0.03);
  upper.castShadow = true;

  const toe = new THREE.Mesh(toeGeo, upperMat);
  toe.position.set(0, -0.046, 0.13);
  toe.castShadow = true;

  const stripe = new THREE.Mesh(stripeGeo, accentMat);
  stripe.position.set(0, -0.042, 0.03);

  foot.add(sole, upper, toe, stripe);
  return foot;
}

function createHandGroup(
  skinMat: THREE.Material,
  geometries: THREE.BufferGeometry[]
): THREE.Group {
  const hand = new THREE.Group();
  const palmGeo = new THREE.BoxGeometry(0.066, 0.082, 0.052);
  const knuckleGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.068, 10);
  knuckleGeo.rotateZ(Math.PI / 2);
  const thumbGeo = new THREE.CapsuleGeometry(0.013, 0.032, 4, 8);
  geometries.push(palmGeo, knuckleGeo, thumbGeo);

  const palm = new THREE.Mesh(palmGeo, skinMat);
  palm.position.set(0, -0.042, 0);
  palm.castShadow = true;

  const knuckles = new THREE.Mesh(knuckleGeo, skinMat);
  knuckles.position.set(0, -0.078, 0.012);
  knuckles.castShadow = true;

  const thumb = new THREE.Mesh(thumbGeo, skinMat);
  thumb.position.set(0.034, -0.042, 0.024);
  thumb.rotation.set(0.3, 0, -0.45);
  thumb.castShadow = true;

  hand.add(palm, knuckles, thumb);
  return hand;
}

function buildHeroHair(
  head: THREE.Group,
  hairMat: THREE.Material,
  geometries: THREE.BufferGeometry[]
): THREE.Group {
  const hairGroup = new THREE.Group();

  // Base crown skull volume
  const crownGeo = new THREE.SphereGeometry(0.118, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.64);
  crownGeo.scale(1.03, 1.07, 1.09);
  geometries.push(crownGeo);
  const crown = new THREE.Mesh(crownGeo, hairMat);
  crown.position.set(0, 0.025, -0.014);
  crown.rotation.x = -0.2;
  crown.castShadow = true;
  hairGroup.add(crown);

  // Medium-length parted front curtain bangs (left & right sweeping strands)
  const bangGeo = new THREE.ConeGeometry(0.048, 0.15, 8);
  bangGeo.scale(1.18, 1.0, 0.45);
  geometries.push(bangGeo);

  const leftBang = new THREE.Mesh(bangGeo, hairMat);
  leftBang.position.set(0.056, 0.048, 0.089);
  leftBang.rotation.set(0.38, -0.34, -2.54);
  leftBang.castShadow = true;

  const rightBang = new THREE.Mesh(bangGeo, hairMat);
  rightBang.position.set(-0.058, 0.05, 0.087);
  rightBang.rotation.set(0.36, 0.34, 2.52);
  rightBang.castShadow = true;

  // Sweeping feathered side layers reaching jaw/neck (signature Aarav photo look)
  const sideLockGeo = new THREE.ConeGeometry(0.045, 0.195, 8);
  sideLockGeo.scale(0.95, 1.0, 0.62);
  geometries.push(sideLockGeo);

  const sideOffsets = [
    { x: 0.098, y: -0.004, z: 0.032, rx: 0.15, rz: -2.7 },
    { x: 0.106, y: -0.03, z: -0.016, rx: -0.08, rz: -2.56 },
    { x: 0.095, y: -0.055, z: -0.052, rx: -0.18, rz: -2.42 },
    { x: -0.098, y: -0.004, z: 0.032, rx: 0.15, rz: 2.7 },
    { x: -0.106, y: -0.03, z: -0.016, rx: -0.08, rz: 2.56 },
    { x: -0.095, y: -0.055, z: -0.052, rx: -0.18, rz: 2.42 },
  ];

  sideOffsets.forEach((o) => {
    const lock = new THREE.Mesh(sideLockGeo, hairMat);
    lock.position.set(o.x, o.y, o.z);
    lock.rotation.set(o.rx, 0, o.rz);
    lock.castShadow = true;
    hairGroup.add(lock);
  });

  // Back layered locks reaching sweater collar
  const backManeGeo = new THREE.ConeGeometry(0.068, 0.215, 10);
  backManeGeo.scale(1.4, 1.0, 0.56);
  geometries.push(backManeGeo);

  for (let i = -1; i <= 1; i++) {
    const backLock = new THREE.Mesh(backManeGeo, hairMat);
    backLock.position.set(i * 0.046, -0.038, -0.086);
    backLock.rotation.set(-2.78, i * 0.2, 0);
    backLock.castShadow = true;
    hairGroup.add(backLock);
  }

  // Top layered volume wave
  const topWaveGeo = new THREE.SphereGeometry(0.065, 12, 10);
  topWaveGeo.scale(1.52, 0.65, 1.42);
  geometries.push(topWaveGeo);
  const topWave = new THREE.Mesh(topWaveGeo, hairMat);
  topWave.position.set(0, 0.106, 0.012);
  topWave.castShadow = true;

  hairGroup.add(leftBang, rightBang, topWave);
  head.add(hairGroup);
  return hairGroup;
}

function buildRivalHairAndShades(
  head: THREE.Group,
  hairMat: THREE.Material,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[]
): THREE.Group {
  const hairGroup = new THREE.Group();

  // Short faded sides & back undercut base
  const fadeCapGeo = new THREE.SphereGeometry(0.109, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54);
  fadeCapGeo.scale(0.98, 1.02, 1.03);
  const fadeMat = new THREE.MeshStandardMaterial({
    color: 0x1b1a1c,
    roughness: 0.92,
    metalness: 0.04,
  });
  materials.push(fadeMat);
  geometries.push(fadeCapGeo);

  const fadeCap = new THREE.Mesh(fadeCapGeo, fadeMat);
  fadeCap.position.set(0, 0.024, -0.01);
  fadeCap.rotation.x = -0.18;
  hairGroup.add(fadeCap);

  // Fuller textured dark swept top volume (matching Vikram reference photo)
  const topTuftGeo = new THREE.SphereGeometry(0.058, 12, 10);
  topTuftGeo.scale(1.42, 0.75, 1.58);
  geometries.push(topTuftGeo);

  const topCrown = new THREE.Mesh(topTuftGeo, hairMat);
  topCrown.position.set(0, 0.109, 0.014);
  topCrown.rotation.x = 0.14;
  topCrown.castShadow = true;
  hairGroup.add(topCrown);

  const frontSweptGeo = new THREE.ConeGeometry(0.048, 0.098, 8);
  frontSweptGeo.scale(1.32, 1.0, 0.62);
  geometries.push(frontSweptGeo);
  for (let i = -1; i <= 1; i++) {
    const tuft = new THREE.Mesh(frontSweptGeo, hairMat);
    tuft.position.set(i * 0.036, 0.092, 0.068);
    tuft.rotation.set(1.22, i * 0.16, 0);
    tuft.castShadow = true;
    hairGroup.add(tuft);
  }

  // Signature Black Sunglasses (angular frames + glossy dark lenses)
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x111317,
    roughness: 0.25,
    metalness: 0.45,
  });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0x07090d,
    roughness: 0.07,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  materials.push(frameMat, lensMat);

  const glasses = new THREE.Group();
  glasses.position.set(0, 0.018, 0.098);

  const lensGeo = new THREE.BoxGeometry(0.06, 0.036, 0.012);
  const rimGeo = new THREE.BoxGeometry(0.066, 0.042, 0.008);
  const bridgeGeo = new THREE.BoxGeometry(0.026, 0.01, 0.01);
  const templeGeo = new THREE.BoxGeometry(0.007, 0.01, 0.115);
  geometries.push(lensGeo, rimGeo, bridgeGeo, templeGeo);

  const leftRim = new THREE.Mesh(rimGeo, frameMat);
  leftRim.position.set(0.041, 0, -0.002);
  const leftLens = new THREE.Mesh(lensGeo, lensMat);
  leftLens.position.set(0.041, 0, 0.002);

  const rightRim = new THREE.Mesh(rimGeo, frameMat);
  rightRim.position.set(-0.041, 0, -0.002);
  const rightLens = new THREE.Mesh(lensGeo, lensMat);
  rightLens.position.set(-0.041, 0, 0.002);

  const bridge = new THREE.Mesh(bridgeGeo, frameMat);
  bridge.position.set(0, 0.01, 0);

  const leftTemple = new THREE.Mesh(templeGeo, frameMat);
  leftTemple.position.set(0.076, 0.008, -0.055);
  leftTemple.rotation.y = 0.12;

  const rightTemple = new THREE.Mesh(templeGeo, frameMat);
  rightTemple.position.set(-0.076, 0.008, -0.055);
  rightTemple.rotation.y = -0.12;

  glasses.add(leftRim, leftLens, rightRim, rightLens, bridge, leftTemple, rightTemple);
  head.add(glasses);
  head.add(hairGroup);
  return hairGroup;
}

export function createFighterRig(
  id: FighterId,
  maxAnisotropy: number
): FighterRig {
  const isHero = id === 'hero';
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const flashMaterials: THREE.MeshStandardMaterial[] = [];
  const baseEmissive: THREE.Color[] = [];

  const registerMat = (mat: THREE.MeshStandardMaterial) => {
    materials.push(mat);
    flashMaterials.push(mat);
    baseEmissive.push(mat.emissive.clone());
    return mat;
  };

  // Skin & Face materials
  const skinColor = isHero ? 0xc99776 : 0xba8664;
  const skinMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: skinColor,
      roughness: 0.56,
      metalness: 0.02,
    })
  );

  const faceTex = createFaceTexture(id, maxAnisotropy);
  textures.push(faceTex);
  const faceMat = registerMat(
    new THREE.MeshStandardMaterial({
      map: faceTex,
      roughness: 0.54,
      metalness: 0.02,
    })
  );

  const hairMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: isHero ? 0x161210 : 0x131214,
      roughness: 0.72,
      metalness: 0.06,
    })
  );

  // Outfit materials
  let torsoMat: THREE.MeshStandardMaterial;
  let sleeveUpperMat: THREE.MeshStandardMaterial;
  let forearmMat: THREE.MeshStandardMaterial;
  let pantsMat: THREE.MeshStandardMaterial;
  let trimMat: THREE.MeshStandardMaterial;

  if (isHero) {
    const sweaterTex = createBlueSweaterTextures(maxAnisotropy);
    textures.push(sweaterTex.map, sweaterTex.bumpMap);
    torsoMat = registerMat(
      new THREE.MeshStandardMaterial({
        map: sweaterTex.map,
        bumpMap: sweaterTex.bumpMap,
        bumpScale: 0.015,
        roughness: 0.88,
        metalness: 0.02,
      })
    );
    // Dark navy knit accent on upper sleeves/shoulder matching Aarav reference photo
    sleeveUpperMat = registerMat(
      new THREE.MeshStandardMaterial({
        color: 0x22364c,
        bumpMap: sweaterTex.bumpMap,
        bumpScale: 0.012,
        roughness: 0.88,
        metalness: 0.03,
      })
    );
    forearmMat = torsoMat; // Long knitted sleeves
    const darkPants = createDarkPantsTexture(maxAnisotropy);
    textures.push(darkPants);
    pantsMat = registerMat(
      new THREE.MeshStandardMaterial({
        map: darkPants,
        roughness: 0.78,
        metalness: 0.05,
      })
    );
    trimMat = registerMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b5d80,
        roughness: 0.82,
        metalness: 0.05,
      })
    );
  } else {
    const henleyTex = createRedHenleyTexture(maxAnisotropy);
    const beigeTex = createBeigeTrousersTexture(maxAnisotropy);
    textures.push(henleyTex, beigeTex);
    torsoMat = registerMat(
      new THREE.MeshStandardMaterial({
        map: henleyTex,
        roughness: 0.76,
        metalness: 0.03,
      })
    );
    sleeveUpperMat = torsoMat; // Short red T-shirt sleeves
    forearmMat = skinMat; // Muscular bare forearms
    pantsMat = registerMat(
      new THREE.MeshStandardMaterial({
        map: beigeTex,
        roughness: 0.82,
        metalness: 0.02,
      })
    );
    trimMat = registerMat(
      new THREE.MeshStandardMaterial({
        color: 0x9c1e1b,
        roughness: 0.72,
        metalness: 0.04,
      })
    );
  }

  // Root & Skeleton Hierarchy (bottom-center grounded at y = 0)
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.94, 0);
  root.add(bodyPivot);

  const pelvis = new THREE.Group();
  bodyPivot.add(pelvis);

  const pelvisGeo = new THREE.CylinderGeometry(0.142, 0.132, 0.165, 14);
  pelvisGeo.scale(1.14, 1.0, 0.76);
  geometries.push(pelvisGeo);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, pantsMat);
  pelvisMesh.position.set(0, -0.02, 0);
  pelvisMesh.castShadow = true;
  pelvis.add(pelvisMesh);

  // Waistband / Belt kept flush on pelvis so torso hem drapes cleanly over it
  const waistBandGeo = new THREE.CylinderGeometry(0.146, 0.148, 0.048, 16);
  waistBandGeo.scale(1.15, 1.0, 0.78);
  geometries.push(waistBandGeo);
  const waistMat = isHero
    ? registerMat(new THREE.MeshStandardMaterial({ color: 0x1a202c, roughness: 0.7, metalness: 0.05 }))
    : registerMat(new THREE.MeshStandardMaterial({ color: 0x221b17, roughness: 0.45, metalness: 0.2 }));
  const waistBand = new THREE.Mesh(waistBandGeo, waistMat);
  waistBand.position.set(0, 0.058, 0);
  waistBand.castShadow = true;
  pelvis.add(waistBand);

  if (!isHero) {
    // Silver belt buckle for Vikram
    const buckleGeo = new THREE.BoxGeometry(0.052, 0.038, 0.02);
    const buckleMat = new THREE.MeshStandardMaterial({
      color: 0xd4d8de,
      metalness: 0.9,
      roughness: 0.2,
    });
    geometries.push(buckleGeo);
    materials.push(buckleMat);
    const buckle = new THREE.Mesh(buckleGeo, buckleMat);
    buckle.position.set(0, 0.058, 0.118);
    pelvis.add(buckle);
  }

  // Torso & Chest (positioned slightly higher with draped hem attached directly to torso to prevent waist clipping)
  const torso = new THREE.Group();
  torso.position.set(0, 0.072, 0);
  pelvis.add(torso);

  const torsoHeight = 0.48;
  const waistR = isHero ? 0.142 : 0.148;
  const chestR = isHero ? 0.176 : 0.189;
  const torsoGeo = createSculptedTorsoGeometry(waistR, chestR, torsoHeight);
  geometries.push(torsoGeo);
  const torsoMesh = new THREE.Mesh(torsoGeo, torsoMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torso.add(torsoMesh);

  // Draped Knit Ribbed Sweater Hem / Red Shirt Hem attached directly to torso base
  const torsoHemGeo = new THREE.CylinderGeometry(waistR * 1.03, waistR * 1.06, 0.056, 16);
  torsoHemGeo.scale(1.19, 1.0, 0.79);
  geometries.push(torsoHemGeo);
  const torsoHem = new THREE.Mesh(torsoHemGeo, isHero ? trimMat : torsoMat);
  torsoHem.position.set(0, 0.008, 0);
  torsoHem.castShadow = true;
  torso.add(torsoHem);

  const chest = new THREE.Group();
  chest.position.set(0, 0.44, 0);
  torso.add(chest);

  // Collar & Shirt details
  const collarGeo = new THREE.TorusGeometry(0.088, 0.022, 10, 18);
  collarGeo.rotateX(Math.PI / 2);
  geometries.push(collarGeo);
  const collar = new THREE.Mesh(collarGeo, trimMat);
  collar.position.set(0, 0.03, 0.005);
  collar.castShadow = true;
  chest.add(collar);

  if (!isHero) {
    // Vikram Henley placket + 2 buttons + subtle chest crest
    const placketGeo = new THREE.BoxGeometry(0.036, 0.145, 0.016);
    const btnGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.01, 10);
    btnGeo.rotateX(Math.PI / 2);
    const crestGeo = new THREE.BoxGeometry(0.026, 0.022, 0.006);
    const btnMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f6, roughness: 0.3, metalness: 0.1 });
    const crestMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.6 });
    geometries.push(placketGeo, btnGeo, crestGeo);
    materials.push(btnMat, crestMat);

    const placket = new THREE.Mesh(placketGeo, trimMat);
    placket.position.set(0, -0.045, 0.138);
    placket.rotation.x = -0.14;
    chest.add(placket);

    [0, -0.05].forEach((by) => {
      const btn = new THREE.Mesh(btnGeo, btnMat);
      btn.position.set(0, by - 0.02, 0.148 - by * 0.14);
      chest.add(btn);
    });

    const crest = new THREE.Mesh(crestGeo, crestMat);
    crest.position.set(0.088, -0.05, 0.132);
    crest.rotation.y = 0.25;
    chest.add(crest);
  }

  // Neck & Head
  const neck = new THREE.Group();
  neck.position.set(0, 0.045, 0);
  chest.add(neck);

  const neckGeo = new THREE.CylinderGeometry(0.051, 0.059, 0.11, 12);
  geometries.push(neckGeo);
  const neckMesh = new THREE.Mesh(neckGeo, skinMat);
  neckMesh.position.set(0, 0.045, 0);
  neckMesh.castShadow = true;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.position.set(0, 0.14, 0.01);
  neck.add(head);

  // Cranium with phiStart = -PI/2 so u = 0.5 faces +Z directly
  const headGeo = new THREE.SphereGeometry(0.105, 22, 18, -Math.PI / 2, Math.PI * 2);
  headGeo.scale(isHero ? 0.89 : 0.92, isHero ? 1.15 : 1.11, isHero ? 0.97 : 1.0);
  geometries.push(headGeo);
  const headMesh = new THREE.Mesh(headGeo, faceMat);
  headMesh.castShadow = true;
  head.add(headMesh);

  // Naturally contoured oval jawline & chin
  const jawGeo = new THREE.SphereGeometry(0.072, 16, 12);
  jawGeo.scale(isHero ? 0.89 : 0.95, isHero ? 0.75 : 0.78, isHero ? 0.98 : 1.02);
  geometries.push(jawGeo);
  const jawMesh = new THREE.Mesh(jawGeo, skinMat);
  jawMesh.position.set(0, -0.064, 0.024);
  jawMesh.rotation.x = 0.16;
  jawMesh.castShadow = true;
  head.add(jawMesh);

  // Sculpted nose bridge
  const noseGeo = new THREE.ConeGeometry(0.015, 0.044, 6);
  geometries.push(noseGeo);
  const noseMesh = new THREE.Mesh(noseGeo, skinMat);
  noseMesh.position.set(0, -0.012, 0.102);
  noseMesh.rotation.x = 0.35;
  head.add(noseMesh);

  // Ears
  const earGeo = new THREE.SphereGeometry(0.021, 8, 8);
  earGeo.scale(0.45, 1.15, 0.75);
  geometries.push(earGeo);
  const leftEar = new THREE.Mesh(earGeo, skinMat);
  leftEar.position.set(0.094, -0.008, -0.005);
  const rightEar = new THREE.Mesh(earGeo, skinMat);
  rightEar.position.set(-0.094, -0.008, -0.005);
  head.add(leftEar, rightEar);

  const hairGroup = isHero
    ? buildHeroHair(head, hairMat, geometries)
    : buildRivalHairAndShades(head, hairMat, geometries, materials);

  // Arms Builder (Left = +X, Right = -X)
  const buildArm = (side: 1 | -1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (isHero ? 0.22 : 0.238), -0.01, 0);
    chest.add(shoulder);

    const shoulderCapGeo = new THREE.SphereGeometry(isHero ? 0.065 : 0.065, 12, 10);
    geometries.push(shoulderCapGeo);
    const armUpperMat = isHero && side === -1 ? torsoMat : sleeveUpperMat;
    const shoulderCap = new THREE.Mesh(shoulderCapGeo, armUpperMat);
    shoulderCap.castShadow = true;
    shoulder.add(shoulderCap);

    if (isHero) {
      const upperArmGeo = createLatheLimb(0.06, 0.054, 0.046, 0.27);
      geometries.push(upperArmGeo);
      const upperArm = new THREE.Mesh(upperArmGeo, armUpperMat);
      upperArm.castShadow = true;
      shoulder.add(upperArm);
    } else {
      const sleeveGeo = createLatheLimb(0.063, 0.059, 0.055, 0.15);
      const bicepGeo = createLatheLimb(0.048, 0.049, 0.042, 0.13);
      geometries.push(sleeveGeo, bicepGeo);
      const sleeve = new THREE.Mesh(sleeveGeo, sleeveUpperMat);
      sleeve.castShadow = true;
      const bicep = new THREE.Mesh(bicepGeo, skinMat);
      bicep.position.set(0, -0.14, 0);
      bicep.castShadow = true;
      shoulder.add(sleeve, bicep);
    }

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.27, 0);
    shoulder.add(elbow);

    const forearmGeo = createLatheLimb(
      isHero ? 0.048 : 0.043,
      isHero ? 0.043 : 0.038,
      isHero ? 0.035 : 0.031,
      0.245
    );
    geometries.push(forearmGeo);
    const forearm = new THREE.Mesh(forearmGeo, forearmMat);
    forearm.castShadow = true;
    elbow.add(forearm);

    if (isHero) {
      const cuffGeo = new THREE.CylinderGeometry(0.037, 0.037, 0.038, 12);
      geometries.push(cuffGeo);
      const cuff = new THREE.Mesh(cuffGeo, trimMat);
      cuff.position.set(0, -0.225, 0);
      elbow.add(cuff);
    } else {
      // Vikram accessories: yellow left-wristband & silver right-wrist bangle
      const bandGeo = new THREE.TorusGeometry(0.035, 0.008, 8, 16);
      bandGeo.rotateX(Math.PI / 2);
      geometries.push(bandGeo);
      const bandMat = new THREE.MeshStandardMaterial(
        side === 1
          ? { color: 0xeab308, roughness: 0.65, metalness: 0.05 }
          : { color: 0xd8dce4, roughness: 0.18, metalness: 0.92 }
      );
      materials.push(bandMat);
      const band = new THREE.Mesh(bandGeo, bandMat);
      band.position.set(0, -0.225, 0);
      elbow.add(band);
    }

    const hand = createHandGroup(skinMat, geometries);
    hand.position.set(0, -0.245, 0);
    elbow.add(hand);

    const glowGeo = new THREE.SphereGeometry(0.095, 10, 10);
    const glowMat = new THREE.MeshBasicMaterial({
      color: isHero ? 0x38bdf8 : 0xf97316,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    geometries.push(glowGeo);
    materials.push(glowMat);
    const strikeGlow = new THREE.Mesh(glowGeo, glowMat);
    strikeGlow.position.set(0, -0.06, 0.02);
    hand.add(strikeGlow);

    return { shoulder, elbow, hand, strikeGlow };
  };

  const leftArm = buildArm(1);
  const rightArm = buildArm(-1);

  // Legs Builder
  const buildLeg = (side: 1 | -1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, -0.06, 0);
    pelvis.add(hip);

    const thighGeo = createLatheLimb(0.086, 0.074, 0.061, 0.41);
    geometries.push(thighGeo);
    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.41, 0);
    hip.add(knee);

    const shinGeo = createLatheLimb(0.061, 0.055, 0.043, 0.39);
    geometries.push(shinGeo);
    const shin = new THREE.Mesh(shinGeo, pantsMat);
    shin.castShadow = true;
    shin.receiveShadow = true;
    knee.add(shin);

    const foot = createSneakerGroup(
      isHero ? 0x1e293b : 0x1c1917,
      0xe5e7eb,
      isHero ? 0x38bdf8 : 0xef4444,
      geometries,
      materials
    );
    foot.position.set(0, -0.39, 0);
    knee.add(foot);

    const kickGlowGeo = new THREE.SphereGeometry(0.115, 10, 10);
    const kickGlowMat = new THREE.MeshBasicMaterial({
      color: isHero ? 0x38bdf8 : 0xef4444,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    geometries.push(kickGlowGeo);
    materials.push(kickGlowMat);
    const kickGlow = new THREE.Mesh(kickGlowGeo, kickGlowMat);
    kickGlow.position.set(0, -0.04, 0.08);
    foot.add(kickGlow);

    return { hip, knee, foot, kickGlow };
  };

  const leftLeg = buildLeg(1);
  const rightLeg = buildLeg(-1);

  // Contact shadow disc grounded flush on y = 0.015
  const shadowTex = createContactShadowTexture();
  textures.push(shadowTex);
  const shadowGeo = new THREE.PlaneGeometry(1.15, 1.15);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  geometries.push(shadowGeo);
  materials.push(shadowMat);
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.set(0, 0.015, 0);
  root.add(contactShadow);

  // Special / Finisher Aura Ring under fighter
  const auraGeo = new THREE.RingGeometry(0.48, 0.72, 32);
  auraGeo.rotateX(-Math.PI / 2);
  const auraMat = new THREE.MeshBasicMaterial({
    color: isHero ? 0x38bdf8 : 0xef4444,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  geometries.push(auraGeo);
  materials.push(auraMat);
  const auraRing = new THREE.Mesh(auraGeo, auraMat);
  auraRing.position.set(0, 0.025, 0);
  root.add(auraRing);

  return {
    id,
    joints: {
      root,
      bodyPivot,
      pelvis,
      torso,
      chest,
      neck,
      head,
      hairGroup,
      leftShoulder: leftArm.shoulder,
      leftElbow: leftArm.elbow,
      leftHand: leftArm.hand,
      rightShoulder: rightArm.shoulder,
      rightElbow: rightArm.elbow,
      rightHand: rightArm.hand,
      leftHip: leftLeg.hip,
      leftKnee: leftLeg.knee,
      leftFoot: leftLeg.foot,
      rightHip: rightLeg.hip,
      rightKnee: rightLeg.knee,
      rightFoot: rightLeg.foot,
      contactShadow,
      strikeGlowLeftHand: leftArm.strikeGlow,
      strikeGlowRightHand: rightArm.strikeGlow,
      strikeGlowRightFoot: rightLeg.kickGlow,
      auraRing,
    },
    flashMaterials,
    baseEmissive,
    disposables: { geometries, materials, textures },
  };
}

function dampRot(
  euler: THREE.Euler,
  tx: number,
  ty: number,
  tz: number,
  lambda: number,
  dt: number
) {
  euler.x = THREE.MathUtils.damp(euler.x, tx, lambda, dt);
  euler.y = THREE.MathUtils.damp(euler.y, ty, lambda, dt);
  euler.z = THREE.MathUtils.damp(euler.z, tz, lambda, dt);
}

/**
 * Procedural martial-arts animation state machine driving all skeletal joints smoothly.
 */
export function updateFighterPose(rig: FighterRig, input: FighterPoseInput, dt: number) {
  const j = rig.joints;
  const t = input.elapsed;
  const moveT = input.moveTime;
  const dur = Math.max(input.moveDuration, 0.05);
  const p = THREE.MathUtils.clamp(moveT / dur, 0, 1);

  // Target joint angles (Martial arts guard baseline with weight-transfer Z)
  let bodyY = 0.92;
  let bodyZ = 0;
  let pelvisRx = 0.05, pelvisRy = -0.34, pelvisRz = 0;
  let torsoRx = 0.08, torsoRy = 0.16, torsoRz = 0;
  let headRx = -0.05, headRy = 0.18, headRz = 0;

  // Guard arms baseline
  let lShRx = -1.12, lShRy = 0.22, lShRz = 0.3;
  let lElRx = -1.52;
  let rShRx = -1.22, rShRy = -0.18, rShRz = -0.28;
  let rElRx = -1.62;

  // Stance legs baseline
  let lHipRx = -0.28, lHipRy = 0.15, lHipRz = 0.12;
  let lKneeRx = 0.42;
  let rHipRx = 0.24, rHipRy = -0.22, rHipRz = -0.14;
  let rKneeRx = 0.32;

  let lHandGlow = 0;
  let rHandGlow = 0;
  let rFootGlow = 0;
  let snapLambda = 16;

  // Idle breathing & subtle guard sway
  const bob = Math.sin(t * 4.8) * 0.018;
  bodyY += bob;
  lShRx += Math.sin(t * 4.8) * 0.045;
  rShRx += Math.cos(t * 4.8) * 0.045;

  if (input.move === 'walk' && !input.isAirborne) {
    const c = input.walkCycle;
    const amp = THREE.MathUtils.clamp(input.moveSpeedNorm, 0.2, 1.0);
    const dirSign = input.facingForwardSign;
    bodyY = 0.90 + Math.abs(Math.sin(c)) * 0.032;
    // Authentic directional footwork: lean forward advancing, brace upright retreating, bank strafing
    if (dirSign < -0.25) {
      torsoRx = -0.06 * amp;
      lHipRx = -0.18 - Math.sin(c) * 0.42 * amp;
      lKneeRx = 0.42 + Math.max(0, Math.sin(c)) * 0.4 * amp;
      rHipRx = -0.1 - Math.sin(c) * 0.42 * amp;
      rKneeRx = 0.38 + Math.max(0, -Math.sin(c)) * 0.4 * amp;
    } else if (Math.abs(dirSign) <= 0.25) {
      torsoRx = 0.09 * amp;
      torsoRz = Math.sin(c * 0.5) * 0.08 * amp;
      lHipRx = -0.32; lHipRz = 0.22 + Math.sin(c) * 0.14 * amp; lKneeRx = 0.48;
      rHipRx = 0.22; rHipRz = -0.22 - Math.sin(c) * 0.14 * amp; rKneeRx = 0.42;
    } else {
      torsoRx = 0.15 * amp;
      pelvisRy = -0.28 + Math.sin(c) * 0.12 * amp;
      lHipRx = -0.2 + Math.sin(c) * 0.52 * amp;
      lKneeRx = 0.35 + Math.max(0, -Math.sin(c)) * 0.48 * amp;
      rHipRx = -0.15 - Math.sin(c) * 0.52 * amp;
      rKneeRx = 0.35 + Math.max(0, Math.sin(c)) * 0.48 * amp;
    }
    lShRx = -1.04 - Math.sin(c) * 0.18 * amp;
    rShRx = -1.14 + Math.sin(c) * 0.18 * amp;
    snapLambda = 18;
  } else if (input.move === 'jump' || (input.isAirborne && input.move !== 'jump_kick' && input.move !== 'finisher')) {
    bodyY = 0.95;
    torsoRx = 0.12;
    lHipRx = -0.78;
    lKneeRx = 1.15;
    rHipRx = -0.45;
    rKneeRx = 0.95;
    lShRx = -1.45;
    rShRx = -1.45;
    snapLambda = 14;
  } else if (input.move === 'block') {
    bodyY = 0.85;
    bodyZ = -0.04;
    pelvisRy = -0.2;
    torsoRx = 0.14;
    torsoRy = 0.06;
    headRx = 0.12;
    lShRx = -1.36; lShRy = -0.28; lShRz = 0.22; lElRx = -1.78;
    rShRx = -1.36; rShRy = 0.28; rShRz = -0.22; rElRx = -1.78;
    lHipRx = -0.42; lKneeRx = 0.64;
    rHipRx = 0.28; rKneeRx = 0.44;
    snapLambda = 34; // Ultra-responsive block snap
  } else if (input.move === 'dodge') {
    const dip = Math.sin(p * Math.PI);
    bodyY = 0.74 - dip * 0.12;
    bodyZ = -0.14 * dip;
    torsoRx = 0.46 * dip;
    torsoRz = 0.36 * dip;
    pelvisRy = -0.58 * dip;
    lHipRx = -0.7; lKneeRx = 1.02;
    rHipRx = 0.36; rKneeRx = 0.72;
    lShRx = -0.72; lShRz = 0.34; lElRx = -1.45;
    rShRx = -0.72; rShRz = -0.34; rElRx = -1.45;
    snapLambda = 32;
  } else if (input.move === 'light_punch') {
    const fd = MOVE_DATA.light_punch;
    const ext = p < 0.24 ? p / 0.24 : p < 0.56 ? 1 : 1 - (p - 0.56) / 0.44;
    bodyZ = 0.11 * ext;
    torsoRy = THREE.MathUtils.lerp(0.16, -0.58, ext);
    pelvisRy = THREE.MathUtils.lerp(-0.34, -0.58, ext);
    headRy = THREE.MathUtils.lerp(0.18, 0.58, ext);
    lShRx = THREE.MathUtils.lerp(-1.12, -1.62, ext);
    lShRy = THREE.MathUtils.lerp(0.22, 0.08, ext);
    lShRz = THREE.MathUtils.lerp(0.3, 0.06, ext);
    lElRx = THREE.MathUtils.lerp(-1.52, -0.05, ext);
    lHandGlow = moveT >= fd.startup && moveT <= fd.startup + fd.active ? 0.72 : 0.16 * ext;
    snapLambda = 36;
  } else if (input.move === 'light_punch_2') {
    const fd = MOVE_DATA.light_punch_2;
    const ext = p < 0.24 ? p / 0.24 : p < 0.56 ? 1 : 1 - (p - 0.56) / 0.44;
    bodyZ = 0.13 * ext;
    torsoRy = THREE.MathUtils.lerp(-0.22, 0.7, ext);
    pelvisRy = THREE.MathUtils.lerp(-0.22, 0.4, ext);
    headRy = THREE.MathUtils.lerp(0, -0.6, ext);
    rShRx = THREE.MathUtils.lerp(-1.22, -1.64, ext);
    rShRy = THREE.MathUtils.lerp(-0.18, -0.04, ext);
    rShRz = THREE.MathUtils.lerp(-0.28, -0.06, ext);
    rElRx = THREE.MathUtils.lerp(-1.62, -0.05, ext);
    rHandGlow = moveT >= fd.startup && moveT <= fd.startup + fd.active ? 0.78 : 0.18 * ext;
    snapLambda = 36;
  } else if (input.move === 'heavy_punch') {
    const fd = MOVE_DATA.heavy_punch;
    const windup = Math.min(moveT / fd.startup, 1);
    const inStrike = moveT >= fd.startup && moveT <= fd.startup + fd.active + 0.06;
    const strike = inStrike ? 1 : moveT < fd.startup ? -0.5 * windup : Math.max(0, 1 - (p - 0.55) / 0.45);
    bodyY = 0.87;
    bodyZ = strike < 0 ? -0.08 * windup : 0.18 * strike;
    torsoRx = 0.26 * Math.max(strike, 0);
    torsoRy = strike < 0 ? -0.7 * windup : THREE.MathUtils.lerp(-0.55, 0.98, strike);
    pelvisRy = strike < 0 ? -0.46 : THREE.MathUtils.lerp(-0.35, 0.6, strike);
    rShRx = strike < 0 ? -0.72 : THREE.MathUtils.lerp(-0.85, -1.66, strike);
    rShRy = strike < 0 ? 0.6 : THREE.MathUtils.lerp(0.55, -0.14, strike);
    rShRz = strike < 0 ? -0.7 : -0.26;
    rElRx = strike < 0 ? -1.42 : THREE.MathUtils.lerp(-1.2, -0.14, strike);
    rHandGlow = moveT >= fd.startup && moveT <= fd.startup + fd.active ? 0.96 : 0.25;
    snapLambda = 32;
  } else if (input.move === 'left_kick') {
    const fd = MOVE_DATA.left_kick;
    const ext = p < 0.26 ? p / 0.26 : p < 0.58 ? 1 : 1 - (p - 0.58) / 0.42;
    bodyY = 0.89;
    bodyZ = 0.1 * ext;
    torsoRx = -0.18 * ext;
    torsoRy = 0.4 * ext;
    lHipRx = THREE.MathUtils.lerp(-0.28, -1.34, ext);
    lHipRz = 0.18 * ext;
    lKneeRx = p < 0.2 ? 1.56 : THREE.MathUtils.lerp(1.4, 0.06, ext);
    rKneeRx = 0.22;
    snapLambda = 32;
    void fd;
  } else if (input.move === 'right_kick') {
    const fd = MOVE_DATA.right_kick;
    const ext = p < 0.3 ? p / 0.3 : p < 0.62 ? 1 : 1 - (p - 0.62) / 0.38;
    bodyY = 0.91;
    bodyZ = 0.14 * ext;
    pelvisRy = THREE.MathUtils.lerp(-0.25, 1.2, ext);
    torsoRx = -0.24 * ext;
    torsoRz = 0.48 * ext;
    torsoRy = 0.22 * ext;
    rHipRx = THREE.MathUtils.lerp(0.24, -1.58, ext);
    rHipRz = -0.46 * ext;
    rKneeRx = p < 0.24 ? 1.62 : THREE.MathUtils.lerp(1.4, 0.05, ext);
    lShRx = -1.05; lShRz = 0.78 * ext;
    rShRx = -0.82; rShRz = -0.68 * ext;
    rFootGlow = moveT >= fd.startup && moveT <= fd.startup + fd.active ? 0.98 : 0.22;
    snapLambda = 32;
  } else if (input.move === 'jump_kick') {
    bodyZ = 0.12;
    torsoRx = -0.28;
    torsoRy = 0.45;
    rHipRx = -1.45;
    rKneeRx = 0.12;
    lHipRx = -0.65;
    lKneeRx = 1.25;
    rFootGlow = 0.85;
    snapLambda = 28;
  } else if (input.move === 'grab') {
    if (p < 0.38) {
      const reach = p / 0.38;
      bodyY = 0.86;
      bodyZ = 0.18 * reach;
      torsoRx = 0.24 * reach;
      lShRx = THREE.MathUtils.lerp(-1.12, -1.58, reach);
      lShRy = THREE.MathUtils.lerp(0.22, -0.14, reach);
      lElRx = THREE.MathUtils.lerp(-1.52, -0.35, reach);
      rShRx = THREE.MathUtils.lerp(-1.22, -1.58, reach);
      rShRy = THREE.MathUtils.lerp(-0.18, 0.14, reach);
      rElRx = THREE.MathUtils.lerp(-1.62, -0.35, reach);
      lHandGlow = 0.65 * reach;
      rHandGlow = 0.65 * reach;
    } else {
      const throwT = (p - 0.38) / 0.62;
      const slam = Math.sin(throwT * Math.PI);
      bodyY = 0.84 - slam * 0.06;
      bodyZ = 0.12;
      pelvisRy = THREE.MathUtils.lerp(-0.2, 1.05, slam);
      torsoRy = THREE.MathUtils.lerp(0.1, 0.85, slam);
      torsoRx = 0.38 * slam;
      lShRx = -1.25 + slam * 0.7;
      lElRx = -0.75;
      rShRx = -1.35 + slam * 0.75;
      rElRx = -0.75;
      lHandGlow = 0.85 * slam;
      rHandGlow = 0.85 * slam;
    }
    snapLambda = 30;
  } else if (input.move === 'combo_finisher') {
    const fd = MOVE_DATA.combo_finisher;
    const spin = p * Math.PI * 2;
    bodyY = 0.94 + Math.sin(p * Math.PI) * 0.18;
    bodyZ = 0.18 * Math.sin(p * Math.PI);
    pelvisRy = spin;
    torsoRx = -0.22 * Math.sin(p * Math.PI);
    torsoRz = 0.34 * Math.sin(p * Math.PI);
    rHipRx = THREE.MathUtils.lerp(0.2, -1.54, Math.sin(p * Math.PI));
    rKneeRx = 0.1;
    rShRx = -1.55; rShRy = -0.3; rShRz = -0.6; rElRx = -0.16;
    lShRx = -1.2; lShRz = 0.7;
    const activeGlow = moveT >= fd.startup && moveT <= fd.startup + fd.active ? 1.0 : 0.45;
    rHandGlow = activeGlow;
    rFootGlow = activeGlow;
    snapLambda = 38;
  } else if (input.move === 'counter') {
    const ext = p < 0.22 ? p / 0.22 : p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4;
    bodyY = 0.89 + ext * 0.06;
    bodyZ = 0.18 * ext;
    torsoRy = THREE.MathUtils.lerp(-0.5, 0.96, ext);
    torsoRx = -0.14 * ext;
    rShRx = THREE.MathUtils.lerp(-0.9, -2.08, ext);
    rElRx = THREE.MathUtils.lerp(-1.5, -0.42, ext);
    rHandGlow = 0.98 * ext;
    snapLambda = 34;
  } else if (input.move === 'special') {
    // 4-beat stepped Tempest Flurry with forward drive
    const flurry = Math.sin(moveT * 38);
    bodyY = 0.87;
    bodyZ = 0.2 * Math.sin(p * Math.PI);
    torsoRx = 0.24;
    torsoRy = flurry * 0.82;
    lShRx = flurry > 0 ? -1.68 : -0.98;
    lElRx = flurry > 0 ? -0.06 : -1.55;
    rShRx = flurry < 0 ? -1.68 : -0.98;
    rElRx = flurry < 0 ? -0.06 : -1.55;
    lHandGlow = 0.96;
    rHandGlow = 0.96;
    snapLambda = 38;
  } else if (input.move === 'finisher') {
    // 3-Stage Shadow Dragon Finisher: Coiled Launch -> Soaring 360 Crescent -> Impact Follow-through
    if (p < 0.28) {
      const coil = p / 0.28;
      bodyY = THREE.MathUtils.lerp(0.92, 0.68, coil);
      bodyZ = -0.1 * coil;
      torsoRx = 0.35 * coil;
      pelvisRy = -0.6 * coil;
      lHipRx = -0.65; lKneeRx = 1.05;
      rHipRx = -0.45; rKneeRx = 0.95;
      lShRx = -0.8; rShRx = -0.8;
      lHandGlow = 0.7 * coil;
      rHandGlow = 0.7 * coil;
    } else if (p < 0.74) {
      const airP = (p - 0.28) / 0.46;
      bodyY = 0.98 + Math.sin(airP * Math.PI) * 0.44;
      bodyZ = 0.26 * Math.sin(airP * Math.PI);
      pelvisRy = airP * Math.PI * 2;
      torsoRx = -0.32;
      torsoRz = 0.38;
      rHipRx = -1.65;
      rKneeRx = 0.06;
      lHipRx = -0.65;
      lKneeRx = 1.22;
      lShRz = 0.98;
      rShRz = -0.98;
      rFootGlow = 1.0;
      rHandGlow = 0.95;
    } else {
      const landP = (p - 0.74) / 0.26;
      bodyY = THREE.MathUtils.lerp(0.96, 0.88, landP);
      torsoRx = 0.16;
      rFootGlow = 0.4 * (1 - landP);
    }
    snapLambda = 40;
  } else if (input.move === 'hitstun') {
    const recoil = Math.sin(Math.min(p * 1.4, 1) * Math.PI);
    bodyY = 0.87;
    bodyZ = -0.16 * recoil;
    torsoRx = -0.48 * recoil;
    headRx = -0.54 * recoil;
    torsoRy = 0.32 * recoil;
    lShRx = -0.6; lShRz = 0.42; lElRx = -0.78;
    rShRx = -0.6; rShRz = -0.42; rElRx = -0.78;
    snapLambda = 32;
  } else if (input.move === 'blockstun') {
    bodyY = 0.82;
    bodyZ = -0.09;
    torsoRx = 0.12;
    headRx = 0.14;
    lShRx = -1.38; lShRy = -0.28; lShRz = 0.24; lElRx = -1.82;
    rShRx = -1.38; rShRy = 0.28; rShRz = -0.24; rElRx = -1.82;
    snapLambda = 32;
  } else if (input.move === 'knockdown') {
    const fall = Math.min(p * 1.65, 1);
    bodyY = THREE.MathUtils.lerp(0.86, 0.22, fall);
    bodyZ = -0.18 * fall;
    pelvisRx = THREE.MathUtils.lerp(0, -1.4, fall);
    torsoRx = -0.12 * fall;
    headRx = 0.28 * fall;
    lShRx = -0.35; lShRz = 0.78; lElRx = -0.45;
    rShRx = -0.35; rShRz = -0.78; rElRx = -0.45;
    lHipRx = -0.22; lKneeRx = 0.56;
    rHipRx = -0.18; rKneeRx = 0.48;
    snapLambda = 18;
  } else if (input.move === 'getup') {
    const rise = THREE.MathUtils.smoothstep(p, 0, 1);
    bodyY = THREE.MathUtils.lerp(0.22, 0.92, rise);
    pelvisRx = THREE.MathUtils.lerp(-1.4, 0.05, rise);
    torsoRx = THREE.MathUtils.lerp(0.42, 0.08, rise);
    lShRx = THREE.MathUtils.lerp(-0.85, -1.12, rise);
    rShRx = THREE.MathUtils.lerp(-0.85, -1.22, rise);
    lHipRx = THREE.MathUtils.lerp(-0.65, -0.28, rise);
    lKneeRx = THREE.MathUtils.lerp(1.15, 0.42, rise);
    rHipRx = THREE.MathUtils.lerp(-0.35, 0.24, rise);
    rKneeRx = THREE.MathUtils.lerp(0.85, 0.32, rise);
    snapLambda = 16;
  } else if (input.move === 'victory') {
    bodyY = 0.94 + Math.sin(t * 2.5) * 0.015;
    pelvisRy = -0.15;
    torsoRy = 0.1;
    headRy = 0;
    headRx = -0.1;
    rShRx = -2.45;
    rShRz = -0.3;
    rElRx = -0.4;
    lShRx = -0.4;
    lShRz = 0.35;
    lElRx = -1.0;
    lHipRx = -0.1; lKneeRx = 0.12;
    rHipRx = 0.12; rKneeRx = 0.15;
    snapLambda = 10;
  }

  // Apply damped transforms
  j.bodyPivot.position.y = THREE.MathUtils.damp(j.bodyPivot.position.y, bodyY, snapLambda, dt);
  j.bodyPivot.position.z = THREE.MathUtils.damp(j.bodyPivot.position.z, bodyZ, snapLambda, dt);
  dampRot(j.pelvis.rotation, pelvisRx, pelvisRy, pelvisRz, snapLambda, dt);
  dampRot(j.torso.rotation, torsoRx, torsoRy, torsoRz, snapLambda, dt);
  dampRot(j.head.rotation, headRx, headRy, headRz, snapLambda, dt);

  dampRot(j.leftShoulder.rotation, lShRx, lShRy, lShRz, snapLambda, dt);
  j.leftElbow.rotation.x = THREE.MathUtils.damp(j.leftElbow.rotation.x, lElRx, snapLambda, dt);

  dampRot(j.rightShoulder.rotation, rShRx, rShRy, rShRz, snapLambda, dt);
  j.rightElbow.rotation.x = THREE.MathUtils.damp(j.rightElbow.rotation.x, rElRx, snapLambda, dt);

  dampRot(j.leftHip.rotation, lHipRx, lHipRy, lHipRz, snapLambda, dt);
  j.leftKnee.rotation.x = THREE.MathUtils.damp(j.leftKnee.rotation.x, lKneeRx, snapLambda, dt);

  dampRot(j.rightHip.rotation, rHipRx, rHipRy, rHipRz, snapLambda, dt);
  j.rightKnee.rotation.x = THREE.MathUtils.damp(j.rightKnee.rotation.x, rKneeRx, snapLambda, dt);

  // Subtle hair inertia reaction
  j.hairGroup.rotation.x = THREE.MathUtils.damp(
    j.hairGroup.rotation.x,
    -torsoRx * 0.35 + (input.isAirborne ? -0.12 : 0),
    10,
    dt
  );

  // Strike glows
  (j.strikeGlowLeftHand.material as THREE.MeshBasicMaterial).opacity = lHandGlow;
  (j.strikeGlowRightHand.material as THREE.MeshBasicMaterial).opacity = rHandGlow;
  (j.strikeGlowRightFoot.material as THREE.MeshBasicMaterial).opacity = rFootGlow;

  // Aura ring
  const auraMat = j.auraRing.material as THREE.MeshBasicMaterial;
  auraMat.opacity = input.specialAura * 0.72;
  const auraScale = 1 + Math.sin(t * 14) * 0.08 + input.specialAura * 0.25;
  j.auraRing.scale.set(auraScale, auraScale, 1);

  // Hit flash emissive highlight
  const flash = input.hitFlash;
  for (let i = 0; i < rig.flashMaterials.length; i++) {
    const mat = rig.flashMaterials[i];
    if (flash > 0.01) {
      mat.emissive.setRGB(flash * 0.85, flash * 0.35, flash * 0.2);
    } else {
      mat.emissive.copy(rig.baseEmissive[i]);
    }
  }
}

export function disposeFighterRig(rig: FighterRig) {
  rig.disposables.geometries.forEach((g) => g.dispose());
  rig.disposables.materials.forEach((m) => m.dispose());
  rig.disposables.textures.forEach((t) => t.dispose());
}
