(() => {
  const VISION_MODES = ["normal", "green", "red"];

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
        nightVision: "green", // "normal" | "green" | "red"
        threats: []
      };
      this.time = 0;

      if (this.canvas) {
        this.ctx = this.canvas.getContext("2d");
        this.resize();
        window.addEventListener("resize", () => this.resize());
        this.bindShortcuts();
        this.loop();
      }
    }

    bindShortcuts() {
      window.addEventListener("keydown", (e) => {
        if (e.key && e.key.toLowerCase() === "n") {
          this.cycleNightVision();
        }
      });
    }

    setNightVision(mode) {
      if (VISION_MODES.includes(mode)) {
        this.state.nightVision = mode;
      }
    }

    cycleNightVision() {
      const idx = VISION_MODES.indexOf(this.state.nightVision || "normal");
      const next = VISION_MODES[(idx + 1) % VISION_MODES.length];
      this.state.nightVision = next;
      return next;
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
        nightVision: nextState.nightVision || this.state.nightVision || "normal",
        threats: Array.isArray(nextState.threats)
          ? nextState.threats
          : this.state.threats
      };
    }

    getPalette(isCritical) {
      const mode = this.state.nightVision || "normal";
      if (mode === "green") {
        return {
          bgTop: "#031108",
          bgMid: "#061d0e",
          bgBot: "#020a05",
          grid: "rgba(34, 197, 94, 0.16)",
          roomFill: "rgba(10, 40, 20, 0.65)",
          roomStroke: isCritical ? "#86efac" : "rgba(74, 222, 128, 0.65)",
          eye: isCritical ? "#dcfce7" : "#4ade80",
          aura: "rgba(34, 197, 94, 0.35)",
          tint: "rgba(16, 185, 129, 0.16)",
          hud: "#86efac",
          label: "NV-GREEN"
        };
      }
      if (mode === "red") {
        return {
          bgTop: "#140406",
          bgMid: "#22060a",
          bgBot: "#090203",
          grid: "rgba(239, 68, 68, 0.17)",
          roomFill: "rgba(48, 10, 14, 0.68)",
          roomStroke: isCritical ? "#fca5a5" : "rgba(248, 113, 113, 0.7)",
          eye: isCritical ? "#ffffff" : "#f87171",
          aura: "rgba(239, 68, 68, 0.42)",
          tint: "rgba(220, 38, 38, 0.2)",
          hud: "#fca5a5",
          label: "NV-RED"
        };
      }
      return {
        bgTop: "#05070c",
        bgMid: "#0a101c",
        bgBot: "#040609",
        grid: "rgba(56, 189, 248, 0.09)",
        roomFill: "rgba(30, 41, 59, 0.72)",
        roomStroke: isCritical ? "#ef4444" : "rgba(245, 158, 11, 0.45)",
        eye: isCritical ? "#ff2a2a" : "#fbbf24",
        aura: isCritical ? "rgba(239, 68, 68, 0.45)" : "rgba(245, 158, 11, 0.25)",
        tint: "rgba(0, 0, 0, 0)",
        hud: "#cbd5e1",
        label: "CAM-STD"
      };
    }

    drawEntity(ctx, x, y, scale, danger, kind, palette) {
      const p = Math.max(0.15, Math.min(1, danger / 100));
      const isCritical = danger >= 70;
      const jitterX = isCritical
        ? Math.sin(this.time * 28) * 3.5
        : Math.sin(this.time * 4) * 1.2;
      const jitterY = isCritical ? Math.cos(this.time * 24) * 2.5 : 0;

      ctx.save();
      ctx.translate(x + jitterX, y + jitterY);
      ctx.scale(scale * (0.7 + p * 0.55), scale * (0.7 + p * 0.55));

      const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 48);
      aura.addColorStop(0, palette.aura);
      aura.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#0b0f17";
      ctx.strokeStyle = palette.eye;
      ctx.lineWidth = 1.6;

      ctx.beginPath();
      if (kind === "vent") {
        ctx.ellipse(0, 0, 26, 15, 0, 0, Math.PI * 2);
      } else {
        ctx.moveTo(-18, 28);
        ctx.quadraticCurveTo(-20, -14, 0, -24);
        ctx.quadraticCurveTo(20, -14, 18, 28);
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = palette.eye;
      ctx.shadowColor = palette.eye;
      ctx.shadowBlur = 11;

      const eyeY = kind === "vent" ? -1 : -8;
      ctx.beginPath();
      ctx.arc(-6, eyeY, 2.8, 0, Math.PI * 2);
      ctx.arc(6, eyeY, 2.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    drawScene() {
      if (!this.canvas) {
        this.resize();
      }
      if (!this.ctx || !this.width || !this.height) return;

      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      this.time += 0.04;

      const view = this.state.cameraView || "center";
      const panX =
        view === "left" ? w * 0.08 : view === "right" ? -w * 0.08 : 0;
      const panY = view === "vent" ? h * 0.08 : 0;

      const threats = this.state.threats || [];
      const maxDanger = threats.reduce(
        (acc, t) => Math.max(acc, Number(t.danger || 0)),
        0
      );
      const isCritical = maxDanger >= 70;
      const alertBlink = isCritical ? 0.5 + 0.5 * Math.sin(this.time * 9) : 0;
      const palette = this.getPalette(isCritical);

      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, palette.bgTop);
      bg.addColorStop(0.5, palette.bgMid);
      bg.addColorStop(1, palette.bgBot);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(panX, panY);

      const cx = w * 0.5;
      const horizonY = h * 0.45;
      const roomW = Math.min(w * 0.54, 480);
      const roomH = Math.min(h * 0.48, 250);
      const roomX = cx - roomW / 2;
      const roomY = horizonY - roomH * 0.45;

      ctx.strokeStyle = palette.grid;
      ctx.lineWidth = 1.2;
      for (let i = 1; i <= 4; i++) {
        const inset = i * 18;
        ctx.strokeRect(
          roomX - inset * 2.2,
          roomY + inset * 0.5,
          roomW + inset * 4.4,
          roomH - inset
        );
      }

      for (let i = -5; i <= 5; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * 24, roomY + roomH);
        ctx.lineTo(cx + i * 75, h);
        ctx.stroke();
      }

      const hasPower = (this.state.power ?? 100) > 0;
      const lightOn = hasPower && Boolean(this.state.emergencyLight);
      ctx.fillStyle = lightOn ? palette.roomFill : "rgba(6, 10, 16, 0.85)";
      ctx.strokeStyle = palette.roomStroke;
      ctx.lineWidth = 2;
      ctx.fillRect(roomX, roomY, roomW, roomH);
      ctx.strokeRect(roomX, roomY, roomW, roomH);

      const ventW = 92;
      const ventH = 34;
      const ventX = cx - ventW / 2;
      const ventY = roomY + 10;
      ctx.fillStyle = palette.bgBot;
      ctx.strokeStyle = view === "vent" ? palette.eye : palette.grid;
      ctx.fillRect(ventX, ventY, ventW, ventH);
      ctx.strokeRect(ventX, ventY, ventW, ventH);
      for (let gx = ventX + 12; gx < ventX + ventW - 8; gx += 12) {
        ctx.beginPath();
        ctx.moveTo(gx, ventY + 4);
        ctx.lineTo(gx, ventY + ventH - 4);
        ctx.stroke();
      }

      const leftClosed = Boolean(this.state.leftDoorClosed);
      const rightClosed = Boolean(this.state.rightDoorClosed);
      const doorW = 24;
      const doorH = roomH * 0.72;
      const doorY = roomY + (roomH - doorH) / 2 + 8;

      ctx.fillStyle = leftClosed
        ? "rgba(239, 68, 68, 0.85)"
        : "rgba(34, 197, 94, 0.32)";
      ctx.strokeStyle = palette.roomStroke;
      ctx.fillRect(roomX - doorW - 14, doorY, doorW, doorH);
      ctx.strokeRect(roomX - doorW - 14, doorY, doorW, doorH);

      ctx.fillStyle = rightClosed
        ? "rgba(239, 68, 68, 0.85)"
        : "rgba(34, 197, 94, 0.32)";
      ctx.fillRect(roomX + roomW + 14, doorY, doorW, doorH);
      ctx.strokeRect(roomX + roomW + 14, doorY, doorW, doorH);

      const tLeft = threats[0];
      const tRight = threats[1];
      const tVent = threats[2];

      if (tLeft && Number(tLeft.danger || 0) > 8) {
        const d = Number(tLeft.danger);
        const x = roomX - 38 + (d / 100) * 65;
        this.drawEntity(ctx, x, roomY + roomH * 0.62, 0.95, d, "left", palette);
      }
      if (tRight && Number(tRight.danger || 0) > 8) {
        const d = Number(tRight.danger);
        const x = roomX + roomW + 38 - (d / 100) * 65;
        this.drawEntity(ctx, x, roomY + roomH * 0.62, 0.95, d, "right", palette);
      }
      if (tVent && Number(tVent.danger || 0) > 10) {
        const d = Number(tVent.danger);
        const y = ventY + ventH / 2 + (d / 100) * 26;
        this.drawEntity(ctx, cx, y, 0.8, d, "vent", palette);
      }

      ctx.restore();

      // لایه رنگ دید در شب و خطوط اسکن
      ctx.fillStyle = palette.tint;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
      const scanY = (this.time * 45) % h;
      ctx.fillRect(0, scanY, w, 2);

      const vignette = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.25,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.65
      );
      vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
      vignette.addColorStop(
        1,
        alertBlink > 0
          ? `rgba(127, 29, 29, ${0.22 + alertBlink * 0.22})`
          : "rgba(0, 0, 0, 0.68)"
      );
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = palette.hud;
      ctx.font = "12px Tahoma, sans-serif";
      ctx.fillText(
        `${palette.label} | CAM: ${view.toUpperCase()} | برق: ${Math.round(
          this.state.power ?? 100
        )}% | خطر: ${Math.round(maxDanger)}% (کلید N: تغییر دید)`,
        16,
        h - 14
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
