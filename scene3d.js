(() => {
  function findTargetCanvas() {
    if (window.__gameCanvas && window.__gameCanvas.getContext) {
      return window.__gameCanvas;
    }
    const byId = document.getElementById("scene-canvas");
    if (byId && byId.getContext) return byId;

    const canvases = Array.from(document.querySelectorAll("canvas"));
    if (!canvases.length) return null;

    canvases.sort(
      (a, b) =>
        b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight
    );
    return canvases[0];
  }

  class ShelterScene {
    constructor(canvas) {
      this.canvas = canvas || findTargetCanvas();
      this.state = {
        power: 100,
        leftDoorClosed: false,
        rightDoorClosed: false,
        emergencyLight: true,
        cameraView: "center",
        threats: []
      };
      this.lastTick = performance.now();
      this.pulse = 0;

      if (this.canvas) {
        this.ctx = this.canvas.getContext("2d");
        this.resize();
        window.addEventListener("resize", () => this.resize());
        this.loop();
      }
    }

    resize() {
      if (!this.canvas) {
        this.canvas = findTargetCanvas();
        if (!this.canvas) return;
        this.ctx = this.canvas.getContext("2d");
      }
      const parent = this.canvas.parentElement;
      const w = Math.max(
        300,
        this.canvas.clientWidth || (parent ? parent.clientWidth : 800)
      );
      const h = Math.max(
        220,
        this.canvas.clientHeight || (parent ? parent.clientHeight : 450)
      );
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      if (this.ctx) {
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      this.width = w;
      this.height = h;
    }

    setCameraView(view) {
      this.state.cameraView = view || "center";
    }

    syncState(nextState) {
      if (!nextState) return;
      this.state = {
        ...this.state,
        ...nextState,
        threats: Array.isArray(nextState.threats)
          ? nextState.threats
          : this.state.threats
      };
    }

    drawScene() {
      if (!this.canvas) {
        this.resize();
      }
      if (!this.ctx || !this.width || !this.height) return;

      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      this.pulse += 0.04;

      // پس‌زمینه اتاق فرمان پناهگاه
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, "#0b1220");
      bgGrad.addColorStop(0.55, "#090d16");
      bgGrad.addColorStop(1, "#05070c");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // شبکه کف و سقف سه‌بعدی شبیه‌سازی‌شده
      ctx.strokeStyle = "rgba(56, 189, 248, 0.08)";
      ctx.lineWidth = 1;
      const horizonY = h * 0.44;
      const centerX = w * 0.5;

      for (let i = -6; i <= 6; i++) {
        ctx.beginPath();
        ctx.moveTo(centerX + i * 28, horizonY);
        ctx.lineTo(centerX + i * (w * 0.14), h);
        ctx.stroke();
      }

      // اتاق مرکزی و دیوارها
      const roomW = Math.min(w * 0.52, 460);
      const roomH = Math.min(h * 0.46, 240);
      const roomX = centerX - roomW / 2;
      const roomY = horizonY - roomH * 0.45;

      const lightBright = this.state.power > 0 && this.state.emergencyLight;
      ctx.fillStyle = lightBright
        ? "rgba(30, 41, 59, 0.72)"
        : "rgba(15, 23, 42, 0.65)";
      ctx.strokeStyle = lightBright
        ? "rgba(245, 158, 11, 0.45)"
        : "rgba(148, 163, 184, 0.25)";
      ctx.lineWidth = 2;
      ctx.fillRect(roomX, roomY, roomW, roomH);
      ctx.strokeRect(roomX, roomY, roomW, roomH);

      // در چپ و در راست
      const leftClosed = Boolean(this.state.leftDoorClosed);
      const rightClosed = Boolean(this.state.rightDoorClosed);
      const doorW = Math.max(22, w * 0.032);
      const doorH = roomH * 0.78;
      const doorY = roomY + (roomH - doorH) / 2;

      // در چپ
      ctx.fillStyle = leftClosed ? "#ef4444" : "#22c55e";
      ctx.fillRect(roomX - doorW - 10, doorY, doorW, doorH);
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "12px Tahoma, sans-serif";
      ctx.fillText(
        leftClosed ? "در چپ: بسته" : "در چپ: باز",
        roomX - doorW - 58,
        doorY - 8
      );

      // در راست
      ctx.fillStyle = rightClosed ? "#ef4444" : "#22c55e";
      ctx.fillRect(roomX + roomW + 10, doorY, doorW, doorH);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillText(
        rightClosed ? "در راست: بسته" : "در راست: باز",
        roomX + roomW - 6,
        doorY - 8
      );

      // نمایش نشانگر تهدیدها داخل صحنه
      const threats = this.state.threats || [];
      threats.forEach((t, idx) => {
        const danger = Number(t.danger || 0);
        const alpha = Math.max(0.2, Math.min(1, danger / 100));
        const glow = 8 + Math.sin(this.pulse + idx) * 3;
        const tx =
          idx === 0
            ? roomX + 55 + (danger / 100) * 60
            : idx === 1
            ? roomX + roomW - 55 - (danger / 100) * 60
            : centerX;
        const ty = idx === 2 ? roomY + 34 : roomY + roomH * 0.62;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(tx, ty, glow, 0, Math.PI * 2);
        ctx.fillStyle = danger >= 70 ? "#ef4444" : "#f59e0b";
        ctx.fill();
        ctx.restore();
      });

      // برچسب زاویه دید و انرژی در پایین تصویر
      ctx.fillStyle = "#94a3b8";
      ctx.font = "13px Tahoma, sans-serif";
      ctx.fillText(
        `نمای فعال: ${this.state.cameraView || "center"} | انرژی: ${Math.round(
          this.state.power ?? 100
        )}%`,
        18,
        h - 16
      );
    }

    loop() {
      this.drawScene();
      requestAnimationFrame(() => this.loop());
    }
  }

  window.ShelterScene = ShelterScene;
  if (!window.__shelterSceneInstance) {
    window.__shelterSceneInstance = new ShelterScene(findTargetCanvas());
  }
})();
