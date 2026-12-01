import * as THREE from 'three';

export interface CarModel {
  root: THREE.Group;
  /** pivotes que giran sobre X al rodar */
  wheels: THREE.Object3D[];
  /** pivotes delanteros que giran sobre Y al doblar */
  steerPivots: THREE.Object3D[];
  wheelRadius: number;
}

const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.9 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0x9a9a9a, metalness: 0.7, roughness: 0.35 });
const spokeMat = new THREE.LineBasicMaterial({ color: 0xb8b8b8 });

/** Rueda tipo bici con rayos. Gira sobre su eje X local. */
export function makeWheel(radius = 0.36, width = 0.12): THREE.Group {
  const g = new THREE.Group();
  const tube = width * 0.55;
  const tire = new THREE.Mesh(new THREE.TorusGeometry(radius - tube, tube, 8, 22), tireMat);
  tire.rotation.y = Math.PI / 2;
  tire.castShadow = true;
  g.add(tire);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius - tube * 2, 0.018, 4, 22), rimMat);
  rim.rotation.y = Math.PI / 2;
  g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, width * 1.1, 8), rimMat);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  const pts: number[] = [];
  const rr = radius - tube * 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const side = i % 2 ? 0.04 : -0.04;
    pts.push(side, 0, 0, 0, Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.add(new THREE.LineSegments(lg, spokeMat));
  return g;
}

/** Piloto genérico con casco celeste y blanco. */
export function makeDriver(): THREE.Group {
  const g = new THREE.Group();
  const suit = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.21, 0.42, 10),
    new THREE.MeshStandardMaterial({ color: 0x3d4a2a, roughness: 0.8 }),
  );
  suit.position.y = 0.21;
  suit.castShadow = true;
  g.add(suit);
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 14, 10),
    new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.3 }),
  );
  helmet.position.y = 0.55;
  helmet.castShadow = true;
  g.add(helmet);
  const stripe = new THREE.Mesh(
    new THREE.TorusGeometry(0.152, 0.025, 6, 18, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x74acdf }),
  );
  stripe.position.y = 0.55;
  stripe.rotation.y = Math.PI / 2;
  g.add(stripe);
  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.152, 12, 6, Math.PI * 0.6, Math.PI * 0.8, Math.PI * 0.35, Math.PI * 0.25),
    new THREE.MeshStandardMaterial({ color: 0x14202b, metalness: 0.6, roughness: 0.2 }),
  );
  visor.position.y = 0.55;
  g.add(visor);
  return g;
}

export function makeSteeringWheel(): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x5c5c55, roughness: 0.6 });
  g.add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 6, 18), m));
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.02), m);
  g.add(bar);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 6), rimMat);
  col.rotation.x = Math.PI / 2;
  col.position.z = -0.22;
  g.add(col);
  return g;
}

/** Une dos puntos con un caño cilíndrico. */
export function strut(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material): THREE.Mesh {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  m.castShadow = true;
  return m;
}

/**
 * Agrega 4 ruedas. front/rear: [x, z]. Las delanteras van dentro de un pivote de dirección.
 */
export function addWheels(
  model: CarModel,
  front: [number, number],
  rear: [number, number],
  radius: number,
  width = 0.12,
): void {
  for (const [x, z, isFront] of [
    [front[0], front[1], true],
    [-front[0], front[1], true],
    [rear[0], rear[1], false],
    [-rear[0], rear[1], false],
  ] as const) {
    const w = makeWheel(radius, width);
    if (isFront) {
      const pivot = new THREE.Group();
      pivot.position.set(x, radius, z);
      pivot.add(w);
      model.root.add(pivot);
      model.steerPivots.push(pivot);
    } else {
      w.position.set(x, radius, z);
      model.root.add(w);
    }
    model.wheels.push(w);
  }
  model.wheelRadius = radius;
}

export function newModel(): CarModel {
  return { root: new THREE.Group(), wheels: [], steerPivots: [], wheelRadius: 0.36 };
}

/** Marca todas las mallas como emisoras de sombra. */
export function enableShadows(o: THREE.Object3D): void {
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) (c as THREE.Mesh).castShadow = true;
  });
}
