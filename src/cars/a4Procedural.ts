// A-4 C-207 procedural low-poly, basado en la foto de referencia.
// Mira hacia -Z, pivote en el piso al centro, ~4.4 m de largo.
import * as THREE from 'three';
import { addWheels, makeDriver, makeSteeringWheel, newModel, strut, type CarModel } from './common';
import { camoTexture, flagTexture, roundelTexture, shipsTexture, textTexture } from './textures';

const L = 4.2; // largo del fuselaje
const AXIS_Y = 0.78; // altura del eje del fuselaje
// Perfil (radio, posición desde la cola) cola -> nariz
const PROFILE: [number, number][] = [
  [0.3, 0],
  [0.4, 0.3],
  [0.47, 1.0],
  [0.5, 1.9],
  [0.47, 2.7],
  [0.37, 3.5],
  [0.23, 4.2],
];

function radiusAt(along: number): number {
  for (let i = 1; i < PROFILE.length; i++) {
    const [r1, a1] = PROFILE[i];
    const [r0, a0] = PROFILE[i - 1];
    if (along <= a1) return r0 + ((r1 - r0) * (along - a0)) / (a1 - a0);
  }
  return PROFILE[PROFILE.length - 1][0];
}
/** z en el mundo del auto para una posición "desde la cola". */
const zOf = (along: number) => L / 2 - along;

function deltaShape(points: [number, number][]): THREE.Shape {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => (i === 0 ? s.moveTo(x, y) : s.lineTo(x, y)));
  s.closePath();
  return s;
}

export function buildA4(): CarModel {
  const model = newModel();
  const root = model.root;
  const camo = camoTexture();
  camo.repeat.set(2, 1.5);
  const skin = new THREE.MeshStandardMaterial({ map: camo, roughness: 0.7, metalness: 0.15 });
  const olive = new THREE.MeshStandardMaterial({ color: 0x5f7a32, roughness: 0.75 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2b2e26, roughness: 0.9 });
  const frame = new THREE.MeshStandardMaterial({ color: 0x55682e, roughness: 0.6, metalness: 0.3 });

  // Fuselaje (torno). Lathe usa +Y como eje: lo giramos para que la nariz quede en -Z.
  const lathe = new THREE.LatheGeometry(
    PROFILE.map(([r, a]) => new THREE.Vector2(r, a)),
    24,
  );
  lathe.rotateX(-Math.PI / 2);
  lathe.translate(0, AXIS_Y, L / 2);
  const body = new THREE.Mesh(lathe, skin);
  root.add(body);

  // Toma de aire abierta + rejilla de alambre adelante
  const intake = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 6, 20), olive);
  intake.position.set(0, AXIS_Y, zOf(L));
  root.add(intake);
  const intakeHole = new THREE.Mesh(new THREE.CircleGeometry(0.21, 16), darkMat);
  intakeHole.position.set(0, AXIS_Y, zOf(L) + 0.01);
  root.add(intakeHole);
  const grill = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.6, 7, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xb08a4a, wireframe: true }),
  );
  grill.rotation.x = -Math.PI / 2;
  grill.position.set(0, AXIS_Y, zOf(L) - 0.3);
  root.add(grill);

  // Tobera roja atrás
  const nozzle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.31, 0.29, 0.14, 20, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.5, side: THREE.DoubleSide }),
  );
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.set(0, AXIS_Y, zOf(0) + 0.05);
  root.add(nozzle);
  const nozzleIn = new THREE.Mesh(new THREE.CircleGeometry(0.29, 16), darkMat);
  nozzleIn.position.set(0, AXIS_Y, zOf(0) + 0.01);
  root.add(nozzleIn);

  // Cockpit abierto: interior oscuro + borde, asiento, volante
  const cockpitZ = zOf(1.75);
  const tub = new THREE.Mesh(new THREE.CircleGeometry(1, 20), darkMat);
  tub.rotation.x = -Math.PI / 2;
  tub.scale.set(0.34, 0.85, 1);
  tub.position.set(0, AXIS_Y + 0.47, cockpitZ);
  root.add(tub);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 5, 24), olive);
  rim.rotation.x = -Math.PI / 2;
  rim.scale.set(0.35, 0.86, 1);
  rim.position.copy(tub.position).y += 0.01;
  root.add(rim);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.08), new THREE.MeshStandardMaterial({ color: 0x77786e }));
  seat.position.set(0, AXIS_Y + 0.62, cockpitZ + 0.62);
  seat.rotation.x = -0.25;
  root.add(seat);
  const wheel = makeSteeringWheel();
  wheel.position.set(0, AXIS_Y + 0.75, cockpitZ - 0.45);
  wheel.rotation.x = -0.9;
  root.add(wheel);
  const driver = makeDriver();
  driver.position.set(0, AXIS_Y + 0.28, cockpitZ + 0.2);
  root.add(driver);
  // Joroba detrás del cockpit
  const hump = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), skin);
  hump.scale.set(1, 0.9, 2.2);
  hump.position.set(0, AXIS_Y + 0.4, zOf(0.95));
  root.add(hump);

  // Alas delta traseras
  const wingGeo = new THREE.ExtrudeGeometry(
    deltaShape([
      [0, -0.75],
      [1.75, 0.55],
      [1.75, 0.85],
      [0, 0.9],
    ]),
    { depth: 0.05, bevelEnabled: false },
  );
  wingGeo.rotateX(Math.PI / 2);
  for (const side of [1, -1]) {
    const w = new THREE.Mesh(wingGeo, skin);
    w.scale.x = side;
    w.position.set(0.3 * side, AXIS_Y - 0.12, zOf(1.15));
    root.add(w);
    // Escarapela sobre el ala
    const rd = new THREE.Mesh(new THREE.CircleGeometry(0.22, 18), new THREE.MeshBasicMaterial({ map: roundelTexture() }));
    rd.rotation.x = -Math.PI / 2;
    rd.position.set(1.25 * side, AXIS_Y - 0.115, zOf(1.15) + 0.45);
    root.add(rd);
  }
  // Canards delanteros
  const canardGeo = new THREE.ExtrudeGeometry(
    deltaShape([
      [0, -0.35],
      [0.85, 0.25],
      [0.85, 0.4],
      [0, 0.4],
    ]),
    { depth: 0.04, bevelEnabled: false },
  );
  canardGeo.rotateX(Math.PI / 2);
  for (const side of [1, -1]) {
    const c = new THREE.Mesh(canardGeo, skin);
    c.scale.x = side;
    c.position.set(0.4 * side, AXIS_Y + 0.2, zOf(2.7));
    root.add(c);
  }
  // Deriva vertical + estabilizadores
  const finGeo = new THREE.ExtrudeGeometry(
    deltaShape([
      [0, 0],
      [1.25, 0],
      [1.3, 1.15],
      [1.05, 1.15],
    ]),
    { depth: 0.05, bevelEnabled: false },
  );
  finGeo.translate(0, 0, -0.025);
  finGeo.rotateY(Math.PI / 2); // x->-z
  const fin = new THREE.Mesh(finGeo, skin);
  fin.position.set(0, AXIS_Y + 0.35, zOf(1.35));
  root.add(fin);
  const flagTex = flagTexture();
  for (const side of [1, -1]) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.28), new THREE.MeshBasicMaterial({ map: flagTex }));
    f.rotation.y = (side * Math.PI) / 2;
    f.position.set(0.032 * side, AXIS_Y + 0.95, zOf(0.4));
    root.add(f);
  }
  const stabGeo = new THREE.ExtrudeGeometry(
    deltaShape([
      [0, -0.2],
      [0.95, 0.25],
      [0.95, 0.42],
      [0, 0.42],
    ]),
    { depth: 0.04, bevelEnabled: false },
  );
  stabGeo.rotateX(Math.PI / 2);
  for (const side of [1, -1]) {
    const st = new THREE.Mesh(stabGeo, skin);
    st.scale.x = side;
    st.position.set(0.25 * side, AXIS_Y + 0.42, zOf(0.25));
    root.add(st);
  }

  // Calcomanías laterales: escarapela atrás y matrícula C-207 adelante
  const roundel = roundelTexture();
  const plate = textTexture('C-207', { color: '#151515' });
  const ships = shipsTexture();
  for (const side of [1, -1]) {
    const rr = radiusAt(0.85) + 0.012;
    const rd = new THREE.Mesh(new THREE.CircleGeometry(0.2, 18), new THREE.MeshBasicMaterial({ map: roundel }));
    rd.rotation.y = (side * Math.PI) / 2;
    rd.position.set(rr * side, AXIS_Y + 0.04, zOf(0.85));
    root.add(rd);
    const pr = radiusAt(2.9) + 0.015;
    const pl = new THREE.Mesh(
      new THREE.PlaneGeometry(0.6, 0.22),
      new THREE.MeshBasicMaterial({ map: plate, transparent: true }),
    );
    pl.rotation.y = (side * Math.PI) / 2;
    pl.position.set(pr * side, AXIS_Y - 0.05, zOf(2.9));
    root.add(pl);
    // Siluetas de los dos barcos, detrás de la matrícula
    const sr = radiusAt(2.25) + 0.015;
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 0.16),
      new THREE.MeshBasicMaterial({ map: ships, transparent: true }),
    );
    sh.rotation.y = (side * Math.PI) / 2;
    sh.position.set(sr * side, AXIS_Y - 0.05, zOf(2.25));
    root.add(sh);
  }

  // Ruedas: traseras bajo las alas, delanteras en "outriggers" con faros
  addWheels(model, [1.15, -1.35], [1.25, 1.2], 0.36);
  for (const side of [1, -1]) {
    const hub = new THREE.Vector3(1.15 * side, 0.36, -1.35);
    const top = new THREE.Vector3(1.0 * side, 0.92, -1.45);
    root.add(strut(hub.clone().add(new THREE.Vector3(-0.08 * side, 0, 0)), top, 0.03, frame));
    root.add(strut(top, new THREE.Vector3(0.3 * side, AXIS_Y + 0.1, -1.1), 0.03, frame));
    root.add(strut(hub.clone().add(new THREE.Vector3(-0.08 * side, 0, 0)), new THREE.Vector3(0.35 * side, AXIS_Y - 0.25, -0.9), 0.03, frame));
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.09, 12), darkMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.copy(top).y += 0.08;
    root.add(lamp);
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.09, 12),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d6, emissiveIntensity: 0.9 }),
    );
    lens.position.copy(lamp.position).z -= 0.05;
    lens.rotation.y = Math.PI;
    root.add(lens);
    // Eje trasero
    root.add(strut(new THREE.Vector3(1.18 * side, 0.36, 1.2), new THREE.Vector3(0.3 * side, AXIS_Y - 0.3, 1.2), 0.03, frame));
  }

  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !((o as THREE.Mesh).material instanceof THREE.MeshBasicMaterial)) {
      (o as THREE.Mesh).castShadow = true;
    }
  });
  return model;
}
