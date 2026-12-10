/**
 * Extensible Taiwanese Street-Food Ingredient, Station, Recipe & Procedural Kitchen Generator
 * - Data-driven ingredients & recipes ("食材持續擴充中")
 * - Smart procedural random kitchen layouts with ergonomic Ingredient <-> Appliance adjacency!
 */

export const INGREDIENTS = {
  // ===== 燒餅 (Shaobing) Ingredients =====
  dough: {
    id: "dough",
    name: "生麵皮",
    short: "麵皮",
    color: "#F3E4C6",
    accent: "#D9C098",
    readyToPlate: false,
    needsStation: "oven",
    transformsTo: "baked_dough",
    cookTime: 2.8,
  },
  baked_dough: {
    id: "baked_dough",
    name: "烤燒餅皮",
    short: "烤皮",
    color: "#D9963B",
    accent: "#8E5516",
    readyToPlate: true,
    cookBadge: "🔥烤",
  },
  youtiao: {
    id: "youtiao",
    name: "生油條",
    short: "油條",
    color: "#EFE2B8",
    accent: "#C9B47E",
    readyToPlate: false,
    needsStation: "fryer",
    transformsTo: "fried_youtiao",
    cookTime: 2.8,
  },
  fried_youtiao: {
    id: "fried_youtiao",
    name: "炸油條",
    short: "炸條",
    color: "#E09B26",
    accent: "#9C5B0B",
    readyToPlate: true,
    cookBadge: "🍳炸",
  },
  egg: {
    id: "egg",
    name: "生雞蛋",
    short: "雞蛋",
    color: "#FBF3E0",
    accent: "#E3CFA2",
    readyToPlate: false,
    needsStation: "pan",
    transformsTo: "fried_egg",
    cookTime: 2.5,
  },
  fried_egg: {
    id: "fried_egg",
    name: "煎蛋",
    short: "煎蛋",
    color: "#FFFDF5",
    accent: "#F5B70A",
    readyToPlate: true,
    cookBadge: "🍳煎",
  },

  // ===== 挂包 (Gua Bao / 刈包) Ingredients =====
  guabao_bun: {
    id: "guabao_bun",
    name: "挂包麵皮",
    short: "麵皮",
    color: "#FBF6EC",
    accent: "#DFD3BE",
    readyToPlate: true,
  },
  pork: {
    id: "pork",
    name: "生爌肉",
    short: "爌肉",
    color: "#E39B96",
    accent: "#F4D6CF",
    readyToPlate: false,
    needsStation: "braiser",
    transformsTo: "braised_pork",
    cookTime: 3.4,
  },
  braised_pork: {
    id: "braised_pork",
    name: "魯爌肉",
    short: "魯肉",
    color: "#8C3B1A",
    accent: "#D4844A",
    readyToPlate: true,
    cookBadge: "🍲魯",
  },
  peanut: {
    id: "peanut",
    name: "花生粉",
    short: "花生",
    color: "#D8A657",
    accent: "#A8742D",
    readyToPlate: true,
  },
  sugar: {
    id: "sugar",
    name: "糖粉",
    short: "糖粉",
    color: "#FFFFFF",
    accent: "#D9E4EC",
    readyToPlate: true,
  },
  cilantro: {
    id: "cilantro",
    name: "生香菜",
    short: "香菜",
    color: "#4B9B4E",
    accent: "#2E6A31",
    readyToPlate: false,
    needsStation: "board",
    transformsTo: "chopped_cilantro",
    chopSteps: 4,
  },
  chopped_cilantro: {
    id: "chopped_cilantro",
    name: "切香菜",
    short: "香菜",
    color: "#57B85B",
    accent: "#2A6B2D",
    readyToPlate: true,
    cookBadge: "🔪切",
  },

  // Burnt item (if left in oven/fryer/pan/braiser too long!)
  burnt: {
    id: "burnt",
    name: "焦炭",
    short: "焦炭",
    color: "#2B2523",
    accent: "#594F4B",
    readyToPlate: false,
  },
};

export const STATION_META = {
  oven: { label: "烤箱", action: "烤麵皮", color: "#B8472F", icon: "🔥" },
  fryer: { label: "油鍋", action: "炸油條", color: "#D48C1C", icon: "♨️" },
  pan: { label: "煎鍋", action: "煎蛋", color: "#4D5560", icon: "🍳" },
  braiser: { label: "魯鍋", action: "魯爌肉", color: "#7B3A1E", icon: "🍲" },
  board: { label: "砧板", action: "切香菜", color: "#C99A5B", icon: "🔪" },
  serve: { label: "出餐口", action: "上菜", color: "#2E8477", icon: "🛎️" },
  plates: { label: "盤子", action: "拿盤子", color: "#E9DEC7", icon: "🍽️" },
  trash: { label: "廚餘桶", action: "丟棄", color: "#5C544E", icon: "🗑️" },
};

export const RECIPES = {
  shaobing: {
    id: "shaobing",
    name: "燒餅",
    subtitle: "烤麵皮＋炸油條＋煎蛋",
    required: ["baked_dough", "fried_youtiao", "fried_egg"],
    basePoints: 220,
    orderTime: 48,
    color: "#E39F33",
  },
  guabao: {
    id: "guabao",
    name: "挂包",
    subtitle: "麵皮＋魯爌肉＋花生粉＋糖粉＋切香菜",
    required: ["guabao_bun", "braised_pork", "peanut", "sugar", "chopped_cilantro"],
    basePoints: 320,
    orderTime: 58,
    color: "#D96B43",
  },
};

export function matchRecipe(plateItems, allowedRecipeIds) {
  if (!plateItems || plateItems.length === 0) return null;
  for (const rid of allowedRecipeIds) {
    const rec = RECIPES[rid];
    if (!rec) continue;
    if (rec.required.length !== plateItems.length) continue;
    if (rec.required.every((req) => plateItems.includes(req))) return rec;
  }
  return null;
}

export function canAddToPlate(plateItems, ingredientId, allowedRecipeIds) {
  const ing = INGREDIENTS[ingredientId];
  if (!ing || !ing.readyToPlate) return false;
  if (plateItems.includes(ingredientId)) return false;

  const candidate = [...plateItems, ingredientId];
  return allowedRecipeIds.some((rid) => {
    const rec = RECIPES[rid];
    return rec && candidate.every((item) => rec.required.includes(item));
  });
}

/* ============================================================================
   ARCHITECTURAL CENTRAL KITCHEN FLOORPLANS (12x7, guaranteed connected!)
   ============================================================================ */

const FLOORPLAN_ARCHETYPES = [
  {
    name: "中央島台廚房",
    grid: [
      "############",
      "#....##....#",
      "#....##....#",
      "#....##....#",
      "#..........#",
      "#..........#",
      "############",
    ],
  },
  {
    name: "橫向傳菜中島",
    grid: [
      "############",
      "#..........#",
      "#..........#",
      "#..######..#",
      "#..........#",
      "#..........#",
      "############",
    ],
  },
  {
    name: "雙子備料中島",
    grid: [
      "############",
      "#..........#",
      "#..##..##..#",
      "#..##..##..#",
      "#..........#",
      "#..........#",
      "############",
    ],
  },
  {
    name: "L型中央作業台",
    grid: [
      "############",
      "#..........#",
      "#...####...#",
      "#...#......#",
      "#...#......#",
      "#..........#",
      "############",
    ],
  },
  {
    name: "對角雙吧台廚房",
    grid: [
      "############",
      "#..##......#",
      "#..##......#",
      "#..........#",
      "#......##..#",
      "#......##..#",
      "############",
    ],
  },
];

/**
 * 3 Stages with bespoke AI-painted kitchen backdrops & ergonomic station groups!
 * Each group inside `stationGroups` is GUARANTEED to be placed in contiguous
 * adjacent counter slots (e.g., 油條 right next to 油鍋, 麵皮 right next to 烤箱!).
 */
export const KITCHEN_STAGES = [
  {
    id: "stage1-shaobing",
    number: "關卡 1",
    name: "早安燒餅屋",
    bgImage: "assets/kitchen-stage1-shaobing.jpg",
    desc: "主打招牌【燒餅】：麵皮在烤箱旁、油條在油鍋旁、雞蛋在煎鍋旁，每次開局皆為隨機合理格局！",
    recipes: ["shaobing"],
    duration: 150,
    // Contiguous ergonomic zones: ingredient placed right beside its matching cooking station!
    stationGroups: [
      ["1", "O", "O"], // 生麵皮 + 雙烤箱
      ["2", "F", "F"], // 生油條 + 雙油鍋
      ["3", "G", "G"], // 生雞蛋 + 雙煎鍋
    ],
    plateGroup: ["P", "P"],
    serveGroup: ["S", "S"],
    extraTiles: ["T"],
    // Fallback static layout (only used if procedural generation ever needed fallback)
    layout: [
      "##1OO##2FF##",
      "#....##....#",
      "#A...##...B#",
      "#....##....S",
      "#..........S",
      "#..........#",
      "##3GG#PP#T##",
    ],
  },
  {
    id: "stage2-guabao",
    number: "關卡 2",
    name: "老街挂包攤",
    bgImage: "assets/kitchen-stage2-guabao.jpg",
    desc: "主打招牌【挂包】：爌肉緊鄰魯鍋、香菜緊鄰砧板，花生糖粉與麵皮就近擺盤，每次開局隨機配置！",
    recipes: ["guabao"],
    duration: 165,
    stationGroups: [
      ["5", "R", "R"], // 生爌肉 + 雙魯鍋
      ["8", "C", "C"], // 生香菜 + 雙砧板
      ["4", "6", "7"], // 挂包麵皮 + 花生粉 + 糖粉（集中擺盤區！）
    ],
    plateGroup: ["P", "P"],
    serveGroup: ["S", "S"],
    extraTiles: ["T"],
    layout: [
      "##5RR##8CC##",
      "#....##....#",
      "#.A..##..B.S",
      "#..........S",
      "#..........#",
      "#..........#",
      "##467#PP#T##",
    ],
  },
  {
    id: "stage3-grand-feast",
    number: "關卡 3",
    name: "台灣小吃總匯",
    bgImage: "assets/kitchen-stage3-central.jpg",
    desc: "【燒餅】與【挂包】中央廚房大亂鬥！所有食材皆緊鄰對應廚具，每局隨機生成專業中央廚房動線！",
    recipes: ["shaobing", "guabao"],
    duration: 180,
    stationGroups: [
      ["1", "O"],      // 麵皮 ↔ 烤箱
      ["2", "F"],      // 油條 ↔ 油鍋
      ["3", "G"],      // 雞蛋 ↔ 煎鍋
      ["5", "R"],      // 爌肉 ↔ 魯鍋
      ["8", "C", "C"], // 香菜 ↔ 雙砧板
      ["4", "6", "7"], // 挂包配料集中區
    ],
    plateGroup: ["P", "P"],
    serveGroup: ["S", "S"],
    extraTiles: ["T"],
    layout: [
      "#1O#2F#3G###",
      "#..........#",
      "4.A..##..B.S",
      "6....##....S",
      "7..........#",
      "#..........#",
      "#5R#8CC#PPT#",
    ],
  },
];

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Generates a fresh, randomized, guaranteed-ergonomic 12x7 kitchen layout!
 * - Randomly selects & mirrors an architectural central-kitchen floorplan
 * - Keeps every ingredient directly adjacent to its matching cooking appliance
 *   (e.g., 油條 right beside 油鍋, 麵皮 beside 烤箱, 爌肉 beside 魯鍋, 香菜 beside 砧板!)
 * - Places Chef A & Chef B on well-separated walkable tiles with 100% reachability.
 */
export function generateRandomKitchenLayout(stage) {
  const rows = 7;
  const cols = 12;

  // Pick random floorplan archetype and random mirror orientation
  const arch = FLOORPLAN_ARCHETYPES[Math.floor(Math.random() * FLOORPLAN_ARCHETYPES.length)];
  const flipH = Math.random() < 0.5;
  const flipV = Math.random() < 0.5;

  const mat = [];
  for (let r = 0; r < rows; r++) {
    const srcR = flipV ? rows - 1 - r : r;
    const rowArr = [];
    for (let c = 0; c < cols; c++) {
      const srcC = flipH ? cols - 1 - c : c;
      rowArr.push(arch.grid[srcR][srcC]);
    }
    mat.push(rowArr);
  }

  const hasAdjacentFloor = (r, c) => {
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    return dirs.some(([dr, dc]) => {
      const nr = r + dr;
      const nc = c + dc;
      return nr >= 0 && nr < rows && nc >= 0 && nc < cols && mat[nr][nc] === ".";
    });
  };

  // Build ordered perimeter wall runs (each run is a contiguous straight wall of reachable '#' tiles)
  const makeRun = (coords) => {
    const segs = [];
    let cur = [];
    for (const [r, c] of coords) {
      if (mat[r][c] === "#" && hasAdjacentFloor(r, c)) {
        cur.push({ r, c, used: false });
      } else if (cur.length > 0) {
        segs.push(cur);
        cur = [];
      }
    }
    if (cur.length > 0) segs.push(cur);
    return segs;
  };

  const topCoords = Array.from({ length: cols - 2 }, (_, i) => [0, 1 + i]);
  const botCoords = Array.from({ length: cols - 2 }, (_, i) => [rows - 1, 1 + i]);
  const leftCoords = Array.from({ length: rows - 2 }, (_, i) => [1 + i, 0]);
  const rightCoords = Array.from({ length: rows - 2 }, (_, i) => [1 + i, cols - 1]);

  const wallSegments = [
    ...makeRun(topCoords).map((s) => ({ wall: "top", slots: s })),
    ...makeRun(botCoords).map((s) => ({ wall: "bot", slots: s })),
    ...makeRun(leftCoords).map((s) => ({ wall: "left", slots: s })),
    ...makeRun(rightCoords).map((s) => ({ wall: "right", slots: s })),
  ];

  // Helper to place a contiguous group of tiles onto a segment (with optional gap preference)
  const placeGroupOnSegments = (group, preferredWalls = null) => {
    const len = group.length;
    const candidates = [];

    for (const seg of wallSegments) {
      if (preferredWalls && !preferredWalls.includes(seg.wall)) continue;
      for (let start = 0; start <= seg.slots.length - len; start++) {
        let ok = true;
        for (let k = 0; k < len; k++) {
          if (seg.slots[start + k].used) {
            ok = false;
            break;
          }
        }
        if (ok) {
          // Slight preference for leaving a 1-tile counter prep space between different zones when possible
          const leftClear = start === 0 || !seg.slots[start - 1].used;
          const rightClear = start + len === seg.slots.length || !seg.slots[start + len].used;
          const score = (leftClear ? 1 : 0) + (rightClear ? 1 : 0) + Math.random() * 0.6;
          candidates.push({ seg, start, score });
        }
      }
    }

    if (candidates.length === 0) return false;
    candidates.sort((a, b) => b.score - a.score);
    // Pick among top candidates for natural variety!
    const pick = candidates[Math.floor(Math.random() * Math.min(3, candidates.length))];
    // Randomly flip group direction (e.g., [F, 2] or [2, F]) — still strictly adjacent!
    const ordered = Math.random() < 0.5 ? [...group] : [...group].reverse();
    for (let k = 0; k < len; k++) {
      const slot = pick.seg.slots[pick.start + k];
      slot.used = true;
      mat[slot.r][slot.c] = ordered[k];
    }
    return true;
  };

  // 1. Place Serving Window (S, S) on Right or Left wall (classic Overcooked feel!)
  const serveWall = Math.random() < 0.7 ? ["right"] : ["left"];
  let placedAll = placeGroupOnSegments(stage.serveGroup, serveWall) || placeGroupOnSegments(stage.serveGroup);

  // 2. Place Plates (P, P) on Bottom/Top/Same-side wall for easy plating near serving
  placedAll = placedAll && (placeGroupOnSegments(stage.plateGroup, ["bot", "top", serveWall[0]]) || placeGroupOnSegments(stage.plateGroup));

  // 3. Shuffle all Ingredient+Appliance groups and place each contiguously!
  const groups = shuffleInPlace(stage.stationGroups.map((g) => [...g]));
  for (const grp of groups) {
    const ok = placeGroupOnSegments(grp);
    if (!ok) {
      placedAll = false;
      break;
    }
  }

  // 4. Place Trash (T) and any extra single tiles on free reachable perimeter slots
  for (const tileChar of stage.extraTiles) {
    if (!placeGroupOnSegments([tileChar])) {
      placedAll = false;
      break;
    }
  }

  // Safety fallback if any edge-case layout ran tight
  if (!placedAll) {
    return {
      layout: stage.layout,
      floorplanName: arch.name,
    };
  }

  // 5. Place Chef A (left half walkable) & Chef B (right half walkable) cleanly separated!
  const leftWalkable = [];
  const rightWalkable = [];
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      if (mat[r][c] === ".") {
        if (c <= 4) leftWalkable.push({ r, c });
        else if (c >= 7) rightWalkable.push({ r, c });
      }
    }
  }
  const pickA = leftWalkable[Math.floor(Math.random() * leftWalkable.length)] || { r: 2, c: 2 };
  const pickB = rightWalkable[Math.floor(Math.random() * rightWalkable.length)] || { r: 2, c: 9 };
  mat[pickA.r][pickA.c] = "A";
  mat[pickB.r][pickB.c] = "B";

  return {
    layout: mat.map((row) => row.join("")),
    floorplanName: arch.name,
  };
}
