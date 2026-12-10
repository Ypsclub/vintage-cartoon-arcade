import { GAMES_REGISTRY } from "./games-registry.js";
import { TrackballEngine } from "./engine/trackball.js";
import { RetroAudioEngine } from "./engine/audio.js";

const STORAGE_KEY = "vintage_cartoon_arcade_v1";

function loadPersisted() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return {
    sound: true,
    filmGrain: true,
    highScores: {},
  };
}

function savePersisted(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (_) {}
}

class ArcadeApp {
  constructor() {
    this.prefs = loadPersisted();
    this.audio = new RetroAudioEngine();
    this.audio.setEnabled(this.prefs.sound);

    // DOM references
    this.hubView = document.getElementById("hub-view");
    this.gameView = document.getElementById("game-view");
    this.gameListGrid = document.getElementById("game-list-grid");

    this.filmGrainToggle = document.getElementById("film-grain-toggle");
    this.soundToggle = document.getElementById("sound-toggle");

    this.gameCanvas = document.getElementById("game-canvas");
    this.gameOverlay = document.getElementById("game-overlay");
    this.stageGameNum = document.getElementById("stage-game-num");
    this.stageGameTitle = document.getElementById("stage-game-title");
    this.stageControlHint = document.getElementById("stage-control-hint");
    this.btnBackHub = document.getElementById("btn-back-hub");
    this.btnNextTrack = document.getElementById("btn-next-track");
    this.btnStageSound = document.getElementById("btn-stage-sound");
    this.btnStageHelp = document.getElementById("btn-stage-help");
    this.btnHubFullscreen = document.getElementById("btn-hub-fullscreen");
    this.btnStageFullscreen = document.getElementById("btn-stage-fullscreen");

    // Shared mouse pointer & motion input engine bound to the game stage canvas
    this.trackball = new TrackballEngine(this.gameCanvas);
    this.trackball.setSensitivity(1.0);

    this.activeGame = null;
    this.activeGameMeta = null;
    this.posterCanvases = [];

    this._syncControlsFromPrefs();
    this._bindEvents();
    this._renderGameList();
    this._startHubAnimationLoop();
  }

  _syncControlsFromPrefs() {
    this.filmGrainToggle.checked = this.prefs.filmGrain;
    this.soundToggle.checked = this.prefs.sound;
    this.btnStageSound.textContent = this.prefs.sound ? "🔊 音效：開" : "🔇 音效：關";
  }

  _bindEvents() {
    this.filmGrainToggle.addEventListener("change", (e) => {
      this.prefs.filmGrain = e.target.checked;
      savePersisted(this.prefs);
    });

    const toggleSound = (flag) => {
      this.prefs.sound = flag;
      this.audio.setEnabled(flag);
      if (flag) this.audio.playClick();
      this._syncControlsFromPrefs();
      savePersisted(this.prefs);
    };

    this.soundToggle.addEventListener("change", (e) => toggleSound(e.target.checked));
    this.btnStageSound.addEventListener("click", () => toggleSound(!this.prefs.sound));

    this.btnBackHub.addEventListener("click", () => {
      this.audio.playClick();
      this.closeActiveGame();
    });

    this.btnNextTrack.addEventListener("click", () => {
      this.audio.unlock();
      this.audio.playClick();
      const track = this.audio.nextTrack();
      this.btnNextTrack.textContent = `🎵 ${track.title.split("・")[0]}`;
    });

    this.audio.onTrackChange((track) => {
      this.btnNextTrack.textContent = `🎵 換曲 (${track.title.split("・")[0]})`;
    });

    this.btnStageHelp.addEventListener("click", () => {
      this.audio.playClick();
      this.activeGame?.showHelpOverlay?.();
    });

    const toggleFullscreen = () => {
      this.audio.playClick();
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    };

    this.btnHubFullscreen.addEventListener("click", toggleFullscreen);
    this.btnStageFullscreen.addEventListener("click", toggleFullscreen);

    document.addEventListener("fullscreenchange", () => {
      const isFs = Boolean(document.fullscreenElement);
      const label = isFs ? "🗗 退出全螢幕" : "⛶ 全螢幕";
      this.btnHubFullscreen.textContent = label;
      this.btnStageFullscreen.textContent = label;
      this.btnHubFullscreen.classList.toggle("active-mode", isFs);
      this.btnStageFullscreen.classList.toggle("active-mode", isFs);
    });

    // Global ESC key pauses active game
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.activeGame) {
        this.activeGame.togglePause?.();
      }
    });
  }

  _renderGameList() {
    this.gameListGrid.innerHTML = "";
    this.posterCanvases = [];

    for (const meta of GAMES_REGISTRY) {
      const high = this.prefs.highScores[meta.id] || 0;
      const card = document.createElement("article");
      card.className = `game-card ${meta.playable ? "playable" : "coming-soon"}`;

      const posterWrap = document.createElement("div");
      posterWrap.className = "card-poster";

      const posterCanvas = document.createElement("canvas");
      posterCanvas.width = 380;
      posterCanvas.height = 200;
      posterWrap.appendChild(posterCanvas);

      const numBadge = document.createElement("span");
      numBadge.className = "card-tag-top";
      numBadge.textContent = meta.numberLabel;
      posterWrap.appendChild(numBadge);

      if (meta.playable) {
        const hsBadge = document.createElement("span");
        hsBadge.className = "card-highscore-badge";
        hsBadge.textContent = high > 0 ? `🏆 最高 ${high} 分` : "★ 全新挑戰";
        posterWrap.appendChild(hsBadge);
      }

      const body = document.createElement("div");
      body.className = "card-body";
      body.innerHTML = `
        <div class="card-title-row">
          <h3 class="card-title">${meta.title}</h3>
          <span class="card-en">${meta.englishTitle}</span>
        </div>
        <p class="card-desc">${meta.description}</p>
        <div class="card-tags">
          ${meta.tags.map((t) => `<span class="mini-tag">${t}</span>`).join("")}
        </div>
        <div class="card-footer">
          <button class="retro-btn full ${meta.playable ? "" : "secondary"}" type="button" ${
        meta.playable ? "" : "disabled"
      }>
            ${meta.playable ? "▶ 開始遊玩" : "🚧 開發中 · 敬請期待"}
          </button>
        </div>
      `;

      if (meta.playable) {
        const btn = body.querySelector("button");
        btn.addEventListener("click", () => {
          this.audio.unlock();
          this.audio.playClick();
          this.launchGame(meta);
        });
      }

      card.appendChild(posterWrap);
      card.appendChild(body);
      this.gameListGrid.appendChild(card);

      this.posterCanvases.push({
        canvas: posterCanvas,
        ctx: posterCanvas.getContext("2d"),
        meta,
      });
    }
  }

  _startHubAnimationLoop() {
    const tick = (ts) => {
      const t = ts / 1000;
      if (this.hubView.classList.contains("active")) {
        for (const item of this.posterCanvases) {
          item.ctx.clearRect(0, 0, item.canvas.width, item.canvas.height);
          item.meta.drawPoster(item.ctx, item.canvas.width, item.canvas.height, t);
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  launchGame(meta) {
    this.closeActiveGame(false);
    this.activeGameMeta = meta;

    this.stageGameNum.textContent = meta.numberLabel;
    this.stageGameTitle.textContent = meta.title;
    this.stageControlHint.textContent = meta.controlHint;

    this.hubView.classList.remove("active");
    this.gameView.classList.add("active");

    this.activeGame = meta.createGame({
      canvas: this.gameCanvas,
      trackball: this.trackball,
      audio: this.audio,
      overlayEl: this.gameOverlay,
      getSettings: () => this.prefs,
      onHighScore: (score) => {
        const prev = this.prefs.highScores[meta.id] || 0;
        if (score > prev) {
          this.prefs.highScores[meta.id] = score;
          savePersisted(this.prefs);
          return true;
        }
        return false;
      },
    });

    this.activeGame.start();
  }

  closeActiveGame(showHub = true) {
    if (this.activeGame) {
      this.activeGame.destroy();
      this.activeGame = null;
      this.activeGameMeta = null;
    }

    if (showHub) {
      this.gameView.classList.remove("active");
      this.hubView.classList.add("active");
      this._renderGameList();
    }
  }
}

window.addEventListener("DOMContentLoaded", () => {
  new ArcadeApp();
});
