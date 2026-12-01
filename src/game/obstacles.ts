// Vista 3D de los obstáculos (instanciada) + reacción al choque (barriles y conos salen volando).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ObstacleDef, ObstacleKind } from './obstacleLayout';
import { roadHalf, surfaceHeight } from './trackMath';
import { headingAt, toWorld, worldUniforms } from './world';

function stripedTex(base: string, stripe: string, bands: [number, number][], w = 64, h = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  g.fillStyle = stripe;
  for (const [a, b] of bands) g.fillRect(0, a * h, w, (b - a) * h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function hayTex(base = '#d9b45a', dark = 'rgba(150,110,40,0.5)', light = 'rgba(250,225,140,0.6)'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = Math.random() < 0.5 ? dark : light;
    g.beginPath();
    const x = Math.random() * 128,
      y = Math.random() * 128;
    g.moveTo(x, y);
    g.lineTo(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 6);
    g.stroke();
  }
  g.fillStyle = '#7a5a2a';
  g.fillRect(36, 0, 5, 128);
  g.fillRect(88, 0, 5, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function rampGeometry(): THREE.BufferGeometry {
  // Cuña negra que sube hacia -Z (sentido de marcha): ancho 3, largo 3.2, alto 0.6.
  // Grupos: 0 = cuña (negro), 1..3 = franjas amarillas.
  const shape = new THREE.Shape();
  shape.moveTo(-1.6, 0);
  shape.lineTo(1.6, 0);
  shape.lineTo(1.6, 0.6);
  shape.closePath();
  const wedge = new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false });
  wedge.translate(0, 0, -1.5);
  wedge.rotateY(Math.PI / 2); // forma x -> -z
  const lip = new THREE.BoxGeometry(3.02, 0.06, 0.2).translate(0, 0.59, -1.5);
  const slope = Math.atan2(0.6, 3.2);
  const stripe = (x: number) => new THREE.BoxGeometry(0.2, 0.03, 3.26).rotateX(slope).translate(x, 0.31, 0);
  const merged = mergeGeometries([wedge.toNonIndexed(), lip.toNonIndexed(), stripe(-1.35).toNonIndexed(), stripe(1.35).toNonIndexed()], true);
  return merged ?? wedge;
}

interface Flying {
  i: number;
  /** s aproximado (para saber dónde está el piso) */
  s: number;
  p: THREE.Vector3;
  v: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  t: number;
}

export class ObstacleView {
  readonly group = new THREE.Group();
  private meshes = new Map<ObstacleKind, THREE.InstancedMesh>();
  private slot: number[] = [];
  private flying: Flying[] = [];
  private smokeClouds: THREE.Points;
  private tmp = new THREE.Object3D();

  constructor(private defs: readonly ObstacleDef[]) {
    const counts: Record<string, number> = {};
    defs.forEach((d) => (counts[d.kind] = (counts[d.kind] ?? 0) + 1));

    const make = (kind: ObstacleKind, geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[]) => {
      const n = counts[kind] ?? 0;
      if (!n) return;
      const im = new THREE.InstancedMesh(geo, mat, n);
      im.castShadow = true;
      im.frustumCulled = false;
      this.meshes.set(kind, im);
      this.group.add(im);
    };
    const hay = new THREE.MeshLambertMaterial({ map: hayTex() });
    make('hay', new THREE.BoxGeometry(1.5, 0.9, 1.2).translate(0, 0.45, 0), hay);
    make(
      'barrel',
      new THREE.CylinderGeometry(0.42, 0.42, 1.0, 14).translate(0, 0.5, 0),
      new THREE.MeshLambertMaterial({ map: stripedTex('#1f5fc4', '#163f80', [[0.1, 0.16], [0.47, 0.53], [0.84, 0.9]]) }),
    );
    make(
      'cone',
      new THREE.ConeGeometry(0.24, 0.7, 10).translate(0, 0.35, 0),
      new THREE.MeshLambertMaterial({ map: stripedTex('#ff6a1a', '#ffffff', [[0.35, 0.55]]) }),
    );
    const black = new THREE.MeshLambertMaterial({ color: 0x18181a });
    const yellow = new THREE.MeshLambertMaterial({ color: 0xf6c343 });
    make('ramp', rampGeometry(), [black, yellow, yellow, yellow]);
    // Fardo de alfalfa del slalom: más verde, atado con hilo
    make(
      'bale',
      new THREE.BoxGeometry(1.2, 0.75, 0.9).translate(0, 0.375, 0),
      new THREE.MeshLambertMaterial({ map: hayTex('#93a347', 'rgba(70,95,30,0.55)', 'rgba(200,215,120,0.6)') }),
    );
    // Pila de 3 cubiertas
    const torus = (y: number) => new THREE.TorusGeometry(0.4, 0.17, 8, 16).rotateX(Math.PI / 2).translate(0, y, 0);
    make('tire', mergeGeometries([torus(0.17), torus(0.5), torus(0.83)]) ?? torus(0.17), new THREE.MeshLambertMaterial({ color: 0x1d1d1f }));
    // Piedra caída de la ladera
    make(
      'rock',
      new THREE.DodecahedronGeometry(0.75, 0).scale(1, 0.75, 0.9).translate(0, 0.45, 0),
      new THREE.MeshLambertMaterial({ color: 0x8a8076, flatShading: true }),
    );
    // Charco
    make(
      'puddle',
      new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2).scale(1.3, 1, 1.6).translate(0, 0.03, 0),
      new THREE.MeshLambertMaterial({ color: 0x4f6f86, transparent: true, opacity: 0.85 }),
    );
    const rh = roadHalf();
    // Lomo de burro: franja amarilla y negra de lado a lado
    make(
      'hump',
      new THREE.CylinderGeometry(0.5, 0.5, rh * 2, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2),
      new THREE.MeshLambertMaterial({ map: stripedTex('#f6c343', '#1a1a1a', [[0, 0.125], [0.25, 0.375], [0.5, 0.625], [0.75, 0.875]], 128, 16) }),
    );
    // Badén: agua cruzando la calle en la parte más baja
    make(
      'water',
      new THREE.PlaneGeometry(rh * 2 + 1, 9).rotateX(-Math.PI / 2).translate(0, 0.14, 0),
      new THREE.MeshLambertMaterial({ color: 0x6d9cc0, transparent: true, opacity: 0.8 }),
    );
    // Guardaganado: barras de hierro sobre un pozo, con cordones a los costados
    const bars: THREE.BufferGeometry[] = [new THREE.BoxGeometry(rh * 2, 0.04, 2.8).translate(0, -0.02, 0)];
    for (let z = -1.2; z <= 1.21; z += 0.3) bars.push(new THREE.BoxGeometry(rh * 2, 0.07, 0.08).translate(0, 0.04, z));
    for (const sx of [-1, 1]) bars.push(new THREE.BoxGeometry(0.4, 0.5, 3).translate(sx * (rh + 0.3), 0.25, 0));
    make('grid', mergeGeometries(bars) ?? bars[0], new THREE.MeshLambertMaterial({ color: 0x6d7175 }));

    const idx: Record<string, number> = {};
    defs.forEach((d, i) => {
      if (d.kind === 'smoke' || d.kind === 'foam') {
        this.slot[i] = -1;
        return;
      }
      const k = (idx[d.kind] = (idx[d.kind] ?? -1) + 1);
      this.slot[i] = k;
      this.rest(i);
    });
    this.meshes.forEach((m) => (m.instanceMatrix.needsUpdate = true));

    this.smokeClouds = this.buildSmoke();
    this.group.add(this.smokeClouds);
    this.group.add(this.buildFoam());
  }

  /** Pone el obstáculo i en su lugar, girado con la calle. */
  private rest(i: number): void {
    const d = this.defs[i];
    const p = toWorld(d.s, d.x, 0);
    if (d.kind === 'hump') p.y = surfaceHeight(d.s) - 0.35;
    if (d.kind === 'water') p.y = surfaceHeight(d.s);
    const big = d.big ? 1.6 : 1;
    this.place(i, p, new THREE.Euler(0, headingAt(d.s), 0), d.kind === 'hump' ? new THREE.Vector3(1, 1, 1) : new THREE.Vector3(big, big * 1.15, big * 1.5));
  }

  private place(i: number, p: THREE.Vector3, r: THREE.Euler, scale?: THREE.Vector3): void {
    const m = this.meshes.get(this.defs[i].kind);
    if (!m) return;
    this.tmp.position.copy(p);
    this.tmp.rotation.copy(r);
    if (scale) this.tmp.scale.copy(scale);
    else this.tmp.scale.setScalar(1);
    this.tmp.updateMatrix();
    m.setMatrixAt(this.slot[i], this.tmp.matrix);
    m.instanceMatrix.needsUpdate = true;
  }

  /** El auto chocó el obstáculo i yendo a velocidad v. */
  hit(i: number, carX: number, v: number): void {
    const d = this.defs[i];
    const p = toWorld(d.s, d.x, 0);
    const side = Math.sign(d.x - carX) || (Math.random() < 0.5 ? -1 : 1);
    const h = headingAt(d.s);
    // Velocidad en coordenadas de la calle (lateral, arriba, adelante) pasada al mundo
    const vel = (lat: number, up: number, fwd: number) =>
      new THREE.Vector3(lat * Math.cos(h) - fwd * Math.sin(h), up, -lat * Math.sin(h) - fwd * Math.cos(h));
    if (d.kind === 'hay' || d.kind === 'bale' || d.kind === 'rock') {
      // El fardo (o la piedra) se corre un poco y se ladea
      this.flying.push({ i, s: d.s, p, v: vel(side * 1.5, 1.5, v * 0.25), rot: new THREE.Euler(0, h, 0), spin: new THREE.Vector3(0.6, 0.4 * side, 0), t: 0.6 });
    } else {
      const k = d.kind === 'cone' ? 0.6 : 0.45;
      this.flying.push({
        i,
        s: d.s,
        p,
        v: vel(side * (3 + Math.random() * 3), 3 + v * 0.15, v * k),
        rot: new THREE.Euler(0, h, 0),
        spin: new THREE.Vector3(5 + Math.random() * 4, Math.random() * 4, side * 6),
        t: 2.2,
      });
    }
  }

  update(dt: number): void {
    for (let n = this.flying.length - 1; n >= 0; n--) {
      const f = this.flying[n];
      f.t -= dt;
      f.v.y -= 18 * dt;
      f.p.addScaledVector(f.v, dt);
      f.s += f.v.length() * dt * 0.7;
      const ground = surfaceHeight(f.s);
      if (f.p.y < ground) {
        f.p.y = ground;
        f.v.y = Math.abs(f.v.y) * 0.45; // rebote
        f.v.x *= 0.7;
        f.v.z *= 0.7;
        f.spin.multiplyScalar(0.6);
      }
      f.rot.x += f.spin.x * dt;
      f.rot.y += f.spin.y * dt;
      f.rot.z += f.spin.z * dt;
      this.place(f.i, f.p, f.rot);
      if (f.t <= 0) this.flying.splice(n, 1);
    }
  }

  /** Libera geometrías, materiales y texturas (al cambiar de nivel). */
  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        (mat as THREE.MeshLambertMaterial).map?.dispose();
        mat.dispose();
      }
    });
  }

  /** Vuelve todo a su lugar (revancha). */
  reset(): void {
    this.flying.length = 0;
    this.defs.forEach((d, i) => {
      if (d.kind !== 'smoke' && d.kind !== 'foam') this.rest(i);
    });
  }

  /** Espuma loca: montículos blancos (y algunos de colores) cubriendo toda la calle. */
  private buildFoam(): THREE.Object3D {
    const g = new THREE.Group();
    const foams = this.defs.filter((d) => d.kind === 'foam');
    if (!foams.length) return g;
    const geo = new THREE.IcosahedronGeometry(0.5, 1);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const per = 230;
    const im = new THREE.InstancedMesh(geo, mat, per * foams.length);
    const tmp = new THREE.Object3D();
    const col = new THREE.Color();
    const accents = [0xffffff, 0xffffff, 0xffffff, 0xfff6e0, 0xe86fb0, 0x74acdf, 0xf6c343];
    let n = 0;
    for (const d of foams) {
      for (let k = 0; k < per; k++) {
        const s = d.s + (Math.random() - 0.5) * d.hl * 2;
        const x = (Math.random() - 0.5) * d.hw * 2.1;
        const sc = 0.5 + Math.random() * 1.1;
        toWorld(s, x, 0.05, tmp.position);
        tmp.scale.set(sc * 1.3, sc * (0.35 + Math.random() * 0.35), sc * 1.3);
        tmp.rotation.set(0, Math.random() * 6, 0);
        tmp.updateMatrix();
        im.setMatrixAt(n, tmp.matrix);
        im.setColorAt(n, col.setHex(accents[Math.floor(Math.random() * accents.length)]));
        n++;
      }
    }
    im.computeBoundingSphere();
    im.receiveShadow = true;
    g.add(im);
    return g;
  }

  /** Nubes de humo estáticas, animadas en el shader (cero costo de CPU). */
  private buildSmoke(): THREE.Points {
    const pos: number[] = [];
    const col: number[] = [];
    const seed: number[] = [];
    const c = new THREE.Color();
    this.defs.forEach((d) => {
      if (d.kind !== 'smoke') return;
      c.setHex(d.color ?? 0xffffff);
      for (let k = 0; k < 46; k++) {
        const x = d.x + (Math.random() - 0.5) * d.hw * 2.4;
        const s = d.s + (Math.random() - 0.5) * d.hl * 2;
        const w = toWorld(s, x, 0.4 + Math.random() * 2.6);
        pos.push(w.x, w.y, w.z);
        const sh = 0.85 + Math.random() * 0.15;
        col.push(c.r * sh, c.g * sh, c.b * sh);
        seed.push(Math.random() * 100);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
    const c2 = document.createElement('canvas');
    c2.width = c2.height = 64;
    const cx = c2.getContext('2d')!;
    const grd = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,0.9)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = grd;
    cx.fillRect(0, 0, 64, 64);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: worldUniforms.uTime, uMap: { value: new THREE.CanvasTexture(c2) }, uScale: { value: 500 } },
      vertexShader: /* glsl */ `
        attribute vec3 aColor; attribute float aSeed;
        uniform float uTime; uniform float uScale;
        varying vec3 vColor; varying float vA;
        void main(){
          vec3 p = position;
          p.x += sin(uTime*0.6 + aSeed)*0.7;
          p.y += sin(uTime*0.9 + aSeed*1.7)*0.35;
          vec4 mv = modelViewMatrix * vec4(p,1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (3.2 + sin(aSeed)*0.8) * uScale / max(0.1, -mv.z);
          vColor = aColor;
          vA = clamp(1.0 - (-mv.z - 90.0)/80.0, 0.0, 1.0) * 0.75;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; varying vec3 vColor; varying float vA;
        void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vColor, t.a*vA); if(gl_FragColor.a<0.01) discard; }`,
      transparent: true,
      depthWrite: false,
    });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    return pts;
  }

  setViewport(heightPx: number, fovDeg: number): void {
    (this.smokeClouds.material as THREE.ShaderMaterial).uniforms.uScale.value =
      heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
  }
}
