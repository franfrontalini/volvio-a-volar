// Núcleo 3D: renderer, cámara, modos (menú, showroom, cuenta regresiva, carrera, llegada).
import * as THREE from 'three';
import { POINTS, carById, type CarId, type CarStats } from '../config';
import type { Sfx } from '../audio/Sfx';
import type { Input } from '../input/Input';
import { instanceCar } from '../cars/loadCar';
import type { CarModel } from '../cars/common';
import { buildPusher, posePusher, type Pusher } from '../cars/pushers';
import { buildGates, buildLayout, type Gate, type ObstacleDef } from './obstacleLayout';
import { ObstacleView } from './obstacles';
import { Particles } from './particles';
import { LEVELS, type LevelDef } from './levels';
import { newCarState, smokeAt, step, zoneOfKind, type CarState, type SimEvent } from './physics';
import { PLATFORM_END, RAMP_TOP, frameAt, isGravel, roadHalf, setTrackLevel, surfaceHeight, trackLength } from './trackMath';
import { buildWorld, headingAt, toWorld, worldUniforms, type World } from './world';

type Mode = 'menu' | 'showroom' | 'countdown' | 'race' | 'finish';

export interface RaceCallbacks {
  onCountdown(n: number | 'go'): void;
  onTick(ms: number, kmh: number): void;
  onHit(kind: ObstacleDef['kind']): void;
  onJump(): void;
  onScore(total: number, delta: number, label: string): void;
  onSmoke(color: number | null): void;
  onFoam(inside: boolean): void;
  /** zonas especiales: charco, badén, guardaganado */
  onZone(kind: 'puddle' | 'water' | 'grid'): void;
  onFinishLine(ms: number, score: number): void;
  onResults(ms: number, score: number): void;
}

/** Dónde arranca el auto (la torre cambia por nivel, por eso son funciones). */
const startS = () => PLATFORM_END - 6.5;
/** Los ayudantes empujan hasta acá (borde de la plataforma) y sueltan. */
const pushEnd = () => PLATFORM_END - 1.5;
const PUSH_ACCEL = 5;

interface PusherState {
  p: Pusher;
  holder: THREE.Group;
  x: number;
}

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.3, 270);
  /** Faros del auto (solo en los niveles de noche). */
  private headlight = new THREE.SpotLight(0xfff1d0, 90, 70, 0.5, 0.55, 1.2);
  private levelDef: LevelDef = LEVELS[0];
  private world!: World;
  private defs: ObstacleDef[] = [];
  private gates: Gate[] = [];
  private obstacles!: ObstacleView;
  private particles = new Particles();
  private mode: Mode = 'menu';
  private car: CarModel | null = null;
  private carRear = 2.2; // distancia del centro a la cola del auto
  private carId: CarId = 'a4';
  private stats: CarStats = carById('a4');
  private st: CarState = newCarState(startS());
  private hitMask = new Uint8Array(0);
  private events: SimEvent[] = [];
  private cb: RaceCallbacks | null = null;
  private clock = new THREE.Clock();
  private elapsed = 0;
  private modeTime = 0;
  private raceMs = 0;
  private finishMs = 0;
  private score = 0;
  private nextGate = 0;
  private countdownStep = 0;
  private timeScale = 1;
  private slowmo = 0;
  private shake = 0;
  private lastSmoke = -1;
  private inFoam = false;
  private inWater = false;
  private resultsSent = false;
  private pushers: PusherState[] = [];
  private pushS = startS(); // posición de los ayudantes
  private pushV = 0;
  private pushing = false;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private tmpV = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();
  private portrait = false;
  private frameTimes: number[] = [];
  private lowQuality = false;
  private loadToken = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private sfx: Sfx,
    private input: Input,
  ) {
    const dpr = window.devicePixelRatio || 1;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: dpr < 2, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(dpr, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.buildLevel();
    this.scene.add(this.particles.points);

    // Dos ayudantes del equipo, remeras verde oliva y arena
    for (const [x, shirt, cap] of [
      [-0.55, 0x5f7a32, 0x74acdf],
      [0.55, 0xc49a5c, 0xffffff],
    ] as const) {
      const p = buildPusher(shirt, cap);
      const holder = new THREE.Group();
      holder.add(p.root);
      holder.visible = false;
      this.scene.add(holder);
      this.pushers.push({ p, holder, x });
    }

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.camPos.set(0, 14, 30);
    this.camLook.set(0, 0, -40);
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ---------- niveles ----------

  get level(): LevelDef {
    return this.levelDef;
  }

  /** Cambia de ciudad: rearma la pista, el escenario y los obstáculos. */
  setLevel(def: LevelDef): void {
    if (def.id === this.levelDef.id) return;
    this.world.dispose();
    this.scene.remove(this.obstacles.group);
    this.obstacles.dispose();
    this.levelDef = def;
    this.buildLevel();
    this.particles.clear();
    if (this.lowQuality) this.world.sun.castShadow = false;
  }

  private buildLevel(): void {
    setTrackLevel(this.levelDef);
    this.headlight.visible = !!this.levelDef.look.night;
    this.world = buildWorld(this.scene);
    this.defs = buildLayout(this.levelDef);
    this.gates = buildGates(this.levelDef);
    this.hitMask = new Uint8Array(this.defs.length);
    this.obstacles = new ObstacleView(this.defs);
    this.scene.add(this.obstacles.group);
  }

  // ---------- modos ----------

  showMenu(): void {
    this.mode = 'menu';
    this.modeTime = 0;
    this.input.enabled = false;
  }

  async showCar(id: CarId): Promise<void> {
    this.mode = 'showroom';
    this.modeTime = 0;
    this.input.enabled = false;
    await this.setCar(id);
    this.st = newCarState(startS());
  }

  async startRace(id: CarId, cb: RaceCallbacks): Promise<void> {
    await this.setCar(id);
    this.cb = cb;
    this.st = newCarState(startS());
    this.hitMask.fill(0);
    this.obstacles.reset();
    this.particles.clear();
    this.mode = 'countdown';
    this.modeTime = 0;
    this.countdownStep = 0;
    this.raceMs = 0;
    this.finishMs = 0;
    this.score = 0;
    this.nextGate = 0;
    this.timeScale = 1;
    this.slowmo = 0;
    this.lastSmoke = -1;
    this.inFoam = false;
    this.inWater = false;
    this.resultsSent = false;
    this.pushing = false;
    this.pushV = 0;
    this.pushS = startS() - this.carRear - 0.45;
    this.input.reset();
    this.input.enabled = true;
    this.sfx.setCrowd(0.6);
    this.snapCamera();
  }

  private async setCar(id: CarId): Promise<void> {
    if (this.car && this.carId === id) return;
    const token = ++this.loadToken;
    const model = await instanceCar(id);
    if (token !== this.loadToken) return; // llegó otro pedido mientras cargaba
    if (this.car) this.scene.remove(this.car.root);
    this.car = model;
    this.carId = id;
    this.stats = carById(id);
    model.root.rotation.order = 'YXZ';
    model.root.position.set(0, 0, 0);
    model.root.rotation.set(0, 0, 0);
    this.carRear = Math.max(1, new THREE.Box3().setFromObject(model.root).max.z);
    this.headlight.position.set(0, 1.1, -1.6);
    this.headlight.target.position.set(0, -0.6, -22);
    model.root.add(this.headlight, this.headlight.target);
    this.scene.add(model.root);
  }

  // ---------- loop ----------

  private frame(): void {
    const realDt = Math.min(0.05, this.clock.getDelta());
    this.elapsed += realDt;
    this.modeTime += realDt;
    worldUniforms.uTime.value = this.elapsed;
    this.trackPerf(realDt);

    // Cámara lenta (saltos y llegada)
    if (this.slowmo > 0) {
      this.slowmo -= realDt;
      this.timeScale += ((this.mode === 'finish' ? 0.3 : 0.4) - this.timeScale) * Math.min(1, realDt * 12);
    } else {
      this.timeScale += (1 - this.timeScale) * Math.min(1, realDt * 4);
    }
    const dt = realDt * this.timeScale;

    switch (this.mode) {
      case 'menu':
        this.updateMenu();
        break;
      case 'showroom':
        this.updateShowroom(realDt);
        break;
      case 'countdown':
        this.updateCountdown(realDt);
        break;
      case 'race':
      case 'finish':
        this.updateRace(dt, realDt);
        break;
    }
    this.updatePushers(dt);

    this.obstacles.update(dt);
    this.particles.update(dt);
    // Sierras y sol siguen a la cámara/auto
    this.world.mountains.position.set(this.camera.position.x, this.camera.position.y - 14, this.camera.position.z);
    const focus = this.car ? this.car.root.position : this.camLook;
    this.world.sun.position.set(focus.x - 30, focus.y + 40, focus.z + 20);
    this.world.sun.target.position.copy(focus);
    this.renderer.render(this.scene, this.camera);
  }

  private updateMenu(): void {
    // Vuelo lento sobre la bajada
    const t = this.modeTime;
    const s = ((t * 9) % (trackLength() + 40)) - 20;
    toWorld(s - 4, Math.sin(t * 0.2) * 8, 11, this.camPos);
    toWorld(s + 30, 0, 1, this.camLook);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    if (this.car) this.car.root.visible = false;
  }

  private updateShowroom(dt: number): void {
    if (!this.car) return;
    const root = this.car.root;
    root.visible = true;
    const s0 = startS();
    toWorld(s0, 0, 0, root.position);
    root.rotation.set(0, root.rotation.y + dt * 0.6, 0);
    // Cámara arriba de la plataforma, de costado y adelante, mirando hacia atrás al auto:
    // así nunca queda debajo del piso de la torre. En vertical el auto va arriba del panel.
    const top = surfaceHeight(s0);
    const p = this.portrait;
    toWorld(s0 + (p ? 5.6 : 3.8), p ? 4.8 : 4.6, 0, this.camera.position);
    this.camera.position.y = top + (p ? 3.8 : 2.0);
    this.tmpV.copy(root.position);
    this.tmpV.y = top + (p ? -0.9 : 0.5);
    this.camera.lookAt(this.tmpV);
    this.spinWheels(dt * 2);
  }

  private updateCountdown(dt: number): void {
    this.placeCar(dt);
    this.followCamera(dt);
    const cb = this.cb!;
    if (this.modeTime > 0.6 && this.countdownStep === 0) this.countdownStep = 1;
    if (this.countdownStep >= 1 && this.countdownStep <= 3 && this.modeTime >= 0.6 + (this.countdownStep - 1)) {
      cb.onCountdown(4 - this.countdownStep);
      this.sfx.beep(620, 0.2);
      this.puffStart(6);
      this.countdownStep++;
    }
    if (this.countdownStep === 4 && this.modeTime >= 3.6) {
      cb.onCountdown('go');
      this.sfx.beep(1040, 0.5, 0.4);
      this.sfx.cheer();
      this.countdownStep = 5;
      this.mode = 'race';
      this.modeTime = 0;
      this.st.v = 0;
      this.pushing = true;
      this.puffStart(60);
    }
  }

  private puffStart(count: number): void {
    for (const side of [-1, 1]) {
      const p = toWorld(startS() + 3, side * 2.6, 0.4, this.tmpV);
      p.y = RAMP_TOP + 0.3;
      this.particles.emit(p, 0x74acdf, { count: count / 2, speed: 2.5, up: 2, size: 1.6, life: 2.2, spread: 0.6 });
      this.particles.emit(p, 0xffffff, { count: count / 2, speed: 2.5, up: 2, size: 1.6, life: 2.2, spread: 0.6 });
    }
  }

  private addScore(delta: number, label: string): void {
    this.score += delta;
    this.cb?.onScore(this.score, delta, label);
  }

  private updateRace(dt: number, realDt: number): void {
    const cb = this.cb!;
    const racing = this.mode === 'race';
    if (racing) this.raceMs += dt * 1000;
    if (racing && this.modeTime < 0.8 && Math.random() < 0.5) this.puffStart(2);

    // Empuje manual: mientras los ayudantes llegan al borde de la plataforma
    if (this.pushing && this.st.s >= pushEnd()) {
      this.pushing = false;
      this.pushV = this.st.v;
      this.sfx.cheer();
    }

    this.events.length = 0;
    const L = trackLength();
    const braking = this.mode === 'finish' && this.st.s > L + 18;
    const input = racing && !this.pushing ? this.input.steer : this.mode === 'finish' ? this.st.steer * 0.9 : 0;
    const opts = this.pushing ? { push: PUSH_ACCEL } : { brake: braking };
    // Sub-pasos para que las colisiones no se salteen a alta velocidad
    const sub = Math.max(1, Math.ceil(dt / (1 / 120)));
    for (let k = 0; k < sub; k++) {
      step(this.st, this.stats, input, dt / sub, this.defs, this.hitMask, this.events, opts);
    }

    for (const e of this.events) {
      if (e.type === 'hit') {
        const d = this.defs[e.index];
        this.obstacles.hit(e.index, this.st.x, this.st.v);
        const p = toWorld(d.s, d.x, 0.6, this.tmpV);
        const dust = d.kind === 'hay' ? 0xe0c070 : d.kind === 'bale' ? 0xa8b85a : d.kind === 'cone' ? 0xff8a3d : 0xb7c4d6;
        this.particles.emit(p, dust, { count: d.kind === 'hay' || d.kind === 'bale' ? 26 : 12, speed: 3, up: 2, size: 0.8, life: 1.1 });
        this.shake = Math.max(this.shake, d.kind === 'cone' ? 0.25 : 0.7);
        if (d.kind === 'barrel') this.sfx.clang();
        else if (d.kind === 'tire') this.sfx.impact(0.6);
        else this.sfx.impact(d.kind === 'cone' ? 0.4 : 1);
        if (racing) {
          cb.onHit(d.kind);
          const pen = POINTS[d.kind as keyof typeof POINTS] ?? 0;
          if (pen) this.addScore(pen, '');
        }
      } else if (e.type === 'takeoff') {
        this.slowmo = e.big ? 1.1 : 0.55;
        this.shake = Math.max(this.shake, e.big ? 0.5 : 0.25);
        this.sfx.whoosh();
        if (racing) {
          cb.onJump();
          if (e.big) this.addScore(POINTS.bigRamp, 'SALTO FINAL');
          else this.addScore(POINTS.ramp, 'RAMPA');
        }
      } else if (e.type === 'slip') {
        // Charco: salpica y patinás
        const d = this.defs[e.index];
        const p = toWorld(d.s, d.x, 0.3, this.tmpV);
        this.particles.emit(p, 0x9cc0d8, { count: 22, speed: 4, up: 2.5, size: 0.7, life: 0.9 });
        this.sfx.squish();
        this.shake = Math.max(this.shake, 0.3);
        if (racing) cb.onZone('puddle');
      } else if (e.type === 'rattle') {
        // Guardaganado: traqueteo
        this.shake = Math.max(this.shake, 0.6);
        this.sfx.rattle();
        if (racing) cb.onZone('grid');
      } else if (e.type === 'bump') {
        // Rampa serrucho: saltito por diente
        this.shake = Math.max(this.shake, 0.35);
        this.sfx.impact(0.3);
        const p = toWorld(this.st.s, this.st.x, 0.1, this.tmpV);
        this.particles.emit(p, 0xcbb894, { count: 6, speed: 2, up: 1, size: 0.6, life: 0.7 });
      } else if (e.type === 'land') {
        this.shake = Math.max(this.shake, 0.3 + e.strength * 0.5);
        this.sfx.impact(0.5 + e.strength * 0.4);
        const p = toWorld(this.st.s, this.st.x, 0.1, this.tmpV);
        this.particles.emit(p, 0xcbb894, { count: 18, speed: 3.5, up: 1, size: 0.9, life: 1 });
      }
    }
    if (this.st.scraping && Math.random() < 0.3) {
      const p = toWorld(this.st.s, this.st.x + Math.sign(this.st.x) * 0.9, 0.3, this.tmpV);
      this.particles.emit(p, 0xd8c9a0, { count: 2, speed: 1, up: 1, size: 0.5, life: 0.6 });
      this.shake = Math.max(this.shake, 0.08);
    }

    // Slalom: puntos por cada portón pasado limpio
    while (racing && this.nextGate < this.gates.length && this.st.s >= this.gates[this.nextGate].s) {
      const g = this.gates[this.nextGate++];
      const touched = this.defs.some((d, i) => this.hitMask[i] && Math.abs(d.s - g.s) < 0.01 && d.kind === g.kind);
      if (!touched && g.side * this.st.x < 0.2) this.addScore(POINTS.gate, 'PORTÓN');
    }

    // Humo de colores
    const smoke = smokeAt(this.st, this.defs);
    if (smoke !== this.lastSmoke) {
      this.lastSmoke = smoke;
      cb.onSmoke(smoke >= 0 ? (this.defs[smoke].color ?? 0xffffff) : null);
    }

    // Espuma loca: el público tira espuma al acercarte y el auto la levanta al pasar
    const foamIdx = this.defs.findIndex((d) => d.kind === 'foam');
    if (foamIdx >= 0) {
      const f = this.defs[foamIdx];
      const dist = f.s - this.st.s;
      if (dist < 35 && dist > -f.hl && Math.random() < 0.7) {
        for (const side of [-1, 1]) {
          const sp = f.s + (Math.random() - 0.5) * f.hl * 2;
          const p = toWorld(sp, side * (roadHalf() + 1.5), 1.6, this.tmpV);
          const fr = frameAt(sp);
          const sp2 = -side * (5 + Math.random() * 3);
          this.particles.emit(p, 0xffffff, {
            count: 2,
            speed: 0.6,
            up: 1.2,
            size: 0.7,
            life: 1.4,
            dir: this.tmpV2.set(fr.rx * sp2, 0, fr.rz * sp2),
          });
        }
      }
      const inside = zoneOfKind(this.st, this.defs, 'foam') >= 0;
      if (inside) {
        const p = toWorld(this.st.s, this.st.x, 0.5, this.tmpV);
        this.particles.emit(p, 0xffffff, { count: 4, speed: 3, up: 2.5, size: 0.9, life: 1.2, spread: 1.5 });
      }
      if (inside !== this.inFoam) {
        this.inFoam = inside;
        cb.onFoam(inside);
        if (inside) {
          this.sfx.squish();
          this.shake = Math.max(this.shake, 0.3);
        }
      }
    }

    // Badén: salpica al cruzar el agua
    const inWater = !this.st.airborne && zoneOfKind(this.st, this.defs, 'water') >= 0;
    if (inWater) {
      const p = toWorld(this.st.s, this.st.x, 0.3, this.tmpV);
      this.particles.emit(p, 0xa8cbe0, { count: 5, speed: 3.5, up: 3, size: 0.8, life: 1, spread: 1.4 });
    }
    if (inWater !== this.inWater) {
      this.inWater = inWater;
      if (inWater) {
        this.sfx.squish();
        this.shake = Math.max(this.shake, 0.4);
        if (racing) cb.onZone('water');
      }
    }

    // Ripio: el auto levanta polvo
    if (!this.st.airborne && this.st.v > 4 && isGravel(this.st.s) && Math.random() < 0.7) {
      const p = toWorld(this.st.s - 1.8, this.st.x + (Math.random() - 0.5) * 1.4, 0.25, this.tmpV);
      this.particles.emit(p, 0xc9b28c, { count: 1, speed: 0.8, up: 0.7, size: 1.3, life: 1.3, spread: 0.3 });
    }

    // Llegada
    if (racing && this.st.s >= L) {
      // Interpola el instante exacto del cruce dentro del último paso
      const over = (this.st.s - L) / Math.max(1, this.st.v);
      this.finishMs = Math.max(0, this.raceMs - over * 1000);
      this.raceMs = this.finishMs;
      this.mode = 'finish';
      this.modeTime = 0;
      this.slowmo = 1.6;
      this.input.enabled = false;
      this.sfx.cheer();
      if (this.lastSmoke >= 0) cb.onSmoke(null);
      if (this.inFoam) cb.onFoam(false);
      cb.onFinishLine(this.finishMs, this.score);
      const p = toWorld(L, 0, 2, this.tmpV);
      for (const c of [0x74acdf, 0xffffff, 0xf6c343]) {
        this.particles.emit(p, c, { count: 20, speed: 6, up: 4, size: 0.5, life: 2, spread: 8, grow: 0.2 });
      }
    }
    cb.onTick(this.raceMs, this.st.v * 3.6);
    if (this.mode === 'finish' && !this.resultsSent && this.modeTime > 2.8) {
      this.resultsSent = true;
      cb.onResults(this.finishMs, this.score);
    }

    this.sfx.setRoll(this.st.airborne ? 0 : this.st.v, isGravel(this.st.s));
    worldUniforms.uCheer.value = 0.4 + Math.min(1, this.st.v / 25) * 0.6;
    this.placeCar(dt);
    if (this.mode === 'finish') this.finishCamera(realDt);
    else this.followCamera(realDt);
  }

  // ---------- ayudantes ----------

  private updatePushers(dt: number): void {
    const visible = this.mode !== 'menu';
    for (const ps of this.pushers) ps.holder.visible = visible;
    if (!visible) return;
    let run = 0,
      push = 1,
      cheer = 0;
    if (this.mode === 'showroom') {
      this.pushS = startS() - 3.4;
      push = 0;
      cheer = 0.15;
    } else if (this.mode === 'countdown') {
      this.pushS = this.st.s - this.carRear - 0.45;
    } else if (this.pushing) {
      this.pushS = this.st.s - this.carRear - 0.45;
      run = Math.min(1, this.st.v / 3);
    } else {
      // Soltaron: frenan antes del borde y festejan
      this.pushV = Math.max(0, this.pushV - 9 * dt);
      this.pushS = Math.min(PLATFORM_END - 0.7, this.pushS + this.pushV * dt);
      run = Math.min(1, this.pushV / 3);
      push = Math.max(0, Math.min(1, this.pushV / 4));
      cheer = 1 - run;
    }
    for (const ps of this.pushers) {
      toWorld(this.pushS, ps.x, 0, ps.holder.position);
      ps.holder.rotation.y = headingAt(this.pushS) + (this.mode === 'showroom' ? Math.sign(ps.x) * 0.6 : 0);
      posePusher(ps.p, this.elapsed + ps.x, run, push, cheer);
    }
  }

  // ---------- auto y cámara ----------

  private placeCar(dt: number): void {
    if (!this.car) return;
    const root = this.car.root;
    root.visible = true;
    const st = this.st;
    toWorld(st.s, st.x, st.h, root.position);
    // Pendiente real de la superficie (en el serrucho, el auto cabecea diente por diente)
    const slope = (surfaceHeight(st.s - 0.35) - surfaceHeight(st.s + 0.35)) / 0.7;
    const pitch = -Math.atan(slope) + (st.airborne ? st.vy * 0.03 : 0);
    root.rotation.set(pitch, headingAt(st.s) - st.steer * 0.22, st.steer * 0.06 + (this.shake > 0.3 ? (Math.random() - 0.5) * 0.04 : 0));
    this.spinWheels((st.v * dt) / this.car.wheelRadius);
    for (const p of this.car.steerPivots) p.rotation.y = -st.steer * 0.4;
  }

  private spinWheels(angle: number): void {
    if (!this.car) return;
    for (const w of this.car.wheels) w.rotation.x -= angle;
  }

  private camOffsets(): { back: number; up: number; ahead: number } {
    const o = this.portrait ? { back: 6.2, up: 3.3, ahead: 11 } : { back: 6.8, up: 3.0, ahead: 8 };
    // En la plataforma, cámara más abierta para ver a los dos que empujan
    const wide = THREE.MathUtils.clamp((PLATFORM_END + 2 - this.st.s) / 6, 0, 1);
    o.back += 3.2 * wide;
    o.up += 1.6 * wide;
    o.ahead -= 4 * wide;
    return o;
  }

  private desiredCam(outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const { back, up, ahead } = this.camOffsets();
    const st = this.st;
    const base = Math.max(surfaceHeight(st.s - back), surfaceHeight(st.s));
    toWorld(st.s - back, st.x * 0.7, 0, outPos);
    outPos.y = base + up + st.h * 0.5;
    toWorld(st.s + ahead, st.x * 0.85, 0.8 + st.h * 0.4, outLook);
  }

  private snapCamera(): void {
    this.desiredCam(this.camPos, this.camLook);
  }

  private followCamera(dt: number): void {
    this.desiredCam(this.tmpV, this.tmpV2);
    const k = 1 - Math.exp(-dt * 7);
    this.camPos.lerp(this.tmpV, k);
    this.camLook.lerp(this.tmpV2, k);
    this.applyCamera(dt);
  }

  private finishCamera(dt: number): void {
    // Barrido lateral: la cámara se queda en la llegada y mira pasar el auto
    const t = Math.min(1, this.modeTime / 1.4);
    const fp = toWorld(trackLength() + 10, 5.4, 3.2, this.tmpV);
    const look = toWorld(this.st.s, this.st.x, 0.8, this.tmpV2);
    this.camPos.lerp(fp, 1 - Math.exp(-dt * 3 * (0.3 + t)));
    this.camLook.lerp(look, 1 - Math.exp(-dt * 8));
    this.applyCamera(dt);
  }

  private applyCamera(dt: number): void {
    this.camera.position.copy(this.camPos);
    if (this.shake > 0.001) {
      const a = this.shake * 0.35;
      this.camera.position.x += (Math.random() - 0.5) * a;
      this.camera.position.y += (Math.random() - 0.5) * a;
      this.shake *= Math.exp(-dt * 6);
    }
    this.camera.lookAt(this.camLook);
  }

  // ---------- viewport y calidad ----------

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.portrait = aspect < 0.9;
    // FOV vertical que asegura ~72° horizontales en vertical, 50° mínimo en horizontal
    const hfov = THREE.MathUtils.degToRad(72);
    const vfov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / aspect));
    this.camera.fov = THREE.MathUtils.clamp(vfov, 50, 84);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const px = h * this.renderer.getPixelRatio();
    this.particles.setViewport(px, this.camera.fov);
    this.obstacles.setViewport(px, this.camera.fov);
  }

  /** Si el celu no llega a ~40 fps, baja resolución y apaga sombras. */
  private trackPerf(dt: number): void {
    if (this.lowQuality || this.elapsed < 3) return;
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 120) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes.length = 0;
    if (avg > 1 / 40) {
      this.lowQuality = true;
      this.renderer.setPixelRatio(1);
      this.world.sun.castShadow = false;
      this.resize();
    }
  }
}
