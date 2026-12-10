import { TrashDayGame } from "./games/trash-day/TrashDayGame.js";
import { WindshieldGame } from "./games/windshield-clean/WindshieldGame.js";
import { CrazyKitchenGame } from "./games/crazy-kitchen/CrazyKitchenGame.js";
import {
  PALETTE,
  drawPieEye,
  drawComicStarburst,
  roundRectPath,
} from "./engine/retro-fx.js";

/**
 * Registry of all Vintage Cartoon Mini-Games.
 * Add new games here to automatically appear in the [遊戲清單] hub!
 */
export const GAMES_REGISTRY = [
  {
    id: "trash-day",
    numberLabel: "小遊戲 1",
    title: "倒垃圾了",
    englishTitle: "TRASH DAY!",
    playable: true,
    description:
      "茶杯頭復古卡通風格！騎著老機車閃避對向來車、追趕上下左右穿梭的台灣黃色垃圾車，用滑鼠拉出甩投弧線丟進車斗得分，內建 4 首復古神曲輪播！",
    tags: ["滑鼠甩投", "閃避來車", "1930s 茶杯頭風", "4 首復古輪播配樂"],
    controlHint:
      "移動滑鼠：閃避車道來車並控制投擲拋物線 ｜ 按下左鍵：抓準時機將垃圾丟進垃圾車（小心來車與行人！）",
    createGame: (deps) => new TrashDayGame(deps),
    drawPoster: (ctx, w, h, t) => {
      // Vintage sky gradient
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, PALETTE.skyTop);
      g.addColorStop(0.55, PALETTE.skyHorizon);
      g.addColorStop(1, PALETTE.asphalt);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // Sunburst behind truck
      drawComicStarburst(ctx, w * 0.52, h * 0.48, 125, 86, 14, PALETTE.truckYellowLight, PALETTE.ink, t * 0.35);

      // Road strip
      ctx.fillStyle = PALETTE.asphalt;
      ctx.fillRect(0, h * 0.64, w, h * 0.36);
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.64);
      ctx.lineTo(w, h * 0.64);
      ctx.stroke();

      // Bouncing Cartoon Taiwanese Garbage Truck!
      const bounce = Math.abs(Math.sin(t * 7)) * 5;
      const tx = w * 0.56 + Math.sin(t * 1.8) * 18;
      const ty = h * 0.56 - bounce;

      ctx.save();
      ctx.translate(tx, ty);
      ctx.fillStyle = PALETTE.truckYellow;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3.5;
      roundRectPath(ctx, -64, -46, 128, 72, 12);
      ctx.fill();
      ctx.stroke();

      // Red banner
      ctx.fillStyle = PALETTE.red;
      roundRectPath(ctx, -54, -40, 108, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.creamLight;
      ctx.font = '900 11px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("環保清潔隊", 0, -31);

      // Hopper
      ctx.fillStyle = "#2A201B";
      roundRectPath(ctx, -46, -16, 92, 34, 7);
      ctx.fill();
      ctx.stroke();

      // Pie eyes on truck!
      drawPieEye(ctx, -54, -8, 7, 9, -0.3, 0.2);
      drawPieEye(ctx, 54, -8, 7, 9, -0.3, 0.2);

      // Wheels
      ctx.fillStyle = "#2A231E";
      roundRectPath(ctx, -56, 20, 18, 16, 5);
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, 38, 20, 18, 16, 5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Flying cartoon trash bag arching into truck!
      const u = (t * 0.85) % 1;
      const bx = 72 + (tx - 72) * u;
      const by = h * 0.84 - Math.sin(u * Math.PI) * 92 - (h * 0.34) * u;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(t * 6);
      ctx.fillStyle = "#5CA8E6";
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawPieEye(ctx, -4, 0, 2.8, 3.5, 0.3, 0);
      drawPieEye(ctx, 4, 0, 2.8, 3.5, 0.3, 0);
      ctx.restore();

      // Floating music note
      ctx.font = '900 24px "Noto Sans TC", sans-serif';
      ctx.fillStyle = PALETTE.red;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3.5;
      const ny = 42 + Math.sin(t * 4) * 7;
      ctx.strokeText("♫", tx - 56, ny);
      ctx.fillText("♫", tx - 56, ny);
    },
  },
  {
    id: "windshield-clean",
    numberLabel: "小遊戲 2",
    title: "擋風玻璃清潔",
    englishTitle: "WINDSHIELD WIPEOUT!",
    playable: true,
    description:
      "第一人稱復古賽車視角！左鍵擊碎暗器並射爆 10 台搗蛋車（10–20 血），迎戰 1000 血大頭目巨型砂石車與「巨大檳榔渣」半邊紅玻璃大招！還可連射烏雲 50 發召喚下雨洗車，收錄迷魂車＆賽車 6 首輪播！",
    tags: ["按住左鍵連射", "1000血巨型砂石車", "巨大檳榔渣大招", "迷魂車配樂"],
    controlHint:
      "左鍵單點或按住連射：擊碎暗器與巨大檳榔渣、射爆小車與 1000 血砂石車、連射烏雲 50 發下雨 ｜ 移動滑鼠：狂刷玻璃污漬！",
    createGame: (deps) => new WindshieldGame(deps),
    drawPoster: (ctx, w, h, t) => {
      // Racing sky & highway through windshield!
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#7AC3C0");
      g.addColorStop(0.5, "#F5D092");
      g.addColorStop(1, PALETTE.asphalt);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // Perspective racetrack road
      ctx.fillStyle = PALETTE.asphalt;
      ctx.beginPath();
      ctx.moveTo(w * 0.36, h * 0.48);
      ctx.lineTo(w * 0.64, h * 0.48);
      ctx.lineTo(w * 0.92, h);
      ctx.lineTo(w * 0.08, h);
      ctx.closePath();
      ctx.fill();

      // Cute mischievous rival race car ahead
      const rx = w * 0.5 + Math.sin(t * 2.2) * 32;
      const ry = h * 0.58 + Math.abs(Math.sin(t * 9)) * 3;
      ctx.save();
      ctx.translate(rx, ry);
      ctx.fillStyle = PALETTE.red;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3;
      roundRectPath(ctx, -36, -24, 72, 30, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.creamLight;
      roundRectPath(ctx, -24, -42, 48, 20, 8);
      ctx.fill();
      ctx.stroke();
      drawPieEye(ctx, -22, -12, 5.5, 6.5, 0, 0.2);
      drawPieEye(ctx, 22, -12, 5.5, 6.5, 0, 0.2);
      ctx.restore();

      // Egg yolk + Ink + Red splats on glass!
      ctx.fillStyle = "rgba(252, 246, 224, 0.92)";
      ctx.beginPath();
      ctx.arc(102, 74, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#F6B412";
      ctx.beginPath();
      ctx.arc(102, 74, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(24, 18, 32, 0.9)";
      ctx.beginPath();
      ctx.arc(286, 86, 22, 0, Math.PI * 2);
      ctx.arc(306, 70, 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(224, 58, 50, 0.85)";
      ctx.beginPath();
      ctx.arc(230, 56, 15, 0, Math.PI * 2);
      ctx.fill();

      // Sweeping yellow cartoon sponge wiping back and forth!
      const sx = w * 0.5 + Math.sin(t * 3.8) * 86;
      const sy = h * 0.5 + Math.cos(t * 3.8) * 16;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.sin(t * 3.8) * 0.25);
      ctx.fillStyle = PALETTE.truckYellowLight;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3;
      roundRectPath(ctx, -24, -12, 48, 18, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.teal;
      roundRectPath(ctx, -26, -16, 52, 7, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Windshield dark frame & bottom dash lip
      ctx.strokeStyle = "#2E241F";
      ctx.lineWidth = 14;
      ctx.strokeRect(0, 0, w, h);
      ctx.fillStyle = "#7D2C24";
      ctx.fillRect(0, h - 22, w, 22);
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, h - 22);
      ctx.lineTo(w, h - 22);
      ctx.stroke();
    },
  },
  {
    id: "crazy-kitchen",
    numberLabel: "小遊戲 3",
    title: "瘋狂廚房",
    englishTitle: "CRAZY KITCHEN!",
    playable: true,
    description:
      "煮過頭 2 × 茶杯頭復古風！支援單人雙廚切換與雙人合作！AI 繪製三款擬真中央廚房場景，每次開局皆隨機生成合理動線，且食材皆緊鄰對應鍋具烤箱（油條旁就是油鍋！），快來依序完成【燒餅】與【挂包】！",
    tags: ["AI擬真廚房", "每局隨機格局", "食材廚具相鄰", "單人/雙人合作"],
    controlHint:
      "1P 滑鼠：移動控制 ｜ 左鍵：拿放／切菜／組裝／出餐 ｜ 右鍵：丟食材 ｜ 1P點隊友/Tab切換廚師 ｜ 2P鍵盤：WASD＋Space互動＋F丟食材",
    createGame: (deps) => new CrazyKitchenGame(deps),
    drawPoster: (ctx, w, h, t) => {
      // Vintage checkered diner floor
      const sz = 28;
      for (let y = 0; y < h; y += sz) {
        for (let x = 0; x < w; x += sz) {
          ctx.fillStyle = ((x / sz + y / sz) | 0) % 2 === 0 ? "#F2E3C6" : "#E2CCA0";
          ctx.fillRect(x, y, sz, sz);
        }
      }

      // Center kitchen island counter
      ctx.fillStyle = "#C79458";
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3.5;
      roundRectPath(ctx, w * 0.5 - 30, 52, 60, 118, 10);
      ctx.fill();
      ctx.stroke();

      // Two cartoon chefs (1P Red Hat & 2P Blue Hat) on either side!
      const drawMiniChef = (cx, cy, color, look) => {
        const bob = Math.abs(Math.sin(t * 7 + cx)) * 4;
        ctx.save();
        ctx.translate(cx, cy - bob);
        ctx.fillStyle = PALETTE.creamLight;
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 12, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#FBE2B9";
        ctx.beginPath();
        ctx.arc(0, -4, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        drawPieEye(ctx, -5, -5, 4, 5, look, 0);
        drawPieEye(ctx, 5, -5, 4, 5, look, 0);
        // Chef hat
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(-8, -22, 9, 0, Math.PI * 2);
        ctx.arc(0, -26, 11, 0, Math.PI * 2);
        ctx.arc(8, -22, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = color;
        roundRectPath(ctx, -12, -19, 24, 7, 3);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      };

      drawMiniChef(92, 126, PALETTE.red, 0.5);
      drawMiniChef(w - 92, 126, PALETTE.blue, -0.5);

      // Flying ingredient arcing between the two chefs over the island!
      const u = (t * 0.9) % 1;
      const fx = 104 + (w - 208) * u;
      const fy = 114 - Math.sin(u * Math.PI) * 68;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(t * 7);
      ctx.fillStyle = "#D9963B";
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.6;
      roundRectPath(ctx, -15, -9, 30, 18, 6);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Order ticket ribbon at top
      ctx.fillStyle = PALETTE.red;
      roundRectPath(ctx, 112, 12, 156, 26, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.truckYellowLight;
      ctx.font = '900 13px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("★ 燒餅 · 挂包 出餐中!", 190, 25);
    },
  },
];

