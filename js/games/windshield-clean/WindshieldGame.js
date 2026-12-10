import {
  PALETTE,
  drawPieEye,
  drawComicStarburst,
  drawCartoonPanel,
  roundRectPath,
  drawAnnouncerBanner,
  drawFilmOverlay,
} from "../../engine/retro-fx.js";

// Windshield glass inner bounding area on the 1120x680 canvas
const GLASS = {
  x: 64,
  y: 56,
  w: 992,
  h: 458,
  horizonY: 222,
};

// Low-res offscreen stain mask dimensions (fast pixel-accurate wiping & visibility math!)
const MASK_W = 248;
const MASK_H = 116;

// Coverage threshold where windshield visibility reaches 0% (Game Over)
const FULL_BLOCK_THRESHOLD = 0.78;

// Destroy 10 rival cars to summon the Final Boss: Giant Gravel Truck (1000 HP)!
const TARGET_CARS_TO_BOSS = 10;
const BOSS_MAX_HP = 1000;
const BOSS_MIN_Y = 266; // Farther up the highway (smaller perspective target!)
const BOSS_MAX_Y = 398; // Looming close to your windshield!
const CLOUD_MAX_ENERGY = 50; // 50 hits required to trigger automatic rain wash!
const RAIN_DURATION = 6.5; // seconds of automatic rain windshield wash!
const BASE_FIRE_RATE = 1; // Starts at 1 shot/sec while holding left button!
const MAX_FIRE_RATE = 12; // Caps at 12 shots/sec!
const FIRE_RATE_STEP = 1; // Each water-balloon drop adds +1 shot/sec up to 12/s MAX!

const ITEM_CONFIGS = {
  water: {
    name: "水球",
    layer: "water",
    color: "#4FA8F5",
    highlight: "#C2E6FF",
    splatColor: "rgba(82, 174, 248, 0.80)",
    splatEdge: "rgba(42, 118, 194, 0.90)",
    baseRadius: 56,
    smashPoints: 100,
    emoji: "💧",
  },
  egg: {
    name: "雞蛋",
    layer: "paint",
    color: "#F7E5C2",
    highlight: "#FFFDF7",
    splatColor: "rgba(252, 246, 224, 0.92)",
    yolkColor: "#F6B412",
    baseRadius: 54,
    smashPoints: 120,
    emoji: "🥚",
  },
  red: {
    name: "紅色水球",
    layer: "paint",
    color: "#E03A32",
    highlight: "#FF9F9A",
    splatColor: "rgba(218, 46, 42, 0.92)",
    splatEdge: "rgba(148, 22, 20, 0.95)",
    baseRadius: 58,
    smashPoints: 130,
    emoji: "🔴",
  },
  ink: {
    name: "墨汁水球",
    layer: "ink",
    color: "#221C29",
    highlight: "#6C5D85",
    splatColor: "rgba(22, 17, 28, 0.97)",
    splatEdge: "rgba(48, 35, 64, 0.95)",
    baseRadius: 62,
    smashPoints: 160,
    emoji: "🖤",
  },
  betel: {
    name: "巨大檳榔渣",
    layer: "paint",
    color: "#B51A16",
    highlight: "#FF6A5E",
    splatColor: "rgba(176, 20, 18, 0.95)",
    splatEdge: "rgba(112, 12, 10, 0.98)",
    baseRadius: 88,
    smashPoints: 300,
    emoji: "🩸",
  },
};

export class WindshieldGame {
  constructor({ canvas, trackball, audio, overlayEl, getSettings, onHighScore }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.w = canvas.width;
    this.h = canvas.height;
    this.trackball = trackball;
    this.audio = audio;
    this.overlayEl = overlayEl;
    this.getSettings = getSettings;
    this.onHighScore = onHighScore;

    this.state = "menu"; // 'menu' | 'intro' | 'playing' | 'paused' | 'gameover'
    this.time = 0;
    this.elapsedTime = 0;
    this.introTimer = 0;
    this.roadScroll = 0;

    // Gameplay stats
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.smashedCount = 0;
    this.missedCount = 0;
    this.cleanBonuses = 0;
    this.carsDestroyed = 0;
    this.rainTriggered = 0;
    this.visibility = 100; // 100% = crystal clear, 0% = completely blocked -> Game Over!
    this.rawBlocked = 0;
    this.wasDirty = false;
    this.scrubAccum = 0;

    // Rival cars driving ahead of us (10-20 HP each) + Final Boss Giant Gravel Truck (100 HP!)
    this.rivals = [];
    this.boss = null;
    this.bossIntroTimer = 0;
    this.bossDefeated = false;
    this.projectiles = [];
    this.spawnTimer = 1.6;
    this.drips = [];
    this.particles = [];
    this.floatTexts = [];
    this.shotTracers = [];
    this.powerUps = []; // Rapid-fire speed-up items dropped by destroyed cars!
    this.fireRate = BASE_FIRE_RATE; // 1.0 -> max 10.0 shots/sec
    this.autoFireTimer = 0;

    // Random Storm Cloud + Rain Auto-Clean system!
    this.stormCloud = null;
    this.cloudSpawnTimer = 8.5;
    this.rainTimer = 0;
    this.rainDrops = [];
    this.rainCleanAccum = 0;

    // Roadside racing scenery
    this.roadProps = [];
    this._initRoadProps();

    // Offscreen 3-layer stain masks for differentiated wipe toughness!
    this.waterLayer = this._createStainLayer();
    this.paintLayer = this._createStainLayer();
    this.inkLayer = this._createStainLayer();

    // Previous cursor position for smooth continuous squeegee wiping strokes
    this.prevCursorX = this.w * 0.5;
    this.prevCursorY = this.h * 0.4;
    this.squeegeeAngle = 0;
    this.isScrubbing = false;
    this.visibilityCheckTimer = 0;

    // Screen shake & jukebox toast
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.trackBannerText = "";
    this.trackBannerTimer = 0;
    this.diceSway = 0;

    this._unsubTrackChange = this.audio.onTrackChange((track) => {
      if (this.state === "playing" || this.state === "intro") {
        this.trackBannerText = `🏁 賽車配樂：${track.title}`;
        this.trackBannerTimer = 2.8;
      }
    });

    this._unsubLeftDown = this.trackball.onLeftDown((snap) => {
      if (this.state === "playing") {
        this._handleSmashClick(snap);
      }
    });

    this._rafId = null;
    this._lastTs = 0;
    this._running = false;
  }

  _createStainLayer() {
    const c = document.createElement("canvas");
    c.width = MASK_W;
    c.height = MASK_H;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    return { canvas: c, ctx };
  }

  _clearAllStains() {
    this.waterLayer.ctx.clearRect(0, 0, MASK_W, MASK_H);
    this.paintLayer.ctx.clearRect(0, 0, MASK_W, MASK_H);
    this.inkLayer.ctx.clearRect(0, 0, MASK_W, MASK_H);
    this.drips = [];
    this.visibility = 100;
    this.rawBlocked = 0;
    this.wasDirty = false;
  }

  _initRoadProps() {
    this.roadProps = [];
    const signs = ["GP-88", "TURBO!", "WASH!", "99 KM/H"];
    for (let i = 0; i < 8; i++) {
      const z = (i + 0.25) / 8;
      this.roadProps.push({
        side: -1,
        z,
        kind: i % 2 === 0 ? "tree" : "billboard",
        label: signs[i % signs.length],
      });
      this.roadProps.push({
        side: 1,
        z: z + 0.06,
        kind: i % 2 === 1 ? "tree" : "billboard",
        label: signs[(i + 2) % signs.length],
      });
    }
  }

  _initRivals() {
    this.rivals = [
      this._makeRival(0, "hotrod", PALETTE.red, this.w * 0.5, 318, true),
      this._makeRival(1, "coupe", "#6B4E9B", this.w * 0.34, 288, false),
      this._makeRival(2, "pickup", PALETTE.teal, this.w * 0.68, 274, false),
    ];
  }

  _rollRivalMaxHp(style) {
    // Independent rival car HP strictly in 10–20 range!
    if (style === "pickup") return 16 + Math.floor(Math.random() * 5); // 16–20
    if (style === "coupe") return 13 + Math.floor(Math.random() * 4);  // 13–16
    return 10 + Math.floor(Math.random() * 4);                         // 10–13
  }

  _makeRival(id, style, color, x, y, active) {
    const maxHp = this._rollRivalMaxHp(style);
    return {
      id,
      style,
      color,
      x,
      y,
      targetX: x + (id === 0 ? 110 : 0),
      vx: 0,
      moveTimer: 1.5 + id * 0.3,
      throwAnim: 0,
      active,
      hp: maxHp,
      maxHp,
      hitFlash: 0,
      smokeTimer: 0,
      respawnTimer: 0,
    };
  }

  start() {
    this._running = true;
    this._lastTs = performance.now();
    this._initRivals();
    this.showStartOverlay();
    const loop = (ts) => {
      if (!this._running) return;
      const dt = Math.min(0.05, Math.max(0.001, (ts - this._lastTs) / 1000));
      this._lastTs = ts;
      this.update(dt);
      this.render();
      this._rafId = requestAnimationFrame(loop);
    };
    this._rafId = requestAnimationFrame(loop);
  }

  destroy() {
    this._running = false;
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this._unsubLeftDown?.();
    this._unsubTrackChange?.();
    this.audio.stopMusic();
    this.overlayEl.classList.add("hidden");
    this.overlayEl.innerHTML = "";
  }

  togglePause() {
    if (this.state === "playing") {
      this.state = "paused";
      this.audio.stopMusic();
      this.trackball.exitPointerLock();
      this._showPauseOverlay();
    } else if (this.state === "paused") {
      this.state = "playing";
      this.overlayEl.classList.add("hidden");
      this.audio.startRacingMusic();
    }
  }

  showHelpOverlay() {
    const wasPlaying = this.state === "playing";
    if (wasPlaying) {
      this.state = "paused";
      this.audio.stopMusic();
      this.trackball.exitPointerLock();
    }
    this.overlayEl.classList.remove("hidden");
    this.overlayEl.innerHTML = `
      <div class="overlay-card">
        <span class="overlay-kicker">操作指南</span>
        <h2 class="overlay-title">怎麼玩《擋風玻璃清潔》？</h2>
        <p class="overlay-sub">左鍵擊碎來襲暗器 ＋ 移動滑鼠狂刷玻璃，維持清晰視線！</p>
        <div class="rules-grid">
          <div class="rule-box">
            <strong>🖱️ 左鍵連射＆射速升級（1 → 12 發/秒）</strong>
            <p>按住左鍵一開始為 <strong>1 秒 1 發</strong>；擊碎<strong>水球</strong>時會隨機掉落 <strong>⚡ 射速UP</strong> 道具，移動滑鼠吃掉即可升級，最高 <strong>每秒 12 發</strong>！</p>
          </div>
          <div class="rule-box">
            <strong>🚛 10 台後迎戰大頭目：巨型砂石車</strong>
            <p>累計消滅 <strong>10 台搗蛋車</strong>後，血量高達 <strong>1000 發</strong>的巨型砂石車登場！它會丟巨型水球與<strong>巨大檳榔渣（命中直接紅一半玻璃！）</strong>，打爆大頭目才能通關！</p>
          </div>
          <div class="rule-box">
            <strong>⛈️ 烏雲集雨 ＋ 滑鼠手動狂刷</strong>
            <p>連射天空隨機出現的烏雲滿 <strong>50 發</strong>可召喚下雨自動洗車，平時則用 <strong>滑鼠</strong> 來回滑動刷除污漬！</p>
          </div>
          <div class="rule-box">
            <strong>⚠️ 勝負條件</strong>
            <p><strong>勝利</strong>：消滅 10 台車並打爆 1000 血巨型砂石車！<br/><strong>失敗</strong>：整片擋風玻璃視線被完全遮擋（降至 0%）。</p>
          </div>
        </div>
        <div class="mode-row">
          <button id="ov-close-help" class="retro-btn yellow" type="button">
            ${wasPlaying ? "▶ 繼續飆車清潔！" : "✔ 我懂了！"}
          </button>
        </div>
      </div>
    `;
    this.overlayEl.querySelector("#ov-close-help").addEventListener("click", () => {
      this.audio.playClick();
      if (wasPlaying) {
        this.state = "playing";
        this.overlayEl.classList.add("hidden");
        this.audio.startRacingMusic();
      } else {
        this.showStartOverlay();
      }
    });
  }

  showStartOverlay() {
    this.state = "menu";
    this.audio.stopMusic();
    this._clearAllStains();
    this.overlayEl.classList.remove("hidden");
    this.overlayEl.innerHTML = `
      <div class="overlay-card">
        <span class="overlay-kicker">★ 小遊戲 2 · 1930s 復古賽車卡通風 ★</span>
        <h2 class="overlay-title">擋風玻璃清潔！</h2>
        <p class="overlay-sub">前方壞蛋賽車瘋狂朝你亂丟雞蛋與水球！快用滑鼠擊碎暗器並把擋風玻璃刷得亮晶晶！</p>
        <div class="rules-grid">
          <div class="rule-box">
            <strong>💥 擊碎水球吃道具升射速</strong>
            <p>按住左鍵初始 <strong>1 發/秒</strong>；消滅<strong>水球</strong>會隨機掉落 <strong>⚡ 射速UP</strong> 道具，吃滿可衝到 <strong>12 發/秒</strong>！</p>
          </div>
          <div class="rule-box">
            <strong>🚛 大頭目：1000 血上下左右移動砂石車</strong>
            <p>會上下前後兼左右穿梭，狂丟超大水球與<strong>巨大檳榔渣（擋風玻璃直接紅一半！）</strong>，快善用滿級射速打爆它！</p>
          </div>
          <div class="rule-box">
            <strong>⛈️ 連射烏雲下雨 ＋ 滑鼠狂刷</strong>
            <p>連射隨機烏雲達 <strong>50 發</strong>觸發豪雨自動清潔，並隨時移動滑鼠手動擦拭玻璃維持視線！</p>
          </div>
          <div class="rule-box">
            <strong>🏁 迷魂車＆復古賽車 6 首輪播</strong>
            <p>全新收錄 3 首經典<strong>迷魂車風格</strong>街機追逐神曲＋3 首極速賽車配樂自動輪播！</p>
          </div>
        </div>
        <div class="mode-row">
          <button id="ov-start-race" class="retro-btn" type="button">
            🏁 踩下油門・開始挑戰！
          </button>
        </div>
      </div>
    `;

    this.overlayEl.querySelector("#ov-start-race").addEventListener("click", () => {
      this.audio.unlock();
      this.audio.playEngineRev();
      this._beginMatch();
    });
  }

  _showPauseOverlay() {
    this.overlayEl.classList.remove("hidden");
    this.overlayEl.innerHTML = `
      <div class="overlay-card">
        <span class="overlay-kicker">暫停中 PAUSED</span>
        <h2 class="overlay-title">先停靠路肩！</h2>
        <p class="overlay-sub">目前得分：<strong>${this.score}</strong> 分 ｜ 視線清晰度：<strong>${this.visibility}%</strong></p>
        <div class="mode-row">
          <button id="ov-resume" class="retro-btn yellow" type="button">▶ 繼續飆車</button>
          <button id="ov-restart" class="retro-btn" type="button">↻ 重新開始</button>
        </div>
      </div>
    `;
    this.overlayEl.querySelector("#ov-resume").addEventListener("click", () => {
      this.audio.playClick();
      this.togglePause();
    });
    this.overlayEl.querySelector("#ov-restart").addEventListener("click", () => {
      this.audio.playEngineRev();
      this._beginMatch();
    });
  }

  _showGameOverOverlay(isNewRecord, isVictory = false) {
    const surviveSec = Math.floor(this.elapsedTime);
    let grade = "C";
    let comment = "視線整個糊掉啦！滾快一點把墨汁刷掉，或射擊烏雲召喚下雨！";
    if (isVictory && this.score >= 7000) {
      grade = "S";
      comment = "傳奇級賽道英雄！打爆 1000 血巨型砂石車＋超高分完美制霸！";
    } else if (isVictory || this.score >= 4500) {
      grade = "A+";
      comment = isVictory
        ? "大頭目巨型砂石車轟然炸裂！你成功守護了整條賽道！"
        : "太猛了！邊飆車、邊打頭目、邊擦玻璃的超級賽車手！";
    } else if (this.score >= 2500) {
      grade = "A";
      comment = "火力與清潔節奏都很棒，再多撐一下就能打爆大頭目！";
    } else if (this.score >= 1200) {
      grade = "B";
      comment = "手感越來越好！按住左鍵可連射，並善用烏雲下雨洗車！";
    }

    if (!isVictory) {
      this.audio.playGameOver(grade === "S" || grade === "A+" || grade === "A");
    }

    this.overlayEl.classList.remove("hidden");
    this.overlayEl.innerHTML = `
      <div class="overlay-card">
        <span class="overlay-kicker">${
          isVictory ? "🏆 BOSS CLEAR! 擊毀巨型砂石車！" : "視線完全受阻！WIPED OUT!"
        }</span>
        <h2 class="overlay-title">${
          isVictory ? "完美通關！賽道王者誕生！" : "擋風玻璃清潔成績單"
        }</h2>
        ${isNewRecord ? `<div class="new-record-pill">🏆 刷新最高分紀錄！</div>` : ""}
        <p class="overlay-sub">${comment}</p>
        <div class="scorecard-grade-wrap">
          <div class="grade-stamp">
            <span>RANK</span>
            <strong>${grade}</strong>
          </div>
          <div class="stats-table">
            <div class="stat-cell good"><span>總得分</span><strong>${this.score}</strong></div>
            <div class="stat-cell good"><span>消滅小車</span><strong>${this.carsDestroyed} / ${TARGET_CARS_TO_BOSS} 台</strong></div>
            <div class="stat-cell good"><span>大頭目砂石車</span><strong>${this.bossDefeated ? "已擊毀 🏆" : this.boss ? `剩 ${this.boss.hp} HP` : "尚未登場"}</strong></div>
            <div class="stat-cell"><span>召喚下雨</span><strong>${this.rainTriggered} 次</strong></div>
            <div class="stat-cell good"><span>擊碎暗器</span><strong>${this.smashedCount} 顆</strong></div>
            <div class="stat-cell"><span>通關／撐住</span><strong>${surviveSec} 秒</strong></div>
          </div>
        </div>
        <div class="mode-row">
          <button id="ov-play-again" class="retro-btn" type="button">↻ 再飆一局！</button>
          <button id="ov-help" class="retro-btn yellow" type="button">❓ 查看技巧</button>
        </div>
      </div>
    `;

    this.overlayEl.querySelector("#ov-play-again").addEventListener("click", () => {
      this.audio.playEngineRev();
      this._beginMatch();
    });
    this.overlayEl.querySelector("#ov-help").addEventListener("click", () => {
      this.audio.playClick();
      this.showHelpOverlay();
    });
  }

  _beginMatch() {
    this.state = "intro";
    this.introTimer = 1.4;
    this.elapsedTime = 0;

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.smashedCount = 0;
    this.missedCount = 0;
    this.cleanBonuses = 0;
    this.carsDestroyed = 0;
    this.rainTriggered = 0;
    this.scrubAccum = 0;

    this._clearAllStains();
    this._initRivals();
    this.boss = null;
    this.bossIntroTimer = 0;
    this.bossDefeated = false;
    this.projectiles = [];
    this.particles = [];
    this.floatTexts = [];
    this.shotTracers = [];
    this.powerUps = []; // Rapid-fire speed-up items dropped by destroyed cars!
    this.fireRate = BASE_FIRE_RATE; // 1.0 -> max 10.0 shots/sec
    this.autoFireTimer = 0;
    this.spawnTimer = 1.1;

    this.stormCloud = null;
    this.cloudSpawnTimer = 8.0;
    this.rainTimer = 0;
    this.rainDrops = [];
    this.rainCleanAccum = 0;

    const snap = this.trackball.getSnapshot();
    this.prevCursorX = snap.x;
    this.prevCursorY = snap.y;

    this.overlayEl.classList.add("hidden");
    this.audio.setTempoMultiplier(1.0);
    this.audio.startRacingMusic();

    const curTrack = this.audio.getCurrentTrack();
    if (curTrack) {
      this.trackBannerText = `🏁 賽車配樂：${curTrack.title}`;
      this.trackBannerTimer = 2.6;
    }
  }

  _endMatch(isVictory = false) {
    this.state = "gameover";
    this.audio.stopMusic();
    if (isVictory) {
      this.score += 2000;
      this.audio.playVictoryFanfare();
    } else {
      this.audio.playCarCrash();
    }
    this.trackball.exitPointerLock();
    const isNewRecord = this.onHighScore ? this.onHighScore(this.score) : false;
    this._showGameOverOverlay(isNewRecord, isVictory);
  }

  /* =========================================================================
     STAIN PAINTING, SCRUBBING & VISIBILITY CALCULATION
     ========================================================================= */

  _canvasToMask(cx, cy) {
    return {
      x: ((cx - GLASS.x) / GLASS.w) * MASK_W,
      y: ((cy - GLASS.y) / GLASS.h) * MASK_H,
    };
  }

  _paintSplat(kind, cx, cy, sizeScale = 1.0) {
    const cfg = ITEM_CONFIGS[kind];
    const layer =
      cfg.layer === "water"
        ? this.waterLayer
        : cfg.layer === "ink"
        ? this.inkLayer
        : this.paintLayer;
    const mctx = layer.ctx;
    const pos = this._canvasToMask(cx, cy);
    const scaleX = MASK_W / GLASS.w;
    const r = cfg.baseRadius * sizeScale * scaleX;

    mctx.save();
    mctx.globalCompositeOperation = "source-over";

    // Irregular cartoon splat blob (organic lobes + satellite droplets!)
    const lobes = 9;
    mctx.fillStyle = cfg.splatColor;
    mctx.beginPath();
    for (let i = 0; i <= lobes * 2; i++) {
      const a = (i / (lobes * 2)) * Math.PI * 2;
      const rad = i % 2 === 0 ? r * (0.9 + Math.random() * 0.42) : r * (0.55 + Math.random() * 0.25);
      const px = pos.x + Math.cos(a) * rad;
      const py = pos.y + Math.sin(a) * rad;
      if (i === 0) mctx.moveTo(px, py);
      else mctx.lineTo(px, py);
    }
    mctx.closePath();
    mctx.fill();

    // Extra splatter droplets around impact
    const drops = sizeScale > 0.8 ? 8 : 4;
    for (let d = 0; d < drops; d++) {
      const a = Math.random() * Math.PI * 2;
      const dist = r * (1.05 + Math.random() * 0.85);
      const dr = r * (0.14 + Math.random() * 0.2);
      mctx.beginPath();
      mctx.arc(pos.x + Math.cos(a) * dist, pos.y + Math.sin(a) * dist, dr, 0, Math.PI * 2);
      mctx.fill();
    }

    // Special iconic visual accents per item type!
    if (kind === "egg") {
      // Bright golden egg yolk in the center!
      mctx.fillStyle = cfg.yolkColor;
      mctx.beginPath();
      mctx.arc(pos.x, pos.y, r * 0.48, 0, Math.PI * 2);
      mctx.fill();
      mctx.fillStyle = "rgba(255,255,255,0.65)";
      mctx.beginPath();
      mctx.arc(pos.x - r * 0.14, pos.y - r * 0.14, r * 0.14, 0, Math.PI * 2);
      mctx.fill();
    } else if (kind === "water") {
      // Shiny cartoon water bubble rings
      mctx.strokeStyle = "rgba(255,255,255,0.75)";
      mctx.lineWidth = 1.4;
      mctx.beginPath();
      mctx.arc(pos.x - r * 0.25, pos.y - r * 0.2, r * 0.22, 0, Math.PI * 2);
      mctx.stroke();
    } else if (kind === "ink") {
      // Extra thick central ink core
      mctx.fillStyle = "rgba(12, 8, 18, 0.99)";
      mctx.beginPath();
      mctx.arc(pos.x, pos.y, r * 0.65, 0, Math.PI * 2);
      mctx.fill();
    }

    mctx.restore();

    // Spawn 1-2 slow gravity drips down the glass!
    if (this.drips.length < 22) {
      this.drips.push({
        layer: cfg.layer,
        color: kind === "egg" ? cfg.yolkColor : cfg.splatColor,
        x: pos.x + (Math.random() - 0.5) * r * 0.8,
        y: pos.y + r * 0.3,
        r: Math.max(1.8, r * 0.16),
        vy: kind === "water" ? 18 : kind === "ink" ? 9 : 13,
        life: 1.4 + Math.random() * 1.4,
      });
    }
  }

  /**
   * BOSS SIGNATURE ATTACK: Giant Betel Nut Spit blasts HALF of the entire windshield blood-red!
   */
  _paintHalfWindshieldBetel(side = -1) {
    const mctx = this.paintLayer.ctx;
    const halfW = MASK_W * 0.5;
    const startX = side < 0 ? 0 : halfW - 6;
    const endX = side < 0 ? halfW + 6 : MASK_W;

    mctx.save();
    mctx.globalCompositeOperation = "source-over";

    // Jagged organic splatter boundary covering the entire left or right half of the windshield!
    mctx.fillStyle = "rgba(178, 18, 16, 0.95)";
    mctx.beginPath();
    if (side < 0) {
      mctx.moveTo(0, 0);
      mctx.lineTo(endX, 0);
      for (let y = 0; y <= MASK_H; y += 8) {
        const jag = Math.sin(y * 0.35) * 7 + (Math.random() - 0.5) * 9;
        mctx.lineTo(endX + jag, y);
      }
      mctx.lineTo(0, MASK_H);
    } else {
      mctx.moveTo(MASK_W, 0);
      mctx.lineTo(startX, 0);
      for (let y = 0; y <= MASK_H; y += 8) {
        const jag = Math.sin(y * 0.35) * 7 + (Math.random() - 0.5) * 9;
        mctx.lineTo(startX + jag, y);
      }
      mctx.lineTo(MASK_W, MASK_H);
    }
    mctx.closePath();
    mctx.fill();

    // Rich crimson betel juice pools + chunky dark fibrous betel pulp specks!
    const xMin = side < 0 ? 6 : halfW + 4;
    const xSpan = halfW - 10;
    for (let i = 0; i < 36; i++) {
      const px = xMin + Math.random() * xSpan;
      const py = 4 + Math.random() * (MASK_H - 8);
      mctx.fillStyle =
        i % 3 === 0
          ? "rgba(92, 12, 10, 0.92)"
          : i % 3 === 1
          ? "rgba(68, 34, 18, 0.92)" // fibrous betel husk chunk
          : "rgba(74, 124, 52, 0.85)"; // betel leaf fleck!
      mctx.beginPath();
      mctx.ellipse(
        px,
        py,
        2 + Math.random() * 4.5,
        1.5 + Math.random() * 3,
        Math.random() * Math.PI,
        0,
        Math.PI * 2
      );
      mctx.fill();
    }

    // Extra splatter droplets flung across the center line
    mctx.fillStyle = "rgba(186, 24, 20, 0.92)";
    for (let d = 0; d < 12; d++) {
      const dx = halfW + (side < 0 ? 1 : -1) * (6 + Math.random() * 24);
      const dy = 8 + Math.random() * (MASK_H - 16);
      mctx.beginPath();
      mctx.arc(dx, dy, 2.5 + Math.random() * 4, 0, Math.PI * 2);
      mctx.fill();
    }

    mctx.restore();

    // Heavy dripping crimson betel juice streaks down that half of the glass
    for (let i = 0; i < 6; i++) {
      if (this.drips.length < 30) {
        this.drips.push({
          layer: "paint",
          color: "rgba(155, 16, 14, 0.95)",
          x: xMin + Math.random() * xSpan,
          y: 12 + Math.random() * (MASK_H * 0.45),
          r: 2.8 + Math.random() * 2.2,
          vy: 14 + Math.random() * 8,
          life: 1.8 + Math.random() * 1.2,
        });
      }
    }
  }

  _scrubWindshield(x0, y0, x1, y1, speed) {
    // Only scrub when cursor is inside the windshield glass area
    const inGlass =
      x1 >= GLASS.x &&
      x1 <= GLASS.x + GLASS.w &&
      y1 >= GLASS.y &&
      y1 <= GLASS.y + GLASS.h;
    if (!inGlass) {
      this.isScrubbing = false;
      return;
    }

    const moveDist = Math.hypot(x1 - x0, y1 - y0);
    if (moveDist < 2.2) {
      this.isScrubbing = false;
      return;
    }

    const p0 = this._canvasToMask(x0, y0);
    const p1 = this._canvasToMask(x1, y1);
    const mx = Math.max(0, Math.min(MASK_W - 1, Math.floor(p1.x)));
    const my = Math.max(0, Math.min(MASK_H - 1, Math.floor(p1.y)));

    // Check if there is actually stain under the squeegee right now!
    const wAlpha = this.waterLayer.ctx.getImageData(mx, my, 1, 1).data[3];
    const pAlpha = this.paintLayer.ctx.getImageData(mx, my, 1, 1).data[3];
    const iAlpha = this.inkLayer.ctx.getImageData(mx, my, 1, 1).data[3];
    const hasDirt = wAlpha > 15 || pAlpha > 15 || iAlpha > 15;

    const brushW = 14 + Math.min(6, speed * 0.005);

    const eraseStroke = (ctx, strength) => {
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = `rgba(0,0,0,${strength})`;
      ctx.lineWidth = brushW;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      ctx.restore();
    };

    // Water wipes clean in 1 quick swipe; egg/red take ~2 swipes; thick black ink takes ~3-4 scrubs!
    eraseStroke(this.waterLayer.ctx, 0.92);
    eraseStroke(this.paintLayer.ctx, 0.44);
    eraseStroke(this.inkLayer.ctx, 0.23);

    this.isScrubbing = hasDirt;

    if (hasDirt) {
      this.audio.playWipeSqueak(Math.min(1, speed / 900));
      this.scrubAccum += moveDist;

      // Award steady cleaning points while scrubbing stains away!
      if (this.scrubAccum >= 135) {
        this.scrubAccum = 0;
        this.score += 15;
      }

      // Sparkling cartoon soap bubbles & clean shine particles!
      if (Math.random() < 0.65) {
        this.particles.push({
          x: x1 + (Math.random() - 0.5) * 32,
          y: y1 + (Math.random() - 0.5) * 24,
          vx: (x1 - x0) * 1.4 + (Math.random() - 0.5) * 60,
          vy: (y1 - y0) * 1.4 - 30 - Math.random() * 50,
          r: 4 + Math.random() * 5,
          life: 0.36,
          maxLife: 0.36,
          color: iAlpha > 20 ? "#C9B8E8" : PALETTE.creamLight,
          kind: "bubble",
        });
      }
    }
  }

  _recalculateVisibility() {
    const wData = this.waterLayer.ctx.getImageData(0, 0, MASK_W, MASK_H).data;
    const pData = this.paintLayer.ctx.getImageData(0, 0, MASK_W, MASK_H).data;
    const iData = this.inkLayer.ctx.getImageData(0, 0, MASK_W, MASK_H).data;

    let total = 0;
    let blockedWeight = 0;

    // Sample every 2nd pixel across the windshield interior (fast: ~7,000 samples)
    for (let y = 4; y < MASK_H - 4; y += 2) {
      for (let x = 6; x < MASK_W - 6; x += 2) {
        const idx = (y * MASK_W + x) * 4 + 3;
        total++;
        const aWater = wData[idx] / 255;
        const aPaint = pData[idx] / 255;
        const aInk = iData[idx] / 255;
        // Ink blocks vision heaviest, paint/egg medium-heavy, water slightly translucent
        const combined = Math.min(1, aInk * 1.05 + aPaint * 0.92 + aWater * 0.68);
        if (combined > 0.22) {
          blockedWeight += combined;
        }
      }
    }

    this.rawBlocked = total > 0 ? blockedWeight / total : 0;
    const norm = Math.max(0, Math.min(1, 1 - this.rawBlocked / FULL_BLOCK_THRESHOLD));
    this.visibility = Math.round(norm * 100);

    // Sparkling Clean Recovery Bonus!
    if (this.visibility <= 74) {
      this.wasDirty = true;
    } else if (this.wasDirty && this.visibility >= 95) {
      this.wasDirty = false;
      this.cleanBonuses++;
      this.score += 80;
      this.audio.playNearMiss();
      this._spawnFloatText(
        this.w * 0.5,
        165,
        "✨ 擦得亮晶晶！+80",
        PALETTE.truckYellowLight,
        28
      );
    }

    // Game Over when the windshield visibility is completely blocked!
    if (this.visibility <= 0 && this.state === "playing") {
      this._endMatch();
    }
  }

  /* =========================================================================
     SMASHING INCOMING PROJECTILES (LEFT CLICK)
     ========================================================================= */

  _handleSmashClick(snap) {
    // Check projectiles from closest (largest) to farthest
    const sorted = [...this.projectiles].sort((a, b) => b.progress - a.progress);
    let hitProj = null;

    for (const p of sorted) {
      if (p.progress < 0.14) continue; // Wait a tiny instant after launch
      const hitRadius = 46 + p.scale * 34;
      const dist = Math.hypot(snap.x - p.x, snap.y - p.y);
      if (dist <= hitRadius) {
        hitProj = p;
        break;
      }
    }

    if (hitProj) {
      const idx = this.projectiles.indexOf(hitProj);
      if (idx !== -1) this.projectiles.splice(idx, 1);

      this.smashedCount++;
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      const cfg = ITEM_CONFIGS[hitProj.kind];
      const earlyIntercept = hitProj.progress < 0.58;
      const comboMult = Math.min(4, 1 + Math.floor((this.combo - 1) / 3) * 0.5);
      const pts = Math.round((cfg.smashPoints + (earlyIntercept ? 40 : 0)) * comboMult);
      this.score += pts;

      this.audio.playSmashHit(this.combo);
      this.audio.playSplat(hitProj.kind, false);

      // Smashing mid-air STILL splatters the windshield (faithful to requirement!),
      // Giant boss balloons leave a bigger splatter than regular ones!
      const giantMult = hitProj.isGiant ? 1.38 : 1.0;
      const splatScale = (earlyIntercept ? 0.5 : 0.66) * giantMult;
      this._paintSplat(hitProj.kind, hitProj.x, hitProj.y, splatScale);

      // Juicy Cuphead shatter burst
      this._spawnBurst(hitProj.x, hitProj.y, cfg.color, hitProj.isGiant ? 18 : 13);
      const label = hitProj.isGiant
        ? `💥 擊碎巨型${cfg.name} +${pts}!`
        : earlyIntercept
        ? `⚡ 提前擊碎 +${pts}!`
        : `💥 擊碎${cfg.name} +${pts}!`;
      this._spawnFloatText(
        hitProj.x,
        hitProj.y - 26,
        label,
        earlyIntercept || hitProj.isGiant ? PALETTE.truckYellowLight : PALETTE.creamLight,
        earlyIntercept || hitProj.isGiant ? 26 : 22
      );

      // Randomly drop a Rapid-Fire Speed-Up Power-Up when smashing any water balloon (水球/紅水球/墨汁水球)!
      const isWaterBalloon =
        hitProj.kind === "water" || hitProj.kind === "red" || hitProj.kind === "ink";
      if (isWaterBalloon && this.powerUps.length < 2) {
        const dropChance = this.fireRate < MAX_FIRE_RATE ? 0.34 : 0.12;
        if (Math.random() < dropChance) {
          this._spawnFireRatePowerUp(hitProj.x, hitProj.y);
        }
      }
      return;
    }

    // Add a snappy 1930s cartoon shot tracer whenever firing inside the windshield!
    const inGlass =
      snap.x >= GLASS.x &&
      snap.x <= GLASS.x + GLASS.w &&
      snap.y >= GLASS.y &&
      snap.y <= GLASS.y + GLASS.h;
    if (inGlass) {
      this.shotTracers.push({
        x0: this.w * 0.5,
        y0: GLASS.y + GLASS.h,
        x1: snap.x,
        y1: snap.y,
        life: 0.11,
        maxLife: 0.11,
      });
    }

    // Priority 2: Shoot the random Storm Cloud to accumulate rain energy (50 hits to trigger rain!)
    if (this.stormCloud && !this.stormCloud.raining) {
      const c = this.stormCloud;
      const dx = (snap.x - c.x) / 82;
      const dy = (snap.y - c.y) / 48;
      if (dx * dx + dy * dy <= 1.0) {
        c.energy = Math.min(c.maxEnergy, c.energy + 1);
        c.flash = 1.0;
        c.decayCooldown = 4.0;
        this.audio.playCloudCharge(c.energy / c.maxEnergy);
        this._spawnBurst(snap.x, snap.y, "#7CCBFF", 5);
        if (c.energy % 10 === 0 && c.energy < c.maxEnergy) {
          this._spawnFloatText(
            c.x,
            c.y - 44,
            `⚡ 集雨 ${c.energy}/${c.maxEnergy}`,
            "#9EE0FF",
            22
          );
        }

        if (c.energy >= c.maxEnergy) {
          this._triggerRainStorm();
        }
        return;
      }
    }

    // Priority 3: Shoot the Giant Gravel Truck Final Boss (perspective-scaled hitbox!)
    if (this.boss && this.bossIntroTimer <= 0) {
      const b = this.boss;
      const bsc = this._bossScaleAtY(b.y);
      if (
        Math.abs(snap.x - b.x) <= 145 * bsc &&
        Math.abs(snap.y - (b.y - 68 * bsc)) <= 96 * bsc
      ) {
        this._damageBoss(snap.x, snap.y);
        return;
      }
    }

    // Priority 4: Shoot active Rival Cars to damage & explode them!
    const shootableRivals = this.rivals
      .filter((r) => r.active && r.respawnTimer <= 0)
      .sort((a, b) => b.y - a.y);

    for (const r of shootableRivals) {
      const sc = 0.65 + ((r.y - GLASS.horizonY) / 140) * 0.38;
      const hitW = 68 * sc;
      const hitH = 54 * sc;
      if (
        Math.abs(snap.x - r.x) <= hitW &&
        Math.abs(snap.y - (r.y - 30 * sc)) <= hitH
      ) {
        this._damageRivalCar(r, snap.x, snap.y);
        return;
      }
    }

    // Empty glass click feedback
    this.audio.playClick();
    this.particles.push({
      x: snap.x,
      y: snap.y,
      vx: 0,
      vy: 0,
      r: 18,
      life: 0.16,
      maxLife: 0.16,
      color: PALETTE.creamLight,
      kind: "ring",
    });
  }

  _triggerRainStorm() {
    if (this.stormCloud) {
      this.stormCloud.raining = true;
    }
    this.rainTimer = RAIN_DURATION;
    this.rainTriggered++;
    this.score += 150;
    this.audio.playRainTrigger();
    this._spawnFloatText(
      this.w * 0.5,
      168,
      "🌧️ 豪雨降臨！自動清潔擋風玻璃！+150",
      "#9EE0FF",
      28
    );

    // Seed initial lively cartoon raindrops
    this.rainDrops = [];
    for (let i = 0; i < 65; i++) {
      this.rainDrops.push({
        x: GLASS.x + Math.random() * GLASS.w,
        y: GLASS.y + Math.random() * GLASS.h,
        len: 16 + Math.random() * 18,
        spd: 620 + Math.random() * 280,
      });
    }
  }

  _damageRivalCar(car, hitX, hitY) {
    car.hp = Math.max(0, car.hp - 1);
    car.hitFlash = 1.0;
    this.score += 30;
    this.audio.playCarDamage();
    this._spawnBurst(hitX, hitY, PALETTE.truckYellowLight, 8);

    if (car.hp <= 0) {
      // BOOM! Car destroyed!
      this.carsDestroyed++;
      this.score += 250;
      this.shakeTime = 0.34;
      this.shakeMag = 12;
      this.audio.playCarExplode();

      this._spawnBurst(car.x, car.y - 26, PALETTE.redLight, 22);
      this._spawnBurst(car.x, car.y - 26, PALETTE.truckYellowLight, 14);
      this._spawnFloatText(
        car.x,
        car.y - 72,
        `💥 BOOM! 擊毀 (${this.carsDestroyed}/${TARGET_CARS_TO_BOSS}) +250!`,
        PALETTE.truckYellowLight,
        26
      );

      // Once 10 rival cars are destroyed -> SUMMON THE GIANT GRAVEL TRUCK BOSS!
      if (this.carsDestroyed >= TARGET_CARS_TO_BOSS && !this.boss) {
        this._spawnBossGravelTruck();
        return;
      }

      // Respawn a fresh villain car after a brief breather!
      car.respawnTimer = 1.8;
    } else {
      this._spawnFloatText(hitX, hitY - 22, "+25", PALETTE.truckYellowLight, 17);
    }
  }

  _spawnFireRatePowerUp(x, y) {
    const targetX = Math.max(GLASS.x + 110, Math.min(GLASS.x + GLASS.w - 110, x + (Math.random() - 0.5) * 140));
    const targetY = Math.max(GLASS.y + 125, Math.min(GLASS.y + GLASS.h - 90, y + 35 + (Math.random() - 0.5) * 80));
    this.powerUps.push({
      x,
      y,
      targetX,
      targetY,
      vx: (Math.random() < 0.5 ? -1 : 1) * (24 + Math.random() * 18),
      vy: (Math.random() - 0.5) * 20,
      life: 8.5,
      maxLife: 8.5,
      age: 0,
    });
  }

  _updatePowerUps(dt, snap) {
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const pu = this.powerUps[i];
      pu.age += dt;
      pu.life -= dt;
      if (pu.life <= 0) {
        this.powerUps.splice(i, 1);
        continue;
      }

      if (pu.age < 0.45) {
        // Pop smoothly toward floating position on the windshield
        pu.x += (pu.targetX - pu.x) * Math.min(1, dt * 7);
        pu.y += (pu.targetY - pu.y) * Math.min(1, dt * 7);
      } else {
        // Gently float & bounce within the windshield so player can easily scoop it up with ERGO M575!
        pu.x += pu.vx * dt;
        pu.y += pu.vy * dt;
        if (pu.x < GLASS.x + 95 || pu.x > GLASS.x + GLASS.w - 95) pu.vx *= -1;
        if (pu.y < GLASS.y + 115 || pu.y > GLASS.y + GLASS.h - 75) pu.vy *= -1;
      }

      // Collect instantly when rolling the ERGO M575 trackball cursor over it!
      if (Math.hypot(snap.x - pu.x, snap.y - pu.y) <= 50) {
        this._collectFireRatePowerUp(pu);
        this.powerUps.splice(i, 1);
      }
    }
  }

  _collectFireRatePowerUp(pu) {
    this.audio.playPowerUp();
    this._spawnBurst(pu.x, pu.y, PALETTE.truckYellowLight, 14);

    if (this.fireRate < MAX_FIRE_RATE) {
      this.fireRate = Math.min(MAX_FIRE_RATE, this.fireRate + FIRE_RATE_STEP);
      const isMax = this.fireRate >= MAX_FIRE_RATE;
      this.score += 100;
      this._spawnFloatText(
        pu.x,
        pu.y - 26,
        isMax
          ? `🔥 射速滿級 MAX！${MAX_FIRE_RATE} 發/秒！`
          : `⚡ 連射加速！${this.fireRate} 發/秒！`,
        PALETTE.truckYellowLight,
        isMax ? 28 : 24
      );
    } else {
      this.score += 180;
      this._spawnFloatText(pu.x, pu.y - 26, "⚡ 滿級射速加分 +180!", PALETTE.truckYellowLight, 24);
    }
  }

  _bossScaleAtY(y) {
    const norm = Math.max(0, Math.min(1, (y - BOSS_MIN_Y) / (BOSS_MAX_Y - BOSS_MIN_Y)));
    return 0.76 + norm * 0.38; // 0.76 when far up-road -> 1.14 when looming close!
  }

  _spawnBossGravelTruck() {
    // Clear remaining regular rival cars off the highway
    for (const r of this.rivals) {
      r.active = false;
      r.respawnTimer = 999;
    }

    this.bossIntroTimer = 2.1;
    this.boss = {
      x: this.w * 0.5,
      y: 332,
      targetX: this.w * 0.5 + 140,
      targetY: 310,
      vx: 0,
      vy: 0,
      moveTimer: 1.8,
      depthTimer: 2.0,
      depthSignal: 0, // -1 pulling up/away, 0 steady, 1 surging closer/down
      hp: BOSS_MAX_HP,
      maxHp: BOSS_MAX_HP,
      hitFlash: 0,
      throwAnim: 0,
      attackTimer: 1.5,
      betelTimer: 5.5, // Summons Giant Betel Nut Spit periodically!
      smokeTimer: 0,
      enterOffset: -160, // Slides dramatically in from horizon!
    };

    this.shakeTime = 0.55;
    this.shakeMag = 10;
    this.audio.playBossSiren();
    this.audio.setTempoMultiplier(1.22);
  }

  _damageBoss(hitX, hitY) {
    const b = this.boss;
    if (!b) return;
    b.hp = Math.max(0, b.hp - 1);
    b.hitFlash = 1.0;
    this.score += 12;
    this.audio.playCarDamage();
    this._spawnBurst(hitX, hitY, PALETTE.truckYellowLight, 5);

    if (b.hp === 600) {
      this.audio.playBossSiren();
      this._spawnFloatText(b.x, b.y - 140, "💢 巨型砂石車暴怒！雙發巨型水球！", PALETTE.redLight, 26);
    } else if (b.hp === 300) {
      this.audio.playBossSiren();
      this._spawnFloatText(b.x, b.y - 140, "🔥 最後狂暴階段！小心狂吐檳榔渣！", PALETTE.truckYellowLight, 28);
    }

    if (b.hp <= 0) {
      this.bossDefeated = true;
      this.shakeTime = 0.65;
      this.shakeMag = 16;
      this.audio.playCarExplode();

      // Epic Cuphead chain explosion starbursts!
      for (const [ox, oy] of [[-70, -50], [0, -80], [70, -40], [-30, -20], [40, -90]]) {
        this._spawnBurst(b.x + ox, b.y + oy, PALETTE.redLight, 14);
        this._spawnBurst(b.x + ox, b.y + oy, PALETTE.truckYellowLight, 10);
      }
      this.boss = null;
      this._endMatch(true);
    }
  }

  /* =========================================================================
     UPDATE LOOP
     ========================================================================= */

  update(dt) {
    this.time += dt;
    this.trackball.update(dt);
    const snap = this.trackball.getSnapshot();

    const activeMotion = this.state !== "paused" && this.state !== "gameover";
    if (activeMotion) {
      const speed = this.state === "playing" ? 560 + Math.min(280, this.elapsedTime * 5) : 340;
      this.roadScroll += speed * dt;
      for (const prop of this.roadProps) {
        prop.z += dt * (this.state === "playing" ? 0.72 : 0.4);
        if (prop.z > 1.15) prop.z -= 1.15;
      }
    }

    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
    if (this.trackBannerTimer > 0) this.trackBannerTimer = Math.max(0, this.trackBannerTimer - dt);

    // Fuzzy dice gentle physics sway reacting to trackball motion
    const targetSway = Math.max(-0.45, Math.min(0.45, -snap.vx * 0.0004 + Math.sin(this.time * 3.2) * 0.08));
    this.diceSway += (targetSway - this.diceSway) * Math.min(1, dt * 8);

    // Squeegee tilt follows lateral rolling
    const targetSqAngle = Math.max(-0.4, Math.min(0.4, snap.vx * 0.0005));
    this.squeegeeAngle += (targetSqAngle - this.squeegeeAngle) * Math.min(1, dt * 14);

    if (this.state === "intro") {
      this.introTimer -= dt;
      this._updateRivals(dt, false);
      if (this.introTimer <= 0) {
        this.state = "playing";
      }
      this.prevCursorX = snap.x;
      this.prevCursorY = snap.y;
      return;
    }

    if (this.state === "menu") {
      this._updateRivals(dt, false);
      return;
    }

    if (this.state !== "playing") return;

    this.elapsedTime += dt;

    // Hold-left-click auto-fire driven by current fireRate (starts at 1 shot/sec -> up to 10 shots/sec!)
    const fireInterval = 1 / this.fireRate;
    if (snap.leftDown) {
      this.autoFireTimer -= dt;
      if (this.autoFireTimer <= 0) {
        this.autoFireTimer = fireInterval;
        this._handleSmashClick(snap);
      }
    } else {
      this.autoFireTimer = fireInterval;
    }

    // Gentle racing music tempo ramp as survival time grows!
    if (!this.boss) {
      this.audio.setTempoMultiplier(Math.min(1.24, 1.0 + this.elapsedTime / 140));

      // Unlock additional rival cars over time (only before Boss spawns!)
      if (this.elapsedTime >= 10 && !this.rivals[1].active && this.carsDestroyed < TARGET_CARS_TO_BOSS) {
        this.rivals[1].active = true;
        this.audio.playCarHorn();
        this._spawnFloatText(this.w * 0.5, 195, "🏎️ 第二台搗蛋車加入啦！", PALETTE.truckYellowLight, 26);
      }
      if (this.elapsedTime >= 26 && !this.rivals[2].active && this.carsDestroyed < TARGET_CARS_TO_BOSS) {
        this.rivals[2].active = true;
        this.audio.playPhaseAlert();
        this._spawnFloatText(this.w * 0.5, 195, "🖤 第三台搗蛋車殺出！快射爆它們！", PALETTE.redLight, 28);
      }
    }

    // 1. Update rival cars or the Giant Gravel Truck Boss!
    if (this.boss) {
      this._updateBoss(dt);
    } else {
      this._updateRivals(dt, true);
    }

    // 1b. Random Storm Cloud drifting & Rain Auto-Clean!
    this._updateStormCloudAndRain(dt);

    // 2. Spawn & update flying malicious projectiles
    this._updateProjectiles(dt);

    // 2b. Floating Rapid-Fire Power-Up items dropped by destroyed cars!
    this._updatePowerUps(dt, snap);

    // 3. Trackball scrubbing on the windshield!
    this._scrubWindshield(this.prevCursorX, this.prevCursorY, snap.x, snap.y, snap.speed);
    this.prevCursorX = snap.x;
    this.prevCursorY = snap.y;

    // 4. Slow gravity drips down the glass
    this._updateDrips(dt);

    // 5. Periodic pixel-accurate visibility check (~8 times/sec)
    this.visibilityCheckTimer -= dt;
    if (this.visibilityCheckTimer <= 0) {
      this.visibilityCheckTimer = 0.12;
      this._recalculateVisibility();
    }

    // 6. Particles & floating texts
    this._updateEffects(dt);
  }

  _updateRivals(dt, aggressive) {
    const roadLeft = 240;
    const roadRight = this.w - 240;
    const palettePool = [PALETTE.red, "#6B4E9B", PALETTE.teal, "#D97B1E", "#3B6EA8"];
    const stylePool = ["hotrod", "coupe", "pickup"];

    for (const r of this.rivals) {
      if (!r.active) continue;

      if (r.respawnTimer > 0) {
        r.respawnTimer -= dt;
        if (r.respawnTimer <= 0) {
          // Bring in a brand new mischievous car with independent 10–20 HP!
          r.style = stylePool[Math.floor(Math.random() * stylePool.length)];
          r.color = palettePool[Math.floor(Math.random() * palettePool.length)];
          r.maxHp = this._rollRivalMaxHp(r.style);
          r.hp = r.maxHp;
          r.hitFlash = 0;
          r.x = Math.random() < 0.5 ? roadLeft + 20 : roadRight - 20;
          r.targetX = this.w * 0.5 + (Math.random() - 0.5) * 260;
          r.vx = 0;
        }
        continue;
      }

      r.throwAnim = Math.max(0, r.throwAnim - dt * 3.2);
      r.hitFlash = Math.max(0, r.hitFlash - dt * 5.5);

      // Damaged cars puff dark cartoon engine smoke!
      if (r.hp < r.maxHp * 0.65) {
        r.smokeTimer -= dt;
        if (r.smokeTimer <= 0) {
          const critical = r.hp <= r.maxHp * 0.3;
          r.smokeTimer = critical ? 0.1 : 0.22;
          this.particles.push({
            x: r.x + (Math.random() - 0.5) * 24,
            y: r.y - 44,
            vx: (Math.random() - 0.5) * 35,
            vy: -55 - Math.random() * 35,
            r: critical ? 9 : 6,
            life: 0.48,
            maxLife: 0.48,
            color: critical && Math.random() < 0.4 ? "#FF7B24" : "#443A36",
            kind: "dot",
          });
        }
      }

      r.moveTimer -= dt;
      if (r.moveTimer <= 0) {
        r.targetX = roadLeft + 50 + Math.random() * (roadRight - roadLeft - 100);
        r.moveTimer = aggressive ? 1.1 + Math.random() * 1.2 : 1.8 + Math.random();
      }
      const dx = r.targetX - r.x;
      const desiredVx = Math.max(-240, Math.min(240, dx * 2.4));
      r.vx += (desiredVx - r.vx) * Math.min(1, dt * 4.5);
      r.x = Math.max(roadLeft, Math.min(roadRight, r.x + r.vx * dt));
    }
  }

  _updateBoss(dt) {
    const b = this.boss;
    if (!b) return;

    if (this.bossIntroTimer > 0) {
      this.bossIntroTimer = Math.max(0, this.bossIntroTimer - dt);
      b.enterOffset += (0 - b.enterOffset) * Math.min(1, dt * 3.5);
      return;
    }
    b.enterOffset = 0;
    b.hitFlash = Math.max(0, b.hitFlash - dt * 6);
    b.throwAnim = Math.max(0, b.throwAnim - dt * 2.8);

    const enraged = b.hp <= 300;
    const phase2 = b.hp <= 600;

    // 1. Vertical Up / Down depth movement (looms closer or pulls back up the highway!)
    b.depthTimer -= dt;
    if (b.depthTimer <= 0) {
      const yBands = [BOSS_MIN_Y + 6, 304, 338, 372, BOSS_MAX_Y - 6];
      const yCand = yBands.filter((ly) => Math.abs(ly - b.y) > 36);
      b.targetY = yCand[Math.floor(Math.random() * yCand.length)] ?? 332;
      b.depthTimer = enraged ? 1.15 + Math.random() * 0.65 : 1.7 + Math.random() * 0.9;
    }
    const maxVy = enraged ? 125 : phase2 ? 96 : 74;
    const desiredVy = Math.max(-maxVy, Math.min(maxVy, (b.targetY - b.y) * 1.9));
    b.vy += (desiredVy - b.vy) * Math.min(1, dt * 4.0);
    b.y = Math.max(BOSS_MIN_Y, Math.min(BOSS_MAX_Y, b.y + b.vy * dt));
    b.depthSignal = Math.abs(b.vy) > 18 ? Math.sign(b.vy) : 0;

    // 2. Horizontal Left / Right weaving across the highway (clamped to perspective road width!)
    const bsc = this._bossScaleAtY(b.y);
    const roadHalfAtY = 140 + Math.pow(Math.max(0, (b.y - GLASS.horizonY) / (GLASS.y + GLASS.h - GLASS.horizonY)), 1.2) * 310;
    const minX = Math.max(255, this.w * 0.5 - roadHalfAtY + 110 * bsc);
    const maxX = Math.min(this.w - 255, this.w * 0.5 + roadHalfAtY - 110 * bsc);

    b.moveTimer -= dt;
    if (b.moveTimer <= 0) {
      b.targetX = minX + Math.random() * Math.max(40, maxX - minX);
      b.moveTimer = enraged ? 0.95 + Math.random() * 0.6 : 1.45 + Math.random() * 0.9;
    }
    b.targetX = Math.max(minX, Math.min(maxX, b.targetX));
    const maxVx = enraged ? 270 : phase2 ? 215 : 165;
    const desiredVx = Math.max(-maxVx, Math.min(maxVx, (b.targetX - b.x) * 2.2));
    b.vx += (desiredVx - b.vx) * Math.min(1, dt * 4.0);
    b.x = Math.max(minX, Math.min(maxX, b.x + b.vx * dt));

    // Twin diesel smokestacks puffing heavy cartoon smoke (turns fiery when low HP!)
    b.smokeTimer -= dt;
    if (b.smokeTimer <= 0) {
      b.smokeTimer = enraged ? 0.08 : 0.16;
      for (const sx of [-92 * bsc, 92 * bsc]) {
        this.particles.push({
          x: b.x + sx,
          y: b.y - 134 * bsc,
          vx: (Math.random() - 0.5) * 40,
          vy: -75 - Math.random() * 45,
          r: (enraged ? 12 : 8) * bsc,
          life: 0.55,
          maxLife: 0.55,
          color: enraged && Math.random() < 0.4 ? "#FF6D24" : "#3E3633",
          kind: "dot",
        });
      }
    }

    // Special Signature Attack: Summon GIANT BETEL NUT SPIT (巨大檳榔渣 — turns HALF windshield red!)
    b.betelTimer -= dt;
    if (b.betelTimer <= 0) {
      this._spawnBossBetelAttack();
      b.betelTimer = enraged ? 6.2 + Math.random() * 2.0 : phase2 ? 7.8 + Math.random() * 2.2 : 9.2 + Math.random() * 2.2;
    }

    // Launch GIANT Water / Red / Ink / Egg Balloons at player's windshield!
    b.attackTimer -= dt;
    if (b.attackTimer <= 0 && this.projectiles.length < (enraged ? 5 : 4)) {
      this._spawnBossGiantBalloon();
      if (phase2 && Math.random() < (enraged ? 0.58 : 0.36)) {
        this._spawnBossGiantBalloon();
      }
      b.attackTimer = enraged ? 1.05 + Math.random() * 0.35 : phase2 ? 1.35 + Math.random() * 0.4 : 1.6 + Math.random() * 0.45;
    }
  }

  _spawnBossBetelAttack() {
    const b = this.boss;
    if (!b) return;
    b.throwAnim = 1.0;

    // Targets either the Left Half (-1) or Right Half (+1) of the windshield!
    const betelSide = Math.random() < 0.5 ? -1 : 1;
    const targetX = betelSide < 0 ? GLASS.x + GLASS.w * 0.26 : GLASS.x + GLASS.w * 0.74;
    const targetY = GLASS.y + GLASS.h * 0.5;

    this.projectiles.push({
      kind: "betel",
      isGiant: true,
      isBetel: true,
      betelSide,
      startX: b.x,
      startY: b.y - 118,
      targetX,
      targetY,
      x: b.x,
      y: b.y - 118,
      elapsed: 0,
      duration: 1.95, // Dramatic menacing approach giving fair time to smash!
      progress: 0,
      scale: 0.48,
      arcHeight: 120,
      rot: 0,
      rotSpeed: (Math.random() < 0.5 ? -1 : 1) * 5.5,
    });

    this.audio.playBetelSpit();
    this._spawnFloatText(
      this.w * 0.5,
      182,
      "🩸 警告！砂石車召喚【巨大檳榔渣】！快擊碎！",
      PALETTE.redLight,
      27
    );
  }

  _spawnBossGiantBalloon() {
    const b = this.boss;
    if (!b) return;
    b.throwAnim = 1.0;

    // Giant Gravel Truck loves hurling BIG water, red, and ink balloons (plus giant eggs!)
    const pool = ["water", "red", "ink", "water", "red", "egg", "ink"];
    const kind = pool[Math.floor(Math.random() * pool.length)];

    const targetX = GLASS.x + 120 + Math.random() * (GLASS.w - 240);
    const targetY = GLASS.y + 95 + Math.random() * (GLASS.h - 180);
    const duration = b.hp <= 300 ? 1.18 : 1.38;

    this.projectiles.push({
      kind,
      isGiant: true,
      startX: b.x + (Math.random() - 0.5) * 90,
      startY: b.y - 110,
      targetX,
      targetY,
      x: b.x,
      y: b.y - 110,
      elapsed: 0,
      duration,
      progress: 0,
      scale: 0.42,
      arcHeight: 105 + Math.random() * 40,
      rot: 0,
      rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 4),
    });

    this.audio.playPedestrianThrow();
  }

  _updateStormCloudAndRain(dt) {
    // Active Rainstorm automatically washes all 3 stain layers clean!
    if (this.rainTimer > 0) {
      this.rainTimer = Math.max(0, this.rainTimer - dt);

      // Animate falling cartoon raindrops across windshield
      for (const drop of this.rainDrops) {
        drop.x -= drop.spd * 0.18 * dt;
        drop.y += drop.spd * dt;
        if (drop.y > GLASS.y + GLASS.h + 15) {
          drop.y = GLASS.y - 10;
          drop.x = GLASS.x + Math.random() * (GLASS.w + 90);
        }
      }

      // Smooth automatic rain cleaning sweeps across all stain masks
      this.rainCleanAccum += dt;
      if (this.rainCleanAccum >= 0.09) {
        this.rainCleanAccum = 0;
        this._applyRainAutoClean();
      }

      if (this.rainTimer <= 0) {
        // Rain finished -> dissipate storm cloud & schedule next random appearance
        this.stormCloud = null;
        this.rainDrops = [];
        this.cloudSpawnTimer = 11 + Math.random() * 7;
        this._spawnFloatText(this.w * 0.5, 165, "☀️ 雨停啦！視線清爽！", PALETTE.truckYellowLight, 22);
      }
    }

    // Spawn a random drifting Storm Cloud periodically when not raining
    if (!this.stormCloud && this.rainTimer <= 0) {
      this.cloudSpawnTimer -= dt;
      if (this.cloudSpawnTimer <= 0) {
        const fromLeft = Math.random() < 0.5;
        this.stormCloud = {
          x: fromLeft ? GLASS.x + 80 : GLASS.x + GLASS.w - 80,
          y: 118 + Math.random() * 34,
          vx: (fromLeft ? 1 : -1) * (36 + Math.random() * 18),
          energy: 0,
          maxEnergy: CLOUD_MAX_ENERGY,
          flash: 0,
          decayCooldown: 0,
          lingerTimer: 32, // Stays in sky long enough to land 50 hits!
          raining: false,
        };
        this._spawnFloatText(
          this.w * 0.5,
          172,
          `⛈️ 烏雲出現！連射 ${CLOUD_MAX_ENERGY} 發召喚下雨！`,
          "#9EE0FF",
          23
        );
      }
    } else if (this.stormCloud) {
      const c = this.stormCloud;
      c.flash = Math.max(0, c.flash - dt * 5);

      if (c.raining) {
        // Hover over center while showering rain
        const targetX = this.w * 0.5 + Math.sin(this.time * 1.4) * 180;
        c.x += (targetX - c.x) * Math.min(1, dt * 2.5);
      } else {
        c.lingerTimer -= dt;
        c.x += c.vx * dt;

        // Bounce gently inside upper windshield sky while lingerTimer > 0 so player can hit 50 shots!
        if (c.lingerTimer > 0) {
          if (c.x < GLASS.x + 115 && c.vx < 0) c.vx = Math.abs(c.vx);
          if (c.x > GLASS.x + GLASS.w - 115 && c.vx > 0) c.vx = -Math.abs(c.vx);
        }

        // Slowly lose charge only if player stops shooting it for >4.0s
        if (c.energy > 0) {
          c.decayCooldown -= dt;
          if (c.decayCooldown <= 0) {
            c.energy = Math.max(0, c.energy - 1);
            c.decayCooldown = 1.4;
          }
        }
        // Once lingerTimer expires and cloud drifts past the edge, schedule next cloud
        if (c.lingerTimer <= 0 && (c.x < GLASS.x - 110 || c.x > GLASS.x + GLASS.w + 110)) {
          this.stormCloud = null;
          this.cloudSpawnTimer = 9 + Math.random() * 7;
        }
      }
    }
  }

  _applyRainAutoClean() {
    // Rain washes away water quickly, egg/red steadily, and even dissolves stubborn ink!
    const washLayer = (ctx, fadeAlpha, streakAlpha) => {
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      // Gentle full-glass rain wash pass
      ctx.fillStyle = `rgba(0, 0, 0, ${fadeAlpha})`;
      ctx.fillRect(0, 0, MASK_W, MASK_H);

      // Random diagonal raindrop wash streaks for organic visual feel
      ctx.strokeStyle = `rgba(0, 0, 0, ${streakAlpha})`;
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      for (let i = 0; i < 6; i++) {
        const sx = Math.random() * MASK_W;
        const sy = Math.random() * MASK_H;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx - 6, sy + 24);
        ctx.stroke();
      }
      ctx.restore();
    };

    washLayer(this.waterLayer.ctx, 0.24, 0.6);
    washLayer(this.paintLayer.ctx, 0.14, 0.42);
    washLayer(this.inkLayer.ctx, 0.09, 0.28);
  }

  _updateProjectiles(dt) {
    // Only regular rival cars spawn normal projectiles (when Boss is active, Boss throws Giant Balloons!)
    if (!this.boss) {
      this.spawnTimer -= dt;
      const maxAir = this.elapsedTime > 38 ? 5 : this.elapsedTime > 16 ? 4 : 3;

      if (this.spawnTimer <= 0 && this.projectiles.length < maxAir) {
        this._spawnProjectile();
        // Occasional double-throw volley after 28s!
        if (this.elapsedTime >= 28 && Math.random() < 0.28 && this.projectiles.length < maxAir) {
          this._spawnProjectile();
        }
        const baseInterval = Math.max(0.68, 1.85 - this.elapsedTime * 0.022);
        this.spawnTimer = baseInterval + Math.random() * 0.42;
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.elapsed += dt;
      p.rot += p.rotSpeed * dt;
      p.progress = Math.min(1, p.elapsed / p.duration);

      const u = p.progress;
      // Smooth 3D perspective arc from rival car straight toward windshield target!
      p.x = p.startX + (p.targetX - p.startX) * u;
      const linearY = p.startY + (p.targetY - p.startY) * u;
      const arcLift = 4 * u * (1 - u) * p.arcHeight;
      p.y = linearY - arcLift;
      const sizeBoost = p.isBetel ? 1.85 : p.isGiant ? 1.52 : 1.0;
      p.scale = (0.26 + Math.pow(u, 1.35) * 1.28) * sizeBoost;

      if (u >= 1) {
        // Missed! Direct heavy splat onto the windshield!
        this.missedCount++;
        this.combo = 0;

        if (p.isBetel) {
          // GIANT BETEL NUT SPIT: Turns HALF of the entire windshield blood-red!
          this.shakeTime = 0.48;
          this.shakeMag = 16;
          this.audio.playSplat("betel", true);
          this._paintHalfWindshieldBetel(p.betelSide);
          this._spawnBurst(p.targetX, p.targetY, "#B51A16", 24);
          this._spawnFloatText(
            p.targetX,
            p.targetY - 26,
            "🩸 巨大檳榔渣命中！半邊玻璃全紅啦！",
            PALETTE.redLight,
            28
          );
        } else {
          this.shakeTime = p.isGiant ? 0.34 : 0.25;
          this.shakeMag = p.isGiant ? 12 : 8;
          this.audio.playSplat(p.kind, true);

          this._paintSplat(p.kind, p.targetX, p.targetY, p.isGiant ? 1.72 : 1.28);
          this._spawnBurst(p.targetX, p.targetY, ITEM_CONFIGS[p.kind].color, p.isGiant ? 18 : 12);
          this._spawnFloatText(
            p.targetX,
            p.targetY - 22,
            p.isGiant
              ? `${ITEM_CONFIGS[p.kind].emoji} 巨型炸裂！快擦！`
              : `${ITEM_CONFIGS[p.kind].emoji} 砸到玻璃了！快擦！`,
            PALETTE.redLight,
            p.isGiant ? 26 : 22
          );
        }
        this.projectiles.splice(i, 1);
      }
    }
  }

  _spawnProjectile() {
    const activeRivals = this.rivals.filter((r) => r.active && r.respawnTimer <= 0);
    const shooter = activeRivals[Math.floor(Math.random() * activeRivals.length)];
    if (!shooter) return;

    shooter.throwAnim = 1.0;

    // Progressive item pool: start with water & egg, add red after 8s, add stubborn ink after 16s!
    const pool = ["water", "egg", "water", "egg"];
    if (this.elapsedTime >= 8) pool.push("red", "red");
    if (this.elapsedTime >= 16) pool.push("ink", "ink");
    if (this.elapsedTime >= 35) pool.push("ink", "red");
    const kind = pool[Math.floor(Math.random() * pool.length)];

    const targetX = GLASS.x + 105 + Math.random() * (GLASS.w - 210);
    const targetY = GLASS.y + 85 + Math.random() * (GLASS.h - 165);
    const duration = Math.max(1.02, 1.52 - this.elapsedTime * 0.008) + Math.random() * 0.2;

    this.projectiles.push({
      kind,
      startX: shooter.x,
      startY: shooter.y - 36,
      targetX,
      targetY,
      x: shooter.x,
      y: shooter.y - 36,
      elapsed: 0,
      duration,
      progress: 0,
      scale: 0.26,
      arcHeight: 85 + Math.random() * 45,
      rot: 0,
      rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 5),
    });

    this.audio.playPedestrianThrow();
  }

  _updateDrips(dt) {
    for (let i = this.drips.length - 1; i >= 0; i--) {
      const d = this.drips[i];
      d.life -= dt;
      d.y += d.vy * dt;
      if (d.life <= 0 || d.y > MASK_H - 2) {
        this.drips.splice(i, 1);
        continue;
      }
      const layer =
        d.layer === "water"
          ? this.waterLayer
          : d.layer === "ink"
          ? this.inkLayer
          : this.paintLayer;
      const mctx = layer.ctx;
      mctx.save();
      mctx.globalCompositeOperation = "source-over";
      mctx.fillStyle = d.color;
      mctx.beginPath();
      mctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      mctx.fill();
      mctx.restore();
    }
  }

  _spawnBurst(x, y, color, count = 10) {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      r: 34,
      life: 0.24,
      maxLife: 0.24,
      color,
      kind: "starburst",
      rot: Math.random() * Math.PI,
    });
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
      const spd = 90 + Math.random() * 170;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 30,
        r: 4 + Math.random() * 5,
        life: 0.4 + Math.random() * 0.22,
        maxLife: 0.62,
        color: i % 2 === 0 ? color : PALETTE.creamLight,
        kind: "dot",
      });
    }
  }

  _spawnFloatText(x, y, text, color, size = 24) {
    this.floatTexts.push({
      x,
      y,
      vy: -56,
      text,
      color,
      size,
      life: 1.0,
      maxLife: 1.0,
    });
  }

  _updateEffects(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === "dot") p.vy += 320 * dt;
    }

    for (let i = this.shotTracers.length - 1; i >= 0; i--) {
      this.shotTracers[i].life -= dt;
      if (this.shotTracers[i].life <= 0) this.shotTracers.splice(i, 1);
    }

    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const f = this.floatTexts[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.floatTexts.splice(i, 1);
        continue;
      }
      f.y += f.vy * dt;
      f.vy *= Math.exp(-2.2 * dt);
    }
  }

  /* =========================================================================
     RENDERING (1930s Cuphead Cockpit + High-Speed Highway + Live Glass Stains)
     ========================================================================= */

  render() {
    const ctx = this.ctx;
    const snap = this.trackball.getSnapshot();
    const settings = this.getSettings();

    ctx.save();

    if (this.shakeTime > 0) {
      const mag = (this.shakeTime / 0.25) * this.shakeMag;
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    // 1. Render outside highway scene clipped inside windshield glass!
    ctx.save();
    this._windshieldClipPath(ctx);
    ctx.clip();

    this._drawHighwayOutside(ctx);
    this._drawStormCloud(ctx, snap);
    this._drawRivalCars(ctx, snap);
    if (this.boss) {
      this._drawBossGravelTruck(ctx, snap);
    }
    this._drawShotTracers(ctx);

    // 2. Render live 3-layer windshield stains right on the glass!
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.waterLayer.canvas, GLASS.x, GLASS.y, GLASS.w, GLASS.h);
    ctx.drawImage(this.paintLayer.canvas, GLASS.x, GLASS.y, GLASS.w, GLASS.h);
    ctx.drawImage(this.inkLayer.canvas, GLASS.x, GLASS.y, GLASS.w, GLASS.h);

    // 2b. Rainstorm overlay & falling rain streaks washing the windshield!
    if (this.rainTimer > 0) {
      this._drawRainEffect(ctx);
    }

    // Subtle vintage glass diagonal specular sheen
    ctx.fillStyle = "rgba(255, 252, 240, 0.07)";
    ctx.beginPath();
    ctx.moveTo(GLASS.x + 110, GLASS.y);
    ctx.lineTo(GLASS.x + 250, GLASS.y);
    ctx.lineTo(GLASS.x + 70, GLASS.y + GLASS.h);
    ctx.lineTo(GLASS.x - 40, GLASS.y + GLASS.h);
    ctx.closePath();
    ctx.fill();

    // 3. Incoming flying projectiles (drawn over glass so player can see & smash them!)
    const sortedProjs = [...this.projectiles].sort((a, b) => a.progress - b.progress);
    for (const p of sortedProjs) {
      this._drawProjectile(ctx, p, snap);
    }

    // 3b. Floating Rapid-Fire Power-Up items dropped by destroyed cars!
    this._drawPowerUps(ctx);

    // Danger red vignette pulse on glass when visibility < 35%!
    if (this.visibility < 35 && this.state === "playing") {
      const pulse = 0.16 + Math.abs(Math.sin(this.time * 8)) * 0.22;
      ctx.strokeStyle = `rgba(207, 61, 50, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 28;
      ctx.strokeRect(GLASS.x, GLASS.y, GLASS.w, GLASS.h);
    }

    ctx.restore(); // End windshield clip

    // 4. Particles & Floating Comic Score Texts
    this._drawParticlesAndTexts(ctx);

    // 5. Foreground 1930s Cuphead Car Frame, Rearview Mirror, Fuzzy Dice & Dashboard!
    this._drawCarInteriorFrame(ctx, snap);

    // 6. Intro Announcer Banner & Boss Entrance Warning Banner!
    if (this.state === "intro") {
      if (this.introTimer > 0.65) {
        drawAnnouncerBanner(ctx, this.w * 0.5, this.h * 0.42, "啟動引擎！", "START YOUR WIPERS!", 0.92, 1);
      } else {
        const alpha = Math.min(1, this.introTimer / 0.25);
        drawAnnouncerBanner(ctx, this.w * 0.5, this.h * 0.42, "狂飆開刷！", "SMASH & SCRUB!", 1.08, alpha);
      }
    } else if (this.boss && this.bossIntroTimer > 0) {
      const alpha = Math.min(1, this.bossIntroTimer / 0.35);
      const pulse = 0.96 + Math.sin(this.time * 16) * 0.05;
      drawAnnouncerBanner(
        ctx,
        this.w * 0.5,
        this.h * 0.38,
        "巨型砂石車來襲！",
        "WARNING! FINAL BOSS · 1000 HP!",
        pulse,
        alpha
      );
    }

    // 7. Custom Cartoon Squeegee / Sponge Hand Cursor (when playing)
    if (this.state === "playing") {
      this._drawSqueegeeCursor(ctx, snap);
    }

    ctx.restore();

    // 8. 1930s Film Grain & Warm Vignette
    drawFilmOverlay(ctx, this.w, this.h, this.time, settings.filmGrain);
  }

  _windshieldClipPath(ctx) {
    ctx.beginPath();
    ctx.moveTo(GLASS.x + 36, GLASS.y);
    ctx.quadraticCurveTo(this.w * 0.5, GLASS.y - 16, GLASS.x + GLASS.w - 36, GLASS.y);
    ctx.lineTo(GLASS.x + GLASS.w, GLASS.y + GLASS.h);
    ctx.lineTo(GLASS.x, GLASS.y + GLASS.h);
    ctx.closePath();
  }

  _drawHighwayOutside(ctx) {
    const hy = GLASS.horizonY;
    // Vintage Coastal Racing Sky
    const sky = ctx.createLinearGradient(0, GLASS.y, 0, hy);
    sky.addColorStop(0, "#7AC3C0");
    sky.addColorStop(0.65, "#E8DFB7");
    sky.addColorStop(1, "#F7C98B");
    ctx.fillStyle = sky;
    ctx.fillRect(GLASS.x, GLASS.y, GLASS.w, hy - GLASS.y + 4);

    // Cheerful cartoon sun
    ctx.save();
    ctx.translate(220, 128);
    drawComicStarburst(ctx, 0, 0, 44, 31, 10, PALETTE.truckYellowLight, PALETTE.ink, this.time * 0.4);
    ctx.fillStyle = PALETTE.truckYellow;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawPieEye(ctx, -8, -4, 5, 6, 0.3, 0.2);
    drawPieEye(ctx, 8, -4, 5, 6, 0.3, 0.2);
    ctx.restore();

    // Rolling cartoon racing hills
    ctx.fillStyle = "#6F9E78";
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(GLASS.x, hy);
    ctx.quadraticCurveTo(320, hy - 54, 540, hy - 14);
    ctx.quadraticCurveTo(790, hy - 62, GLASS.x + GLASS.w, hy - 10);
    ctx.lineTo(GLASS.x + GLASS.w, hy + 6);
    ctx.lineTo(GLASS.x, hy + 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Grass verge
    ctx.fillStyle = "#7BA868";
    ctx.fillRect(GLASS.x, hy, GLASS.w, GLASS.y + GLASS.h - hy);

    // Perspective Highway Asphalt
    const topHalf = 140;
    const botHalf = 470;
    const cx = this.w * 0.5;

    ctx.fillStyle = PALETTE.asphalt;
    ctx.beginPath();
    ctx.moveTo(cx - topHalf, hy);
    ctx.lineTo(cx + topHalf, hy);
    ctx.lineTo(cx + botHalf, GLASS.y + GLASS.h);
    ctx.lineTo(cx - botHalf, GLASS.y + GLASS.h);
    ctx.closePath();
    ctx.fill();

    // Red-and-White Retro Grand Prix Racing Curbs & Dashed Lanes!
    const bands = 10;
    const cyc = (this.roadScroll * 0.0028) % 1;
    for (let i = 0; i < bands; i++) {
      const z0 = (i + cyc) / bands;
      const z1 = Math.min(1, z0 + 0.065);
      const y0 = hy + Math.pow(z0, 1.65) * (GLASS.y + GLASS.h - hy);
      const y1 = hy + Math.pow(z1, 1.65) * (GLASS.y + GLASS.h - hy);
      const hw0 = topHalf + Math.pow(z0, 1.65) * (botHalf - topHalf);
      const hw1 = topHalf + Math.pow(z1, 1.65) * (botHalf - topHalf);

      // Alternating red/cream race track curb blocks on both sides
      const curbW0 = 8 + z0 * 18;
      const curbW1 = 8 + z1 * 18;
      ctx.fillStyle = i % 2 === 0 ? PALETTE.red : PALETTE.creamLight;
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + sgn * hw0, y0);
        ctx.lineTo(cx + sgn * (hw0 + curbW0), y0);
        ctx.lineTo(cx + sgn * (hw1 + curbW1), y1);
        ctx.lineTo(cx + sgn * hw1, y1);
        ctx.closePath();
        ctx.fill();
      }

      // Dashed highway lane dividers
      ctx.fillStyle = PALETTE.truckYellowLight;
      for (const f of [-1 / 3, 1 / 3]) {
        const lx0 = cx + hw0 * f;
        const lx1 = cx + hw1 * f;
        const lw0 = 2 + z0 * 5;
        const lw1 = 2 + z1 * 5;
        ctx.beginPath();
        ctx.moveTo(lx0 - lw0, y0);
        ctx.lineTo(lx0 + lw0, y0);
        ctx.lineTo(lx1 + lw1, y1);
        ctx.lineTo(lx1 - lw1, y1);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Ink road edges
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx - topHalf, hy);
    ctx.lineTo(cx - botHalf, GLASS.y + GLASS.h);
    ctx.moveTo(cx + topHalf, hy);
    ctx.lineTo(cx + botHalf, GLASS.y + GLASS.h);
    ctx.moveTo(GLASS.x, hy);
    ctx.lineTo(GLASS.x + GLASS.w, hy);
    ctx.stroke();

    // Roadside Racing Trees & Vintage Billboards
    const sortedProps = [...this.roadProps].sort((a, b) => a.z - b.z);
    for (const p of sortedProps) {
      const pz = Math.pow(Math.max(0.02, p.z), 1.6);
      const y = hy + pz * (GLASS.y + GLASS.h - hy);
      const hw = topHalf + pz * (botHalf - topHalf);
      const sc = 0.28 + pz * 1.1;
      const x = cx + p.side * (hw + 52 * sc);

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sc, sc);
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3;

      if (p.kind === "tree") {
        ctx.fillStyle = "#7D5234";
        roundRectPath(ctx, -9, -46, 18, 48, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#488A56";
        ctx.beginPath();
        ctx.arc(0, -64, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = "#5B4A3E";
        ctx.fillRect(-5, -40, 10, 40);
        ctx.strokeRect(-5, -40, 10, 40);
        ctx.fillStyle = PALETTE.creamLight;
        roundRectPath(ctx, -44, -76, 88, 38, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = PALETTE.red;
        ctx.font = '900 15px "Bungee", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(p.label, 0, -57);
      }
      ctx.restore();
    }
  }

  _drawStormCloud(ctx, snap) {
    if (!this.stormCloud) return;
    const c = this.stormCloud;
    const bob = Math.sin(this.time * 4.5) * 5;
    const chargeRatio = c.energy / c.maxEnergy;
    const dx = (snap.x - c.x) / 82;
    const dy = (snap.y - c.y) / 48;
    const hovered = this.state === "playing" && !c.raining && dx * dx + dy * dy <= 1.0;

    ctx.save();
    ctx.translate(c.x, c.y + bob);

    // Electric aura glow as rain energy builds up!
    if (chargeRatio > 0 || c.raining) {
      const auraR = 76 + chargeRatio * 22 + Math.sin(this.time * 16) * 5;
      ctx.fillStyle = c.raining
        ? "rgba(110, 195, 255, 0.28)"
        : `rgba(124, 203, 255, ${(0.12 + chargeRatio * 0.24).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, auraR, auraR * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hover lock-on ring
    if (hovered) {
      ctx.save();
      ctx.strokeStyle = "#9EE0FF";
      ctx.lineWidth = 3.5;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.ellipse(0, 0, 82, 46, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const puffScale = 1 + c.flash * 0.14;
    ctx.scale(puffScale, puffScale);

    // 1930s Cuphead Puffy Storm Cloud silhouette
    ctx.fillStyle =
      c.flash > 0.2
        ? "#9EE0FF"
        : c.raining
        ? "#354961"
        : "#4A566B";
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.arc(-42, 6, 26, Math.PI * 0.5, Math.PI * 1.6);
    ctx.arc(-16, -16, 30, Math.PI * 0.9, Math.PI * 1.9);
    ctx.arc(20, -14, 28, Math.PI * 1.05, Math.PI * 2.05);
    ctx.arc(46, 6, 24, Math.PI * 1.4, Math.PI * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cute grumpy / surprised pie-cut cartoon eyes on storm cloud!
    drawPieEye(ctx, -14, 0, 7, 8.5, 0, 0.25);
    drawPieEye(ctx, 14, 0, 7, 8.5, 0, 0.25);
    // Expressive eyebrows
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-24, -10);
    ctx.lineTo(-6, -6);
    ctx.moveTo(24, -10);
    ctx.lineTo(6, -6);
    ctx.stroke();

    // Little golden cartoon lightning bolt crackling underneath when charged!
    if (chargeRatio >= 0.35 || c.raining) {
      ctx.fillStyle = PALETTE.truckYellowLight;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-4, 28);
      ctx.lineTo(8, 28);
      ctx.lineTo(2, 40);
      ctx.lineTo(10, 40);
      ctx.lineTo(-6, 56);
      ctx.lineTo(-2, 42);
      ctx.lineTo(-10, 42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    // Rain Energy Charge Bar below cloud (when not yet raining)
    if (!c.raining) {
      const bw = 112;
      const bh = 14;
      const bx = c.x - bw * 0.5;
      const by = c.y + bob + 38;
      ctx.save();
      ctx.fillStyle = "#2A2429";
      roundRectPath(ctx, bx, by, bw, bh, 7);
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      if (chargeRatio > 0) {
        ctx.fillStyle = "#62C4FF";
        roundRectPath(ctx, bx + 2, by + 2, (bw - 4) * chargeRatio, bh - 4, 5);
        ctx.fill();
      }
      ctx.font = '900 12px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = PALETTE.ink;
      const label = `⛈️ 射我下雨 ${c.energy}/${c.maxEnergy}`;
      ctx.strokeText(label, c.x, by + 27);
      ctx.fillStyle = "#C4ECFF";
      ctx.fillText(label, c.x, by + 27);
      ctx.restore();
    }
  }

  _drawRainEffect(ctx) {
    ctx.save();
    // Refreshing cool rain atmosphere tint across glass
    ctx.fillStyle = "rgba(65, 130, 185, 0.14)";
    ctx.fillRect(GLASS.x, GLASS.y, GLASS.w, GLASS.h);

    // Streaking cartoon raindrops
    ctx.strokeStyle = "rgba(210, 240, 255, 0.72)";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    for (const d of this.rainDrops) {
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.len * 0.22, d.y + d.len);
      ctx.stroke();
    }

    // Active Rain Cleaning countdown banner near top of windshield
    drawCartoonPanel(ctx, this.w * 0.5 - 148, GLASS.y + 62, 296, 36, 12, "#D6F1FF");
    ctx.fillStyle = PALETTE.blue;
    ctx.font = '900 15px "Noto Sans TC", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`🌧️ 下雨自動洗車中！剩餘 ${this.rainTimer.toFixed(1)}s`, this.w * 0.5, GLASS.y + 80);
    ctx.restore();
  }

  _drawShotTracers(ctx) {
    for (const tr of this.shotTracers) {
      const a = tr.life / tr.maxLife;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = PALETTE.truckYellowLight;
      ctx.lineWidth = 5 * a;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(tr.x0, tr.y0);
      ctx.lineTo(tr.x1, tr.y1);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawRivalCars(ctx, snap) {
    const active = this.rivals
      .filter((r) => r.active && r.respawnTimer <= 0)
      .sort((a, b) => a.y - b.y);
    for (const r of active) {
      const sc = 0.65 + ((r.y - GLASS.horizonY) / 140) * 0.38;
      const bounce = Math.abs(Math.sin(this.time * 12 + r.id * 2)) * 4;
      const dmgWobble = r.hp <= 2 ? Math.sin(this.time * 28 + r.id) * 0.08 : 0;
      const lean = Math.max(-0.08, Math.min(0.08, r.vx * 0.0003)) + dmgWobble;
      const hovered =
        this.state === "playing" &&
        Math.abs(snap.x - r.x) <= 68 * sc &&
        Math.abs(snap.y - (r.y - 30 * sc)) <= 54 * sc;

      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.scale(sc, sc);

      // Hover target lock-on brackets for shooting cars!
      if (hovered) {
        ctx.save();
        ctx.strokeStyle = PALETTE.redLight;
        ctx.lineWidth = 4;
        ctx.setLineDash([10, 6]);
        roundRectPath(ctx, -74, -88, 148, 114, 18);
        ctx.stroke();
        ctx.restore();
      }

      // Shadow
      ctx.fillStyle = "rgba(20, 14, 10, 0.34)";
      ctx.beginPath();
      ctx.ellipse(0, 22, 68, 14, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(0, -bounce);
      ctx.rotate(lean);

      // Recoil squash when shot!
      if (r.hitFlash > 0) {
        ctx.scale(1 + r.hitFlash * 0.12, 1 - r.hitFlash * 0.1);
      }

      // Cheeky rubber-hose villain arm popping out of roof/window when throwing!
      if (r.throwAnim > 0) {
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 7;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(0, -64);
        ctx.quadraticCurveTo(26, -98, 14, -108 - r.throwAnim * 12);
        ctx.stroke();
        ctx.fillStyle = PALETTE.creamLight;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(14, -108 - r.throwAnim * 12, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Rear tires
      ctx.fillStyle = "#241E1A";
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3.4;
      roundRectPath(ctx, -64, -2, 22, 26, 7);
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, 42, -2, 22, 26, 7);
      ctx.fill();
      ctx.stroke();

      // Car body (flashes cream/yellow on shot impact!)
      ctx.fillStyle = r.hitFlash > 0.25 ? PALETTE.truckYellowLight : r.color;
      roundRectPath(ctx, -60, -44, 120, 52, 16);
      ctx.fill();
      ctx.stroke();

      // Cabin roof
      ctx.fillStyle = PALETTE.creamLight;
      roundRectPath(ctx, -40, -76, 80, 36, 14);
      ctx.fill();
      ctx.stroke();

      // Rear window
      ctx.fillStyle = "#415463";
      roundRectPath(ctx, -32, -68, 64, 22, 8);
      ctx.fill();
      ctx.stroke();

      // Mischievous pie-cut taillight eyes (blink in shock when hit!)
      drawPieEye(ctx, -42, -24, 9.5, 11, 0, 0.25, r.hitFlash > 0.2);
      drawPieEye(ctx, 42, -24, 9.5, 11, 0, 0.25, r.hitFlash > 0.2);

      // Grinning chrome bumper + racing plate
      ctx.fillStyle = PALETTE.truckYellowLight;
      roundRectPath(ctx, -20, -26, 40, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.ink;
      ctx.font = '900 10px "Bungee", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(r.hp <= 2 ? "OOPS" : "HA-HA", 0, -17);

      // Vehicle HP Bar above roof (with exact HP numbers, 10–20 HP!)
      if (r.hp < r.maxHp || hovered) {
        const bw = 104;
        const bh = 15;
        ctx.fillStyle = "#2A201B";
        roundRectPath(ctx, -bw * 0.5, -102, bw, bh, 7);
        ctx.fill();
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 2.4;
        ctx.stroke();
        const hpRatio = r.hp / r.maxHp;
        ctx.fillStyle = hpRatio > 0.5 ? PALETTE.truckYellow : PALETTE.redLight;
        if (hpRatio > 0) {
          roundRectPath(ctx, -bw * 0.5 + 2, -100, (bw - 4) * hpRatio, bh - 4, 5);
          ctx.fill();
        }
        ctx.fillStyle = PALETTE.creamLight;
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 3;
        ctx.font = '900 11px "Bungee", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const hpTxt = `${r.hp}/${r.maxHp}`;
        ctx.strokeText(hpTxt, 0, -94);
        ctx.fillText(hpTxt, 0, -94);
      }

      ctx.restore();
    }
  }

  _drawPowerUps(ctx) {
    for (const pu of this.powerUps) {
      const blink = pu.life < 2.2 && Math.floor(this.time * 14) % 2 === 0;
      if (blink) continue;
      const bob = Math.sin(this.time * 7 + pu.age * 3) * 6;
      const pulse = 1 + Math.sin(this.time * 10) * 0.09;

      ctx.save();
      ctx.translate(pu.x, pu.y + bob);
      ctx.scale(pulse, pulse);

      // Radiant golden 1930s comic starburst badge!
      drawComicStarburst(ctx, 0, 0, 34, 22, 10, PALETTE.truckYellowLight, PALETTE.ink, this.time * 2.2);

      // Inner red racing medallion
      ctx.fillStyle = PALETTE.red;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Lightning bolt icon inside medallion
      ctx.fillStyle = PALETTE.truckYellowLight;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(2, -11);
      ctx.lineTo(-7, 1);
      ctx.lineTo(-1, 1);
      ctx.lineTo(-4, 11);
      ctx.lineTo(7, -1);
      ctx.lineTo(1, -1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Crisp pickup label below badge
      ctx.font = '900 13px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = PALETTE.ink;
      ctx.strokeText("⚡ 射速UP!", 0, 34);
      ctx.fillStyle = PALETTE.truckYellowLight;
      ctx.fillText("⚡ 射速UP!", 0, 34);

      ctx.restore();
    }
  }

  /**
   * FINAL BOSS: 1930s Cuphead Giant Gravel Dump Truck (巨型砂石車 · 1000 HP · 2D X+Y Motion!)
   */
  _drawBossGravelTruck(ctx, snap) {
    const b = this.boss;
    if (!b) return;
    const enraged = b.hp <= 300;
    const bsc = this._bossScaleAtY(b.y);
    const bounce = Math.abs(Math.sin(this.time * 10)) * 6 * bsc;
    const wobble = enraged ? Math.sin(this.time * 28) * 0.05 : Math.max(-0.06, Math.min(0.06, b.vx * 0.0002));
    const drawY = b.y + b.enterOffset;
    const hovered =
      this.state === "playing" &&
      this.bossIntroTimer <= 0 &&
      Math.abs(snap.x - b.x) <= 145 * bsc &&
      Math.abs(snap.y - (drawY - 68 * bsc)) <= 96 * bsc;

    ctx.save();
    ctx.translate(b.x, drawY);
    ctx.scale(bsc, bsc);

    // Massive monster road shadow
    ctx.fillStyle = "rgba(18, 12, 8, 0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 38, 152, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hover lock-on frame
    if (hovered) {
      ctx.save();
      ctx.strokeStyle = PALETTE.redLight;
      ctx.lineWidth = 4.5;
      ctx.setLineDash([12, 7]);
      roundRectPath(ctx, -148, -162, 296, 196, 22);
      ctx.stroke();
      ctx.restore();
    }

    ctx.translate(0, -bounce / bsc);
    ctx.rotate(wobble);
    if (b.hitFlash > 0) {
      ctx.scale(1 + b.hitFlash * 0.05, 1 - b.hitFlash * 0.04);
    }

    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 4;

    // Towering Twin Chrome Diesel Exhaust Smokestacks!
    ctx.fillStyle = "#5B544E";
    for (const sx of [-102, 86]) {
      roundRectPath(ctx, sx, -158, 16, 86, 6);
      ctx.fill();
      ctx.stroke();
      // Flared stack rim
      roundRectPath(ctx, sx - 3, -164, 22, 10, 4);
      ctx.fill();
      ctx.stroke();
    }

    // Giant Dual Monster Tires on both sides!
    ctx.fillStyle = "#221C18";
    for (const tx of [-128, -98, 72, 102]) {
      roundRectPath(ctx, tx, 2, 26, 42, 8);
      ctx.fill();
      ctx.stroke();
    }

    // Mound of Cartoon Gravel & Boulders piled high in the Dump Bed!
    ctx.fillStyle = "#8B7D6B";
    ctx.beginPath();
    ctx.arc(-62, -118, 30, 0, Math.PI * 2);
    ctx.arc(-18, -132, 34, 0, Math.PI * 2);
    ctx.arc(28, -128, 32, 0, Math.PI * 2);
    ctx.arc(68, -116, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Giant Hydraulic Dump Bed Body (Heavy Industrial Amber/Steel — flashes on hit/rage!)
    ctx.fillStyle =
      b.hitFlash > 0.25
        ? PALETTE.truckYellowLight
        : enraged && Math.floor(this.time * 10) % 2 === 0
        ? "#D94A38"
        : "#C9851A";
    roundRectPath(ctx, -126, -122, 252, 132, 16);
    ctx.fill();
    ctx.stroke();

    // Steel structural vertical ribs on dump tailgate
    ctx.fillStyle = "#8C5811";
    for (const rx of [-88, -32, 24, 80]) {
      roundRectPath(ctx, rx, -114, 14, 114, 4);
      ctx.fill();
      ctx.stroke();
    }

    // Hydraulic Launch Hatch (opens wide when hurling Giant Balloons!)
    const hatchOpen = b.throwAnim * 24;
    ctx.fillStyle = "#261E1A";
    roundRectPath(ctx, -64, -104 - hatchOpen * 0.4, 128, 44 + hatchOpen * 0.4, 10);
    ctx.fill();
    ctx.stroke();

    // Giant Angry Cuphead Pie-Cut Eyes glaring from the tailgate!
    drawPieEye(ctx, -84, -74, 16, 19, 0, 0.3, b.hitFlash > 0.2);
    drawPieEye(ctx, 84, -74, 16, 19, 0, 0.3, b.hitFlash > 0.2);

    // Furious heavy steel eyebrows
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-108, -94);
    ctx.lineTo(-64, -84);
    ctx.moveTo(108, -94);
    ctx.lineTo(64, -84);
    ctx.stroke();

    // Big Red Warning Plate: "大頭目・砂石車"
    ctx.fillStyle = PALETTE.red;
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, -78, -50, 156, 30, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.truckYellowLight;
    ctx.font = '900 16px "Noto Sans TC", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(enraged ? "🔥 狂暴砂石車 🔥" : "★ 巨型砂石車 ★", 0, -35);

    // Black & Yellow Industrial Hazard Bumper Stripes!
    ctx.fillStyle = PALETTE.truckYellow;
    roundRectPath(ctx, -132, -8, 264, 22, 7);
    ctx.fill();
    ctx.save();
    roundRectPath(ctx, -132, -8, 264, 22, 7);
    ctx.clip();
    ctx.fillStyle = PALETTE.ink;
    for (let hx = -140; hx < 145; hx += 28) {
      ctx.beginPath();
      ctx.moveTo(hx, -8);
      ctx.lineTo(hx + 14, -8);
      ctx.lineTo(hx + 4, 14);
      ctx.lineTo(hx - 10, 14);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.5;
    roundRectPath(ctx, -132, -8, 264, 22, 7);
    ctx.stroke();

    ctx.restore();

    // Prominent Top-of-Windshield Boss HP Bar!
    const bw = 440;
    const bh = 28;
    const bx = this.w * 0.5 - bw * 0.5;
    const by = GLASS.y + 106;
    drawCartoonPanel(ctx, bx - 10, by - 26, bw + 20, bh + 34, 14, PALETTE.creamLight);
    ctx.textAlign = "left";
    ctx.fillStyle = PALETTE.red;
    ctx.font = '900 13px "Noto Sans TC", sans-serif';
    ctx.fillText("🚛 最終大頭目：巨型砂石車", bx, by - 9);
    ctx.textAlign = "right";
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '900 14px "Bungee", sans-serif';
    ctx.fillText(`HP ${b.hp} / ${b.maxHp}`, bx + bw, by - 9);

    ctx.fillStyle = "#2A201B";
    roundRectPath(ctx, bx, by, bw, bh - 8, 9);
    ctx.fill();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    const ratio = b.hp / b.maxHp;
    if (ratio > 0) {
      const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      grad.addColorStop(0, PALETTE.red);
      grad.addColorStop(1, PALETTE.truckYellow);
      ctx.fillStyle = grad;
      roundRectPath(ctx, bx + 2, by + 2, (bw - 4) * ratio, bh - 12, 7);
      ctx.fill();
    }
  }

  _drawProjectile(ctx, p, snap) {
    const cfg = ITEM_CONFIGS[p.kind];
    const hitRadius = 46 + p.scale * 34;
    const isHovered = this.state === "playing" && Math.hypot(snap.x - p.x, snap.y - p.y) <= hitRadius;

    ctx.save();
    ctx.translate(p.x, p.y);

    // Highlight lock-on ring when cursor is over projectile (instant Click-to-Smash feedback!)
    if (isHovered) {
      ctx.save();
      ctx.strokeStyle = PALETTE.truckYellowLight;
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, 32 * p.scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.rotate(p.rot);
    ctx.scale(p.scale, p.scale);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.2;

    if (p.kind === "betel") {
      // Hilarious 1930s Cuphead GIANT FIBROUS BETEL NUT SPIT GLOB (巨大檳榔渣)!
      ctx.fillStyle = "#B51A16";
      ctx.beginPath();
      const lobes = 10;
      for (let i = 0; i <= lobes * 2; i++) {
        const a = (i / (lobes * 2)) * Math.PI * 2;
        const rad = i % 2 === 0 ? 27 : 18;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Fibrous betel husk strands + betel leaf green flecks!
      ctx.fillStyle = "#4A2511";
      ctx.beginPath();
      ctx.ellipse(-9, 10, 6, 3.5, 0.4, 0, Math.PI * 2);
      ctx.ellipse(11, -9, 5, 3, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#4E8A3E";
      ctx.beginPath();
      ctx.ellipse(10, 10, 5.5, 3, 0.6, 0, Math.PI * 2);
      ctx.ellipse(-11, -9, 4.5, 2.8, -0.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === "egg") {
      // 1930s Cartoon Egg!
      ctx.fillStyle = cfg.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = cfg.highlight;
      ctx.beginPath();
      ctx.ellipse(-6, -8, 4.5, 8, -0.3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Bouncy Balloon (Water / Red / Ink) with tied knot at bottom!
      ctx.fillStyle = cfg.color;
      ctx.beginPath();
      ctx.moveTo(0, 22);
      ctx.lineTo(-7, 29);
      ctx.lineTo(7, 29);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(0, 0, 21, 23, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Glossy highlight
      ctx.fillStyle = cfg.highlight;
      ctx.beginPath();
      ctx.ellipse(-8, -8, 5.5, 9, -0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cheeky 1930s Cartoon Face on every flying projectile!
    drawPieEye(ctx, -6, -1, 4.5, 5.5, 0, 0.2);
    drawPieEye(ctx, 6, -1, 4.5, 5.5, 0, 0.2);
    ctx.strokeStyle = p.kind === "ink" ? PALETTE.creamLight : PALETTE.ink;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 7, 5, 0.1, Math.PI - 0.1);
    ctx.stroke();

    ctx.restore();

    // Flashing urgent warning badge above incoming Giant Betel Nut Spit!
    if (p.isBetel) {
      ctx.save();
      ctx.font = '900 15px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = PALETTE.ink;
      const warn = "🩸 巨大檳榔渣！快擊碎！";
      ctx.strokeText(warn, p.x, p.y - 34 * p.scale);
      ctx.fillStyle = PALETTE.truckYellowLight;
      ctx.fillText(warn, p.x, p.y - 34 * p.scale);
      ctx.restore();
    }
  }

  _drawCarInteriorFrame(ctx, snap) {
    // 1. Roof Headliner & Curved A-Pillars framing the windshield
    ctx.save();
    ctx.fillStyle = "#2E241F";
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 4;

    // Top roof bar
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(this.w, 0);
    ctx.lineTo(this.w, GLASS.y);
    ctx.lineTo(GLASS.x + GLASS.w - 36, GLASS.y);
    ctx.quadraticCurveTo(this.w * 0.5, GLASS.y - 16, GLASS.x + 36, GLASS.y);
    ctx.lineTo(0, GLASS.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Left A-pillar
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(GLASS.x + 36, GLASS.y);
    ctx.lineTo(GLASS.x, GLASS.y + GLASS.h);
    ctx.lineTo(0, GLASS.y + GLASS.h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Right A-pillar
    ctx.beginPath();
    ctx.moveTo(this.w, 0);
    ctx.lineTo(this.w, GLASS.y + GLASS.h);
    ctx.lineTo(GLASS.x + GLASS.w, GLASS.y + GLASS.h);
    ctx.lineTo(GLASS.x + GLASS.w - 36, GLASS.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 2. Vintage Rearview Mirror + Swaying 1930s Fuzzy Dice!
    ctx.save();
    ctx.translate(this.w * 0.5, GLASS.y - 6);
    // Stem
    ctx.fillStyle = "#4A3C35";
    ctx.fillRect(-5, 0, 10, 22);
    ctx.strokeRect(-5, 0, 10, 22);

    // Dangling Fuzzy Dice swaying with trackball velocity!
    ctx.save();
    ctx.translate(0, 32);
    ctx.rotate(this.diceSway);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-10, 34);
    ctx.moveTo(0, 0);
    ctx.lineTo(12, 42);
    ctx.stroke();
    for (const [dx, dy] of [[-10, 34], [12, 42]]) {
      ctx.fillStyle = PALETTE.red;
      roundRectPath(ctx, dx - 9, dy - 9, 18, 18, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.creamLight;
      ctx.beginPath();
      ctx.arc(dx - 3, dy - 3, 2, 0, Math.PI * 2);
      ctx.arc(dx + 3, dy + 3, 2, 0, Math.PI * 2);
      ctx.arc(dx, dy, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Mirror housing
    ctx.fillStyle = PALETTE.cream;
    roundRectPath(ctx, -72, 16, 144, 34, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#A9C8CC";
    roundRectPath(ctx, -64, 21, 128, 24, 8);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 3. Classic 1930s Car Dashboard (Bottom Area: y = 512..680)
    const dashY = GLASS.y + GLASS.h - 4;
    ctx.fillStyle = "#7D2C24"; // Rich vintage crimson leather dash!
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(0, dashY);
    ctx.quadraticCurveTo(this.w * 0.5, dashY - 22, this.w, dashY);
    ctx.lineTo(this.w, this.h);
    ctx.lineTo(0, this.h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cream trim strip across dashboard
    ctx.fillStyle = PALETTE.cream;
    ctx.fillRect(0, dashY + 26, this.w, 12);
    ctx.strokeRect(0, dashY + 26, this.w, 12);

    // 4. Vintage Steering Wheel (Bottom Left)
    ctx.save();
    const wheelX = 215;
    const wheelY = 642;
    const wheelRot = Math.sin(this.time * 3.8) * 0.1 + Math.max(-0.22, Math.min(0.22, snap.vx * 0.00025));
    ctx.translate(wheelX, wheelY);
    ctx.rotate(wheelRot);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.arc(0, 0, 114, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.cream;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(0, 0, 114, 0, Math.PI * 2);
    ctx.stroke();
    // Spokes
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(-108, 0);
    ctx.lineTo(108, 0);
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 108);
    ctx.stroke();
    // Center horn hub
    ctx.fillStyle = PALETTE.truckYellow;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '900 10px "Bungee", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("GP", 0, 1);
    ctx.restore();

    // 5. Center & Right Dashboard Gauges: VISIBILITY METER + SCORE + JUKEBOX!
    // Visibility Meter Gauge (CRITICAL HUD!)
    const visDanger = this.visibility <= 35;
    drawCartoonPanel(
      ctx,
      380,
      542,
      300,
      116,
      18,
      visDanger && Math.floor(this.time * 8) % 2 === 0 ? "#FFD2CC" : PALETTE.creamLight
    );
    ctx.textAlign = "left";
    ctx.fillStyle = visDanger ? PALETTE.red : PALETTE.teal;
    ctx.font = '900 14px "Noto Sans TC", sans-serif';
    ctx.fillText(visDanger ? "⚠️ 視線危險！快刷玻璃！" : "✨ 擋風玻璃視線清晰度", 400, 568);

    ctx.fillStyle = visDanger ? PALETTE.red : PALETTE.ink;
    ctx.font = '900 34px "Bungee", sans-serif';
    ctx.fillText(`${this.visibility}%`, 400, 608);

    // Visibility progress bar
    const barX = 400;
    const barY = 622;
    const barW = 260;
    const barH = 20;
    ctx.fillStyle = "#3A2E28";
    roundRectPath(ctx, barX, barY, barW, barH, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    const fillW = Math.max(0, (this.visibility / 100) * (barW - 4));
    ctx.fillStyle =
      this.visibility > 60
        ? PALETTE.tealLight
        : this.visibility > 30
        ? PALETTE.truckYellow
        : PALETTE.redLight;
    if (fillW > 2) {
      roundRectPath(ctx, barX + 2, barY + 2, fillW, barH - 4, 8);
      ctx.fill();
    }

    // Score, Boss Progress & Rapid-Fire Odometer Card
    drawCartoonPanel(ctx, 704, 542, 386, 116, 18, PALETTE.creamLight);
    ctx.textAlign = "left";
    ctx.fillStyle = PALETTE.red;
    ctx.font = '900 13px "Noto Sans TC", sans-serif';
    ctx.fillText("得分 SCORE", 724, 567);

    ctx.fillStyle = PALETTE.ink;
    ctx.font = '900 32px "Bungee", sans-serif';
    ctx.fillText(String(this.score), 724, 602);

    // Boss HP or Destroyed Cars progress (0/10 to summon Boss!) on right half of score panel
    ctx.textAlign = "right";
    ctx.fillStyle = PALETTE.red;
    ctx.font = '900 14px "Noto Sans TC", sans-serif';
    ctx.fillText(
      this.boss
        ? `🚛 BOSS HP ${this.boss.hp}/${this.boss.maxHp}`
        : `💥 消滅車輛 ${this.carsDestroyed}/${TARGET_CARS_TO_BOSS}`,
      1070,
      567
    );

    // Live Rapid-Fire Rate indicator on right side of Score panel!
    const isMaxRate = this.fireRate >= MAX_FIRE_RATE;
    ctx.textAlign = "right";
    ctx.fillStyle = isMaxRate ? PALETTE.red : PALETTE.blue;
    ctx.font = '900 13px "Noto Sans TC", sans-serif';
    ctx.fillText(
      isMaxRate ? `🔥 射速 MAX ${MAX_FIRE_RATE}/s` : `⚡ 射速 ${this.fireRate}/s`,
      1070,
      598
    );

    // Spinning mini vinyl & Racing Track name inside dashboard
    const curTrack = this.audio.getCurrentTrack();
    if (curTrack) {
      ctx.textAlign = "left";
      ctx.fillStyle = PALETTE.ink;
      ctx.font = '900 13px "Noto Sans TC", sans-serif';
      ctx.fillText(`🏁 ${curTrack.title}`, 724, 640);
    }

    // Track Switch Toast Banner
    if (this.trackBannerTimer > 0 && this.trackBannerText) {
      const alpha = Math.min(1, this.trackBannerTimer / 0.5);
      ctx.save();
      ctx.globalAlpha = alpha;
      drawCartoonPanel(ctx, this.w * 0.5 - 165, 112, 330, 36, 12, PALETTE.truckYellowLight);
      ctx.fillStyle = PALETTE.ink;
      ctx.font = '900 14px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.trackBannerText, this.w * 0.5, 130);
      ctx.restore();
    }

    ctx.restore();
  }

  _drawParticlesAndTexts(ctx) {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.kind === "starburst") {
        const s = 0.65 + (1 - alpha) * 0.7;
        drawComicStarburst(ctx, p.x, p.y, p.r * s, p.r * 0.52 * s, 9, p.color, PALETTE.ink, p.rot);
      } else if (p.kind === "ring") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1.4 - alpha * 0.4), 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === "bubble") {
        ctx.fillStyle = "rgba(255,255,255,0.65)";
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * alpha, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * alpha, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    for (const f of this.floatTexts) {
      const alpha = Math.min(1, (f.life / f.maxLife) * 1.4);
      const pop = f.life > f.maxLife * 0.82 ? 1.16 : 1.0;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(f.x, f.y);
      ctx.scale(pop, pop);
      ctx.font = `900 ${f.size}px "Noto Sans TC", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 6;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineJoin = "round";
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
  }

  /**
   * 1930s Cuphead Cartoon Sponge / Squeegee + Precision Smash Reticle Cursor!
   */
  _drawSqueegeeCursor(ctx, snap) {
    ctx.save();
    ctx.translate(snap.x, snap.y);

    // Precision click-to-smash crosshair ring
    ctx.strokeStyle = snap.leftFlash > 0.1 ? PALETTE.redLight : "rgba(255, 224, 102, 0.9)";
    ctx.lineWidth = snap.leftFlash > 0.1 ? 4 : 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(this.squeegeeAngle);
    const squeeze = snap.leftFlash > 0.1 ? 0.86 : this.isScrubbing ? 1.08 : 1.0;
    ctx.scale(squeeze, squeeze);

    // Classic Yellow Cartoon Sponge / Squeegee Head
    ctx.fillStyle = PALETTE.truckYellowLight;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    roundRectPath(ctx, -26, -15, 52, 22, 8);
    ctx.fill();
    ctx.stroke();

    // Rubber squeegee wiper blade edge (teal)
    ctx.fillStyle = PALETTE.teal;
    roundRectPath(ctx, -28, -19, 56, 8, 4);
    ctx.fill();
    ctx.stroke();

    // Wooden handle + Mickey white glove grip
    ctx.fillStyle = PALETTE.red;
    roundRectPath(ctx, -7, 7, 14, 24, 5);
    ctx.fill();
    ctx.stroke();

    // Cute sponge pores
    ctx.fillStyle = "rgba(180, 120, 20, 0.45)";
    for (const [px, py] of [[-14, -4], [0, -2], [13, -5]]) {
      ctx.beginPath();
      ctx.arc(px, py, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

