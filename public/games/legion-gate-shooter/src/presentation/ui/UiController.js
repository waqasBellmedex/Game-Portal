import { StagePhase } from "../../core/simulation/LaneSimulation.mjs";

export class UiController {
  constructor({
    data,
    sim,
    saveService,
    eco,
    achievements,
    audio,
    portalBridge,
    onScreenChanged,
    onArmoryWeaponChanged,
    onQualityChanged,
    onShakeChanged,
  }) {
    this.data = data;
    this.sim = sim;
    this.saveService = saveService;
    this.eco = eco;
    this.achievements = achievements;
    this.audio = audio;
    this.portalBridge = portalBridge;
    this.onScreenChanged = onScreenChanged;
    this.onArmoryWeaponChanged = onArmoryWeaponChanged;
    this.onQualityChanged = onQualityChanged;
    this.onShakeChanged = onShakeChanged;

    this.activeScreen = "home";
    this.returnFromSettings = "home";
    this.selectedZone = 1;
    this.selectedWeaponId = saveService.data.equippedWeaponId || "WPN-001";
    this.toastTimer = null;

    this.$ = (id) => document.getElementById(id);
    this._bindEvents();
  }

  _bindEvents() {
    const unlock = () => this.audio.unlock();

    this.$("btn-hm-play").addEventListener("click", () => {
      unlock();
      this.sim.startCampaignStage(this.saveService.data.unlockedStage || 1);
      this.showScreen("hud");
    });

    // Quick-Upgrade Buttons on Home Hub (`UI-001`)
    const bindUpgradeBtn = (id, type) => {
      this.$(id).addEventListener("click", () => {
        unlock();
        const res = this.eco.purchaseUpgrade(this.saveService.data, type);
        if (res.ok) {
          this.audio.playArmoryUpgrade();
          this.achievements.sync(this.saveService.data);
          this.saveService.save();
          if (type === "startingSquad") {
            this.sim.squadCount = this.saveService.data.startingSquadLevel;
          }
          this.renderHome();
        }
      });
    };
    bindUpgradeBtn("btn-q-squad", "startingSquad");
    bindUpgradeBtn("btn-q-dmg", "damage");
    bindUpgradeBtn("btn-q-rate", "fireRate");

    this.$("btn-hm-stages").addEventListener("click", () => {
      unlock();
      this.selectedZone = Math.min(4, Math.ceil((this.saveService.data.unlockedStage || 1) / 5));
      this.showScreen("stages");
    });
    this.$("btn-hm-armory").addEventListener("click", () => {
      unlock();
      this.selectedWeaponId = this.saveService.data.equippedWeaponId;
      this.showScreen("armory");
    });
    this.$("btn-hm-endless").addEventListener("click", () => {
      unlock();
      if (!this.saveService.data.endlessUnlocked) return;
      this.sim.startEndlessRun();
      this.showScreen("hud");
    });
    this.$("btn-hm-ach").addEventListener("click", () => {
      unlock();
      this.showScreen("achievements");
    });
    this.$("btn-hm-settings").addEventListener("click", () => {
      unlock();
      this.returnFromSettings = "home";
      this.showScreen("settings");
    });
    this.$("btn-hm-fullscreen").addEventListener("click", () => {
      unlock();
      this.portalBridge.toggleFullscreen(this.$("portrait-stage"));
    });

    this.$("btn-stg-close").addEventListener("click", () => this.showScreen("home"));
    this.$("btn-arm-close").addEventListener("click", () => this.showScreen("home"));
    this.$("btn-ach-close").addEventListener("click", () => this.showScreen("home"));
    this.$("btn-set-close").addEventListener("click", () => {
      this.showScreen(this.returnFromSettings === "pause" ? "pause" : "home");
    });

    // HUD Controls
    this.$("btn-hud-mute").addEventListener("click", () => {
      unlock();
      this.audio.setMuted(!this.audio.muted);
      this.$("btn-hud-mute").textContent = this.audio.muted ? "\u{1F507}" : "\u{1F50A}";
    });
    this.$("btn-hud-pause").addEventListener("click", () => {
      this.sim.setPaused(true);
      this.showScreen("pause");
    });

    // Pause
    this.$("btn-pause-resume").addEventListener("click", () => {
      this.sim.setPaused(false);
      this.showScreen("hud");
    });
    this.$("btn-pause-restart").addEventListener("click", () => {
      if (this.sim.runMode === "endless") this.sim.startEndlessRun();
      else this.sim.startCampaignStage(this.sim.stageDef.stageNumber);
      this.showScreen("hud");
    });
    this.$("btn-pause-settings").addEventListener("click", () => {
      this.returnFromSettings = "pause";
      this.showScreen("settings");
    });
    this.$("btn-pause-home").addEventListener("click", () => {
      this.sim.setPaused(false);
      this.showScreen("home");
    });

    // Victory
    this.$("btn-vic-next").addEventListener("click", () => {
      if (this.sim.runMode === "endless") {
        this.sim.advanceEndlessWave();
        this.showScreen("hud");
        return;
      }
      const nextNum = this.sim.stageDef.stageNumber + 1;
      if (nextNum <= 20) {
        this.sim.startCampaignStage(nextNum);
        this.showScreen("hud");
      } else {
        this.showScreen("home");
      }
    });
    this.$("btn-vic-double").addEventListener("click", () => {
      this.portalBridge.requestRewardedAd("double_credits", () => {
        const bonus = this.sim.applyDoubleVictoryCredits();
        if (bonus > 0) {
          this.portalBridge.syncCredits(bonus);
          this.$("btn-vic-double").style.display = "none";
          this.$("vic-rewards").textContent = `+${this.sim.runCredits} Credits (2x Bonus!)`;
        }
      });
    });
    this.$("btn-vic-armory").addEventListener("click", () => {
      this.selectedWeaponId = this.saveService.data.equippedWeaponId;
      this.showScreen("armory");
    });
    this.$("btn-vic-home").addEventListener("click", () => this.showScreen("home"));

    // Defeat
    this.$("btn-def-revive").addEventListener("click", () => {
      this.portalBridge.requestRewardedAd("revive_squad", () => {
        if (this.sim.useRevive()) {
          this.showScreen("hud");
        }
      });
    });
    this.$("btn-def-retry").addEventListener("click", () => {
      if (this.sim.runMode === "endless") this.sim.startEndlessRun();
      else this.sim.startCampaignStage(this.sim.stageDef.stageNumber);
      this.showScreen("hud");
    });
    this.$("btn-def-armory").addEventListener("click", () => {
      this.selectedWeaponId = this.saveService.data.equippedWeaponId;
      this.showScreen("armory");
    });
    this.$("btn-def-home").addEventListener("click", () => this.showScreen("home"));

    // Settings
    this.$("set-sfx").addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      this.saveService.data.settings.sfxVolume = v;
      this.audio.setSettings({ sfxVolume: v });
      this.saveService.save();
    });
    this.$("set-music").addEventListener("input", (e) => {
      const v = parseFloat(e.target.value);
      this.saveService.data.settings.musicVolume = v;
      this.audio.setSettings({ musicVolume: v });
      this.saveService.save();
    });
    this.$("set-sens").addEventListener("input", (e) => {
      this.saveService.data.settings.sensitivity = parseFloat(e.target.value);
      this.saveService.save();
    });
    this.$("set-shake").addEventListener("click", () => {
      const s = this.saveService.data.settings;
      s.screenShake = !s.screenShake;
      this.saveService.save();
      this.onShakeChanged?.(s.screenShake);
      this.renderSettings();
    });
    this.$("set-quality").addEventListener("click", () => {
      const s = this.saveService.data.settings;
      s.highQuality = !s.highQuality;
      this.saveService.save();
      this.onQualityChanged?.(s.highQuality);
      this.renderSettings();
    });

    // Armory Action
    this.$("btn-arm-action").addEventListener("click", () => {
      const save = this.saveService.data;
      const id = this.selectedWeaponId;
      if (save.unlockedWeapons.includes(id)) {
        this.eco.equipWeapon(save, id);
      } else {
        const res = this.eco.unlockWeapon(save, id);
        if (res.ok) {
          this.audio.playArmoryUpgrade();
          this.achievements.sync(save);
        }
      }
      this.saveService.save();
      this.onArmoryWeaponChanged?.(id);
      this.renderArmory();
    });
  }

  showScreen(name) {
    this.activeScreen = name;
    const map = {
      home: "ui-home",
      hud: "ui-hud",
      stages: "ui-stages",
      armory: "ui-armory",
      achievements: "ui-achievements",
      settings: "ui-settings",
      pause: "ui-pause",
      victory: "ui-victory",
      defeat: "ui-defeat",
    };
    for (const [k, elId] of Object.entries(map)) {
      const el = this.$(elId);
      if (el) el.classList.toggle("active", k === name);
    }

    if (name === "home") this.renderHome();
    if (name === "stages") this.renderStages();
    if (name === "armory") this.renderArmory();
    if (name === "achievements") this.renderAchievements();
    if (name === "settings") this.renderSettings();
    if (name === "hud") this.renderHud();

    this.onScreenChanged?.(name);
  }

  renderHome() {
    const save = this.saveService.data;
    this.$("hm-credits").textContent = save.credits;
    this.$("hm-cores").textContent = save.titanCores;
    this.$("btn-hm-play").textContent = `PLAY STAGE ${save.unlockedStage || 1}`;

    const setQuick = (id, type, label, curLvl) => {
      const btn = this.$(id);
      const cost = this.eco.calcUpgradeCost(type, curLvl + 1);
      btn.querySelector("b").textContent = `${label} L${curLvl}`;
      if (cost === null) {
        btn.querySelector("span").textContent = "MAX";
        btn.disabled = true;
      } else {
        btn.querySelector("span").textContent = `${cost}`;
        btn.disabled = save.credits < cost;
      }
    };
    setQuick("btn-q-squad", "startingSquad", "+SQUAD", save.startingSquadLevel);
    setQuick("btn-q-dmg", "damage", "DAMAGE", save.damageLevel);
    setQuick("btn-q-rate", "fireRate", "RATE", save.fireRateLevel);

    const endBtn = this.$("btn-hm-endless");
    endBtn.disabled = !save.endlessUnlocked;
    endBtn.textContent = save.endlessUnlocked
      ? `ENDLESS (W${save.endlessBestWave || 0})`
      : "\u{1F512} ENDLESS (Stage 5)";

    const anyWpn = this.data.weapons.some(
      (w) =>
        !save.unlockedWeapons.includes(w.id) &&
        save.credits >= w.unlockCredits &&
        save.titanCores >= (w.unlockCores || 0)
    );
    this.$("dot-armory").classList.toggle("visible", anyWpn);
    this.$("dot-ach").classList.toggle("visible", this.achievements.getUnclaimedCount(save) > 0);
  }

  renderStages() {
    const save = this.saveService.data;
    const tabs = this.$("zone-tabs");
    tabs.innerHTML = "";
    for (const z of this.data.zones) {
      const btn = document.createElement("button");
      btn.className = "zone-tab" + (z.zone === this.selectedZone ? " active" : "");
      btn.textContent = `Zone ${z.zone}`;
      btn.addEventListener("click", () => {
        this.selectedZone = z.zone;
        this.renderStages();
      });
      tabs.appendChild(btn);
    }

    const list = this.$("stages-list");
    list.innerHTML = "";
    const stages = this.data.stages.filter((s) => s.zone === this.selectedZone);
    for (const st of stages) {
      const unlocked = st.stageNumber <= (save.unlockedStage || 1);
      const boss = this.data.bossMap[st.bossId];
      const row = document.createElement("div");
      row.className = "list-item";
      row.innerHTML = `
        <div>
          <h3>Stage ${st.stageNumber}${st.isOverlord ? " • OVERLORD" : ""}</h3>
          <p>Boss: ${boss.name} • ${st.sections.length} Waves</p>
        </div>
      `;
      const btn = document.createElement("button");
      btn.className = "btn-sm";
      btn.disabled = !unlocked;
      btn.textContent = unlocked ? "PLAY" : "LOCKED";
      btn.addEventListener("click", () => {
        this.sim.startCampaignStage(st.stageNumber);
        this.showScreen("hud");
      });
      row.appendChild(btn);
      list.appendChild(row);
    }
  }

  renderArmory() {
    const save = this.saveService.data;
    const w = this.data.weaponMap[this.selectedWeaponId] || this.data.weaponMap["WPN-001"];
    const unlocked = save.unlockedWeapons.includes(w.id);

    this.$("arm-credits").textContent = save.credits;
    this.$("arm-cores").textContent = save.titanCores;
    this.$("arm-wpn-name").textContent = w.name;
    this.$("arm-wpn-trait").textContent = w.traitDesc;
    this.$("arm-bar-dmg").style.width = `${Math.min(100, Math.round(((w.baseDamage * w.pellets) / 45) * 100))}%`;
    this.$("arm-bar-rate").style.width = `${Math.min(100, Math.round((w.fireRate / 9.5) * 100))}%`;

    const btn = this.$("btn-arm-action");
    if (unlocked) {
      const isEq = save.equippedWeaponId === w.id;
      btn.textContent = isEq ? "EQUIPPED" : "EQUIP";
      btn.disabled = isEq;
    } else {
      btn.textContent = w.unlockCores > 0 ? `UNLOCK ${w.unlockCredits}+${w.unlockCores}◆` : `UNLOCK ${w.unlockCredits}`;
      btn.disabled = save.credits < w.unlockCredits || save.titanCores < (w.unlockCores || 0);
    }

    const strip = this.$("arm-wpn-strip");
    strip.innerHTML = "";
    for (const wp of this.data.weapons) {
      const own = save.unlockedWeapons.includes(wp.id);
      const chip = document.createElement("button");
      chip.className = "wpn-chip" + (wp.id === w.id ? " selected" : "");
      chip.textContent = own ? wp.name.split(" ")[0] : `🔒 ${wp.name.split(" ")[0]}`;
      chip.addEventListener("click", () => {
        this.selectedWeaponId = wp.id;
        this.onArmoryWeaponChanged?.(wp.id);
        this.renderArmory();
      });
      strip.appendChild(chip);
    }
    this.onArmoryWeaponChanged?.(w.id);
  }

  renderAchievements() {
    const save = this.saveService.data;
    this.achievements.sync(save);
    const list = this.$("ach-list");
    list.innerHTML = "";
    for (const a of this.data.achievements) {
      const st = save.achievements[a.id] || { progress: 0, unlocked: false, claimed: false };
      const rew = a.rewardCores > 0 ? `${a.rewardCredits} Credits + ${a.rewardCores} Cores` : `${a.rewardCredits} Credits`;
      const row = document.createElement("div");
      row.className = "list-item";
      row.innerHTML = `
        <div>
          <h3>${a.title} (${st.progress}/${a.target})</h3>
          <p>${a.description} • ${rew}</p>
        </div>
      `;
      const btn = document.createElement("button");
      btn.className = "btn-sm";
      if (st.claimed) {
        btn.textContent = "CLAIMED";
        btn.disabled = true;
        btn.classList.add("sec");
      } else if (st.unlocked) {
        btn.textContent = "CLAIM";
        btn.addEventListener("click", () => {
          const res = this.achievements.claim(save, a.id);
          if (res.ok) {
            this.audio.playArmoryUpgrade();
            this.saveService.save();
            this.renderAchievements();
          }
        });
      } else {
        btn.textContent = "LOCKED";
        btn.disabled = true;
        btn.classList.add("sec");
      }
      row.appendChild(btn);
      list.appendChild(row);
    }
  }

  renderSettings() {
    const s = this.saveService.data.settings;
    this.$("set-sfx").value = s.sfxVolume;
    this.$("set-music").value = s.musicVolume;
    this.$("set-sens").value = s.sensitivity;
    this.$("set-shake").textContent = s.screenShake ? "ON" : "OFF";
    this.$("set-quality").textContent = s.highQuality ? "HIGH" : "LITE";
  }

  renderHud() {
    const st = this.sim.stageDef;
    if (!st) return;
    const totalSec = Math.max(1, (st.sections || []).length);
    this.$("hud-stage-label").textContent =
      this.sim.runMode === "endless"
        ? `WAVE ${this.sim.endlessWave} • SCORE ${this.sim.endlessScore}`
        : `STAGE ${st.stageNumber}/20 • WAVE ${Math.min(this.sim.sectionIndex, totalSec)}/${totalSec}`;
    this.$("hud-credits").textContent = this.saveService.data.credits;

    const pct = this.sim.boss ? 100 : Math.min(100, Math.round((this.sim.sectionIndex / totalSec) * 100));
    this.$("hud-wave-fill").style.width = `${pct}%`;

    const bossWrap = this.$("hud-boss-wrap");
    const warn = this.$("hud-warn-banner");
    if (this.sim.phase === StagePhase.BossWarning) {
      bossWrap.classList.add("visible");
      const bDef = this.data.bossMap[st.bossId];
      this.$("hud-boss-name").textContent = bDef.name;
      this.$("hud-boss-fill").style.width = "100%";
      warn.textContent = "GIANT TITAN APPROACHING!";
      warn.classList.add("visible");
    } else if (this.sim.boss && this.sim.boss.alive) {
      bossWrap.classList.add("visible");
      this.$("hud-boss-name").textContent = `${this.sim.boss.def.name} (${Math.ceil(this.sim.boss.hp)} HP)`;
      this.$("hud-boss-fill").style.width = `${Math.max(0, (this.sim.boss.hp / this.sim.boss.maxHp) * 100)}%`;
      const hazardWarn = this.sim.boss.hazardState === "TelegraphHazard";
      warn.textContent = "SLAM HAZARD — DODGE LANE!";
      warn.classList.toggle("visible", hazardWarn);
    } else {
      bossWrap.classList.remove("visible");
      warn.classList.remove("visible");
    }

    const gEl = this.$("buff-gatling");
    gEl.classList.toggle("visible", this.sim.gatlingTimer > 0);
    gEl.textContent = `GATLING ${this.sim.gatlingTimer.toFixed(1)}s`;

    const sEl = this.$("buff-spread");
    sEl.classList.toggle("visible", this.sim.spreadTimer > 0);
    sEl.textContent = `SPREAD ${this.sim.spreadTimer.toFixed(1)}s`;

    const shEl = this.$("buff-shield");
    shEl.classList.toggle("visible", this.sim.shieldTimer > 0 && this.sim.shieldStacks > 0);
    shEl.textContent = `SHIELD (${this.sim.shieldStacks})`;
  }

  showVictoryOverlay(evt) {
    this.$("vic-title").textContent = evt.isOverlord ? "OVERLORD TITAN VANQUISHED!" : "STAGE CLEARED!";
    const coreTxt = evt.clearCores > 0 ? ` + ${evt.clearCores} Titan Cores!` : "";
    this.$("vic-rewards").textContent = `+${this.sim.runCredits} Credits${coreTxt}`;
    this.$("btn-vic-double").style.display = this.sim.bountyDoubled ? "none" : "block";
    this.$("btn-vic-next").textContent =
      this.sim.runMode === "endless"
        ? `NEXT WAVE (${this.sim.endlessWave + 1})`
        : this.sim.stageDef.stageNumber < 20
        ? `STAGE ${this.sim.stageDef.stageNumber + 1}`
        : "CAMPAIGN COMPLETE";
    this.showScreen("victory");
  }

  showDefeatOverlay(evt) {
    this.$("def-summary").textContent =
      this.sim.runMode === "endless"
        ? `Wave ${this.sim.endlessWave} • Score ${this.sim.endlessScore} • Credits kept: ${evt.creditsEarned}`
        : `Stage ${this.sim.stageDef.stageNumber}/20 • Credits kept: ${evt.creditsEarned}`;
    this.$("btn-def-revive").style.display = evt.canRevive ? "block" : "none";
    this.showScreen("defeat");
  }

  showAchievementToast(ach) {
    const t = this.$("ach-toast");
    t.textContent = `Achievement Unlocked: ${ach.title}! Claim in Achievements`;
    t.classList.add("show");
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t.classList.remove("show"), 2200);
  }
}
