// Los dos autos locos inventados. Sin marcas ni personajes con derechos.
import * as THREE from 'three';
import { addWheels, enableShadows, makeDriver, makeSteeringWheel, newModel, strut, type CarModel } from './common';

/** La Pava Turbo: pava enlozada acostada, el pico es la nariz. Rápida pero dura de doblar. */
export function buildPava(): CarModel {
  const model = newModel();
  const root = model.root;
  const enamel = new THREE.MeshStandardMaterial({ color: 0x2f6db5, roughness: 0.25, metalness: 0.1 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.3 });
  const black = new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.9 });

  // Cuerpo: torno con forma de pava, acostado (eje hacia -Z)
  const prof = [
    [0.05, 0],
    [0.6, 0.05],
    [0.78, 0.5],
    [0.8, 1.3],
    [0.7, 2.2],
    [0.45, 2.7],
    [0.4, 2.85],
  ].map(([r, a]) => new THREE.Vector2(r, a));
  const g = new THREE.LatheGeometry(prof, 26);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.85, 1.45);
  root.add(new THREE.Mesh(g, enamel));
  // Borde blanco (tapa) adelante
  const lid = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.06, 8, 22), white);
  lid.position.set(0, 0.85, 1.45 - 2.85);
  root.add(lid);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), black);
  knob.position.set(0, 0.85, 1.45 - 2.95);
  root.add(knob);
  // Pico (spout) hacia adelante y arriba
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.17, 1.1, 10), enamel);
  spout.position.set(0, 1.25, -0.8);
  spout.rotation.x = -1.0;
  root.add(spout);
  // Lunares blancos
  const dotGeo = new THREE.CircleGeometry(0.09, 10);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const z = 0.9 - (i % 3) * 0.7;
    const d = new THREE.Mesh(dotGeo, white);
    d.position.set(Math.sin(a) * 0.805, 0.85 + Math.cos(a) * 0.805, z);
    d.lookAt(d.position.x * 2, 0.85 + (d.position.y - 0.85) * 2, z);
    if (Math.cos(a) < 0.6) root.add(d);
  }
  // Cockpit arriba
  const hole = new THREE.Mesh(new THREE.CircleGeometry(1, 18), dark);
  hole.rotation.x = -Math.PI / 2;
  hole.scale.set(0.38, 0.6, 1);
  hole.position.set(0, 1.62, 0.55);
  root.add(hole);
  const driver = makeDriver();
  driver.position.set(0, 1.25, 0.65);
  root.add(driver);
  const sw = makeSteeringWheel();
  sw.position.set(0, 1.85, 0.2);
  sw.rotation.x = -0.9;
  root.add(sw);
  // Manija = arco de seguridad
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 8, 20, Math.PI), black);
  handle.position.set(0, 1.55, 0.95);
  root.add(handle);

  addWheels(model, [0.95, -0.85], [1.0, 1.05], 0.34, 0.14);
  const frame = new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.6, roughness: 0.4 });
  for (const side of [1, -1]) {
    root.add(strut(new THREE.Vector3(0.9 * side, 0.34, -0.85), new THREE.Vector3(0.4 * side, 0.6, -0.85), 0.035, frame));
    root.add(strut(new THREE.Vector3(0.95 * side, 0.34, 1.05), new THREE.Vector3(0.45 * side, 0.55, 1.05), 0.035, frame));
  }
  enableShadows(root);
  return model;
}

/** El Alfajor: disco de chocolate con dulce de leche. Lento pero ágil. */
export function buildAlfajor(): CarModel {
  const model = newModel();
  const root = model.root;
  const choco = new THREE.MeshStandardMaterial({ color: 0x4a2c1a, roughness: 0.55 });
  const ddl = new THREE.MeshStandardMaterial({ color: 0xc8843c, roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x21160f, roughness: 0.9 });
  const glaze = new THREE.MeshStandardMaterial({ color: 0xf3ead8, roughness: 0.4 });

  const R = 1.15;
  const bottom = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.97, 0.22, 28), choco);
  bottom.position.y = 0.5;
  root.add(bottom);
  const fill = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.96, R * 0.96, 0.16, 28), ddl);
  fill.position.y = 0.69;
  root.add(fill);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.97, R, 0.22, 28), choco);
  top.position.y = 0.88;
  root.add(top);
  // Gotitas de baño blanco en el borde
  const drip = new THREE.SphereGeometry(0.07, 8, 6);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const d = new THREE.Mesh(drip, glaze);
    d.scale.y = 1.6;
    d.position.set(Math.cos(a) * R, 0.92 - (i % 3) * 0.06, Math.sin(a) * R);
    root.add(d);
  }
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.42, 18), dark);
  hole.rotation.x = -Math.PI / 2;
  hole.position.set(0, 1.0, 0.15);
  root.add(hole);
  const driver = makeDriver();
  driver.position.set(0, 0.68, 0.2);
  root.add(driver);
  const sw = makeSteeringWheel();
  sw.position.set(0, 1.22, -0.25);
  sw.rotation.x = -0.9;
  root.add(sw);
  // Nariz: frutilla de alerón (cuña)
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.7, 4), ddl);
  nose.rotation.x = -Math.PI / 2;
  nose.rotation.y = Math.PI / 4;
  nose.position.set(0, 0.6, -R - 0.25);
  root.add(nose);

  addWheels(model, [0.95, -0.75], [0.95, 0.75], 0.3, 0.13);
  enableShadows(root);
  return model;
}
