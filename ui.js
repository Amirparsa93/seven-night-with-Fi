(() => {
  const engine = window.GameEngine;
  const startScreen = document.getElementById("start-screen");
  const gameUi = document.getElementById("game-ui");
  const endScreen = document.getElementById("end-screen");

  const playerInput = document.getElementById("player-name");
  const nightSelect = document.getElementById("night-select");
  const nightBadges = document.getElementById("night-badges");
  const helpBox = document.getElementById("help-box");

  const canvas = document.getElementById("scene-canvas");
  const shelterScene = new window.ShelterScene(canvas);

  // پر کردن لیست شب‌ها
  for (let n = 1; n <= 7; n++) {
    const opt = document.createElement("option");
    opt.value = String(n);
    opt.textContent = window.NIGHT_CONFIG[n].label;
    nightSelect.appendChild(opt);
  }

  // دکمه‌های منو
  document.getElementById("how-to-play-btn").addEventListener("click", () => {
    window.GameAudio.click();
    helpBox.classList.toggle("hidden");
  });

  document.getElementById("reset-progress-btn").addEventListener("click", () => {
    window.GameAudio.click();
    engine.resetSave();
  });

  document.getElementById("start-btn").addEventListener("click", () => {
    const chosenNight = Number(nightSelect.value || 1);
    startScreen.classList.add("hidden");
    endScreen.classList.add("hidden");
    gameUi.classList.remove("hidden");
    shelterScene.resize();
    engine.startNight(chosenNight, playerInput.value);
  });

  document.getElementById("menu-btn").addEventListener("click", () => {
    engine.stopLoop();
    gameUi.classList.add("hidden");
    endScreen.classList.add("hidden");
    startScreen.classList.remove("hidden");
  });

  document.getElementById("back-menu-btn").addEventListener("click", () => {
    endScreen.classList.add("hidden");
    gameUi.classList.add("hidden");
    startScreen.classList.remove("hidden");
  });

  document.getElementById("retry-btn").addEventListener("click", () => {
    endScreen.classList.add("hidden");
    gameUi.classList.remove("hidden");
    engine.startNight(engine.state.night, engine.state.playerName);
  });

  document.getElementById("next-night-btn").addEventListener("click", () => {
    const nextN = Math.min(7, engine.state.night + 1);
    endScreen.classList.add("hidden");
    gameUi.classList.remove("hidden");
    engine.startNight(nextN, engine.state.playerName);
  });

  // دکمه‌های دوربین و دفاع
  document.querySelectorAll(".btn-cam").forEach((btn) => {
    btn.addEventListener("click", () => {
      engine.setCamera(btn.dataset.cam);
    });
  });

  const leftDoorBtn = document.getElementById("toggle-left-door");
  const rightDoorBtn = document.getElementById("toggle-right-door");
  const lightBtn = document.getElementById("toggle-light");
  const boostBtn = document.getElementById("boost-gen");
  const muteBtn = document.getElementById("mute-btn");

  leftDoorBtn.addEventListener("click", () => engine.toggleLeftDoor());
  rightDoorBtn.addEventListener("click", () => engine.toggleRightDoor());
  lightBtn.addEventListener("click", () => engine.toggleEmergencyLight());
  boostBtn.addEventListener("click", () => engine.boostGenerator());

  muteBtn.addEventListener("click", () => {
    const nextMute = !window.GameAudio.muted;
    window.GameAudio.setMuted(nextMute);
    muteBtn.textContent = nextMute ? "صدا: خاموش" : "صدا: روشن";
  });

  // میانبرهای کیبورد
  window.addEventListener("keydown", (e) => {
    if (gameUi.classList.contains("hidden")) return;
    const key = e.key.toLowerCase();
    if (key === "1") engine.setCamera("center");
    else if (key === "2") engine.setCamera("left");
    else if (key === "3") engine.setCamera("right");
    else if (key === "4") engine.setCamera("vent");
    else if (key === "q") engine.toggleLeftDoor();
    else if (key === "e") engine.toggleRightDoor();
    else if (key === "f") engine.toggleEmergencyLight();
    else if (key === "r") engine.boostGenerator();
  });

  // رندر وضعیت در UI
  engine.subscribe((state, save) => {
    if (!playerInput.value && save.playerName) {
      playerInput.value = save.playerName;
    }

    nightBadges.innerHTML = "";
    for (let n = 1; n <= 7; n++) {
      const span = document.createElement("span");
      const done = save.completedNights.includes(n);
      span.className = `n-badge ${done ? "done" : ""}`;
      span.textContent = done ? `شب ${n} ✓` : `شب ${n}`;
      nightBadges.appendChild(span);
    }

    document.getElementById("hud-night").textContent = `شب ${state.night} / ۷`;
    document.getElementById("hud-time").textContent = engine.getClockText();
    document.getElementById("hud-player").textContent = state.playerName;
    document.getElementById("hud-score").textContent = `امتیاز: ${Math.round(state.score)}`;

    const pVal = Math.round(state.power);
    document.getElementById("hud-power-text").textContent = `${pVal}%`;
    const fill = document.getElementById("hud-power-fill");
    fill.style.width = `${pVal}%`;
    fill.classList.toggle("low", pVal <= 25);

    document.getElementById("hud-usage").textContent = `مصرف: ${engine.getPowerUsageMultiplier()}x`;

    leftDoorBtn.classList.toggle("active-state", state.leftDoorClosed);
    leftDoorBtn.textContent = state.leftDoorClosed ? "در چپ: بسته [Q]" : "در چپ: باز [Q]";

    rightDoorBtn.classList.toggle("active-state", state.rightDoorClosed);
    rightDoorBtn.textContent = state.rightDoorClosed ? "در راست: بسته [E]" : "در راست: باز [E]";

    lightBtn.classList.toggle("light-on", state.emergencyLight);
    lightBtn.textContent = state.emergencyLight ? "چراغ: روشن [F]" : "چراغ: خاموش [F]";

    boostBtn.textContent =
      state.boostCooldownSec > 0
        ? `شارژ (${Math.ceil(state.boostCooldownSec)}s)`
        : "شارژ اضطراری [R]";

    document.querySelectorAll(".btn-cam").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.cam === state.cameraView);
    });

    const alertBanner = document.getElementById("alert-banner");
    const highThreat = state.threats.find((t) => t.danger >= 70);
    if (highThreat && state.status === "playing") {
      alertBanner.textContent = `هشدار: ${highThreat.name} در آستانه ورود است!`;
      alertBanner.classList.remove("hidden");
    } else {
      alertBanner.classList.add("hidden");
    }

    const threatList = document.getElementById("threat-list");
    threatList.innerHTML = "";
    for (const t of state.threats) {
      const card = document.createElement("div");
      card.className = "threat-card";
      const d = Math.round(t.danger);
      card.innerHTML = `
        <div class="threat-top">
          <span>${t.name}</span>
          <span>${d}%</span>
        </div>
        <div class="threat-meter ${d >= 70 ? "high" : ""}">
          <div style="width:${d}%"></div>
        </div>
      `;
      threatList.appendChild(card);
    }

    const achList = document.getElementById("achievement-list");
    achList.innerHTML = "";
    const achs = [
      { key: "firstLight", title: "کنترل پناهگاه (استفاده از در/چراغ)" },
      { key: "powerSaver", title: "مدیریت انرژی (پایان شب با ≥۳۵٪ برق)" },
      { key: "noPanic", title: "اعصاب فولادی (خطر زیر ۸۵٪)" }
    ];
    for (const a of achs) {
      const div = document.createElement("div");
      const unlocked = Boolean(state.achievements[a.key]);
      div.className = `ach-pill ${unlocked ? "unlocked" : ""}`;
      div.textContent = `${unlocked ? "✓ " : "○ "}${a.title}`;
      achList.appendChild(div);
    }

    const logEl = document.getElementById("event-log");
    logEl.innerHTML = "";
    for (const line of state.logs) {
      const li = document.createElement("li");
      li.textContent = line;
      logEl.appendChild(li);
    }

    shelterScene.setCameraView(state.cameraView);
    shelterScene.syncState(state);

    if (state.status === "won" || state.status === "lost") {
      endScreen.classList.remove("hidden");
      document.getElementById("end-badge").textContent = state.status === "won" ? "VICTORY" : "DEFEAT";
      document.getElementById("end-title").textContent =
        state.status === "won" ? "صبح رسید!" : "پناهگاه نفوذپذیر شد";
      document.getElementById("end-reason").textContent = state.endReason;
      document.getElementById("end-score").textContent = String(state.score);
      document.getElementById("end-power").textContent = `${Math.round(state.power)}%`;
      document.getElementById("end-night").textContent = String(state.night);
      document.getElementById("next-night-btn").classList.toggle("hidden", state.status !== "won" || state.night >= 7);
    }
  });
})();