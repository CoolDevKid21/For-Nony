export class Music {
  constructor(src, envUrl) {
    this.a = new Audio(src); this.a.loop = true; this.a.preload = 'auto'; this.a.volume = 0; this.on = true; this.started = false; this.env = null; this.vol = 0;
    fetch(envUrl).then(r => r.json()).then(j => { this.env = j; }).catch(() => {});
  }
  async start() { if (this.started) return; this.started = true; try { await this.a.play(); } catch (e) { this.started = false; } }
  toggle() { this.on = !this.on; this.a.muted = !this.on; return this.on; }
  pause(p) { if (!this.started) return; if (p) this.a.pause(); else if (this.on) this.a.play().catch(() => {}); }
  update(dt) {
    if (this.started && this.on && this.vol < .75) { this.vol = Math.min(.75, this.vol + dt * .28); this.a.volume = this.vol; }
    const e = this.env; if (!e || !this.started || this.a.paused) return { rms: 0, low: 0, onset: 0 };
    const i = Math.floor(this.a.currentTime / e.dt) % e.rms.length; return { rms: e.rms[i], low: e.low[i], onset: e.onset[i] };
  }
}
