(() => {
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setMuted(mute) {
      this.muted = Boolean(mute);
    }

    playTone(freq, duration, type = "sine", gainVal = 0.08, delay = 0) {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    click() {
      this.playTone(520, 0.06, "triangle", 0.06);
    }

    doorToggle(closed) {
      if (closed) {
        this.playTone(150, 0.14, "sawtooth", 0.09, 0);
        this.playTone(95, 0.18, "square", 0.07, 0.06);
      } else {
        this.playTone(220, 0.12, "triangle", 0.07, 0);
      }
    }

    lightToggle(on) {
      this.playTone(on ? 780 : 340, 0.07, "sine", 0.05);
    }

    alert() {
      this.playTone(660, 0.12, "sawtooth", 0.08, 0);
      this.playTone(520, 0.14, "sawtooth", 0.08, 0.14);
    }

    boost() {
      this.playTone(300, 0.1, "triangle", 0.07, 0);
      this.playTone(450, 0.1, "triangle", 0.07, 0.08);
      this.playTone(680, 0.14, "sine", 0.08, 0.16);
    }

    win() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => this.playTone(n, 0.22, "triangle", 0.08, i * 0.13));
    }

    lose() {
      this.playTone(220, 0.25, "sawtooth", 0.1, 0);
      this.playTone(165, 0.35, "sawtooth", 0.1, 0.2);
      this.playTone(110, 0.45, "sine", 0.12, 0.42);
    }
  }

  window.GameAudio = new SoundEngine();
})();