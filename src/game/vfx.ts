import * as THREE from 'three';

interface Particle {
  active: boolean;
  life: number;
  maxLife: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  gravity: number;
  r: number;
  g: number;
  b: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
  maxScale: number;
}

export class CombatVfxPool {
  private particles: Particle[] = [];
  private maxParticles = 180;
  private mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private tempColor = new THREE.Color();
  private rings: ShockRing[] = [];
  private ringGeo: THREE.RingGeometry;
  private particleGeo: THREE.OctahedronGeometry;
  private particleMat: THREE.MeshBasicMaterial;
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    this.particleGeo = new THREE.OctahedronGeometry(0.065, 0);
    this.particleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
    });
    this.mesh = new THREE.InstancedMesh(this.particleGeo, this.particleMat, this.maxParticles);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 0.3,
        px: 0,
        py: -20,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 1,
        gravity: 9.8,
        r: 1,
        g: 1,
        b: 1,
      });
      this.dummy.position.set(0, -50, 0);
      this.dummy.scale.set(0.0001, 0.0001, 0.0001);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.tempColor.setRGB(1, 1, 1));
    }
    scene.add(this.mesh);

    // Pooled shockwave rings
    this.ringGeo = new THREE.RingGeometry(0.28, 0.42, 28);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const rMesh = new THREE.Mesh(this.ringGeo, mat);
      rMesh.visible = false;
      scene.add(rMesh);
      this.rings.push({
        mesh: rMesh,
        active: false,
        life: 0,
        maxLife: 0.32,
        maxScale: 2.2,
      });
    }
  }

  private spawnParticle(
    px: number,
    py: number,
    pz: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    maxLife: number,
    gravity: number,
    r: number,
    g: number,
    b: number
  ) {
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.life = 0;
        p.maxLife = maxLife;
        p.px = px;
        p.py = py;
        p.pz = pz;
        p.vx = vx;
        p.vy = vy;
        p.vz = vz;
        p.size = size;
        p.gravity = gravity;
        p.r = r;
        p.g = g;
        p.b = b;
        return;
      }
    }
  }

  spawnHitSparks(x: number, y: number, z: number, heavy: boolean, blocked: boolean) {
    const count = blocked ? 12 : heavy ? 26 : 14;
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.35) * Math.PI;
      const speed = (heavy ? 5.5 : 3.5) + Math.random() * 4.5;
      const vx = Math.cos(theta) * Math.cos(phi) * speed;
      const vy = Math.sin(phi) * speed + 1.5;
      const vz = Math.sin(theta) * Math.cos(phi) * speed;

      if (blocked) {
        this.spawnParticle(x, y, z, vx, vy, vz, 0.85, 0.22, 6, 0.35, 0.78, 1.0);
      } else if (heavy) {
        const isGold = i % 2 === 0;
        this.spawnParticle(
          x,
          y,
          z,
          vx,
          vy,
          vz,
          1.35,
          0.34,
          9.0,
          1.0,
          isGold ? 0.72 : 0.32,
          isGold ? 0.16 : 0.08
        );
      } else {
        this.spawnParticle(x, y, z, vx, vy, vz, 0.95, 0.24, 8.0, 1.0, 0.82, 0.38);
      }
    }

    if (heavy || blocked) {
      this.spawnShockRing(
        x,
        y,
        z,
        blocked ? 0x38bdf8 : 0xff7b29,
        blocked ? 1.5 : 2.5,
        true
      );
    }
  }

  spawnDustPuff(x: number, z: number, count = 8) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.8 + Math.random() * 1.9;
      this.spawnParticle(
        x + Math.cos(a) * 0.15,
        0.08,
        z + Math.sin(a) * 0.15,
        Math.cos(a) * sp,
        0.4 + Math.random() * 1.1,
        Math.sin(a) * sp,
        1.4 + Math.random() * 0.8,
        0.42,
        -0.5,
        0.52,
        0.49,
        0.45
      );
    }
  }

  spawnShockRing(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    maxScale = 2.6,
    faceCamera = false
  ) {
    for (const r of this.rings) {
      if (!r.active) {
        r.active = true;
        r.life = 0;
        r.maxLife = 0.28;
        r.maxScale = maxScale;
        r.mesh.visible = true;
        r.mesh.position.set(x, y, z);
        if (faceCamera) {
          r.mesh.rotation.set(0, 0, 0);
        } else {
          r.mesh.rotation.set(-Math.PI / 2, 0, 0);
        }
        r.mesh.scale.set(0.35, 0.35, 0.35);
        const mat = r.mesh.material as THREE.MeshBasicMaterial;
        mat.color.setHex(colorHex);
        mat.opacity = 0.9;
        return;
      }
    }
  }

  update(dt: number, cameraPos: THREE.Vector3) {
    let anyParticleChanged = false;
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyParticleChanged = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.set(0.0001, 0.0001, 0.0001);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      p.vy -= p.gravity * dt;
      p.px += p.vx * dt;
      p.py = Math.max(0.03, p.py + p.vy * dt);
      p.pz += p.vz * dt;

      const t = p.life / p.maxLife;
      const scale = p.size * (1 - t * 0.85);
      this.dummy.position.set(p.px, p.py, p.pz);
      this.dummy.rotation.set(p.life * 8, p.life * 6, 0);
      this.dummy.scale.set(scale, scale, scale);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.tempColor.setRGB(p.r * (1 - t * 0.4), p.g * (1 - t * 0.4), p.b * (1 - t * 0.4));
      this.mesh.setColorAt(i, this.tempColor);
    }

    if (anyParticleChanged) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      r.life += dt;
      if (r.life >= r.maxLife) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const p = r.life / r.maxLife;
      const s = THREE.MathUtils.lerp(0.35, r.maxScale, 1 - Math.pow(1 - p, 3));
      r.mesh.scale.set(s, s, s);
      if (Math.abs(r.mesh.rotation.x) < 0.1) {
        r.mesh.lookAt(cameraPos);
      }
      const mat = r.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - p) * 0.85;
    }
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.ringGeo.dispose();
    this.rings.forEach((r) => {
      this.scene.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
    });
  }
}
