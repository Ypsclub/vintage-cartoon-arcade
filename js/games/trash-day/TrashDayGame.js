import {
  PALETTE,
  drawPieEye,
  drawComicStarburst,
  drawCartoonPanel,
  roundRectPath,
  drawAnnouncerBanner,
  drawFilmOverlay,
} from "../../engine/retro-fx.js";

const HORIZON_Y = 205;
const TRUCK_Y = 342;
const TRUCK_MIN_Y = 266; // Farther away toward horizon (smaller target, harder!)
const TRUCK_MAX_Y = 442; // Closer to scooter (braking near player)
const PLAYER_Y = 588;
const ARCADE_DURATION = 75; // seconds

const SHOP_SIGNS = [
  { text: "柑仔店", bg: "#CF3D32", fg: "#FBF4E4" },
  { text: "冰果室", bg: "#2E8477", fg: "#FFE066" },
  { text: "老茶室", bg: "#D6930B", fg: "#1E1612" },
  { text: "理髮廳", bg: "#2E67A8", fg: "#FBF4E4" },
  { text: "機車行", bg: "#8F3B2E", fg: "#FFE066" },
  { text: "豆花攤", bg: "#49A899", fg: "#1E1612" },
];

export class TrashDayGame {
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

    this.mode = "arcade"; // 'arcade' (75s) or 'endless' (5 hearts)
    this.state = "menu"; // 'menu' | 'intro' | 'playing' | 'paused' | 'gameover'

    this.time = 0;
    this.roadScroll = 0;
    this.introTimer = 0;

    // Score & Stats
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.hits = 0;
    this.perfectHits = 0;
    this.throws = 0;
    this.pedHits = 0;
    this.carHits = 0;
    this.carsDodged = 0;
    this.junkHits = 0;
    this.hearts = 5;
    this.timeLeft = ARCADE_DURATION;
    this.elapsedTime = 0;
    this.rushMode = false;

    // Progressive interference stage flags (unlock over playtime or score!)
    this.carsUnlocked = false;
    this.pedAttackUnlocked = false;
    this.difficultyLevel = 1;

    // Entities
    this.player = {
      x: this.w * 0.5,
      vx: 0,
      tilt: 0,
      throwAnim: 0,
      cooldown: 0,
      bagCounter: 0,
      nextIsGolden: false,
      invulnTimer: 0,
      hitSpin: 0,
    };

    this.truck = {
      x: this.w * 0.5,
      y: TRUCK_Y,
      vx: 0,
      vy: 0,
      targetX: this.w * 0.5,
      targetY: TRUCK_Y,
      swerveTimer: 1.5,
      depthTimer: 1.8,
      turnSignal: 0, // -1 left, 0 none, 1 right
      depthSignal: 0, // -1 accelerating away (up), 0 steady, 1 braking closer (down)
      hitReact: 0,
      happyTimer: 0,
      compactorPhase: 0,
      noteTimer: 0,
      boostPuffTimer: 0,
    };

    this.bags = [];
    this.pedestrians = [];
    this.pedSpawnTimer = 1.4;
    this.oncomingCars = [];
    this.carSpawnTimer = 3.2;
    this.enemyJunk = [];
    this.pedAttackCooldown = 2.0;
    this.particles = [];
    this.floatTexts = [];
    this.musicNotes = [];
    this.exhaustPuffs = [];
    this.exhaustTimer = 0;

    // Track toast banner when jukebox rotates songs
    this.trackBannerText = "";
    this.trackBannerTimer = 0;

    // Screen shake & hit flash
    this.shakeTime = 0;
    this.shakeMag = 0;

    // Scenery buildings along left & right sidewalks (depth z from 0.05 to 1.0)
    this.scenery = [];
    this._initScenery();

    // Subscribe to jukebox track rotation notifications
    this._unsubTrackChange = this.audio.onTrackChange((track) => {
      if (this.state === "playing" || this.state === "intro") {
        this.trackBannerText = `🎵 現正播放：${track.title}`;
        this.trackBannerTimer = 2.8;
      }
    });

    // Wire trackball left-click to throw
    this._unsubLeftDown = this.trackball.onLeftDown((snap) => {
      if (this.state === "playing") {
        this._attemptThrow(snap);
      }
    });

    this._rafId = null;
    this._lastTs = 0;
    this._running = false;
  }

  _initScenery() {
    this.scenery = [];
    for (let i = 0; i < 8; i++) {
      const z = (i + 0.3) / 8;
      this.scenery.push(this._makeSceneryItem(-1, z, i));
      this.scenery.push(this._makeSceneryItem(1, z + 0.06, i + 3));
    }
  }

  _makeSceneryItem(side, z, seed) {
    const sign = SHOP_SIGNS[seed % SHOP_SIGNS.length];
    const colors = ["#E6CFA8", "#DFC092", "#D9B98A", "#EAD6B5"];
    return {
      side, // -1 left, 1 right
      z,
      kind: seed % 3 === 0 ? "tree" : "shop",
      color: colors[seed % colors.length],
      roofColor: seed % 2 === 0 ? PALETTE.red : PALETTE.teal,
      sign,
      heightScale: 0.88 + ((seed * 37) % 28) / 100,
    };
  }

  /**
   * Computes left and right asphalt edges at a given screen Y.
   */
  _roadBoundsAtY(y) {
    const t = Math.max(0, Math.min(1, (y - HORIZON_Y) / (this.h - HORIZON_Y)));
    const halfW = 165 + t * 270;
    const cx = this.w * 0.5;
    return {
      left: cx - halfW,
      right: cx + halfW,
      width: halfW * 2,
      t,
    };
  }

  start() {
    this._running = true;
    this._lastTs = performance.now();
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
      this.audio.startGarbageTruckMusic();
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
        <h2 class="overlay-title">怎麼玩《倒垃圾了》？</h2>
        <p class="overlay-sub">善用滑鼠移動軌跡 + 左鍵精準時機，化身台灣倒垃圾達人！</p>
        <div class="rules-grid">
          <div class="rule-box">
            <strong>🖱️ 滑鼠移動瞄準</strong>
            <p>控制機車左右閃避移動，並即時拉出虛線投擲拋物線；快速滑動甩投還能帶出<strong>曲球弧線預判</strong>！</p>
          </div>
          <div class="rule-box">
            <strong>🖱️ 左鍵點擊時機</strong>
            <p>看準<strong>上下前後與左右穿梭</strong>的台灣垃圾車後斗，在拋物線落點對準車斗時<strong>按下左鍵</strong>丟出垃圾袋！</p>
          </div>
          <div class="rule-box">
            <strong>⭐ 連擊與黃金大包</strong>
            <p>丟中垃圾車累積得分與連擊倍率；正中紅心與甩球投擲再加分！每連中 4 包獲得 <strong>黃金大包 (2.5倍分)</strong>。</p>
          </div>
          <div class="rule-box">
            <strong>⚠️ 漸進干擾：來車 & 路人反擊！</strong>
            <p>前期先熱身；隨著時間與分數累積，會陸續出現<strong>對向來車（撞車 -100／擦身閃車 +40）</strong>，以及<strong>路人朝你亂丟香蕉皮與垃圾（被砸中 -60）</strong>，記得看準紅圈閃避！</p>
          </div>
        </div>
        <div class="mode-row">
          <button id="ov-close-help" class="retro-btn yellow" type="button">
            ${wasPlaying ? "▶ 繼續倒垃圾！" : "✔ 我懂了！"}
          </button>
        </div>
      </div>
    `;
    this.overlayEl.querySelector("#ov-close-help").addEventListener("click", () => {
      this.audio.playClick();
      if (wasPlaying) {
        this.state = "playing";
        this.overlayEl.classList.add("hidden");
        this.audio.startGarbageTruckMusic();
      } else {
        this.showStartOverlay();
      }
    });
  }

  showStartOverlay() {
    this.state = "menu";
    this.audio.stopMusic();
    this.overlayEl.classList.remove("hidden");
    this.overlayEl.innerHTML = `
      <div class="overlay-card">
        <span class="overlay-kicker">★ 小遊戲 1 · 1930s 茶杯頭復古卡通風 ★</span>
        <h2 class="overlay-title">倒垃圾了！</h2>
        <p class="overlay-sub">「給愛麗絲」響起啦！快騎上歐兜邁，用滑鼠把垃圾精準甩進垃圾車！</p>
        <div class="rules-grid">
          <div class="rule-box">
            <strong>🖱️ 滑鼠瞄準與甩投</strong>
            <p>移動滑鼠控制機車與投擲落點，滑動同時點左鍵可觸發<strong>「弧線甩投」</strong>額外加分！</p>
          </div>
          <div class="rule-box">
            <strong>🚚 上下左右穿梭的垃圾車</strong>
            <p>垃圾車會變換車道並忽遠忽近加減速！注意方向燈與煞車燈預告，遠距離命中還享<strong>遠投加分</strong>！</p>
          </div>
          <div class="rule-box">
            <strong>🚕 漸進干擾：來車與路人丟垃圾</strong>
            <p>前期無車熱身，分數或時間累積後會依序解鎖<strong>對向來車（撞車 -100）</strong>與<strong>路人丟垃圾攻擊（被砸 -60）</strong>，記得靈活閃避！</p>
          </div>
          <div class="rule-box">
            <strong>🎵 4 首復古神曲自動輪播</strong>
            <p>收錄給愛麗絲、少女的祈禱、茶杯頭爵士與老街快步舞！可自動輪播或點上方「換曲」隨時切換。</p>
          </div>
        </div>
        <div class="mode-row">
          <button id="ov-start-arcade" class="retro-btn" type="button">
            🔥 街機計時挑戰（75 秒）
          </button>
          <button id="ov-start-endless" class="retro-btn teal" type="button">
            🛵 無盡倒垃圾（5 顆心）
          </button>
        </div>
      </div>
    `;

    this.overlayEl.querySelector("#ov-start-arcade").addEventListener("click", () => {
      this.audio.unlock();
      this.audio.playStartFanfare();
      this._beginMatch("arcade");
    });

    this.overlayEl.querySelector("#ov-start-endless").addEventListener("click", () => {
      this.audio.unlock();
      this.audio.playStartFanfare();
      this._beginMatch("endless");
    });
  }

  _showPauseOverlay() {
    this.overlayEl.classList.remove("hidden");
    this.overlayEl.innerHTML = `
      <div class="overlay-card">
        <span class="overlay-kicker">暫停中 PAUSED</span>
        <h2 class="overlay-title">先喘口氣！</h2>
        <p class="overlay-sub">目前分數：<strong>${this.score}</strong> 分 ｜ 最高連擊：<strong>${this.maxCombo}x</strong></p>
        <div class="mode-row">
          <button id="ov-resume" class="retro-btn yellow" type="button">▶ 繼續遊戲</button>
          <button id="ov-restart" class="retro-btn" type="button">↻ 重新開始</button>
          <button id="ov-mode-menu" class="retro-btn secondary" type="button">📋 切換模式</button>
        </div>
      </div>
    `;
    this.overlayEl.querySelector("#ov-resume").addEventListener("click", () => {
      this.audio.playClick();
      this.togglePause();
    });
    this.overlayEl.querySelector("#ov-restart").addEventListener("click", () => {
      this.audio.playStartFanfare();
      this._beginMatch(this.mode);
    });
    this.overlayEl.querySelector("#ov-mode-menu").addEventListener("click", () => {
      this.audio.playClick();
      this.showStartOverlay();
    });
  }

  _showGameOverOverlay(isNewRecord) {
    const accuracy = this.throws > 0 ? Math.round((this.hits / this.throws) * 100) : 0;
    let grade = "C";
    let comment = "多練習滑鼠甩投節奏，下次一定更準！";
    if (this.score >= 2800) {
      grade = "S";
      comment = "神乎其技！你是全台灣最狂的倒垃圾傳說！";
    } else if (this.score >= 2000) {
      grade = "A+";
      comment = "太神啦！清潔隊都想幫你鼓掌！";
    } else if (this.score >= 1300) {
      grade = "A";
      comment = "節奏穩健，垃圾不落地的模範市民！";
    } else if (this.score >= 700) {
      grade = "B";
      comment = "手感不錯！抓準方向燈預告就能連擊飆分！";
    }

    this.audio.playGameOver(grade === "S" || grade === "A+" || grade === "A");

    this.overlayEl.classList.remove("hidden");
    this.overlayEl.innerHTML = `
      <div class="overlay-card">
        <span class="overlay-kicker">${this.mode === "arcade" ? "收隊啦！TIME'S UP!" : "倒垃圾結束！"}</span>
        <h2 class="overlay-title">今日倒垃圾成績單</h2>
        ${isNewRecord ? `<div class="new-record-pill">🏆 刷新最高分紀錄！</div>` : ""}
        <p class="overlay-sub">${comment}</p>
        <div class="scorecard-grade-wrap">
          <div class="grade-stamp">
            <span>RANK</span>
            <strong>${grade}</strong>
          </div>
          <div class="stats-table">
            <div class="stat-cell good"><span>總得分</span><strong>${this.score}</strong></div>
            <div class="stat-cell"><span>最高連擊</span><strong>${this.maxCombo}x</strong></div>
            <div class="stat-cell good"><span>成功丟進</span><strong>${this.hits} 袋 (${accuracy}%)</strong></div>
            <div class="stat-cell good"><span>成功閃車</span><strong>${this.carsDodged} 輛</strong></div>
            <div class="stat-cell bad"><span>撞車 / 被砸</span><strong>${this.carHits} / ${this.junkHits} 次</strong></div>
            <div class="stat-cell bad"><span>砸到行人</span><strong>${this.pedHits} 人</strong></div>
          </div>
        </div>
        <div class="mode-row">
          <button id="ov-play-again" class="retro-btn" type="button">↻ 再來一局！</button>
          <button id="ov-switch-mode" class="retro-btn yellow" type="button">🎮 切換模式</button>
        </div>
      </div>
    `;

    this.overlayEl.querySelector("#ov-play-again").addEventListener("click", () => {
      this.audio.playStartFanfare();
      this._beginMatch(this.mode);
    });
    this.overlayEl.querySelector("#ov-switch-mode").addEventListener("click", () => {
      this.audio.playClick();
      this.showStartOverlay();
    });
  }

  _beginMatch(mode) {
    this.mode = mode;
    this.state = "intro";
    this.introTimer = 1.45;

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.hits = 0;
    this.perfectHits = 0;
    this.throws = 0;
    this.pedHits = 0;
    this.carHits = 0;
    this.carsDodged = 0;
    this.junkHits = 0;
    this.hearts = 5;
    this.timeLeft = ARCADE_DURATION;
    this.elapsedTime = 0;
    this.rushMode = false;

    // Progressive interference stage flags (unlock over playtime or score!)
    this.carsUnlocked = false;
    this.pedAttackUnlocked = false;
    this.difficultyLevel = 1;

    this.player.x = this.w * 0.5;
    this.player.vx = 0;
    this.player.tilt = 0;
    this.player.throwAnim = 0;
    this.player.cooldown = 0;
    this.player.bagCounter = 0;
    this.player.nextIsGolden = false;
    this.player.invulnTimer = 0;
    this.player.hitSpin = 0;

    this.truck.x = this.w * 0.5;
    this.truck.y = TRUCK_Y;
    this.truck.vx = 0;
    this.truck.vy = 0;
    this.truck.targetX = this.w * 0.5 + 110;
    this.truck.targetY = TRUCK_Y - 26;
    this.truck.swerveTimer = 1.6;
    this.truck.depthTimer = 1.9;
    this.truck.turnSignal = 0;
    this.truck.depthSignal = 0;
    this.truck.hitReact = 0;
    this.truck.happyTimer = 0;
    this.truck.boostPuffTimer = 0;

    this.bags = [];
    this.pedestrians = [];
    this.pedSpawnTimer = 1.8;
    this.oncomingCars = [];
    this.carSpawnTimer = 2.4;
    this.enemyJunk = [];
    this.pedAttackCooldown = 2.0;
    this.particles = [];
    this.floatTexts = [];
    this.musicNotes = [];
    this.exhaustPuffs = [];

    this.overlayEl.classList.add("hidden");
    this.audio.setTempoMultiplier(1.0);
    this.audio.startGarbageTruckMusic();
    const curTrack = this.audio.getCurrentTrack();
    if (curTrack) {
      this.trackBannerText = `🎵 現正播放：${curTrack.title}`;
      this.trackBannerTimer = 2.6;
    }
  }

  /**
   * Computes current throw landing target taking both trackball cursor position
   * AND thumb-ball flick velocity trajectory into account!
   */
  _computeThrowPreview(snap) {
    const startX = this.player.x + 28;
    const startY = PLAYER_Y - 46;

    // Trackball flick momentum shifts the landing point naturally!
    const flickLeadX = Math.max(-135, Math.min(135, snap.vx * 0.13));
    const flickLeadY = Math.max(-95, Math.min(80, snap.vy * 0.1));

    const targetX = Math.max(170, Math.min(this.w - 170, snap.x + flickLeadX));
    const targetY = Math.max(232, Math.min(515, snap.y + flickLeadY));

    // Curve spin from lateral trackball roll
    const curveX = Math.max(-75, Math.min(75, snap.vx * 0.085));

    // Flight duration scales slightly with distance
    const dist = Math.hypot(targetX - startX, targetY - startY);
    const duration = Math.max(0.42, Math.min(0.68, 0.34 + dist / 980));
    const arcHeight = Math.max(115, Math.min(210, 85 + dist * 0.28));

    const isFlickShot = snap.speed > 260;

    return {
      startX,
      startY,
      targetX,
      targetY,
      curveX,
      duration,
      arcHeight,
      isFlickShot,
    };
  }

  _attemptThrow(snap) {
    if (this.player.cooldown > 0) return;

    const preview = this._computeThrowPreview(snap);
    const isGolden = this.player.nextIsGolden;

    this.throws++;
    this.player.cooldown = 0.34;
    this.player.throwAnim = 1.0;
    this.player.nextIsGolden = false;

    const bagPalette = isGolden
      ? { fill: PALETTE.truckYellowLight, shade: PALETTE.truckYellowDark, tie: PALETTE.red }
      : this.throws % 2 === 0
      ? { fill: "#5CA8E6", shade: "#367BB5", tie: "#FFE066" } // Taipei blue trash bag!
      : { fill: "#F28BA8", shade: "#CC5D7D", tie: "#FBF4E4" }; // New Taipei pink trash bag!

    this.bags.push({
      ...preview,
      elapsed: 0,
      isGolden,
      palette: bagPalette,
      rot: 0,
      rotSpeed: (preview.curveX >= 0 ? 1 : -1) * (8 + Math.abs(preview.curveX) * 0.09),
      resolved: false,
      x: preview.startX,
      y: preview.startY,
      groundY: preview.startY,
      zHeight: 0,
    });

    const powerNorm = Math.min(1, snap.speed / 700);
    this.audio.playThrow(powerNorm);

    // Quick wrist-flick puff
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.4;
      const spd = 60 + Math.random() * 90;
      this.particles.push({
        x: preview.startX,
        y: preview.startY,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 4 + Math.random() * 4,
        life: 0.28,
        maxLife: 0.28,
        color: isGolden ? PALETTE.truckYellowLight : PALETTE.creamLight,
        kind: "puff",
      });
    }
  }

  _endMatch() {
    this.state = "gameover";
    this.audio.stopMusic();
    this.trackball.exitPointerLock();
    const isNewRecord = this.onHighScore ? this.onHighScore(this.score) : false;
    this._showGameOverOverlay(isNewRecord);
  }

  update(dt) {
    this.time += dt;
    this.trackball.update(dt);
    const snap = this.trackball.getSnapshot();

    // Background road & scenery always scroll gently in menu/intro/playing
    const scrollSpeed =
      this.state === "paused" || this.state === "gameover"
        ? 0
        : this.rushMode
        ? 490
        : 360;

    this.roadScroll += scrollSpeed * dt;

    if (scrollSpeed > 0) {
      for (const item of this.scenery) {
        item.z += dt * (this.rushMode ? 0.52 : 0.38);
        if (item.z > 1.15) {
          item.z -= 1.15;
          const seed = Math.floor(Math.random() * 100);
          const fresh = this._makeSceneryItem(item.side, item.z, seed);
          item.kind = fresh.kind;
          item.color = fresh.color;
          item.roofColor = fresh.roofColor;
          item.sign = fresh.sign;
          item.heightScale = fresh.heightScale;
        }
      }
    }

    // Screen shake decay
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
    }

    // Intro countdown ("準備開丟！" -> "倒垃圾啦！")
    if (this.state === "intro") {
      this.introTimer -= dt;
      this._updateTruckIdle(dt);
      this._updatePlayerSteering(dt, snap);
      if (this.introTimer <= 0) {
        this.state = "playing";
      }
      return;
    }

    if (this.state === "menu") {
      this._updateTruckIdle(dt);
      return;
    }

    if (this.state !== "playing") {
      return;
    }

    // Track active playtime & progressive interference stages!
    this.elapsedTime += dt;

    // Stage 2: Unlock oncoming cars after 14s playtime OR 450 points
    if (!this.carsUnlocked && (this.elapsedTime >= 14 || this.score >= 450)) {
      this.carsUnlocked = true;
      this.difficultyLevel = Math.max(this.difficultyLevel, 2);
      this.carSpawnTimer = 1.2;
      this.audio.playPhaseAlert();
      this._spawnFloatText(
        this.w * 0.5,
        225,
        "⚠️ 車潮來了！小心閃避對向來車！",
        PALETTE.truckYellowLight,
        28
      );
    }

    // Stage 3: Unlock pedestrian trash-throwing attacks after 28s playtime OR 1000 points
    if (!this.pedAttackUnlocked && (this.elapsedTime >= 28 || this.score >= 1000)) {
      this.pedAttackUnlocked = true;
      this.difficultyLevel = Math.max(this.difficultyLevel, 3);
      this.pedAttackCooldown = 1.4;
      this.audio.playPhaseAlert();
      this._spawnFloatText(
        this.w * 0.5,
        225,
        "💢 路人反擊啦！小心飛來的垃圾！",
        PALETTE.redLight,
        28
      );
    }

    // Timer & Rush Hour escalation
    if (this.mode === "arcade") {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 20 && !this.rushMode) {
        this.rushMode = true;
        this.difficultyLevel = 4;
        this.audio.setTempoMultiplier(1.22);
        this._spawnFloatText(this.w * 0.5, 215, "🔥 最後衝刺！尖峰大亂鬥！", PALETTE.truckYellowLight, 30);
      }
      if (this.timeLeft <= 0) {
        this._endMatch();
        return;
      }
    } else {
      // Endless mode ramps tempo gently with score
      const mult = Math.min(1.3, 1.0 + this.score / 8000);
      this.audio.setTempoMultiplier(mult);
      if (!this.rushMode && (this.score >= 1800 || this.elapsedTime >= 55)) {
        this.rushMode = true;
        this.difficultyLevel = 4;
        this.audio.playPhaseAlert();
        this._spawnFloatText(this.w * 0.5, 215, "🔥 尖峰時刻！全面干擾來襲！", PALETTE.truckYellowLight, 30);
      }
    }

    // Player steering & animations
    this._updatePlayerSteering(dt, snap);
    this.player.cooldown = Math.max(0, this.player.cooldown - dt);
    this.player.throwAnim = Math.max(0, this.player.throwAnim - dt * 3.8);
    this.player.invulnTimer = Math.max(0, this.player.invulnTimer - dt);
    this.player.hitSpin = Math.max(0, this.player.hitSpin - dt * 2.8);
    if (this.trackBannerTimer > 0) {
      this.trackBannerTimer = Math.max(0, this.trackBannerTimer - dt);
    }

    // Exhaust cartoon smoke rings
    this.exhaustTimer -= dt;
    if (this.exhaustTimer <= 0) {
      this.exhaustTimer = 0.14;
      this.exhaustPuffs.push({
        x: this.player.x + 20,
        y: PLAYER_Y + 34,
        vx: 25 + Math.random() * 20,
        vy: 55 + Math.random() * 25,
        r: 7,
        life: 0.45,
        maxLife: 0.45,
      });
    }

    // Garbage truck movement across road lanes
    this._updateTruckPlaying(dt);

    // Oncoming vehicles interfering in lanes (player must dodge!)
    this._updateOncomingCars(dt);

    // Pedestrians spawning & movement
    this._updatePedestrians(dt);

    // Pedestrian-thrown trash projectiles targeting the player!
    this._updateEnemyJunk(dt);

    // Flying trash bags physics & collision
    this._updateBags(dt);

    // Particles, musical notes, exhaust & floating score texts
    this._updateEffects(dt);
  }

  _updatePlayerSteering(dt, snap) {
    const roadBot = this._roadBoundsAtY(PLAYER_Y);
    const desiredX = Math.max(
      roadBot.left + 72,
      Math.min(roadBot.right - 72, snap.x)
    );
    const prevX = this.player.x;
    const smooth = 1 - Math.exp(-13 * dt);
    this.player.x += (desiredX - this.player.x) * smooth;
    this.player.vx = (this.player.x - prevX) / dt;
    const targetTilt = Math.max(-0.24, Math.min(0.24, this.player.vx * 0.00055));
    this.player.tilt += (targetTilt - this.player.tilt) * Math.min(1, dt * 12);
  }

  _truckScaleAtY(y) {
    const norm = Math.max(0, Math.min(1, (y - TRUCK_MIN_Y) / (TRUCK_MAX_Y - TRUCK_MIN_Y)));
    return 0.74 + norm * 0.44; // 0.74 when far up-road -> 1.0 at mid -> 1.18 when close
  }

  _getTruckHitbox() {
    const scale = this._truckScaleAtY(this.truck.y);
    return {
      cx: this.truck.x,
      cy: this.truck.y - 12 * scale,
      rx: 74 * scale,
      ry: 48 * scale,
      perfectRx: 28 * scale,
      perfectRy: 24 * scale,
      scale,
    };
  }

  _updateTruckIdle(dt) {
    this.truck.compactorPhase += dt * 4.2;
    this.truck.x = this.w * 0.5 + Math.sin(this.time * 1.1) * 110;
    this.truck.y = TRUCK_Y + Math.sin(this.time * 0.85) * 44;
    this.truck.noteTimer -= dt;
    if (this.truck.noteTimer <= 0) {
      this.truck.noteTimer = 0.55;
      this._spawnMusicNote();
    }
    this._updateEffects(dt);
  }

  _updateTruckPlaying(dt) {
    const t = this.truck;
    t.compactorPhase += dt * (this.rushMode ? 6.5 : 4.5);
    t.hitReact = Math.max(0, t.hitReact - dt * 4);
    t.happyTimer = Math.max(0, t.happyTimer - dt);

    const progress =
      this.mode === "arcade"
        ? 1 - this.timeLeft / ARCADE_DURATION
        : Math.min(1, this.score / 2600);

    // 1. Vertical (Up / Down depth) acceleration & braking AI
    t.depthTimer -= dt;
    if (t.depthTimer <= 0) {
      const depthBands = [
        TRUCK_MIN_Y + 8,
        TRUCK_MIN_Y + 46,
        TRUCK_Y,
        TRUCK_MAX_Y - 46,
        TRUCK_MAX_Y - 8,
      ];
      // Prefer a noticeably different depth so truck actively shifts up & down!
      const yCandidates = depthBands.filter((ly) => Math.abs(ly - t.y) > 42);
      t.targetY =
        yCandidates[Math.floor(Math.random() * yCandidates.length)] ?? TRUCK_Y;
      t.depthTimer =
        Math.max(1.05, 2.55 - progress * 1.15) + Math.random() * 0.75;
    }

    const diffY = t.targetY - t.y;
    const maxSpeedY = 82 + progress * 95 + (this.rushMode ? 38 : 0);
    const desiredVy = Math.max(
      -maxSpeedY,
      Math.min(maxSpeedY, diffY * (1.8 + progress * 1.2))
    );
    t.vy += (desiredVy - t.vy) * Math.min(1, dt * 4.5);
    t.y = Math.max(TRUCK_MIN_Y, Math.min(TRUCK_MAX_Y, t.y + t.vy * dt));
    t.depthSignal = Math.abs(t.vy) > 22 ? Math.sign(t.vy) : 0;

    // Cartoon exhaust boost puffs when surging forward (moving up)!
    if (t.depthSignal < 0) {
      t.boostPuffTimer -= dt;
      if (t.boostPuffTimer <= 0) {
        t.boostPuffTimer = 0.16;
        const sc = this._truckScaleAtY(t.y);
        this.particles.push({
          x: t.x + (Math.random() - 0.5) * 34 * sc,
          y: t.y + 22 * sc,
          vx: (Math.random() - 0.5) * 28,
          vy: 75 + Math.random() * 35,
          r: 7 * sc,
          life: 0.35,
          maxLife: 0.35,
          color: PALETTE.creamLight,
          kind: "puff",
        });
      }
    }

    // 2. Horizontal (Left / Right lane) weaving AI using current perspective road bounds
    const scale = this._truckScaleAtY(t.y);
    const bounds = this._roadBoundsAtY(t.y);
    const margin = 94 * scale;
    const minX = bounds.left + margin;
    const maxX = bounds.right - margin;

    t.swerveTimer -= dt;
    if (t.swerveTimer <= 0) {
      const span = Math.max(40, maxX - minX);
      const lanes = [
        minX + 8,
        minX + span * 0.28,
        this.w * 0.5,
        minX + span * 0.72,
        maxX - 8,
      ];
      const candidates = lanes.filter((lx) => Math.abs(lx - t.x) > 65);
      t.targetX =
        candidates[Math.floor(Math.random() * candidates.length)] ?? this.w * 0.5;
      t.swerveTimer =
        Math.max(0.95, 2.35 - progress * 1.15) + Math.random() * 0.65;
    }

    // Keep targetX clamped as road narrows when truck drives higher up
    t.targetX = Math.max(minX, Math.min(maxX, t.targetX));

    const diffX = t.targetX - t.x;
    t.turnSignal = Math.abs(diffX) > 26 ? Math.sign(diffX) : 0;

    const maxSpeedX = (165 + progress * 190 + (this.rushMode ? 55 : 0)) * (0.85 + 0.15 * scale);
    const desiredVx = Math.max(
      -maxSpeedX,
      Math.min(maxSpeedX, diffX * (2.2 + progress * 1.5))
    );
    t.vx += (desiredVx - t.vx) * Math.min(1, dt * 5.2);
    t.x = Math.max(minX, Math.min(maxX, t.x + t.vx * dt));

    // Musical notes puffing from loudspeaker
    t.noteTimer -= dt;
    if (t.noteTimer <= 0) {
      t.noteTimer = this.rushMode ? 0.36 : 0.52;
      this._spawnMusicNote();
    }
  }

  _spawnMusicNote() {
    const glyphs = ["♪", "♫", "♩"];
    const scale = this._truckScaleAtY(this.truck.y);
    this.musicNotes.push({
      x: this.truck.x - 42 * scale + (Math.random() - 0.5) * 18,
      y: this.truck.y - 102 * scale,
      vx: -32 + (Math.random() - 0.5) * 38,
      vy: -48 - Math.random() * 24,
      glyph: glyphs[Math.floor(Math.random() * glyphs.length)],
      life: 1.25,
      maxLife: 1.25,
      phase: Math.random() * Math.PI * 2,
    });
  }

  _laneCenterX(laneIndex, y) {
    const b = this._roadBoundsAtY(y);
    const frac = (laneIndex + 0.5) / 3;
    return b.left + b.width * frac;
  }

  _updateOncomingCars(dt) {
    // Stage 1 warm-up: no oncoming cars yet until unlocked by playtime or score!
    if (!this.carsUnlocked) return;

    const progress =
      this.mode === "arcade"
        ? 1 - this.timeLeft / ARCADE_DURATION
        : Math.min(1, this.score / 2600);

    this.carSpawnTimer -= dt;
    // Start with max 1 car, escalate to max 2 cars later (always leaving >=1 safe lane!)
    const maxCars =
      this.rushMode || this.elapsedTime >= 36 || this.score >= 1300 ? 2 : 1;
    if (this.carSpawnTimer <= 0 && this.oncomingCars.length < maxCars) {
      this._spawnOncomingCar(progress);
      this.carSpawnTimer =
        Math.max(1.75, 3.6 - progress * 1.45) + Math.random() * 0.9;
    }

    for (let i = this.oncomingCars.length - 1; i >= 0; i--) {
      const car = this.oncomingCars[i];

      if (car.phase === "warning") {
        car.warnTimer -= dt;
        car.x = this._laneCenterX(car.lane, HORIZON_Y + 38);
        if (car.warnTimer <= 0) {
          car.phase = "driving";
          car.y = HORIZON_Y + 20;
        }
        continue;
      }

      // 2.5D perspective speed boost as the oncoming vehicle rushes closer!
      const depthT = Math.max(0, (car.y - HORIZON_Y) / (this.h - HORIZON_Y));
      const speedY = car.baseSpeed * (0.58 + depthT * 1.25);
      car.y += speedY * dt;
      car.x = this._laneCenterX(car.lane, Math.min(this.h + 40, car.y));
      car.scale = 0.36 + depthT * 0.96;

      // Track closest horizontal distance to scooter for Near-Miss dodge bonus!
      if (car.y > PLAYER_Y - 75 && car.y < PLAYER_Y + 55) {
        const hDist = Math.abs(car.x - this.player.x);
        if (hDist < car.minPlayerDist) {
          car.minPlayerDist = hDist;
        }

        // Player collision check
        if (
          !car.hitPlayer &&
          this.player.invulnTimer <= 0 &&
          car.y >= PLAYER_Y - 38 &&
          car.y <= PLAYER_Y + 40 &&
          hDist < 60
        ) {
          car.hitPlayer = true;
          this._resolveCarCollision(car);
        }
      }

      // Passed player cleanly! Check for Close-Call Dodge bonus!
      if (!car.passedPlayer && car.y > PLAYER_Y + 48) {
        car.passedPlayer = true;
        if (!car.hitPlayer) {
          this.carsDodged++;
          if (car.minPlayerDist < 138) {
            this.score += 40;
            this.audio.playNearMiss();
            this._spawnFloatText(
              this.player.x,
              PLAYER_Y - 96,
              "⚡ 帥氣閃車 +40!",
              PALETTE.truckYellowLight,
              25
            );
          }
        }
      }

      if (car.y > this.h + 140) {
        this.oncomingCars.splice(i, 1);
      }
    }
  }

  _spawnOncomingCar(progress) {
    const usedLanes = new Set(this.oncomingCars.map((c) => c.lane));
    // Figure out which lane the garbage truck is currently occupying
    const truckBounds = this._roadBoundsAtY(this.truck.y);
    const truckRel = (this.truck.x - truckBounds.left) / truckBounds.width;
    const truckLane = truckRel < 1 / 3 ? 0 : truckRel < 2 / 3 ? 1 : 2;

    const allLanes = [0, 1, 2].filter((l) => !usedLanes.has(l));
    if (allLanes.length === 0) return;

    // Prefer a lane that doesn't overlap the garbage truck at spawn time
    const cleanLanes = allLanes.filter((l) => l !== truckLane);
    const pool = cleanLanes.length > 0 ? cleanLanes : allLanes;
    const lane = pool[Math.floor(Math.random() * pool.length)];

    const types = ["taxi", "blueTruck", "coupe"];
    const type = types[Math.floor(Math.random() * types.length)];
    const baseSpeed = 205 + progress * 95 + (this.rushMode ? 45 : 0) + Math.random() * 28;

    this.oncomingCars.push({
      lane,
      type,
      phase: "warning",
      warnTimer: this.rushMode ? 0.72 : 0.92,
      x: this._laneCenterX(lane, HORIZON_Y + 38),
      y: HORIZON_Y + 20,
      scale: 0.36,
      baseSpeed,
      hitPlayer: false,
      passedPlayer: false,
      minPlayerDist: 999,
    });

    this.audio.playCarHorn();
  }

  _resolveCarCollision(car) {
    this.carHits++;
    this.combo = 0;
    this.score = Math.max(0, this.score - 100);
    this.player.invulnTimer = 1.65;
    this.player.hitSpin = 1.0;

    this.shakeTime = 0.36;
    this.shakeMag = 13;
    this.audio.playCarCrash();

    this._spawnBurst(this.player.x, PLAYER_Y - 24, PALETTE.redLight, 18);
    this._spawnFloatText(this.player.x, PLAYER_Y - 82, "💥 撞到來車 -100!", PALETTE.redLight, 28);

    if (this.mode === "endless") {
      this.hearts = Math.max(0, this.hearts - 1);
      if (this.hearts <= 0) {
        this._endMatch();
      }
    }
  }

  _updatePedestrians(dt) {
    const progress =
      this.mode === "arcade"
        ? 1 - this.timeLeft / ARCADE_DURATION
        : Math.min(1, this.score / 2500);

    this.pedSpawnTimer -= dt;
    const maxPeds = this.rushMode ? 5 : 4;
    if (this.pedSpawnTimer <= 0 && this.pedestrians.length < maxPeds) {
      this._spawnPedestrian();
      this.pedSpawnTimer = Math.max(1.15, 2.45 - progress * 0.95) + Math.random() * 0.7;
    }

    // Stage 3+: Pedestrians periodically wind up and hurl trash at the player!
    if (this.pedAttackUnlocked) {
      this.pedAttackCooldown -= dt;
      if (this.pedAttackCooldown <= 0 && this.enemyJunk.length < (this.rushMode ? 3 : 2)) {
        const candidates = this.pedestrians.filter(
          (p) =>
            p.hitTimer <= 0 &&
            p.windupTimer <= 0 &&
            !p.hasThrown &&
            p.y >= 285 &&
            p.y <= 470 &&
            p.x > 160 &&
            p.x < this.w - 160
        );
        if (candidates.length > 0) {
          const attacker = candidates[Math.floor(Math.random() * candidates.length)];
          attacker.windupTimer = 0.58; // Clear visual telegraph before throwing!
          attacker.hasThrown = true;
          this.pedAttackCooldown =
            Math.max(1.55, 3.2 - progress * 1.15) + Math.random() * 0.8;
        } else {
          this.pedAttackCooldown = 0.5;
        }
      }
    }

    for (let i = this.pedestrians.length - 1; i >= 0; i--) {
      const p = this.pedestrians[i];
      p.walkPhase += dt * (p.hitTimer > 0 ? 18 : 8.5);

      if (p.hitTimer > 0) {
        p.hitTimer -= dt;
        p.windupTimer = 0;
        p.x += p.knockVx * dt;
        p.y += p.knockVy * dt;
        p.knockVx *= Math.exp(-3 * dt);
        if (p.hitTimer <= 0) {
          this.pedestrians.splice(i, 1);
        }
        continue;
      }

      // Pedestrian wind-up pause before hurling trash at player!
      if (p.windupTimer > 0) {
        p.windupTimer -= dt;
        if (p.windupTimer <= 0) {
          this._launchPedestrianJunk(p);
        }
        continue;
      }

      if (p.behavior === "crosser") {
        // Walks steadily across the road in front of the truck!
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < 110 || p.x > this.w - 110 || p.y > this.h + 40) {
          this.pedestrians.splice(i, 1);
        }
      } else {
        // Walks along the roadside curb / waiting to chase garbage truck
        p.y += p.vy * dt;
        const b = this._roadBoundsAtY(p.y);
        const offsetFromCurb = p.curbOffset;
        p.x = p.side < 0 ? b.left + offsetFromCurb : b.right - offsetFromCurb;
        if (p.y > this.h + 50) {
          this.pedestrians.splice(i, 1);
        }
      }
    }
  }

  _spawnPedestrian() {
    const types = ["auntie", "uncle", "student"];
    const type = types[Math.floor(Math.random() * types.length)];
    const side = Math.random() < 0.5 ? -1 : 1;

    // 55% road crosser in mid-zone (between truck and scooter!), 45% curb walker
    const isCrosser = Math.random() < 0.58;

    if (isCrosser) {
      const y = 378 + Math.random() * 105; // Between truck (342) and scooter (588)
      const b = this._roadBoundsAtY(y);
      const startX = side < 0 ? b.left - 24 : b.right + 24;
      const speed = 78 + Math.random() * 48;
      this.pedestrians.push({
        type,
        behavior: "crosser",
        side,
        x: startX,
        y,
        vx: -side * speed,
        vy: 14 + Math.random() * 14,
        curbOffset: 0,
        walkPhase: Math.random() * Math.PI * 2,
        hitTimer: 0,
        windupTimer: 0,
        hasThrown: false,
        knockVx: 0,
        knockVy: 0,
      });
    } else {
      const y = 268;
      const b = this._roadBoundsAtY(y);
      const curbOffset = 18 + Math.random() * 42; // Just inside the road edge!
      this.pedestrians.push({
        type,
        behavior: "curb",
        side,
        x: side < 0 ? b.left + curbOffset : b.right - curbOffset,
        y,
        vx: 0,
        vy: 66 + Math.random() * 28,
        curbOffset,
        walkPhase: Math.random() * Math.PI * 2,
        hitTimer: 0,
        windupTimer: 0,
        hasThrown: false,
        knockVx: 0,
        knockVy: 0,
      });
    }
  }

  _launchPedestrianJunk(ped) {
    const kinds = ["banana", "fishbone", "boba"];
    const kind =
      ped.type === "student"
        ? "boba"
        : kinds[Math.floor(Math.random() * kinds.length)];

    // Aim at player's current lane with slight natural spread, clamped inside bottom road
    const roadBot = this._roadBoundsAtY(PLAYER_Y);
    const targetX = Math.max(
      roadBot.left + 68,
      Math.min(roadBot.right - 68, this.player.x + (Math.random() - 0.5) * 44)
    );

    const startX = ped.x;
    const startY = ped.y - 42;
    const duration = this.rushMode ? 0.84 : 0.96;

    this.enemyJunk.push({
      kind,
      startX,
      startY,
      targetX,
      targetY: PLAYER_Y + 4,
      x: startX,
      y: startY,
      groundY: startY,
      zHeight: 0,
      elapsed: 0,
      duration,
      arcHeight: 125 + Math.random() * 30,
      rot: 0,
      rotSpeed: (Math.random() < 0.5 ? -1 : 1) * 11,
    });

    this.audio.playPedestrianThrow();
  }

  _updateEnemyJunk(dt) {
    for (let i = this.enemyJunk.length - 1; i >= 0; i--) {
      const j = this.enemyJunk[i];
      j.elapsed += dt;
      j.rot += j.rotSpeed * dt;
      const u = Math.min(1, j.elapsed / j.duration);

      j.x = j.startX + (j.targetX - j.startX) * u;
      j.groundY = j.startY + (j.targetY - j.startY) * u;
      j.zHeight = 4 * u * (1 - u) * j.arcHeight;
      j.y = j.groundY - j.zHeight;

      if (u >= 1) {
        const hitDist = Math.abs(j.targetX - this.player.x);
        if (hitDist < 54 && this.player.invulnTimer <= 0) {
          this._resolveJunkHit(j);
        } else {
          // Missed the player! Splat harmlessly on asphalt
          this.audio.playRoadMiss();
          this._spawnBurst(j.targetX, j.targetY, "#8CA653", 6);
          if (hitDist < 115) {
            this._spawnFloatText(this.player.x, PLAYER_Y - 88, "躲開垃圾！", PALETTE.creamLight, 20);
          }
        }
        this.enemyJunk.splice(i, 1);
      }
    }
  }

  _resolveJunkHit(junk) {
    this.junkHits++;
    this.combo = 0;
    this.score = Math.max(0, this.score - 60);
    this.player.invulnTimer = 1.05;
    this.player.hitSpin = 0.85;

    this.shakeTime = 0.28;
    this.shakeMag = 9;
    this.audio.playJunkHit();

    const icon = junk.kind === "banana" ? "🍌" : junk.kind === "boba" ? "🧋" : "🐟";
    this._spawnBurst(this.player.x, PLAYER_Y - 26, "#B5C947", 14);
    this._spawnFloatText(this.player.x, PLAYER_Y - 84, `${icon} 被路人砸中 -60!`, PALETTE.redLight, 26);

    if (this.mode === "endless") {
      this.hearts = Math.max(0, this.hearts - 1);
      if (this.hearts <= 0) {
        this._endMatch();
      }
    }
  }

  _updateBags(dt) {
    for (let i = this.bags.length - 1; i >= 0; i--) {
      const bag = this.bags[i];
      bag.elapsed += dt;
      bag.rot += bag.rotSpeed * dt;

      const u = Math.min(1, bag.elapsed / bag.duration);

      // Quadratic bezier X with trackball curve spin!
      const ctrlX = (bag.startX + bag.targetX) * 0.5 + bag.curveX;
      const inv = 1 - u;
      bag.x = inv * inv * bag.startX + 2 * inv * u * ctrlX + u * u * bag.targetX;
      bag.groundY = bag.startY + (bag.targetY - bag.startY) * u;

      // Parabolic Z height
      bag.zHeight = 4 * u * (1 - u) * bag.arcHeight;
      bag.y = bag.groundY - bag.zHeight;

      // Mid-air low-altitude pedestrian collision check when descending (u > 0.65)
      if (!bag.resolved && u >= 0.68 && u < 1.0) {
        const hitPed = this._findHitPedestrian(bag.x, bag.groundY, bag.zHeight);
        if (hitPed) {
          this._resolvePedestrianHit(bag, hitPed);
          this.bags.splice(i, 1);
          continue;
        }
      }

      if (u >= 1) {
        this._resolveBagLanding(bag);
        this.bags.splice(i, 1);
      }
    }
  }

  _findHitPedestrian(bx, bGroundY, zHeight) {
    if (zHeight > 54) return null;
    for (const p of this.pedestrians) {
      if (p.hitTimer > 0) continue;
      const dx = bx - p.x;
      const dy = bGroundY - p.y;
      if (Math.abs(dx) < 34 && Math.abs(dy) < 30) {
        return p;
      }
    }
    return null;
  }

  _resolveBagLanding(bag) {
    // 1. Check if it hit a pedestrian first (if standing right at landing spot)
    const hitPed = this._findHitPedestrian(bag.targetX, bag.targetY, 0);
    if (hitPed) {
      this._resolvePedestrianHit(bag, hitPed);
      return;
    }

    // 1b. Check if the trash bag splatted onto an oncoming car roof!
    for (const car of this.oncomingCars) {
      if (car.phase !== "driving") continue;
      if (
        Math.abs(bag.targetX - car.x) <= 58 * car.scale &&
        Math.abs(bag.targetY - (car.y - 16 * car.scale)) <= 44 * car.scale
      ) {
        this.combo = 0;
        this.audio.playRoadMiss();
        this._spawnBurst(bag.targetX, bag.targetY, PALETTE.truckYellow, 9);
        this._spawnFloatText(bag.targetX, bag.targetY - 26, "🚗 砸到來車了！", PALETTE.truckYellowLight, 22);
        return;
      }
    }

    // 2. Check if it landed inside the Taiwanese Garbage Truck's open hopper!
    // Perspective-scaled hitbox matching the truck's current depth on the road
    const hb = this._getTruckHitbox();
    const dx = bag.targetX - hb.cx;
    const dy = bag.targetY - hb.cy;
    const inHopper = Math.abs(dx) <= hb.rx && Math.abs(dy) <= hb.ry;

    if (inHopper) {
      this.hits++;
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      const isPerfect = Math.abs(dx) <= hb.perfectRx && Math.abs(dy) <= hb.perfectRy;
      if (isPerfect) this.perfectHits++;

      const isLongShot = this.truck.y < 305;

      // Base points + combo multiplier + Golden Bag + Trackball Flick + Long Shot bonus
      const comboMult = Math.min(4, 1 + Math.floor((this.combo - 1) / 3) * 0.5);
      let pts = isPerfect ? 150 : 100;
      if (bag.isGolden) pts = Math.round(pts * 2.5);
      pts = Math.round(pts * comboMult);
      if (bag.isFlickShot) pts += 30;
      if (isLongShot) pts += 40;

      this.score += pts;

      // Charge Golden Bag every 4 consecutive hits!
      if (this.combo > 0 && this.combo % 4 === 0) {
        this.player.nextIsGolden = true;
      }

      // Truck reaction & SFX
      this.truck.hitReact = 1.0;
      this.truck.happyTimer = 0.85;
      this.audio.playTruckHit(this.combo, isPerfect || bag.isGolden || isLongShot);

      // Juicy comic starburst & confetti
      this._spawnBurst(
        bag.targetX,
        this.truck.y - 26 * hb.scale,
        bag.isGolden ? PALETTE.truckYellowLight : isPerfect ? "#FFDF5D" : PALETTE.tealLight,
        bag.isGolden || isPerfect ? 16 : 10
      );

      let label = `+${pts}`;
      if (bag.isGolden) label = `✨ 黃金大包 +${pts}!`;
      else if (isPerfect && isLongShot) label = `🚀 超遠紅心 +${pts}!`;
      else if (isPerfect) label = `🎯 正中紅心 +${pts}!`;
      else if (isLongShot) label = `🚀 遠距離命中 +${pts}!`;
      else if (bag.isFlickShot) label = `🌀 軌跡甩投 +${pts}!`;

      this._spawnFloatText(
        bag.targetX,
        this.truck.y - 64 * hb.scale,
        label,
        bag.isGolden ? PALETTE.truckYellowLight : isPerfect || isLongShot ? "#FFE066" : PALETTE.creamLight,
        isPerfect || bag.isGolden || isLongShot ? 28 : 23
      );

      if (this.combo >= 3) {
        this._spawnFloatText(
          this.truck.x,
          this.truck.y - 102 * hb.scale,
          `${this.combo}x COMBO!`,
          PALETTE.redLight,
          22
        );
      }
    } else {
      // Missed onto the asphalt!
      this.combo = 0;
      this.audio.playRoadMiss();
      this._spawnBurst(bag.targetX, bag.targetY, "#8A7D6B", 7);
      this._spawnFloatText(bag.targetX, bag.targetY - 18, "沒丟進！", "#D8C6A8", 20);
    }
  }

  _resolvePedestrianHit(bag, ped) {
    this.pedHits++;
    this.combo = 0;
    this.score = Math.max(0, this.score - 80);

    ped.hitTimer = 0.95;
    ped.knockVx = (ped.x < this.w * 0.5 ? -1 : 1) * 145;
    ped.knockVy = -30;

    this.shakeTime = 0.28;
    this.shakeMag = 9;
    this.audio.playPedestrianHit();

    this._spawnBurst(ped.x, ped.y - 24, PALETTE.redLight, 14);
    this._spawnFloatText(ped.x, ped.y - 68, "💢 砸到行人 -80!", PALETTE.redLight, 26);

    if (this.mode === "endless") {
      this.hearts = Math.max(0, this.hearts - 1);
      if (this.hearts <= 0) {
        this._endMatch();
      }
    }
  }

  _spawnBurst(x, y, color, count = 10) {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      r: 36,
      life: 0.26,
      maxLife: 0.26,
      color,
      kind: "starburst",
      rot: Math.random() * Math.PI,
    });
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 85 + Math.random() * 145;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 40,
        r: 4 + Math.random() * 5,
        life: 0.42 + Math.random() * 0.22,
        maxLife: 0.64,
        color: i % 2 === 0 ? color : PALETTE.creamLight,
        kind: "dot",
      });
    }
  }

  _spawnFloatText(x, y, text, color, size = 24) {
    this.floatTexts.push({
      x,
      y,
      vy: -62,
      text,
      color,
      size,
      life: 1.05,
      maxLife: 1.05,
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
      if (p.kind === "dot") p.vy += 260 * dt;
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

    for (let i = this.musicNotes.length - 1; i >= 0; i--) {
      const n = this.musicNotes[i];
      n.life -= dt;
      if (n.life <= 0) {
        this.musicNotes.splice(i, 1);
        continue;
      }
      n.x += (n.vx + Math.sin(this.time * 6 + n.phase) * 24) * dt;
      n.y += n.vy * dt;
    }

    for (let i = this.exhaustPuffs.length - 1; i >= 0; i--) {
      const e = this.exhaustPuffs[i];
      e.life -= dt;
      if (e.life <= 0) {
        this.exhaustPuffs.splice(i, 1);
        continue;
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.r += dt * 18;
    }
  }

  /* =========================================================================
     RENDERING (1930s Cuphead / Classic Disney Rubber-Hose Cartoon)
     ========================================================================= */

  render() {
    const ctx = this.ctx;
    const snap = this.trackball.getSnapshot();
    const settings = this.getSettings();

    ctx.save();

    // Screen shake on pedestrian bonk
    if (this.shakeTime > 0) {
      const intensity = (this.shakeTime / 0.28) * this.shakeMag;
      ctx.translate(
        (Math.random() - 0.5) * intensity * 2,
        (Math.random() - 0.5) * intensity * 2
      );
    }

    // 1. Vintage 1930s Sky, Smiling Sun, Clouds & Taiwan Skyline
    this._drawSkyAndHorizon(ctx);

    // 2. 2.5D Perspective Road, Sidewalks, Crosswalks & Shophouses
    this._drawRoadAndScenery(ctx);

    // 3. Trackball Trajectory Trail & Throw Preview Arc (when playing)
    if (this.state === "playing") {
      this._drawTrackballAimAndArc(ctx, snap);
    }

    // 3b. Lane warning signs for incoming cars
    for (const car of this.oncomingCars) {
      if (car.phase === "warning") {
        this._drawCarWarning(ctx, car);
      }
    }

    // 4. Depth-sorted scene entities (Pedestrians + Garbage Truck + Oncoming Cars)
    const drawList = [
      { kind: "truck", y: this.truck.y, ref: this.truck },
      ...this.pedestrians.map((p) => ({ kind: "ped", y: p.y, ref: p })),
      ...this.oncomingCars
        .filter((c) => c.phase === "driving")
        .map((c) => ({ kind: "car", y: c.y, ref: c })),
    ];
    drawList.sort((a, b) => a.y - b.y);

    for (const entry of drawList) {
      if (entry.kind === "truck") this._drawGarbageTruck(ctx);
      else if (entry.kind === "ped") this._drawPedestrian(ctx, entry.ref);
      else if (entry.kind === "car") this._drawOncomingCar(ctx, entry.ref);
    }

    // 5. Flying musical notes
    this._drawMusicNotes(ctx);

    // 6. Flying trash bags (with ground shadows)
    for (const bag of this.bags) {
      this._drawTrashBagInFlight(ctx, bag);
    }

    // 6b. Pedestrian-thrown incoming junk danger rings & projectiles!
    for (const junk of this.enemyJunk) {
      this._drawEnemyJunkTarget(ctx, junk);
    }

    // 7. Player Scooter & Rider
    this._drawExhaustPuffs(ctx);
    this._drawPlayerScooter(ctx, snap);

    // Draw flying pedestrian junk above scooter so it's unmistakable
    for (const junk of this.enemyJunk) {
      this._drawEnemyJunkProjectile(ctx, junk);
    }

    // 8. Particles & Floating Comic Text
    this._drawParticlesAndTexts(ctx);

    // 9. Vintage HUD & Live ERGO M575 Trackball Widget
    this._drawHUD(ctx, snap);

    // 10. Intro Announcer Banner ("準備開丟！" -> "倒垃圾啦！")
    if (this.state === "intro") {
      const phase = this.introTimer;
      if (phase > 0.65) {
        const s = 0.85 + Math.sin((1.45 - phase) * 8) * 0.08;
        drawAnnouncerBanner(ctx, this.w * 0.5, this.h * 0.44, "準備好了嗎？", "READY TO ROLL!", s, 1);
      } else {
        const alpha = Math.min(1, phase / 0.25);
        const s = 1.0 + (0.65 - phase) * 0.22;
        drawAnnouncerBanner(ctx, this.w * 0.5, this.h * 0.44, "倒垃圾啦！", "WALLOP! THROW!", s, alpha);
      }
    }

    // 11. Custom Vintage Target Cursor (when playing)
    if (this.state === "playing") {
      this._drawCustomCursor(ctx, snap);
    }

    ctx.restore();

    // 12. 1930s Film Grain, Scratches & Warm Vignette
    drawFilmOverlay(ctx, this.w, this.h, this.time, settings.filmGrain);
  }

  _drawSkyAndHorizon(ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.62, PALETTE.skyMid);
    grad.addColorStop(1, PALETTE.skyHorizon);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.w, HORIZON_Y + 8);

    // Smiling 1930s Cartoon Sun!
    const sunX = 165;
    const sunY = 92;
    ctx.save();
    ctx.translate(sunX, sunY);
    drawComicStarburst(ctx, 0, 0, 56, 40, 12, PALETTE.truckYellowLight, PALETTE.ink, this.time * 0.35);
    ctx.fillStyle = PALETTE.truckYellow;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawPieEye(ctx, -11, -5, 6.5, 8, 0.3, 0.2);
    drawPieEye(ctx, 11, -5, 6.5, 8, 0.3, 0.2);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 6, 11, 0.15, Math.PI - 0.15);
    ctx.stroke();
    ctx.restore();

    // Bouncing Rubber-Hose Clouds
    const clouds = [
      { bx: 360, y: 74, s: 1.0, spd: 12 },
      { bx: 780, y: 62, s: 1.15, spd: 9 },
      { bx: 990, y: 112, s: 0.8, spd: 14 },
    ];
    for (const c of clouds) {
      const cx = ((c.bx + this.time * c.spd) % (this.w + 180)) - 90;
      const cy = c.y + Math.sin(this.time * 2.5 + c.bx) * 4;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(c.s, c.s);
      ctx.fillStyle = PALETTE.creamLight;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-26, 4, 18, Math.PI * 0.5, Math.PI * 1.5);
      ctx.arc(-6, -8, 22, Math.PI, Math.PI * 1.95);
      ctx.arc(20, -2, 19, Math.PI * 1.1, Math.PI * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Cute sleepy eyes on cloud
      drawPieEye(ctx, -6, 1, 3.6, 4.5, 0, 0.3);
      drawPieEye(ctx, 8, 1, 3.6, 4.5, 0, 0.3);
      ctx.restore();
    }

    // Distant vintage Taiwan hills & silhouette roofs
    ctx.fillStyle = "#8AA88F";
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, HORIZON_Y);
    ctx.quadraticCurveTo(180, 142, 360, 185);
    ctx.quadraticCurveTo(560, 138, 760, 182);
    ctx.quadraticCurveTo(960, 148, this.w, 186);
    ctx.lineTo(this.w, HORIZON_Y + 6);
    ctx.lineTo(0, HORIZON_Y + 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Charming distant vintage buildings along horizon
    const skyline = [
      { x: 40, w: 72, h: 44, c: "#D4B892" },
      { x: 118, w: 54, h: 58, c: "#C79C74" },
      { x: 255, w: 66, h: 48, c: "#DEC59D" },
      { x: 785, w: 64, h: 52, c: "#D4B892" },
      { x: 860, w: 74, h: 62, c: "#C8A47C" },
      { x: 960, w: 80, h: 46, c: "#DFC8A0" },
    ];
    for (const b of skyline) {
      ctx.fillStyle = b.c;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.5;
      ctx.fillRect(b.x, HORIZON_Y - b.h, b.w, b.h);
      ctx.strokeRect(b.x, HORIZON_Y - b.h, b.w, b.h);
    }
  }

  _drawRoadAndScenery(ctx) {
    // Sidewalk ground base
    ctx.fillStyle = PALETTE.sidewalk;
    ctx.fillRect(0, HORIZON_Y, this.w, this.h - HORIZON_Y);

    const topB = this._roadBoundsAtY(HORIZON_Y);
    const botB = this._roadBoundsAtY(this.h);

    // Asphalt trapezoid
    ctx.fillStyle = PALETTE.asphalt;
    ctx.beginPath();
    ctx.moveTo(topB.left, HORIZON_Y);
    ctx.lineTo(topB.right, HORIZON_Y);
    ctx.lineTo(botB.right, this.h);
    ctx.lineTo(botB.left, this.h);
    ctx.closePath();
    ctx.fill();

    // Subtle vintage asphalt texture bands scrolling forward
    const bandCount = 9;
    const cycle = (this.roadScroll * 0.0022) % 1;
    for (let i = 0; i < bandCount; i++) {
      const z0 = ((i + cycle) / bandCount);
      const z1 = Math.min(1, z0 + 0.055);
      // Perspective non-linear mapping
      const y0 = HORIZON_Y + Math.pow(z0, 1.65) * (this.h - HORIZON_Y);
      const y1 = HORIZON_Y + Math.pow(z1, 1.65) * (this.h - HORIZON_Y);
      const b0 = this._roadBoundsAtY(y0);
      const b1 = this._roadBoundsAtY(y1);

      ctx.fillStyle = "rgba(30, 22, 18, 0.14)";
      ctx.beginPath();
      ctx.moveTo(b0.left, y0);
      ctx.lineTo(b0.right, y0);
      ctx.lineTo(b1.right, y1);
      ctx.lineTo(b1.left, y1);
      ctx.closePath();
      ctx.fill();

      // Dashed vintage lane dividers (3 lanes -> 2 divider lines)
      ctx.fillStyle = PALETTE.cream;
      for (const frac of [1 / 3, 2 / 3]) {
        const lx0 = b0.left + b0.width * frac;
        const lx1 = b1.left + b1.width * frac;
        const lw0 = 2.2 + z0 * 5.5;
        const lw1 = 2.2 + z1 * 5.5;
        ctx.beginPath();
        ctx.moveTo(lx0 - lw0 * 0.5, y0);
        ctx.lineTo(lx0 + lw0 * 0.5, y0);
        ctx.lineTo(lx1 + lw1 * 0.5, y1);
        ctx.lineTo(lx1 - lw1 * 0.5, y1);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Yellow Taiwanese curb lines (紅黃線!)
    ctx.strokeStyle = PALETTE.truckYellow;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(topB.left + 6, HORIZON_Y);
    ctx.lineTo(botB.left + 12, this.h);
    ctx.moveTo(topB.right - 6, HORIZON_Y);
    ctx.lineTo(botB.right - 12, this.h);
    ctx.stroke();

    // Ink curb borders
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(topB.left, HORIZON_Y);
    ctx.lineTo(botB.left, this.h);
    ctx.moveTo(topB.right, HORIZON_Y);
    ctx.lineTo(botB.right, this.h);
    ctx.stroke();

    // Horizon line
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, HORIZON_Y);
    ctx.lineTo(this.w, HORIZON_Y);
    ctx.stroke();

    // Scenery sorted far to near
    const sorted = [...this.scenery].sort((a, b) => a.z - b.z);
    for (const item of sorted) {
      this._drawSceneryItem(ctx, item);
    }
  }

  _drawSceneryItem(ctx, item) {
    const z = Math.max(0.02, Math.min(1.15, item.z));
    const persp = Math.pow(z, 1.55);
    const y = HORIZON_Y + persp * (this.h - HORIZON_Y);
    const scale = 0.28 + persp * 1.12;
    const b = this._roadBoundsAtY(y);
    const margin = 52 * scale;
    const x = item.side < 0 ? b.left - margin : b.right + margin;

    // Subtle 1930s music beat bob
    const bounce = Math.abs(Math.sin(this.time * 6.5 + item.z * 5)) * 4 * scale;

    ctx.save();
    ctx.translate(x, y - bounce);
    ctx.scale(scale, scale);

    if (item.kind === "tree") {
      // Bouncy cartoon Taiwan Banyan Tree (榕樹)
      ctx.fillStyle = "#7D5234";
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3.5;
      roundRectPath(ctx, -12, -55, 24, 58, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#5B8E55";
      ctx.beginPath();
      ctx.arc(-22, -66, 26, 0, Math.PI * 2);
      ctx.arc(20, -64, 24, 0, Math.PI * 2);
      ctx.arc(0, -88, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Vintage Taiwanese Shophouse (老街騎樓)
      const bw = 96;
      const bh = 112 * item.heightScale;
      const ox = item.side < 0 ? -bw + 24 : -24;

      ctx.fillStyle = item.color;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3.5;
      roundRectPath(ctx, ox, -bh, bw, bh, 8);
      ctx.fill();
      ctx.stroke();

      // Awning / Roof stripe
      ctx.fillStyle = item.roofColor;
      roundRectPath(ctx, ox - 6, -bh - 10, bw + 12, 22, 6);
      ctx.fill();
      ctx.stroke();

      // Windows
      ctx.fillStyle = "#546B7A";
      ctx.fillRect(ox + 16, -bh + 24, 24, 26);
      ctx.strokeRect(ox + 16, -bh + 24, 24, 26);
      ctx.fillRect(ox + 54, -bh + 24, 24, 26);
      ctx.strokeRect(ox + 54, -bh + 24, 24, 26);

      // Vertical retro Taiwanese shop signboard sticking out toward the street!
      const sx = item.side < 0 ? ox + bw - 2 : ox - 28;
      ctx.fillStyle = item.sign.bg;
      roundRectPath(ctx, sx, -bh + 22, 30, 62, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = item.sign.fg;
      ctx.font = '900 13px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const chars = item.sign.text.split("");
      chars.forEach((ch, idx) => {
        ctx.fillText(ch, sx + 15, -bh + 36 + idx * 17);
      });
    }

    ctx.restore();
  }

  _drawTrackballAimAndArc(ctx, snap) {
    const preview = this._computeThrowPreview(snap);

    // 1. Blue ERGO M575 Trackball Motion Trail Ribbon
    if (snap.trail.length > 2) {
      ctx.save();
      for (let i = 1; i < snap.trail.length; i++) {
        const p0 = snap.trail[i - 1];
        const p1 = snap.trail[i];
        const alpha = (i / snap.trail.length) * 0.48;
        ctx.strokeStyle = `rgba(44, 123, 229, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 2 + (i / snap.trail.length) * 6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Dotted 1930s Ink Parabolic Flight Arc Preview
    ctx.save();
    const steps = 16;
    const ctrlX = (preview.startX + preview.targetX) * 0.5 + preview.curveX;
    for (let i = 1; i < steps; i++) {
      const u = i / steps;
      const inv = 1 - u;
      const ax = inv * inv * preview.startX + 2 * inv * u * ctrlX + u * u * preview.targetX;
      const gy = preview.startY + (preview.targetY - preview.startY) * u;
      const z = 4 * u * (1 - u) * preview.arcHeight;
      const ay = gy - z;

      ctx.fillStyle = this.player.nextIsGolden
        ? PALETTE.truckYellowLight
        : preview.isFlickShot
        ? "#6EB0FF"
        : PALETTE.creamLight;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2;
      const r = 3.2 + Math.sin(u * Math.PI) * 2.4;
      ctx.beginPath();
      ctx.arc(ax, ay, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 3. Landing Zone Bullseye Ring on Road / Truck
    const hb = this._getTruckHitbox();
    const dx = preview.targetX - hb.cx;
    const dy = preview.targetY - hb.cy;
    const lockedOnTruck = Math.abs(dx) <= hb.rx && Math.abs(dy) <= hb.ry;

    ctx.translate(preview.targetX, preview.targetY);
    ctx.scale(1, 0.52); // perspective ellipse
    ctx.strokeStyle = lockedOnTruck ? PALETTE.truckYellowLight : PALETTE.creamLight;
    ctx.lineWidth = lockedOnTruck ? 5 : 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, lockedOnTruck ? 28 : 22, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, lockedOnTruck ? 31 : 25, 0, Math.PI * 2);
    ctx.stroke();

    if (lockedOnTruck) {
      ctx.fillStyle = "rgba(255, 224, 102, 0.28)";
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawGarbageTruck(ctx) {
    const t = this.truck;
    const perspScale = this._truckScaleAtY(t.y);
    const beatBounce = Math.abs(Math.sin(this.time * 9.5)) * 5 * perspScale;
    const brakingSquash = t.depthSignal > 0 ? 0.045 : t.depthSignal < 0 ? -0.035 : 0;
    const squashX = (1 + t.hitReact * 0.1 + brakingSquash + Math.sin(this.time * 9.5) * 0.015) * perspScale;
    const squashY = (1 - t.hitReact * 0.09 - brakingSquash - Math.sin(this.time * 9.5) * 0.015) * perspScale;
    const lean = Math.max(-0.08, Math.min(0.08, t.vx * 0.00022));

    ctx.save();
    ctx.translate(t.x, t.y);

    // Road shadow (scales with perspective depth)
    ctx.fillStyle = "rgba(20, 14, 10, 0.36)";
    ctx.beginPath();
    ctx.ellipse(0, 32 * perspScale, 98 * perspScale, 20 * perspScale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, -beatBounce);
    ctx.rotate(lean);
    ctx.scale(squashX, squashY);

    // Rear rubber tires
    ctx.fillStyle = "#2A231E";
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.5;
    roundRectPath(ctx, -84, 6, 26, 30, 8);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 58, 6, 26, 30, 8);
    ctx.fill();
    ctx.stroke();

    // Main iconic Taiwanese Yellow Truck Body
    ctx.fillStyle = PALETTE.truckYellow;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 4;
    roundRectPath(ctx, -88, -94, 176, 110, 18);
    ctx.fill();
    ctx.stroke();

    // Upper roof hood & loudspeaker horn
    ctx.fillStyle = PALETTE.truckYellowDark;
    roundRectPath(ctx, -74, -110, 148, 22, 10);
    ctx.fill();
    ctx.stroke();

    // Flashing orange rooftop warning beacon!
    const beaconGlow = Math.sin(this.time * 16) > 0;
    ctx.fillStyle = beaconGlow ? "#FF6D24" : "#B84914";
    roundRectPath(ctx, 26, -124, 24, 16, 7);
    ctx.fill();
    ctx.stroke();
    if (beaconGlow) {
      ctx.fillStyle = "rgba(255, 195, 70, 0.35)";
      ctx.beginPath();
      ctx.arc(38, -116, 22, 0, Math.PI * 2);
      ctx.fill();
    }

    // Loudspeaker Megaphone Cone on roof (playing Für Elise!)
    ctx.fillStyle = PALETTE.creamLight;
    ctx.beginPath();
    ctx.moveTo(-48, -110);
    ctx.lineTo(-64, -124);
    ctx.lineTo(-28, -124);
    ctx.lineTo(-36, -110);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Vintage Red Taiwanese Banner: "環保清潔隊"
    ctx.fillStyle = PALETTE.red;
    roundRectPath(ctx, -72, -88, 144, 24, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.creamLight;
    ctx.font = '900 15px "Noto Sans TC", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("★ 環保清潔隊 ★", 0, -76);

    // Open Rear Compactor Hopper (THE TARGET!)
    ctx.fillStyle = "#2A201B";
    roundRectPath(ctx, -64, -56, 128, 56, 10);
    ctx.fill();
    ctx.stroke();

    // Inner animated compactor metal teeth / flap
    const paddleY = -48 + Math.sin(t.compactorPhase) * 9;
    ctx.fillStyle = "#6E655B";
    roundRectPath(ctx, -56, paddleY, 112, 16, 4);
    ctx.fill();
    ctx.stroke();

    // Subtle Golden Sweet-Spot Bullseye inside hopper
    ctx.save();
    ctx.strokeStyle = "rgba(255, 224, 102, 0.65)";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.ellipse(0, -24, 24, 15, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Cartoon Pie-Cut Eyes on the Rear Bumper / Taillight Corners!
    const lookX = Math.max(-1, Math.min(1, (this.player.x - t.x) / 220));
    drawPieEye(ctx, -74, -44, 10, 12, lookX, 0.3, t.happyTimer > 0.25);
    drawPieEye(ctx, 74, -44, 10, 12, lookX, 0.3, t.happyTimer > 0.25);

    // Blinking Turn Signals & Glowing Red Brake Lights (Telegraphing X & Y motion!)
    const blinkOn = Math.floor(this.time * 10) % 2 === 0;
    const isBraking = t.depthSignal > 0;

    // Red Brake Lights (glow bright crimson when truck moves closer / down!)
    for (const bx of [-74, 74]) {
      if (isBraking) {
        ctx.fillStyle = "rgba(255, 65, 54, 0.38)";
        ctx.beginPath();
        ctx.arc(bx, -28, 17, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = isBraking ? "#FF3B30" : "#7A2520";
      ctx.beginPath();
      ctx.arc(bx, -28, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Left blinker
    ctx.fillStyle = t.turnSignal < 0 && blinkOn ? "#FF9F1C" : "#6B4516";
    ctx.beginPath();
    ctx.arc(-74, -12, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Right blinker
    ctx.fillStyle = t.turnSignal > 0 && blinkOn ? "#FF9F1C" : "#6B4516";
    ctx.beginPath();
    ctx.arc(74, -12, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Red & Cream Vintage Safety Bumper Stripes
    ctx.fillStyle = PALETTE.creamLight;
    roundRectPath(ctx, -84, 2, 168, 16, 6);
    ctx.fill();
    ctx.save();
    roundRectPath(ctx, -84, 2, 168, 16, 6);
    ctx.clip();
    ctx.fillStyle = PALETTE.red;
    for (let sx = -96; sx < 100; sx += 26) {
      ctx.beginPath();
      ctx.moveTo(sx, 2);
      ctx.lineTo(sx + 12, 2);
      ctx.lineTo(sx + 4, 18);
      ctx.lineTo(sx - 8, 18);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    roundRectPath(ctx, -84, 2, 168, 16, 6);
    ctx.stroke();

    // Cute directional arrow indicator beside truck if turning left/right
    if (t.turnSignal !== 0 && blinkOn) {
      ctx.fillStyle = PALETTE.truckYellowLight;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.5;
      ctx.font = '900 22px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      const arrow = t.turnSignal < 0 ? "◀" : "▶";
      const ax = t.turnSignal < 0 ? -102 : 102;
      ctx.strokeText(arrow, ax, -46);
      ctx.fillText(arrow, ax, -46);
    }

    // Subtle speed-depth indicator above roof when accelerating away (▲) or braking closer (▼)
    if (t.depthSignal !== 0) {
      ctx.fillStyle = t.depthSignal < 0 ? PALETTE.tealLight : PALETTE.redLight;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3;
      ctx.font = '900 18px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      const label = t.depthSignal < 0 ? "▲ 加速拉遠" : "▼ 減速靠近";
      ctx.strokeText(label, 0, -134);
      ctx.fillText(label, 0, -134);
    }

    ctx.restore();
  }

  _drawCarWarning(ctx, car) {
    const blink = Math.floor(this.time * 14) % 2 === 0;
    const x = this._laneCenterX(car.lane, HORIZON_Y + 42);
    const y = HORIZON_Y + 34;

    ctx.save();
    // Subtle lane danger corridor stripe on the asphalt!
    const topL = this._roadBoundsAtY(HORIZON_Y);
    const botL = this._roadBoundsAtY(this.h);
    const f0 = car.lane / 3;
    const f1 = (car.lane + 1) / 3;
    ctx.fillStyle = blink ? "rgba(207, 61, 50, 0.22)" : "rgba(242, 183, 5, 0.14)";
    ctx.beginPath();
    ctx.moveTo(topL.left + topL.width * f0, HORIZON_Y);
    ctx.lineTo(topL.left + topL.width * f1, HORIZON_Y);
    ctx.lineTo(botL.left + botL.width * f1, this.h);
    ctx.lineTo(botL.left + botL.width * f0, this.h);
    ctx.closePath();
    ctx.fill();

    // Bouncing 1930s cartoon warning sign!
    const pop = 1 + Math.sin(this.time * 22) * 0.1;
    ctx.translate(x, y);
    ctx.scale(pop, pop);

    ctx.fillStyle = blink ? PALETTE.red : PALETTE.truckYellow;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(26, 18);
    ctx.lineTo(-26, 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = blink ? PALETTE.creamLight : PALETTE.ink;
    ctx.font = '900 22px "Bungee", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", 0, 2);

    ctx.font = '900 14px "Noto Sans TC", sans-serif';
    ctx.lineWidth = 4;
    ctx.strokeStyle = PALETTE.ink;
    ctx.strokeText("來車！", 0, 34);
    ctx.fillStyle = PALETTE.truckYellowLight;
    ctx.fillText("來車！", 0, 34);
    ctx.restore();
  }

  _drawOncomingCar(ctx, car) {
    const bounce = Math.abs(Math.sin(this.time * 14 + car.lane)) * 4;
    const s = car.scale;

    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.scale(s, s);

    // Road shadow
    ctx.fillStyle = "rgba(20, 14, 10, 0.36)";
    ctx.beginPath();
    ctx.ellipse(0, 18, 66, 15, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, -bounce);

    // Fat cartoon front rubber tires
    ctx.fillStyle = "#241E1A";
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.5;
    roundRectPath(ctx, -60, -4, 20, 26, 7);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 40, -4, 20, 26, 7);
    ctx.fill();
    ctx.stroke();

    if (car.type === "taxi") {
      // 復古台灣小黃計程車 (1930s Rounded Taxi!)
      ctx.fillStyle = "#F4BE1A";
      roundRectPath(ctx, -56, -42, 112, 48, 16);
      ctx.fill();
      ctx.stroke();

      // Cabin roof
      ctx.fillStyle = "#FFE066";
      roundRectPath(ctx, -40, -76, 80, 38, 14);
      ctx.fill();
      ctx.stroke();

      // Windshield
      ctx.fillStyle = "#88B4C4";
      roundRectPath(ctx, -32, -68, 64, 24, 8);
      ctx.fill();
      ctx.stroke();

      // Rooftop TAXI beacon
      ctx.fillStyle = PALETTE.creamLight;
      roundRectPath(ctx, -20, -90, 40, 16, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.red;
      ctx.font = '900 10px "Bungee", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("TAXI", 0, -82);

      // Checkered vintage taxi stripe
      ctx.fillStyle = PALETTE.ink;
      for (let cx = -44; cx <= 36; cx += 16) {
        ctx.fillRect(cx, -14, 8, 6);
      }
    } else if (car.type === "blueTruck") {
      // 台灣經典藍白發財車 (Blue Mini-Truck!)
      // Cargo box peeking behind cab
      ctx.fillStyle = "#D4B180";
      roundRectPath(ctx, -46, -86, 92, 34, 6);
      ctx.fill();
      ctx.stroke();

      // Blue cab body
      ctx.fillStyle = "#2E67A8";
      roundRectPath(ctx, -54, -72, 108, 76, 12);
      ctx.fill();
      ctx.stroke();

      // White roof accent
      ctx.fillStyle = PALETTE.creamLight;
      roundRectPath(ctx, -48, -74, 96, 14, 6);
      ctx.fill();
      ctx.stroke();

      // Wide windshield
      ctx.fillStyle = "#9CC5D1";
      roundRectPath(ctx, -42, -58, 84, 26, 6);
      ctx.fill();
      ctx.stroke();
    } else {
      // 1930s 復古紅老爺車 (Classic Cuphead Crimson Roadster!)
      ctx.fillStyle = PALETTE.red;
      roundRectPath(ctx, -56, -42, 112, 48, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#E1564A";
      roundRectPath(ctx, -38, -74, 76, 36, 15);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#88B4C4";
      roundRectPath(ctx, -30, -66, 60, 22, 8);
      ctx.fill();
      ctx.stroke();
    }

    // Grumpy/Mischievous 1930s Pie-Cut Headlight Eyes!
    drawPieEye(ctx, -36, -24, 11, 11, 0, 0.35);
    drawPieEye(ctx, 36, -24, 11, 11, 0, 0.35);

    // Expressive angled eyebrows over headlights (looks like it's honking at you!)
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-48, -36);
    ctx.lineTo(-26, -30);
    ctx.moveTo(48, -36);
    ctx.lineTo(26, -30);
    ctx.stroke();

    // Vintage Chrome Grille & Smiling/Grinning Bumper
    ctx.fillStyle = PALETTE.creamLight;
    roundRectPath(ctx, -20, -28, 40, 22, 6);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2;
    for (let gx = -12; gx <= 12; gx += 8) {
      ctx.beginPath();
      ctx.moveTo(gx, -26);
      ctx.lineTo(gx, -8);
      ctx.stroke();
    }

    // Front Bumper
    ctx.fillStyle = "#D8D0C2";
    ctx.lineWidth = 3;
    roundRectPath(ctx, -60, -2, 120, 12, 5);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  _drawPedestrian(ctx, p) {
    const persp = Math.max(0.45, Math.min(1.15, 0.52 + ((p.y - HORIZON_Y) / (this.h - HORIZON_Y)) * 0.65));
    const bob = Math.abs(Math.sin(p.walkPhase)) * 7;
    const isHit = p.hitTimer > 0;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(persp, persp);

    // Shadow
    ctx.fillStyle = "rgba(20, 14, 10, 0.3)";
    ctx.beginPath();
    ctx.ellipse(0, 6, 22, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, -bob - (isHit ? 18 : 0));
    if (isHit) {
      ctx.rotate(Math.sin(this.time * 30) * 0.25);
    }

    // Rubber-hose legs
    const legSwing = Math.sin(p.walkPhase) * 9;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-7, -16);
    ctx.lineTo(-9 + legSwing, 2);
    ctx.moveTo(7, -16);
    ctx.lineTo(9 - legSwing, 2);
    ctx.stroke();

    // Cartoon shoes
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.ellipse(-9 + legSwing, 3, 7, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(9 - legSwing, 3, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Character Outfit & Props
    if (p.type === "auntie") {
      // 買菜阿姨: Retro floral/polka dress + red-white plastic grocery bag!
      ctx.fillStyle = "#D65A4F";
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-14, -44);
      ctx.lineTo(14, -44);
      ctx.lineTo(20, -12);
      ctx.lineTo(-20, -12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Grocery bag (紅白塑膠袋)
      ctx.fillStyle = PALETTE.creamLight;
      roundRectPath(ctx, 16, -30, 16, 20, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.red;
      ctx.fillRect(19, -29, 4, 18);
      ctx.fillRect(26, -29, 4, 18);
    } else if (p.type === "uncle") {
      // 遛狗阿伯: Vintage cream shirt + shorts + cute cartoon Shiba!
      ctx.fillStyle = PALETTE.creamLight;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3;
      roundRectPath(ctx, -14, -45, 28, 30, 8);
      ctx.fill();
      ctx.stroke();

      // Little cartoon dog trailing nearby
      const dogX = p.vx >= 0 ? -34 : 34;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.vx >= 0 ? -12 : 12, -28);
      ctx.lineTo(dogX, -12);
      ctx.stroke();

      ctx.fillStyle = "#DF9B47";
      ctx.lineWidth = 2.6;
      roundRectPath(ctx, dogX - 11, -18, 22, 13, 6);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(dogX + (p.vx >= 0 ? 8 : -8), -20, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // 珍奶學生: Retro teal school uniform + giant bubble tea cup!
      ctx.fillStyle = PALETTE.teal;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3;
      roundRectPath(ctx, -14, -45, 28, 32, 8);
      ctx.fill();
      ctx.stroke();

      // Giant Bubble Tea Cup
      ctx.fillStyle = "#E8C391";
      ctx.beginPath();
      ctx.moveTo(15, -38);
      ctx.lineTo(29, -38);
      ctx.lineTo(26, -18);
      ctx.lineTo(18, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Straw
      ctx.strokeStyle = PALETTE.red;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(22, -38);
      ctx.lineTo(25, -49);
      ctx.stroke();
    }

    // Cartoon Head
    ctx.fillStyle = "#FBE2B9";
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -58, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hair / Hat
    ctx.fillStyle = p.type === "auntie" ? "#3B2820" : p.type === "uncle" ? PALETTE.blue : PALETTE.truckYellow;
    ctx.beginPath();
    ctx.arc(0, -64, 15, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eyes (X_X dizzy if hit, pie-cut eyes normally!)
    if (isHit) {
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.6;
      for (const ex of [-6, 6]) {
        ctx.beginPath();
        ctx.moveTo(ex - 3.5, -62);
        ctx.lineTo(ex + 3.5, -55);
        ctx.moveTo(ex + 3.5, -62);
        ctx.lineTo(ex - 3.5, -55);
        ctx.stroke();
      }
      // Circling cartoon dizzy stars!
      for (let s = 0; s < 3; s++) {
        const a = this.time * 9 + (s * Math.PI * 2) / 3;
        drawComicStarburst(
          ctx,
          Math.cos(a) * 18,
          -84 + Math.sin(a) * 6,
          7,
          3.2,
          5,
          PALETTE.truckYellowLight,
          PALETTE.ink,
          a
        );
      }
    } else if (p.windupTimer > 0) {
      // Cheeky angry eyes + pulsing 💢 bubble telegraphing trash throw at player!
      drawPieEye(ctx, -5.5, -59, 4.8, 5.8, 0, 0.4);
      drawPieEye(ctx, 5.5, -59, 4.8, 5.8, 0, 0.4);
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-11, -66);
      ctx.lineTo(-2, -62);
      ctx.moveTo(11, -66);
      ctx.lineTo(2, -62);
      ctx.stroke();

      // Angry shouting mouth
      ctx.fillStyle = PALETTE.red;
      ctx.beginPath();
      ctx.arc(0, -50, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Pulsing comic warning bubble above head
      const pulse = 1 + Math.sin(this.time * 28) * 0.16;
      ctx.save();
      ctx.translate(0, -90);
      ctx.scale(pulse, pulse);
      drawComicStarburst(ctx, 0, 0, 17, 10, 7, PALETTE.redLight, PALETTE.ink, this.time * 4);
      ctx.fillStyle = PALETTE.creamLight;
      ctx.font = '900 15px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("丟!", 0, 1);
      ctx.restore();
    } else {
      const lookDir = Math.sign(p.vx) * 0.4;
      drawPieEye(ctx, -5.5, -59, 4.5, 5.5, lookDir, 0);
      drawPieEye(ctx, 5.5, -59, 4.5, 5.5, lookDir, 0);
      // Cute smile
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -52, 4.5, 0.1, Math.PI - 0.1);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawEnemyJunkTarget(ctx, junk) {
    const u = Math.min(1, junk.elapsed / junk.duration);
    const pulse = 0.85 + Math.sin(this.time * 22) * 0.15;

    ctx.save();
    ctx.translate(junk.targetX, junk.targetY);
    ctx.scale(1, 0.42);

    // Outer pulsing red danger ring on the player's road lane
    ctx.fillStyle = `rgba(207, 61, 50, ${(0.18 + u * 0.25).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(0, 0, 42 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = PALETTE.redLight;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 42 * pulse, 0, Math.PI * 2);
    ctx.stroke();

    // Shrinking impact timing ring showing exact arrival moment
    ctx.strokeStyle = PALETTE.truckYellowLight;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(6, 42 * (1 - u)), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _drawEnemyJunkProjectile(ctx, junk) {
    const u = Math.min(1, junk.elapsed / junk.duration);
    const scale = 0.72 + u * 0.65;

    // Ground shadow
    ctx.save();
    ctx.fillStyle = "rgba(20, 14, 10, 0.26)";
    ctx.beginPath();
    ctx.ellipse(junk.x, junk.groundY, 15 * scale, 6 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(junk.x, junk.y);
    ctx.rotate(junk.rot);
    ctx.scale(scale, scale);

    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.8;

    if (junk.kind === "banana") {
      // Classic 1930s Cartoon Banana Peel!
      ctx.fillStyle = PALETTE.truckYellowLight;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.quadraticCurveTo(18, -2, 16, 14);
      ctx.quadraticCurveTo(6, 4, 0, 8);
      ctx.quadraticCurveTo(-6, 4, -16, 14);
      ctx.quadraticCurveTo(-18, -2, 0, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#5B3924";
      ctx.fillRect(-3, -17, 6, 5);
      ctx.strokeRect(-3, -17, 6, 5);
    } else if (junk.kind === "boba") {
      // Flying Half-Empty Bubble Tea Cup!
      ctx.fillStyle = "#E8C391";
      ctx.beginPath();
      ctx.moveTo(-11, -13);
      ctx.lineTo(11, -13);
      ctx.lineTo(8, 13);
      ctx.lineTo(-8, 13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Pearls inside
      ctx.fillStyle = PALETTE.ink;
      for (const px of [-4, 0, 4]) {
        ctx.beginPath();
        ctx.arc(px, 8, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = PALETTE.red;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(2, -13);
      ctx.lineTo(6, -24);
      ctx.stroke();
    } else {
      // Classic 1930s Cartoon Fishbone!
      ctx.fillStyle = PALETTE.creamLight;
      ctx.beginPath();
      ctx.moveTo(-16, 0);
      ctx.lineTo(14, 0);
      ctx.stroke();
      // Ribs
      for (const rx of [-7, -1, 5]) {
        ctx.beginPath();
        ctx.moveTo(rx, -9);
        ctx.lineTo(rx, 9);
        ctx.stroke();
      }
      // Fish head & tail
      ctx.beginPath();
      ctx.arc(-15, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(13, 0);
      ctx.lineTo(20, -7);
      ctx.lineTo(20, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawTrashBagInFlight(ctx, bag) {
    const u = Math.min(1, bag.elapsed / bag.duration);
    const scale = 1.15 - u * 0.48 + (bag.zHeight / 210) * 0.25;

    // Ground shadow
    ctx.save();
    ctx.fillStyle = "rgba(20, 14, 10, 0.28)";
    const shadowR = Math.max(8, 22 * (1 - u * 0.45) - bag.zHeight * 0.04);
    ctx.beginPath();
    ctx.ellipse(bag.x, bag.groundY, shadowR, shadowR * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Flying cartoon trash bag!
    ctx.save();
    ctx.translate(bag.x, bag.y);
    ctx.rotate(bag.rot);
    ctx.scale(scale, scale);

    this._drawTrashBagGraphic(ctx, bag.palette, bag.isGolden);
    ctx.restore();
  }

  _drawTrashBagGraphic(ctx, palette, isGolden) {
    // Tied bunny-ear knot at top
    ctx.fillStyle = palette.fill;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;

    ctx.beginPath();
    ctx.moveTo(-4, -14);
    ctx.lineTo(-14, -26);
    ctx.lineTo(-2, -20);
    ctx.lineTo(10, -27);
    ctx.lineTo(5, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Plump bouncy bag body
    ctx.beginPath();
    ctx.moveTo(-8, -14);
    ctx.bezierCurveTo(-24, -6, -24, 18, 0, 20);
    ctx.bezierCurveTo(24, 18, 24, -6, 8, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tie ribbon
    ctx.fillStyle = palette.tie;
    roundRectPath(ctx, -9, -16, 18, 6, 3);
    ctx.fill();
    ctx.stroke();

    // Cute cheeky pie-cut face on the trash bag!
    drawPieEye(ctx, -6, 1, 3.8, 4.8, 0.2, -0.2);
    drawPieEye(ctx, 6, 1, 3.8, 4.8, 0.2, -0.2);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 8, 4.5, 0.1, Math.PI - 0.1);
    ctx.stroke();

    if (isGolden) {
      drawComicStarburst(ctx, 16, -16, 9, 4, 4, PALETTE.creamLight, PALETTE.ink, this.time * 5);
    }
  }

  _drawExhaustPuffs(ctx) {
    for (const e of this.exhaustPuffs) {
      const alpha = e.life / e.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha * 0.72;
      ctx.fillStyle = PALETTE.creamLight;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawPlayerScooter(ctx, snap) {
    const p = this.player;
    // Blink subtly during post-crash invulnerability frames
    if (p.invulnTimer > 0 && Math.floor(this.time * 16) % 2 === 0) {
      return;
    }

    const engineVib = Math.sin(this.time * 42) * 1.6;
    const bounce = Math.abs(Math.sin(this.time * 9.5)) * 3.5;
    const hitWobble = p.hitSpin > 0 ? Math.sin(p.hitSpin * Math.PI * 4) * 0.42 : 0;

    ctx.save();
    ctx.translate(p.x, PLAYER_Y);

    // Road shadow
    ctx.fillStyle = "rgba(20, 14, 10, 0.38)";
    ctx.beginPath();
    ctx.ellipse(0, 44, 52, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(engineVib * 0.5, -bounce);
    ctx.rotate(p.tilt + hitWobble);

    // Exhaust muffler on right side
    ctx.fillStyle = "#5B544E";
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    roundRectPath(ctx, 18, 16, 14, 24, 6);
    ctx.fill();
    ctx.stroke();

    // Fat rubber rear scooter tire
    ctx.fillStyle = "#2A231E";
    roundRectPath(ctx, -14, 18, 28, 32, 10);
    ctx.fill();
    ctx.stroke();

    // Classic Retro Taiwanese Scooter Rear Fairing (Vespa-ish Teal & Cream!)
    ctx.fillStyle = PALETTE.teal;
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(-36, -6);
    ctx.bezierCurveTo(-40, 26, -24, 34, 0, 34);
    ctx.bezierCurveTo(24, 34, 40, 26, 36, -6);
    ctx.quadraticCurveTo(0, -18, -36, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Vintage cream stripe on fairing
    ctx.fillStyle = PALETTE.creamLight;
    roundRectPath(ctx, -20, -2, 40, 10, 5);
    ctx.fill();
    ctx.stroke();

    // Glowing Red Taillight
    ctx.fillStyle = PALETTE.redLight;
    roundRectPath(ctx, -12, 8, 24, 11, 5);
    ctx.fill();
    ctx.stroke();

    // Cute License Plate ("TW88")
    ctx.fillStyle = PALETTE.creamLight;
    roundRectPath(ctx, -18, 22, 36, 15, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '900 10px "Bungee", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("TW88", 0, 30);

    // Rider Torso (Vintage Red Jacket!)
    ctx.fillStyle = PALETTE.red;
    ctx.lineWidth = 3.5;
    roundRectPath(ctx, -22, -62, 44, 52, 16);
    ctx.fill();
    ctx.stroke();

    // Fluttering Yellow Vintage Scarf!
    const scarfWave = Math.sin(this.time * 14) * 8;
    ctx.fillStyle = PALETTE.truckYellow;
    ctx.beginPath();
    ctx.moveTo(-12, -58);
    ctx.quadraticCurveTo(-34, -52 + scarfWave, -44, -36 + scarfWave);
    ctx.lineTo(-32, -32 + scarfWave);
    ctx.quadraticCurveTo(-22, -44 + scarfWave, -6, -48);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Left Rubber-Hose Arm gripping handlebar
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-18, -48);
    ctx.quadraticCurveTo(-36, -46, -34, -26);
    ctx.stroke();
    // White Mickey-style glove
    ctx.fillStyle = PALETTE.creamLight;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(-34, -25, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Right Throwing Arm holding the next Trash Bag!
    const aimAngle = Math.atan2(snap.y - (PLAYER_Y - 50), snap.x - p.x);
    const throwWhip = p.throwAnim > 0 ? -Math.sin(p.throwAnim * Math.PI) * 1.15 : 0;
    const armX = 24 + Math.cos(aimAngle + throwWhip) * 20;
    const armY = -48 + Math.sin(aimAngle + throwWhip) * 16 - p.throwAnim * 26;

    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(18, -48);
    ctx.quadraticCurveTo(36, -54, armX, armY);
    ctx.stroke();

    // White cartoon glove
    ctx.fillStyle = PALETTE.creamLight;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(armX, armY, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Draw held trash bag when ready to throw!
    if (p.cooldown <= 0.12) {
      ctx.save();
      ctx.translate(armX + 6, armY - 12);
      ctx.scale(0.86, 0.86);
      const pal = p.nextIsGolden
        ? { fill: PALETTE.truckYellowLight, shade: PALETTE.truckYellowDark, tie: PALETTE.red }
        : (this.throws + 1) % 2 === 0
        ? { fill: "#5CA8E6", shade: "#367BB5", tie: "#FFE066" }
        : { fill: "#F28BA8", shade: "#CC5D7D", tie: "#FBF4E4" };
      this._drawTrashBagGraphic(ctx, pal, p.nextIsGolden);
      ctx.restore();
    }

    // Rider Retro Dome Helmet + Goggles
    ctx.fillStyle = PALETTE.truckYellowLight;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.arc(0, -76, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Racing stripe on helmet
    ctx.fillStyle = PALETTE.red;
    roundRectPath(ctx, -5, -98, 10, 32, 4);
    ctx.fill();
    ctx.stroke();

    // Retro aviator goggles strap on back of helmet
    ctx.fillStyle = "#5B3924";
    ctx.fillRect(-21, -76, 42, 7);
    ctx.strokeRect(-21, -76, 42, 7);

    ctx.restore();
  }

  _drawMusicNotes(ctx) {
    for (const n of this.musicNotes) {
      const alpha = Math.min(1, n.life / n.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '900 26px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = PALETTE.ink;
      ctx.strokeText(n.glyph, n.x, n.y);
      ctx.fillStyle = PALETTE.truckYellowLight;
      ctx.fillText(n.glyph, n.x, n.y);
      ctx.restore();
    }
  }

  _drawParticlesAndTexts(ctx) {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.kind === "starburst") {
        const s = 0.65 + (1 - alpha) * 0.7;
        drawComicStarburst(ctx, p.x, p.y, p.r * s, p.r * 0.52 * s, 9, p.color, PALETTE.ink, p.rot);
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
      const pop = f.life > f.maxLife * 0.82 ? 1.18 : 1.0;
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

  _drawHUD(ctx, snap) {
    // Left Top: Score & Combo Card
    drawCartoonPanel(ctx, 18, 16, 210, 76, 16, PALETTE.creamLight);
    ctx.fillStyle = PALETTE.red;
    ctx.font = '900 13px "Noto Sans TC", sans-serif';
    ctx.textAlign = "left";
    ctx.fillText("得分 SCORE", 34, 38);

    ctx.fillStyle = PALETTE.ink;
    ctx.font = '900 32px "Bungee", "Noto Sans TC", sans-serif';
    ctx.fillText(String(this.score), 34, 72);

    if (this.combo >= 2) {
      drawCartoonPanel(ctx, 238, 22, 126, 46, 12, PALETTE.truckYellowLight);
      ctx.fillStyle = PALETTE.red;
      ctx.font = '900 20px "Bungee", "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(`${this.combo}x COMBO`, 301, 52);
    }

    // Center Top: Timer (Arcade) or Hearts (Endless)
    drawCartoonPanel(
      ctx,
      this.w * 0.5 - 92,
      16,
      184,
      62,
      16,
      this.rushMode ? "#FFE4C4" : PALETTE.creamLight
    );
    ctx.textAlign = "center";
    if (this.mode === "arcade") {
      ctx.fillStyle = this.rushMode ? PALETTE.red : PALETTE.teal;
      ctx.font = '900 12px "Noto Sans TC", sans-serif';
      ctx.fillText(this.rushMode ? "🔥 最後衝刺 TIME" : "剩餘時間 TIME", this.w * 0.5, 35);
      ctx.fillStyle = this.timeLeft <= 10 ? PALETTE.red : PALETTE.ink;
      ctx.font = '900 28px "Bungee", sans-serif';
      ctx.fillText(`${Math.ceil(this.timeLeft)}s`, this.w * 0.5, 65);
    } else {
      ctx.fillStyle = PALETTE.teal;
      ctx.font = '900 12px "Noto Sans TC", sans-serif';
      ctx.fillText("無盡模式 LIVES", this.w * 0.5, 35);
      ctx.font = '900 22px "Noto Sans TC", sans-serif';
      ctx.fillStyle = PALETTE.red;
      const heartsText = "♥".repeat(this.hearts) + "♡".repeat(Math.max(0, 5 - this.hearts));
      ctx.fillText(heartsText, this.w * 0.5, 63);
    }

    // Difficulty / Interference Stage Pill right below Timer
    const stageLabels = [
      { text: "LV.1 熱身期", bg: PALETTE.creamLight, fg: PALETTE.teal },
      { text: "LV.2 🚕 車潮來襲", bg: PALETTE.truckYellowLight, fg: PALETTE.ink },
      { text: "LV.3 💢 路人反擊", bg: "#FFD6C9", fg: PALETTE.red },
      { text: "LV.4 🔥 尖峰大亂鬥", bg: PALETTE.red, fg: PALETTE.creamLight },
    ];
    const st = stageLabels[Math.min(stageLabels.length - 1, this.difficultyLevel - 1)];
    drawCartoonPanel(ctx, this.w * 0.5 - 78, 84, 156, 28, 10, st.bg);
    ctx.fillStyle = st.fg;
    ctx.font = '900 12px "Noto Sans TC", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(st.text, this.w * 0.5, 98);
    ctx.textBaseline = "alphabetic";

    // Right Top: Next Bag Status (Golden Bag indicator!)
    drawCartoonPanel(
      ctx,
      this.w - 228,
      16,
      210,
      64,
      16,
      this.player.nextIsGolden ? PALETTE.truckYellowLight : PALETTE.creamLight
    );
    ctx.textAlign = "left";
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '900 13px "Noto Sans TC", sans-serif';
    ctx.fillText(
      this.player.nextIsGolden ? "✨ 黃金大包就緒！" : "下一個垃圾袋",
      this.w - 212,
      38
    );
    ctx.fillStyle = this.player.nextIsGolden ? PALETTE.red : PALETTE.teal;
    ctx.font = '900 15px "Noto Sans TC", sans-serif';
    const untilGold = 4 - (this.combo % 4);
    ctx.fillText(
      this.player.nextIsGolden ? "命中即享 2.5 倍加分！" : `再連中 ${untilGold} 袋變黃金大包`,
      this.w - 212,
      62
    );

    // Bottom Left: Vintage Spinning Vinyl "Now Playing" Jukebox Pill!
    const curTrack = this.audio.getCurrentTrack();
    if (curTrack) {
      drawCartoonPanel(ctx, 18, this.h - 60, 266, 44, 14, PALETTE.creamLight);
      // Spinning cartoon vinyl record icon
      ctx.save();
      ctx.translate(42, this.h - 38);
      ctx.rotate(this.time * 3.2);
      ctx.fillStyle = PALETTE.ink;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(251, 244, 228, 0.35)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 1.3);
      ctx.stroke();
      ctx.fillStyle = PALETTE.red;
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.creamLight;
      ctx.beginPath();
      ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.textAlign = "left";
      ctx.fillStyle = PALETTE.red;
      ctx.font = '900 10px "Noto Sans TC", sans-serif';
      ctx.fillText("JUKEBOX 輪播配樂", 64, this.h - 44);
      ctx.fillStyle = PALETTE.ink;
      ctx.font = '900 14px "Noto Sans TC", sans-serif';
      ctx.fillText(curTrack.title, 64, this.h - 26);
    }

    // Track Switch Toast Banner (fades smoothly when song rotates)
    if (this.trackBannerTimer > 0 && this.trackBannerText) {
      const alpha = Math.min(1, this.trackBannerTimer / 0.5);
      ctx.save();
      ctx.globalAlpha = alpha;
      drawCartoonPanel(ctx, this.w * 0.5 - 165, 118, 330, 36, 12, PALETTE.truckYellowLight);
      ctx.fillStyle = PALETTE.ink;
      ctx.font = '900 14px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.trackBannerText, this.w * 0.5, 136);
      ctx.restore();
    }
  }

  _drawCustomCursor(ctx, snap) {
    ctx.save();
    ctx.translate(snap.x, snap.y);

    // Vintage cartoon crosshair
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = snap.leftFlash > 0.1 ? PALETTE.redLight : PALETTE.truckYellowLight;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = PALETTE.red;
    ctx.beginPath();
    ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

