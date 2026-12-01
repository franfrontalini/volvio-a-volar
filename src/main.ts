import './ui/styles.css';
import { CARS, REAL_TIME_MS, carById, type CarId } from './config';
import { Sfx } from './audio/Sfx';
import { Input } from './input/Input';
import { Game } from './game/Game';
import { createLeaderboard, type LeaderboardEntry } from './leaderboard';
import { isValidName, sanitizeName } from './leaderboard/validate';
import { formatDate, formatDiff, formatTime } from './util/format';
import { load, save } from './util/storage';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const NAME_KEY = 'vav.name';
const CAR_KEY = 'vav.car';
const BEST_KEY = 'vav.best';

type ScreenId = 'loading' | 'start' | 'select' | 'hud' | 'results' | 'board';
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
let best = load<{ name: string; timeMs: number } | null>(BEST_KEY, null);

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
  openSelect();
});
nameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('btn-play').click();
});
$('btn-board').addEventListener('click', () => openBoard('start'));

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
$('btn-back').addEventListener('click', () => {
  show('start');
  game.showMenu();
});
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
};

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
  $('res-time').textContent = formatTime(ms);
  const resScore = $('res-score');
  resScore.innerHTML = `${score} <small>puntos</small>`;
  resScore.classList.toggle('neg', score < 0);
  const diff = ms - REAL_TIME_MS;
  $('res-compare').textContent =
    Math.abs(diff) < 5
      ? 'Igualaste el tiempo real del C‑207: 0:34. ¡Numeral de hierro!'
      : diff < 0
        ? `${formatDiff(diff)} s más rápido que el tiempo real del C‑207 (0:34). ¡Volaste!`
        : `${formatDiff(diff)} s más lento que el tiempo real del C‑207 (0:34).`;
  $('res-rank').textContent = 'Guardando tiempo…';
  $('res-note').textContent = '';
  show('results');

  if (!best || best.name !== name || ms < best.timeMs) {
    best = { name, timeMs: Math.round(ms) };
    save(BEST_KEY, best);
  }
  const entry: LeaderboardEntry = { name, car, timeMs: Math.round(ms), score, date: new Date().toISOString() };
  const res = await board.submit(entry);
  if (res.ok && res.rank) {
    $('res-rank').textContent = `Puesto #${res.rank} en la tabla${board.kind === 'online' ? ' online' : ''}`;
  } else {
    const rank = await board.rankOf(ms);
    $('res-rank').textContent = rank ? `Quedarías #${rank} en la tabla` : '';
  }
  if (res.error) {
    $('res-note').textContent = res.ok
      ? `Guardado en este dispositivo (online falló: ${res.error})`
      : `No se guardó: ${res.error}`;
  }
}

$('btn-retry').addEventListener('click', () => {
  sfx.unlock();
  void startRace(CARS[carIndex].id);
});
$('btn-change').addEventListener('click', openSelect);
$('btn-res-board').addEventListener('click', () => openBoard('results'));
$('btn-share').addEventListener('click', async () => {
  const car = carById(CARS[carIndex].id).name;
  const url = location.href.split('#')[0];
  const text = `🏁 Bajé Mendiolaza en ${formatTime(lastTime)} y ${lastScore} puntos con el ${car}. El C-207 real hizo 0:34. ¿Me ganás?`;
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

async function openBoard(from: ScreenId): Promise<void> {
  lastBoardFrom = from;
  show('board');
  const list = $('board-list');
  list.innerHTML = '<li class="empty">Cargando…</li>';
  $('board-kind').textContent =
    board.kind === 'online' ? 'Tabla online · top 20' : 'Tabla de este dispositivo · top 20';
  let rows: LeaderboardEntry[] = [];
  try {
    rows = await board.top(20);
  } catch {
    rows = [];
  }
  const myName = sanitizeName(nameInput.value);
  let markedMe = false;
  const html = rows.map((r, i) => {
    const isMe = !markedMe && best !== null && r.name === myName && r.name === best.name && r.timeMs === best.timeMs;
    if (isMe) markedMe = true;
    return `<li class="${isMe ? 'me' : ''}"><span class="pos">${i + 1}</span><span class="who">${esc(r.name)}${
      isMe ? ' · vos' : ''
    }<small>${esc(carById(r.car).name)} · ${r.score} pts · ${formatDate(r.date)}</small></span><span class="t">${formatTime(r.timeMs)}</span></li>`;
  });
  // Referencia: el tiempo real del C-207
  const realIdx = rows.findIndex((r) => r.timeMs > REAL_TIME_MS);
  const realRow = `<li class="real"><span class="pos">★</span><span class="who">C-207 real<small>Undercovers · Mendiolaza</small></span><span class="t">${formatTime(REAL_TIME_MS)}</span></li>`;
  html.splice(realIdx === -1 ? html.length : realIdx, 0, realRow);
  if (!rows.length) html.unshift('<li class="empty">Todavía no hay tiempos. ¡Sé el primero!</li>');
  list.innerHTML = html.join('');
  list.querySelector('.me')?.scrollIntoView({ block: 'center' });
}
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
