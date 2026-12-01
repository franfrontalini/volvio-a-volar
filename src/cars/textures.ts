// Texturas generadas por código (canvas): camuflaje, escarapela, bandera, matrícula.
import * as THREE from 'three';
import { mulberry32 } from '../util/rng';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function tex(c: HTMLCanvasElement, repeat = false): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Camuflaje verde oliva / marrón arena con remaches. Tileable en U. */
export function camoTexture(seed = 207): THREE.CanvasTexture {
  const W = 512,
    H = 512;
  const [c, g] = canvas(W, H);
  const r = mulberry32(seed);
  g.fillStyle = '#6b8236';
  g.fillRect(0, 0, W, H);
  const blob = (color: string, n: number, size: number) => {
    g.fillStyle = color;
    for (let i = 0; i < n; i++) {
      const cx = r() * W,
        cy = r() * H,
        rad = size * (0.6 + r());
      for (const dx of [-W, 0, W]) {
        g.beginPath();
        const pts = 9;
        for (let k = 0; k <= pts; k++) {
          const a = (k / pts) * Math.PI * 2;
          const rr = rad * (0.7 + r() * 0.5);
          const px = cx + dx + Math.cos(a) * rr * 1.6,
            py = cy + Math.sin(a) * rr;
          if (k === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
        g.fill();
      }
    }
  };
  blob('#c49a5c', 9, 48);
  blob('#7f9a42', 5, 30);
  // Paneles y remaches
  g.strokeStyle = 'rgba(30,35,15,0.35)';
  g.lineWidth = 2;
  g.fillStyle = 'rgba(30,35,15,0.45)';
  for (let y = 0; y < H; y += 64) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
    for (let x = 4; x < W; x += 16) {
      g.beginPath();
      g.arc(x, y + 5, 1.6, 0, Math.PI * 2);
      g.fill();
    }
  }
  return tex(c, true);
}

/** Escarapela de la Fuerza Aérea: celeste / blanco / celeste. */
export function roundelTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  const ring = (rad: number, col: string) => {
    g.fillStyle = col;
    g.beginPath();
    g.arc(64, 64, rad, 0, Math.PI * 2);
    g.fill();
  };
  ring(62, '#74acdf');
  ring(42, '#ffffff');
  ring(20, '#74acdf');
  return tex(c);
}

/** Bandera argentina con sol simplificado. */
export function flagTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(192, 128);
  g.fillStyle = '#74acdf';
  g.fillRect(0, 0, 192, 128);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 43, 192, 42);
  g.fillStyle = '#f6b40e';
  g.beginPath();
  g.arc(96, 64, 11, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#f6b40e';
  g.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    g.beginPath();
    g.moveTo(96 + Math.cos(a) * 12, 64 + Math.sin(a) * 12);
    g.lineTo(96 + Math.cos(a) * 18, 64 + Math.sin(a) * 18);
    g.stroke();
  }
  return tex(c);
}

/** Texto plano (matrícula, cartel). */
export function textTexture(
  text: string,
  opts: { w?: number; h?: number; color?: string; bg?: string; font?: string } = {},
): THREE.CanvasTexture {
  const { w = 256, h = 96, color = '#111', bg = 'rgba(0,0,0,0)', font = 'bold 64px Anton, Impact, sans-serif' } = opts;
  const [c, g] = canvas(w, h);
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = color;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 2);
  return tex(c);
}

/** Damero para la llegada. */
export function checkerTexture(cols = 8, rows = 2): THREE.CanvasTexture {
  const [c, g] = canvas(cols * 32, rows * 32);
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      g.fillStyle = (x + y) % 2 ? '#111' : '#fff';
      g.fillRect(x * 32, y * 32, 32, 32);
    }
  const t = tex(c);
  t.magFilter = THREE.NearestFilter;
  return t;
}

/** Asfalto con línea central discontinua (se repite en V). */
export function asphaltTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#45464b';
  g.fillRect(0, 0, 256, 256);
  const r = mulberry32(3);
  for (let i = 0; i < 2500; i++) {
    const v = 50 + r() * 40;
    g.fillStyle = `rgb(${v},${v},${v + 4})`;
    g.fillRect(r() * 256, r() * 256, 2, 2);
  }
  g.fillStyle = '#f2f2f2';
  g.fillRect(124, 0, 8, 128);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fillRect(6, 0, 5, 256);
  g.fillRect(245, 0, 5, 256);
  const t = tex(c, true);
  t.anisotropy = 8;
  return t;
}

/** Ripio: tierra clara con piedritas, huellas de ruedas y sin líneas pintadas. */
export function gravelTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#a58a66';
  g.fillRect(0, 0, 256, 256);
  const r = mulberry32(11);
  for (let i = 0; i < 3200; i++) {
    const v = r();
    g.fillStyle = v < 0.45 ? 'rgba(120,98,70,0.6)' : v < 0.8 ? 'rgba(200,182,150,0.7)' : 'rgba(90,80,70,0.7)';
    const s = 1 + r() * 3;
    g.fillRect(r() * 256, r() * 256, s, s);
  }
  // Dos huellas más compactas
  g.fillStyle = 'rgba(110,88,60,0.28)';
  g.fillRect(52, 0, 34, 256);
  g.fillRect(170, 0, 34, 256);
  const t = tex(c, true);
  t.anisotropy = 8;
  return t;
}

/** Puntito suave para partículas. */
export function puffTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(64, 64);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return tex(c);
}

/** Cielo de tarde soleada (gradiente vertical). */
export function skyTexture(stops: readonly string[] = ['#3f86c9', '#8cc3ec', '#f3dcb0', '#f5c98a']): THREE.CanvasTexture {
  const [c, g] = canvas(4, 256);
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, stops[0]);
  grd.addColorStop(0.45, stops[1]);
  grd.addColorStop(0.75, stops[2]);
  grd.addColorStop(1, stops[3]);
  g.fillStyle = grd;
  g.fillRect(0, 0, 4, 256);
  return tex(c);
}

/** Dos siluetas de barcos (como están pintadas en el costado del C-207 real). */
export function shipsTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 80);
  g.fillStyle = '#1b2010';
  const ship = (x0: number) => {
    const w = 110;
    // Casco con proa en punta
    g.beginPath();
    g.moveTo(x0, 50);
    g.lineTo(x0 + w, 50);
    g.lineTo(x0 + w - 12, 66);
    g.lineTo(x0 + 8, 66);
    g.closePath();
    g.fill();
    // Superestructura y chimenea
    g.fillRect(x0 + 28, 38, 46, 12);
    g.fillRect(x0 + 40, 28, 22, 10);
    g.fillRect(x0 + 66, 32, 8, 6);
    // Mástil
    g.fillRect(x0 + 50, 12, 3, 16);
    g.fillRect(x0 + 43, 18, 17, 2);
  };
  ship(8);
  ship(138);
  return tex(c);
}
