import './ui/styles.css';
import { CARS, carById, type CarId } from './config';
import { Sfx } from './audio/Sfx';
import { Input } from './input/Input';
import { Game } from './game/Game';
import { LEVELS, levelById, type LevelDef, type LevelId } from './game/levels';
import { isUnlocked, progressOf, recordRun, totalStars } from './progress';
import { createLeaderboard, type LeaderboardEntry } from './leaderboard';
import { isValidName, sanitizeName } from './leaderboard/validate';
import { formatDate, formatDiff, formatTime } from './util/format';
import { load, save } from './util/storage';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const NAME_KEY = 'vav.name';
const CAR_KEY = 'vav.car';
const LEVEL_KEY = 'vav.level';

type ScreenId = 'loading' | 'start' | 'levels' | 'select' | 'hud' | 'results' | 'board';
let current: ScreenId = 'loading';
function show(id: ScreenId): void {
  document.querySelectorAll('.screen').forEach((el) => el.classList.toggle('active', el.id === id));
  current = id;
}

const sfx = new Sfx();
const canvas = $<HTMLCanvasElement>('scene');
const input = new Input(canvas);
const board = createLeaderboard();

let game: Game;
try {
  game = new Game(canvas, sfx, input);
} catch (err) {
  console.error(err);
  $('loading').innerHTML =
    '<p style="max-width:300px;text-align:center">Tu navegador no pudo iniciar WebGL. Probá con Chrome o Safari actualizados.</p>';
  throw err;
}

// ---------- estado ----------
let carIndex = Math.max(
  0,
  CARS.findIndex((c) => c.id === load<string>(CAR_KEY, 'a4')),
);
let lastTime = 0;
let lastBoardFrom: ScreenId = 'start';
let level: LevelDef = levelById(load<number>(LEVEL_KEY, 1));
if (!isUnlocked(level.id)) level = LEVELS[0];
game.setLevel(level);

const stars = (n: number) => [1, 2, 3].map((i) => `<span class="${i <= n ? '' : 'off'}">★</span>`).join('');
const refLabel = (l: LevelDef) => (l.realMs ? `Real C‑207 ${formatTime(l.realMs)}` : `Estándar ${formatTime(l.standardMs)}`);

// ---------- mute ----------
const muteBtn = $('mute');
const paintMute = () => {
  muteBtn.textContent = sfx.muted ? '🔇' : '🔊';
  muteBtn.setAttribute('aria-label', sfx.muted ? 'Activar sonido' : 'Silenciar');
};
paintMute();
muteBtn.addEventListener('click', () => {
  sfx.unlock();
  sfx.toggleMute();
  paintMute();
});

// ---------- inicio ----------
const nameInput = $<HTMLInputElement>('name');
nameInput.value = load<string>(NAME_KEY, '');
const nameErr = $('name-err');

function playerName(): string | null {
  const n = sanitizeName(nameInput.value);
  if (!isValidName(n)) {
    nameErr.hidden = false;
    nameInput.focus();
    return null;
  }
  nameErr.hidden = true;
  nameInput.value = n;
  save(NAME_KEY, n);
  return n;
}

$('btn-play').addEventListener('click', () => {
  sfx.unlock();
  if (!playerName()) return;
  nameInput.blur();
  openLevels();
});
nameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('btn-play').click();
});
$('btn-board').addEventListener('click', () => openBoard('start'));

// ---------- selección de bajada ----------
function openLevels(): void {
  show('levels');
  game.showMenu();
  const list = $('level-list');
  list.innerHTML = LEVELS.map((l) => {
    const open = isUnlocked(l.id);
    const p = progressOf(l.id);
    const prev = LEVELS.find((x) => x.id === l.id - 1);
    const meta = open
      ? `<span>${refLabel(l)}</span><span>${p.bestMs !== null ? `Tu mejor: ${formatTime(p.bestMs)}` : 'Sin correr'}</span>`
      : `<span>🔒 Terminá ${prev?.town ?? ''} para abrirla</span>`;
    return `<li><button class="level-card${l.id === level.id ? ' current' : ''}" data-level="${l.id}" ${open ? '' : 'disabled'}>
      <span class="num">${l.id}</span><span class="town">${l.town}</span><span class="stars">${stars(p.stars)}</span>
      <span class="tag">${l.tagline}</span><span class="meta">${meta}</span></button></li>`;
  }).join('');
  $('levels-total').textContent = `${totalStars()} de ${LEVELS.length * 3} estrellas · ⭐ llegar · ⭐⭐ bajar el tiempo de referencia · ⭐⭐⭐ además con puntos positivos`;
  list.querySelector<HTMLElement>('.current')?.scrollIntoView({ block: 'nearest' });
}
$('level-list').addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-level]');
  if (!btn || btn.disabled) return;
  sfx.unlock();
  selectLevel(levelById(Number(btn.dataset.level)));
  openSelect();
});
function selectLevel(l: LevelDef): void {
  level = l;
  save(LEVEL_KEY, l.id);
  game.setLevel(l);
}
$('btn-levels-back').addEventListener('click', () => {
  show('start');
  game.showMenu();
});

// ---------- selección de auto ----------
function bars(el: HTMLElement, n: number) {
  el.innerHTML = Array.from({ length: 5 }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
}
function paintCar(): void {
  const c = CARS[carIndex];
  $('car-name').textContent = c.name;
  $('car-tag').textContent = c.tagline;
  bars($('bar-vel'), c.bars.vel);
  bars($('bar-man'), c.bars.manejo);
  $('car-dots').innerHTML = CARS.map((_, i) => `<i class="${i === carIndex ? 'on' : ''}"></i>`).join('');
  void game.showCar(c.id);
}
function openSelect(): void {
  show('select');
  paintCar();
}
function moveCar(d: number) {
  carIndex = (carIndex + d + CARS.length) % CARS.length;
  sfx.beep(440 + carIndex * 110, 0.06, 0.15);
  paintCar();
}
$('car-prev').addEventListener('click', () => moveCar(-1));
$('car-next').addEventListener('click', () => moveCar(1));
// Deslizar sobre la pantalla de selección también cambia de auto
let swipeX: number | null = null;
$('select').addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('button')) return;
  swipeX = e.clientX;
});
$('select').addEventListener('pointerup', (e) => {
  if (swipeX !== null && Math.abs(e.clientX - swipeX) > 50) moveCar(e.clientX < swipeX ? 1 : -1);
  swipeX = null;
});
window.addEventListener('keydown', (e) => {
  if (current !== 'select') return;
  if (e.key === 'ArrowLeft') moveCar(-1);
  if (e.key === 'ArrowRight') moveCar(1);
  if (e.key === 'Enter') $('btn-go').click();
});
$('btn-back').addEventListener('click', openLevels);
$('btn-go').addEventListener('click', () => {
  sfx.unlock();
  save(CAR_KEY, CARS[carIndex].id);
  void startRace(CARS[carIndex].id);
});

// ---------- carrera ----------
const timerEl = $('timer');
const speedEl = $('speed');
const cdEl = $('countdown');
const toastEl = $('toast');
const hintEl = $('hint');
const smokeEl = $('smoke');
const foamEl = $('foam');
const scoreEl = $('score');
const scorePopEl = $('score-pop');
let lastScore = 0;

function paintScore(total: number) {
  scoreEl.innerHTML = `${total} <small>pts</small>`;
  scoreEl.classList.toggle('neg', total < 0);
}

function pop(el: HTMLElement, text: string, extra = '') {
  el.textContent = text;
  el.className = el.id === 'countdown' ? 'countdown' : 'toast';
  void el.offsetWidth; // reinicia la animación
  el.className = (el.id === 'countdown' ? 'countdown pop ' : 'toast show ') + extra;
}

const HIT_TEXT: Record<string, string[]> = {
  hay: ['¡PUM!', '¡AL FARDO!', '¡PAJA!'],
  barrel: ['¡CLONK!', '¡BARRIL!'],
  cone: ['¡CONO!', '¡ZAS!'],
  bale: ['¡ALFALFA!', '¡AL FARDO!', '¡PASTITO!'],
  tire: ['¡GOMAZO!', '¡CUBIERTAS!'],
  rock: ['¡PIEDRAZO!', '¡CRAC!'],
};
const ZONE_TEXT = { puddle: '¡CHARCO!', water: '¡BADÉN!', grid: '¡GUARDAGANADO!' } as const;

async function startRace(id: CarId): Promise<void> {
  show('hud');
  timerEl.textContent = formatTime(0);
  timerEl.classList.remove('done');
  speedEl.innerHTML = '0 <small>km/h</small>';
  hintEl.classList.remove('hide');
  cdEl.textContent = '';
  smokeEl.style.opacity = '0';
  foamEl.classList.remove('on');
  lastScore = 0;
  paintScore(0);
  await game.startRace(id, {
    onCountdown(n) {
      if (n === 'go') {
        pop(cdEl, '¡LARGADA!', 'go');
        setTimeout(() => hintEl.classList.add('hide'), 2500);
      } else pop(cdEl, String(n));
    },
    onTick(ms, kmh) {
      timerEl.textContent = formatTime(ms);
      speedEl.innerHTML = `${Math.round(kmh)} <small>km/h</small>`;
    },
    onHit(kind) {
      const list = HIT_TEXT[kind] ?? ['¡PUM!'];
      pop(toastEl, list[Math.floor(Math.random() * list.length)]);
      if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(kind === 'cone' ? 30 : 80);
    },
    onJump() {
      pop(toastEl, '¡VOLVIÓ A VOLAR!');
    },
    onScore(total, delta, label) {
      lastScore = total;
      paintScore(total);
      scorePopEl.textContent = `${delta > 0 ? '+' : '−'}${Math.abs(delta)}${label ? ' ' + label : ''}`;
      scorePopEl.className = 'score-pop';
      void scorePopEl.offsetWidth;
      scorePopEl.className = `score-pop show ${delta > 0 ? 'pos' : 'neg'}`;
      sfx.point(delta > 0);
    },
    onZone(kind) {
      pop(toastEl, ZONE_TEXT[kind]);
    },
    onFoam(inside) {
      foamEl.classList.toggle('on', inside);
      if (inside) pop(toastEl, '¡ESPUMA LOCA!');
    },
    onSmoke(color) {
      if (color === null) {
        smokeEl.style.opacity = '0';
      } else {
        const c = `#${color.toString(16).padStart(6, '0')}`;
        smokeEl.style.background = `radial-gradient(ellipse at 50% 62%, ${c}88 0%, ${c}dd 45%, ${c} 80%)`;
        smokeEl.style.opacity = '0.8';
      }
    },
    onFinishLine(ms, score) {
      lastTime = ms;
      lastScore = score;
      timerEl.textContent = formatTime(ms);
      timerEl.classList.add('done');
      smokeEl.style.opacity = '0';
      foamEl.classList.remove('on');
    },
    onResults(ms, score) {
      void showResults(ms, score, id);
    },
  });
}

// ---------- resultados ----------
async function showResults(ms: number, score: number, car: CarId): Promise<void> {
  const name = sanitizeName(nameInput.value) || 'Anónimo';
  const lvl = level;
  // Un tiempo imposible (trampa o error) no da estrellas ni desbloquea nada
  const plausible = ms >= lvl.minMs;
  const rec = plausible
    ? recordRun(lvl, ms, score)
    : { stars: 0, prevStars: progressOf(lvl.id).stars, newBest: false, unlocked: null };
  $('res-kicker').textContent = `¡LLEGASTE! · ${lvl.town.toUpperCase()}`;
  $('res-stars').innerHTML = stars(rec.stars);
  $('res-time').textContent = formatTime(ms);
  const resScore = $('res-score');
  resScore.innerHTML = `${score} <small>puntos</small>`;
  resScore.classList.toggle('neg', score < 0);
  const ref = lvl.realMs ?? lvl.standardMs;
  const diff = ms - ref;
  const refTxt = lvl.realMs ? `el tiempo real del C‑207 (${formatTime(ref)})` : `el tiempo estándar (${formatTime(ref)})`;
  $('res-compare').textContent =
    Math.abs(diff) < 5
      ? `Igualaste ${refTxt}. ¡Numeral de hierro!`
      : diff < 0
        ? `${formatDiff(diff)} s más rápido que ${refTxt}.${score > 0 ? ' ¡Volaste!' : ' Sumá puntos para la 3ª estrella.'}`
        : `${formatDiff(diff)} s más lento que ${refTxt}.`;
  const next = LEVELS.find((l) => l.id === lvl.id + 1);
  const unlockEl = $('res-unlock');
  const allDone = totalStars() === LEVELS.length * 3;
  unlockEl.hidden = !rec.unlocked && !(allDone && lvl.id === LEVELS.length);
  unlockEl.textContent = rec.unlocked
    ? `🔓 ¡Se abrió ${rec.unlocked.town}!`
    : `¡Las ${LEVELS.length * 3} estrellas! Volviste a volar en todas las bajadas.`;
  const nextBtn = $('btn-next');
  nextBtn.hidden = !next || !isUnlocked(next.id);
  if (next) nextBtn.textContent = `SIGUIENTE: ${next.town.toUpperCase()}`;
  $('btn-retry').className = nextBtn.hidden ? 'btn primary' : 'btn ghost';
  $('res-rank').textContent = 'Guardando tiempo…';
  $('res-note').textContent = '';
  show('results');

  const entry: LeaderboardEntry = { level: lvl.id, name, car, timeMs: Math.round(ms), score, date: new Date().toISOString() };
  const res = await board.submit(entry);
  if (res.ok && res.rank) {
    $('res-rank').textContent = `Puesto #${res.rank} en ${lvl.town}${board.kind === 'online' ? ' (online)' : ''}`;
  } else {
    const rank = await board.rankOf(lvl.id, ms);
    $('res-rank').textContent = rank ? `Quedarías #${rank} en ${lvl.town}` : '';
  }
  if (res.error) {
    $('res-note').textContent = res.ok
      ? `Guardado en este dispositivo (online falló: ${res.error})`
      : `No se guardó: ${res.error}`;
  }
}

$('btn-next').addEventListener('click', () => {
  const next = LEVELS.find((l) => l.id === level.id + 1);
  if (!next || !isUnlocked(next.id)) return;
  sfx.unlock();
  selectLevel(next);
  void startRace(CARS[carIndex].id);
});
$('btn-res-levels').addEventListener('click', openLevels);
$('btn-retry').addEventListener('click', () => {
  sfx.unlock();
  void startRace(CARS[carIndex].id);
});
$('btn-change').addEventListener('click', openSelect);
$('btn-res-board').addEventListener('click', () => openBoard('results'));
$('btn-share').addEventListener('click', async () => {
  const car = carById(CARS[carIndex].id).name;
  const url = location.href.split('#')[0];
  const ref = level.realMs ? `El C-207 real hizo ${formatTime(level.realMs)}.` : `El estándar es ${formatTime(level.standardMs)}.`;
  const text = `🏁 Bajé ${level.town} en ${formatTime(lastTime)} y ${lastScore} puntos con el ${car}. ${ref} ¿Me ganás?`;
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Volvió a volar', text, url });
      return;
    }
  } catch (e) {
    if ((e as DOMException)?.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    $('res-note').textContent = '¡Link copiado! Pegalo en WhatsApp o Instagram.';
  } catch {
    window.prompt('Copiá el link:', url);
  }
});

// ---------- tabla ----------
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

let boardLevel: LevelId = 1;
async function openBoard(from: ScreenId, lvl: LevelId = level.id): Promise<void> {
  lastBoardFrom = from;
  boardLevel = lvl;
  show('board');
  $('board-tabs').innerHTML = LEVELS.map(
    (l) => `<button role="tab" data-level="${l.id}" aria-selected="${l.id === lvl}">${l.town}</button>`,
  ).join('');
  const list = $('board-list');
  list.innerHTML = '<li class="empty">Cargando…</li>';
  $('board-kind').textContent =
    board.kind === 'online' ? 'Tabla online · top 20' : 'Tabla de este dispositivo · top 20';
  let rows: LeaderboardEntry[] = [];
  try {
    rows = await board.top(lvl, 20);
  } catch {
    rows = [];
  }
  if (boardLevel !== lvl) return; // cambiaron de pestaña mientras cargaba
  const def = levelById(lvl);
  const myName = sanitizeName(nameInput.value);
  const myBest = progressOf(lvl).bestMs;
  let markedMe = false;
  const html = rows.map((r, i) => {
    const isMe = !markedMe && myBest !== null && r.name === myName && r.timeMs === myBest;
    if (isMe) markedMe = true;
    return `<li class="${isMe ? 'me' : ''}"><span class="pos">${i + 1}</span><span class="who">${esc(r.name)}${
      isMe ? ' · vos' : ''
    }<small>${esc(carById(r.car).name)} · ${r.score} pts · ${formatDate(r.date)}</small></span><span class="t">${formatTime(r.timeMs)}</span></li>`;
  });
  // Referencia: el tiempo real del C-207 (Mendiolaza) o el estándar del nivel
  const ref = def.realMs ?? def.standardMs;
  const refIdx = rows.findIndex((r) => r.timeMs > ref);
  const refRow = def.realMs
    ? `<li class="real"><span class="pos">★</span><span class="who">C-207 real<small>Undercovers · Mendiolaza</small></span><span class="t">${formatTime(ref)}</span></li>`
    : `<li class="real"><span class="pos">★</span><span class="who">Tiempo estándar<small>Bajalo para la 2ª estrella</small></span><span class="t">${formatTime(ref)}</span></li>`;
  html.splice(refIdx === -1 ? html.length : refIdx, 0, refRow);
  if (!rows.length) html.unshift('<li class="empty">Todavía no hay tiempos. ¡Sé el primero!</li>');
  list.innerHTML = html.join('');
  list.querySelector('.me')?.scrollIntoView({ block: 'center' });
}
$('board-tabs').addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-level]');
  if (btn) void openBoard(lastBoardFrom, Number(btn.dataset.level) as LevelId);
});
$('btn-board-back').addEventListener('click', () => {
  if (lastBoardFrom === 'results') show('results');
  else {
    show('start');
    game.showMenu();
  }
});

// ---------- arranque ----------
game.showMenu();
requestAnimationFrame(() => requestAnimationFrame(() => show('start')));

// Solo en desarrollo: acceso desde la consola para depurar.
if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = game;
