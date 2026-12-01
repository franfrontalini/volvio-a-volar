// Escenario: calle en pendiente, veredas, vallas, fardos de borde, público, casas, árboles, sierras,
// rampa de largada y arco de llegada. Todo instanciado y partido en tramos para que el frustum culling ayude.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_HALF, TRACK_EXTRA, TRACK_LENGTH } from '../config';
import { asphaltTexture, checkerTexture, flagTexture, skyTexture, textTexture } from '../cars/textures';
import { mulberry32, randRange } from '../util/rng';
import { FOAM_S, SLALOM_START } from './obstacleLayout';
import { PLATFORM_END, PLATFORM_START, RAMP_TOP, SAW_END, SAW_START, STRUCT_HALF, dropProfile, roadHeight, sawProfile, surfaceHeight } from './trackMath';

export const S_START = -60;
export const S_END = TRACK_LENGTH + TRACK_EXTRA;
const CHUNK = 80;

export function toWorld(s: number, x: number, h = 0, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(x, surfaceHeight(s) + h, -s);
}

/** Uniforms compartidos (animación del público). */
export const worldUniforms = { uTime: { value: 0 }, uCheer: { value: 0.4 } };

function strip(
  x0: number,
  x1: number,
  yOf: (s: number, x: number) => number,
  vScale: number,
  step = 2,
  sFrom = S_START,
  sTo = S_END,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let row = 0;
  for (let s = sFrom; s <= sTo + 0.001; s += step, row++) {
    pos.push(x0, yOf(s, x0), -s, x1, yOf(s, x1), -s);
    uv.push(0, s / vScale, 1, s / vScale);
    if (row > 0) {
      const a = (row - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function crowdMaterial(color: number): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ color });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = worldUniforms.uTime;
    shader.uniforms.uCheer = worldUniforms.uCheer;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uCheer;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifdef USE_INSTANCING
  float ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 0.93;
  transformed.y += max(0.0, sin(uTime * 7.0 + ph)) * 0.22 * uCheer;
#endif`,
      );
  };
  return m;
}

export interface World {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  mountains: THREE.Object3D;
  finishBanner: THREE.Object3D;
}

export function buildWorld(scene: THREE.Scene): World {
  const group = new THREE.Group();
  scene.add(group);

  // Cielo + niebla de tarde
  scene.background = skyTexture();
  scene.fog = new THREE.Fog(0xf0d8b0, 70, 230);

  const hemi = new THREE.HemisphereLight(0xbfdcff, 0x8a7a4a, 1.3);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2b0, 2.6);
  sun.position.set(-30, 40, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -14;
  sc.right = 14;
  sc.top = 14;
  sc.bottom = -14;
  sc.near = 1;
  sc.far = 120;
  sun.shadow.bias = -0.0008;
  scene.add(sun, sun.target);

  // Calle
  const asphalt = asphaltTexture();
  const road = new THREE.Mesh(
    strip(-ROAD_HALF, ROAD_HALF, (s) => roadHeight(s) + 0.002, 10),
    new THREE.MeshLambertMaterial({ map: asphalt }),
  );
  road.receiveShadow = true;
  group.add(road);

  // Veredas + cordón
  const curbMat = new THREE.MeshLambertMaterial({ color: 0xc9c2b2 });
  for (const side of [-1, 1]) {
    const x0 = side * ROAD_HALF,
      x1 = side * (ROAD_HALF + 2.2);
    const walk = new THREE.Mesh(
      strip(Math.min(x0, x1), Math.max(x0, x1), (s) => roadHeight(s) + 0.14, 4),
      curbMat,
    );
    walk.receiveShadow = true;
    group.add(walk);
    // Terreno (pasto seco cordobés) subiendo un poco hacia afuera
    const xa = side * (ROAD_HALF + 2.2),
      xb = side * 70;
    const terrain = new THREE.Mesh(
      strip(Math.min(xa, xb), Math.max(xa, xb), (s, x) => roadHeight(s) + 0.1 + Math.max(0, Math.abs(x) - 9) * 0.12, 8, 4),
      new THREE.MeshLambertMaterial({ color: 0x9fa257 }),
    );
    terrain.receiveShadow = true;
    group.add(terrain);
  }

  const r = mulberry32(99);
  const tmp = new THREE.Object3D();
  const col = new THREE.Color();

  // Geometrías base
  const fenceGeo = mergeGeometries([
    new THREE.BoxGeometry(0.06, 1.0, 0.06).translate(-1.2, 0.5, 0),
    new THREE.BoxGeometry(0.06, 1.0, 0.06).translate(1.2, 0.5, 0),
    new THREE.BoxGeometry(2.45, 0.5, 0.03).translate(0, 0.65, 0),
  ]);
  fenceGeo.rotateY(Math.PI / 2);
  const fenceMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const hayGeo = new THREE.BoxGeometry(1.2, 0.8, 1.6);
  const hayMat = new THREE.MeshLambertMaterial({ color: 0xd8b25a });
  const bodyGeo = new THREE.CylinderGeometry(0.22, 0.26, 1.1, 5).translate(0, 0.55, 0);
  const headGeo = new THREE.OctahedronGeometry(0.19, 0).translate(0, 1.3, 0);
  const bodyMat = crowdMaterial(0xffffff);
  const headMat = crowdMaterial(0xe0b48a);
  const flagGeo = new THREE.PlaneGeometry(0.7, 0.45).translate(0.35, 1.9, 0);
  const flagMat = crowdMaterial(0xffffff);
  flagMat.map = flagTexture();
  flagMat.side = THREE.DoubleSide;
  const trunkGeo = new THREE.CylinderGeometry(0.15, 0.22, 2, 5).translate(0, 1, 0);
  const crownGeo = new THREE.IcosahedronGeometry(1.6, 0).translate(0, 3, 0);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2a });
  const crownMat = new THREE.MeshLambertMaterial({ color: 0x5d7a2e, flatShading: true });
  const houseGeo = new THREE.BoxGeometry(6, 3.2, 6).translate(0, 1.6, 0);
  const roofGeo = new THREE.ConeGeometry(4.6, 1.8, 4).rotateY(Math.PI / 4).translate(0, 4.1, 0);
  const houseMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0xa4532f });
  const shirtColors = [0x74acdf, 0xffffff, 0xf6c343, 0xc0392b, 0x5f7a32, 0x2a3f6b, 0xe86fb0, 0xff8a3d];
  const houseColors = [0xf2e6cf, 0xe9d3b0, 0xf5f0e6, 0xd9c7a3, 0xcfe0e8];

  for (let c0 = S_START; c0 < S_END; c0 += CHUNK) {
    const c1 = Math.min(S_END, c0 + CHUNK);
    const fences: THREE.Matrix4[] = [];
    const fenceCols: THREE.Color[] = [];
    const hays: THREE.Matrix4[] = [];
    const people: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const flags: THREE.Matrix4[] = [];
    const trees: THREE.Matrix4[] = [];
    const houses: { m: THREE.Matrix4; c: THREE.Color }[] = [];

    for (const side of [-1, 1]) {
      // Vallas celeste/blanco
      let i = 0;
      for (let s = c0; s < c1; s += 2.5, i++) {
        tmp.position.set(side * (ROAD_HALF + 1.9), roadHeight(s) + 0.14, -s);
        tmp.rotation.set(0, 0, 0);
        tmp.scale.set(1, 1, 1);
        tmp.updateMatrix();
        fences.push(tmp.matrix.clone());
        fenceCols.push(new THREE.Color(i % 2 ? 0x74acdf : 0xffffff));
      }
      // Fardos de borde en tandas
      for (let s = c0; s < c1; s += 1.7) {
        if (s > PLATFORM_START - 2 && s < 2) continue;
        if (Math.floor(s / 40) % 2 === (side > 0 ? 0 : 1)) continue;
        tmp.position.set(side * (ROAD_HALF + 0.75), roadHeight(s) + 0.54, -s);
        tmp.rotation.set(0, (r() - 0.5) * 0.15, 0);
        tmp.updateMatrix();
        hays.push(tmp.matrix.clone());
      }
      // Público
      const dense = (s: number) => s < 20 || s > TRACK_LENGTH - 40;
      for (let s = c0; s < c1; s += 0.9) {
        for (const row of [9.0, 10.1, 11.3]) {
          if (r() > (dense(s) ? 0.9 : 0.45)) continue;
          const x = side * (row + randRange(r, -0.25, 0.25));
          tmp.position.set(x, roadHeight(s) + 0.1 + Math.max(0, row - 9) * 0.12, -s + randRange(r, -0.3, 0.3));
          tmp.rotation.set(0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
          const sc = randRange(r, 0.85, 1.12);
          tmp.scale.set(sc, sc, sc);
          tmp.updateMatrix();
          people.push({ m: tmp.matrix.clone(), c: col.setHex(shirtColors[Math.floor(r() * shirtColors.length)]).clone() });
          if (r() < 0.06) flags.push(tmp.matrix.clone());
        }
      }
      // Árboles y casas
      for (let s = c0; s < c1; s += randRange(r, 6, 11)) {
        const x = side * randRange(r, 13, 45);
        tmp.position.set(x, roadHeight(s) + 0.1 + (Math.abs(x) - 9) * 0.12, -s);
        tmp.rotation.set(0, r() * 6, 0);
        const sc = randRange(r, 0.8, 1.4);
        tmp.scale.set(sc, sc, sc);
        tmp.updateMatrix();
        trees.push(tmp.matrix.clone());
      }
      for (let s = c0 + 6; s < c1; s += randRange(r, 14, 22)) {
        const x = side * randRange(r, 19, 30);
        tmp.position.set(x, roadHeight(s) + 0.1 + (Math.abs(x) - 9) * 0.12 - 0.3, -s);
        tmp.rotation.set(0, randRange(r, -0.2, 0.2), 0);
        tmp.scale.set(randRange(r, 0.8, 1.3), randRange(r, 0.9, 1.2), randRange(r, 0.8, 1.2));
        tmp.updateMatrix();
        houses.push({ m: tmp.matrix.clone(), c: col.setHex(houseColors[Math.floor(r() * houseColors.length)]).clone() });
      }
    }

    const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, ms: THREE.Matrix4[], colors?: THREE.Color[], shadow = false) => {
      if (!ms.length) return;
      const im = new THREE.InstancedMesh(geo, mat, ms.length);
      ms.forEach((m, k) => {
        im.setMatrixAt(k, m);
        if (colors) im.setColorAt(k, colors[k]);
      });
      im.castShadow = shadow;
      im.receiveShadow = false;
      im.computeBoundingSphere();
      group.add(im);
    };
    inst(fenceGeo, fenceMat, fences, fenceCols);
    inst(hayGeo, hayMat, hays, undefined, true);
    inst(bodyGeo, bodyMat, people.map((p) => p.m), people.map((p) => p.c));
    inst(headGeo, headMat, people.map((p) => p.m));
    inst(flagGeo, flagMat, flags);
    inst(trunkGeo, trunkMat, trees);
    inst(crownGeo, crownMat, trees);
    inst(houseGeo, houseMat, houses.map((h) => h.m), houses.map((h) => h.c));
    inst(roofGeo, roofMat, houses.map((h) => h.m));
  }

  // Largada: torre de madera (plataforma donde empujan + bajada a 45°) y rampa serrucho al pie
  const towerMat = new THREE.MeshLambertMaterial({ color: 0x8a6a45 });
  const sawMat = new THREE.MeshLambertMaterial({ color: 0xb58a52 });
  // Forma en el plano (s, altura); se extruye a lo ancho y se gira para que s -> -z.
  const extrudeAcross = (pts: [number, number][], half: number, mat: THREE.Material) => {
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: half * 2, bevelEnabled: false, curveSegments: 1 });
    geo.rotateY(Math.PI / 2);
    geo.translate(-half, 0, 0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    group.add(mesh);
  };
  extrudeAcross([[PLATFORM_START, 0], ...dropProfile().reverse(), [PLATFORM_START, RAMP_TOP]], STRUCT_HALF, towerMat);
  extrudeAcross([[SAW_END, roadHeight(SAW_END) - 0.05], ...sawProfile().reverse(), [SAW_START, roadHeight(SAW_START) - 0.05]], ROAD_HALF, sawMat);
  // Filo de cada diente pintado de amarillo para que se lea el serrucho
  const crestMat = new THREE.MeshLambertMaterial({ color: 0xf6c343 });
  for (const [s0, y] of sawProfile().filter((_, i) => i % 2 === 1)) {
    const crest = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF * 2, 0.05, 0.3), crestMat);
    crest.position.set(0, y + 0.02, -(s0 - 0.13));
    group.add(crest);
  }
  // Barandas celeste y blanco a los costados de la torre
  const postGeo = new THREE.BoxGeometry(0.08, 0.7, 0.08);
  const postMats = [new THREE.MeshLambertMaterial({ color: 0xffffff }), new THREE.MeshLambertMaterial({ color: 0x74acdf })];
  for (const side of [-1, 1]) {
    let k = 0;
    for (let s0 = PLATFORM_START + 0.3; s0 < -0.5; s0 += 1.2, k++) {
      const post = new THREE.Mesh(postGeo, postMats[k % 2]);
      post.position.set(side * (STRUCT_HALF - 0.05), surfaceHeight(s0) + 0.35, -s0);
      group.add(post);
    }
  }
  addArch(group, PLATFORM_END + 0.4, 'LARGADA', 0x74acdf, textTexture('AUTOS LOCOS · MENDIOLAZA', { w: 1024, h: 128, color: '#ffffff', bg: '#74acdf', font: 'bold 84px Anton, Impact, sans-serif' }), STRUCT_HALF + 0.4, RAMP_TOP);
  addArch(group, SLALOM_START - 14, 'SLALOM', 0xc0392b, textTexture('¡ZIGZAG ENTRE LOS PORTONES!', { w: 1024, h: 128, color: '#ffffff', bg: '#c0392b', font: 'bold 80px Anton, Impact, sans-serif' }));
  addArch(group, FOAM_S - 11, 'ESPUMA LOCA', 0xe86fb0, textTexture('¡AGARRATE QUE VIENE LA ESPUMA!', { w: 1024, h: 128, color: '#ffffff', bg: '#e86fb0', font: 'bold 76px Anton, Impact, sans-serif' }));

  // Llegada: franja damero + arco
  const checker = checkerTexture(12, 2);
  checker.wrapT = THREE.RepeatWrapping;
  const finishStrip = new THREE.Mesh(
    strip(-ROAD_HALF, ROAD_HALF, (s) => roadHeight(s) + 0.012, 2.2, 0.5, TRACK_LENGTH - 1.1, TRACK_LENGTH + 1.1),
    new THREE.MeshLambertMaterial({ map: checker }),
  );
  finishStrip.receiveShadow = true;
  group.add(finishStrip);
  const finishBanner = addArch(group, TRACK_LENGTH, 'LLEGADA', 0x111111, checkerTexture(16, 2));

  // Sierras de fondo (siguen a la cámara, sin niebla)
  const mountains = buildMountains();
  scene.add(mountains);

  return { group, sun, mountains, finishBanner };
}

function addArch(
  group: THREE.Group,
  s: number,
  label: string,
  color: number,
  bannerTex: THREE.Texture,
  half = ROAD_HALF + 0.6,
  baseY?: number,
): THREE.Object3D {
  const base = toWorld(s, 0);
  if (baseY !== undefined) base.y = baseY;
  const arch = new THREE.Group();
  arch.position.copy(base);
  const postMat = new THREE.MeshLambertMaterial({ color });
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6, 0.5), postMat);
    post.position.set(side * half, 3, 0);
    post.castShadow = true;
    arch.add(post);
  }
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(half * 2 + 0.5, 1.3, 0.2),
    [postMat, postMat, postMat, postMat, new THREE.MeshBasicMaterial({ map: bannerTex }), new THREE.MeshBasicMaterial({ map: bannerTex })],
  );
  banner.position.y = 5.6;
  arch.add(banner);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 1),
    new THREE.MeshBasicMaterial({ map: textTexture(label, { w: 512, h: 128, color: '#fff', bg: '#111', font: 'bold 96px Anton, Impact, sans-serif' }) }),
  );
  sign.position.set(0, 6.75, 0.11);
  arch.add(sign);
  group.add(arch);
  return arch;
}

function buildMountains(): THREE.Object3D {
  const r = mulberry32(5);
  const g = new THREE.Group();
  const layers: [number, number, number, number][] = [
    [250, 36, 0x8fa6c4, 0],
    [232, 22, 0xa3b38c, 1],
  ];
  for (const [radius, height, color, seedOff] of layers) {
    const seg = 64;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const hh = height * (0.35 + 0.65 * Math.abs(Math.sin(a * 3 + seedOff) * 0.6 + Math.sin(a * 7.3) * 0.25 + (r() - 0.5) * 0.3));
      pos.push(Math.cos(a) * radius, -30, Math.sin(a) * radius, Math.cos(a) * radius, hh, Math.sin(a) * radius);
      if (i > 0) {
        const k = (i - 1) * 2;
        idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, fog: false, side: THREE.DoubleSide }));
    g.add(m);
  }
  return g;
}
