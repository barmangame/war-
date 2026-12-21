import * as THREE from "three";
import { groundHeightAt } from "./terrainMath";
import type { ProceduralTextures } from "./textures";
import type { AmmoSpec, AmmoType } from "./types";

interface ParticleSlot {
  active: boolean;
  kind: "smoke" | "fire" | "spark" | "debris" | "dust";
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  age: number;
  life: number;
  sizeStart: number;
  sizeEnd: number;
  r: number; g: number; b: number;
  rx: number; ry: number; rz: number;
  vrx: number; vry: number;
}

interface SabotPetal {
  mesh: THREE.Mesh;
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  age: number;
  life: number;
}

interface ShellCasing {
  mesh: THREE.Group;
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  age: number;
  life: number;
  bounced: boolean;
}

export interface ProjectileMeta {
  owner: "player" | "ally" | "enemy";
  tankId: string;
  enemyId?: string;
  isMg?: boolean;
}

export interface ActiveProjectile {
  active: boolean;
  ammo: AmmoType;
  spec: AmmoSpec;
  owner: "player" | "ally" | "enemy";
  attackerTankId: string;
  enemyId?: string;
  isMg?: boolean;
  mesh: THREE.Group;
  tracerLight: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  sabotSpawned: boolean;
  spinAngle: number;
  trailTimer: number;
  prevPos: THREE.Vector3;
}

interface ShockRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
}

interface TracerSeg {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
}

export interface EffectsSystem {
  triggerMuzzleBlast: (
    pos: THREE.Vector3,
    dir: THREE.Vector3,
    spec: AmmoSpec
  ) => void;
  spawnProjectile: (
    pos: THREE.Vector3,
    dir: THREE.Vector3,
    spec: AmmoSpec,
    meta?: ProjectileMeta
  ) => ActiveProjectile;
  spawnEjectedCasing: (
    pos: THREE.Vector3,
    dir: THREE.Vector3,
    right: THREE.Vector3,
    spec: AmmoSpec
  ) => void;
  spawnImpact: (
    pos: THREE.Vector3,
    normal: THREE.Vector3,
    spec: AmmoSpec,
    kind: "ground" | "steel" | "prop"
  ) => void;
  spawnTrackMark: (x: number, z: number, yaw: number) => void;
  spawnExhaustSmoke: (pos: THREE.Vector3, intensity: number) => void;
  spawnSmokeScreen: (center: THREE.Vector3, forward: THREE.Vector3) => void;
  spawnArtilleryFlare: (pos: THREE.Vector3) => void;
  spawnTracerLine: (from: THREE.Vector3, to: THREE.Vector3, colorHex: number, thickness?: number, life?: number) => void;
  spawnAmmoRackExplosion: (pos: THREE.Vector3) => void;
  updateMuzzleWisp: (pos: THREE.Vector3, dt: number) => void;
  getLatestProjectile: () => ActiveProjectile | null;
  update: (dt: number, elapsed: number, camera: THREE.Camera) => void;
  activeProjectiles: ActiveProjectile[];
  dispose: () => void;
}

function buildAmmoVisual(ammo: AmmoType, spec: AmmoSpec, shared: {
  dartMat: THREE.MeshStandardMaterial;
  brassMat: THREE.MeshStandardMaterial;
  steelDarkMat: THREE.MeshStandardMaterial;
  copperMat: THREE.MeshStandardMaterial;
}): { group: THREE.Group; tracer: THREE.Mesh } {
  const group = new THREE.Group();
  const tracerMat = new THREE.MeshBasicMaterial({
    color: spec.tracerColor,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  if (ammo === "apfsds") {
    // Sleek tungsten fin-stabilized dart pointing along -Z
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.038, 1.35, 10).rotateX(Math.PI / 2),
      shared.dartMat
    );
    group.add(rod);
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.038, 0.42, 10).rotateX(-Math.PI / 2),
      shared.dartMat
    );
    tip.position.z = -0.88;
    group.add(tip);
    // 4 cruciform tail stabilizer fins
    const finGeo = new THREE.BoxGeometry(0.015, 0.28, 0.28);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(finGeo, shared.brassMat);
      f.position.z = 0.56;
      f.rotation.z = (i * Math.PI) / 4;
      group.add(f);
    }
    const tracer = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.9, 10).rotateX(Math.PI / 2),
      tracerMat
    );
    tracer.position.z = 1.05;
    group.add(tracer);
    return { group, tracer };
  }

  if (ammo === "he") {
    // Heavy brass-and-steel high-explosive ogive shell
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.115, 0.85, 14).rotateX(Math.PI / 2),
      shared.steelDarkMat
    );
    group.add(body);
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.48, 14).rotateX(-Math.PI / 2),
      shared.copperMat
    );
    nose.position.z = -0.66;
    group.add(nose);
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.122, 0.122, 0.14, 14).rotateX(Math.PI / 2),
      shared.brassMat
    );
    band.position.z = 0.18;
    group.add(band);
    const tracer = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 1.05, 12).rotateX(Math.PI / 2),
      tracerMat
    );
    tracer.position.z = 0.94;
    group.add(tracer);
    return { group, tracer };
  }

  // INC thermal canister shell
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.1, 0.78, 12).rotateX(Math.PI / 2),
    shared.brassMat
  );
  group.add(body);
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.115, 12, 10),
    tracerMat
  );
  core.position.z = -0.45;
  group.add(core);
  const tracer = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 1.2, 10).rotateX(Math.PI / 2),
    tracerMat
  );
  tracer.position.z = 0.98;
  group.add(tracer);
  return { group, tracer };
}

export function createEffectsSystem(
  scene: THREE.Scene,
  textures: ProceduralTextures,
  isSoftwareGl: boolean
): EffectsSystem {
  const disposables: Array<{ dispose: () => void }> = [];
  const _vec3 = new THREE.Vector3();
  const _vec3b = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _zAxis = new THREE.Vector3(0, 0, -1);
  const _dummy = new THREE.Object3D();
  const _color = new THREE.Color();

  // Shared materials for shells & debris
  const dartMat = new THREE.MeshStandardMaterial({ color: 0xe6e8eb, metalness: 0.96, roughness: 0.16 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xdba848, metalness: 0.92, roughness: 0.22 });
  const steelDarkMat = new THREE.MeshStandardMaterial({ color: 0x3b3d38, metalness: 0.78, roughness: 0.34 });
  const copperMat = new THREE.MeshStandardMaterial({ color: 0xc96c38, metalness: 0.85, roughness: 0.28 });
  const sabotMat = new THREE.MeshStandardMaterial({ color: 0x8f8772, metalness: 0.6, roughness: 0.48 });
  disposables.push(dartMat, brassMat, steelDarkMat, copperMat, sabotMat);

  // --- 1. MUZZLE BLAST RIG (forward cone + twin side muzzle-brake jets + flash light!) ---
  const muzzleGroup = new THREE.Group();
  muzzleGroup.visible = false;
  scene.add(muzzleGroup);

  const flashConeMat = new THREE.MeshBasicMaterial({
    color: 0xffdd94,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flashSideMat = flashConeMat.clone();
  const fwdJetGeo = new THREE.ConeGeometry(0.65, 3.8, 12, 1, true);
  fwdJetGeo.translate(0, -1.9, 0);
  fwdJetGeo.rotateX(Math.PI / 2); // cone tip points toward -Z
  const fwdJet = new THREE.Mesh(fwdJetGeo, flashConeMat);
  muzzleGroup.add(fwdJet);

  const sideJetGeo = new THREE.ConeGeometry(0.55, 2.5, 10, 1, true);
  sideJetGeo.translate(0, -1.25, 0);
  const jetL = new THREE.Mesh(sideJetGeo, flashSideMat);
  jetL.rotation.z = -Math.PI / 2 - 0.3;
  jetL.position.set(-0.2, 0, 0.25);
  muzzleGroup.add(jetL);
  const jetR = new THREE.Mesh(sideJetGeo, flashSideMat);
  jetR.rotation.z = Math.PI / 2 + 0.3;
  jetR.position.set(0.2, 0, 0.25);
  muzzleGroup.add(jetR);

  const muzzleSpriteMat = new THREE.SpriteMaterial({
    map: textures.flareGlow,
    color: 0xffe09c,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const muzzleSprite = new THREE.Sprite(muzzleSpriteMat);
  muzzleSprite.scale.set(4.8, 4.8, 1);
  muzzleGroup.add(muzzleSprite);

  const muzzleLight = new THREE.PointLight(0xffb854, 0, 28, 1.8);
  scene.add(muzzleLight);
  let muzzleFlashTimer = 0;
  let muzzleWispTimer = 0;
  disposables.push(flashConeMat, flashSideMat, fwdJetGeo, sideJetGeo, muzzleSpriteMat);

  // Brief impact flash light
  const impactLight = new THREE.PointLight(0xff9238, 0, 32, 1.7);
  scene.add(impactLight);
  let impactLightTimer = 0;

  // --- 2. EXPANDING SUPERSONIC SHOCK RINGS POOL ---
  const ringGeo = new THREE.TorusGeometry(1.0, 0.032, 8, 36);
  disposables.push(ringGeo);
  const shockRings: ShockRing[] = [];
  for (let i = 0; i < 8; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd296,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    shockRings.push({ mesh, mat, active: false, age: 0, life: 0.35, startScale: 0.4, endScale: 4.5 });
    disposables.push(mat);
  }
  const spawnShockRing = (
    pos: THREE.Vector3,
    dir: THREE.Vector3,
    startS: number,
    endS: number,
    life: number,
    colorHex: number
  ) => {
    const slot = shockRings.find((r) => !r.active) ?? shockRings[0];
    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.startScale = startS;
    slot.endScale = endS;
    slot.mat.color.setHex(colorHex);
    slot.mesh.position.copy(pos);
    slot.mesh.quaternion.setFromUnitVectors(_zAxis, dir);
    slot.mesh.scale.setScalar(startS);
    slot.mesh.visible = true;
  };

  // --- 3. TRACER RIBBON SEGMENTS POOL (Glowing path left behind flying shell!) ---
  const tracerSegGeo = new THREE.CylinderGeometry(0.055, 0.025, 1.0, 6);
  tracerSegGeo.rotateX(Math.PI / 2);
  disposables.push(tracerSegGeo);
  const tracerSegs: TracerSeg[] = [];
  for (let i = 0; i < 90; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffe49e,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(tracerSegGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    tracerSegs.push({ mesh, mat, active: false, age: 0, life: 0.35 });
    disposables.push(mat);
  }
  let tracerCursor = 0;
  const spawnTracerSeg = (from: THREE.Vector3, to: THREE.Vector3, colorHex: number, thickness: number, life: number) => {
    const seg = tracerSegs[tracerCursor++ % tracerSegs.length];
    seg.active = true;
    seg.age = 0;
    seg.life = life;
    seg.mat.color.setHex(colorHex);
    seg.mat.opacity = 0.85;
    _vec3.subVectors(to, from);
    const len = _vec3.length();
    if (len < 0.05) return;
    seg.mesh.position.copy(from).addScaledVector(_vec3, 0.5);
    _vec3b.copy(_vec3).divideScalar(len);
    seg.mesh.quaternion.setFromUnitVectors(_zAxis, _vec3b);
    seg.mesh.scale.set(thickness, thickness, len * 1.15);
    seg.mesh.visible = true;
  };

  // --- 4. DISCARDING SABOT PETALS POOL (APFSDS separation!) ---
  const petalGeo = new THREE.BoxGeometry(0.11, 0.06, 0.42);
  disposables.push(petalGeo);
  const sabotPetals: SabotPetal[] = [];
  for (let i = 0; i < 18; i++) {
    const mesh = new THREE.Mesh(petalGeo, sabotMat);
    mesh.visible = false;
    scene.add(mesh);
    sabotPetals.push({
      mesh,
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rotVel: new THREE.Vector3(),
      age: 0,
      life: 1.6,
    });
  }
  const spawnSabotSeparation = (pos: THREE.Vector3, vel: THREE.Vector3) => {
    const forward = _vec3.copy(vel).normalize();
    const upRef = _vec3b.set(0, 1, 0);
    if (Math.abs(forward.dot(upRef)) > 0.9) upRef.set(1, 0, 0);
    const right = new THREE.Vector3().crossVectors(forward, upRef).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();

    for (let i = 0; i < 3; i++) {
      const slot = sabotPetals.find((p) => !p.active);
      if (!slot) break;
      const angle = (i / 3) * Math.PI * 2 + 0.4;
      const radialX = Math.cos(angle);
      const radialY = Math.sin(angle);
      slot.active = true;
      slot.age = 0;
      slot.life = 1.65;
      slot.pos.copy(pos);
      slot.vel
        .copy(vel)
        .multiplyScalar(0.45)
        .addScaledVector(right, radialX * (7.5 + Math.random() * 2.5))
        .addScaledVector(up, radialY * (7.5 + Math.random() * 2.5));
      slot.rotVel.set(
        (Math.random() - 0.5) * 28,
        (Math.random() - 0.5) * 28,
        (Math.random() - 0.5) * 28
      );
      slot.mesh.position.copy(slot.pos);
      slot.mesh.visible = true;
    }
  };

  // --- 5. EJECTED BRASS SHELL CASING POOL ---
  const casings: ShellCasing[] = [];
  const casingBodyGeo = new THREE.CylinderGeometry(0.088, 0.095, 0.58, 12).rotateX(Math.PI / 2);
  const casingRimGeo = new THREE.CylinderGeometry(0.112, 0.112, 0.05, 12).rotateX(Math.PI / 2);
  disposables.push(casingBodyGeo, casingRimGeo);
  for (let i = 0; i < 8; i++) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(casingBodyGeo, brassMat));
    const rim = new THREE.Mesh(casingRimGeo, copperMat);
    rim.position.z = 0.27;
    g.add(rim);
    g.visible = false;
    scene.add(g);
    casings.push({
      mesh: g,
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rotVel: new THREE.Vector3(),
      age: 0,
      life: 4.5,
      bounced: false,
    });
  }

  // --- 6. ZERO-GC INSTANCED PARTICLE POOL (SMOKE, FIRE, SPARKS, DEBRIS) ---
  const maxParticles = isSoftwareGl ? 240 : 420;
  const particles: ParticleSlot[] = [];
  for (let i = 0; i < maxParticles; i++) {
    particles.push({
      active: false, kind: "smoke",
      x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0,
      age: 0, life: 1, sizeStart: 1, sizeEnd: 2,
      r: 1, g: 1, b: 1, rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0,
    });
  }
  let pCursor = 0;

  // Smoke & fire billboards
  const quadGeo = new THREE.PlaneGeometry(1, 1);
  const smokeInstMat = new THREE.MeshBasicMaterial({
    map: textures.smokePuff,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    color: 0xffffff,
  });
  const smokeMesh = new THREE.InstancedMesh(quadGeo, smokeInstMat, maxParticles);
  smokeMesh.frustumCulled = false;
  scene.add(smokeMesh);

  // Additive fireball & sparks
  const sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.85);
  const sparkInstMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.95,
  });
  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkInstMat, maxParticles);
  sparkMesh.frustumCulled = false;
  scene.add(sparkMesh);

  // Desert dirt / debris clods
  const debrisGeo = new THREE.DodecahedronGeometry(0.22, 0);
  const debrisInstMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.05,
  });
  const debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisInstMat, 120);
  debrisMesh.frustumCulled = false;
  scene.add(debrisMesh);
  disposables.push(quadGeo, smokeInstMat, sparkGeo, sparkInstMat, debrisGeo, debrisInstMat);

  const spawnParticle = (opts: Omit<ParticleSlot, "active" | "age" | "rx" | "ry" | "rz" | "vrx" | "vry">) => {
    const slot = particles[pCursor++ % maxParticles];
    slot.active = true;
    slot.age = 0;
    slot.kind = opts.kind;
    slot.x = opts.x; slot.y = opts.y; slot.z = opts.z;
    slot.vx = opts.vx; slot.vy = opts.vy; slot.vz = opts.vz;
    slot.life = opts.life;
    slot.sizeStart = opts.sizeStart; slot.sizeEnd = opts.sizeEnd;
    slot.r = opts.r; slot.g = opts.g; slot.b = opts.b;
    slot.rx = Math.random() * Math.PI * 2;
    slot.ry = Math.random() * Math.PI * 2;
    slot.rz = Math.random() * Math.PI * 2;
    slot.vrx = (Math.random() - 0.5) * 9;
    slot.vry = (Math.random() - 0.5) * 9;
  };

  // --- 7. PERSISTENT SCORCH CRATERS & TRACK MARK DECALS ---
  const scorchCount = 24;
  const scorchGeo = new THREE.PlaneGeometry(1, 1);
  scorchGeo.rotateX(-Math.PI / 2);
  const scorchMat = new THREE.MeshBasicMaterial({
    map: textures.scorchDecal,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const scorchMesh = new THREE.InstancedMesh(scorchGeo, scorchMat, scorchCount);
  scorchMesh.frustumCulled = false;
  let scorchCursor = 0;
  for (let i = 0; i < scorchCount; i++) {
    _dummy.position.set(0, -100, 0);
    _dummy.scale.setScalar(0.01);
    _dummy.updateMatrix();
    scorchMesh.setMatrixAt(i, _dummy.matrix);
  }
  scorchMesh.instanceMatrix.needsUpdate = true;
  scene.add(scorchMesh);

  const trackMarkCount = 160;
  const tmGeo = new THREE.PlaneGeometry(3.85, 1.35);
  tmGeo.rotateX(-Math.PI / 2);
  const tmMat = new THREE.MeshBasicMaterial({
    map: textures.trackMark,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const trackMarks = new THREE.InstancedMesh(tmGeo, tmMat, trackMarkCount);
  trackMarks.frustumCulled = false;
  let tmCursor = 0;
  for (let i = 0; i < trackMarkCount; i++) {
    _dummy.position.set(0, -100, 0);
    _dummy.updateMatrix();
    trackMarks.setMatrixAt(i, _dummy.matrix);
  }
  trackMarks.instanceMatrix.needsUpdate = true;
  scene.add(trackMarks);
  disposables.push(scorchGeo, scorchMat, tmGeo, tmMat);

  // Ambient drifting desert dust motes
  const dustCount = isSoftwareGl ? 60 : 120;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (Math.random() - 0.5) * 110;
    dustPositions[i * 3 + 1] = 0.6 + Math.random() * 14;
    dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 110;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xe8c796,
    size: 0.42,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  scene.add(dustPoints);
  disposables.push(dustGeo, dustMat);

  const activeProjectiles: ActiveProjectile[] = [];
  let latestProjectile: ActiveProjectile | null = null;
  let wispAccum = 0;

  return {
    activeProjectiles,
    getLatestProjectile: () => (latestProjectile && latestProjectile.active ? latestProjectile : null),

    triggerMuzzleBlast: (pos: THREE.Vector3, dir: THREE.Vector3, spec: AmmoSpec) => {
      muzzleGroup.position.copy(pos);
      muzzleGroup.quaternion.setFromUnitVectors(_zAxis, dir);
      muzzleGroup.visible = true;
      muzzleGroup.scale.setScalar(spec.id === "he" ? 1.25 : 1.0);
      flashConeMat.color.setHex(spec.flashColor);
      flashSideMat.color.setHex(spec.flashColor);
      muzzleSpriteMat.color.setHex(spec.flashColor);
      muzzleLight.position.copy(pos).addScaledVector(dir, 0.8);
      muzzleLight.color.setHex(spec.flashColor);
      muzzleLight.intensity = 18;
      muzzleFlashTimer = 0.11;
      muzzleWispTimer = 2.4;

      // Supersonic barrel shockwave ring perpendicular to firing line!
      spawnShockRing(pos, dir, 0.45, 5.2, 0.28, spec.flashColor);

      // Overpressure ground dust wave right beneath the muzzle!
      const groundUnder = _vec3.set(pos.x + dir.x * 2.5, groundHeightAt(pos.x + dir.x * 2.5, pos.z + dir.z * 2.5) + 0.18, pos.z + dir.z * 2.5);
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2 + Math.random() * 0.2;
        const spd = 4.5 + Math.random() * 6.5;
        spawnParticle({
          kind: "smoke",
          x: groundUnder.x + Math.cos(ang) * 0.8,
          y: groundUnder.y,
          z: groundUnder.z + Math.sin(ang) * 0.8,
          vx: Math.cos(ang) * spd + dir.x * 2.2,
          vy: 1.2 + Math.random() * 2.2,
          vz: Math.sin(ang) * spd + dir.z * 2.2,
          life: 1.15 + Math.random() * 0.65,
          sizeStart: 0.9,
          sizeEnd: 3.4,
          r: 0.78, g: 0.64, b: 0.46,
        });
      }

      // Billowing forward & side muzzle-brake smoke clouds
      const right = _vec3b.set(-dir.z, 0, dir.x).normalize();
      for (let i = 0; i < 18; i++) {
        const side = i < 6 ? 0 : i % 2 === 0 ? 1 : -1;
        const spd = 8 + Math.random() * 14;
        spawnParticle({
          kind: "smoke",
          x: pos.x + (Math.random() - 0.5) * 0.4,
          y: pos.y + (Math.random() - 0.5) * 0.3,
          z: pos.z + (Math.random() - 0.5) * 0.4,
          vx: dir.x * (side === 0 ? spd : 2.5) + right.x * side * spd * 0.7 + (Math.random() - 0.5) * 3,
          vy: dir.y * 4 + 0.8 + Math.random() * 2.5,
          vz: dir.z * (side === 0 ? spd : 2.5) + right.z * side * spd * 0.7 + (Math.random() - 0.5) * 3,
          life: 0.9 + Math.random() * 0.9,
          sizeStart: 0.65,
          sizeEnd: 3.8 + Math.random() * 1.4,
          r: 0.62, g: 0.58, b: 0.52,
        });
      }

      // Bright incandescent muzzle sparks ejected forward
      for (let i = 0; i < 18; i++) {
        const spd = 16 + Math.random() * 28;
        spawnParticle({
          kind: "spark",
          x: pos.x, y: pos.y, z: pos.z,
          vx: dir.x * spd + (Math.random() - 0.5) * 9,
          vy: dir.y * spd + (Math.random() - 0.5) * 6,
          vz: dir.z * spd + (Math.random() - 0.5) * 9,
          life: 0.16 + Math.random() * 0.22,
          sizeStart: 0.85,
          sizeEnd: 0.15,
          r: 1.0, g: 0.85, b: 0.48,
        });
      }
    },

    spawnProjectile: (
      pos: THREE.Vector3,
      dir: THREE.Vector3,
      spec: AmmoSpec,
      meta?: ProjectileMeta
    ): ActiveProjectile => {
      const owner = meta?.owner ?? "player";
      const visualSpec =
        owner === "enemy"
          ? { ...spec, tracerColor: 0xff4532 }
          : owner === "ally"
            ? { ...spec, tracerColor: 0x65e68b }
            : spec;
      const { group, tracer } = buildAmmoVisual(spec.id, visualSpec, {
        dartMat, brassMat, steelDarkMat, copperMat,
      });
      if (meta?.isMg) {
        group.scale.setScalar(0.32);
      }
      group.position.copy(pos);
      group.quaternion.setFromUnitVectors(_zAxis, dir);
      scene.add(group);

      const proj: ActiveProjectile = {
        active: true,
        ammo: spec.id,
        spec: visualSpec,
        owner,
        attackerTankId: meta?.tankId ?? "m74",
        enemyId: meta?.enemyId,
        isMg: meta?.isMg,
        mesh: group,
        tracerLight: tracer,
        pos: pos.clone(),
        vel: dir.clone().multiplyScalar(spec.muzzleSpeed),
        age: 0,
        maxAge: meta?.isMg ? 1.8 : 4.5,
        sabotSpawned: meta?.isMg ? true : false,
        spinAngle: 0,
        trailTimer: 0,
        prevPos: pos.clone(),
      };
      activeProjectiles.push(proj);
      if (owner === "player" && !meta?.isMg) {
        latestProjectile = proj;
      }
      return proj;
    },

    spawnEjectedCasing: (
      pos: THREE.Vector3,
      dir: THREE.Vector3,
      right: THREE.Vector3,
      _spec: AmmoSpec
    ) => {
      const slot = casings.find((c) => !c.active) ?? casings[0];
      slot.active = true;
      slot.age = 0;
      slot.life = 4.2;
      slot.bounced = false;
      slot.pos.copy(pos);
      slot.vel
        .copy(dir)
        .multiplyScalar(4.8 + Math.random() * 1.4)
        .addScaledVector(right, 1.5);
      slot.rotVel.set(12 + Math.random() * 6, 4 + Math.random() * 4, 8);
      slot.mesh.position.copy(slot.pos);
      slot.mesh.visible = true;

      // Tiny puff of cordite smoke from ejection chute
      for (let i = 0; i < 4; i++) {
        spawnParticle({
          kind: "smoke",
          x: pos.x, y: pos.y, z: pos.z,
          vx: dir.x * 1.6 + (Math.random() - 0.5),
          vy: 1.8 + Math.random(),
          vz: dir.z * 1.6 + (Math.random() - 0.5),
          life: 0.9,
          sizeStart: 0.35,
          sizeEnd: 1.4,
          r: 0.72, g: 0.7, b: 0.66,
        });
      }
    },

    spawnImpact: (pos: THREE.Vector3, normal: THREE.Vector3, spec: AmmoSpec, kind: "ground" | "steel" | "prop") => {
      const isHeavy = spec.id === "he" || kind === "prop";
      const radiusMul = spec.id === "he" ? 1.65 : spec.id === "inc" ? 1.25 : 0.85;

      // Flash point light at impact point
      impactLight.position.copy(pos).addScaledVector(normal, 1.2);
      impactLight.color.setHex(kind === "steel" ? 0xffefd0 : spec.flashColor);
      impactLight.intensity = isHeavy ? 26 : 16;
      impactLightTimer = 0.22;

      // Expanding blast shockwave ring
      spawnShockRing(
        _vec3.copy(pos).addScaledVector(normal, 0.2),
        normal,
        0.5,
        spec.blastRadius * 1.65,
        isHeavy ? 0.48 : 0.3,
        spec.id === "inc" ? 0x62f2ff : 0xffbb66
      );

      // Scorch crater decal on ground
      if (kind === "ground" || isHeavy) {
        const gy = groundHeightAt(pos.x, pos.z);
        _dummy.position.set(pos.x, gy + 0.04, pos.z);
        _dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
        const crSize = spec.blastRadius * (kind === "ground" ? 0.82 : 0.55);
        _dummy.scale.set(crSize, 1, crSize);
        _dummy.updateMatrix();
        scorchMesh.setMatrixAt(scorchCursor++ % scorchCount, _dummy.matrix);
        scorchMesh.instanceMatrix.needsUpdate = true;
      }

      // Fireball & billowing dark smoke column
      const smokeCount = isHeavy ? 24 : 12;
      for (let i = 0; i < smokeCount; i++) {
        const isFire = i < smokeCount * 0.4;
        const ang = Math.random() * Math.PI * 2;
        const spd = (1.5 + Math.random() * 8.5) * radiusMul;
        spawnParticle({
          kind: "smoke",
          x: pos.x + (Math.random() - 0.5) * 0.8,
          y: pos.y + 0.35 + Math.random() * 0.6,
          z: pos.z + (Math.random() - 0.5) * 0.8,
          vx: Math.cos(ang) * spd * 0.65,
          vy: (3.2 + Math.random() * 7.8) * radiusMul,
          vz: Math.sin(ang) * spd * 0.65,
          life: isFire ? 0.38 + Math.random() * 0.28 : 1.35 + Math.random() * 1.15,
          sizeStart: (isFire ? 1.4 : 1.1) * radiusMul,
          sizeEnd: (isFire ? 3.2 : 4.8) * radiusMul,
          r: isFire ? 1.0 : 0.22,
          g: isFire ? (spec.id === "inc" ? 0.82 : 0.58) : 0.19,
          b: isFire ? (spec.id === "inc" ? 0.98 : 0.18) : 0.16,
        });
      }

      // Golden-white ricochet sparks (extra violent on steel hits!)
      const sparkCount = kind === "steel" ? 28 : 16;
      for (let i = 0; i < sparkCount; i++) {
        const spd = (8 + Math.random() * 20) * (kind === "steel" ? 1.3 : 1.0);
        spawnParticle({
          kind: "spark",
          x: pos.x + normal.x * 0.2,
          y: pos.y + normal.y * 0.2,
          z: pos.z + normal.z * 0.2,
          vx: normal.x * spd * 0.5 + (Math.random() - 0.5) * spd,
          vy: Math.abs(normal.y * spd * 0.5) + 3 + Math.random() * 10,
          vz: normal.z * spd * 0.5 + (Math.random() - 0.5) * spd,
          life: 0.28 + Math.random() * 0.42,
          sizeStart: kind === "steel" ? 1.15 : 0.9,
          sizeEnd: 0.15,
          r: spec.id === "inc" ? 0.55 : 1.0,
          g: spec.id === "inc" ? 0.95 : 0.8,
          b: spec.id === "inc" ? 1.0 : 0.35,
        });
      }

      // Flying dirt / wood / steel debris clods
      const debCount = isHeavy ? 18 : 10;
      for (let i = 0; i < debCount; i++) {
        const spd = 5 + Math.random() * 12;
        const ang = Math.random() * Math.PI * 2;
        spawnParticle({
          kind: "debris",
          x: pos.x,
          y: pos.y + 0.25,
          z: pos.z,
          vx: Math.cos(ang) * spd,
          vy: 5.5 + Math.random() * 11,
          vz: Math.sin(ang) * spd,
          life: 0.9 + Math.random() * 0.7,
          sizeStart: 0.5 + Math.random() * 0.95,
          sizeEnd: 0.35,
          r: kind === "steel" ? 0.35 : 0.55,
          g: kind === "steel" ? 0.33 : 0.4,
          b: kind === "steel" ? 0.3 : 0.26,
        });
      }
    },

    spawnTrackMark: (x: number, z: number, yaw: number) => {
      const y = groundHeightAt(x, z) + 0.032;
      _dummy.position.set(x, y, z);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      trackMarks.setMatrixAt(tmCursor++ % trackMarkCount, _dummy.matrix);
      trackMarks.instanceMatrix.needsUpdate = true;
    },

    spawnExhaustSmoke: (pos: THREE.Vector3, intensity: number) => {
      spawnParticle({
        kind: "smoke",
        x: pos.x, y: pos.y, z: pos.z,
        vx: (Math.random() - 0.5) * 0.6,
        vy: 1.2 + intensity * 1.4,
        vz: (Math.random() - 0.5) * 0.6,
        life: 0.75 + intensity * 0.45,
        sizeStart: 0.32 + intensity * 0.15,
        sizeEnd: 1.55 + intensity * 0.6,
        r: 0.48, g: 0.44, b: 0.38,
      });
    },

    spawnSmokeScreen: (center: THREE.Vector3, forward: THREE.Vector3) => {
      const rightX = -forward.z;
      const rightZ = forward.x;
      // 4 forward mortar canister bursts creating a dense billowing white screen!
      const spreads = [-4.2, -1.5, 1.5, 4.2];
      for (let c = 0; c < spreads.length; c++) {
        const lat = spreads[c];
        const bx = center.x + forward.x * 7.5 + rightX * lat;
        const bz = center.z + forward.z * 7.5 + rightZ * lat;
        const by = groundHeightAt(bx, bz) + 0.6;
        for (let i = 0; i < 8; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 1.2 + Math.random() * 2.8;
          spawnParticle({
            kind: "smoke",
            x: bx + (Math.random() - 0.5) * 1.4,
            y: by + Math.random() * 1.2,
            z: bz + (Math.random() - 0.5) * 1.4,
            vx: Math.cos(ang) * spd,
            vy: 0.45 + Math.random() * 0.9,
            vz: Math.sin(ang) * spd,
            life: 6.5 + Math.random() * 3.5,
            sizeStart: 2.2,
            sizeEnd: 7.4 + Math.random() * 2.2,
            r: 0.88, g: 0.87, b: 0.84,
          });
        }
        // Flash sparks at smoke discharger pop
        for (let s = 0; s < 4; s++) {
          spawnParticle({
            kind: "spark",
            x: center.x, y: center.y + 2.1, z: center.z,
            vx: (forward.x * 9 + rightX * lat * 1.2) + (Math.random() - 0.5) * 3,
            vy: 5 + Math.random() * 3,
            vz: (forward.z * 9 + rightZ * lat * 1.2) + (Math.random() - 0.5) * 3,
            life: 0.28,
            sizeStart: 0.8,
            sizeEnd: 0.1,
            r: 1.0, g: 0.86, b: 0.52,
          });
        }
      }
    },

    spawnArtilleryFlare: (pos: THREE.Vector3) => {
      const gy = groundHeightAt(pos.x, pos.z);
      for (let i = 0; i < 12; i++) {
        spawnParticle({
          kind: "smoke",
          x: pos.x + (Math.random() - 0.5) * 1.6,
          y: gy + 0.5 + i * 0.35,
          z: pos.z + (Math.random() - 0.5) * 1.6,
          vx: (Math.random() - 0.5) * 1.4,
          vy: 2.4 + Math.random() * 2.0,
          vz: (Math.random() - 0.5) * 1.4,
          life: 2.6 + Math.random() * 0.9,
          sizeStart: 0.75,
          sizeEnd: 2.6,
          r: 1.0, g: 0.38, b: 0.14,
        });
      }
    },

    spawnTracerLine: (from: THREE.Vector3, to: THREE.Vector3, colorHex: number, thickness = 0.42, life = 0.18) => {
      spawnTracerSeg(from, to, colorHex, thickness, life);
    },

    spawnAmmoRackExplosion: (pos: THREE.Vector3) => {
      const up = _vec3b.set(0, 1, 0);
      spawnShockRing(pos, up, 0.8, 16, 0.55, 0xff9a38);
      impactLight.position.copy(pos).addScaledVector(up, 2);
      impactLight.color.setHex(0xff8428);
      impactLight.intensity = 34;
      impactLightTimer = 0.35;
      for (let i = 0; i < 22; i++) {
        const isFire = i < 11;
        const ang = Math.random() * Math.PI * 2;
        const spd = 2 + Math.random() * 7;
        spawnParticle({
          kind: "smoke",
          x: pos.x + (Math.random() - 0.5) * 1.4,
          y: pos.y + 1.2 + Math.random() * 1.5,
          z: pos.z + (Math.random() - 0.5) * 1.4,
          vx: Math.cos(ang) * spd,
          vy: 7 + Math.random() * 12,
          vz: Math.sin(ang) * spd,
          life: isFire ? 0.55 + Math.random() * 0.3 : 2.1 + Math.random() * 1.2,
          sizeStart: isFire ? 2.2 : 1.9,
          sizeEnd: isFire ? 5.2 : 7.8,
          r: isFire ? 1.0 : 0.18,
          g: isFire ? 0.54 : 0.16,
          b: isFire ? 0.16 : 0.14,
        });
      }
      for (let s = 0; s < 20; s++) {
        const spd = 12 + Math.random() * 24;
        spawnParticle({
          kind: "spark",
          x: pos.x,
          y: pos.y + 1.6,
          z: pos.z,
          vx: (Math.random() - 0.5) * spd,
          vy: 8 + Math.random() * 16,
          vz: (Math.random() - 0.5) * spd,
          life: 0.45 + Math.random() * 0.4,
          sizeStart: 1.2,
          sizeEnd: 0.2,
          r: 1.0, g: 0.78, b: 0.35,
        });
      }
    },

    updateMuzzleWisp: (pos: THREE.Vector3, dt: number) => {
      if (muzzleWispTimer <= 0) return;
      muzzleWispTimer -= dt;
      wispAccum += dt;
      if (wispAccum >= 0.085) {
        wispAccum = 0;
        spawnParticle({
          kind: "smoke",
          x: pos.x, y: pos.y, z: pos.z,
          vx: (Math.random() - 0.5) * 0.35 + 0.35,
          vy: 1.1 + Math.random() * 0.6,
          vz: (Math.random() - 0.5) * 0.35,
          life: 1.2,
          sizeStart: 0.22,
          sizeEnd: 1.15,
          r: 0.78, g: 0.75, b: 0.7,
        });
      }
    },

    update: (dt: number, elapsed: number, camera: THREE.Camera) => {
      // Muzzle flash decay
      if (muzzleFlashTimer > 0) {
        muzzleFlashTimer -= dt;
        const t = Math.max(0, muzzleFlashTimer / 0.11);
        muzzleLight.intensity = 22 * t * t;
        muzzleGroup.visible = t > 0;
        flashConeMat.opacity = t * 0.95;
        flashSideMat.opacity = t * 0.9;
        muzzleSpriteMat.opacity = t;
      } else {
        muzzleGroup.visible = false;
        muzzleLight.intensity = 0;
      }

      if (impactLightTimer > 0) {
        impactLightTimer -= dt;
        impactLight.intensity = 24 * Math.max(0, impactLightTimer / 0.22);
      } else {
        impactLight.intensity = 0;
      }

      // Shock rings
      for (let i = 0; i < shockRings.length; i++) {
        const r = shockRings[i];
        if (!r.active) continue;
        r.age += dt;
        const t = r.age / r.life;
        if (t >= 1) {
          r.active = false;
          r.mesh.visible = false;
          continue;
        }
        const ease = 1 - (1 - t) * (1 - t);
        r.mesh.scale.setScalar(r.startScale + (r.endScale - r.startScale) * ease);
        r.mat.opacity = (1 - t) * 0.42;
      }

      // Tracer ribbon fade
      for (let i = 0; i < tracerSegs.length; i++) {
        const seg = tracerSegs[i];
        if (!seg.active) continue;
        seg.age += dt;
        const t = seg.age / seg.life;
        if (t >= 1) {
          seg.active = false;
          seg.mesh.visible = false;
          continue;
        }
        seg.mat.opacity = (1 - t) * 0.85;
      }

      // Active 3D projectiles: orient along velocity, spin, trigger sabot separation & spawn tracer ribbon!
      for (let i = activeProjectiles.length - 1; i >= 0; i--) {
        const p = activeProjectiles[i];
        if (!p.active) {
          scene.remove(p.mesh);
          activeProjectiles.splice(i, 1);
          continue;
        }
        p.spinAngle += dt * (p.ammo === "apfsds" ? 28 : 16);
        p.mesh.position.copy(p.pos);
        const speed = p.vel.length();
        if (speed > 0.1) {
          _vec3.copy(p.vel).divideScalar(speed);
          _quat.setFromUnitVectors(_zAxis, _vec3);
          p.mesh.quaternion.copy(_quat);
          p.mesh.rotateZ(p.spinAngle);
        }

        // APFSDS Discarding Sabot Petal Separation shortly after leaving muzzle!
        if (p.spec.hasSabotPetals && !p.sabotSpawned && p.age > 0.045) {
          p.sabotSpawned = true;
          spawnSabotSeparation(p.pos, p.vel);
        }

        // Spawn glowing tracer streak between previous and current frame position
        p.trailTimer += dt;
        if (p.trailTimer >= 0.012) {
          p.trailTimer = 0;
          spawnTracerSeg(
            p.prevPos,
            p.pos,
            p.spec.tracerColor,
            p.isMg ? 0.38 : p.ammo === "apfsds" ? 1.1 : 1.75,
            p.isMg ? 0.14 : p.ammo === "apfsds" ? 0.34 : 0.45
          );
          // Sparking trail embers on INC / HE
          if (!p.isMg && p.ammo !== "apfsds") {
            spawnParticle({
              kind: "smoke",
              x: p.pos.x, y: p.pos.y, z: p.pos.z,
              vx: (Math.random() - 0.5) * 1.4,
              vy: 0.4 + Math.random() * 0.8,
              vz: (Math.random() - 0.5) * 1.4,
              life: 0.55,
              sizeStart: 0.42,
              sizeEnd: 1.5,
              r: 0.82, g: 0.78, b: 0.72,
            });
          }
          p.prevPos.copy(p.pos);
        }
      }

      // Discarding sabot petals tumbling physics
      for (let i = 0; i < sabotPetals.length; i++) {
        const sp = sabotPetals[i];
        if (!sp.active) continue;
        sp.age += dt;
        if (sp.age >= sp.life) {
          sp.active = false;
          sp.mesh.visible = false;
          continue;
        }
        sp.vel.y -= 22 * dt;
        sp.pos.addScaledVector(sp.vel, dt);
        const gh = groundHeightAt(sp.pos.x, sp.pos.z) + 0.05;
        if (sp.pos.y < gh) {
          sp.pos.y = gh;
          sp.vel.y *= -0.3;
          sp.vel.x *= 0.6;
          sp.vel.z *= 0.6;
        }
        sp.mesh.position.copy(sp.pos);
        sp.mesh.rotation.x += sp.rotVel.x * dt;
        sp.mesh.rotation.y += sp.rotVel.y * dt;
        sp.mesh.rotation.z += sp.rotVel.z * dt;
      }

      // Ejected brass shell casings bouncing off ground
      for (let i = 0; i < casings.length; i++) {
        const c = casings[i];
        if (!c.active) continue;
        c.age += dt;
        if (c.age >= c.life) {
          c.active = false;
          c.mesh.visible = false;
          continue;
        }
        c.vel.y -= 22 * dt;
        c.pos.addScaledVector(c.vel, dt);
        const gh = groundHeightAt(c.pos.x, c.pos.z) + 0.1;
        if (c.pos.y < gh) {
          c.pos.y = gh;
          c.vel.y = Math.abs(c.vel.y) * 0.42;
          c.vel.x *= 0.58;
          c.vel.z *= 0.58;
          c.rotVel.multiplyScalar(0.55);
          c.bounced = true;
        }
        c.mesh.position.copy(c.pos);
        c.mesh.rotation.x += c.rotVel.x * dt;
        c.mesh.rotation.y += c.rotVel.y * dt;
        c.mesh.rotation.z += c.rotVel.z * dt;
      }

      // Update InstancedMesh particle pools
      let smokeIdx = 0;
      let sparkIdx = 0;
      let debIdx = 0;
      for (let i = 0; i < maxParticles; i++) {
        const pt = particles[i];
        if (!pt.active) continue;
        pt.age += dt;
        const t = pt.age / pt.life;
        if (t >= 1) {
          pt.active = false;
          continue;
        }

        if (pt.kind === "smoke") {
          pt.vx *= Math.max(0, 1 - 1.8 * dt);
          pt.vz *= Math.max(0, 1 - 1.8 * dt);
          pt.vy += 1.4 * dt; // warm smoke rises
          pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
          const sz = pt.sizeStart + (pt.sizeEnd - pt.sizeStart) * t;
          const fade = 1 - t * t;
          _dummy.position.set(pt.x, pt.y, pt.z);
          _dummy.quaternion.copy(camera.quaternion);
          _dummy.scale.set(sz * fade + 0.05, sz * fade + 0.05, 1);
          _dummy.updateMatrix();
          smokeMesh.setMatrixAt(smokeIdx, _dummy.matrix);
          _color.setRGB(pt.r * fade, pt.g * fade, pt.b * fade);
          smokeMesh.setColorAt(smokeIdx, _color);
          smokeIdx++;
        } else if (pt.kind === "spark") {
          pt.vy -= 18 * dt;
          pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
          const spd = Math.hypot(pt.vx, pt.vy, pt.vz) + 0.01;
          _vec3.set(pt.vx / spd, pt.vy / spd, pt.vz / spd);
          _dummy.position.set(pt.x, pt.y, pt.z);
          _dummy.quaternion.setFromUnitVectors(_zAxis, _vec3);
          const sz = pt.sizeStart * (1 - t);
          _dummy.scale.set(sz, sz, sz * 1.45);
          _dummy.updateMatrix();
          sparkMesh.setMatrixAt(sparkIdx, _dummy.matrix);
          _color.setRGB(pt.r * (1 - t * 0.4), pt.g * (1 - t * 0.5), pt.b * (1 - t * 0.6));
          sparkMesh.setColorAt(sparkIdx, _color);
          sparkIdx++;
        } else if (pt.kind === "debris" && debIdx < 120) {
          pt.vy -= 24 * dt;
          pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
          const gh = groundHeightAt(pt.x, pt.z) + 0.08;
          if (pt.y < gh) {
            pt.y = gh;
            pt.vy *= -0.35;
            pt.vx *= 0.65;
            pt.vz *= 0.65;
          }
          pt.rx += pt.vrx * dt;
          pt.ry += pt.vry * dt;
          _dummy.position.set(pt.x, pt.y, pt.z);
          _dummy.rotation.set(pt.rx, pt.ry, pt.rz);
          const sz = pt.sizeStart * (1 - t * 0.45);
          _dummy.scale.setScalar(sz);
          _dummy.updateMatrix();
          debrisMesh.setMatrixAt(debIdx, _dummy.matrix);
          _color.setRGB(pt.r, pt.g, pt.b);
          debrisMesh.setColorAt(debIdx, _color);
          debIdx++;
        }
      }
      if (smokeIdx > 0 || smokeMesh.count > 0) {
        smokeMesh.count = smokeIdx;
        smokeMesh.instanceMatrix.needsUpdate = true;
        if (smokeMesh.instanceColor) smokeMesh.instanceColor.needsUpdate = true;
      }

      if (sparkIdx > 0 || sparkMesh.count > 0) {
        sparkMesh.count = sparkIdx;
        sparkMesh.instanceMatrix.needsUpdate = true;
        if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
      }

      if (debIdx > 0 || debrisMesh.count > 0) {
        debrisMesh.count = debIdx;
        debrisMesh.instanceMatrix.needsUpdate = true;
        if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
      }

      // Gentle drifting canyon wind motes
      const dAttr = dustGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < dustCount; i++) {
        let x = dAttr.getX(i) + dt * 1.6;
        if (x > 55) x = -55;
        dAttr.setX(i, x);
        dAttr.setY(i, dAttr.getY(i) + Math.sin(elapsed * 0.8 + i) * dt * 0.15);
      }
      dAttr.needsUpdate = true;
    },

    dispose: () => {
      disposables.forEach((d) => d.dispose());
      activeProjectiles.forEach((p) => scene.remove(p.mesh));
    },
  };
}
