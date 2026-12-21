import * as THREE from "three";

export interface SamSiteRig {
  root: THREE.Group;
  radarHead: THREE.Group;
  launcherTurret: THREE.Group;
  beaconLight: THREE.Mesh;
  intactGroup: THREE.Group;
  wreckGroup: THREE.Group;
  muzzlePoint: THREE.Object3D;
  updateVisual: (radarAngle: number, launcherYaw: number, alive: boolean, locking: boolean, elapsed: number) => void;
  dispose: () => void;
}

/**
 * Detailed 3D Mobile Radar & Quad Surface-to-Air Missile (SAM) Battery:
 * - Sandbagged octagon earthen emplacement & steel deck plate
 * - Rotating parabolic search radar dish with tripod mast & feed horn
 * - Elevating armored quad SAM canister launcher turret
 * - Glowing warning status beacon (green ally / crimson enemy / amber flashing when locking)
 * - Scorched tilted wreck mesh revealed on destruction
 */
export function buildSamSiteModel(team: "ally" | "enemy"): SamSiteRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const tGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const tMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const root = new THREE.Group();
  const intactGroup = new THREE.Group();
  const wreckGroup = new THREE.Group();
  wreckGroup.visible = false;
  root.add(intactGroup);
  root.add(wreckGroup);

  const sandMat = tMat(new THREE.MeshStandardMaterial({ color: 0xa68961, roughness: 0.94, metalness: 0.04 }));
  const steelMat = tMat(new THREE.MeshStandardMaterial({ color: team === "ally" ? 0x4b5c47 : 0x5c423b, roughness: 0.56, metalness: 0.55 }));
  const darkMat = tMat(new THREE.MeshStandardMaterial({ color: 0x25282c, roughness: 0.42, metalness: 0.78 }));
  const radarMat = tMat(new THREE.MeshStandardMaterial({ color: 0xd8d5cb, roughness: 0.38, metalness: 0.48 }));
  const stripeMat = tMat(new THREE.MeshStandardMaterial({ color: team === "ally" ? 0x45e68b : 0xff4532, roughness: 0.4, metalness: 0.3 }));
  const beaconMat = tMat(new THREE.MeshBasicMaterial({ color: team === "ally" ? 0x45e68b : 0xff4532 }));
  const charMat = tMat(new THREE.MeshStandardMaterial({ color: 0x1a1816, roughness: 0.92, metalness: 0.2 }));

  // 1. Sandbagged fortification berm & concrete base pad
  const pad = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(5.6, 6.2, 0.55, 8)), sandMat);
  pad.position.y = 0.27;
  pad.receiveShadow = true;
  root.add(pad);

  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const bag = new THREE.Mesh(tGeo(new THREE.BoxGeometry(3.4, 1.05, 0.95)), sandMat);
    bag.position.set(Math.cos(ang) * 5.15, 0.9, Math.sin(ang) * 5.15);
    bag.rotation.y = -ang + Math.PI / 2;
    bag.castShadow = true;
    intactGroup.add(bag);
  }

  // 2. Rotating Search Radar Mast & Parabolic Dish (offset to side of pad)
  const mastBase = new THREE.Mesh(tGeo(new THREE.BoxGeometry(1.75, 2.2, 1.75)), steelMat);
  mastBase.position.set(-2.15, 1.65, 0.6);
  mastBase.castShadow = true;
  intactGroup.add(mastBase);

  const radarHead = new THREE.Group();
  radarHead.position.set(-2.15, 3.25, 0.6);
  intactGroup.add(radarHead);

  const radarCollar = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.42, 0.58, 0.6, 10)), darkMat);
  radarHead.add(radarCollar);

  const dish = new THREE.Mesh(tGeo(new THREE.BoxGeometry(3.6, 1.45, 0.22)), radarMat);
  dish.position.set(0, 0.72, 0);
  dish.rotation.x = -0.18;
  dish.castShadow = true;
  radarHead.add(dish);

  const dishStripe = new THREE.Mesh(tGeo(new THREE.BoxGeometry(3.64, 0.22, 0.25)), stripeMat);
  dishStripe.position.set(0, 0.72, 0.02);
  dishStripe.rotation.x = -0.18;
  radarHead.add(dishStripe);

  const feedArm = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.05, 0.05, 1.15, 6)).rotateX(Math.PI / 2), darkMat);
  feedArm.position.set(0, 0.78, -0.58);
  radarHead.add(feedArm);

  // Status Beacon light above radar mast
  const beaconLight = new THREE.Mesh(tGeo(new THREE.SphereGeometry(0.28, 10, 10)), beaconMat);
  beaconLight.position.set(-2.15, 4.95, 0.6);
  intactGroup.add(beaconLight);

  // 3. Quad Surface-to-Air Missile Launcher Turret
  const launcherBase = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(1.75, 2.05, 0.9, 10)), steelMat);
  launcherBase.position.set(1.45, 0.95, -0.35);
  launcherBase.castShadow = true;
  intactGroup.add(launcherBase);

  const launcherTurret = new THREE.Group();
  launcherTurret.position.set(1.45, 1.65, -0.35);
  intactGroup.add(launcherTurret);

  const chassis = new THREE.Mesh(tGeo(new THREE.BoxGeometry(2.4, 0.95, 2.2)), steelMat);
  chassis.castShadow = true;
  launcherTurret.add(chassis);

  const railPivot = new THREE.Group();
  railPivot.position.set(0, 0.95, 0.15);
  railPivot.rotation.x = 0.56; // crisp elevated anti-air launch posture
  launcherTurret.add(railPivot);

  const podOffsets: Array<[number, number]> = [
    [-0.78, 0.34],
    [0.78, 0.34],
    [-0.78, -0.34],
    [0.78, -0.34],
  ];
  const canisterGeo = tGeo(new THREE.BoxGeometry(0.68, 0.54, 3.85));
  const capGeo = tGeo(new THREE.BoxGeometry(0.56, 0.42, 0.12));
  for (const [ox, oy] of podOffsets) {
    const canister = new THREE.Mesh(canisterGeo, darkMat);
    canister.position.set(ox, oy, -0.2);
    canister.castShadow = true;
    railPivot.add(canister);

    const cap = new THREE.Mesh(capGeo, stripeMat);
    cap.position.set(ox, oy, -2.14);
    railPivot.add(cap);
  }

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.55, -2.35);
  railPivot.add(muzzlePoint);

  // 4. Destroyed Charred Wreckage Group
  const wreckRadar = new THREE.Mesh(tGeo(new THREE.BoxGeometry(2.2, 1.3, 1.9)), charMat);
  wreckRadar.position.set(-1.9, 1.1, 0.6);
  wreckRadar.rotation.set(0.28, 0.4, 0.42);
  wreckGroup.add(wreckRadar);

  const wreckDish = new THREE.Mesh(tGeo(new THREE.BoxGeometry(3.1, 0.25, 1.3)), charMat);
  wreckDish.position.set(-1.2, 0.85, 1.9);
  wreckDish.rotation.set(0.1, -0.6, 0.25);
  wreckGroup.add(wreckDish);

  const wreckPod = new THREE.Mesh(tGeo(new THREE.BoxGeometry(2.1, 1.0, 2.8)), charMat);
  wreckPod.position.set(1.4, 1.0, -0.2);
  wreckPod.rotation.set(-0.22, 0.3, -0.35);
  wreckGroup.add(wreckPod);

  return {
    root,
    radarHead,
    launcherTurret,
    beaconLight,
    intactGroup,
    wreckGroup,
    muzzlePoint,
    updateVisual: (radarAngle: number, launcherYaw: number, alive: boolean, locking: boolean, elapsed: number) => {
      intactGroup.visible = alive;
      wreckGroup.visible = !alive;
      if (!alive) return;
      radarHead.rotation.y = radarAngle;
      launcherTurret.rotation.y = launcherYaw;
      if (locking) {
        const flash = Math.sin(elapsed * 20) > 0;
        beaconMat.color.setHex(flash ? 0xffd269 : 0xff2b1c);
        beaconLight.scale.setScalar(flash ? 1.45 : 1.0);
      } else {
        beaconMat.color.setHex(team === "ally" ? 0x45e68b : 0xff4532);
        beaconLight.scale.setScalar(1.0);
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
