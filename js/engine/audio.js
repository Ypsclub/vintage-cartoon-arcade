/**
 * 1930s Vintage Cartoon Jukebox & Slapstick SFX Engine
 * Pure Web Audio API synthesis (zero external assets required).
 *
 * Includes 4 extended, multi-section rotating background tracks:
 *  1. 給愛麗絲・復古搖擺版 (Für Elise Ragtime — Classic Taiwan Garbage Truck)
 *  2. 少女的祈禱・茶杯頭進行曲 (Maiden's Prayer — Iconic Taiwan Garbage Truck)
 *  3. 茶杯頭爵士大道 (1930s Inkwell Ragtime Swing)
 *  4. 台灣老街快步舞 (Old Street Vintage Polka)
 */
export class RetroAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.enabled = true;

    this._musicTimer = null;
    this._musicStep = 0;
    this._tempoMultiplier = 1.0;
    this._musicPlaying = false;

    this._trackIndex = 0;
    this._playlistName = "garbage-truck";
    this._trackChangeListeners = new Set();
    this._lastWipeSfxTime = 0;

    // Shared noise buffer for crisp 1930s brushed snare & crash SFX
    this._noiseBuffer = null;

    this.playlists = {
      "garbage-truck": this._buildPlaylist(),
      racing: this._buildRacingPlaylist(),
      kitchen: this._buildKitchenPlaylist(),
    };
    this.tracks = this.playlists["garbage-truck"];
  }

  _buildPlaylist() {
    // -----------------------------------------------------------------------
    // Track 1: 給愛麗絲・復古搖擺版 (Extended 128-step A - B - A' arrangement)
    // -----------------------------------------------------------------------
    const furEliseA = [
      76, 75, 76, 75, 76, 71, 74, 72,
      69, 0,  60, 64, 69, 71, 0,  64,
      68, 71, 72, 0,  64, 76, 75, 76,
      75, 76, 71, 74, 72, 69, 0,  60,
      64, 69, 71, 0,  64, 72, 71, 69,
      0,  71, 72, 74, 76, 0,  67, 77,
      76, 74, 0,  65, 76, 74, 72, 0,
      64, 74, 72, 71, 0,  64, 76, 0,
    ];
    // Bright playful B-section + high sparkle reprise!
    const furEliseB = [
      72, 76, 79, 81, 79, 77, 76, 74,
      72, 0,  74, 76, 79, 76, 74, 0,
      77, 76, 74, 72, 71, 72, 74, 76,
      79, 0,  76, 74, 72, 0,  67, 0,
      88, 87, 88, 87, 88, 83, 86, 84,
      81, 0,  72, 76, 81, 83, 0,  76,
      80, 83, 84, 0,  76, 88, 87, 88,
      83, 86, 84, 81, 0,  76, 81, 0,
    ];
    const furEliseBassA = [
      45, 0, 52, 0, 45, 0, 52, 0,
      45, 0, 52, 0, 40, 0, 47, 0,
      40, 0, 47, 0, 45, 0, 52, 0,
      45, 0, 52, 0, 45, 0, 52, 0,
      45, 0, 40, 0, 40, 0, 45, 0,
      48, 0, 55, 0, 48, 0, 55, 0,
      43, 0, 50, 0, 45, 0, 52, 0,
      40, 0, 47, 0, 45, 0, 52, 0,
    ];
    const furEliseBassB = [
      48, 0, 55, 0, 53, 0, 57, 0,
      48, 0, 55, 0, 43, 0, 50, 0,
      41, 0, 48, 0, 43, 0, 50, 0,
      48, 0, 55, 0, 48, 0, 43, 0,
      45, 0, 52, 0, 45, 0, 52, 0,
      45, 0, 52, 0, 40, 0, 47, 0,
      40, 0, 47, 0, 45, 0, 52, 0,
      40, 0, 47, 0, 45, 0, 45, 0,
    ];
    const furEliseHarm = [
      ...new Array(64).fill(0).map((_, i) => (i % 8 === 0 ? 64 : i % 8 === 4 ? 69 : 0)),
      ...new Array(64).fill(0).map((_, i) => (i % 4 === 2 ? 72 : 0)),
    ];

    // -----------------------------------------------------------------------
    // Track 2: 少女的祈禱・茶杯頭進行曲 (Maiden's Prayer — Taiwan's 2nd iconic truck song!)
    // -----------------------------------------------------------------------
    const maidenA = [
      67, 72, 76, 79, 81, 0,  79, 77,
      76, 0,  72, 76, 74, 0,  71, 0,
      67, 71, 74, 77, 79, 0,  77, 76,
      74, 0,  72, 74, 76, 0,  72, 0,
      67, 72, 76, 79, 84, 0,  83, 81,
      79, 0,  76, 79, 77, 0,  74, 0,
      77, 76, 74, 72, 71, 74, 76, 79,
      76, 74, 72, 0,  72, 0,  0,  0,
    ];
    // Sparkling arpeggio variation B-section!
    const maidenB = [
      79, 84, 79, 76, 81, 84, 81, 77,
      79, 83, 79, 74, 76, 79, 76, 72,
      77, 81, 77, 74, 76, 79, 76, 72,
      74, 77, 74, 71, 72, 76, 79, 0,
      84, 0,  81, 79, 81, 84, 81, 79,
      76, 0,  79, 76, 74, 77, 74, 71,
      72, 76, 79, 84, 83, 81, 79, 74,
      72, 0,  76, 0,  79, 0,  72, 0,
    ];
    const maidenBass = [
      48, 0, 55, 0, 53, 0, 57, 0,
      48, 0, 55, 0, 43, 0, 50, 0,
      43, 0, 50, 0, 43, 0, 50, 0,
      48, 0, 55, 0, 48, 0, 55, 0,
      48, 0, 55, 0, 53, 0, 57, 0,
      48, 0, 55, 0, 41, 0, 48, 0,
      43, 0, 50, 0, 43, 0, 50, 0,
      48, 0, 55, 0, 48, 0, 43, 0,
      // B section walking march bass
      48, 0, 52, 0, 53, 0, 57, 0,
      55, 0, 50, 0, 48, 0, 52, 0,
      53, 0, 48, 0, 52, 0, 48, 0,
      50, 0, 43, 0, 48, 0, 55, 0,
      48, 0, 55, 0, 53, 0, 57, 0,
      48, 0, 52, 0, 50, 0, 43, 0,
      48, 0, 53, 0, 55, 0, 43, 0,
      48, 0, 55, 0, 48, 0, 48, 0,
    ];
    const maidenHarm = new Array(128)
      .fill(0)
      .map((_, i) => (i % 4 === 1 ? (i < 64 ? 64 : 67) : 0));

    // -----------------------------------------------------------------------
    // Track 3: 茶杯頭爵士大道 (1930s Inkwell Ragtime Swing — Cuphead style!)
    // -----------------------------------------------------------------------
    const swingA = [
      72, 0,  75, 76, 79, 0,  76, 75,
      76, 79, 81, 79, 76, 0,  72, 0,
      74, 0,  77, 79, 81, 0,  79, 77,
      74, 71, 74, 77, 79, 0,  76, 0,
      72, 0,  75, 76, 79, 82, 81, 79,
      81, 0,  77, 74, 72, 0,  69, 0,
      74, 76, 79, 0,  77, 74, 71, 74,
      72, 0,  76, 0,  79, 0,  72, 0,
    ];
    // Jazzy B-bridge (F major -> D7 -> G7 -> C turnaround!)
    const swingB = [
      81, 0,  81, 79, 77, 0,  74, 77,
      81, 79, 77, 76, 74, 0,  0,  72,
      76, 0,  76, 74, 72, 0,  69, 72,
      76, 74, 72, 71, 69, 0,  0,  71,
      74, 76, 78, 81, 0,  78, 76, 74,
      79, 78, 79, 83, 0,  79, 77, 74,
      76, 0,  79, 81, 84, 0,  81, 79,
      76, 74, 72, 0,  79, 0,  72, 0,
    ];
    const swingBass = [
      48, 0, 52, 0, 55, 0, 57, 0,
      48, 0, 52, 0, 55, 0, 52, 0,
      50, 0, 53, 0, 55, 0, 50, 0,
      43, 0, 47, 0, 50, 0, 43, 0,
      48, 0, 52, 0, 55, 0, 58, 0,
      53, 0, 57, 0, 45, 0, 48, 0,
      50, 0, 53, 0, 43, 0, 47, 0,
      48, 0, 55, 0, 48, 0, 43, 0,
      // Bridge walking jazz bass
      53, 0, 57, 0, 60, 0, 57, 0,
      53, 0, 55, 0, 53, 0, 50, 0,
      48, 0, 52, 0, 55, 0, 52, 0,
      45, 0, 48, 0, 52, 0, 45, 0,
      50, 0, 54, 0, 57, 0, 54, 0,
      55, 0, 59, 0, 55, 0, 50, 0,
      48, 0, 52, 0, 55, 0, 53, 0,
      50, 0, 43, 0, 48, 0, 43, 0,
    ];
    const swingHarm = new Array(128)
      .fill(0)
      .map((_, i) => (i % 8 === 3 || i % 8 === 6 ? (i < 64 ? 67 : 69) : 0));

    // -----------------------------------------------------------------------
    // Track 4: 台灣老街快步舞 (Old Street Vintage Polka — Joyful Pentatonic Carnival!)
    // -----------------------------------------------------------------------
    const polkaA = [
      74, 76, 79, 76, 74, 0,  72, 0,
      69, 72, 74, 76, 79, 0,  76, 0,
      81, 79, 76, 74, 72, 0,  74, 76,
      79, 76, 74, 72, 74, 0,  0,  0,
      79, 81, 84, 81, 79, 0,  76, 0,
      74, 76, 79, 76, 74, 0,  72, 0,
      69, 72, 74, 79, 76, 74, 72, 69,
      72, 0,  76, 0,  72, 0,  0,  0,
    ];
    const polkaB = [
      84, 0,  81, 79, 81, 0,  76, 0,
      79, 0,  76, 74, 76, 0,  72, 0,
      74, 76, 79, 81, 84, 0,  81, 79,
      76, 79, 81, 79, 74, 0,  0,  0,
      84, 81, 79, 76, 79, 81, 84, 0,
      81, 79, 76, 74, 76, 79, 76, 0,
      74, 76, 79, 81, 79, 76, 74, 72,
      74, 76, 72, 0,  72, 0,  0,  0,
    ];
    const polkaBass = [
      48, 0, 55, 0, 48, 0, 55, 0,
      45, 0, 52, 0, 48, 0, 55, 0,
      53, 0, 57, 0, 48, 0, 55, 0,
      43, 0, 50, 0, 43, 0, 50, 0,
      48, 0, 55, 0, 48, 0, 55, 0,
      50, 0, 55, 0, 48, 0, 52, 0,
      45, 0, 50, 0, 43, 0, 50, 0,
      48, 0, 55, 0, 48, 0, 43, 0,
      // B-section bouncy polka oom-pah
      53, 0, 60, 0, 53, 0, 60, 0,
      48, 0, 55, 0, 48, 0, 55, 0,
      50, 0, 57, 0, 53, 0, 60, 0,
      43, 0, 50, 0, 43, 0, 50, 0,
      48, 0, 55, 0, 48, 0, 55, 0,
      53, 0, 57, 0, 48, 0, 55, 0,
      50, 0, 55, 0, 43, 0, 50, 0,
      48, 0, 55, 0, 48, 0, 48, 0,
    ];
    const polkaHarm = new Array(128)
      .fill(0)
      .map((_, i) => (i % 4 === 2 ? (i < 64 ? 64 : 69) : 0));

    return [
      {
        id: "fur-elise",
        title: "給愛麗絲・復古搖擺版",
        style: "musicbox",
        stepMs: 192,
        melody: [...furEliseA, ...furEliseB],
        bass: [...furEliseBassA, ...furEliseBassB],
        harmony: furEliseHarm,
        percPattern: [1, 0, 2, 0, 1, 0, 2, 2],
      },
      {
        id: "maidens-prayer",
        title: "少女的祈禱・茶杯頭進行曲",
        style: "celesta",
        stepMs: 185,
        melody: [...maidenA, ...maidenB],
        bass: maidenBass,
        harmony: maidenHarm,
        percPattern: [1, 0, 2, 0, 3, 0, 2, 0],
      },
      {
        id: "cuphead-swing",
        title: "茶杯頭爵士大道",
        style: "jazz",
        stepMs: 175,
        melody: [...swingA, ...swingB],
        bass: swingBass,
        harmony: swingHarm,
        percPattern: [1, 2, 3, 2, 1, 2, 3, 2],
      },
      {
        id: "oldstreet-polka",
        title: "台灣老街快步舞",
        style: "accordion",
        stepMs: 178,
        melody: [...polkaA, ...polkaB],
        bass: polkaBass,
        harmony: polkaHarm,
        percPattern: [1, 0, 3, 0, 1, 0, 3, 2],
      },
    ];
  }

  _buildRacingPlaylist() {
    // -----------------------------------------------------------------------
    // Racing Track 1: 極速茶杯大獎賽 (Cuphead Grand Prix Turbo — 128 steps!)
    // High-octane arcade racing melody with driving 8th-note bass & brass lead!
    // -----------------------------------------------------------------------
    const gpA = [
      72, 0,  76, 79, 84, 0,  83, 79,
      81, 0,  79, 76, 74, 76, 79, 0,
      77, 0,  76, 74, 72, 0,  74, 76,
      79, 79, 81, 83, 84, 0,  0,  0,
      84, 0,  83, 81, 79, 0,  76, 79,
      81, 0,  83, 84, 86, 0,  83, 79,
      84, 83, 81, 79, 77, 76, 74, 72,
      74, 0,  79, 0,  72, 0,  0,  0,
    ];
    const gpB = [
      77, 0,  81, 84, 86, 0,  84, 81,
      79, 0,  83, 86, 88, 0,  86, 83,
      81, 84, 88, 86, 84, 81, 79, 76,
      74, 76, 79, 81, 83, 0,  79, 0,
      84, 0,  84, 83, 81, 0,  81, 79,
      77, 79, 81, 84, 83, 0,  79, 0,
      84, 86, 88, 86, 84, 83, 81, 79,
      84, 0,  88, 0,  84, 0,  0,  0,
    ];
    const gpBass = [];
    const gpChords = [
      48, 48, 45, 45, 41, 41, 43, 43,
      48, 48, 45, 45, 41, 43, 48, 43,
      41, 41, 43, 43, 45, 45, 43, 43,
      48, 45, 41, 43, 48, 43, 48, 43,
    ];
    for (const root of gpChords) {
      // Pumping racing octave bass!
      gpBass.push(root, root + 12, root, root + 12);
    }
    const gpHarm = new Array(128)
      .fill(0)
      .map((_, i) => (i % 4 === 0 ? (i < 64 ? 67 : 72) : 0));

    // -----------------------------------------------------------------------
    // Racing Track 2: 復古公路甩尾狂飆 (Vintage Highway Drift — 128 steps!)
    // Energetic minor-major arcade drift riff with turbo synth brass
    // -----------------------------------------------------------------------
    const driftA = [
      76, 79, 81, 0,  79, 76, 74, 76,
      72, 0,  74, 76, 79, 0,  76, 0,
      81, 84, 83, 81, 79, 0,  76, 79,
      74, 76, 79, 81, 83, 0,  79, 0,
      76, 79, 81, 0,  84, 83, 81, 79,
      76, 0,  79, 81, 83, 0,  81, 79,
      77, 79, 81, 79, 76, 74, 72, 74,
      76, 0,  79, 0,  81, 0,  0,  0,
    ];
    const driftB = [
      84, 0,  83, 81, 79, 0,  76, 79,
      81, 83, 84, 86, 88, 0,  84, 0,
      86, 0,  84, 83, 81, 0,  79, 81,
      83, 84, 83, 81, 79, 0,  76, 0,
      81, 0,  81, 84, 83, 0,  83, 86,
      84, 83, 81, 79, 76, 0,  79, 0,
      81, 83, 84, 86, 88, 86, 84, 83,
      81, 0,  84, 0,  88, 0,  0,  0,
    ];
    const driftBass = [];
    const driftRoots = [
      45, 45, 48, 48, 41, 41, 43, 43,
      45, 45, 43, 43, 41, 43, 45, 40,
      48, 48, 45, 45, 50, 50, 43, 43,
      45, 43, 48, 45, 41, 43, 45, 40,
    ];
    for (const root of driftRoots) {
      driftBass.push(root, root, root + 12, root + 7);
    }
    const driftHarm = new Array(128)
      .fill(0)
      .map((_, i) => (i % 8 === 2 || i % 8 === 6 ? 69 : 0));

    // -----------------------------------------------------------------------
    // Racing Track 3: 午夜賽道極速衝刺 (Midnight Circuit Sprint — 128 steps!)
    // Dramatic OutRun x 1930s cartoon chase vibe in D minor / F major!
    // -----------------------------------------------------------------------
    const sprintA = [
      74, 0,  77, 81, 86, 0,  84, 81,
      82, 0,  81, 79, 77, 0,  74, 0,
      79, 81, 82, 81, 79, 77, 76, 74,
      76, 0,  79, 81, 84, 0,  81, 0,
      74, 0,  77, 81, 86, 88, 86, 84,
      82, 0,  84, 82, 81, 0,  77, 0,
      79, 77, 76, 74, 72, 74, 76, 79,
      74, 0,  77, 0,  81, 0,  74, 0,
    ];
    const sprintB = [
      81, 0,  84, 86, 89, 0,  88, 86,
      84, 0,  81, 79, 77, 79, 81, 0,
      82, 0,  84, 86, 84, 82, 81, 79,
      81, 84, 86, 88, 89, 0,  84, 0,
      86, 84, 82, 81, 79, 81, 82, 84,
      81, 79, 77, 76, 74, 0,  77, 0,
      79, 81, 82, 84, 86, 84, 81, 76,
      74, 0,  81, 0,  86, 0,  0,  0,
    ];
    const sprintBass = [];
    const sprintRoots = [
      50, 50, 46, 46, 43, 43, 45, 45,
      50, 50, 46, 46, 43, 45, 50, 45,
      41, 41, 48, 48, 46, 46, 45, 45,
      46, 46, 41, 41, 43, 45, 50, 45,
    ];
    for (const root of sprintRoots) {
      sprintBass.push(root, root + 12, root + 7, root + 12);
    }
    const sprintHarm = new Array(128)
      .fill(0)
      .map((_, i) => (i % 4 === 2 ? 69 : 0));

    // -----------------------------------------------------------------------
    // Rally-X (迷魂車) Style Track 1: 迷魂車大逃亡・街機經典風 (128 steps!)
    // Super bouncy, cheerful staccato 1980s Namco Rally-X car-chase vibe!
    // -----------------------------------------------------------------------
    const rally1A = [
      72, 76, 79, 0,  76, 79, 81, 0,
      79, 76, 74, 76, 72, 0,  67, 0,
      74, 77, 81, 0,  79, 77, 76, 74,
      76, 79, 83, 81, 79, 0,  74, 0,
      72, 76, 79, 84, 0,  81, 79, 76,
      77, 81, 84, 81, 79, 0,  76, 0,
      74, 76, 79, 76, 74, 72, 71, 74,
      72, 0,  79, 0,  72, 0,  0,  0,
    ];
    const rally1B = [
      81, 0,  81, 79, 77, 81, 84, 0,
      79, 0,  79, 76, 74, 76, 79, 0,
      77, 79, 81, 79, 77, 76, 74, 72,
      74, 76, 79, 81, 83, 0,  79, 0,
      84, 0,  81, 79, 84, 0,  81, 79,
      77, 81, 84, 86, 84, 0,  81, 0,
      79, 76, 74, 72, 74, 76, 79, 83,
      84, 0,  79, 0,  72, 0,  0,  0,
    ];
    const rally1Bass = [];
    const rally1Roots = [
      48, 55, 48, 55, 48, 52, 55, 52,
      50, 57, 50, 57, 43, 50, 47, 50,
      48, 55, 48, 52, 53, 57, 48, 52,
      50, 53, 43, 47, 48, 55, 48, 43,
      53, 60, 53, 57, 48, 55, 48, 52,
      53, 57, 50, 53, 43, 50, 47, 50,
      48, 55, 48, 52, 53, 57, 53, 57,
      48, 52, 43, 47, 48, 55, 48, 43,
    ];
    for (const r of rally1Roots) {
      rally1Bass.push(r, 0);
    }
    const rally1Harm = new Array(128)
      .fill(0)
      .map((_, i) => (i % 4 === 1 ? (i < 64 ? 67 : 72) : 0));

    // -----------------------------------------------------------------------
    // Rally-X (迷魂車) Style Track 2: 新迷魂車・霓虹甩尾巡迴 (128 steps!)
    // Playful jazzy arcade swing inspired by New Rally-X!
    // -----------------------------------------------------------------------
    const rally2A = [
      79, 0,  83, 86, 88, 0,  86, 83,
      81, 83, 81, 79, 76, 0,  74, 0,
      79, 83, 86, 0,  83, 81, 79, 76,
      79, 0,  76, 74, 71, 0,  74, 0,
      79, 0,  83, 86, 91, 0,  88, 86,
      84, 86, 84, 81, 79, 0,  76, 0,
      74, 79, 83, 81, 79, 76, 74, 78,
      79, 0,  86, 0,  79, 0,  0,  0,
    ];
    const rally2B = [
      84, 0,  84, 83, 81, 0,  76, 79,
      81, 84, 88, 84, 83, 0,  79, 0,
      81, 0,  81, 79, 78, 0,  74, 78,
      81, 83, 86, 83, 79, 0,  74, 0,
      84, 88, 86, 84, 83, 86, 83, 79,
      81, 84, 81, 78, 79, 83, 79, 74,
      76, 79, 81, 83, 86, 83, 81, 78,
      79, 0,  83, 0,  86, 0,  79, 0,
    ];
    const rally2Bass = [];
    const rally2Roots = [
      43, 50, 47, 50, 45, 52, 48, 52,
      43, 50, 47, 50, 43, 47, 50, 45,
      43, 50, 47, 55, 48, 55, 45, 52,
      50, 54, 43, 50, 43, 50, 43, 50,
      48, 55, 48, 52, 43, 50, 47, 50,
      50, 57, 50, 54, 43, 50, 47, 50,
      48, 55, 43, 50, 50, 54, 43, 50,
      48, 52, 50, 54, 43, 50, 43, 50,
    ];
    for (const r of rally2Roots) {
      rally2Bass.push(r, 0);
    }
    const rally2Harm = new Array(128)
      .fill(0)
      .map((_, i) => (i % 8 === 3 || i % 8 === 7 ? 71 : 0));

    // -----------------------------------------------------------------------
    // Rally-X (迷魂車) Style Track 3: 迷魂賽道・煙幕大追逐 (128 steps!)
    // High-energy cat-and-mouse arcade smoke-screen chase!
    // -----------------------------------------------------------------------
    const rally3A = [
      76, 79, 81, 79, 76, 0,  72, 74,
      76, 79, 84, 83, 81, 0,  76, 0,
      77, 81, 84, 81, 79, 0,  76, 74,
      76, 79, 81, 79, 76, 0,  71, 0,
      76, 79, 81, 84, 88, 0,  86, 84,
      81, 84, 83, 81, 79, 0,  76, 0,
      74, 76, 79, 81, 79, 76, 74, 71,
      72, 0,  76, 0,  81, 0,  0,  0,
    ];
    const rally3B = [
      88, 0,  86, 84, 83, 84, 86, 0,
      84, 0,  81, 79, 76, 79, 81, 0,
      84, 83, 81, 79, 77, 79, 81, 84,
      83, 81, 79, 76, 74, 0,  79, 0,
      81, 0,  84, 86, 88, 0,  84, 81,
      79, 81, 84, 86, 83, 0,  79, 0,
      81, 84, 88, 86, 84, 81, 79, 76,
      81, 0,  84, 0,  88, 0,  0,  0,
    ];
    const rally3Bass = [];
    const rally3Roots = [
      45, 45, 48, 48, 45, 45, 43, 43,
      41, 41, 43, 43, 45, 45, 40, 40,
      45, 45, 48, 48, 41, 41, 43, 43,
      50, 50, 40, 40, 45, 45, 40, 40,
    ];
    for (const r of rally3Roots) {
      rally3Bass.push(r, r + 12, r, r + 7);
    }
    const rally3Harm = new Array(128)
      .fill(0)
      .map((_, i) => (i % 4 === 2 ? 69 : 0));

    return [
      {
        id: "rallyx-escape",
        title: "迷魂車大逃亡・街機經典風",
        style: "rallyx",
        stepMs: 146,
        melody: [...rally1A, ...rally1B],
        bass: rally1Bass,
        harmony: rally1Harm,
        percPattern: [1, 2, 3, 2, 1, 2, 3, 2],
      },
      {
        id: "rallyx-neon-swing",
        title: "新迷魂車・霓虹甩尾巡迴",
        style: "rallyx",
        stepMs: 144,
        melody: [...rally2A, ...rally2B],
        bass: rally2Bass,
        harmony: rally2Harm,
        percPattern: [1, 0, 3, 2, 1, 2, 3, 2],
      },
      {
        id: "grand-prix-turbo",
        title: "極速茶杯大獎賽",
        style: "racing",
        stepMs: 142,
        melody: [...gpA, ...gpB],
        bass: gpBass,
        harmony: gpHarm,
        percPattern: [1, 2, 3, 2, 1, 2, 3, 2],
      },
      {
        id: "rallyx-smokescreen",
        title: "迷魂賽道・煙幕大追逐",
        style: "rallyx",
        stepMs: 138,
        melody: [...rally3A, ...rally3B],
        bass: rally3Bass,
        harmony: rally3Harm,
        percPattern: [1, 2, 3, 2, 1, 1, 3, 2],
      },
      {
        id: "highway-drift",
        title: "復古公路甩尾狂飆",
        style: "jazz",
        stepMs: 146,
        melody: [...driftA, ...driftB],
        bass: driftBass,
        harmony: driftHarm,
        percPattern: [1, 2, 3, 2, 1, 1, 3, 2],
      },
      {
        id: "midnight-sprint",
        title: "午夜賽道極速衝刺",
        style: "racing",
        stepMs: 138,
        melody: [...sprintA, ...sprintB],
        bass: sprintBass,
        harmony: sprintHarm,
        percPattern: [1, 2, 3, 2, 1, 2, 3, 3],
      },
    ];
  }

  _buildKitchenPlaylist() {
    // -----------------------------------------------------------------------
    // Kitchen Track 1: 早安廚房進行曲 (Bouncy Overcooked-style Bistro Ragtime!)
    // -----------------------------------------------------------------------
    const bistroA = [
      72, 76, 79, 84, 0,  79, 76, 79,
      81, 79, 77, 76, 74, 0,  71, 0,
      74, 77, 79, 83, 0,  79, 77, 74,
      76, 79, 84, 81, 79, 0,  72, 0,
      72, 76, 79, 84, 88, 0,  86, 84,
      81, 0,  84, 81, 79, 0,  76, 0,
      74, 77, 81, 79, 77, 74, 71, 74,
      72, 0,  76, 0,  72, 0,  0,  0,
    ];
    const bistroB = [
      81, 0,  84, 81, 77, 0,  81, 77,
      79, 0,  84, 79, 76, 0,  79, 76,
      74, 76, 77, 79, 81, 79, 77, 74,
      76, 79, 84, 83, 81, 0,  79, 0,
      84, 83, 81, 79, 77, 79, 81, 84,
      79, 77, 76, 74, 72, 74, 76, 79,
      77, 81, 79, 74, 76, 79, 74, 71,
      72, 0,  79, 0,  84, 0,  0,  0,
    ];
    const bistroBass = [];
    const bistroRoots = [
      48, 55, 48, 55, 53, 57, 43, 50,
      43, 50, 43, 50, 48, 55, 48, 52,
      48, 55, 48, 52, 53, 57, 48, 52,
      50, 53, 43, 47, 48, 55, 48, 43,
      53, 60, 53, 57, 48, 55, 48, 52,
      50, 57, 43, 50, 48, 55, 43, 50,
      48, 52, 53, 57, 48, 55, 48, 52,
      53, 50, 48, 43, 48, 55, 48, 43,
    ];
    for (const r of bistroRoots) bistroBass.push(r, 0);
    const bistroHarm = new Array(128)
      .fill(0)
      .map((_, i) => (i % 4 === 2 ? (i < 64 ? 64 : 69) : 0));

    // -----------------------------------------------------------------------
    // Kitchen Track 2: 瘋狂切菜波卡舞 (Frantic Cartoon Kitchen Polka!)
    // -----------------------------------------------------------------------
    const chopA = [
      79, 76, 79, 84, 0,  81, 79, 76,
      74, 77, 79, 77, 76, 0,  72, 0,
      77, 74, 77, 81, 0,  79, 77, 74,
      76, 79, 81, 79, 74, 0,  71, 0,
      79, 81, 84, 86, 84, 0,  81, 79,
      77, 79, 81, 84, 81, 0,  79, 0,
      76, 79, 84, 81, 79, 76, 74, 71,
      72, 0,  76, 0,  72, 0,  0,  0,
    ];
    const chopB = [
      84, 0,  83, 81, 79, 0,  76, 79,
      81, 84, 81, 77, 79, 0,  76, 0,
      74, 77, 81, 77, 76, 79, 84, 79,
      77, 79, 81, 83, 84, 0,  79, 0,
      88, 0,  86, 84, 81, 0,  84, 81,
      79, 0,  81, 79, 76, 0,  79, 76,
      74, 76, 79, 81, 79, 76, 74, 71,
      72, 0,  79, 0,  72, 0,  0,  0,
    ];
    const chopBass = [];
    const chopRoots = [
      48, 55, 48, 55, 50, 55, 48, 52,
      53, 57, 50, 55, 48, 52, 43, 50,
      48, 55, 48, 52, 53, 57, 48, 55,
      48, 52, 43, 47, 48, 55, 48, 43,
      48, 55, 48, 52, 53, 57, 48, 52,
      50, 57, 48, 55, 53, 57, 48, 55,
      48, 52, 53, 57, 48, 55, 48, 52,
      50, 53, 43, 47, 48, 55, 48, 43,
    ];
    for (const r of chopRoots) chopBass.push(r, 0);
    const chopHarm = new Array(128)
      .fill(0)
      .map((_, i) => (i % 4 === 1 ? 67 : 0));

    return [
      {
        id: "kitchen-bistro",
        title: "早安廚房進行曲",
        style: "accordion",
        stepMs: 168,
        melody: [...bistroA, ...bistroB],
        bass: bistroBass,
        harmony: bistroHarm,
        percPattern: [1, 0, 3, 2, 1, 0, 3, 2],
      },
      {
        id: "kitchen-polka",
        title: "瘋狂切菜波卡舞",
        style: "jazz",
        stepMs: 158,
        melody: [...chopA, ...chopB],
        bass: chopBass,
        harmony: chopHarm,
        percPattern: [1, 2, 3, 2, 1, 2, 3, 2],
      },
    ];
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? 0.72 : 0;
      this.masterGain.connect(this.ctx.destination);

      // Warm vintage radio/phonograph low-pass filter on music
      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = "lowpass";
      this.musicFilter.frequency.value = 2500;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.25;
      this.musicGain.connect(this.musicFilter);
      this.musicFilter.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.68;
      this.sfxGain.connect(this.masterGain);

      // Generate short white noise buffer for vintage brush snare & crash
      const bufSize = Math.floor(this.ctx.sampleRate * 0.25);
      this._noiseBuffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = this._noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }

    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  unlock() {
    this._ensureContext();
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.enabled ? 0.72 : 0,
        this.ctx.currentTime,
        0.03
      );
    }
  }

  setTempoMultiplier(mult) {
    this._tempoMultiplier = Math.max(0.8, Math.min(1.45, mult));
  }

  getCurrentTrack() {
    return this.tracks[this._trackIndex];
  }

  onTrackChange(cb) {
    this._trackChangeListeners.add(cb);
    return () => this._trackChangeListeners.delete(cb);
  }

  _notifyTrackChange() {
    const track = this.getCurrentTrack();
    for (const cb of this._trackChangeListeners) {
      cb(track, this._trackIndex);
    }
  }

  nextTrack() {
    this._trackIndex = (this._trackIndex + 1) % this.tracks.length;
    this._musicStep = 0;
    this._notifyTrackChange();
    return this.getCurrentTrack();
  }

  _midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  startGarbageTruckMusic(advanceTrack = false) {
    this.startMusic("garbage-truck", advanceTrack);
  }

  startRacingMusic(advanceTrack = false) {
    this.startMusic("racing", advanceTrack);
  }

  startKitchenMusic(advanceTrack = false) {
    this.startMusic("kitchen", advanceTrack);
  }

  startMusic(playlistName = "garbage-truck", advanceTrack = false) {
    if (!this._ensureContext()) return;
    if (this._playlistName !== playlistName && this.playlists[playlistName]) {
      this.stopMusic();
      this._playlistName = playlistName;
      this.tracks = this.playlists[playlistName];
      this._trackIndex = 0;
    }
    if (advanceTrack) {
      this._trackIndex = (this._trackIndex + 1) % this.tracks.length;
    }
    if (this._musicPlaying) return;
    this._musicPlaying = true;
    this._musicStep = 0;
    this._notifyTrackChange();

    const tick = () => {
      if (!this._musicPlaying) return;
      const track = this.tracks[this._trackIndex];

      if (this.enabled && this.ctx && this.ctx.state === "running") {
        const now = this.ctx.currentTime;
        const idx = this._musicStep % track.melody.length;
        const melNote = track.melody[idx];
        const bassNote = track.bass[idx];
        const harmNote = track.harmony[idx];
        const perc = track.percPattern[idx % track.percPattern.length];

        if (melNote > 0) {
          this._playLeadTone(this._midiToFreq(melNote), now, 0.21, track.style);
        }
        if (harmNote > 0) {
          this._playHarmonyTone(this._midiToFreq(harmNote), now, 0.16);
        }
        if (bassNote > 0) {
          this._playRagtimeBass(this._midiToFreq(bassNote), now, 0.22);
        }
        if (perc > 0) {
          this._playPercussion(perc, now);
        }
      }

      this._musicStep++;
      // Automatically rotate to the next track after completing a full 128-step song!
      if (this._musicStep >= track.melody.length) {
        this._trackIndex = (this._trackIndex + 1) % this.tracks.length;
        this._musicStep = 0;
        this._notifyTrackChange();
      }

      const activeTrack = this.tracks[this._trackIndex];
      const stepMs = activeTrack.stepMs / this._tempoMultiplier;
      this._musicTimer = setTimeout(tick, stepMs);
    };

    tick();
  }

  stopMusic() {
    this._musicPlaying = false;
    if (this._musicTimer) {
      clearTimeout(this._musicTimer);
      this._musicTimer = null;
    }
  }

  _playLeadTone(freq, startTime, duration, style = "musicbox") {
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const overtoneGain = this.ctx.createGain();

    if (style === "rallyx") {
      // Iconic bright staccato retro Namco Rally-X (迷魂車) arcade pulse + triangle lead!
      osc.type = "square";
      osc.frequency.setValueAtTime(freq, startTime);
      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(freq * 2.0, startTime);
      overtoneGain.gain.value = 0.24;
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(0.18, startTime + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration * 0.72);
    } else if (style === "racing") {
      // Punchy retro arcade racing brass/FM lead!
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, startTime);
      osc2.type = "square";
      osc2.frequency.setValueAtTime(freq * 1.005, startTime);
      overtoneGain.gain.value = 0.28;
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(0.22, startTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration * 0.92);
    } else if (style === "jazz") {
      // Warm vintage 1930s muted brass / clarinet timbre
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, startTime);
      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(freq * 1.004, startTime);
      overtoneGain.gain.value = 0.35;
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(0.22, startTime + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    } else if (style === "accordion") {
      // Bright nostalgic Taiwanese street accordion / reed timbre
      osc.type = "square";
      osc.frequency.setValueAtTime(freq, startTime);
      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(freq * 0.996, startTime);
      overtoneGain.gain.value = 0.45;
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(0.16, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration * 1.1);
    } else if (style === "celesta") {
      // Sparkling bell-like music box for Maiden's Prayer
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, startTime);
      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(freq * 2.002, startTime);
      overtoneGain.gain.value = 0.28;
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(0.32, startTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration * 1.15);
    } else {
      // Classic Taiwan garbage truck music-box loudspeaker
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, startTime);
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(freq * 2.003, startTime);
      overtoneGain.gain.value = 0.22;
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(0.3, startTime + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    }

    osc.connect(gain);
    osc2.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(this.musicGain);

    osc.start(startTime);
    osc2.start(startTime);
    osc.stop(startTime + duration + 0.04);
    osc2.stop(startTime + duration + 0.04);
  }

  _playHarmonyTone(freq, startTime, duration) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(0.11, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  _playRagtimeBass(freq, startTime, duration) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(0.28, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  _playPercussion(kind, startTime) {
    if (kind === 1) {
      // Soft cartoon kick drum
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(115, startTime);
      osc.frequency.exponentialRampToValueAtTime(48, startTime + 0.07);
      g.gain.setValueAtTime(0.16, startTime);
      g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.08);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(startTime);
      osc.stop(startTime + 0.09);
    } else if (kind === 2 && this._noiseBuffer) {
      // Vintage jazz brushed hi-hat / snare swish
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 3200;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.075, startTime);
      g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.045);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      src.start(startTime);
      src.stop(startTime + 0.05);
    } else if (kind === 3) {
      // 1930s cartoon woodblock pop!
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(920, startTime);
      osc.frequency.exponentialRampToValueAtTime(640, startTime + 0.035);
      g.gain.setValueAtTime(0.11, startTime);
      g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.045);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(startTime);
      osc.stop(startTime + 0.05);
    }
  }

  /* ========================== CARTOON FOLEY SFX ========================== */

  playClick() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(580, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.055);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playThrow(power = 0.5) {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    const base = 320 + power * 120;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 2.1, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(base * 1.4, now + 0.24);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.26, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  playTruckHit(combo = 1, isPerfect = false) {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;

    const thump = this.ctx.createOscillator();
    const thumpGain = this.ctx.createGain();
    thump.type = "sine";
    thump.frequency.setValueAtTime(165, now);
    thump.frequency.exponentialRampToValueAtTime(65, now + 0.09);
    thumpGain.gain.setValueAtTime(0.32, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    thump.connect(thumpGain);
    thumpGain.connect(this.sfxGain);
    thump.start(now);
    thump.stop(now + 0.11);

    const semitoneBoost = Math.min(12, (combo - 1) * 2);
    const rootMidi = 72 + semitoneBoost;
    const notes = isPerfect
      ? [rootMidi, rootMidi + 4, rootMidi + 7, rootMidi + 12]
      : [rootMidi, rootMidi + 7];

    notes.forEach((midi, i) => {
      const t = now + 0.03 + i * 0.05;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(this._midiToFreq(midi), t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(isPerfect ? 0.3 : 0.24, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  playPedestrianHit() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;

    const bonk = this.ctx.createOscillator();
    const bonkGain = this.ctx.createGain();
    bonk.type = "sawtooth";
    bonk.frequency.setValueAtTime(240, now);
    bonk.frequency.exponentialRampToValueAtTime(75, now + 0.12);
    bonkGain.gain.setValueAtTime(0.32, now);
    bonkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    bonk.connect(bonkGain);
    bonkGain.connect(this.sfxGain);
    bonk.start(now);
    bonk.stop(now + 0.15);

    const whistle = this.ctx.createOscillator();
    const wGain = this.ctx.createGain();
    whistle.type = "triangle";
    whistle.frequency.setValueAtTime(760, now + 0.05);
    whistle.frequency.exponentialRampToValueAtTime(210, now + 0.36);
    wGain.gain.setValueAtTime(0.001, now + 0.05);
    wGain.gain.linearRampToValueAtTime(0.28, now + 0.08);
    wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    whistle.connect(wGain);
    wGain.connect(this.sfxGain);
    whistle.start(now + 0.05);
    whistle.stop(now + 0.4);
  }

  /**
   * 1930s Vintage Double "HONK-HONK!" (叭叭！) warning when oncoming car enters a lane!
   */
  playCarHorn() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const honks = [0, 0.14];
    for (const offset of honks) {
      const t = now + offset;
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc1.type = "sawtooth";
      osc2.type = "sawtooth";
      // Classic vintage dual-tone taxi horn interval
      osc1.frequency.setValueAtTime(392, t);
      osc2.frequency.setValueAtTime(494, t);

      filter.type = "bandpass";
      filter.frequency.value = 1100;
      filter.Q.value = 1.6;

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.015);
      gain.gain.setValueAtTime(0.2, t + 0.075);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);

      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + 0.12);
      osc2.stop(t + 0.12);
    }
  }

  /**
   * Slapstick cartoon collision crunch + spring boing when player hits an oncoming car!
   */
  playCarCrash() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;

    if (this._noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 1400;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.42, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.24);
    }

    // Cartoon spring boing
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(140, now + 0.04);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.34);
    g.gain.setValueAtTime(0.32, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now + 0.04);
    osc.stop(now + 0.38);
  }

  /**
   * Snappy whoosh + sparkle chime when narrowly dodging an oncoming car!
   */
  playNearMiss() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const notes = [880, 1175];
    notes.forEach((freq, i) => {
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  /**
   * Cheeky cartoon pitch-up toss when a pedestrian hurls trash at the player!
   */
  playPedestrianThrow() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.22);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  /**
   * Squishy cartoon splat + comical wobble when hit by pedestrian-thrown trash!
   */
  playJunkHit() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;

    if (this._noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 850;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.34, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.18);
    }

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(340, now + 0.02);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.24);
    g.gain.setValueAtTime(0.24, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now + 0.02);
    osc.stop(now + 0.28);
  }

  /**
   * Crisp vintage brass stinger when a new interference stage unlocks!
   */
  playPhaseAlert() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const seq = [
      { f: 523.25, t: 0, d: 0.09 },
      { f: 659.25, t: 0.1, d: 0.09 },
      { f: 783.99, t: 0.2, d: 0.22 },
    ];
    for (const n of seq) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(n.f, now + n.t);
      g.gain.setValueAtTime(0.001, now + n.t);
      g.gain.linearRampToValueAtTime(0.24, now + n.t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.02);
    }
  }

  /**
   * Crisp mid-air projectile smash + combo arcade pop for Windshield Wipeout!
   */
  playSmashHit(combo = 1) {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;

    if (this._noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 2100;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.09);
    }

    const boost = Math.min(12, (combo - 1) * 2);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(this._midiToFreq(72 + boost), now);
    osc.frequency.exponentialRampToValueAtTime(this._midiToFreq(79 + boost), now + 0.09);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  /**
   * Wet cartoon splat on windshield (egg / water / ink / red balloon)
   */
  playSplat(kind = "water", heavy = false) {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;

    if (this._noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = kind === "water" ? 1900 : kind === "ink" ? 750 : 1250;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(heavy ? 0.36 : 0.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.19 : 0.11));
      src.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.21);
    }

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    const startF = kind === "egg" ? 290 : kind === "ink" ? 175 : 380;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(startF * 0.38, now + 0.14);
    g.gain.setValueAtTime(heavy ? 0.3 : 0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /**
   * Cute rate-limited rubber squeegee wipe sound while scrubbing the windshield!
   */
  playWipeSqueak(intensity = 0.5) {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    if (now - this._lastWipeSfxTime < 0.11) return;
    this._lastWipeSfxTime = now;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    const base = 760 + Math.random() * 240 + intensity * 260;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.28, now + 0.055);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.085, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  /**
   * Racing engine rev sound when starting a windshield race!
   */
  playEngineRev() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(78, now);
    osc.frequency.exponentialRampToValueAtTime(195, now + 0.28);
    osc.frequency.exponentialRampToValueAtTime(125, now + 0.45);
    filter.type = "lowpass";
    filter.frequency.value = 650;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  /**
   * Electric rising zap when player shoots the storm cloud to build rain energy!
   * Accepts normalized ratio (0..1) for smooth pitch progression across 50 hits.
   */
  playCloudCharge(progress = 0.2) {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    const norm = Math.max(0, Math.min(1, progress));
    const base = 360 + norm * 520;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.38, now + 0.09);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /**
   * Cartoon thunderclap + refreshing rain cascade when storm cloud triggers rain!
   */
  playRainTrigger() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;

    if (this._noiseBuffer) {
      // Thunder rumble
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(520, now);
      filter.frequency.exponentialRampToValueAtTime(140, now + 0.24);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.45, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.25);
    }

    // Sparkling rain chime arpeggio
    const notes = [659.25, 783.99, 987.77, 1318.5];
    notes.forEach((f, i) => {
      const t = now + 0.08 + i * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /**
   * Metallic cartoon clank when shooting a rival car!
   */
  playCarDamage() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.08);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /**
   * Big 1930s Cuphead comic explosion when a rival car is destroyed!
   */
  playCarExplode() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;

    if (this._noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(1200, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.24);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.52, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.25);
    }

    // Deep cartoon boom + celebratory ding
    const boom = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    boom.type = "sawtooth";
    boom.frequency.setValueAtTime(140, now);
    boom.frequency.exponentialRampToValueAtTime(36, now + 0.34);
    bg.gain.setValueAtTime(0.38, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    boom.connect(bg);
    bg.connect(this.sfxGain);
    boom.start(now);
    boom.stop(now + 0.38);

    const ding = this.ctx.createOscillator();
    const dg = this.ctx.createGain();
    ding.type = "triangle";
    ding.frequency.setValueAtTime(880, now + 0.12);
    ding.frequency.exponentialRampToValueAtTime(1174.66, now + 0.26);
    dg.gain.setValueAtTime(0.001, now + 0.12);
    dg.gain.linearRampToValueAtTime(0.24, now + 0.14);
    dg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    ding.connect(dg);
    dg.connect(this.sfxGain);
    ding.start(now + 0.12);
    ding.stop(now + 0.36);
  }

  /**
   * Joyful Grand Prix Victory fanfare when all 10 rival cars are destroyed!
   */
  playVictoryFanfare() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const notes = [
      { m: 72, t: 0, d: 0.12 },
      { m: 76, t: 0.12, d: 0.12 },
      { m: 79, t: 0.24, d: 0.12 },
      { m: 84, t: 0.38, d: 0.24 },
      { m: 79, t: 0.64, d: 0.12 },
      { m: 84, t: 0.78, d: 0.45 },
    ];
    for (const n of notes) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(this._midiToFreq(n.m), now + n.t);
      g.gain.setValueAtTime(0.001, now + n.t);
      g.gain.linearRampToValueAtTime(0.3, now + n.t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.02);
    }
  }

  /**
   * Deep heavy gravel-truck air horn + alarm when the Giant Boss enters!
   */
  playBossSiren() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    // Deep menacing double diesel truck air horn
    for (const off of [0, 0.34]) {
      const t = now + off;
      const o1 = this.ctx.createOscillator();
      const o2 = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      o1.type = "sawtooth";
      o2.type = "sawtooth";
      o1.frequency.setValueAtTime(116.54, t); // Bb2
      o2.frequency.setValueAtTime(146.83, t); // D3
      filt.type = "lowpass";
      filt.frequency.value = 720;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.32, t + 0.03);
      g.gain.setValueAtTime(0.28, t + 0.22);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o1.connect(filt);
      o2.connect(filt);
      filt.connect(g);
      g.connect(this.sfxGain);
      o1.start(t);
      o2.start(t);
      o1.stop(t + 0.32);
      o2.stop(t + 0.32);
    }
  }

  /**
   * Comical cartoon "PTOOEY!" spit-launch SFX when Giant Gravel Truck hurls a Giant Betel Nut!
   */
  playBetelSpit() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;

    if (this._noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1600, now);
      filter.frequency.exponentialRampToValueAtTime(520, now + 0.16);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.38, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.18);
    }

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(170, now + 0.22);
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  /**
   * Joyful retro arcade power-up jingle when collecting a Rapid-Fire Speed-Up item!
   */
  playPowerUp() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const notes = [659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((f, i) => {
      const t = now + i * 0.048;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  /**
   * Kitchen SFX: Crisp wooden knife chop on cutting board!
   */
  playChop() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.055);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  /**
   * Kitchen SFX: Sizzle pop when dropping ingredient into pan/fryer/oven/braiser!
   */
  playSizzle() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    if (this._noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 2600;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.17);
    }
  }

  /**
   * Kitchen SFX: Cheerful kitchen timer DING when cooking finishes!
   */
  playCookDone() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const notes = [1046.5, 1318.51];
    notes.forEach((f, i) => {
      const t = now + i * 0.06;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.27);
    });
  }

  /**
   * Kitchen SFX: Restaurant service bell + triumphant chime (brighter when in-order!).
   */
  playServeSuccess(inOrder = true) {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const notes = inOrder ? [783.99, 987.77, 1174.66, 1567.98] : [659.25, 783.99];
    notes.forEach((f, i) => {
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(inOrder ? 0.28 : 0.2, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  /**
   * Kitchen SFX: Cute pop when catching a thrown ingredient!
   */
  playCatch() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.075);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playRoadMiss() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.13);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playStartFanfare() {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const fanfare = [
      { m: 60, t: 0, d: 0.1 },
      { m: 64, t: 0.1, d: 0.1 },
      { m: 67, t: 0.2, d: 0.1 },
      { m: 72, t: 0.31, d: 0.32 },
    ];
    for (const n of fanfare) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 1600;
      osc.frequency.setValueAtTime(this._midiToFreq(n.m), now + n.t);
      gain.gain.setValueAtTime(0.001, now + n.t);
      gain.gain.linearRampToValueAtTime(0.22, now + n.t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.02);
    }
  }

  playGameOver(isGood = true) {
    if (!this.enabled || !this._ensureContext()) return;
    const now = this.ctx.currentTime;
    const seq = isGood
      ? [
          { m: 67, t: 0, d: 0.12 },
          { m: 72, t: 0.13, d: 0.12 },
          { m: 76, t: 0.26, d: 0.14 },
          { m: 79, t: 0.42, d: 0.38 },
        ]
      : [
          { m: 65, t: 0, d: 0.2 },
          { m: 64, t: 0.22, d: 0.2 },
          { m: 63, t: 0.44, d: 0.2 },
          { m: 62, t: 0.66, d: 0.45 },
        ];
    for (const n of seq) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(this._midiToFreq(n.m), now + n.t);
      gain.gain.setValueAtTime(0.001, now + n.t);
      gain.gain.linearRampToValueAtTime(0.26, now + n.t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.02);
    }
  }
}
