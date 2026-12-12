import { BossPhase } from "../../core/simulation/BossController.mjs";
import { RunPhase } from "../../core/simulation/GameSimulation.mjs";

/**
 * Coordinates all DOM overlays UI-001 through UI-009 (`DOC-008`).
 */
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
    onSelectedForgeBladeChanged,
    onForgeDragDelta,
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
    this.onSelectedForgeBladeChanged = onSelectedForgeBladeChanged;
    this.onForgeDragDelta = onForgeDragDelta;
    this.onQualityChanged = onQualityChanged;
    this.onShakeChanged = onShakeChanged;

    this.selectedForgeBladeId = saveService.data.equippedBladeId || "BLADE-001";
    this.activeScreen = "menu";
    this.returnFromSettings = "menu";
    this.toastTimer = null;

    this.$ = (id) => document.getElementById(id);
    this._bindEvents();
  }

  _bindEvents() {
    const unlockAudio = () => this.audio.unlock();

    this.$("btn-mm-play").addEventListener("click", () => {
      unlockAudio();
      this.startCampaignChapter(this.saveService.data.unlockedChapter || 1);
    });
    this.$("btn-mm-chapters").addEventListener("click", () => {
      unlockAudio();
      this.showScreen("chapters");
    });
    this.$("btn-mm-forge").addEventListener("click", () => {
      unlockAudio();
      this.selectedForgeBladeId = this.saveService.data.equippedBladeId;
      this.showScreen("forge");
    });
    this.$("btn-mm-endless").addEventListener("click", () => {
      unlockAudio();
      if (!this.saveService.data.endlessUnlocked) return;
      this.sim.startEndlessRun();
      this.showScreen("hud");
    });
    this.$("btn-mm-achievements").addEventListener("click", () => {
      unlockAudio();
      this.showScreen("achievements");
    });
    this.$("btn-mm-settings").addEventListener("click", () => {
      unlockAudio();
      this.returnFromSettings = "menu";
      this.showScreen("settings");
    });
    this.$("btn-mm-fullscreen").addEventListener("click", () => {
      unlockAudio();
      this.portalBridge.toggleFullscreen(this.$("portrait-stage"));
    });

    this.$("btn-chap-close").addEventListener("click", () => this.showScreen("menu"));
    this.$("btn-forge-close").addEventListener("click", () => this.showScreen("menu"));
    this.$("btn-ach-close").addEventListener("click", () => this.showScreen("menu"));
    this.$("btn-set-close").addEventListener("click", () => {
      this.showScreen(this.returnFromSettings === "pause" ? "pause" : "menu");
    });

    // HUD controls
    this.$("btn-hud-mute").addEventListener("click", () => {
      unlockAudio();
      this.audio.setMuted(!this.audio.muted);
      this.$("btn-hud-mute").textContent = this.audio.muted ? "\u{1F507}" : "\u{1F50A}";
    });
    this.$("btn-hud-pause").addEventListener("click", () => {
      this.sim.setPaused(true);
      this.showScreen("pause");
    });

    // Pause modal
    this.$("btn-pause-resume").addEventListener("click", () => {
      this.sim.setPaused(false);
      this.showScreen("hud");
    });
    this.$("btn-pause-restart").addEventListener("click", () => {
      if (this.sim.runMode === "endless") this.sim.startEndlessRun();
      else this.sim.startCampaignChapter(this.sim.currentChapter);
      this.showScreen("hud");
    });
    this.$("btn-pause-settings").addEventListener("click", () => {
      this.returnFromSettings = "pause";
      this.showScreen("settings");
    });
    this.$("btn-pause-menu").addEventListener("click", () => {
      this.sim.setPaused(false);
      this.showScreen("menu");
    });

    // Stage Clear / Victory modal
    this.$("btn-clr-next").addEventListener("click", () => {
      if (this.sim.runMode === "campaign" && this.sim.phase === RunPhase.Victory && this.sim.currentChapter >= 5) {
        this.showScreen("menu");
        return;
      }
      this.sim.advanceToNextStage();
      this.showScreen("hud");
    });
    this.$("btn-clr-double").addEventListener("click", () => {
      this.portalBridge.requestRewardedAd("double_boss_bounty", () => {
        const bonus = this.sim.applyDoubleBossBounty();
        if (bonus > 0) {
          this.portalBridge.syncCoins(bonus);
          this.$("btn-clr-double").style.display = "none";
          this.$("clr-rewards").textContent = `+${this.sim.runDinars} Dinars (2x Bounty!)`;
        }
      });
    });
    this.$("btn-clr-forge").addEventListener("click", () => {
      this.selectedForgeBladeId = this.saveService.data.equippedBladeId;
      this.showScreen("forge");
    });
    this.$("btn-clr-menu").addEventListener("click", () => this.showScreen("menu"));

    // Defeat modal
    this.$("btn-def-revive").addEventListener("click", () => {
      this.portalBridge.requestRewardedAd("second_wind_revive", () => {
        if (this.sim.useSecondWindRevive()) {
          this.showScreen("hud");
        }
      });
    });
    this.$("btn-def-retry").addEventListener("click", () => {
      if (this.sim.runMode === "endless") this.sim.startEndlessRun();
      else this.sim.startCampaignChapter(this.sim.currentChapter);
      this.showScreen("hud");
    });
    this.$("btn-def-forge").addEventListener("click", () => {
      this.selectedForgeBladeId = this.saveService.data.equippedBladeId;
      this.showScreen("forge");
    });
    this.$("btn-def-menu").addEventListener("click", () => this.showScreen("menu"));

    // Settings controls
    this.$("set-sfx").addEventListener("input", (e) => {
      const val = parseFloat(e.target.value);
      this.saveService.data.settings.sfxVolume = val;
      this.audio.setSettings({ sfxVolume: val });
      this.saveService.save();
    });
    this.$("set-music").addEventListener("input", (e) => {
      const val = parseFloat(e.target.value);
      this.saveService.data.settings.musicVolume = val;
      this.audio.setSettings({ musicVolume: val });
      this.saveService.save();
    });
    this.$("set-invert").addEventListener("click", () => {
      const s = this.saveService.data.settings;
      s.invertCurveDrag = !s.invertCurveDrag;
      this.saveService.save();
      this.renderSettings();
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

    // Forge actions
    this.$("btn-fg-action").addEventListener("click", () => {
      const save = this.saveService.data;
      const id = this.selectedForgeBladeId;
      if (save.blades[id]?.unlocked) {
        this.eco.equipBlade(save, id);
      } else {
        const res = this.eco.unlockBlade(save, id);
        if (res.ok) {
          this.eco.equipBlade(save, id);
          this.achievements.sync(save);
        }
      }
      this.saveService.save();
      this.onSelectedForgeBladeChanged?.(id);
      this.renderForge();
    });
    this.$("btn-fg-upgrade").addEventListener("click", () => {
      const save = this.saveService.data;
      const res = this.eco.upgradeBlade(save, this.selectedForgeBladeId);
      if (res.ok) {
        this.audio.playGemChime();
        this.saveService.save();
        this.renderForge();
      }
    });

    // Forge 3D turntable drag-to-spin
    let fgDragging = false;
    let fgLastX = 0;
    const zone = this.$("forge-turntable-zone");
    zone.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      fgDragging = true;
      fgLastX = e.clientX;
    });
    window.addEventListener("pointermove", (e) => {
      if (!fgDragging) return;
      const dx = e.clientX - fgLastX;
      fgLastX = e.clientX;
      this.onForgeDragDelta?.(dx);
    });
    window.addEventListener("pointerup", () => {
      fgDragging = false;
    });
  }

  startCampaignChapter(chapter) {
    this.sim.startCampaignChapter(chapter);
    this.showScreen("hud");
  }

  showScreen(name) {
    this.activeScreen = name;
    const map = {
      menu: "ui-main-menu",
      hud: "ui-hud",
      chapters: "ui-chapters",
      forge: "ui-forge",
      achievements: "ui-achievements",
      settings: "ui-settings",
      pause: "ui-pause",
      clear: "ui-clear",
      defeat: "ui-defeat",
    };
    for (const [k, elId] of Object.entries(map)) {
      const el = this.$(elId);
      if (el) el.classList.toggle("active", k === name);
    }

    if (name === "menu") this.renderMainMenu();
    if (name === "chapters") this.renderChapters();
    if (name === "forge") this.renderForge();
    if (name === "achievements") this.renderAchievements();
    if (name === "settings") this.renderSettings();
    if (name === "hud") this.renderHud();

    this.onScreenChanged?.(name);
  }

  renderMainMenu() {
    const save = this.saveService.data;
    this.$("mm-dinars").textContent = save.dinars;
    this.$("mm-shards").textContent = save.emberShards;
    this.$("mm-grand-crest").classList.toggle("visible", Boolean(save.grandMasterEmblem));

    const eq = this.sim.getEquippedBlade();
    this.$("mm-equipped-label").textContent = `Equipped: ${eq.def.name} (L${eq.level})`;

    const ch = save.unlockedChapter || 1;
    this.$("btn-mm-play").textContent = `PLAY CHAPTER ${ch}`;

    const endlessBtn = this.$("btn-mm-endless");
    endlessBtn.disabled = !save.endlessUnlocked;
    endlessBtn.textContent = save.endlessUnlocked
      ? `ENDLESS (W${save.endlessBestWave || 0})`
      : "\u{1F512} ENDLESS (Ch.1)";

    const anyUpgrade = Object.keys(this.data.bladeMap).some(
      (id) => this.eco.canUnlockBlade(save, id) || this.eco.canUpgradeBlade(save, id)
    );
    this.$("dot-forge").classList.toggle("visible", anyUpgrade);
    this.$("dot-ach").classList.toggle("visible", this.achievements.getUnclaimedCount(save) > 0);
  }

  renderChapters() {
    const save = this.saveService.data;
    const list = this.$("chapters-list");
    list.innerHTML = "";
    for (const ch of this.data.chapters) {
      const boss = this.data.bossMap[ch.bossId];
      const unlocked = ch.chapter <= (save.unlockedChapter || 1);
      const stars = save.chapterStars?.[String(ch.chapter)] || 0;
      const starTxt = unlocked ? `${"★".repeat(stars)}${"☆".repeat(3 - stars)}` : "Locked";

      const row = document.createElement("div");
      row.className = "list-item";
      row.innerHTML = `
        <div>
          <h3>Ch. ${ch.chapter}: ${ch.name}</h3>
          <p>Boss: ${boss.name} • ${starTxt}</p>
        </div>
      `;
      const btn = document.createElement("button");
      btn.className = "btn-sm";
      btn.disabled = !unlocked;
      btn.textContent = unlocked ? "PLAY" : `Clear Ch.${ch.chapter - 1}`;
      btn.addEventListener("click", () => this.startCampaignChapter(ch.chapter));
      row.appendChild(btn);
      list.appendChild(row);
    }
  }

  renderForge() {
    const save = this.saveService.data;
    const def = this.data.bladeMap[this.selectedForgeBladeId] || this.data.bladeMap["BLADE-001"];
    const state = save.blades[def.id];
    const unlocked = Boolean(state?.unlocked);
    const level = state?.level || 1;

    this.$("fg-dinars").textContent = save.dinars;
    this.$("fg-shards").textContent = save.emberShards;
    this.$("fg-blade-name").textContent = def.name;
    this.$("fg-blade-meta").textContent = `${def.origin} • ${def.archetype} • ${unlocked ? `Level ${level}/5` : "Locked"}`;
    this.$("fg-trait-desc").textContent = `${def.traitName}: ${def.traitDesc}`;

    this.$("fg-bar-speed").style.width = `${Math.round((def.speedMult / 1.3) * 100)}%`;
    this.$("fg-bar-curve").style.width = `${Math.round((def.curveMult / 1.4) * 100)}%`;
    this.$("fg-bar-width").style.width = `${Math.round((def.widthMult / 1.2) * 100)}%`;

    const actBtn = this.$("btn-fg-action");
    const upgBtn = this.$("btn-fg-upgrade");

    if (unlocked) {
      const isEq = save.equippedBladeId === def.id;
      actBtn.textContent = isEq ? "EQUIPPED" : "EQUIP";
      actBtn.disabled = isEq;

      if (level >= 5) {
        upgBtn.textContent = "MAX L5";
        upgBtn.disabled = true;
      } else {
        const cost = this.eco.calcUpgradeCost(def, level + 1);
        upgBtn.textContent = cost.shards > 0 ? `UPG ${cost.dinars}+${cost.shards}🔥` : `UPG ${cost.dinars}`;
        upgBtn.disabled = !this.eco.canUpgradeBlade(save, def.id);
      }
      upgBtn.style.display = "inline-block";
    } else {
      actBtn.textContent = def.unlockShards > 0 ? `UNLOCK ${def.unlockDinars}+${def.unlockShards}🔥` : `UNLOCK ${def.unlockDinars}`;
      actBtn.disabled = !this.eco.canUnlockBlade(save, def.id);
      upgBtn.style.display = "none";
    }

    const strip = this.$("fg-blade-strip");
    strip.innerHTML = "";
    for (const b of this.data.blades) {
      const owned = Boolean(save.blades[b.id]?.unlocked);
      const chip = document.createElement("button");
      chip.className = "blade-chip";
      if (b.id === def.id) chip.classList.add("selected");
      if (b.id === save.equippedBladeId) chip.classList.add("equipped");
      chip.textContent = owned ? b.name.split(" ")[0] : `🔒 ${b.name.split(" ")[0]}`;
      chip.addEventListener("click", () => {
        this.selectedForgeBladeId = b.id;
        this.onSelectedForgeBladeChanged?.(b.id);
        this.renderForge();
      });
      strip.appendChild(chip);
    }

    this.onSelectedForgeBladeChanged?.(def.id);
  }

  renderAchievements() {
    const save = this.saveService.data;
    this.achievements.sync(save);
    const list = this.$("ach-list");
    list.innerHTML = "";
    for (const a of this.data.achievements) {
      const st = save.achievements[a.id] || { progress: 0, unlocked: false, claimed: false };
      const rewardStr = a.rewardShards > 0 ? `${a.rewardDinars} Dinars + ${a.rewardShards}🔥` : `${a.rewardDinars} Dinars`;
      const row = document.createElement("div");
      row.className = "list-item";
      row.innerHTML = `
        <div>
          <h3>${a.title} (${st.progress}/${a.target})</h3>
          <p>${a.description} • Reward: ${rewardStr}</p>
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
            this.audio.playGemChime();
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
    this.$("set-invert").textContent = s.invertCurveDrag ? "ON" : "OFF";
    this.$("set-shake").textContent = s.screenShake ? "ON" : "OFF";
    this.$("set-quality").textContent = s.highQuality ? "HIGH" : "LITE";
  }

  renderHud() {
    const st = this.sim.stageDef;
    if (!st) return;

    this.$("hud-stage-label").textContent =
      this.sim.runMode === "endless"
        ? `WAVE ${this.sim.endlessWave} • SCORE ${this.sim.endlessScore}`
        : `CH ${st.chapter} • STAGE ${st.stageInChapter}/5`;
    this.$("hud-dinars").textContent = this.saveService.data.dinars;

    const seals = this.$("hud-seals").children;
    for (let i = 0; i < seals.length; i++) {
      seals[i].classList.toggle("lost", i >= this.sim.sealsRemaining);
    }

    const bossWrap = this.$("hud-boss-wrap");
    if (this.sim.bossController) {
      bossWrap.classList.add("visible");
      this.$("hud-boss-name").textContent = this.sim.bossController.bossDef.name;
      const pct = Math.max(0, (this.sim.shield.targetHp / this.sim.shield.maxHp) * 100);
      this.$("hud-boss-fill").style.width = `${pct}%`;
      const warn =
        this.sim.bossController.phase === BossPhase.ParryTelegraph ||
        this.sim.bossController.phase === BossPhase.ActiveParrySweep;
      this.$("hud-parry-banner").classList.toggle("visible", warn);
    } else {
      bossWrap.classList.remove("visible");
    }

    const ring = this.$("hud-ember-ring");
    ring.textContent = this.sim.isEmberArmed ? "FIRE!" : `${this.sim.emberCharge}/${this.sim.emberMax}`;
    ring.classList.toggle("armed", this.sim.isEmberArmed);

    const stack = this.$("hud-quiver-stack");
    const qCount = this.sim.quiverRemaining;
    if (stack.childElementCount !== qCount) {
      stack.innerHTML = "";
      const visiblePips = Math.min(14, qCount);
      for (let i = 0; i < visiblePips; i++) {
        const pip = document.createElement("div");
        pip.className = "quiver-pip";
        stack.appendChild(pip);
      }
    }
    this.$("hud-quiver-count").textContent = `${qCount}`;

    const showTip = st.id === "LVL-001" || st.id === "LVL-003" || Boolean(st.bossId);
    this.$("hud-tip").classList.toggle("visible", showTip);
    if (st.id === "LVL-003") {
      this.$("hud-tip").textContent = "Drag down + sideways to curve around Iron Armor!";
    } else if (this.sim.bossController) {
      this.$("hud-tip").textContent = this.sim.bossController.bossDef.weaknessHint;
    } else {
      this.$("hud-tip").textContent = "Tap to throw straight • Drag to curve!";
    }
  }

  showStageClearOverlay(evt) {
    const isBoss = evt.isBoss;
    this.$("clr-title").textContent = isBoss ? "CHAMPION VANQUISHED!" : "SHIELD SHATTERED!";
    const starsEl = this.$("clr-stars");
    starsEl.style.display = evt.isChapterClear ? "block" : "none";
    starsEl.textContent = `${"★".repeat(evt.stars)}${"☆".repeat(3 - evt.stars)}`;
    const shardText = evt.clearShards > 0 ? ` + ${evt.clearShards} Ember Shard!` : "";
    this.$("clr-rewards").textContent = `+${evt.clearDinars} Dinars${shardText}`;

    const dblBtn = this.$("btn-clr-double");
    dblBtn.style.display = isBoss && !this.sim.bountyDoubled ? "block" : "none";

    const nextBtn = this.$("btn-clr-next");
    if (this.sim.runMode === "endless") {
      nextBtn.textContent = `NEXT WAVE (${this.sim.endlessWave + 1})`;
    } else if (evt.isChapterClear) {
      nextBtn.textContent = this.sim.currentChapter < 5 ? `CHAPTER ${this.sim.currentChapter + 1}` : "FINISH CAMPAIGN";
    } else {
      nextBtn.textContent = "NEXT STAGE";
    }
    this.showScreen("clear");
  }

  showDefeatOverlay(evt) {
    this.$("def-summary").textContent =
      this.sim.runMode === "endless"
        ? `Wave ${this.sim.endlessWave} • Score ${this.sim.endlessScore} • Dinars kept: ${evt.dinarsEarnedSoFar}`
        : `Stage ${this.sim.stageDef.stageInChapter}/5 • Dinars kept: ${evt.dinarsEarnedSoFar}`;
    this.$("btn-def-revive").style.display = evt.canRevive ? "block" : "none";
    this.showScreen("defeat");
  }

  spawnFloatingPopup(text, topPct = 42, color = "#f2b63d") {
    const el = document.createElement("div");
    el.className = "float-popup";
    el.style.top = `${topPct}%`;
    el.style.color = color;
    el.textContent = text;
    this.$("popup-layer").appendChild(el);
    window.setTimeout(() => el.remove(), 950);
  }

  flashRedVignette() {
    const v = this.$("red-vignette");
    v.classList.add("flash");
    window.setTimeout(() => v.classList.remove("flash"), 220);
  }

  showAchievementToast(ach) {
    const toast = this.$("ach-toast");
    toast.textContent = `Achievement Unlocked: ${ach.title}! Claim +${ach.rewardDinars || 0} Dinars in Achievements`;
    toast.classList.add("show");
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => toast.classList.remove("show"), 2200);
  }
}
