// Escenario de cada nivel: calle (asfalto o ripio) que sigue las curvas, veredas, vallas o guardarraíl,
// público, casas, árboles, laderas de sierra, puente, torre de largada y arcos.
// Lo repetido va instanciado y partido en tramos para que el frustum culling ayude.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { asphaltTexture, checkerTexture, flagTexture, gravelTexture, skyTexture, textTexture } from '../cars/textures';
import { mulberry32, randRange } from '../util/rng';
import {
  PLATFORM_END,
  PLATFORM_START,
  RAMP_TOP,
  SAW_END,
  SAW_START,
  STRUCT_HALF,
  S_START,
  bridgeAt,
  clearOfRoad,
  dropProfile,
  hasSaw,
  frameAt,
  innerReach,
  isGravel,
  level,
  mountainAt,
  roadHalf,
  roadHeight,
  sawProfile,
  surfaceHeight,
  trackEnd,
  trackLength,
  type Frame,
} from './trackMath';

const CHUNK = 80;
const fr: Frame = { x: 0, z: 0, heading: 0, rx: 1, rz: 0 };

/** Punto (s, x, altura sobre la superficie) en el mundo. */
export function toWorld(s: number, x: number, h = 0, out = new THREE.Vector3()): THREE.Vector3 {
  const f = frameAt(s, fr);
  return out.set(f.x + x * f.rx, surfaceHeight(s) + h, f.z + x * f.rz);
}

/** Rumbo de la calle en s (para orientar objetos: rotation.y). */
export function headingAt(s: number): number {
  return frameAt(s, fr).heading;
}

/** Uniforms compartidos (animación del público). */
export const worldUniforms = { uTime: { value: 0 }, uCheer: { value: 0.4 } };

/** Altura del terreno a los costados (pueblo, ladera de sierra o barranco, cauce del puente). */
export function terrainY(s: number, x: number): number {
  const rh = roadHalf();
  const ax = Math.abs(x);
  const side = Math.sign(x) || 1;
  let y = roadHeight(s) + 0.1;
  const town = Math.max(0, ax - (rh + 3)) * 0.12;
  const m = mountainAt(s);
  let mount = 0;
  if (m.w > 0) {
    const d = ax - rh - 1.2;
    // Ladera con bultos de piedra (pared) o barranco (del otro lado)
    const bumps = (Math.sin(s * 0.21 + x * 0.37) * 0.6 + Math.sin(s * 0.077 - x * 0.19) * 0.9) * Math.min(1, Math.max(0, d) / 4);
    mount =
      side === m.wall ? Math.min(20, Math.max(0, d) * 1.15) + bumps * 1.6 : -Math.min(24, Math.max(0, d - 1.2) * 0.75) + bumps;
  }
  y += town * (1 - m.w) + mount * m.w;
  const b = bridgeAt(s);
  if (b > 0 && ax > rh + 0.4) y -= 4.5 * b * Math.min(1, (ax - rh - 0.4) / 2.5);
  return y;
}

/** Grilla que sigue el eje: columnas laterales `xs(s)` y altura `yOf(s, x)`. */
function grid(
  xs: (s: number) => number[],
  yOf: (s: number, x: number) => number,
  opts: { step?: number; sFrom?: number; sTo?: number; vScale?: number; color?: (s: number, x: number, c: THREE.Color) => void } = {},
): THREE.BufferGeometry {
  const { step = 2, sFrom = S_START, sTo = trackEnd(), vScale = 10, color } = opts;
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  let row = 0,
    cols = 0;
  for (let s = sFrom; s <= sTo + 0.001; s += step, row++) {
    const f = frameAt(s, fr);
    const xr = xs(s);
    cols = xr.length;
    xr.forEach((x, i) => {
      pos.push(f.x + x * f.rx, yOf(s, x), f.z + x * f.rz);
      uv.push(i / (cols - 1), s / vScale);
      if (color) {
        color(s, x, c);
        col.push(c.r, c.g, c.b);
      }
    });
    if (row > 0) {
      const a = (row - 1) * cols,
        b = row * cols;
      for (let i = 0; i < cols - 1; i++) idx.push(a + i, a + i + 1, b + i, a + i + 1, b + i + 1, b + i);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (color) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Tramos [s0, s1) donde se cumple `pred` (muestreo cada 2 m). */
function spansWhere(pred: (s: number) => boolean, from = S_START, to = trackEnd()): [number, number][] {
  const out: [number, number][] = [];
  let start: number | null = null;
  for (let s = from; s <= to; s += 2) {
    const ok = pred(s);
    if (ok && start === null) start = s;
    if (!ok && start !== null) {
      out.push([start, s]);
      start = null;
    }
  }
  if (start !== null) out.push([start, to]);
  return out;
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
  dispose(): void;
}

export function buildWorld(scene: THREE.Scene): World {
  const L = level();
  const look = L.look;
  const rh = roadHalf();
  const end = trackEnd();
  const len = trackLength();
  const group = new THREE.Group();
  scene.add(group);

  // Cielo + niebla
  const sky = skyTexture(look.sky);
  scene.background = sky;
  scene.fog = new THREE.Fog(look.fog, 70, 230);

  const hemi = new THREE.HemisphereLight(0xbfdcff, 0x8a7a4a, look.hemi);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(look.sun, look.sunI);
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
  group.add(sun, sun.target);

  const town = (s: number) => mountainAt(s).w < 0.5;
  const onBridge = (s: number) => bridgeAt(s) > 0.05;

  // Calle: asfalto o ripio por tramos
  const asphaltMat = new THREE.MeshLambertMaterial({ map: asphaltTexture() });
  const gravelMat = new THREE.MeshLambertMaterial({ map: gravelTexture() });
  const roadXs = () => [-rh, rh];
  const roadY = (s: number) => roadHeight(s) + 0.002;
  for (const gravel of [false, true]) {
    for (const [a, b] of spansWhere((s) => isGravel(s) === gravel)) {
      const m = new THREE.Mesh(grid(roadXs, roadY, { sFrom: a, sTo: b }), gravel ? gravelMat : asphaltMat);
      m.receiveShadow = true;
      group.add(m);
    }
  }

  // Veredas (solo en el pueblo, con asfalto y fuera del puente)
  const curbMat = new THREE.MeshLambertMaterial({ color: 0xc9c2b2 });
  const walkSpans = spansWhere((s) => town(s) && !isGravel(s) && !onBridge(s));
  for (const side of [-1, 1]) {
    for (const [a, b] of walkSpans) {
      const walk = new THREE.Mesh(
        grid(() => (side < 0 ? [-rh - 2.2, -rh] : [rh, rh + 2.2]), (s) => roadHeight(s) + 0.14, { step: 4, sFrom: a, sTo: b }),
        curbMat,
      );
      walk.receiveShadow = true;
      group.add(walk);
    }
  }

  // Terreno: pasto en el pueblo, ladera de piedra y barranco en la sierra (colores por vértice)
  const grass = new THREE.Color(look.grass);
  const rock = new THREE.Color(0x8b7d6b);
  const dirt = new THREE.Color(0x9a8358);
  const OFFS = [0, 1.2, 2.2, 4, 7, 11, 16, 24, 36, 50, 66];
  for (const side of [-1, 1]) {
    const terrain = new THREE.Mesh(
      grid(
        (s) => {
          const reach = innerReach(s, side, rh + 66);
          const xs = OFFS.map((o) => Math.min(rh + o, reach) * side);
          return side < 0 ? xs.reverse() : xs;
        },
        terrainY,
        {
          step: 4,
          color: (s, x, c) => {
            const m = mountainAt(s);
            const d = Math.abs(x) - rh - 1.2;
            c.copy(grass);
            if (m.w > 0 && d > 0) {
              // Manchones de pasto y monte sobre la piedra
              const patch = Math.sin(s * 0.13 + x * 0.29) + Math.sin(s * 0.051 - x * 0.11);
              const k = Math.min(1, d / 3) * m.w * (patch > 0.6 ? 0.35 : 1);
              c.lerp(Math.sign(x) === m.wall ? rock : dirt, k);
              c.offsetHSL(0, 0, Math.sin(s * 0.7 + x * 1.3) * 0.03);
            }
          },
        },
      ),
      new THREE.MeshLambertMaterial({ vertexColors: true }),
    );
    terrain.receiveShadow = true;
    group.add(terrain);
  }

  // Puente sobre el arroyo: barandas de hormigón y agua abajo
  if (L.bridge) {
    const concrete = new THREE.MeshLambertMaterial({ color: 0xd8d2c4 });
    for (const side of [-1, 1]) {
      for (let s = L.bridge.s0 - 6; s < L.bridge.s1 + 6; s += 2) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.9, 2.05), concrete);
        post.position.copy(toWorld(s + 1, side * (rh + 0.2), 0.45));
        post.rotation.y = headingAt(s + 1);
        post.castShadow = true;
        group.add(post);
      }
    }
    // Losa del puente (para que no se vea la calle "flotando" sobre el cauce)
    const deckGeo = new THREE.BoxGeometry(rh * 2 + 0.8, 0.7, 2.05);
    for (let s = L.bridge.s0 - 6; s < L.bridge.s1 + 6; s += 2) {
      const deck = new THREE.Mesh(deckGeo, concrete);
      deck.position.copy(toWorld(s + 1, 0, -0.42));
      deck.rotation.y = headingAt(s + 1);
      group.add(deck);
    }
    const mid = (L.bridge.s0 + L.bridge.s1) / 2;
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 16).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: 0x5d8fb5, transparent: true, opacity: 0.9 }),
    );
    // El plano es largo en X local: girado con el rumbo, el arroyo cruza por debajo de la calle
    water.position.copy(toWorld(mid, 0, -3.9));
    water.rotation.y = headingAt(mid);
    group.add(water);
  }

  const r = mulberry32(L.seed + 99);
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
  const railGeo = mergeGeometries([
    new THREE.BoxGeometry(0.1, 0.75, 0.1).translate(0, 0.375, 0),
    new THREE.BoxGeometry(0.06, 0.3, 2.55).translate(0, 0.62, 0),
  ]);
  const railMat = new THREE.MeshLambertMaterial({ color: 0xb9bcc0 });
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
  const crownColors = [0x5d7a2e, 0x6b8a35, 0x4f6a28, 0x7a8f3a];

  /** Matriz de un objeto parado en (s, x) sobre el terreno, girado con la calle. */
  const place = (s: number, x: number, y: number | null, rotY: number, scale: THREE.Vector3Like): THREE.Matrix4 => {
    const f = frameAt(s, fr);
    tmp.position.set(f.x + x * f.rx, y ?? terrainY(s, x), f.z + x * f.rz);
    tmp.rotation.set(0, f.heading + rotY, 0);
    tmp.scale.set(scale.x, scale.y, scale.z);
    tmp.updateMatrix();
    return tmp.matrix.clone();
  };
  const ONE = { x: 1, y: 1, z: 1 };
  const clear = (s: number, x: number, margin: number) => {
    if (Math.abs(x) > innerReach(s, Math.sign(x), 999) - 1) return false; // más allá del terreno
    const f = frameAt(s, fr);
    return clearOfRoad(f.x + x * f.rx, f.z + x * f.rz, s, margin);
  };
  const dense = (s: number) => s < 20 || s > len - 40;

  for (let c0 = S_START; c0 < end; c0 += CHUNK) {
    const c1 = Math.min(end, c0 + CHUNK);
    const fences: THREE.Matrix4[] = [];
    const fenceCols: THREE.Color[] = [];
    const rails: THREE.Matrix4[] = [];
    const hays: THREE.Matrix4[] = [];
    const people: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const flags: THREE.Matrix4[] = [];
    const trees: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const houses: { m: THREE.Matrix4; c: THREE.Color }[] = [];

    for (const side of [-1, 1]) {
      // Vallas celeste/blanco en el pueblo, guardarraíl del lado del barranco en la sierra
      let i = 0;
      for (let s = c0; s < c1; s += 2.5, i++) {
        if (onBridge(s)) continue;
        const m = mountainAt(s);
        if (m.w < 0.5) {
          const x = side * (rh + 1.9);
          fences.push(place(s, x, roadHeight(s) + 0.14, 0, ONE));
          fenceCols.push(new THREE.Color(i % 2 ? 0x74acdf : 0xffffff));
        } else if (side !== m.wall) {
          rails.push(place(s, side * (rh + 0.45), roadHeight(s), 0, ONE));
        }
      }
      // Fardos de borde en tandas (pueblo)
      for (let s = c0; s < c1; s += 1.7) {
        if (s > PLATFORM_START - 2 && s < 2) continue;
        if (!town(s) || onBridge(s)) continue;
        if (Math.floor(s / 40) % 2 === (side > 0 ? 0 : 1)) continue;
        hays.push(place(s, side * (rh + 0.75), roadHeight(s) + 0.54, (r() - 0.5) * 0.15, ONE));
      }
      // Público: tribunas en el pueblo; en la sierra, poca gente parada en la ladera
      for (let s = c0; s < c1; s += 0.9) {
        if (onBridge(s)) continue;
        const m = mountainAt(s);
        const inTown = m.w < 0.5;
        if (!inTown && side !== m.wall) continue;
        for (const row of [3.0, 4.1, 5.3]) {
          const p = inTown ? (dense(s) ? 0.9 : 0.45) : 0.12;
          if (r() > p) continue;
          const x = side * (rh + row + (inTown ? 0 : 1.5) + randRange(r, -0.25, 0.25));
          const ds = randRange(r, -0.3, 0.3);
          if (!clear(s + ds, x, 1.2)) continue;
          const sc = randRange(r, 0.85, 1.12);
          const m4 = place(s + ds, x, null, side > 0 ? -Math.PI / 2 : Math.PI / 2, { x: sc, y: sc, z: sc });
          people.push({ m: m4, c: col.setHex(shirtColors[Math.floor(r() * shirtColors.length)]).clone() });
          if (r() < 0.06) flags.push(m4);
        }
      }
      // Árboles (más en la sierra) y casas (solo en el pueblo)
      for (let s = c0; s < c1; ) {
        const inTown = town(s);
        s += inTown ? randRange(r, 6, 11) : randRange(r, 3, 6);
        const x = side * randRange(r, inTown ? rh + 7 : rh + 3, inTown ? 45 : 40);
        if (!clear(s, x, 2.5)) continue;
        const sc = randRange(r, inTown ? 0.8 : 0.6, inTown ? 1.4 : 1.1);
        trees.push({ m: place(s, x, null, r() * 6, { x: sc, y: sc, z: sc }), c: col.setHex(crownColors[Math.floor(r() * crownColors.length)]).clone() });
      }
      for (let s = c0 + 6; s < c1; s += randRange(r, 14, 22)) {
        if (!town(s) || onBridge(s)) continue;
        const x = side * randRange(r, rh + 13, rh + 24);
        if (!clear(s, x, 4)) continue;
        const m4 = place(s, x, terrainY(s, x) - 0.3, randRange(r, -0.2, 0.2), {
          x: randRange(r, 0.8, 1.3),
          y: randRange(r, 0.9, 1.2),
          z: randRange(r, 0.8, 1.2),
        });
        houses.push({ m: m4, c: col.setHex(houseColors[Math.floor(r() * houseColors.length)]).clone() });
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
    inst(railGeo, railMat, rails);
    inst(hayGeo, hayMat, hays, undefined, true);
    inst(bodyGeo, bodyMat, people.map((p) => p.m), people.map((p) => p.c));
    inst(headGeo, headMat, people.map((p) => p.m));
    inst(flagGeo, flagMat, flags);
    inst(trunkGeo, trunkMat, trees.map((t) => t.m));
    inst(crownGeo, crownMat, trees.map((t) => t.m), trees.map((t) => t.c));
    inst(houseGeo, houseMat, houses.map((h) => h.m), houses.map((h) => h.c));
    inst(roofGeo, roofMat, houses.map((h) => h.m));
  }

  // Largada: torre de madera (plataforma donde empujan + bajada) y, en algunos niveles, rampa serrucho al pie.
  // Antes de s≈60 la calle es recta en todos los niveles, así que se arma en coordenadas directas.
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
  if (hasSaw()) {
    extrudeAcross([[SAW_END, roadHeight(SAW_END) - 0.05], ...sawProfile().reverse(), [SAW_START, roadHeight(SAW_START) - 0.05]], rh, sawMat);
    // Filo de cada diente pintado de amarillo para que se lea el serrucho
    const crestMat = new THREE.MeshLambertMaterial({ color: 0xf6c343 });
    const crestGeo = new THREE.BoxGeometry(rh * 2, 0.05, 0.3);
    for (const [s0, y] of sawProfile().filter((_, i) => i % 2 === 1)) {
      const crest = new THREE.Mesh(crestGeo, crestMat);
      crest.position.set(0, y + 0.02, -(s0 - 0.13));
      group.add(crest);
    }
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
  const bannerTex = (text: string, bg: string) => {
    const light = new THREE.Color(bg).getHSL({ h: 0, s: 0, l: 0 }).l > 0.6;
    return textTexture(text, { w: 1024, h: 128, color: light ? '#1d2412' : '#ffffff', bg, font: `bold ${text.length > 26 ? 70 : 82}px Anton, Impact, sans-serif` });
  };
  addArch(group, PLATFORM_END + 0.4, 'LARGADA', 0x74acdf, bannerTex(`AUTOS LOCOS · ${L.town.toUpperCase()}`, '#74acdf'), STRUCT_HALF + 0.4, RAMP_TOP);
  for (const a of L.arches) {
    addArch(group, a.s, a.label, a.color, bannerTex(a.banner, `#${a.color.toString(16).padStart(6, '0')}`), rh + 0.6);
  }

  // Llegada: franja damero + arco
  const checker = checkerTexture(12, 2);
  checker.wrapT = THREE.RepeatWrapping;
  const finishStrip = new THREE.Mesh(
    grid(roadXs, (s) => roadHeight(s) + 0.012, { step: 0.5, sFrom: len - 1.1, sTo: len + 1.1, vScale: 2.2 }),
    new THREE.MeshLambertMaterial({ map: checker }),
  );
  finishStrip.receiveShadow = true;
  group.add(finishStrip);
  addArch(group, len, 'LLEGADA', 0x111111, checkerTexture(16, 2), rh + 0.6);

  if (look.night) buildStreetLights(group, onBridge);

  // Sierras de fondo (siguen a la cámara, sin niebla)
  const mountains = buildMountains(look.hills, look.hillH, L.seed);
  if (look.night) addNightSky(mountains, L.seed);
  scene.add(mountains);

  return {
    group,
    sun,
    mountains,
    dispose() {
      scene.remove(group, mountains);
      const textures = new Set<THREE.Texture>([sky]);
      const free = (o: THREE.Object3D) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats) {
          const map = (mat as THREE.MeshLambertMaterial).map;
          if (map) textures.add(map);
          mat.dispose();
        }
      };
      group.traverse(free);
      mountains.traverse(free);
      textures.forEach((t) => t.dispose());
    },
  };
}

/** Textura radial blanca → transparente (charcos de luz, halos, estrellas). */
function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.4, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Noche: faroles alternados a los costados, con halo y un charco de luz cálida sobre la calle. */
function buildStreetLights(group: THREE.Group, onBridge: (s: number) => boolean): void {
  const rh = roadHalf();
  const len = trackLength();
  const H = 5.6;
  const R = 5.5; // radio del charco de luz
  const poles: THREE.BufferGeometry[] = [];
  const halos: number[] = [];
  const pool = { pos: [] as number[], uv: [] as number[], idx: [] as number[] };
  const pole = new THREE.CylinderGeometry(0.07, 0.1, H, 6).translate(0, H / 2, 0);
  const arm = new THREE.BoxGeometry(1.7, 0.08, 0.08).translate(-0.85, H - 0.05, 0);
  const lamp = new THREE.BoxGeometry(0.5, 0.14, 0.3).translate(-1.6, H - 0.12, 0);
  const proto = mergeGeometries([pole, arm, lamp])!;
  const f: Frame = { x: 0, z: 0, heading: 0, rx: 1, rz: 0 };
  let side = 1;
  for (let s = 6; s < len + 60; s += 22, side = -side) {
    if (onBridge(s)) continue;
    frameAt(s, f);
    const px = side * (rh + 1.3);
    const g = proto.clone();
    // El brazo apunta hacia la calle
    g.rotateY(side > 0 ? 0 : Math.PI);
    g.rotateY(f.heading);
    g.translate(f.x + px * f.rx, roadHeight(s), f.z + px * f.rz);
    poles.push(g);
    const bx = side * (rh - 0.3);
    halos.push(f.x + bx * f.rx, roadHeight(s) + H - 0.25, f.z + bx * f.rz);
    // Charco de luz: parche que sigue la calle (curvas y pendiente)
    const xc = side * (rh - 1.6);
    const N = 7;
    const base = pool.pos.length / 3;
    for (let i = 0; i < N; i++) {
      const ss = s - R + (2 * R * i) / (N - 1);
      frameAt(ss, f);
      for (let j = 0; j < N; j++) {
        const x = Math.max(-rh, Math.min(rh, xc - R + (2 * R * j) / (N - 1)));
        pool.pos.push(f.x + x * f.rx, roadHeight(ss) + 0.03, f.z + x * f.rz);
        pool.uv.push((x - xc) / (2 * R) + 0.5, (ss - s) / (2 * R) + 0.5);
        if (i > 0 && j > 0) {
          const a = base + (i - 1) * N + j - 1,
            b = base + i * N + j - 1;
          pool.idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
  }
  if (!poles.length) return;
  const polesMesh = new THREE.Mesh(mergeGeometries(poles)!, new THREE.MeshLambertMaterial({ color: 0x3a3d44 }));
  group.add(polesMesh);
  const glow = glowTexture();
  const warm = 0xffcf87;
  const poolGeo = new THREE.BufferGeometry();
  poolGeo.setAttribute('position', new THREE.Float32BufferAttribute(pool.pos, 3));
  poolGeo.setAttribute('uv', new THREE.Float32BufferAttribute(pool.uv, 2));
  poolGeo.setIndex(pool.idx);
  const poolMesh = new THREE.Mesh(
    poolGeo,
    new THREE.MeshBasicMaterial({ map: glow, color: warm, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  poolMesh.renderOrder = 1;
  group.add(poolMesh);
  const haloGeo = new THREE.BufferGeometry();
  haloGeo.setAttribute('position', new THREE.Float32BufferAttribute(halos, 3));
  const haloMat = new THREE.PointsMaterial({
    map: glow,
    color: warm,
    size: 2.6,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  group.add(new THREE.Points(haloGeo, haloMat));
}

/** Luna y estrellas (van en el grupo de las sierras, que sigue a la cámara). */
function addNightSky(mountains: THREE.Object3D, seed: number): void {
  const r = mulberry32(seed + 11);
  const pts: number[] = [];
  for (let i = 0; i < 500; i++) {
    const a = r() * Math.PI * 2;
    const el = 0.12 + Math.pow(r(), 0.7) * 1.3; // casi nada pegado al horizonte
    pts.push(Math.cos(a) * Math.cos(el) * 210, 14 + Math.sin(el) * 210, Math.sin(a) * Math.cos(el) * 210);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const stars = new THREE.Points(
    geo,
    new THREE.PointsMaterial({ color: 0xdde6ff, size: 1.1, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }),
  );
  stars.renderOrder = -2;
  mountains.add(stars);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(7, 20, 14), new THREE.MeshBasicMaterial({ color: 0xf4f1dc, fog: false }));
  moon.position.set(-110, 95, -150);
  mountains.add(moon);
}

function addArch(group: THREE.Group, s: number, label: string, color: number, bannerTex: THREE.Texture, half: number, baseY?: number): void {
  const base = toWorld(s, 0);
  if (baseY !== undefined) base.y = baseY;
  const arch = new THREE.Group();
  arch.position.copy(base);
  arch.rotation.y = headingAt(s);
  const postMat = new THREE.MeshLambertMaterial({ color });
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6, 0.5), postMat);
    post.position.set(side * half, 3, 0);
    post.castShadow = true;
    arch.add(post);
  }
  const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.5, 1.3, 0.2), [postMat, postMat, postMat, postMat, bannerMat, bannerMat]);
  banner.position.y = 5.6;
  arch.add(banner);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 1),
    new THREE.MeshBasicMaterial({ map: textTexture(label, { w: 512, h: 128, color: '#fff', bg: '#111', font: 'bold 96px Anton, Impact, sans-serif' }) }),
  );
  sign.position.set(0, 6.75, 0.11);
  arch.add(sign);
  group.add(arch);
}

function buildMountains(colors: [number, number], heights: [number, number], seed: number): THREE.Object3D {
  const r = mulberry32(seed + 5);
  const g = new THREE.Group();
  const layers: [number, number, number, number][] = [
    [250, heights[0], colors[0], 0],
    [232, heights[1], colors[1], 1],
  ];
  for (const [radius, height, color, seedOff] of layers) {
    const seg = 64;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const hh = height * (0.35 + 0.65 * Math.abs(Math.sin(a * 3 + seedOff + seed) * 0.6 + Math.sin(a * 7.3) * 0.25 + (r() - 0.5) * 0.3));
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
