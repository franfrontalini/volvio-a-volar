// Controles: deslizar el dedo (analógico) o tocar mitades izquierda/derecha; flechas o A/D.
export class Input {
  private keys = new Set<string>();
  private touchId: number | null = null;
  private touchX0 = 0;
  private touchX = 0;
  private dragging = false;
  enabled = false;

  constructor(private el: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (['ArrowLeft', 'ArrowRight', 'a', 'A', 'd', 'D'].includes(e.key)) {
        this.keys.add(e.key.toLowerCase());
        if (this.enabled) e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled || this.touchId !== null) return;
      this.touchId = e.pointerId;
      this.touchX0 = this.touchX = e.clientX;
      this.dragging = false;
      el.setPointerCapture?.(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.touchId) return;
      this.touchX = e.clientX;
      if (Math.abs(this.touchX - this.touchX0) > 14) this.dragging = true;
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.touchId) this.touchId = null;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  /** -1 (izquierda) .. 1 (derecha) */
  get steer(): number {
    let v = 0;
    if (this.keys.has('arrowleft') || this.keys.has('a')) v -= 1;
    if (this.keys.has('arrowright') || this.keys.has('d')) v += 1;
    if (this.touchId !== null) {
      if (this.dragging) {
        const range = Math.max(50, this.el.clientWidth * 0.14);
        v = Math.max(-1, Math.min(1, (this.touchX - this.touchX0) / range));
      } else {
        v = this.touchX < this.el.clientWidth / 2 ? -1 : 1;
      }
    }
    return v;
  }

  reset(): void {
    this.touchId = null;
    this.keys.clear();
  }
}
