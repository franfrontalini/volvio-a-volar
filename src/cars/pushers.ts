// Los dos ayudantes que empujan el auto en la largada (low-poly, animados por código).
import * as THREE from 'three';

export interface Pusher {
  root: THREE.Group;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  torso: THREE.Object3D;
}

const skin = new THREE.MeshLambertMaterial({ color: 0xd9a77c });
const pants = new THREE.MeshLambertMaterial({ color: 0xc49a5c });
const shoe = new THREE.MeshLambertMaterial({ color: 0x222222 });

function limb(len: number, w: number, mat: THREE.Material): THREE.Group {
  // Pivote arriba, el miembro cuelga hacia -Y
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, w), mat);
  m.position.y = -len / 2;
  m.castShadow = true;
  g.add(m);
  return g;
}

export function buildPusher(shirtColor: number, capColor: number): Pusher {
  const shirt = new THREE.MeshLambertMaterial({ color: shirtColor });
  const root = new THREE.Group();
  const legL = limb(0.85, 0.16, pants);
  const legR = limb(0.85, 0.16, pants);
  legL.position.set(-0.13, 0.88, 0);
  legR.position.set(0.13, 0.88, 0);
  for (const leg of [legL, legR]) {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.08, 0.28), shoe);
    foot.position.set(0, -0.85, -0.06);
    leg.add(foot);
  }
  root.add(legL, legR);

  // Torso inclinado hacia adelante (empujando). Pivote en la cadera.
  const torso = new THREE.Group();
  torso.position.y = 0.9;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.62, 0.26), shirt);
  chest.position.y = 0.31;
  chest.castShadow = true;
  torso.add(chest);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), skin);
  head.position.y = 0.78;
  head.castShadow = true;
  torso.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: capColor }));
  cap.position.y = 0.82;
  torso.add(cap);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.14), cap.material);
  visor.position.set(0, 0.83, -0.16);
  torso.add(visor);
  const armL = limb(0.62, 0.12, shirt);
  const armR = limb(0.62, 0.12, shirt);
  armL.position.set(-0.27, 0.56, 0);
  armR.position.set(0.27, 0.56, 0);
  torso.add(armL, armR);
  root.add(torso);
  return { root, legL, legR, armL, armR, torso };
}

/**
 * Pose: `run` 0..1 (0 quieto, 1 corriendo), `push` 0..1 (brazos al frente e inclinado),
 * `cheer` 0..1 (brazos arriba festejando), `t` tiempo para el ciclo de pasos.
 */
export function posePusher(p: Pusher, t: number, run: number, push: number, cheer: number): void {
  const stride = Math.sin(t * 13) * 0.8 * run;
  p.legL.rotation.x = stride;
  p.legR.rotation.x = -stride;
  p.torso.rotation.x = -0.75 * push - 0.1 * run;
  // Brazos: adelante (empujar) = +PI/2 respecto del torso; arriba (festejo) = +PI
  const armBase = (Math.PI / 2) * push + Math.PI * 0.95 * cheer;
  const wave = cheer * Math.sin(t * 9) * 0.35;
  p.armL.rotation.x = armBase + wave;
  p.armR.rotation.x = armBase - wave;
  p.armL.rotation.z = -0.25 * cheer;
  p.armR.rotation.z = 0.25 * cheer;
  p.root.position.y = Math.abs(Math.sin(t * 13)) * 0.06 * run + Math.abs(Math.sin(t * 9)) * 0.12 * cheer;
}
