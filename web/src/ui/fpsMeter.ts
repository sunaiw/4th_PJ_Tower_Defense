// ?fps: frame-rate readout (average over 0.5 s) for measuring on real phones. `window.__fps` exposes the numbers to scripts.
export interface FpsStats {
  fps: number;
  frameMs: number;
  drawMs: number;
  maxFrameMs: number;
  frames: number;
}

export class FpsMeter {
  readonly el: HTMLElement | null;
  stats: FpsStats = { fps: 0, frameMs: 0, drawMs: 0, maxFrameMs: 0, frames: 0 };
  private winStart = 0;
  private frames = 0;
  private drawSum = 0;
  private maxGap = 0;
  private lastNow = 0;

  constructor(parent: HTMLElement | null) {
    this.el = parent ? document.createElement("div") : null;
    if (this.el && parent) {
      this.el.id = "fps-meter";
      parent.appendChild(this.el);
    }
    (window as unknown as { __fps?: FpsMeter }).__fps = this;
  }

  /** Call once per rendered frame with the rAF timestamp and the milliseconds spent drawing. */
  frame(now: number, drawMs: number): void {
    if (this.lastNow > 0) this.maxGap = Math.max(this.maxGap, now - this.lastNow);
    this.lastNow = now;
    if (this.winStart === 0) this.winStart = now;
    this.frames++;
    this.drawSum += drawMs;
    this.stats.frames++;
    const span = now - this.winStart;
    if (span < 500) return;
    this.stats = {
      fps: (this.frames * 1000) / span,
      frameMs: span / this.frames,
      drawMs: this.drawSum / this.frames,
      maxFrameMs: this.maxGap,
      frames: this.stats.frames,
    };
    if (this.el) this.el.textContent = `${this.stats.fps.toFixed(1)} fps  ${this.stats.frameMs.toFixed(1)} ms\ndraw ${this.stats.drawMs.toFixed(2)} ms  max ${this.stats.maxFrameMs.toFixed(0)} ms`;
    this.winStart = now;
    this.frames = 0;
    this.drawSum = 0;
    this.maxGap = 0;
  }
}
