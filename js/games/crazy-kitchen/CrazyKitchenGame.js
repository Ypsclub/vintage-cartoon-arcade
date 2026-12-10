import {
  PALETTE,
  drawPieEye,
  drawComicStarburst,
  drawCartoonPanel,
  roundRectPath,
  drawAnnouncerBanner,
  drawFilmOverlay,
} from "../../engine/retro-fx.js";
import {
  INGREDIENTS,
  STATION_META,
  RECIPES,
  KITCHEN_STAGES,
  matchRecipe,
  canAddToPlate,
  generateRandomKitchenLayout,
} from "./recipes.js";

const COLS = 12;
const ROWS = 7;
const TILE = 76;
const GRID_X = Math.floor((1120 - COLS * TILE) * 0.5); // 104
const GRID_Y = 122;

const CRATE_MAP = {
  "1": "dough",
  "2": "youtiao",
  "3": "egg",
  "4": "guabao_bun",
  "5": "pork",
  "6": "peanut",
  "7": "sugar",
  "8": "cilantro",
};

const STATION_CHAR_MAP = {
  O: "oven",
  F: "fryer",
  G: "pan",
  R: "braiser",
  C: "board",
  S: "serve",
  P: "plates",
  T: "trash",
};

export class CrazyKitchenGame {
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
    this.playerMode = "1p"; // '1p' | '2p'
    this.stageIndex = 0;
    this.stage = KITCHEN_STAGES[0];
    this.currentFloorplanName = "中央島台廚房";

    // Preload AI-generated vintage kitchen floor artwork for every stage!
    this.stageBgImages = {};
    for (const st of KITCHEN_STAGES) {
      if (st.bgImage) {
        const img = new Image();
        img.src = st.bgImage;
        this.stageBgImages[st.id] = img;
      }
    }

    this.time = 0;
    this.introTimer = 0;
    this.timeLeft = 150;

    // Score & Order Stats
    this.score = 0;
    this.inOrderCount = 0;
    this.outOfOrderCount = 0;
    this.expiredCount = 0;
    this.orderStreak = 0;
    this.maxStreak = 0;
    this.throwsCaught = 0;

    // Kitchen Grid & Entities
    this.grid = [];
    this.chefs = [];
    this.activeChefIndex = 0; // Used in 1P mode (can switch between Chef 1 & Chef 2!)
    this.floorItems = [];
    this.thrownItems = [];
    this.orders = [];
    this.orderSpawnTimer = 1.5;
    this.nextOrderId = 1;

    // FX
    this.particles = [];
    this.floatTexts = [];
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.trackBannerText = "";
    this.trackBannerTimer = 0;

    // Keyboard state for 2P (WASD / Arrows / Space / E / F / J / K / Tab)
    this.keys = new Set();
    this._boundKeyDown = this._handleKeyDown.bind(this);
    this._boundKeyUp = this._handleKeyUp.bind(this);
    this._boundMiddleClick = this._handleMiddleClick.bind(this);
    window.addEventListener("keydown", this._boundKeyDown);
    window.addEventListener("keyup", this._boundKeyUp);
    this.canvas.addEventListener("mousedown", this._boundMiddleClick);

    this._unsubLeftDown = this.trackball.onLeftDown((snap) => {
      if (this.state === "playing") {
        this._handleTrackballLeftClick(snap);
      }
    });

    this._unsubRightDown = this.trackball.onRightDown((snap) => {
      if (this.state === "playing") {
        this._handleTrackballRightClick(snap);
      }
    });

    this._unsubTrackChange = this.audio.onTrackChange((track) => {
      if (this.state === "playing" || this.state === "intro") {
        this.trackBannerText = `🎵 廚房配樂：${track.title}`;
        this.trackBannerTimer = 2.6;
      }
    });

    this._buildGridFromStage(this.stage);

    this._rafId = null;
    this._lastTs = 0;
    this._running = false;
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
    window.removeEventListener("keydown", this._boundKeyDown);
    window.removeEventListener("keyup", this._boundKeyUp);
    this.canvas.removeEventListener("mousedown", this._boundMiddleClick);
    this._unsubLeftDown?.();
    this._unsubRightDown?.();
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
      this.audio.startKitchenMusic();
    }
  }

  /* =========================================================================
     OVERLAYS (STAGE & MODE SELECT / HELP / PAUSE / SCORECARD)
     ========================================================================= */

  showStartOverlay() {
    this.state = "menu";
    this.audio.stopMusic();
    this.stage = KITCHEN_STAGES[this.stageIndex];
    this._buildGridFromStage(this.stage);

    const stageButtons = KITCHEN_STAGES.map(
      (st, idx) => `
        <button class="retro-btn small ${idx === this.stageIndex ? "yellow" : "secondary"}" data-stage="${idx}" type="button">
          ${st.number}：${st.name}
        </button>
      `
    ).join("");

    const activeStage = KITCHEN_STAGES[this.stageIndex];
    const recipeSummary = activeStage.recipes
      .map((rid) => `<strong>【${RECIPES[rid].name}】</strong>${RECIPES[rid].subtitle}`)
      .join("<br/>");

    this.overlayEl.classList.remove("hidden");
    this.overlayEl.innerHTML = `
      <div class="overlay-card" style="width:min(720px,96%);">
        <span class="overlay-kicker">★ 小遊戲 3 · 1930s 茶杯頭 × 煮過頭風格 ★</span>
        <h2 class="overlay-title">瘋狂廚房！</h2>
        <p class="overlay-sub">依序出餐拿高分、跨中島拋接食材！支援單人滑鼠切換雙廚，或 2P 同樂合作！</p>

        <div class="mode-row" style="margin-bottom:12px;">
          ${stageButtons}
        </div>

        <div class="rules-grid">
          <div class="rule-box">
            <strong>📋 本關菜單（${activeStage.name}）</strong>
            <p>${recipeSummary}</p>
          </div>
          <div class="rule-box">
            <strong>⭐ 依序出餐高分規則</strong>
            <p>先出最左邊 <strong>#1 優先訂單</strong>可得<strong>滿分＋連擊小費</strong>；先出後面訂單也能得分但較低！</p>
          </div>
          <div class="rule-box">
            <strong>🖱️ 1P 滑鼠操作</strong>
            <p><strong>移動滑鼠</strong>走位＆瞄準 ｜ <strong>左鍵</strong>拿放／切菜／組裝／出餐 ｜ <strong>右鍵</strong>丟食材 ｜ <strong>點隊友 / Tab / 中鍵</strong>切換廚師！</p>
          </div>
          <div class="rule-box">
            <strong>⌨️ 2P 雙人同樂（鍵盤隊友）</strong>
            <p>1P 用滑鼠，2P 用 <strong>WASD／方向鍵</strong>移動、<strong>Space / E / J</strong> 互動切菜、<strong>F / K / Shift</strong> 丟食材給對方！</p>
          </div>
        </div>

        <div class="mode-row">
          <button id="ov-start-1p" class="retro-btn" type="button">
            👨‍🍳 單人挑戰（滑鼠雙廚切換）
          </button>
          <button id="ov-start-2p" class="retro-btn teal" type="button">
            👨‍🍳👩‍🍳 雙人合作（滑鼠 ＋ 鍵盤）
          </button>
        </div>
      </div>
    `;

    this.overlayEl.querySelectorAll("[data-stage]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.audio.unlock();
        this.audio.playClick();
        this.stageIndex = Number(btn.dataset.stage);
        this.showStartOverlay();
      });
    });

    this.overlayEl.querySelector("#ov-start-1p").addEventListener("click", () => {
      this.audio.unlock();
      this.audio.playStartFanfare();
      this._beginMatch("1p");
    });

    this.overlayEl.querySelector("#ov-start-2p").addEventListener("click", () => {
      this.audio.unlock();
      this.audio.playStartFanfare();
      this._beginMatch("2p");
    });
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
      <div class="overlay-card" style="width:min(680px,96%);">
        <span class="overlay-kicker">瘋狂廚房・料理食譜與操作</span>
        <h2 class="overlay-title">怎麼做出完美料理？</h2>
        <div class="rules-grid">
          <div class="rule-box">
            <strong>🫓 燒餅食譜（3 樣食材）</strong>
            <p>生麵皮 → <strong>🔥烤箱</strong>烤熟<br/>生油條 → <strong>♨️油鍋</strong>炸酥<br/>生雞蛋 → <strong>🍳煎鍋</strong>煎熟<br/>全部裝進<strong>🍽️盤子</strong>送至<strong>🛎️出餐口</strong>！</p>
          </div>
          <div class="rule-box">
            <strong>🥙 挂包食譜（5 樣食材）</strong>
            <p>生爌肉 → <strong>🍲魯鍋</strong>魯入味<br/>生香菜 → <strong>🔪砧板</strong>切 4 下<br/>加上<strong>挂包麵皮＋花生粉＋糖粉</strong>裝盤出餐！</p>
          </div>
          <div class="rule-box">
            <strong>🌀 跨中島丟食材神技</strong>
            <p>按 <strong>右鍵（2P 按 F / Shift）</strong>可把食材直接丟給隊友接住，甚至直接<strong>精準丟進烤箱／鍋具／砧板</strong>！</p>
          </div>
          <div class="rule-box">
            <strong>🔥 小心燒焦與順序</strong>
            <p>煮好響鈴後別放太久以免焦掉（焦炭要丟🗑️廚餘桶）；依序先出最左邊 <strong>#1 訂單</strong>分數最高！</p>
          </div>
        </div>
        <div class="mode-row">
          <button id="ov-close-help" class="retro-btn yellow" type="button">
            ${wasPlaying ? "▶ 回到廚房開煮！" : "✔ 我懂了！"}
          </button>
        </div>
      </div>
    `;
    this.overlayEl.querySelector("#ov-close-help").addEventListener("click", () => {
      this.audio.playClick();
      if (wasPlaying) {
        this.state = "playing";
        this.overlayEl.classList.add("hidden");
        this.audio.startKitchenMusic();
      } else {
        this.showStartOverlay();
      }
    });
  }

  _showPauseOverlay() {
    this.overlayEl.classList.remove("hidden");
    this.overlayEl.innerHTML = `
      <div class="overlay-card">
        <span class="overlay-kicker">暫停中 PAUSED</span>
        <h2 class="overlay-title">廚房先關火！</h2>
        <p class="overlay-sub">${this.stage.number}：${this.stage.name} ｜ 目前得分：<strong>${this.score}</strong> 分</p>
        <div class="mode-row">
          <button id="ov-resume" class="retro-btn yellow" type="button">▶ 繼續營業</button>
          <button id="ov-restart" class="retro-btn" type="button">↻ 重新開局</button>
          <button id="ov-stage-menu" class="retro-btn secondary" type="button">📋 切換關卡／人數</button>
        </div>
      </div>
    `;
    this.overlayEl.querySelector("#ov-resume").addEventListener("click", () => {
      this.audio.playClick();
      this.togglePause();
    });
    this.overlayEl.querySelector("#ov-restart").addEventListener("click", () => {
      this.audio.playStartFanfare();
      this._beginMatch(this.playerMode);
    });
    this.overlayEl.querySelector("#ov-stage-menu").addEventListener("click", () => {
      this.audio.playClick();
      this.showStartOverlay();
    });
  }

  _showGameOverOverlay(isNewRecord) {
    let grade = "C";
    let comment = "多利用右鍵跨中島丟食材，出餐速度會快一倍喔！";
    if (this.score >= 2200) {
      grade = "S";
      comment = "米其林三星台灣小吃傳奇！依序出餐零失誤！";
    } else if (this.score >= 1500) {
      grade = "A+";
      comment = "超狂手速！客人都排隊給五星好評啦！";
    } else if (this.score >= 950) {
      grade = "A";
      comment = "默契絕佳的金牌廚師團隊！";
    } else if (this.score >= 500) {
      grade = "B";
      comment = "節奏抓到了！優先完成最左邊 #1 訂單分數會暴衝喔！";
    }

    this.audio.playGameOver(grade === "S" || grade === "A+" || grade === "A");

    this.overlayEl.classList.remove("hidden");
    this.overlayEl.innerHTML = `
      <div class="overlay-card">
        <span class="overlay-kicker">打烊啦！KITCHEN CLOSED!</span>
        <h2 class="overlay-title">${this.stage.name}・營業結算</h2>
        ${isNewRecord ? `<div class="new-record-pill">🏆 刷新最高分紀錄！</div>` : ""}
        <p class="overlay-sub">${comment}</p>
        <div class="scorecard-grade-wrap">
          <div class="grade-stamp">
            <span>RANK</span>
            <strong>${grade}</strong>
          </div>
          <div class="stats-table">
            <div class="stat-cell good"><span>總營業得分</span><strong>${this.score}</strong></div>
            <div class="stat-cell good"><span>依序滿分出餐</span><strong>${this.inOrderCount} 份</strong></div>
            <div class="stat-cell"><span>非依序出餐</span><strong>${this.outOfOrderCount} 份</strong></div>
            <div class="stat-cell good"><span>最高依序連擊</span><strong>${this.maxStreak}x</strong></div>
            <div class="stat-cell"><span>空中接住食材</span><strong>${this.throwsCaught} 次</strong></div>
            <div class="stat-cell bad"><span>超時退單</span><strong>${this.expiredCount} 份</strong></div>
          </div>
        </div>
        <div class="mode-row">
          <button id="ov-play-again" class="retro-btn" type="button">↻ 再煮一輪！</button>
          <button id="ov-next-stage" class="retro-btn yellow" type="button">📋 換關卡／模式</button>
        </div>
      </div>
    `;

    this.overlayEl.querySelector("#ov-play-again").addEventListener("click", () => {
      this.audio.playStartFanfare();
      this._beginMatch(this.playerMode);
    });
    this.overlayEl.querySelector("#ov-next-stage").addEventListener("click", () => {
      this.audio.playClick();
      this.showStartOverlay();
    });
  }

  /* =========================================================================
     GRID & MATCH INITIALIZATION
     ========================================================================= */

  _buildGridFromStage(stage) {
    // Generate a fresh, randomized, ergonomic kitchen layout on every game start!
    const generated = generateRandomKitchenLayout(stage);
    const activeLayout = generated.layout;
    this.currentFloorplanName = generated.floorplanName;

    this.grid = [];
    let spawnA = { x: GRID_X + 2.5 * TILE, y: GRID_Y + 2.5 * TILE };
    let spawnB = { x: GRID_X + 9.5 * TILE, y: GRID_Y + 2.5 * TILE };

    for (let r = 0; r < ROWS; r++) {
      const row = [];
      const line = activeLayout[r] || "############";
      for (let c = 0; c < COLS; c++) {
        const ch = line[c] || "#";
        let type = "floor";
        let crateItem = null;

        if (ch === "#") type = "counter";
        else if (ch === "A") {
          type = "floor";
          spawnA = { x: GRID_X + (c + 0.5) * TILE, y: GRID_Y + (r + 0.5) * TILE };
        } else if (ch === "B") {
          type = "floor";
          spawnB = { x: GRID_X + (c + 0.5) * TILE, y: GRID_Y + (r + 0.5) * TILE };
        } else if (CRATE_MAP[ch]) {
          type = "crate";
          crateItem = CRATE_MAP[ch];
        } else if (STATION_CHAR_MAP[ch]) {
          type = STATION_CHAR_MAP[ch];
        }

        row.push({
          r,
          c,
          type,
          crateItem,
          item: null, // Held item on counter / station / plate
          cookProgress: 0,
          burnProgress: 0,
          chopProgress: 0,
          dinged: false,
        });
      }
      this.grid.push(row);
    }

    // Place 2 starter clean plates on the middle island counters so players see plates right away!
    this.chefs = [
      this._makeChef(0, "1P 紅帽大廚", PALETTE.red, spawnA.x, spawnA.y),
      this._makeChef(1, "2P 藍帽副廚", PALETTE.blue, spawnB.x, spawnB.y),
    ];
    this.activeChefIndex = 0;
  }

  _makeChef(id, label, color, x, y) {
    return {
      id,
      label,
      color,
      x,
      y,
      vx: 0,
      vy: 0,
      dirX: id === 0 ? 1 : -1,
      dirY: 0,
      walkPhase: 0,
      held: null, // null | { kind: 'item', id: string } | { kind: 'plate', items: string[] }
      chopAnim: 0,
      throwAnim: 0,
      targetTile: null,
    };
  }

  _beginMatch(playerMode) {
    this.playerMode = playerMode;
    this.stage = KITCHEN_STAGES[this.stageIndex];
    this.state = "intro";
    this.introTimer = 1.45;
    this.timeLeft = this.stage.duration;

    this.score = 0;
    this.inOrderCount = 0;
    this.outOfOrderCount = 0;
    this.expiredCount = 0;
    this.orderStreak = 0;
    this.maxStreak = 0;
    this.throwsCaught = 0;

    this._buildGridFromStage(this.stage);
    this.floorItems = [];
    this.thrownItems = [];
    this.orders = [];
    this.particles = [];
    this.floatTexts = [];
    this.nextOrderId = 1;
    this.orderSpawnTimer = 2.0;

    // Seed 2 initial customer orders right away!
    this._spawnOrder();
    this._spawnOrder();

    this.overlayEl.classList.add("hidden");
    this.audio.setTempoMultiplier(1.0);
    this.audio.startKitchenMusic();
    const cur = this.audio.getCurrentTrack();
    if (cur) {
      this.trackBannerText = `🎵 廚房配樂：${cur.title}`;
      this.trackBannerTimer = 2.6;
    }
  }

  _endMatch() {
    this.state = "gameover";
    this.audio.stopMusic();
    this.trackball.exitPointerLock();
    const isNewRecord = this.onHighScore ? this.onHighScore(this.score) : false;
    this._showGameOverOverlay(isNewRecord);
  }

  /* =========================================================================
     INPUT HANDLING (1P MOUSE + 2P KEYBOARD CO-OP)
     ========================================================================= */

  _handleMiddleClick(e) {
    if (this.state !== "playing" || this.playerMode !== "1p") return;
    if (e.button === 1) {
      e.preventDefault();
      this._switchActiveChef();
    }
  }

  _handleKeyDown(e) {
    const code = e.code;
    if (this.state !== "playing") return;

    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Tab"].includes(code)) {
      e.preventDefault();
    }

    const wasDown = this.keys.has(code);
    this.keys.add(code);

    if (wasDown) return;

    if (this.playerMode === "1p") {
      if (code === "Tab" || code === "Space" || code === "KeyQ") {
        this._switchActiveChef();
      }
      return;
    }

    // 2P Mode: Keyboard controls Chef 2 (藍帽副廚)!
    if (code === "Space" || code === "KeyE" || code === "KeyJ") {
      this._interactChef(this.chefs[1]);
    } else if (code === "KeyF" || code === "KeyK" || code === "ShiftLeft" || code === "ShiftRight") {
      this._throwFromChef(this.chefs[1]);
    }
  }

  _handleKeyUp(e) {
    this.keys.delete(e.code);
  }

  _switchActiveChef() {
    this.activeChefIndex = 1 - this.activeChefIndex;
    const ch = this.chefs[this.activeChefIndex];
    this.audio.playClick();
    this._spawnFloatText(ch.x, ch.y - 46, "🔄 切換主廚！", PALETTE.truckYellowLight, 18);
  }

  _handleTrackballLeftClick(snap) {
    // In 1P mode, clicking directly on the partner chef switches active chef smoothly!
    if (this.playerMode === "1p") {
      const otherIdx = 1 - this.activeChefIndex;
      const other = this.chefs[otherIdx];
      if (Math.hypot(snap.x - other.x, snap.y - other.y) <= 36) {
        this._switchActiveChef();
        return;
      }
    }

    const chef = this.playerMode === "1p" ? this.chefs[this.activeChefIndex] : this.chefs[0];
    this._interactChef(chef, snap);
  }

  _handleTrackballRightClick(snap) {
    const chef = this.playerMode === "1p" ? this.chefs[this.activeChefIndex] : this.chefs[0];
    const dx = snap.x - chef.x;
    const dy = snap.y - chef.y;
    const len = Math.hypot(dx, dy);
    if (len > 8) {
      chef.dirX = dx / len;
      chef.dirY = dy / len;
    }
    this._throwFromChef(chef);
  }

  /* =========================================================================
     CHEF INTERACTION, ASSEMBLY, COOKING & THROWING LOGIC
     ========================================================================= */

  _getTileAt(r, c) {
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return null;
    return this.grid[r][c];
  }

  _findTargetTile(chef, cursorSnap = null) {
    // Prefer tile directly in front of chef; if cursorSnap is provided & adjacent to chef, favor cursor tile!
    if (cursorSnap) {
      const cc = Math.floor((cursorSnap.x - GRID_X) / TILE);
      const cr = Math.floor((cursorSnap.y - GRID_Y) / TILE);
      const t = this._getTileAt(cr, cc);
      if (t && t.type !== "floor") {
        const tx = GRID_X + (cc + 0.5) * TILE;
        const ty = GRID_Y + (cr + 0.5) * TILE;
        if (Math.hypot(tx - chef.x, ty - chef.y) <= TILE * 1.48) {
          return t;
        }
      }
    }

    const probeX = chef.x + chef.dirX * (TILE * 0.62);
    const probeY = chef.y + chef.dirY * (TILE * 0.62);
    const c = Math.floor((probeX - GRID_X) / TILE);
    const r = Math.floor((probeY - GRID_Y) / TILE);
    const direct = this._getTileAt(r, c);
    if (direct && direct.type !== "floor") return direct;

    // Fallback: closest non-floor neighbor within reach
    let best = null;
    let bestDist = TILE * 1.18;
    const chefC = Math.floor((chef.x - GRID_X) / TILE);
    const chefR = Math.floor((chef.y - GRID_Y) / TILE);
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nt = this._getTileAt(chefR + dr, chefC + dc);
        if (!nt || nt.type === "floor") continue;
        const tx = GRID_X + (nt.c + 0.5) * TILE;
        const ty = GRID_Y + (nt.r + 0.5) * TILE;
        const d = Math.hypot(tx - chef.x, ty - chef.y);
        if (d < bestDist) {
          bestDist = d;
          best = nt;
        }
      }
    }
    return best;
  }

  _interactChef(chef, cursorSnap = null) {
    // 1. If empty hands, check nearby floor item first if no urgent station right in front
    const tile = this._findTargetTile(chef, cursorSnap);

    if (!chef.held) {
      const floorIdx = this.floorItems.findIndex(
        (fi) => Math.hypot(fi.x - chef.x, fi.y - chef.y) <= 46
      );
      if (floorIdx !== -1 && (!tile || (!tile.item && tile.type === "counter"))) {
        chef.held = this.floorItems[floorIdx].obj;
        this.floorItems.splice(floorIdx, 1);
        this.audio.playClick();
        return;
      }
    }

    if (!tile) {
      // Drop held item neatly on floor if nowhere to place
      if (chef.held) {
        this.floorItems.push({ x: chef.x + chef.dirX * 26, y: chef.y + chef.dirY * 26, obj: chef.held });
        chef.held = null;
        this.audio.playClick();
      }
      return;
    }

    const tx = GRID_X + (tile.c + 0.5) * TILE;
    const ty = GRID_Y + (tile.r + 0.5) * TILE;

    // --- TRASH BIN ---
    if (tile.type === "trash") {
      if (chef.held) {
        if (chef.held.kind === "plate") {
          // Empty the plate and keep clean plate!
          chef.held.items = [];
          this._spawnFloatText(tx, ty - 28, "🗑️ 清空盤子", PALETTE.creamLight, 16);
        } else {
          chef.held = null;
          this._spawnFloatText(tx, ty - 28, "🗑️ 丟棄", PALETTE.creamLight, 16);
        }
        this.audio.playRoadMiss();
      }
      return;
    }

    // --- SERVING WINDOW ---
    if (tile.type === "serve") {
      if (chef.held && chef.held.kind === "plate") {
        this._attemptServe(chef.held.items, tx, ty);
        if (matchRecipe(chef.held.items, this.stage.recipes)) {
          // Consumed if it matched an active order (handled inside _attemptServe)
          if (this._lastServeConsumed) {
            chef.held = null;
          }
        }
      } else {
        this._spawnFloatText(tx, ty - 26, "🍽️ 請裝盤出餐！", PALETTE.truckYellowLight, 16);
      }
      return;
    }

    // --- PLATES STACK ---
    if (tile.type === "plates") {
      if (!chef.held) {
        chef.held = { kind: "plate", items: [] };
        this.audio.playClick();
      } else if (chef.held.kind === "item") {
        // Smart convenience: holding a ready ingredient at Plate Stack puts it straight onto a new Plate!
        if (canAddToPlate([], chef.held.id, this.stage.recipes)) {
          chef.held = { kind: "plate", items: [chef.held.id] };
          this.audio.playClick();
          this._spawnFloatText(tx, ty - 26, "🍽️ 裝盤！", PALETTE.creamLight, 16);
        } else {
          this._spawnFloatText(tx, ty - 26, "需先料理再裝盤！", PALETTE.redLight, 15);
        }
      }
      return;
    }

    // --- INGREDIENT CRATE ---
    if (tile.type === "crate") {
      if (!chef.held) {
        chef.held = { kind: "item", id: tile.crateItem };
        this.audio.playClick();
        return;
      }
      // Smart convenience: holding a Plate at a ready-to-plate crate (e.g. 麵皮/花生粉/糖粉) scoops it directly!
      if (chef.held.kind === "plate" && canAddToPlate(chef.held.items, tile.crateItem, this.stage.recipes)) {
        chef.held.items.push(tile.crateItem);
        this.audio.playClick();
        this._spawnFloatText(tx, ty - 26, `+${INGREDIENTS[tile.crateItem].short}`, PALETTE.truckYellowLight, 17);
      }
      return;
    }

    // --- CUTTING BOARD ---
    if (tile.type === "board") {
      if (!chef.held && tile.item && tile.item.kind === "item") {
        const ing = INGREDIENTS[tile.item.id];
        if (ing && ing.needsStation === "board") {
          // CHOP!
          tile.chopProgress++;
          chef.chopAnim = 1.0;
          this.audio.playChop();
          this._spawnBurst(tx, ty - 8, ing.color, 6);
          if (tile.chopProgress >= ing.chopSteps) {
            tile.item = { kind: "item", id: ing.transformsTo };
            tile.chopProgress = 0;
            this.audio.playCookDone();
            this._spawnFloatText(tx, ty - 30, "🔪 切好啦！", PALETTE.truckYellowLight, 18);
          }
          return;
        }
      }
      // Drop choppable item onto empty board
      if (chef.held && chef.held.kind === "item" && !tile.item) {
        const ing = INGREDIENTS[chef.held.id];
        if (ing && ing.needsStation === "board") {
          tile.item = chef.held;
          tile.chopProgress = 0;
          chef.held = null;
          this.audio.playClick();
          return;
        }
      }
      // Fall through to standard pickup / plating if already chopped!
    }

    // --- COOKING STATIONS (OVEN / FRYER / PAN / BRAISER) ---
    if (["oven", "fryer", "pan", "braiser"].includes(tile.type)) {
      if (chef.held && chef.held.kind === "item" && !tile.item) {
        const ing = INGREDIENTS[chef.held.id];
        if (ing && ing.needsStation === tile.type) {
          tile.item = chef.held;
          tile.cookProgress = 0;
          tile.burnProgress = 0;
          tile.dinged = false;
          chef.held = null;
          this.audio.playSizzle();
          this._spawnFloatText(tx, ty - 28, `${STATION_META[tile.type].icon} 開始料理！`, PALETTE.truckYellowLight, 16);
          return;
        } else {
          this._spawnFloatText(tx, ty - 28, `這裡只${STATION_META[tile.type].action}！`, PALETTE.redLight, 15);
          return;
        }
      }

      // Holding a Plate -> scoop finished food straight from station onto plate!
      if (chef.held && chef.held.kind === "plate" && tile.item && tile.item.kind === "item") {
        if (canAddToPlate(chef.held.items, tile.item.id, this.stage.recipes)) {
          chef.held.items.push(tile.item.id);
          tile.item = null;
          tile.cookProgress = 0;
          tile.burnProgress = 0;
          tile.dinged = false;
          this.audio.playClick();
          this._spawnFloatText(tx, ty - 28, "🍽️ 盛盤完成！", PALETTE.truckYellowLight, 17);
          return;
        }
      }

      // Empty hands -> take finished/burnt item out of station
      if (!chef.held && tile.item) {
        const ing = tile.item.kind === "item" ? INGREDIENTS[tile.item.id] : null;
        if (ing && ing.needsStation === tile.type && tile.cookProgress < ing.cookTime) {
          this._spawnFloatText(tx, ty - 28, "還沒熟喔！", PALETTE.creamLight, 15);
          return;
        }
        chef.held = tile.item;
        tile.item = null;
        tile.cookProgress = 0;
        tile.burnProgress = 0;
        tile.dinged = false;
        this.audio.playClick();
        return;
      }
      return;
    }

    // --- COUNTER & GENERAL PICKUP / ASSEMBLY ---
    if (!chef.held && tile.item) {
      chef.held = tile.item;
      tile.item = null;
      this.audio.playClick();
      return;
    }

    if (chef.held && !tile.item) {
      tile.item = chef.held;
      chef.held = null;
      this.audio.playClick();
      return;
    }

    // Smart Plate Assembly on Counter (Chef holds item + Counter has plate, OR vice-versa!)
    if (chef.held && tile.item) {
      if (chef.held.kind === "item" && tile.item.kind === "plate") {
        if (canAddToPlate(tile.item.items, chef.held.id, this.stage.recipes)) {
          tile.item.items.push(chef.held.id);
          chef.held = null;
          this.audio.playClick();
          this._spawnFloatText(tx, ty - 28, "✨ 組合進盤子！", PALETTE.truckYellowLight, 16);
          return;
        }
      } else if (chef.held.kind === "plate" && tile.item.kind === "item") {
        if (canAddToPlate(chef.held.items, tile.item.id, this.stage.recipes)) {
          chef.held.items.push(tile.item.id);
          tile.item = null;
          this.audio.playClick();
          this._spawnFloatText(tx, ty - 28, "✨ 盛進盤子！", PALETTE.truckYellowLight, 16);
          return;
        }
      } else if (chef.held.kind === "plate" && tile.item.kind === "plate") {
        // Merge two compatible plates!
        const merged = [...tile.item.items];
        let ok = true;
        for (const it of chef.held.items) {
          if (canAddToPlate(merged, it, this.stage.recipes)) merged.push(it);
          else {
            ok = false;
            break;
          }
        }
        if (ok && chef.held.items.length > 0) {
          tile.item.items = merged;
          chef.held.items = [];
          this.audio.playClick();
          this._spawnFloatText(tx, ty - 28, "✨ 合併裝盤！", PALETTE.truckYellowLight, 16);
          return;
        }
      }
    }
  }

  _throwFromChef(chef) {
    if (!chef.held) return;
    if (chef.held.kind === "plate") {
      this._spawnFloatText(chef.x, chef.y - 44, "盤子不能丟喔！", PALETTE.redLight, 16);
      return;
    }

    const item = chef.held;
    chef.held = null;
    chef.throwAnim = 1.0;

    const throwDist = TILE * 3.2;
    const startX = chef.x;
    const startY = chef.y - 14;
    const targetX = Math.max(GRID_X + 24, Math.min(GRID_X + COLS * TILE - 24, startX + chef.dirX * throwDist));
    const targetY = Math.max(GRID_Y + 24, Math.min(GRID_Y + ROWS * TILE - 24, startY + chef.dirY * throwDist));

    this.thrownItems.push({
      throwerId: chef.id,
      obj: item,
      startX,
      startY,
      targetX,
      targetY,
      x: startX,
      y: startY,
      z: 0,
      elapsed: 0,
      duration: 0.42,
      rot: 0,
    });

    this.audio.playThrow(0.6);
  }

  _attemptServe(plateItems, tx, ty) {
    this._lastServeConsumed = false;
    const dish = matchRecipe(plateItems, this.stage.recipes);
    if (!dish) {
      this.audio.playRoadMiss();
      this._spawnFloatText(tx - 24, ty - 34, "❌ 還沒組裝完成！", PALETTE.redLight, 18);
      return;
    }

    // Look for a matching order in the customer queue!
    const matchIdx = this.orders.findIndex((o) => o.recipeId === dish.id);
    if (matchIdx === -1) {
      this.audio.playRoadMiss();
      this._spawnFloatText(tx - 24, ty - 34, `❌ 目前沒人點${dish.name}！`, PALETTE.redLight, 18);
      return;
    }

    const order = this.orders[matchIdx];
    this.orders.splice(matchIdx, 1);
    this._lastServeConsumed = true;

    const inOrder = matchIdx === 0;
    const timeRatio = Math.max(0, order.timeLeft / order.maxTime);

    if (inOrder) {
      // IN-ORDER SERVING: FULL HIGH SCORE + SPEED TIP + STREAK BONUS!
      this.inOrderCount++;
      this.orderStreak++;
      if (this.orderStreak > this.maxStreak) this.maxStreak = this.orderStreak;
      const tip = Math.round(timeRatio * 80) + Math.min(120, (this.orderStreak - 1) * 40);
      const pts = dish.basePoints + tip;
      this.score += pts;

      this.audio.playServeSuccess(true);
      this._spawnBurst(tx, ty - 14, PALETTE.truckYellowLight, 16);
      this._spawnFloatText(
        tx - 40,
        ty - 46,
        `🌟 依序出餐！${dish.name} +${pts}!`,
        PALETTE.truckYellowLight,
        24
      );
    } else {
      // OUT-OF-ORDER SERVING: STILL SCORES, BUT SIGNIFICANTLY LOWER & RESETS STREAK!
      this.outOfOrderCount++;
      this.orderStreak = 0;
      const pts = Math.round(dish.basePoints * 0.55);
      this.score += pts;

      this.audio.playServeSuccess(false);
      this._spawnBurst(tx, ty - 14, PALETTE.creamLight, 10);
      this._spawnFloatText(
        tx - 45,
        ty - 46,
        `📋 非依序出餐 +${pts}（分數較低）`,
        PALETTE.creamLight,
        20
      );
    }

    // Ensure at least 1 order is always waiting
    if (this.orders.length === 0) {
      this._spawnOrder();
    }
  }

  _spawnOrder() {
    if (this.orders.length >= 4) return;
    const pool = this.stage.recipes;
    const recipeId = pool[Math.floor(Math.random() * pool.length)];
    const rec = RECIPES[recipeId];
    this.orders.push({
      uid: this.nextOrderId++,
      recipeId,
      timeLeft: rec.orderTime,
      maxTime: rec.orderTime,
      enterAnim: 1.0,
    });
  }

  /* =========================================================================
     UPDATE LOOP
     ========================================================================= */

  update(dt) {
    this.time += dt;
    this.trackball.update(dt);
    const snap = this.trackball.getSnapshot();

    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
    if (this.trackBannerTimer > 0) this.trackBannerTimer = Math.max(0, this.trackBannerTimer - dt);

    if (this.state === "intro") {
      this.introTimer -= dt;
      if (this.introTimer <= 0) this.state = "playing";
      return;
    }

    if (this.state !== "playing") return;

    // Stage countdown timer
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 25) {
      this.audio.setTempoMultiplier(1.18);
    }
    if (this.timeLeft <= 0) {
      this._endMatch();
      return;
    }

    // 1. Update Chefs movement
    this._updateChefs(dt, snap);

    // 2. Update Cooking Stations (oven / fryer / pan / braiser timers & burn warning)
    this._updateStations(dt);

    // 3. Update Flying Thrown Ingredients (mid-air partner catch + auto-drop into pots/plates!)
    this._updateThrownItems(dt);

    // 4. Update Customer Order Queue
    this._updateOrders(dt);

    // 5. Particles & Float Texts
    this._updateEffects(dt);
  }

  _updateChefs(dt, snap) {
    // Active Trackball Chef (Chef 0 in 2P, or activeChefIndex in 1P)
    const tbChef = this.playerMode === "1p" ? this.chefs[this.activeChefIndex] : this.chefs[0];
    this._steerChefByTrackball(tbChef, snap, dt);

    if (this.playerMode === "2p") {
      this._steerChefByKeyboard(this.chefs[1], dt);
    } else {
      // Inactive partner chef idles nicely
      const idleChef = this.chefs[1 - this.activeChefIndex];
      idleChef.vx = 0;
      idleChef.vy = 0;
      idleChef.chopAnim = Math.max(0, idleChef.chopAnim - dt * 5);
      idleChef.throwAnim = Math.max(0, idleChef.throwAnim - dt * 4);
      idleChef.targetTile = null;
    }

    // Update target tile preview for active chef(s)
    tbChef.targetTile = this._findTargetTile(tbChef, snap);
    if (this.playerMode === "2p") {
      this.chefs[1].targetTile = this._findTargetTile(this.chefs[1], null);
    }
  }

  _steerChefByTrackball(chef, snap, dt) {
    chef.chopAnim = Math.max(0, chef.chopAnim - dt * 5);
    chef.throwAnim = Math.max(0, chef.throwAnim - dt * 4);

    const dx = snap.x - chef.x;
    const dy = snap.y - chef.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 8) {
      chef.dirX = dx / dist;
      chef.dirY = dy / dist;
    }

    const moveSpeed = 275;
    if (dist > 14) {
      const spd = Math.min(moveSpeed, dist * 7.5);
      const vx = (dx / dist) * spd;
      const vy = (dy / dist) * spd;
      this._moveChefWithCollision(chef, vx * dt, vy * dt);
      chef.walkPhase += dt * 13;
    } else {
      chef.vx = 0;
      chef.vy = 0;
    }
  }

  _steerChefByKeyboard(chef, dt) {
    chef.chopAnim = Math.max(0, chef.chopAnim - dt * 5);
    chef.throwAnim = Math.max(0, chef.throwAnim - dt * 4);

    let mx = 0;
    let my = 0;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) my -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) my += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) mx -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) mx += 1;

    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my);
      mx /= len;
      my /= len;
      chef.dirX = mx;
      chef.dirY = my;
      const speed = 265;
      this._moveChefWithCollision(chef, mx * speed * dt, my * speed * dt);
      chef.walkPhase += dt * 13;
    } else {
      chef.vx = 0;
      chef.vy = 0;
    }
  }

  _isWalkableCircle(nx, ny, radius = 23) {
    const minC = Math.floor((nx - radius - GRID_X) / TILE);
    const maxC = Math.floor((nx + radius - GRID_X) / TILE);
    const minR = Math.floor((ny - radius - GRID_Y) / TILE);
    const maxR = Math.floor((ny + radius - GRID_Y) / TILE);

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const t = this._getTileAt(r, c);
        if (!t || t.type !== "floor") return false;
      }
    }
    return true;
  }

  _moveChefWithCollision(chef, dx, dy) {
    const nx = chef.x + dx;
    if (this._isWalkableCircle(nx, chef.y)) {
      chef.x = nx;
    }
    const ny = chef.y + dy;
    if (this._isWalkableCircle(chef.x, ny)) {
      chef.y = ny;
    }
  }

  _updateStations(dt) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = this.grid[r][c];
        if (!["oven", "fryer", "pan", "braiser"].includes(t.type)) continue;
        if (!t.item || t.item.kind !== "item") continue;

        const ing = INGREDIENTS[t.item.id];
        const tx = GRID_X + (c + 0.5) * TILE;
        const ty = GRID_Y + (r + 0.5) * TILE;

        if (ing && ing.needsStation === t.type) {
          t.cookProgress += dt;
          if (Math.random() < dt * 4) {
            this.particles.push({
              x: tx + (Math.random() - 0.5) * 26,
              y: ty - 16,
              vx: (Math.random() - 0.5) * 18,
              vy: -36 - Math.random() * 20,
              r: 5,
              life: 0.45,
              maxLife: 0.45,
              color: PALETTE.creamLight,
              kind: "dot",
            });
          }
          if (t.cookProgress >= ing.cookTime) {
            t.item = { kind: "item", id: ing.transformsTo };
            t.cookProgress = 0;
            t.burnProgress = 0;
            t.dinged = true;
            this.audio.playCookDone();
            this._spawnFloatText(tx, ty - 30, "🔔 煮好囉！", PALETTE.truckYellowLight, 18);
          }
        } else if (t.dinged && t.item.id !== "burnt") {
          // Generous 10s grace window before burning into charcoal!
          t.burnProgress += dt;
          if (t.burnProgress > 5.5 && Math.random() < dt * 7) {
            this.particles.push({
              x: tx + (Math.random() - 0.5) * 24,
              y: ty - 18,
              vx: (Math.random() - 0.5) * 24,
              vy: -52,
              r: 7,
              life: 0.45,
              maxLife: 0.45,
              color: "#3A312D",
              kind: "dot",
            });
          }
          if (t.burnProgress >= 10.5) {
            t.item = { kind: "item", id: "burnt" };
            t.burnProgress = 0;
            t.dinged = false;
            this.audio.playCarCrash();
            this.shakeTime = 0.22;
            this.shakeMag = 6;
            this._spawnFloatText(tx, ty - 32, "🔥 燒焦啦！丟廚餘桶！", PALETTE.redLight, 19);
          }
        }
      }
    }
  }

  _updateThrownItems(dt) {
    for (let i = this.thrownItems.length - 1; i >= 0; i--) {
      const th = this.thrownItems[i];
      th.elapsed += dt;
      th.rot += dt * 11;
      const u = Math.min(1, th.elapsed / th.duration);

      th.x = th.startX + (th.targetX - th.startX) * u;
      th.y = th.startY + (th.targetY - th.startY) * u;
      th.z = 4 * u * (1 - u) * 72;

      // Mid-air catch by partner chef!
      if (u > 0.2) {
        const partner = this.chefs.find((c) => c.id !== th.throwerId);
        if (partner && !partner.held && Math.hypot(partner.x - th.x, partner.y - th.y) <= 44) {
          partner.held = th.obj;
          this.throwsCaught++;
          this.audio.playCatch();
          this._spawnBurst(partner.x, partner.y - 18, PALETTE.truckYellowLight, 8);
          this._spawnFloatText(partner.x, partner.y - 46, "🙌 漂亮接住！", PALETTE.truckYellowLight, 19);
          this.thrownItems.splice(i, 1);
          continue;
        }
      }

      if (u >= 1) {
        this._resolveThrownLanding(th);
        this.thrownItems.splice(i, 1);
      }
    }
  }

  _resolveThrownLanding(th) {
    const c = Math.floor((th.targetX - GRID_X) / TILE);
    const r = Math.floor((th.targetY - GRID_Y) / TILE);
    const tile = this._getTileAt(r, c);
    const ing = INGREDIENTS[th.obj.id];

    if (tile) {
      const tx = GRID_X + (c + 0.5) * TILE;
      const ty = GRID_Y + (r + 0.5) * TILE;

      // 1. Auto-drop into matching empty cooking station / cutting board!
      if (ing && ing.needsStation === tile.type && !tile.item) {
        tile.item = th.obj;
        tile.cookProgress = 0;
        tile.burnProgress = 0;
        tile.chopProgress = 0;
        tile.dinged = false;
        this.audio.playSizzle();
        this._spawnBurst(tx, ty - 12, PALETTE.truckYellowLight, 10);
        this._spawnFloatText(tx, ty - 34, "🎯 神準入鍋！", PALETTE.truckYellowLight, 19);
        return;
      }

      // 2. Auto-plate if thrown directly onto a compatible plate on a counter!
      if (tile.item && tile.item.kind === "plate" && canAddToPlate(tile.item.items, th.obj.id, this.stage.recipes)) {
        tile.item.items.push(th.obj.id);
        this.audio.playCatch();
        this._spawnBurst(tx, ty - 12, PALETTE.tealLight, 9);
        this._spawnFloatText(tx, ty - 34, "🎯 空中裝盤！", PALETTE.tealLight, 19);
        return;
      }

      // 3. Land cleanly on empty counter
      if (tile.type === "counter" && !tile.item) {
        tile.item = th.obj;
        this.audio.playClick();
        return;
      }

      // 4. Land in trash
      if (tile.type === "trash") {
        this.audio.playRoadMiss();
        this._spawnFloatText(tx, ty - 28, "🗑️ 投籃進桶！", PALETTE.creamLight, 17);
        return;
      }
    }

    // Otherwise sit cleanly on the nearest walkable floor spot
    const fx = Math.max(GRID_X + TILE + 12, Math.min(GRID_X + (COLS - 1) * TILE - 12, th.targetX));
    const fy = Math.max(GRID_Y + TILE + 12, Math.min(GRID_Y + (ROWS - 1) * TILE - 12, th.targetY));
    this.floorItems.push({ x: fx, y: fy, obj: th.obj });
    this.audio.playClick();
  }

  _updateOrders(dt) {
    this.orderSpawnTimer -= dt;
    if (this.orderSpawnTimer <= 0 && this.orders.length < 4) {
      this._spawnOrder();
      this.orderSpawnTimer = this.stage.recipes.length > 1 ? 11.5 : 13.0;
    }

    for (let i = this.orders.length - 1; i >= 0; i--) {
      const o = this.orders[i];
      o.enterAnim = Math.max(0, o.enterAnim - dt * 4);
      o.timeLeft -= dt;
      if (o.timeLeft <= 0) {
        this.orders.splice(i, 1);
        this.expiredCount++;
        this.orderStreak = 0;
        this.score = Math.max(0, this.score - 40);
        this.audio.playPedestrianHit();
        this._spawnFloatText(this.w * 0.5, 118, "💢 客人等太久退單！-40", PALETTE.redLight, 22);
        if (this.orders.length === 0) this._spawnOrder();
      }
    }
  }

  _spawnBurst(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
      const spd = 55 + Math.random() * 110;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 20,
        r: 4 + Math.random() * 4,
        life: 0.38,
        maxLife: 0.38,
        color: i % 2 === 0 ? color : PALETTE.creamLight,
        kind: "dot",
      });
    }
  }

  _spawnFloatText(x, y, text, color, size = 20) {
    this.floatTexts.push({
      x,
      y,
      vy: -44,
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
     RENDERING (1930s Cuphead Vintage Diner & Animated Taiwanese Food!)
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

    // Warm 1930s kitchen wall background
    ctx.fillStyle = "#3A2B22";
    ctx.fillRect(0, 0, this.w, this.h);

    // 1. Kitchen Floor & Stations Grid
    this._drawKitchenGrid(ctx);

    // 2. Floor Items
    for (const fi of this.floorItems) {
      this._drawHeldObject(ctx, fi.obj, fi.x, fi.y, 0.9);
    }

    // 3. Chefs (sorted by Y)
    const sortedChefs = [...this.chefs].sort((a, b) => a.y - b.y);
    for (const ch of sortedChefs) {
      this._drawChef(ctx, ch, snap);
    }

    // 4. Flying Thrown Ingredients
    for (const th of this.thrownItems) {
      ctx.save();
      ctx.fillStyle = "rgba(20,14,10,0.28)";
      ctx.beginPath();
      ctx.ellipse(th.x, th.y + 8, 16, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.translate(th.x, th.y - th.z);
      ctx.rotate(th.rot);
      this._drawHeldObject(ctx, th.obj, 0, 0, 1.05);
      ctx.restore();
    }

    // 5. Particles & Float Texts
    this._drawEffects(ctx);

    // 6. Top Customer Order Rail + Score/Timer HUD + Bottom Mini Badges
    this._drawTopOrderRailAndHUD(ctx, snap);

    // 7. Intro Announcer Banner (shows freshly rolled random kitchen floorplan!)
    if (this.state === "intro") {
      if (this.introTimer > 0.65) {
        drawAnnouncerBanner(
          ctx,
          this.w * 0.5,
          this.h * 0.48,
          "圍裙穿好！",
          `${this.stage.name} · ${this.currentFloorplanName}`,
          0.92,
          1
        );
      } else {
        const alpha = Math.min(1, this.introTimer / 0.25);
        drawAnnouncerBanner(ctx, this.w * 0.5, this.h * 0.48, "瘋狂開煮！", "LET'S COOK!", 1.08, alpha);
      }
    }

    // 8. Custom Trackball Aim Cursor
    if (this.state === "playing") {
      this._drawCursor(ctx, snap);
    }

    ctx.restore();

    // 9. Vintage 1930s Film Overlay
    drawFilmOverlay(ctx, this.w, this.h, this.time, settings.filmGrain);
  }

  _drawKitchenGrid(ctx) {
    const gridW = COLS * TILE;
    const gridH = ROWS * TILE;

    // Outer kitchen frame border
    drawCartoonPanel(ctx, GRID_X - 10, GRID_Y - 10, gridW + 20, gridH + 20, 18, "#261B15");

    // 1. Render AI-painted realistic 1930s Central Kitchen floor artwork across the entire kitchen!
    const bgImg = this.stageBgImages[this.stage.id];
    ctx.save();
    roundRectPath(ctx, GRID_X, GRID_Y, gridW, gridH, 10);
    ctx.clip();
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      ctx.drawImage(bgImg, GRID_X, GRID_Y, gridW, gridH);
      // Subtle warm vintage grid guide overlay so walkable lanes stay ultra-readable
      ctx.strokeStyle = "rgba(30, 22, 18, 0.08)";
      ctx.lineWidth = 1;
      for (let r = 1; r < ROWS; r++) {
        ctx.beginPath();
        ctx.moveTo(GRID_X, GRID_Y + r * TILE);
        ctx.lineTo(GRID_X + gridW, GRID_Y + r * TILE);
        ctx.stroke();
      }
      for (let c = 1; c < COLS; c++) {
        ctx.beginPath();
        ctx.moveTo(GRID_X + c * TILE, GRID_Y);
        ctx.lineTo(GRID_X + c * TILE, GRID_Y + gridH);
        ctx.stroke();
      }
    } else {
      // Fallback vintage checkered floor while image loads
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? "#F2E3C6" : "#E4CFA7";
          ctx.fillRect(GRID_X + c * TILE, GRID_Y + r * TILE, TILE, TILE);
        }
      }
    }
    ctx.restore();

    // 2. Render counters, adjacent paired crates & cooking stations with realistic floor drop shadows!
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = this.grid[r][c];
        if (t.type === "floor") continue;

        const x = GRID_X + c * TILE;
        const y = GRID_Y + r * TILE;

        const isTargeted = this.chefs.some((ch) => ch.targetTile === t);

        // Counter / Station Base with soft depth drop shadow onto the AI kitchen floor!
        ctx.save();
        ctx.fillStyle = "rgba(22, 14, 8, 0.34)";
        roundRectPath(ctx, x + 6, y + 7, TILE - 6, TILE - 6, 10);
        ctx.fill();

        const baseFill =
          t.type === "serve"
            ? "#2E8477"
            : t.type === "trash"
            ? "#5A524C"
            : t.type === "crate"
            ? "#C79458"
            : STATION_META[t.type]?.color || "#D6BA8D";

        ctx.fillStyle = baseFill;
        ctx.strokeStyle = isTargeted ? PALETTE.truckYellowLight : PALETTE.ink;
        ctx.lineWidth = isTargeted ? 4.5 : 3;
        roundRectPath(ctx, x + 3, y + 3, TILE - 6, TILE - 6, 10);
        ctx.fill();
        ctx.stroke();

        // Inner wood/metal tabletop highlight
        if (t.type === "counter") {
          ctx.fillStyle = "#EAD5AE";
          roundRectPath(ctx, x + 8, y + 8, TILE - 16, TILE - 18, 7);
          ctx.fill();
        }

        // Station-specific 1930s cartoon details!
        const cx = x + TILE * 0.5;
        const cy = y + TILE * 0.5;

        if (t.type === "crate" && t.crateItem) {
          const ing = INGREDIENTS[t.crateItem];
          this._drawIngredientIcon(ctx, t.crateItem, cx, cy - 8, 1.0);
          ctx.fillStyle = PALETTE.creamLight;
          ctx.strokeStyle = PALETTE.ink;
          ctx.lineWidth = 3;
          ctx.font = '900 12px "Noto Sans TC", sans-serif';
          ctx.textAlign = "center";
          ctx.strokeText(ing.short, cx, y + TILE - 10);
          ctx.fillText(ing.short, cx, y + TILE - 10);
        } else if (t.type === "plates") {
          // Stack of gleaming vintage cream plates
          for (let p = 0; p < 3; p++) {
            ctx.fillStyle = PALETTE.creamLight;
            ctx.strokeStyle = PALETTE.ink;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(cx, cy - 4 - p * 4, 21, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.fillStyle = PALETTE.ink;
          ctx.font = '900 11px "Noto Sans TC", sans-serif';
          ctx.textAlign = "center";
          ctx.fillText("盤子", cx, y + TILE - 9);
        } else if (t.type === "serve") {
          // Animated striped serving conveyor belt!
          const beltShift = (this.time * 42) % 16;
          ctx.fillStyle = "#223A36";
          roundRectPath(ctx, x + 10, y + 10, TILE - 20, TILE - 20, 8);
          ctx.fill();
          ctx.fillStyle = PALETTE.truckYellow;
          for (let sy = y + 14 + beltShift; sy < y + TILE - 14; sy += 16) {
            ctx.fillRect(x + 16, sy, TILE - 32, 4);
          }
          ctx.fillStyle = PALETTE.creamLight;
          ctx.strokeStyle = PALETTE.ink;
          ctx.lineWidth = 3;
          ctx.font = '900 13px "Noto Sans TC", sans-serif';
          ctx.textAlign = "center";
          ctx.strokeText("🛎️出餐", cx, cy + 4);
          ctx.fillText("🛎️出餐", cx, cy + 4);
        } else if (t.type === "trash") {
          ctx.fillStyle = "#2B2623";
          ctx.beginPath();
          ctx.arc(cx, cy - 4, 20, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = PALETTE.ink;
          ctx.lineWidth = 2.6;
          ctx.stroke();
          ctx.fillStyle = PALETTE.creamLight;
          ctx.font = '900 11px "Noto Sans TC", sans-serif';
          ctx.textAlign = "center";
          ctx.fillText("廚餘", cx, y + TILE - 9);
        } else if (STATION_META[t.type]) {
          // Cooking Appliance / Cutting Board
          const meta = STATION_META[t.type];
          ctx.fillStyle = "rgba(255,250,235,0.22)";
          roundRectPath(ctx, x + 10, y + 9, TILE - 20, TILE - 28, 8);
          ctx.fill();
          ctx.fillStyle = PALETTE.creamLight;
          ctx.strokeStyle = PALETTE.ink;
          ctx.lineWidth = 3;
          ctx.font = '900 11px "Noto Sans TC", sans-serif';
          ctx.textAlign = "center";
          ctx.strokeText(`${meta.icon}${meta.label}`, cx, y + TILE - 9);
          ctx.fillText(`${meta.icon}${meta.label}`, cx, y + TILE - 9);
        }

        // Draw item currently sitting on counter / station / board!
        if (t.item) {
          this._drawHeldObject(ctx, t.item, cx, cy - 6, 0.96);

          // Cooking / Chopping / Burn Progress Bar!
          if (t.item.kind === "item") {
            const ing = INGREDIENTS[t.item.id];
            if (ing && ing.needsStation === t.type && ing.cookTime) {
              this._drawStationBar(ctx, cx, y + 10, t.cookProgress / ing.cookTime, "#5CE07B");
            } else if (ing && ing.needsStation === "board" && t.chopProgress > 0) {
              this._drawStationBar(ctx, cx, y + 10, t.chopProgress / ing.chopSteps, PALETTE.truckYellowLight);
            } else if (t.dinged && t.item.id !== "burnt") {
              if (t.burnProgress > 5.0) {
                const warnBlink = Math.floor(this.time * 12) % 2 === 0;
                this._drawStationBar(ctx, cx, y + 10, t.burnProgress / 10.5, warnBlink ? PALETTE.redLight : PALETTE.truckYellow);
              } else {
                // Happy "DONE!" checkmark badge
                ctx.fillStyle = "#4BD66E";
                ctx.strokeStyle = PALETTE.ink;
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.arc(x + TILE - 15, y + 15, 10, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.fillStyle = PALETTE.ink;
                ctx.font = '900 12px sans-serif';
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText("✓", x + TILE - 15, y + 16);
                ctx.textBaseline = "alphabetic";
              }
            }
          }
        }

        ctx.restore();
      }
    }
  }

  _drawStationBar(ctx, cx, y, ratio, fill) {
    const bw = 54;
    const bh = 9;
    ctx.fillStyle = PALETTE.ink;
    roundRectPath(ctx, cx - bw * 0.5, y - 4, bw, bh, 4);
    ctx.fill();
    ctx.fillStyle = fill;
    roundRectPath(ctx, cx - bw * 0.5 + 1.5, y - 2.5, (bw - 3) * Math.min(1, Math.max(0, ratio)), bh - 3, 3);
    ctx.fill();
  }

  _drawChef(ctx, ch, snap) {
    const isActive1P = this.playerMode === "1p" && ch.id === this.activeChefIndex;
    const isP1orP2Active = this.playerMode === "2p" || isActive1P;
    const bob = Math.abs(Math.sin(ch.walkPhase)) * 4;

    ctx.save();
    ctx.translate(ch.x, ch.y);

    // Active Chef Ring under feet
    ctx.strokeStyle = isP1orP2Active ? ch.color : "rgba(30,22,18,0.28)";
    ctx.lineWidth = isActive1P || this.playerMode === "2p" ? 4 : 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 14, 26, 13, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle aiming direction chevron when holding a throwable item
    if (isP1orP2Active && ch.held && ch.held.kind === "item") {
      const ax = ch.dirX * 36;
      const ay = ch.dirY * 36;
      ctx.fillStyle = PALETTE.truckYellowLight;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ax, ay, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.translate(0, -bob);

    // Chef Body (1930s white double-breasted jacket + colored kerchief!)
    ctx.fillStyle = PALETTE.creamLight;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Colored team bandana/collar (Red 1P / Blue 2P)
    ctx.fillStyle = ch.color;
    ctx.beginPath();
    ctx.arc(0, 5, 19, 0.25, Math.PI - 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cartoon Head + Pie-Cut Eyes
    ctx.fillStyle = "#FBE2B9";
    ctx.beginPath();
    ctx.arc(0, -14, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    drawPieEye(ctx, -5 + ch.dirX * 2, -15 + ch.dirY * 1.5, 4, 5, ch.dirX * 0.4, ch.dirY * 0.4);
    drawPieEye(ctx, 5 + ch.dirX * 2, -15 + ch.dirY * 1.5, 4, 5, ch.dirX * 0.4, ch.dirY * 0.4);

    // Iconic Puffy 1930s Cartoon Chef Hat (廚師帽!)
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(-8, -32, 9, 0, Math.PI * 2);
    ctx.arc(0, -35, 11, 0, Math.PI * 2);
    ctx.arc(8, -32, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Hat band in team color
    ctx.fillStyle = ch.color;
    roundRectPath(ctx, -12, -29, 24, 7, 3);
    ctx.fill();
    ctx.stroke();

    // Label pill above inactive partner in 1P mode ("點我切換") or 1P/2P badge
    ctx.font = '900 11px "Noto Sans TC", sans-serif';
    ctx.textAlign = "center";
    ctx.lineWidth = 3;
    ctx.strokeStyle = PALETTE.ink;
    const tag =
      this.playerMode === "2p"
        ? ch.id === 0
          ? "1P 滑鼠"
          : "2P 鍵盤"
        : isActive1P
        ? "★ 控制中"
        : "點我切換";
    ctx.strokeText(tag, 0, -49);
    ctx.fillStyle = isP1orP2Active ? PALETTE.truckYellowLight : PALETTE.creamLight;
    ctx.fillText(tag, 0, -49);

    // Held Item / Plate carried in front of chef!
    if (ch.held) {
      const hx = ch.dirX * 22;
      const hy = ch.dirY * 18 - 4;
      this._drawHeldObject(ctx, ch.held, hx, hy, 0.92);
    }

    // Knife chopping animation flash
    if (ch.chopAnim > 0) {
      ctx.save();
      ctx.translate(ch.dirX * 24, ch.dirY * 20 - 12);
      ctx.rotate(-0.8 + ch.chopAnim * 1.4);
      ctx.fillStyle = "#D8DFE6";
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.4;
      roundRectPath(ctx, -4, -18, 12, 20, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  _drawHeldObject(ctx, obj, x, y, scale = 1) {
    if (!obj) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    if (obj.kind === "item") {
      this._drawIngredientIcon(ctx, obj.id, 0, 0, 1.0);
    } else if (obj.kind === "plate") {
      // Vintage porcelain plate
      ctx.fillStyle = PALETTE.creamLight;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "rgba(46, 132, 119, 0.45)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.stroke();

      const completeDish = matchRecipe(obj.items, this.stage.recipes);
      if (completeDish) {
        this._drawCompletedDishIcon(ctx, completeDish.id, 0, -2, 1.0);
      } else {
        // Show each assembled ingredient neatly layered on the plate!
        const n = obj.items.length;
        obj.items.forEach((id, i) => {
          const ang = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI * 0.5;
          const r = n === 1 ? 0 : 8;
          this._drawIngredientIcon(ctx, id, Math.cos(ang) * r, Math.sin(ang) * r, 0.62);
        });
      }
    }

    ctx.restore();
  }

  _drawIngredientIcon(ctx, id, x, y, scale = 1) {
    const ing = INGREDIENTS[id];
    if (!ing) return;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.4;

    if (id === "dough" || id === "baked_dough") {
      // Flatbread / Baked Sesame Shaobing Crust
      ctx.fillStyle = ing.color;
      roundRectPath(ctx, -18, -11, 36, 22, 8);
      ctx.fill();
      ctx.stroke();
      if (id === "baked_dough") {
        // Golden sesame seeds!
        ctx.fillStyle = PALETTE.creamLight;
        for (const [sx, sy] of [[-9, -3], [0, -5], [9, -2], [-5, 4], [6, 4]]) {
          ctx.beginPath();
          ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (id === "youtiao" || id === "fried_youtiao") {
      // Twin crispy fried dough sticks (油條!)
      ctx.fillStyle = ing.color;
      roundRectPath(ctx, -18, -8, 36, 8, 4);
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, -18, 0, 36, 8, 4);
      ctx.fill();
      ctx.stroke();
    } else if (id === "egg") {
      ctx.fillStyle = ing.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, 11, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (id === "fried_egg") {
      ctx.fillStyle = "#FFFDF5";
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 13, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#F5B70A";
      ctx.beginPath();
      ctx.arc(2, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (id === "guabao_bun") {
      // Fluffy folded white Gua Bao steamed bun!
      ctx.fillStyle = "#FBF6EC";
      ctx.beginPath();
      ctx.arc(0, 4, 16, Math.PI, Math.PI * 2);
      ctx.lineTo(16, 10);
      ctx.lineTo(-16, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === "pork" || id === "braised_pork") {
      // Layered Taiwanese Pork Belly (爌肉!)
      ctx.fillStyle = ing.color;
      roundRectPath(ctx, -15, -11, 30, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ing.accent;
      ctx.fillRect(-13, -3, 26, 5);
    } else if (id === "peanut" || id === "sugar") {
      // Powder mound with sparkles
      ctx.fillStyle = ing.color;
      ctx.beginPath();
      ctx.moveTo(-15, 10);
      ctx.quadraticCurveTo(0, -16, 15, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === "cilantro" || id === "chopped_cilantro") {
      ctx.fillStyle = ing.color;
      if (id === "cilantro") {
        ctx.beginPath();
        ctx.arc(-6, -4, 7, 0, Math.PI * 2);
        ctx.arc(6, -4, 7, 0, Math.PI * 2);
        ctx.arc(0, 5, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        for (const [cx, cy] of [[-8, -4], [6, -5], [-4, 6], [7, 5], [0, 0]]) {
          ctx.beginPath();
          ctx.arc(cx, cy, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    } else {
      // Burnt charcoal lump
      ctx.fillStyle = "#2A2422";
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawCompletedDishIcon(ctx, recipeId, x, y, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.4;

    if (recipeId === "shaobing") {
      // Completed 燒餅 (Golden sesame crust + crispy youtiao + egg peeking out!)
      ctx.fillStyle = "#D9963B";
      roundRectPath(ctx, -17, -12, 34, 24, 7);
      ctx.fill();
      ctx.stroke();
      // Fried egg peeking
      ctx.fillStyle = "#F5B70A";
      ctx.beginPath();
      ctx.arc(9, -3, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Youtiao sticking out sides
      ctx.fillStyle = "#E09B26";
      roundRectPath(ctx, -22, 1, 44, 7, 3);
      ctx.fill();
      ctx.stroke();
    } else {
      // Completed 挂包 (Fluffy bun + rich pork + peanut + cilantro!)
      ctx.fillStyle = "#FBF6EC";
      ctx.beginPath();
      ctx.arc(0, 5, 17, Math.PI, Math.PI * 2);
      ctx.lineTo(17, 12);
      ctx.lineTo(-17, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Braised pork + cilantro peeking out top!
      ctx.fillStyle = "#8C3B1A";
      roundRectPath(ctx, -11, -9, 22, 10, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#57B85B";
      ctx.beginPath();
      ctx.arc(-6, -9, 4.5, 0, Math.PI * 2);
      ctx.arc(6, -8, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Sparkling star showing dish is 100% READY TO SERVE!
    drawComicStarburst(ctx, 14, -14, 8, 4, 5, PALETTE.truckYellowLight, PALETTE.ink, this.time * 4);
    ctx.restore();
  }

  _drawTopOrderRailAndHUD(ctx, snap) {
    // Top vintage rail bar
    ctx.fillStyle = "#2A1F19";
    ctx.fillRect(0, 0, this.w, 106);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, 106);
    ctx.lineTo(this.w, 106);
    ctx.stroke();

    // Render up to 4 Customer Order Tickets (Leftmost #1 = Priority Full Score!)
    const ticketW = 198;
    const ticketH = 92;
    this.orders.forEach((order, idx) => {
      const rec = RECIPES[order.recipeId];
      const tx = 14 + idx * (ticketW + 10);
      const ty = 8 - order.enterAnim * 35;
      const isFirst = idx === 0;
      const ratio = Math.max(0, order.timeLeft / order.maxTime);

      drawCartoonPanel(
        ctx,
        tx,
        ty,
        ticketW,
        ticketH,
        12,
        isFirst ? "#FFF7DA" : PALETTE.creamLight
      );

      // Golden priority header for Order #1
      ctx.fillStyle = isFirst ? PALETTE.red : "#6A5A4F";
      roundRectPath(ctx, tx + 3, ty + 3, ticketW - 6, 20, 8);
      ctx.fill();
      ctx.fillStyle = PALETTE.creamLight;
      ctx.font = '900 11px "Noto Sans TC", sans-serif';
      ctx.textAlign = "left";
      ctx.fillText(isFirst ? "★ #1 依序滿分!" : `#${idx + 1} 點單`, tx + 10, ty + 17);

      // Dish icon & title
      this._drawCompletedDishIcon(ctx, rec.id, tx + 28, ty + 48, 0.85);
      ctx.fillStyle = PALETTE.ink;
      ctx.font = '900 18px "Noto Sans TC", sans-serif';
      ctx.fillText(rec.name, tx + 54, ty + 45);

      // Mini ingredient list on ticket so player never forgets a step!
      ctx.fillStyle = "#5B4A3E";
      ctx.font = '700 10px "Noto Sans TC", sans-serif';
      const ingText = rec.required.map((id) => INGREDIENTS[id].short).join("·");
      ctx.fillText(ingText, tx + 54, ty + 62);

      // Countdown progress bar at bottom of ticket
      ctx.fillStyle = "#3A2E28";
      roundRectPath(ctx, tx + 10, ty + 73, ticketW - 20, 10, 5);
      ctx.fill();
      ctx.fillStyle = ratio > 0.45 ? "#4EC978" : ratio > 0.22 ? PALETTE.truckYellow : PALETTE.redLight;
      if (ratio > 0) {
        roundRectPath(ctx, tx + 11, ty + 74, (ticketW - 22) * ratio, 8, 4);
        ctx.fill();
      }
    });

    // Right Top: Score, Streak & Timer Panel
    const px = this.w - 260;
    drawCartoonPanel(ctx, px, 8, 246, 90, 14, PALETTE.creamLight);
    ctx.textAlign = "left";
    ctx.fillStyle = PALETTE.red;
    ctx.font = '900 12px "Noto Sans TC", sans-serif';
    ctx.fillText("得分 SCORE", px + 14, 28);

    ctx.fillStyle = PALETTE.ink;
    ctx.font = '900 28px "Bungee", sans-serif';
    ctx.fillText(String(this.score), px + 14, 60);

    // Timer
    const totalSec = Math.ceil(this.timeLeft);
    const mins = Math.floor(totalSec / 60);
    const secs = String(totalSec % 60).padStart(2, "0");
    ctx.textAlign = "right";
    ctx.fillStyle = this.timeLeft <= 20 ? PALETTE.red : PALETTE.teal;
    ctx.font = '900 24px "Bungee", sans-serif';
    ctx.fillText(`${mins}:${secs}`, px + 232, 46);

    ctx.font = '900 12px "Noto Sans TC", sans-serif';
    ctx.fillStyle = this.orderStreak >= 2 ? PALETTE.red : "#6A5A4F";
    ctx.fillText(
      this.orderStreak >= 2 ? `🔥 依序連擊 ${this.orderStreak}x` : `🎲 ${this.currentFloorplanName}`,
      px + 232,
      78
    );

    // Track Switch Toast Banner
    if (this.trackBannerTimer > 0 && this.trackBannerText) {
      const alpha = Math.min(1, this.trackBannerTimer / 0.5);
      ctx.save();
      ctx.globalAlpha = alpha;
      drawCartoonPanel(ctx, this.w * 0.5 - 155, 114, 310, 34, 10, PALETTE.truckYellowLight);
      ctx.fillStyle = PALETTE.ink;
      ctx.font = '900 13px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.trackBannerText, this.w * 0.5, 131);
      ctx.restore();
    }
  }

  _drawEffects(ctx) {
    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * a, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    for (const f of this.floatTexts) {
      const a = Math.min(1, (f.life / f.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `900 ${f.size}px "Noto Sans TC", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 5;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineJoin = "round";
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  _drawCursor(ctx, snap) {
    ctx.save();
    ctx.translate(snap.x, snap.y);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = snap.rightFlash > 0.1 ? PALETTE.tealLight : PALETTE.truckYellowLight;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.red;
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
