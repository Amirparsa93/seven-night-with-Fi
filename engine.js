(() => {
  const STORAGE_KEY = "seven_nights_save_v1";
  const CHANNEL_NAME = "seven_nights_sync_channel";

  const NIGHT_CONFIG = {
    1: { label: "شب ۱ — آشنایی", aiSpeed: 0.75, drainMult: 0.85, durationSec: 90 },
    2: { label: "شب ۲ — حرکت در سایه", aiSpeed: 1.0, drainMult: 0.95, durationSec: 100 },
    3: { label: "شب ۳ — فشار ژنراتور", aiSpeed: 1.25, drainMult: 1.05, durationSec: 110 },
    4: { label: "شب ۴ — دریچه‌های باز", aiSpeed: 1.5, drainMult: 1.15, durationSec: 120 },
    5: { label: "شب ۵ — خاموشی نزدیک", aiSpeed: 1.75, drainMult: 1.25, durationSec: 130 },
    6: { label: "شب ۶ — بی‌رحم", aiSpeed: 2.05, drainMult: 1.35, durationSec: 140 },
    7: { label: "شب ۷ — کابوس نهایی", aiSpeed: 2.35, drainMult: 1.45, durationSec: 150 }
  };

  class GameEngine {
    constructor() {
      this.save = this.loadSave();
      this.channel = "BroadcastChannel" in window ? new BroadcastChannel(CHANNEL_NAME) : null;
      this.listeners = new Set();
      this.timerId = null;

      this.state = this.createInitialState(1, "نگهبان");
      if (this.channel) {
        this.channel.onmessage = (ev) => {
          if (ev.data && ev.data.type === "STATE_SYNC" && ev.data.payload) {
            this.state = { ...this.state, ...ev.data.payload };
            this.emit();
          }
        };
      }
    }

    loadSave() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) return JSON.parse(raw);
      } catch (_) {}
      return { completedNights: [], bestScore: 0, playerName: "نگهبان" };
    }

    persistSave() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.save));
      } catch (_) {}
    }

    resetSave() {
      this.save = { completedNights: [], bestScore: 0, playerName: "نگهبان" };
      this.persistSave();
      this.emit();
    }

    createInitialState(night, playerName) {
      const cfg = NIGHT_CONFIG[night] || NIGHT_CONFIG[1];
      return {
        night,
        playerName: (playerName || "نگهبان").trim() || "نگهبان",
        status: "playing", // playing | won | lost
        endReason: "",
        elapsedSec: 0,
        durationSec: cfg.durationSec,
        power: 100,
        boostCooldownSec: 0,
        leftDoorClosed: false,
        rightDoorClosed: false,
        emergencyLight: false,
        cameraView: "center",
        score: 0,
        threats: [
          { id: "stalker", name: "سایه‌رو (چپ)", doorKey: "leftDoorClosed", danger: 10 },
          { id: "phantom", name: "شبح برقی (راست)", doorKey: "rightDoorClosed", danger: 8 },
          { id: "crawler", name: "خزنده تهویه", doorKey: null, danger: 5 }
        ],
        achievements: {
          firstLight: false,
          powerSaver: false,
          noPanic: false
        },
        logs: [`شب ${night} آغاز شد. تا ساعت ۰۶:۰۰ AM دوام بیاورید.`]
      };
    }

    subscribe(fn) {
      this.listeners.add(fn);
      fn(this.state, this.save);
      return () => this.listeners.delete(fn);
    }

    emit(syncRemote = false) {
      if (syncRemote && this.channel && this.state.status === "playing") {
        this.channel.postMessage({ type: "STATE_SYNC", payload: this.state });
      }
      for (const fn of this.listeners) {
        fn(this.state, this.save);
      }
    }

    addLog(msg) {
      const hourLabel = this.getClockText();
      this.state.logs = [`[${hourLabel}] ${msg}`, ...this.state.logs].slice(0, 18);
    }

    getClockText() {
      const progress = Math.min(1, this.state.elapsedSec / this.state.durationSec);
      const hourIndex = Math.min(6, Math.floor(progress * 6));
      const hours = ["۱۲:۰۰ AM", "۰۱:۰۰ AM", "۰۲:۰۰ AM", "۰۳:۰۰ AM", "۰۴:۰۰ AM", "۰۵:۰۰ AM", "۰۶:۰۰ AM"];
      return hours[hourIndex];
    }

    getPowerUsageMultiplier() {
      let mult = 1;
      if (this.state.leftDoorClosed) mult += 1;
      if (this.state.rightDoorClosed) mult += 1;
      if (this.state.emergencyLight) mult += 1;
      return mult;
    }

    startNight(night, playerName) {
      this.stopLoop();
      this.save.playerName = (playerName || "نگهبان").trim() || "نگهبان";
      this.persistSave();
      this.state = this.createInitialState(night, this.save.playerName);
      window.GameAudio.click();
      this.emit(true);

      this.timerId = setInterval(() => this.tick(0.25), 250);
    }

    stopLoop() {
      if (this.timerId) {
        clearInterval(this.timerId);
        this.timerId = null;
      }
    }

    toggleLeftDoor() {
      if (this.state.status !== "playing" || this.state.power <= 0) return;
      this.state.leftDoorClosed = !this.state.leftDoorClosed;
      this.state.achievements.firstLight = true;
      window.GameAudio.doorToggle(this.state.leftDoorClosed);
      this.addLog(this.state.leftDoorClosed ? "در راهرو چپ بسته شد." : "در راهرو چپ باز شد.");
      this.emit(true);
    }

    toggleRightDoor() {
      if (this.state.status !== "playing" || this.state.power <= 0) return;
      this.state.rightDoorClosed = !this.state.rightDoorClosed;
      this.state.achievements.firstLight = true;
      window.GameAudio.doorToggle(this.state.rightDoorClosed);
      this.addLog(this.state.rightDoorClosed ? "در راهرو راست بسته شد." : "در راهرو راست باز شد.");
      this.emit(true);
    }

    toggleEmergencyLight() {
      if (this.state.status !== "playing" || this.state.power <= 0) return;
      this.state.emergencyLight = !this.state.emergencyLight;
      this.state.achievements.firstLight = true;
      window.GameAudio.lightToggle(this.state.emergencyLight);
      this.addLog(this.state.emergencyLight ? "چراغ اضطراری روشن شد." : "چراغ اضطراری خاموش شد.");
      this.emit(true);
    }

    setCamera(view) {
      if (this.state.status !== "playing") return;
      this.state.cameraView = view;
      window.GameAudio.click();
      this.emit(true);
    }

    boostGenerator() {
      if (this.state.status !== "playing") return;
      if (this.state.boostCooldownSec > 0) {
        this.addLog(`شارژ اضطراری در حال خنک شدن است (${Math.ceil(this.state.boostCooldownSec)}s).`);
        this.emit();
        return;
      }
      this.state.power = Math.min(100, this.state.power + 8);
      this.state.boostCooldownSec = 18;
      this.state.score += 25;
      window.GameAudio.boost();
      this.addLog("پالس شارژ اضطراری ژنراتور فعال شد (+۸٪ انرژی).");
      this.emit(true);
    }

    tick(dt) {
      if (this.state.status !== "playing") return;

      const cfg = NIGHT_CONFIG[this.state.night] || NIGHT_CONFIG[1];
      this.state.elapsedSec += dt;
      this.state.score += dt * 4;

      if (this.state.boostCooldownSec > 0) {
        this.state.boostCooldownSec = Math.max(0, this.state.boostCooldownSec - dt);
      }

      // مصرف برق
      const usage = this.getPowerUsageMultiplier();
      const baseDrainPerSec = 0.72 * cfg.drainMult;
      this.state.power = Math.max(0, this.state.power - baseDrainPerSec * usage * dt);

      if (this.state.power <= 0) {
        this.state.leftDoorClosed = false;
        this.state.rightDoorClosed = false;
        this.state.emergencyLight = false;
      }

      // حرکت تهدیدها
      for (const threat of this.state.threats) {
        const doorClosed = threat.doorKey ? this.state[threat.doorKey] : false;
        const lightBoost = this.state.emergencyLight ? 1.15 : 1.0;

        if (doorClosed) {
          threat.danger = Math.max(0, threat.danger - 11 * dt);
        } else {
          const delta = (2.4 + this.state.night * 0.45) * cfg.aiSpeed * lightBoost * dt;
          const prevDanger = threat.danger;
          threat.danger = Math.min(100, threat.danger + delta);

          if (prevDanger < 75 && threat.danger >= 75) {
            window.GameAudio.alert();
            this.addLog(`هشدار! ${threat.name} به آستانه خطر رسید.`);
          }
        }

        if (threat.danger >= 100) {
          this.finishNight(false, `${threat.name} وارد پناهگاه شد!`);
          return;
        }
      }

      if (this.state.power <= 0 && this.state.elapsedSec < this.state.durationSec) {
        // در خاموشی کامل احتمال حمله سریع‌تر می‌شود
        this.state.threats[0].danger = Math.min(100, this.state.threats[0].danger + 14 * dt);
      }

      // بررسی پیروزی در ساعت ۰۶:۰۰ AM
      if (this.state.elapsedSec >= this.state.durationSec) {
        this.state.score += Math.round(this.state.power * 10);
        if (this.state.power >= 35) this.state.achievements.powerSaver = true;
        if (this.state.threats.every((t) => t.danger < 85)) this.state.achievements.noPanic = true;
        this.finishNight(true, `تا ساعت ۰۶:۰۰ AM در شب ${this.state.night} زنده ماندید!`);
        return;
      }

      this.emit(true);
    }

    finishNight(won, reason) {
      this.stopLoop();
      this.state.status = won ? "won" : "lost";
      this.state.endReason = reason;
      this.state.score = Math.round(this.state.score);

      if (won) {
        if (!this.save.completedNights.includes(this.state.night)) {
          this.save.completedNights.push(this.state.night);
          this.save.completedNights.sort((a, b) => a - b);
        }
        window.GameAudio.win();
      } else {
        window.GameAudio.lose();
      }

      if (this.state.score > this.save.bestScore) {
        this.save.bestScore = this.state.score;
      }

      this.persistSave();
      this.emit(true);
    }
  }

  window.NIGHT_CONFIG = NIGHT_CONFIG;
  window.GameEngine = new GameEngine();
})();