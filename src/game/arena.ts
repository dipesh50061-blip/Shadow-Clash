import * as THREE from 'three';
import { createArenaFloorTextures } from './textures';

export const PLAYABLE_ARENA_RADIUS = 8.2;

export interface ArenaContext {
  group: THREE.Group;
  update: (elapsed: number) => void;
  dispose: () => void;
}

export function createFightingArena(
  scene: THREE.Scene,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): ArenaContext {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  // Atmospheric twilight background & matching exponential fog
  const bgColor = new THREE.Color(0x090d16);
  scene.background = bgColor;
  scene.fog = new THREE.FogExp2(0x090d16, 0.0145);

  // 1. Balanced 3-Point Studio / Arena Lighting Rig (single shadow caster for crisp 60fps)
  const hemiLight = new THREE.HemisphereLight(0x6c8ec4, 0x1c1714, 0.78);
  hemiLight.position.set(0, 25, 0);
  group.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffdfb4, 2.35);
  keyLight.position.set(9, 14, 8);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 38;
  const d = 11.5;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  keyLight.shadow.radius = 2.5;
  group.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x6bb8ff, 1.15);
  rimLight.position.set(-8, 9, -11);
  group.add(rimLight);

  // Warm brazier bounce lights (no shadow pass)
  const brazierLightL = new THREE.PointLight(0xff7b29, 8.5, 22, 1.5);
  brazierLightL.position.set(-10.5, 3.4, -5.5);
  const brazierLightR = new THREE.PointLight(0xff7b29, 8.5, 22, 1.5);
  brazierLightR.position.set(10.5, 3.4, -5.5);
  group.add(brazierLightL, brazierLightR);

  // 2. Main Elevated Fighting Platform (top flush at y = 0)
  const floorMaps = createArenaFloorTextures(maxAnisotropy);
  textures.push(floorMaps.map, floorMaps.roughnessMap);

  const deckGeo = new THREE.CylinderGeometry(9.6, 10.1, 0.55, 64);
  const deckMat = new THREE.MeshStandardMaterial({
    map: floorMaps.map,
    roughnessMap: floorMaps.roughnessMap,
    roughness: 0.72,
    metalness: 0.14,
  });
  geometries.push(deckGeo);
  materials.push(deckMat);

  const mainDeck = new THREE.Mesh(deckGeo, deckMat);
  mainDeck.position.set(0, -0.275, 0); // Top face sits strictly at y = 0
  mainDeck.receiveShadow = true;
  group.add(mainDeck);

  // Brushed bronze beveled arena ring trim
  const trimGeo = new THREE.TorusGeometry(9.55, 0.14, 14, 72);
  trimGeo.rotateX(Math.PI / 2);
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0xb9853b,
    metalness: 0.85,
    roughness: 0.28,
  });
  geometries.push(trimGeo);
  materials.push(bronzeMat);
  const ringTrim = new THREE.Mesh(trimGeo, bronzeMat);
  ringTrim.position.set(0, -0.02, 0);
  ringTrim.receiveShadow = true;
  group.add(ringTrim);

  // Playable boundary ring inlay (subtle glowing gold indicator at r = 8.2m)
  const boundGeo = new THREE.RingGeometry(PLAYABLE_ARENA_RADIUS - 0.05, PLAYABLE_ARENA_RADIUS + 0.05, 72);
  boundGeo.rotateX(-Math.PI / 2);
  const boundMat = new THREE.MeshBasicMaterial({
    color: 0xeab308,
    transparent: true,
    opacity: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  geometries.push(boundGeo);
  materials.push(boundMat);
  const boundRing = new THREE.Mesh(boundGeo, boundMat);
  boundRing.position.set(0, 0.01, 0);
  group.add(boundRing);

  // Stepped lower stone plinth & expansive courtyard terrace
  const stepGeo = new THREE.CylinderGeometry(11.4, 12.2, 0.65, 32);
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x161a23,
    roughness: 0.88,
    metalness: 0.08,
  });
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x0e121a,
    roughness: 0.94,
    metalness: 0.04,
  });
  geometries.push(stepGeo);
  materials.push(stoneMat, groundMat);

  const lowerPlinth = new THREE.Mesh(stepGeo, stoneMat);
  lowerPlinth.position.set(0, -0.87, 0);
  lowerPlinth.receiveShadow = true;
  group.add(lowerPlinth);

  const valleyFloorGeo = new THREE.CircleGeometry(110, 64);
  valleyFloorGeo.rotateX(-Math.PI / 2);
  geometries.push(valleyFloorGeo);
  const valleyFloor = new THREE.Mesh(valleyFloorGeo, groundMat);
  valleyFloor.position.set(0, -1.2, 0);
  valleyFloor.receiveShadow = true;
  group.add(valleyFloor);

  // 3. Temple Torii Gateways & Stone Lantern Pillars around Courtyard Perimeter
  const darkWoodMat = new THREE.MeshStandardMaterial({
    color: 0x2b1714,
    roughness: 0.72,
    metalness: 0.08,
  });
  const lanternStoneMat = new THREE.MeshStandardMaterial({
    color: 0x262b36,
    roughness: 0.84,
    metalness: 0.1,
  });
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xff9d3b,
  });
  materials.push(darkWoodMat, lanternStoneMat, flameMat);

  const pillarGeo = new THREE.BoxGeometry(0.65, 3.1, 0.65);
  const capGeo = new THREE.BoxGeometry(1.15, 0.25, 1.15);
  const flameGeo = new THREE.OctahedronGeometry(0.26, 1);
  geometries.push(pillarGeo, capGeo, flameGeo);

  const flames: THREE.Mesh[] = [];
  const pillarCount = 8;
  for (let i = 0; i < pillarCount; i++) {
    const angle = (i / pillarCount) * Math.PI * 2 + Math.PI / 8;
    const rad = 12.6;
    const px = Math.cos(angle) * rad;
    const pz = Math.sin(angle) * rad;

    const pillarGroup = new THREE.Group();
    pillarGroup.position.set(px, -1.2, pz);
    pillarGroup.lookAt(0, -1.2, 0);

    const base = new THREE.Mesh(capGeo, lanternStoneMat);
    base.position.y = 0.125;
    base.castShadow = true;
    base.receiveShadow = true;

    const col = new THREE.Mesh(pillarGeo, lanternStoneMat);
    col.position.y = 1.68;
    col.castShadow = true;

    const bowl = new THREE.Mesh(capGeo, bronzeMat);
    bowl.position.y = 3.25;

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.y = 3.68;
    flames.push(flame);

    pillarGroup.add(base, col, bowl, flame);
    group.add(pillarGroup);
  }

  // Grand background Torii archway behind the arena (-Z horizon backdrop)
  const toriiGroup = new THREE.Group();
  toriiGroup.position.set(0, -1.2, -16.5);
  const tPostGeo = new THREE.CylinderGeometry(0.42, 0.52, 8.2, 14);
  const tTopBeamGeo = new THREE.BoxGeometry(11.6, 0.68, 0.85);
  const tSubBeamGeo = new THREE.BoxGeometry(9.6, 0.44, 0.62);
  geometries.push(tPostGeo, tTopBeamGeo, tSubBeamGeo);

  const leftPost = new THREE.Mesh(tPostGeo, darkWoodMat);
  leftPost.position.set(-4.1, 4.1, 0);
  const rightPost = new THREE.Mesh(tPostGeo, darkWoodMat);
  rightPost.position.set(4.1, 4.1, 0);
  const topBeam = new THREE.Mesh(tTopBeamGeo, darkWoodMat);
  topBeam.position.set(0, 7.9, 0);
  const subBeam = new THREE.Mesh(tSubBeamGeo, bronzeMat);
  subBeam.position.set(0, 6.45, 0);
  toriiGroup.add(leftPost, rightPost, topBeam, subBeam);
  group.add(toriiGroup);

  // 4. Natural Distant Mountain Ridge Ring & Instanced Pine/Bamboo Grove
  const mountainMat = new THREE.MeshStandardMaterial({
    color: 0x131926,
    roughness: 0.96,
    metalness: 0.02,
    flatShading: true,
  });
  materials.push(mountainMat);

  const peakGeo = new THREE.ConeGeometry(16, 22, 7);
  geometries.push(peakGeo);
  const peakCount = 24;
  const peakMesh = new THREE.InstancedMesh(peakGeo, mountainMat, peakCount);
  const dummy = new THREE.Object3D();
  const peakColor = new THREE.Color();

  for (let i = 0; i < peakCount; i++) {
    const a = (i / peakCount) * Math.PI * 2;
    const dist = 56 + (i % 3) * 14;
    dummy.position.set(Math.cos(a) * dist, -1.5, Math.sin(a) * dist);
    const sx = 0.85 + ((i * 37) % 10) * 0.08;
    const sy = 0.7 + ((i * 53) % 10) * 0.14;
    dummy.scale.set(sx, sy, sx * 0.9);
    dummy.rotation.y = a + i * 0.4;
    dummy.updateMatrix();
    peakMesh.setMatrixAt(i, dummy.matrix);
    peakColor.setHSL(0.61, 0.22, 0.09 + (i % 4) * 0.015);
    peakMesh.setColorAt(i, peakColor);
  }
  peakMesh.computeBoundingSphere();
  group.add(peakMesh);

  // Instanced Bamboo / Pine perimeter grove outside courtyard
  const bambooGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.5, 6);
  const bambooMat = new THREE.MeshStandardMaterial({
    color: 0x1c2b22,
    roughness: 0.86,
    metalness: 0.02,
  });
  geometries.push(bambooGeo);
  materials.push(bambooMat);
  const bambooCount = 64;
  const bambooMesh = new THREE.InstancedMesh(bambooGeo, bambooMat, bambooCount);

  for (let i = 0; i < bambooCount; i++) {
    const a = (i / bambooCount) * Math.PI * 2 + (i % 2) * 0.04;
    // Leave front camera corridor slightly open
    if (Math.sin(a) > 0.78 && Math.abs(Math.cos(a)) < 0.45) {
      dummy.scale.set(0.001, 0.001, 0.001);
      dummy.position.set(0, -10, 0);
    } else {
      const r = 18.5 + (i % 5) * 3.2;
      const hScale = 0.75 + ((i * 19) % 10) * 0.06;
      dummy.position.set(Math.cos(a) * r, -1.2 + 3.5 * hScale, Math.sin(a) * r);
      dummy.scale.set(0.9 + (i % 3) * 0.12, hScale, 0.9 + (i % 3) * 0.12);
      dummy.rotation.set(((i % 5) - 2) * 0.02, i * 0.5, ((i % 3) - 1) * 0.02);
    }
    dummy.updateMatrix();
    bambooMesh.setMatrixAt(i, dummy.matrix);
    peakColor.setHSL(0.38, 0.28, 0.12 + (i % 4) * 0.025);
    bambooMesh.setColorAt(i, peakColor);
  }
  bambooMesh.computeBoundingSphere();
  group.add(bambooMesh);

  // 5. Floating Ambient Embers (instanced or points)
  const emberCount = 80;
  const emberPos = new Float32Array(emberCount * 3);
  const emberPhase = new Float32Array(emberCount);
  for (let i = 0; i < emberCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 3 + Math.random() * 14;
    emberPos[i * 3] = Math.cos(a) * r;
    emberPos[i * 3 + 1] = Math.random() * 6.5;
    emberPos[i * 3 + 2] = Math.sin(a) * r;
    emberPhase[i] = Math.random() * Math.PI * 2;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const emberMat = new THREE.PointsMaterial({
    color: 0xffa94d,
    size: 0.09,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  geometries.push(emberGeo);
  materials.push(emberMat);
  const embers = new THREE.Points(emberGeo, emberMat);
  group.add(embers);

  scene.add(group);

  const update = (elapsed: number) => {
    // Flicker brazier lights & flame shapes organically
    const f1 = 1 + Math.sin(elapsed * 7.3) * 0.12 + Math.cos(elapsed * 13.1) * 0.06;
    const f2 = 1 + Math.cos(elapsed * 6.8) * 0.12 + Math.sin(elapsed * 11.7) * 0.06;
    brazierLightL.intensity = 8.2 * f1;
    brazierLightR.intensity = 8.2 * f2;

    for (let i = 0; i < flames.length; i++) {
      const fl = flames[i];
      const s = 0.9 + Math.sin(elapsed * 9 + i * 1.3) * 0.18;
      fl.scale.set(0.95, s * 1.25, 0.95);
      fl.rotation.y = elapsed * 1.5 + i;
    }

    // Drift embers upward
    const attr = emberGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < emberCount; i++) {
      let y = attr.getY(i) + 0.012;
      if (y > 7.2) y = 0.2;
      attr.setY(i, y);
      attr.setX(i, attr.getX(i) + Math.sin(elapsed * 1.2 + emberPhase[i]) * 0.004);
    }
    attr.needsUpdate = true;
  };

  const dispose = () => {
    scene.remove(group);
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return { group, update, dispose };
}
