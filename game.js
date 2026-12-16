// ===== Rogue Tower =====
// Icy Tower-stil vertikalni climber u pixel-art tornju: gradis brzinu trcanjem pa skaces sto vise
// mozes i odbijas se od zidova. Svakih 500 m je novi biom s bossom na kraju i trgovcem iza njega;
// svaki pad je konacan (roguelike). Grafika je u art.js i biomes.js, cudovista u enemies.js,
// bossevi i arene u bosses.js, zvuk u audio.js.

// ===== CANVAS =====
// Igra se crta u mali "pixel" buffer (VW x VH) pa se bez zagladivanja povecava na ekran.
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const buf = document.createElement("canvas");
let g = buf.getContext("2d");        // let: cudovista koja napadaju crtaju se kratko u zaseban sloj (crveni obrub)

const TOWER_W = 320;           // sirina tornja u pikselima (20 plocica)
const WALL = 16;               // debljina zida (1 plocica)
const INNER_L = WALL, INNER_R = TOWER_W - WALL;

let VW = 336, VH = 240, SCALE = 1, OX = 0;
let vignette = null;
let camera = null;

function resize() {
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.round(window.innerWidth * dpr), ch = Math.round(window.innerHeight * dpr);
    canvas.width = cw;
    canvas.height = ch;
    canvas.style.width = window.innerWidth + "px";
    canvas.style.height = window.innerHeight + "px";
    let s = Math.min(cw / (TOWER_W + 16), ch / 230);
    s = s >= 2 ? Math.floor(s) : Math.max(1, s);
    SCALE = s;
    const oldVH = VH;
    VW = Math.ceil(cw / s);
    VH = Math.ceil(ch / s);
    // donji rub ekrana (granica pada) ostaje na istom mjestu u svijetu
    if (camera) camera.top += oldVH - VH;
    buf.width = VW;
    buf.height = VH;
    OX = Math.floor((VW - TOWER_W) / 2);
    vignette = buildVignette(VW, VH);
}

function buildVignette(w, h) {
    const { c, g: vg } = makeCanvas(w, h);
    const grd = vg.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    grd.addColorStop(0, "rgba(0,0,0,0)");
    grd.addColorStop(1, "rgba(0,0,8,0.55)");
    vg.fillStyle = grd;
    vg.fillRect(0, 0, w, h);
    return c;
}

window.addEventListener("resize", resize);
resize();

// Ako se audio.js iz bilo kojeg razloga ne ucita, igra radi dalje bez zvuka.
if (typeof Sound === "undefined") {
    window.Sound = { init() {}, play() {}, setTheme() {}, duck() {}, setMuted() {}, isMuted: () => true, restartTheme() {} };
}

// pixel-art srca za HUD (puna i prazna)
const HEART_ROWS = [".kk...kk.", "krrk.krrk", "krWrkrrrk", "krrrrrrrk", ".krrrrrk.", "..krrrk..", "...krk...", "....k...."];
const HEART_FULL = spriteFromStrings(HEART_ROWS, { k: "#2a0a0e", r: "#e8303a", W: "#ffb0b0" });
const HEART_EMPTY = spriteFromStrings(HEART_ROWS, { k: "#2a0a0e", r: "#3a2a30", W: "#5a4a50" });
document.documentElement.style.setProperty("--heart-full", "url(" + HEART_FULL.toDataURL() + ")");
document.documentElement.style.setProperty("--heart-empty", "url(" + HEART_EMPTY.toDataURL() + ")");

// ===== STATICNE TEKSTURE =====
// Svakih 500 m novi biom (biomes.js). Dvorac i rusevine crtaju se ovdje (cigla iz art.js),
// vulkan, oblaci i svemir u biomes.js.
function zoneLevel(z) { return zoneBiome(z).key === "ruins" ? 1 : 0; }      // 0 = dvorac, 1 = rusevine
function zoneRuin(l) { return l ? 0.6 : 0; }
function zoneDark(z) {
    const l = zoneLoop(z);
    return zoneBiome(z).key === "ruins" ? Math.min(0.55, 0.3 + 0.08 * l) : Math.min(0.35, 0.1 * l);
}
const zoneTexCache = {};
function zoneTex(z) {
    const zl = zoneLevel(z);
    if (!zoneTexCache[zl]) {
        const ruin = zoneRuin(zl);
        const pl = ruinSprite(buildPillarTexture(), ruin, mulberry32(77 + zl));
        zoneTexCache[zl] = { brick: buildBrickTexture(ruin), pillarL: pl, pillarR: flipCanvas(pl) };
    }
    return zoneTexCache[zl];
}
zoneTex(0);
const ZONE_BEAM = buildZoneBeam(TOWER_W - 2 * WALL);
const GLOW_PINK =buildGlow(30, "255,60,210", 5);
const GLOW_GOLD = buildGlow(6, "255,220,120", 3);
const GLOW_CANDLE = buildGlow(26, "255,170,80", 5);
const GLOW_SMALL = buildGlow(14, "255,190,110", 4);
const GLOW_GREEN = buildGlow(18, "80,255,150", 4);
const GLOW_PURPLE = buildGlow(14, "190,110,255", 4);
const SCONCE_SINGLE = buildSconce("single");
const SCONCE_TRIPLE = buildSconce("triple");
const COBWEB_L = buildCobweb(16, false), COBWEB_R = buildCobweb(16, true);
const COBWEB_SL = buildCobweb(11, false), COBWEB_SR = buildCobweb(11, true);

// ===== PERZISTENCIJA: pamti se samo rekordna visina =====
// Svaki pad je konacan - sve nadogradnje nestaju i igra krece ispocetka.
let bestHeightM = 0;

function loadMeta() {
    try { bestHeightM = parseFloat(localStorage.getItem("roguetower_best_height")) || 0; } catch (e) { bestHeightM = 0; }
    // stari trajni napredak (Essence i trajne nadogradnje) vise ne postoji
    try { localStorage.removeItem("roguetower_essence"); localStorage.removeItem("roguetower_upgrades"); } catch (e) {}
}

function saveMeta() {
    try { localStorage.setItem("roguetower_best_height", String(bestHeightM)); } catch (e) {}
}

loadMeta();

// ===== TUNABLES (sve u "pixel" jedinicama) =====
const GRAVITY = 950;
const FALL_GRAVITY_MUL = 1.3;   // nakon vrha skoka lik pada brze nego sto se dize - skok je "cvrsci"
const JUMP_V = 330;
const JUMP_SPEED_BONUS = 0.55;    // zalet dodaje snagu skoku
const MAX_FALL = 520;
const MOVE_ACCEL = 700;
const MOVE_DECEL = 900;
const AIR_CONTROL = 0.75;
const MAX_SPEED_BASE = 85;
const MAX_SPEED_RUN = 165;
const RUN_BUILD_TIME_BASE = 1.0;
const WALL_BOUNCE = 0.72;         // koliko brzine ostaje nakon odbijanja od zida
const WALL_BOUNCE_LIFT = 45;      // mali dodatni potisak prema gore pri odbijanju u skoku
const WALL_JUMP_V = 360;
const WALL_JUMP_PUSH = 150;
const WALL_SLIDE_MAX = 55;
const WALL_COYOTE = 0.14;
const BOOST_MIN_SPEED = 110;      // iznad ove brzine trcanja po tlu puni se boost
const BOOST_CHARGE_TIME = 0.7;   // s trcanja do punog boosta
const BOOST_JUMP_MUL = 1.35;      // koliko je jaci skok s punim boostom
const MAX_WALL_JUMPS = 2;        // najvise skokova od zida prije nego sto opet stanes na platformu
const COYOTE = 0.08;
const JUMP_BUFFER = 0.13;
const PLAYER_W = 10, PLAYER_H = 14;
const PIXELS_PER_METER = 14;
const CRUMBLE_DELAY = 0.45;
const BG_PARALLAX = 0.6;
const CHUNK_H = 160;

// ===== BIOMI, BOSSEVI I TRGOVINA =====
const BIOME_M = 500;              // svakih koliko metara je novi biom (na kraju je boss, pa trgovac)
const MAX_HP = 3;                 // srca na pocetku pokusaja
const INVULN_TIME = 1.2;          // s neranjivosti nakon udarca
const GLIDE_FALL = 60;            // px/s - najveca brzina padanja dok Kapetan Skoro lebdi na plastu
const ZONE_GAP = 112;           // koliko iznad poda trgovine pocinje nova (razrusena) zona
// x-podrucje (u koordinatama tornja) gdje stoje prodavac i kola - ulazak otvara trgovinu
const SHOP_ZONE_X0 = 138, SHOP_ZONE_X1 = 228;
// Nadogradnje iz trgovine (traju do pada). Trgovac nudi 3 kartice, bira se jedna.
// Svaka kartica ima rijetkost koja odreduje jacinu efekta. Odabir je besplatan.
const RARITIES = {
    common:   { name: "Common",   color: "#c3c7d0", weight: 50 },
    uncommon: { name: "Uncommon", color: "#4ade80", weight: 30 },
    rare:     { name: "Rare",     color: "#4aa8ff", weight: 15 },
    epic:     { name: "Epic",     color: "#c46bff", weight: 5 }
};
const RARITY_ORDER = ["common", "uncommon", "rare", "epic"];
const pct = v => Math.round(v * 100) + "%";
const UPGRADES_RUN = {
    feather:    { name: "Feather",          tiers: { common: 0.92, uncommon: 0.87, rare: 0.8, epic: 0.72 },
                  desc: v => "Gravity -" + pct(1 - v) + ". Float longer in the air." },
    adrenaline: { name: "Adrenaline",       tiers: { common: 1.04, uncommon: 1.07, rare: 1.11, epic: 1.16 },
                  desc: v => "Jumps and running speed +" + pct(v - 1) + "." },
    secondwind: { name: "Second Wind",      tiers: { uncommon: 1, rare: 2, epic: 3 },
                  desc: v => "Cheat death " + v + " more time" + (v > 1 ? "s" : "") + " (a fall or losing all hearts)." },
    climber:    { name: "Climber's Gloves", tiers: { common: 1, uncommon: 2, rare: 3, epic: 5 },
                  desc: v => "Grip a wall and jump off the SAME wall again - " + v + " extra time" + (v > 1 ? "s" : "") + " before you land." },
    boots:      { name: "Boost Boots",      tiers: { common: 0.85, uncommon: 0.75, rare: 0.65, epic: 0.5 },
                  desc: v => "Boost charges " + pct(1 - v) + " faster" + (v <= 0.65 ? " and super jumps go higher." : ".") },
    hook:       { name: "Grappling Hook",   tiers: { common: { cd: 6, range: 120 }, uncommon: { cd: 4.5, range: 140 }, rare: { cd: 3.2, range: 165 }, epic: { cd: 2, range: 195 } },
                  desc: v => "Click to fire at a platform or wall up to " + v.range + " px away and get pulled there. Cooldown " + v.cd + " s." },
    heart:      { name: "Heart Container",  tiers: { common: 1, uncommon: 2, rare: 3, epic: 4 },
                  desc: v => "+1 max heart and heal " + v + " heart" + (v > 1 ? "s" : "") + "." }
};

// ===== GRAPPLING HOOK =====
const HOOK_SPEED = 620;      // px/s - koliko brzo leti kuka
const HOOK_PULL = 430;       // px/s - koliko brzo te povuce
const HOOK_MAX_PULL_T = 0.9; // s - najdulje vucenje

function applyUpgrade(key, rarity) {
    const v = UPGRADES_RUN[key].tiers[rarity];
    const s = run.stats;
    if (key === "feather") s.gravMul *= v;
    else if (key === "adrenaline") s.jumpMul *= v;
    else if (key === "secondwind") run.secondWindCharges += v;
    else if (key === "climber") { run.gloveJumps += v; player.gloveJumpsLeft = run.gloveJumps; }
    else if (key === "boots") { s.boostTime *= v; if (v <= 0.65) s.boostJump += v <= 0.5 ? 0.12 : 0.06; }
    else if (key === "hook") {
        // ponovni odabir zadrzava bolji cooldown i domet
        run.hook = run.hook ? { cd: Math.min(run.hook.cd, v.cd), range: Math.max(run.hook.range, v.range) } : { cd: v.cd, range: v.range };
        player.hookCd = 0;
        canvas.style.cursor = GAME_CURSOR;
    }
    else if (key === "heart") { player.maxHp++; player.hp = Math.min(player.maxHp, player.hp + v); updateHearts(); Sound.play("heal"); }
    run.owned.push({ key, rarity });
}

// ===== STANJE IGRE =====
let state = "menu"; // menu | playing | shop | gameover
let player, platforms, run, particles;
let time = 0;

// ===== ODABRANI LIK (pamti se izmedu igranja) =====
let selectedChar = "ninja";
try { const c = localStorage.getItem("roguetower_char"); if (c && CHARS[c]) selectedChar = c; } catch (e) { }
function curChar() { return CHARS[selectedChar] || CHARS.ninja; }
function curFrames() { return curChar().frames; }
function selectChar(key) {
    if (!CHARS[key]) return;
    selectedChar = key;
    try { localStorage.setItem("roguetower_char", key); } catch (e) { }
}

// gravitacija ovisi i o biomu u kojem je igrac (svemir ima nisku gravitaciju)
function biomeGravity() { return run ? zoneBiome(zoneAtWorldY(player.y)).gravity : 1; }
function effectiveGravity() {
    let gr = GRAVITY * biomeGravity() * (curChar().gravMul || 1);
    if (run) gr *= run.stats.gravMul;
    return gr;
}
function adrenalineMul() { return run ? run.stats.jumpMul : 1; }
function effectiveMaxRunSpeed() { return MAX_SPEED_RUN * adrenalineMul() * (curChar().speedMul || 1) * chaosSpeedMul(); }
function runBuildTime() { return RUN_BUILD_TIME_BASE; }

// ===== NOVI POKUSAJ (run) =====
function resetRun() {
    player = {
        x: TOWER_W / 2 - PLAYER_W / 2,
        y: -PLAYER_H, prevY: -PLAYER_H,
        vx: 0, vy: 0,
        onGround: true, coyote: COYOTE,
        runDir: 0, runTime: 0,
        standingPlatform: null,
        facing: 1,
        touchWall: 0, wallSide: 0, wallTimer: 0, wallSpeed: 0, wallSliding: false,
        wallJumpsLeft: maxWallJumps(), gloveJumpsLeft: 0, lastWallJumpSide: 0, lastBounceSide: 0,
        inShopZone: false,
        boostCharge: 0, boostReady: false, boostTrail: 0, trail: [],
        hook: null, hookCd: 0,
        hp: curChar().hp || MAX_HP, maxHp: curChar().hp || MAX_HP, invuln: 0, slowT: 0,
        throwCd: 0, throwT: 0, gliding: false,
        airJumpUsed: false, dashT: 0, dashCd: 0, dashDir: 1, pounding: false, slowmoT: 0, slowmoCd: 0,
        animT: 0
    };
    camera = { top: -VH + 36 };
    run = {
        maxHeightPx: 0, lastLandedRow: 0,
        stats: { gravMul: 1, jumpMul: 1, boostTime: 1, boostJump: 0 },
        owned: [],
        secondWindCharges: curChar().secondWind || 0,   // Ludi znanstvenik krece s jednim klonom
        gloveJumps: 0,       // Climber's Gloves: skokovi s ISTOG zida po skoku
        hook: null,          // Grappling Hook: { cd, range } kad je kupljen
        lastWasShop: false,
        shopYs: [],         // y (svijet) granica zona (malo iznad mosta s trgovcem)
        zoneShown: 0,
        arenas: [], bossCount: 0, activeArena: null, bossesBeaten: 0,
        rowsIntoBiome: 0, kills: 0,
        points: 0, powers: {}, chaos: {},   // bodovi od ubijenih cudovista i kupljene moci (powers.js)
        highestGeneratedRow: 0,
        lastRowY: 0,
        lastCenterTile: 10
    };
    bgChunks.clear();
    hookRequest = null;
    canvas.style.cursor = "";
    enemies = [];
    foeShots = [];
    pShots = [];
    throwReq = null;
    floatTexts = [];
    powerReq = null;
    resetChaos();
    boss = null;
    hideBossBar();
    shake = 0;
    updateHearts();
    updatePointsHud(false);
    refreshPowerButtons();
    particles = [];
    platforms = [];
    // pod preko cijele sirine tornja - po njemu se moze slobodno trcati
    platforms.push(makePlatform(0, 0, INNER_L, INNER_R - INNER_L, "floor"));
    while (run.lastRowY > camera.top - 300) generateRow();
}

let platSeed = 1;
function makePlatform(row, y, x, width, type) {
    const p = { row, x, y, width, type, crumbleTimer: null, removed: false, dx: 0, squash: 0, shake: 0 };
    // izgled ovisi o biomu (zoni) u kojoj je platforma; most s trgovcem pripada zoni ispod sebe
    const zone = run ? zoneAtWorldY(y) : 0;
    p.zone = zone;
    p.sprite = buildBiomePlatform(type, width, (platSeed++ * 2654435761) >>> 0, zone);
    if (type === "moving") {
        const range = 32 + Math.random() * 40;
        p.minX = Math.max(INNER_L, x - range);
        p.maxX = Math.min(INNER_R - width, x + range);
        p.vx = (Math.random() < 0.5 ? -1 : 1) * (30 + Math.random() * 28);
    }
    return p;
}

function difficultyT(row) { return Math.min(1, row / 180); }

function pickPlatformType(row) {
    if (row < 8) return "normal";
    const hazardChance = 0.38 * difficultyT(row) + 0.05;
    const r = Math.random();
    if (r < hazardChance * 0.4) return "crumbling";
    if (r < hazardChance * 0.7) return "moving";
    if (r < hazardChance) return "bouncy";
    return "normal";
}

function generateRow() {
    const row = run.highestGeneratedRow + 1;
    // svakih BIOME_M metara: arena s bossom, a iznad nje most s trgovcem i novi biom (bosses.js)
    const nextBossY = -(run.bossCount + 1) * BIOME_M * PIXELS_PER_METER;
    if (run.lastRowY - 64 <= nextBossY) {
        buildArenaRows(row);
        return;
    }
    const afterShop = run.lastWasShop;
    run.lastWasShop = false;
    const t = difficultyT(row);
    const minW = Math.max(3, Math.round(6 - 3 * t));
    const maxW = Math.max(minW + 1, Math.round(9 - 4 * t));
    let wT = minW + Math.floor(Math.random() * (maxW - minW + 1));
    let cx = run.lastCenterTile + Math.round((Math.random() * 2 - 1) * 7);
    let xT = Math.round(cx - wT / 2);
    xT = Math.max(1, Math.min(19 - wT, xT));
    // prva platforma iznad trgovine ide desno (iznad kola), da ne prekrije neonski znak
    if (afterShop) xT = Math.max(10, Math.min(19 - wT, xT));
    const spacing = afterShop ? 80 : (row > 6 && Math.random() < 0.15 + 0.45 * t ? 64 : 48);
    const y = run.lastRowY - spacing;
    run.lastRowY = y;
    const plat = makePlatform(row, y, xT * TILE, wT * TILE, afterShop ? "normal" : pickPlatformType(row));
    platforms.push(plat);
    run.lastCenterTile = xT + wT / 2;
    run.highestGeneratedRow = row;
    // cudovista (ne neposredno ispod arene)
    run.rowsIntoBiome++;
    if (y - nextBossY > 170) spawnForRow(plat, plat.zone, run.rowsIntoBiome);
}

// ===== POZADINSKE DEKORACIJE (generiraju se po komadima tornja) =====
const bgChunks = new Map();

function genChunk(ci, zl) {
    const rng = mulberry32((ci * 7919 + 104729 + zl * 15485863) >>> 0);
    const ruin = zoneRuin(zl);
    const y0 = ci * CHUNK_H;
    const items = [];
    function place(w, h, pad, xMin, xMax) {
        xMin = xMin === undefined ? INNER_L + 6 : xMin;
        xMax = xMax === undefined ? INNER_R - 6 - w : xMax;
        for (let a = 0; a < 25; a++) {
            const x = irand(rng, xMin, Math.max(xMin, xMax));
            const y = y0 + irand(rng, 4, Math.max(4, CHUNK_H - h - 4));
            const ok = items.every(it => x + w + pad <= it.x || x >= it.x + it.w + pad || y + h + pad <= it.y || y >= it.y + it.h + pad);
            if (ok) return { x, y };
        }
        return null;
    }
    function add(it) { items.push(it); return it; }

    // rusevine: veliki proboji u zidu
    if (ruin > 0) {
        const nBreach = irand(rng, 1, 3);
        for (let i = 0; i < nBreach; i++) {
            const w = irand(rng, 20, 60), h = irand(rng, 16, 42);
            const pos = place(w, h, 6);
            if (pos) add({ kind: "deco", x: pos.x, y: pos.y, w, h, img: buildBreach(rng, w, h) });
        }
    }
    // veliki komadi: prozori i slike
    const nBig = irand(rng, ruin > 0 ? 1 : 2, 3);
    for (let i = 0; i < nBig; i++) {
        if (rng() < 0.32) {
            const [w, h] = pick(rng, [[16, 28], [24, 36], [32, 44], [24, 36]]);
            const pos = place(w + 4, h + 5, 10);
            if (pos) add({ kind: "window", x: pos.x, y: pos.y, w: w + 4, h: h + 5, img: buildWindow(rng, w, h, ruin) });
        } else {
            const [w, h] = pick(rng, [[20, 16], [24, 20], [28, 22], [18, 24], [32, 24], [22, 28], [36, 26]]);
            const r = rng();
            const cond = ruin > 0
                ? (r < 0.05 ? "new" : (r < 0.25 ? "old" : "damaged"))
                : (r < 0.3 ? "new" : (r < 0.65 ? "old" : "damaged"));
            const pos = place(w, h + 8, 10);
            if (pos) {
                const it = add({ kind: "painting", x: pos.x, y: pos.y, w, h: h + 8, img: buildPainting(rng, w, h, cond) });
                if (cond !== "new" && rng() < 0.55 + 0.4 * ruin) {
                    const right = rng() < 0.5;
                    it.web = { img: right ? COBWEB_SR : COBWEB_SL, x: right ? it.x + w - 11 : it.x, y: it.y + 8 };
                }
            }
        }
    }
    // svijece
    const nCandles = irand(rng, ruin > 0 ? 0 : 1, 2);
    for (let i = 0; i < nCandles; i++) {
        const triple = rng() < 0.3;
        const sc = triple ? SCONCE_TRIPLE : SCONCE_SINGLE;
        const pos = place(sc.c.width, sc.c.height, 14);
        // u rusevinama vecina svijeca je ugasena (samo se dimi)
        if (pos) add({ kind: "candle", x: pos.x, y: pos.y, w: sc.c.width, h: sc.c.height, sc, phase: rng() * 10, lit: rng() > 0.6 * ruin });
    }
    // pauci na niti
    const nSpiders = (rng() < 0.45 + 0.35 * ruin ? 1 : 0) + (ruin > 0 && rng() < 0.5 ? 1 : 0);
    for (let i = 0; i < nSpiders; i++) {
        const len = irand(rng, 14, 40);
        const pos = place(7, len + 10, 4);
        if (pos) add({ kind: "spider", x: pos.x, y: pos.y, w: 7, h: len + 10, len, phase: rng() * 10, speed: 0.5 + rng() * 0.7 });
    }
    // paucina u kutovima uz zidove
    const nWebs = (rng() < 0.5 + 0.4 * ruin ? 1 : 0) + (ruin > 0 && rng() < 0.6 ? 1 : 0);
    for (let i = 0; i < nWebs; i++) {
        const right = rng() < 0.5;
        items.push({ kind: "web", x: right ? INNER_R - 16 : INNER_L, y: y0 + irand(rng, 0, CHUNK_H - 16), w: 0, h: 0, img: right ? COBWEB_R : COBWEB_L });
    }
    // pukotine u zidu
    const nCracks = (rng() < 0.5 + 0.5 * ruin ? 1 : 0) + (ruin > 0 ? irand(rng, 1, 2) : 0);
    for (let i = 0; i < nCracks; i++) {
        const w = irand(rng, 6, 12), h = irand(rng, 14, 34);
        const pos = place(w, h, 2);
        if (pos) add({ kind: "deco", x: pos.x, y: pos.y, w, h, img: buildWallCrack(rng, w, h) });
    }
    // mahovina
    const nMoss = irand(rng, 2, 4);
    for (let i = 0; i < nMoss; i++) {
        const nearWall = rng() < 0.4;
        const w = irand(rng, 10, 34), h = irand(rng, 5, 12);
        const pos = nearWall
            ? (rng() < 0.5 ? place(w, h, 2, INNER_L, INNER_L + 3) : place(w, h, 2, INNER_R - w - 3, INNER_R - w))
            : place(w, h, 2);
        if (pos) add({ kind: "deco", x: pos.x, y: pos.y, w, h, img: buildMoss(rng, w, h, ruin) });
    }
    return items;
}

function getChunk(ci, zl) {
    const key = zl + ":" + ci;
    let ch = bgChunks.get(key);
    if (!ch) { ch = genChunk(ci, zl); ch.ci = ci; bgChunks.set(key, ch); }
    return ch;
}

// u kojoj je zoni tocka svijeta (broj trgovina ispod nje)
function zoneAtWorldY(y) {
    let z = 0;
    for (const b of run.shopYs) if (y < b) z++;
    return z;
}

// ===== INPUT =====
const keys = { left: false, right: false, jumpHeld: false, throwHeld: false, rocket: false };
let jumpBufferTimer = 0;
// zahtjev za bacanje oruzja: kratko se pamti ako je oruzje jos na cooldownu
// aim = tocka u svijetu (mis) ili null (baci u smjeru pogleda)
let throwReq = null;
function requestThrow(aim) { throwReq = { t: 0.2, aim: aim || null }; }
const isJumpKey = (k) => k === " " || k === "ArrowUp" || k === "w" || k === "W";
const isThrowKey = (k) => k === "f" || k === "F" || k === "j" || k === "J" || k === "x" || k === "X";

window.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = true;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = true;
    if (isJumpKey(e.key)) {
        if (!e.repeat) jumpBufferTimer = JUMP_BUFFER;
        keys.jumpHeld = true;
        if (state === "playing") e.preventDefault();
    }
    if (isThrowKey(e.key) && state === "playing") {
        if (!e.repeat) requestThrow(null);
        keys.throwHeld = true;
    }
    // moci: Shift = trzaj, dolje = udar o tlo
    if (e.key === "Shift" && !e.repeat) requestPower("dash");
    if ((e.key === "q" || e.key === "Q") && !e.repeat) requestPower("slowmo");
    if (e.key === "e" || e.key === "E") keys.rocket = true;          // kaos: Raketne cizme
    if ((e.key === "ArrowDown" || e.key === "s" || e.key === "S") && !e.repeat) { requestPower("pound"); if (state === "playing") e.preventDefault(); }
});
// ----- zvuk: tipka M ili gumb u kutu ukljucuje/iskljucuje -----
const btnSound = document.getElementById("btnSound");
function refreshSoundBtn() {
    btnSound.textContent = Sound.isMuted() ? "SOUND: OFF" : "SOUND: ON";
    btnSound.classList.toggle("off", Sound.isMuted());
}
function toggleSound() { Sound.init(); Sound.setMuted(!Sound.isMuted()); refreshSoundBtn(); }
btnSound.addEventListener("click", (e) => { e.stopPropagation(); toggleSound(); btnSound.blur(); });
window.addEventListener("keydown", (e) => { if (e.key === "m" || e.key === "M") toggleSound(); });
refreshSoundBtn();
// klik na obicne gumbe u izbornicima
document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("button");
    if (b && b !== btnSound && !b.classList.contains("ucard") && !b.classList.contains("ccard") && !b.classList.contains("tbtn") && b.id !== "btnRetry") Sound.play("click");
});

window.addEventListener("keyup", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = false;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = false;
    if (isJumpKey(e.key)) keys.jumpHeld = false;
    if (isThrowKey(e.key)) keys.throwHeld = false;
    if (e.key === "e" || e.key === "E") keys.rocket = false;
});
window.addEventListener("blur", () => { keys.left = keys.right = keys.jumpHeld = keys.throwHeld = keys.rocket = false; });

function bindTouchButton(el, onDown, onUp) {
    el.addEventListener("touchstart", (e) => { e.preventDefault(); onDown(); }, { passive: false });
    el.addEventListener("touchend", (e) => { e.preventDefault(); onUp && onUp(); }, { passive: false });
    el.addEventListener("mousedown", onDown);
    el.addEventListener("mouseup", () => onUp && onUp());
    el.addEventListener("mouseleave", () => onUp && onUp());
}

bindTouchButton(document.getElementById("btnLeft"), () => keys.left = true, () => keys.left = false);
bindTouchButton(document.getElementById("btnRight"), () => keys.right = true, () => keys.right = false);
bindTouchButton(document.getElementById("btnJump"), () => { jumpBufferTimer = JUMP_BUFFER; keys.jumpHeld = true; }, () => keys.jumpHeld = false);
bindTouchButton(document.getElementById("btnThrow"), () => { requestThrow(null); keys.throwHeld = true; }, () => keys.throwHeld = false);
bindTouchButton(document.getElementById("btnDash"), () => requestPower("dash"));
bindTouchButton(document.getElementById("btnPound"), () => requestPower("pound"));
bindTouchButton(document.getElementById("btnRocket"), () => keys.rocket = true, () => keys.rocket = false);
bindTouchButton(document.getElementById("btnSlow"), () => requestPower("slowmo"));

// ----- mis: lijevi klik = kuka (ako je imas) ili bacanje, desni klik = bacanje prema misu -----
let hookRequest = null;
const mouse = { x: -999, y: -999, inside: false };   // u koordinatama pixel-buffera
function screenToBuffer(e) {
    const dpr = window.devicePixelRatio || 1;
    return { x: e.clientX * dpr / SCALE, y: e.clientY * dpr / SCALE };
}
canvas.addEventListener("pointermove", (e) => {
    const b = screenToBuffer(e);
    mouse.x = b.x; mouse.y = b.y; mouse.inside = true;
});
canvas.addEventListener("pointerleave", () => { mouse.inside = false; });
canvas.addEventListener("pointerdown", (e) => {
    if (state !== "playing" || !run) return;
    const btn = e.button === undefined ? 0 : e.button;
    if (btn !== 0 && btn !== 2) return;
    e.preventDefault();
    const b = screenToBuffer(e);
    mouse.x = b.x; mouse.y = b.y;
    // tocka u svijetu (koordinate tornja)
    const target = { x: b.x - OX, y: b.y + Math.round(camera.top) };
    if (btn === 0 && run.hook) hookRequest = target;
    else requestThrow(target);
});
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

// ===== UI / EKRANI =====
const screens = {
    main: document.getElementById("screen-main"),
    chars: document.getElementById("screen-chars"),
    runshop: document.getElementById("screen-runshop"),
    how: document.getElementById("screen-how"),
    gameover: document.getElementById("screen-gameover")
};
const hud = document.getElementById("hud");
const touchControls = document.getElementById("touchControls");
const hudHeight = document.getElementById("hudHeight");

const hudRelic = document.getElementById("hudRelic");
const comboPop = document.getElementById("comboPop");

function showScreen(name) {
    Object.values(screens).forEach(s => s.classList.remove("show"));
    if (name) screens[name].classList.add("show");
}

function isTouchDevice() {
    return window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
}

function updateMainScreenStats() {
    document.getElementById("bestHeight").textContent = Math.floor(bestHeightM) + " m";
}

function goMainMenu() {
    state = "menu";
    resetRun();
    Sound.setTheme("castle");
    Sound.duck(false);
    hud.hidden = true;
    touchControls.hidden = true;
    updateMainScreenStats();
    showScreen("main");
}

const btnThrow = document.getElementById("btnThrow");
const weaponIcons = {};
// ===== TEST: odabir pocetnog bioma (privremeno, kasnije se mice) =====
let startBiome = 0;
try { startBiome = Math.max(0, Math.min(BIOMES.length - 1, parseInt(localStorage.getItem("roguetower_start_biome")) || 0)); } catch (e) { startBiome = 0; }
function setStartBiome(k) {
    startBiome = k;
    try { localStorage.setItem("roguetower_start_biome", k); } catch (e) { }
    document.querySelectorAll(".biome-pick button").forEach((b, i) => b.classList.toggle("sel", i === k));
}
// izgradi toranj do trgovca ispod bioma k, proglasi ranije bossove pobijedenima i stavi lika na most
function applyStartBiome(k) {
    if (k <= 0) return;
    run.testStart = true;                             // ne racuna se kao rekord
    let guard = 0;
    while (run.arenas.length < k && guard++ < 3000) generateRow();
    run.arenas.forEach(a => { a.state = "won"; a.bridge.sealed = false; });
    run.bossesBeaten = k;
    const br = run.arenas[k - 1].bridge;
    enemies = enemies.filter(e => e.y < br.y - 40);
    platforms = platforms.filter(p => p.y <= br.y + 2);
    player.x = INNER_L + 16; player.y = br.y - PLAYER_H; player.prevY = player.y;
    player.vx = 0; player.vy = 0; player.onGround = true; player.standingPlatform = br;
    camera.top = br.y - VH + 36;
    run.maxHeightPx = -player.y;
    while (run.lastRowY > camera.top - 300) generateRow();
}

function startRun() {
    state = "playing";
    resetRun();
    applyStartBiome(startBiome);
    jumpBufferTimer = 0;
    keys.jumpHeld = keys.throwHeld = false;
    Sound.play("start");
    Sound.restartTheme(startBiome > 0 ? BIOMES[startBiome].music : "castle");
    Sound.duck(false);
    showScreen(null);
    hud.hidden = false;
    touchControls.hidden = !isTouchDevice();
    hudRelic.hidden = true;
    canvas.style.cursor = GAME_CURSOR;                // nisan za bacanje misem
    // dodirni gumb za bacanje prikazuje oruzje odabranog lika
    const wk = curChar().weapon;
    if (!weaponIcons[wk]) weaponIcons[wk] = weaponIconURL(wk);
    btnThrow.style.setProperty("--weapon-icon", "url(" + weaponIcons[wk] + ")");
}

// ===== ODABIR LIKA (prije svakog novog uspona iz glavnog izbornika) =====
const charList = document.getElementById("charList");
let charCards = [];          // { el, q, key }
let charFocus = 0;
function buildCharCards() {
    charList.innerHTML = "";
    charCards = CHAR_ORDER.map((key, i) => {
        const ch = CHARS[key];
        const el = document.createElement("button");
        el.className = "ccard";
        el.style.setProperty("--cc", ch.color);
        const cv = document.createElement("canvas");
        cv.width = PREVIEW_W; cv.height = PREVIEW_H;
        cv.className = "ccard-art";
        el.appendChild(cv);
        el.insertAdjacentHTML("beforeend",
            '<span class="ccard-name">' + ch.name + "</span>" +
            '<span class="ccard-weapon">' + ch.weaponText + "</span>" +
            '<span class="ccard-trait">' + ch.traitText + "</span>");
        el.addEventListener("mouseenter", () => focusChar(i));
        el.addEventListener("focus", () => focusChar(i));
        el.addEventListener("click", () => pickChar(i));
        charList.appendChild(el);
        return { el, q: cv.getContext("2d"), key };
    });
}
function focusChar(i, withSound) {
    const n = charCards.length;
    const next = ((i % n) + n) % n;
    if (withSound && next !== charFocus) Sound.play("click");
    charFocus = next;
    charCards.forEach((c, j) => c.el.classList.toggle("sel", j === charFocus));
}
function pickChar(i) {
    if (!charScreenOpen()) return;                     // sprijeci dvostruki start (Enter + klik)
    selectChar(charCards[i].key);
    startRun();
}
function openCharSelect() {
    if (!charCards.length) buildCharCards();
    charFocus = Math.max(0, CHAR_ORDER.indexOf(selectedChar));
    charCards.forEach((c, j) => c.el.classList.toggle("sel", j === charFocus));
    showScreen("chars");
}
function charScreenOpen() { return screens.chars.classList.contains("show"); }
function animateCharCards() {
    charCards.forEach((c, i) => drawCharPreview(c.q, c.key, time + i * 0.37, i === charFocus));
}
window.addEventListener("keydown", (e) => {
    if (!charScreenOpen() || !charCards.length) return;
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") { focusChar(charFocus - 1, true); e.preventDefault(); }
    else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") { focusChar(charFocus + 1, true); e.preventDefault(); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickChar(charFocus); }
    else if (e.key === "Escape") closeCharSelect();
});
function closeCharSelect() {
    if (state === "menu") showScreen("main"); else goMainMenu();
}

function endRun() {
    state = "gameover";
    Sound.play("death");
    Sound.duck(true);
    const heightM = Math.floor(run.maxHeightPx / PIXELS_PER_METER);
    let isRecord = false;
    if (heightM > bestHeightM && !run.testStart) { bestHeightM = heightM; isRecord = true; }
    saveMeta();

    document.getElementById("finalHeight").textContent = heightM;
    document.getElementById("finalUpgrades").textContent = run.owned.length;
    document.getElementById("finalBosses").textContent = run.bossesBeaten || 0;
    document.getElementById("finalKills").textContent = run.kills || 0;
    document.getElementById("newRecord").hidden = !isRecord;

    boss = null;
    hideBossBar();
    hud.hidden = true;
    touchControls.hidden = true;
    showScreen("gameover");
}

document.getElementById("btnStart").addEventListener("click", openCharSelect);
// TEST: gumbi za odabir pocetnog bioma u glavnom izborniku
BIOMES.forEach((bm, i) => {
    const b = document.createElement("button");
    b.textContent = (i + 1) + ". " + bm.name.replace(/^The /, "");
    b.addEventListener("click", () => setStartBiome(i));
    document.getElementById("biomePick").appendChild(b);
});
setStartBiome(startBiome);
document.getElementById("btnRetry").addEventListener("click", startRun);              // isti lik
document.getElementById("btnChangeChar").addEventListener("click", openCharSelect);
document.getElementById("btnCharsBack").addEventListener("click", closeCharSelect);
document.getElementById("btnGoMain").addEventListener("click", goMainMenu);
document.getElementById("btnHow").addEventListener("click", () => showScreen("how"));
document.getElementById("btnHowBack").addEventListener("click", () => showScreen("main"));


// ===== COMBO POPUP =====
let comboPopTimer = null;
function showComboPopup(skip) {
    comboPop.textContent = "COMBO x" + (skip + 1);
    comboPop.hidden = false;
    comboPop.classList.remove("show");
    void comboPop.offsetWidth;
    comboPop.classList.remove("banner");
    comboPop.classList.add("show");
    if (comboPopTimer) clearTimeout(comboPopTimer);
    comboPopTimer = setTimeout(() => { comboPop.hidden = true; }, 750);
}

// natpis kad se ude u novu zonu
function showBanner(text) {
    comboPop.textContent = text;
    comboPop.hidden = false;
    comboPop.classList.remove("show");
    void comboPop.offsetWidth;
    comboPop.classList.add("show", "banner");
    if (comboPopTimer) clearTimeout(comboPopTimer);
    comboPopTimer = setTimeout(() => { comboPop.hidden = true; comboPop.classList.remove("banner"); }, 2400);
}

function updateRelicHud() {
    // najvisa rijetkost po nadogradnji, bez emojija - samo imena obojana bojom rijetkosti
    const best = {};
    run.owned.forEach(o => {
        if (!best[o.key] || RARITY_ORDER.indexOf(o.rarity) > RARITY_ORDER.indexOf(best[o.key].rarity)) best[o.key] = { rarity: o.rarity, n: 0 };
    });
    run.owned.forEach(o => best[o.key].n++);
    const parts = [];
    Object.keys(best).forEach(k => {
        if (k === "secondwind") return;
        const b = best[k];
        parts.push('<span style="color:' + RARITIES[b.rarity].color + '">' + UPGRADES_RUN[k].name + (b.n > 1 ? " x" + b.n : "") + "</span>");
    });
    if (run.secondWindCharges > 0) parts.push('<span style="color:#a7f3d0">Second Wind x' + run.secondWindCharges + "</span>");
    // kupljene moci (stit i zub pokazuju koliko im fali do punjenja)
    POWER_ORDER.forEach(k => {
        if (!hasPower(k)) return;
        const p = POWERS[k], st = run.powers[k];
        let extra = "";
        if (k === "shield") extra = st.charged ? " ON" : " " + st.charge + "/" + SHIELD_CHARGE;
        if (k === "vampire") extra = " " + st.kills + "/" + VAMPIRE_KILLS;
        parts.push('<span style="color:' + p.color + '">' + p.name + extra + "</span>");
    });
    // odabrane kaos moci (boja kategorije)
    CHAOS_ORDER.forEach(k => { if (hasChaos(k)) parts.push('<span style="color:' + CHAOS_CATS[CHAOS[k].cat].color + '">' + CHAOS[k].name + "</span>"); });
    hudRelic.hidden = !parts.length;
    hudRelic.innerHTML = parts.join('<span class="hud-sep"> | </span>');
}

function maxWallJumps() { return MAX_WALL_JUMPS + (curChar().wallBonus || 0); }

// ===== TRGOVINA U TORNJU (putujuci trgovac): 3 kartice, bira se jedna =====
let activeShop = null;
let shopCards = [];   // { canvas, key, rarity } za animaciju ikona

function rollRarity(key, shopIndex) {
    const tiers = UPGRADES_RUN[key].tiers;
    const opts = RARITY_ORDER.filter(r => tiers[r] !== undefined);
    // visi trgovci imaju vise sanse za rijetke kartice
    const w = opts.map(r => RARITIES[r].weight * (r === "rare" ? 1 + 0.3 * (shopIndex - 1) : r === "epic" ? 1 + 0.6 * (shopIndex - 1) : 1));
    let t = Math.random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < opts.length; i++) { t -= w[i]; if (t <= 0) return opts[i]; }
    return opts[opts.length - 1];
}

function openRunShop(plat) {
    const shop = plat.shop;
    if (!shop.offers) {
        const pool = Object.keys(UPGRADES_RUN);
        for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
        shop.offers = pool.slice(0, 2).map(key => ({ key, rarity: rollRarity(key, shop.index) }));
        shop.chosen = -1;
    }
    activeShop = shop;
    document.getElementById("runShopGreet").textContent = "\"Long climb, " + (curChar().greet || "little hero") + "? Take a gift for the road...\"";
    keys.jumpHeld = keys.throwHeld = false;
    throwReq = null;
    state = "shop";
    keys.left = keys.right = false;
    jumpBufferTimer = 0;
    touchControls.hidden = true;
    renderRunShop(true);
    showScreen("runshop");
    Sound.play("shopOpen");
    Sound.duck(true);
}

function closeRunShop() {
    Sound.duck(false);
    activeShop = null;
    shopCards = [];
    state = "playing";
    showScreen(null);
    touchControls.hidden = !isTouchDevice();
    lastT = performance.now();
}

function renderRunShop(animateIn) {
    const shop = activeShop;
    document.getElementById("runShopHint").textContent = shop.chosen >= 0
        ? "The merchant nods. Good choice, " + (curChar().greet || "little hero") + "."
        : "Two cards - only ONE can be yours. Choose wisely.";
    const list = document.getElementById("runShopList");
    list.innerHTML = "";
    shopCards = [];
    shop.offers.forEach((offer, i) => {
        const def = UPGRADES_RUN[offer.key];
        const rar = RARITIES[offer.rarity];
        const chosen = shop.chosen === i;
        const locked = shop.chosen >= 0 && !chosen;

        const card = document.createElement("button");
        card.className = "ucard r-" + offer.rarity + (chosen ? " chosen" : "") + (locked ? " locked" : "") + (animateIn ? " deal" : "");
        card.style.setProperty("--rc", rar.color);
        card.style.animationDelay = animateIn ? (i * 0.12) + "s" : "0s";
        card.disabled = shop.chosen >= 0;

        const rl = document.createElement("div");
        rl.className = "ucard-rarity";
        rl.textContent = rar.name;
        const cv = document.createElement("canvas");
        cv.width = 40; cv.height = 40;
        cv.className = "ucard-icon";
        const nm = document.createElement("div");
        nm.className = "ucard-name";
        nm.textContent = def.name;
        const ds = document.createElement("div");
        ds.className = "ucard-desc";
        ds.textContent = def.desc(def.tiers[offer.rarity]);
        const pr = document.createElement("div");
        pr.className = "ucard-price";
        pr.textContent = chosen ? "CHOSEN" : (locked ? "-" : "TAKE");

        card.append(rl, cv, nm, ds, pr);
        card.addEventListener("click", () => {
            if (shop.chosen >= 0) return;
            shop.chosen = i;
            applyUpgrade(offer.key, offer.rarity);
            Sound.play("buy", offer.rarity);
            updateRelicHud();
            renderRunShop(false);
        });
        list.appendChild(card);
        shopCards.push({ canvas: cv, key: offer.key, rarity: offer.rarity, seed: i * 1.7 });
    });
    renderPowerShop();
    renderChaosShop(activeShop);
}

// ----- animirane ikone na karticama -----
function animateShopCards() {
    shopCards.forEach(sc => drawUpgradeIcon(sc.canvas.getContext("2d"), sc.key, sc.rarity, time + sc.seed));
}

function drawUpgradeIcon(q, key, rarity, t) {
    q.imageSmoothingEnabled = false;
    const col = RARITIES[rarity].color;
    // pozadina: tamna s bojom rijetkosti, za rare/epic rotirajuce zrake
    q.fillStyle = "#121318"; q.fillRect(0, 0, 40, 40);
    q.fillStyle = col; q.globalAlpha = 0.12; q.fillRect(0, 0, 40, 40); q.globalAlpha = 1;
    if (rarity === "rare" || rarity === "epic") {
        q.save(); q.translate(20, 20); q.rotate(t * (rarity === "epic" ? 0.8 : 0.4));
        q.fillStyle = col; q.globalAlpha = rarity === "epic" ? 0.22 : 0.13;
        for (let k = 0; k < 8; k++) { q.rotate(Math.PI / 4); q.beginPath(); q.moveTo(0, 0); q.lineTo(-3, -30); q.lineTo(3, -30); q.fill(); }
        q.restore(); q.globalAlpha = 1;
    }
    const pxl = (x, y, c) => { q.fillStyle = c; q.fillRect(Math.round(x), Math.round(y), 1, 1); };

    if (key === "feather") {
        const fall = (t * 9) % 64;
        const sway = Math.sin(t * 2.2) * 7;
        q.drawImage(Math.sin(t * 2.2) > 0 ? ICON_FEATHER : flipCached(ICON_FEATHER), Math.round(10 + sway), Math.round(-26 + fall), 20, 26);
        for (let i = 0; i < 4; i++) pxl(8 + i * 8, (t * 10 + i * 9) % 40, "rgba(255,255,255,0.35)");
    } else if (key === "adrenaline") {
        const flash = (t * 1.5) % 1 < 0.12;
        q.drawImage(ICON_BOLT, 11, 8, 18, 24);
        if (flash) { q.globalAlpha = 0.6; q.fillStyle = "#fff6b0"; q.fillRect(0, 0, 40, 40); q.globalAlpha = 1; }
        for (let i = 0; i < 6; i++) {
            const a = t * 3 + i * Math.PI / 3, r = 12 + Math.sin(t * 5 + i) * 3;
            pxl(20 + Math.cos(a) * r, 20 + Math.sin(a) * r, i % 2 ? "#ffd23a" : "#fff6b0");
        }
    } else if (key === "secondwind") {
        const ph = (t * 0.5) % 1;
        q.drawImage(curFrames().idle0.r, 12, 22);
        q.globalAlpha = 1 - ph;
        q.drawImage(ninjaSilhouette("jump", "r"), 12, Math.round(22 - ph * 26));
        q.globalAlpha = 1;
        for (let i = 0; i < 5; i++) {
            const a = t * 4 + i * 1.3, yy = 38 - ((t * 14 + i * 8) % 38);
            pxl(20 + Math.sin(a) * (6 + i), yy, i % 2 ? "#b8ffd6" : "#5ef09a");
        }
    } else if (key === "climber") {
        // ninja se drzi za lijevi zid i skace uz njega sve vise
        q.fillStyle = "#3a3d45"; q.fillRect(0, 0, 8, 40);
        q.fillStyle = "#5a5e68"; for (let y = 0; y < 40; y += 6) q.fillRect(0, ((y + Math.floor(t * 20)) % 42) - 2, 8, 1);
        q.fillStyle = "#2a2c33"; q.fillRect(7, 0, 1, 40);
        const ph = (t * 2.2) % 1;
        const hop = Math.sin(ph * Math.PI);
        const x = 8 + hop * 5;
        const y = 18 - hop * 6;
        const grip = ph < 0.2 || ph > 0.85;
        q.drawImage(grip ? curFrames().wall.r : curFrames().jump.l, Math.round(x - 3), Math.round(y - 2));
        if (grip) for (let i = 0; i < 3; i++) pxl(9, y + 4 + i * 3, i % 2 ? "#e8c070" : "#c9a24a");
        for (let i = 0; i < 3; i++) pxl(20 + i * 5, (t * 25 + i * 13) % 40, "rgba(200,205,215,0.4)");
    } else if (key === "boots") {
        const ph = (t * 0.6) % 1;
        const charge = Math.min(1, ph / 0.6);
        const jumping = ph > 0.6;
        const jy = jumping ? -Math.sin((ph - 0.6) / 0.4 * Math.PI) * 16 : 0;
        const fr = jumping ? curFrames().jump.r : curFrames()["run" + (Math.floor(t * 12) % 4)].r;
        if (jumping) { q.globalAlpha = 0.4; q.drawImage(ninjaSilhouette("jump", "r"), 12, Math.round(18 - jy * 0.5 + 6)); q.globalAlpha = 1; }
        q.drawImage(fr, 12, Math.round(18 + jy));
        for (let i = 0; i < 4; i++) { q.fillStyle = "rgba(180,184,192,0.5)"; q.fillRect(Math.round(((t * 60 + i * 11) % 40) * -1 + 40), 22 + i * 3, 4, 1); }
        q.fillStyle = "#0a0b10"; q.fillRect(8, 36, 24, 3);
        q.fillStyle = charge >= 1 ? "#b8ffd6" : "#3ddc84"; q.fillRect(9, 37, Math.round(22 * charge), 1);
    } else if (key === "hook") {
        // kuka leti do platforme gore, zakaci se i povuce ninju
        q.fillStyle = "#80848e"; q.fillRect(16, 5, 22, 4);
        q.fillStyle = "#b9bdc6"; q.fillRect(16, 5, 22, 1);
        q.fillStyle = "#4c4f57"; q.fillRect(16, 8, 22, 1);
        const ph = (t * 0.8) % 1;
        const ax = 24, ay = 8;
        let nx = 6, ny = 30, hx, hy;
        if (ph < 0.3) { const k = ph / 0.3; hx = nx + 5 + (ax - nx - 5) * k; hy = ny + (ay - ny) * k; }
        else if (ph < 0.7) { const k = (ph - 0.3) / 0.4; hx = ax; hy = ay; nx = 6 + (ax - 10) * k * k; ny = 30 - (30 - 12) * k * k; }
        else { hx = ax; hy = ay; nx = ax - 4; ny = 12 - Math.sin((ph - 0.7) / 0.3 * Math.PI) * 6; }
        if (ph < 0.9) {
            const sx0 = nx + 5, sy0 = ny + 5, ddx = hx - sx0, ddy = hy - sy0, L = Math.max(1, Math.hypot(ddx, ddy));
            for (let i = 0; i <= L; i++) pxl(sx0 + ddx * i / L, sy0 + ddy * i / L, (Math.floor(i / 2) % 2) ? "#8a6a40" : "#c9a46a");
            q.fillStyle = "#c3c8d0"; q.fillRect(Math.round(hx) - 1, Math.round(hy) - 1, 3, 3);
        }
        q.drawImage(ph < 0.3 ? curFrames().idle0.r : curFrames().jump.r, Math.round(nx - 3), Math.round(ny - 2));
    } else if (key === "heart") {
        // srce koje kuca, s iskricama oko sebe
        const beat = Math.sin(t * 6) > 0.6 ? 3 : 2;
        const w = HEART_FULL.width * beat, h = HEART_FULL.height * beat;
        q.drawImage(HEART_FULL, Math.round(20 - w / 2), Math.round(20 - h / 2), w, h);
        for (let i = 0; i < 5; i++) {
            const a = t * 2 + i * 1.26, r = 14 + Math.sin(t * 3 + i) * 2;
            if ((Math.floor(t * 6) + i) % 2) pxl(20 + Math.cos(a) * r, 20 + Math.sin(a) * r, i % 2 ? "#ffb0b0" : "#ffffff");
        }
    }
    // obrub u boji rijetkosti
    q.strokeStyle = col; q.lineWidth = 1; q.globalAlpha = 0.6; q.strokeRect(0.5, 0.5, 39, 39); q.globalAlpha = 1;
}

const flipCache = new Map();
function flipCached(img) {
    if (!flipCache.has(img)) flipCache.set(img, flipCanvas(img));
    return flipCache.get(img);
}

document.getElementById("btnRunShopLeave").addEventListener("click", closeRunShop);

// ===== CESTICE =====
function spawn(x, y, n, opts) {
    for (let i = 0; i < n; i++) {
        const a = (opts.angle !== undefined ? opts.angle : -Math.PI / 2) + (Math.random() - 0.5) * (opts.spread || Math.PI);
        const sp = (opts.speed || 40) * (0.4 + Math.random() * 0.8);
        particles.push({
            x: x + (Math.random() - 0.5) * (opts.jitter || 0), y,
            vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            life: (opts.life || 0.4) * (0.6 + Math.random() * 0.6), max: opts.life || 0.4,
            col: Array.isArray(opts.col) ? opts.col[Math.floor(Math.random() * opts.col.length)] : opts.col,
            grav: opts.grav || 0, size: opts.size || 1
        });
    }
}
const DUST = ["#9a9ea7", "#7d818b", "#b4b8c0"];
const BOOST_COL = ["#5ef09a", "#b8ffd6", "#2fbf6a", "#ffffff"];

// boost: puni se dok trcis brzo po tlu, prazni se kad stanes ili skocis
function updateBoost(dt) {
    const p = player;
    if (p.onGround && Math.abs(p.vx) > BOOST_MIN_SPEED) {
        if (!p.boostReady) {
            p.boostCharge = Math.min(1, p.boostCharge + dt / (BOOST_CHARGE_TIME * run.stats.boostTime));
            if (Math.random() < 0.35) spawn(p.x + PLAYER_W / 2 - p.facing * 4, p.y + PLAYER_H, 1, { col: DUST, speed: 20, angle: -Math.PI / 2 - p.facing * 1.1, spread: 0.6, life: 0.3 });
            if (p.boostCharge >= 1) {
                p.boostReady = true;
                Sound.play("boostReady");
                spawn(p.x + PLAYER_W / 2, p.y + PLAYER_H / 2, 14, { col: BOOST_COL, speed: 50, spread: 6.3, life: 0.45 });
            }
        } else if (Math.random() < 0.5) {
            spawn(p.x + PLAYER_W / 2 - p.facing * 5, p.y + PLAYER_H - 1, 1, { col: BOOST_COL, speed: 25, angle: -Math.PI / 2 - p.facing * 1.2, spread: 0.8, life: 0.35 });
        }
    } else if (p.onGround && p.standingPlatform && p.landT > 0.12) {
        // usporio si na tlu - boost se brzo gubi (kratko nakon slijetanja ima milosti da ponovno ubrzas)
        p.boostCharge = Math.max(0, p.boostCharge - dt * 2.5);
        if (p.boostCharge < 1) p.boostReady = false;
    }
    p.landT = p.onGround ? (p.landT || 0) + dt : 0;
    // trag nakon boost skoka
    if (p.boostTrail > 0) {
        p.boostTrail -= dt;
        p.trailTick = (p.trailTick || 0) + 1;
        if (p.trailTick % 3 === 0) {
            p.trail.push({ x: p.x, y: p.y, life: 0.25 });
            if (p.trail.length > 6) p.trail.shift();
        }
    }
    p.trail.forEach(t => t.life -= dt);
    p.trail = p.trail.filter(t => t.life > 0);
}

// ===== GLAVNA PETLJA =====
let lastT = performance.now();

function frame(t) {
    let dt = Math.max(0, (t - lastT) / 1000);
    lastT = t;
    if (dt > 0.05) dt = 0.05;
    time += dt;
    if (state === "playing") update(dt * chaosTimeScale());   // Pohlepa ubrzava cijelu igru
    else updateAmbient(dt);
    render();
    if (state === "shop") { animateShopCards(); animatePowerCards(); animateChaosCards(); }
    else if (charCards.length && charScreenOpen()) animateCharCards();
    requestAnimationFrame(frame);
}

function updateAmbient(dt) {
    if (!player) return;
    player.animT += dt;
    updateParticles(dt);
}

function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) { particles.splice(i, 1); continue; }
        p.vy += p.grav * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
    }
}

function update(dt) {
    player.animT += dt;
    const wdt = dt * worldScale();                       // usporeno vrijeme: svijet sporije, igrac normalno

    // --- platforme ---
    platforms.forEach(p => {
        p.dx = 0;
        if (p.type === "moving" && !p.removed) {
            const old = p.x;
            p.x += p.vx * wdt;
            if (p.x < p.minX) { p.x = p.minX; p.vx *= -1; }
            if (p.x > p.maxX) { p.x = p.maxX; p.vx *= -1; }
            p.dx = p.x - old;
        }
        if (p.type === "crumbling" && p.crumbleTimer !== null && !p.removed) {
            p.crumbleTimer -= wdt;
            if (Math.random() < 0.5) spawn(p.x + Math.random() * p.width, p.y + 12, 1, { col: ["#9a7a5f", "#6b523f"], speed: 10, grav: 400, life: 0.6, angle: Math.PI / 2 });
            if (p.crumbleTimer <= 0) {
                p.removed = true;
                Sound.play("crumbleBreak");
                for (let i = 0; i < p.width / 3; i++) {
                    spawn(p.x + Math.random() * p.width, p.y + 4 + Math.random() * 8, 1, { col: ["#9a7a5f", "#7a5f48", "#c7a88a", "#4a3626"], speed: 50, grav: 600, life: 0.9, size: Math.random() < 0.4 ? 2 : 1 });
                }
            }
        }
        if (p.squash > 0) p.squash -= dt;
    });

    // --- horizontalno kretanje + zalet ---
    const dir = chaosDir((keys.left ? -1 : 0) + (keys.right ? 1 : 0));   // Kockica sudbine moze obrnuti kontrole
    const grounded = player.onGround;
    if (dir !== 0) {
        if (dir === player.runDir) player.runTime += dt;
        else { player.runDir = dir; player.runTime = 0; }
        const speedT = Math.min(1, player.runTime / runBuildTime());
        // paukova mreza usporava
        const maxSpeed = (MAX_SPEED_BASE + (effectiveMaxRunSpeed() - MAX_SPEED_BASE) * speedT) * (player.slowT > 0 ? 0.55 : 1);
        const before = Math.abs(player.vx);
        if (Math.sign(player.vx) === -dir) player.vx += dir * MOVE_DECEL * dt * (grounded ? 1 : 0.6);
        player.vx += dir * MOVE_ACCEL * (grounded ? 1 : AIR_CONTROL) * dt;
        if (Math.abs(player.vx) > maxSpeed) {
            // iznad maksimuma (npr. nakon odbijanja od zida) brzina samo polako opada, nikad ne raste
            player.vx = Math.sign(player.vx) * Math.max(maxSpeed, Math.min(Math.abs(player.vx), before) - 260 * dt);
        }
        player.facing = dir;
    } else {
        player.runDir = 0;
        player.runTime = 0;
        const decel = MOVE_DECEL * dt * (grounded ? 1 : 0.3);
        if (Math.abs(player.vx) <= decel) player.vx = 0;
        else player.vx -= Math.sign(player.vx) * decel;
    }

    // nosi ga pokretna platforma
    if (player.standingPlatform && player.standingPlatform.type === "moving") player.x += player.standingPlatform.dx;

    // --- skok (s tla ili od zida) ---
    // --- grappling hook (kad vuce, nema gravitacije) ---
    const hooking = updateHook(dt);

    if (jumpBufferTimer > 0) jumpBufferTimer -= dt;
    player.coyote = player.onGround ? COYOTE : player.coyote - dt;
    if (player.wallTimer > 0) player.wallTimer -= dt;

    if (jumpBufferTimer > 0) {
        if (player.coyote > 0 && chaosTeleportJump()) {
            jumpBufferTimer = 0;                          // kaos: Blink Jump - teleport umjesto skoka
            chaosOnJump();
        } else if (player.coyote > 0) {
            let v = (JUMP_V + Math.abs(player.vx) * JUMP_SPEED_BONUS) * adrenalineMul() * (player.slowT > 0 ? 0.85 : 1) * chaosJumpMul();
            chaosOnJump();
            Sound.play(player.boostReady ? "boostJump" : "jump");
            if (player.boostReady) {
                // BOOST skok
                v *= BOOST_JUMP_MUL + run.stats.boostJump;
                player.boostTrail = 0.75;
                onBoostJump();
                player.trail = [];
                spawn(player.x + PLAYER_W / 2, player.y + PLAYER_H, 16, { col: BOOST_COL, speed: 70, spread: 2.2, angle: Math.PI / 2, life: 0.5, jitter: 8 });
                spawn(player.x + PLAYER_W / 2, player.y + PLAYER_H, 10, { col: BOOST_COL, speed: 55, spread: 0.9, angle: -Math.PI / 2 - player.facing * 0.3, life: 0.4 });
            }
            // boost se trosi samo boost skokom; obicni skok cuva napunjeni dio
            if (player.boostReady) { player.boostReady = false; player.boostCharge = 0; }
            player.vy = -v;
            player.onGround = false;
            player.coyote = 0;
            player.standingPlatform = null;
            jumpBufferTimer = 0;
            spawn(player.x + PLAYER_W / 2, player.y + PLAYER_H, 5, { col: DUST, speed: 30, spread: 2.4, life: 0.35, jitter: 6 });
        } else if (player.wallTimer > 0 && player.wallJumpsLeft > 0 && player.wallSide !== player.lastWallJumpSide) {
            // obican skok od zida: ne mozes se dvaput zaredom odbiti od istog zida, i max MAX_WALL_JUMPS u jednom skoku
            player.wallJumpsLeft--;
            player.lastWallJumpSide = player.wallSide;
            const side = player.wallSide;
            player.vy = Math.min(player.vy - 40, -WALL_JUMP_V * adrenalineMul());
            player.vx = -side * Math.max(WALL_JUMP_PUSH, player.wallSpeed * 0.9);
            player.facing = -side;
            player.runDir = -side;
            player.wallTimer = 0;
            jumpBufferTimer = 0;
            const wx = side < 0 ? INNER_L : INNER_R;
            chaosOnJump();
            Sound.play("wallJump");
            spawn(wx, player.y + PLAYER_H / 2, 7, { col: DUST, speed: 45, angle: side < 0 ? 0 : Math.PI, spread: 1.6, life: 0.4 });
        } else if (player.wallTimer > 0 && player.gloveJumpsLeft > 0 && player.wallSide === player.lastWallJumpSide) {
            // Climber's Gloves: drzis se za isti zid i skaces opet uz njega.
            // Malo odgurivanje od zida, pa se drzanjem smjera prema zidu vratis na njega.
            player.gloveJumpsLeft--;
            const side = player.wallSide;
            player.vy = -WALL_JUMP_V * 0.95 * adrenalineMul();
            player.vx = -side * 60;
            player.facing = side;
            player.runDir = side;
            player.wallTimer = 0;
            jumpBufferTimer = 0;
            const wx = side < 0 ? INNER_L : INNER_R;
            chaosOnJump();
            Sound.play("wallJump");
            spawn(wx, player.y + PLAYER_H / 2, 8, { col: ["#e8c070", "#c9a24a", "#9a9ea7"], speed: 40, angle: side < 0 ? 0 : Math.PI, spread: 1.2, life: 0.4 });
        } else if (!hooking && tryAirJump()) {
            jumpBufferTimer = 0;
            chaosOnJump();                          // moc Dupli skok
        }
    }

    // --- moci: trzaj (Shift) i udar o tlo (dolje) ---
    const dashing = updatePowers(dt, hooking);
    const rocketing = chaosRocket(dt, hooking);         // kaos: Raketne cizme (E)

    // --- gravitacija i klizanje niz zid ---
    if (!hooking && !dashing) player.vy = Math.min(MAX_FALL * (biomeGravity() < 1 ? 0.75 : 1), player.vy + effectiveGravity() * (player.vy > 0 ? FALL_GRAVITY_MUL : 1) * dt);
    // Kapetan Skoro: drzanjem skoka dok pada lebdi na plastu
    player.gliding = false;
    if (curChar().glide && !hooking && !dashing && !rocketing && !player.pounding && !player.onGround && keys.jumpHeld && player.vy > GLIDE_FALL) {
        player.vy = Math.max(GLIDE_FALL, player.vy - 1700 * dt);     // plast brzo zakoci pad, pa lagano lebdi
        player.gliding = true;
        if (Math.random() < 0.25) spawn(player.x + PLAYER_W / 2 - player.facing * 5, player.y + 8, 1, { col: ["#e8582a", "#ffb030"], speed: 12, angle: -Math.PI / 2, spread: 1.2, life: 0.35 });
    }
    player.wallSliding = false;
    if (!hooking && !player.pounding && !player.onGround && player.touchWall !== 0 && dir === player.touchWall && player.vy > WALL_SLIDE_MAX) {
        player.vy = WALL_SLIDE_MAX;
        player.wallSliding = true;
        if (Math.random() < 0.3) spawn(player.touchWall < 0 ? INNER_L + 1 : INNER_R - 1, player.y + 2, 1, { col: DUST, speed: 8, life: 0.3 });
    }

    player.prevY = player.y;
    // vjetar (Vjetric, Kralj Oluje) gura neovisno o trcanju; izvori ga postavljaju svaki frame
    const windX = player.windX || 0;
    player.windX = 0;
    player.x += (player.vx + windX) * dt;
    player.y += player.vy * dt;

    // --- zidovi tornja: odbijanje ---
    player.touchWall = 0;
    if (player.x < INNER_L) { player.x = INNER_L; hitWall(-1); }
    else if (player.x + PLAYER_W > INNER_R) { player.x = INNER_R - PLAYER_W; hitWall(1); }

    // --- zapecaceni most iznad arene je strop dok boss ne padne ---
    for (const a of run.arenas) {
        if (!a.bridge.sealed) continue;
        const under = a.bridge.y + 15;
        if (player.y < under && player.prevY >= under - 1 && player.y + PLAYER_H > a.bridge.y) {
            player.y = under;
            if (player.vy < 0) { player.vy = 0; Sound.play("clank"); chaosRubberCeiling(); }
            if (player.hook) player.hook = null;
        }
    }

    // --- slijetanje (platforme su prohodne odozdo) ---
    const wasGround = player.onGround;
    const fallSpeed = player.vy;
    player.onGround = false;
    if (player.vy >= 0) {
        const prevBottom = player.prevY + PLAYER_H;
        const newBottom = player.y + PLAYER_H;
        for (let i = 0; i < platforms.length; i++) {
            const p = platforms[i];
            if (p.removed) continue;
            if (prevBottom <= p.y + 0.01 && newBottom >= p.y &&
                player.x + PLAYER_W > p.x + 1 && player.x < p.x + p.width - 1) {
                landOn(p, wasGround, fallSpeed);
                break;
            }
        }
    }
    if (!player.onGround) player.standingPlatform = null;

    updateBoost(dt);

    // --- cudovista, boss i arena ---
    if (player.invuln > 0) player.invuln -= dt;
    if (player.slowT > 0) player.slowT -= dt;
    checkArenaStart();
    updateEnemies(wdt);
    updateBoss(wdt);
    // --- oruzje: bacanje (tipka, klik, dodir) i projektili ---
    if (throwReq) {
        throwReq.t -= dt;
        if (player.throwCd <= 0) { throwWeapon(throwReq.aim); throwReq = null; }
        else if (throwReq.t <= 0) throwReq = null;
    } else if (keys.throwHeld && player.throwCd <= 0) throwWeapon(null);
    updatePlayerShots(dt);
    updateChaos(dt);
    if (player.hp <= 0 && !playerDown()) return;

    // --- polozaj igraca (za trgovca) ---
    const pcx = player.x + PLAYER_W / 2, pcy = player.y + PLAYER_H / 2;

    // --- trgovac: ulazak do kola otvara trgovinu (ponovno tek kad izades pa se vratis) ---
    const shopPlat = platforms.find(p => p.shop && !p.sealed && Math.abs(p.y - (player.y + PLAYER_H)) < 40);
    const inShop = !!shopPlat && pcx > SHOP_ZONE_X0 && pcx < SHOP_ZONE_X1;
    if (inShop && !player.inShopZone && player.onGround) {
        player.inShopZone = true;
        openRunShop(shopPlat);
        return;
    }
    if (!inShop) player.inShopZone = false;

    // --- novi biom: natpis i glazba kad se prvi put popnes iznad trgovca ---
    const zNow = zoneAtWorldY(player.y + PLAYER_H - 1);
    if (zNow > run.zoneShown && player.onGround) {
        run.zoneShown = zNow;
        showBanner("~ " + zoneTitle(zNow) + " ~");
        Sound.play("zone");
        Sound.setTheme(zoneBiome(zNow).music);
    }

    // --- ambijent bioma: pepeo, zar, vjetar, svemirska prasina ---
    const zTop = zoneAtWorldY(camera.top);
    biomeAmbient(zoneBiome(zTop).key, zoneLoop(zTop), dt);

    // --- visina / kamera (u borbi s bossom kamera je zakljucana na arenu) ---
    const heightPx = -player.y;
    if (heightPx > run.maxHeightPx) run.maxHeightPx = heightPx;
    if (boss && run.activeArena) {
        const target = run.activeArena.floorY - VH + 26;
        camera.top += (target - camera.top) * Math.min(1, dt * 3);
    } else camera.top = Math.min(camera.top, player.y - VH * 0.42);
    if (shake > 0) shake -= dt;

    while (run.lastRowY > camera.top - 300) generateRow();
    const cleanupY = camera.top + VH + 200;
    platforms = platforms.filter(p => p.y < cleanupY);
    const bgTopChunk = Math.floor(camera.top * BG_PARALLAX / CHUNK_H);
    bgChunks.forEach((ch, k) => { if (ch.ci > bgTopChunk + Math.ceil(VH / CHUNK_H) + 3) bgChunks.delete(k); });

    updateParticles(dt);
    updateFloatTexts(dt);

    // --- smrt: pao ispod ekrana ---
    if (player.y > camera.top + VH + 24) {
        if (run.secondWindCharges > 0) {
            useSecondWind(true);
        } else {
            endRun();
            return;
        }
    }

    hudHeight.textContent = Math.floor(run.maxHeightPx / PIXELS_PER_METER);
}

// Second Wind spasi od smrti: kod pada te baci natrag na platformu, kod gubitka srca vrati 1 srce
function useSecondWind(fromFall) {
    run.secondWindCharges--;
    Sound.play("secondWind");
    updateRelicHud();
    if (fromFall) {
        let best = null, bestDist = Infinity;
        platforms.forEach(p => {
            if (p.removed || p.sealed || p.lava) return;
            const d = Math.abs(p.y - camera.top - VH * 0.5);
            if (d < bestDist) { bestDist = d; best = p; }
        });
        if (best) {
            player.x = Math.max(INNER_L, Math.min(INNER_R - PLAYER_W, best.x + best.width / 2 - PLAYER_W / 2));
            player.y = best.y - PLAYER_H - 4;
        }
        player.vy = -JUMP_V * 1.2;
        player.vx = 0;
    }
    player.hp = Math.max(player.hp, 1);
    player.invuln = 2;
    player.hook = null;
    player.onGround = false;
    updateHearts();
    spawn(player.x + PLAYER_W / 2, player.y + PLAYER_H / 2, 16, { col: ["#a7f3d0", "#ffffff"], speed: 60, spread: 6.3, life: 0.6 });
}

// igrac je ostao bez srca: Second Wind ili kraj (vraca true ako igra ide dalje)
function playerDown() {
    if (run.secondWindCharges > 0) { useSecondWind(false); return true; }
    endRun();
    return false;
}

// ===== SRCA, OZLJEDE I TRESENJE EKRANA =====
let shake = 0;
function shakeScreen(t) { shake = Math.max(shake, t); }

// ozljeda igraca; vraca true ako je udarac prosao (nije bilo neranjivosti)
function hurtPlayer(dmg, srcX) {
    if (state !== "playing" || player.invuln > 0 || player.hp <= 0) return false;
    if (player.dashT > 0) return false;               // Sjenoviti trzaj: neranjiv dok traje
    if (shieldBlock(srcX)) return false;              // Stit proguta udarac
    player.hp -= dmg;
    player.invuln = INVULN_TIME;
    const dir = Math.sign(player.x + PLAYER_W / 2 - srcX) || -player.facing;
    player.vx = dir * 170 * chaosKnockMul();
    player.vy = Math.min(player.vy, hasChaos("rubber") ? -340 : -230);
    player.onGround = false;
    player.standingPlatform = null;
    if (player.hook) { player.hook = null; player.hookCd = run.hook ? run.hook.cd * 0.5 : 0; }
    Sound.play("hurt");
    shakeScreen(0.25);
    spawn(player.x + PLAYER_W / 2, player.y + PLAYER_H / 2, 12, { col: ["#ff3a3a", "#ff8a8a", "#ffffff"], speed: 60, spread: 6.3, life: 0.45 });
    updateHearts();
    return true;
}

const hudHearts = document.getElementById("hudHearts");
function updateHearts() {
    if (!player) return;
    let html = "";
    for (let i = 0; i < player.maxHp; i++) html += '<span class="heart' + (i < player.hp ? "" : " empty") + '"></span>';
    hudHearts.innerHTML = html;
}

function hookAnchor(h) {
    return h.plat ? { x: h.plat.x + h.ox, y: h.plat.y + h.oy } : { x: h.x, y: h.y };
}

function attachHook(h, plat) {
    h.state = "attached";
    h.t = 0;
    if (plat) { h.plat = plat; h.ox = h.x - plat.x; h.oy = h.y - plat.y; }
    Sound.play("hookHit");
    spawn(h.x, h.y, 6, { col: DUST, speed: 30, spread: 6.3, life: 0.3 });
}

function releaseHook() {
    const h = player.hook;
    if (!h) return;
    player.hook = null;
    player.hookCd = run.hook ? run.hook.cd : 0;
    if (h.state === "attached") {
        // zadrzi zamah prema gore da se popnes na platformu na koju si se zakacio
        if (player.vy < 0) player.vy = Math.min(player.vy * 0.75, -260);
        player.vx *= 0.7;
    }
}

// vraca true dok kuka vuce igraca (tada nema gravitacije)
function updateHook(dt) {
    if (player.hookCd > 0) player.hookCd -= dt;
    const pcx = player.x + PLAYER_W / 2, pcy = player.y + PLAYER_H / 2;
    if (hookRequest) {
        const req = hookRequest;
        hookRequest = null;
        if (run.hook && !player.hook && player.hookCd <= 0) {
            const dx = req.x - pcx, dy = req.y - pcy, d = Math.hypot(dx, dy) || 1;
            player.hook = { state: "fly", x: pcx, y: pcy, dx: dx / d, dy: dy / d, dist: 0, t: 0 };
            Sound.play("hookFire");
        }
    }
    const h = player.hook;
    if (!h) return false;

    if (h.state === "fly") {
        let travel = HOOK_SPEED * dt;
        while (travel > 0) {
            const s = Math.min(3, travel);
            travel -= s;
            h.x += h.dx * s; h.y += h.dy * s; h.dist += s;
            if (h.x <= INNER_L || h.x >= INNER_R) {               // zid tornja
                h.x = Math.max(INNER_L, Math.min(INNER_R, h.x));
                attachHook(h, null);
                return false;
            }
            const hit = platforms.find(p => !p.removed && h.x >= p.x && h.x <= p.x + p.width && h.y >= p.y && h.y <= p.y + 12);
            if (hit && !hit.sealed && !hit.lava) { attachHook(h, hit); return false; }
            if (h.dist >= run.hook.range || (hit && (hit.sealed || hit.lava))) {   // promasaj - kraci cooldown
                player.hook = null;
                player.hookCd = run.hook.cd * 0.35;
                Sound.play("hookMiss");
                return false;
            }
        }
        return false;
    }

    // zakacena: vuci igraca prema sidristu.
    // Kod platforme cilj je mjesto gdje bi ninja STAJAO na njoj (sredina tijela iznad gornjeg ruba).
    h.t += dt;
    const a = hookAnchor(h);
    let gx = a.x, gy = a.y;
    if (h.plat) {
        gx = Math.max(h.plat.x + PLAYER_W / 2, Math.min(h.plat.x + h.plat.width - PLAYER_W / 2, a.x));
        gy = h.plat.y - PLAYER_H / 2 - 2;
    } else {
        gx = a.x < TOWER_W / 2 ? INNER_L + PLAYER_W / 2 : INNER_R - PLAYER_W / 2;
    }
    const tx = gx - pcx, ty = gy - pcy, d = Math.hypot(tx, ty);
    if (d < 6 || h.t > HOOK_MAX_PULL_T || (h.plat && h.plat.removed)) {
        const onPlat = !!h.plat;
        releaseHook();
        if (onPlat) { player.vx *= 0.2; player.vy = -60; }   // nježno spusti na platformu
        return false;
    }
    // skok tijekom vucenja pusta kuku uz mali odraz
    if (jumpBufferTimer > 0) {
        jumpBufferTimer = 0;
        releaseHook();
        player.vy = Math.min(player.vy, -JUMP_V * 0.8);
        Sound.play("jump");
        return false;
    }
    // ne prebaci cilj u zadnjem frameu
    const sp = Math.min(HOOK_PULL, d / dt);
    player.vx = tx / d * sp;
    player.vy = ty / d * sp;
    player.onGround = false;
    player.standingPlatform = null;
    player.coyote = 0;
    return true;
}

function hitWall(side) {
    player.touchWall = side;
    if (player.onGround) {
        if (Math.sign(player.vx) === side) player.vx = 0;
        return;
    }
    player.wallSide = side;
    player.wallTimer = WALL_COYOTE;
    const impact = Math.abs(player.vx);
    if (impact > 60 && Math.sign(player.vx) === side) {
        // odbijanje od zida - zadrzi zalet, okreni smjer, malo dodatnog potiska prema gore
        player.vx = -player.vx * WALL_BOUNCE;
        Sound.play("wallBounce");
        player.runDir = -side;
        player.facing = -side;
        if (player.vy < 0 && player.lastBounceSide !== side) player.vy -= WALL_BOUNCE_LIFT;
        player.lastBounceSide = side;
        player.wallSpeed = impact;
        chaosWallBounce(side, impact);                // kaos: Rikoset
        spawn(side < 0 ? INNER_L : INNER_R, player.y + PLAYER_H / 2, 4, { col: DUST, speed: 30, angle: side < 0 ? 0 : Math.PI, spread: 1.4, life: 0.3 });
    } else {
        if (Math.sign(player.vx) === side) player.vx = 0;
        player.wallSpeed = 0;
    }
}

function landOn(p, wasGround, fallSpeed) {
    // doskok tijekom vucenja (npr. povuce te dolje na platformu) pusta kuku;
    // ali ne u prvom trenutku kad se kuka tek zakacila dok jos stojis na tlu
    if (player.hook && player.hook.state === "attached" && player.hook.t > 0.1) releaseHook();
    player.y = p.y - PLAYER_H;
    player.airJumpUsed = false;
    if (player.pounding) poundImpact();
    if (p.lava) {                                    // pod arene Lavnog Crva je lava: ozljedi i baci uvis
        hurtPlayer(1, player.x + PLAYER_W / 2 + (Math.random() - 0.5));
        player.vy = -430;
        player.onGround = false;
        spawn(player.x + PLAYER_W / 2, p.y, 10, { col: ["#ffd27a", "#ff6a1a"], speed: 60, spread: 2, life: 0.4, grav: 200 });
        return;
    }
    player.wallJumpsLeft = maxWallJumps();
    player.gloveJumpsLeft = run.gloveJumps;
    player.lastWallJumpSide = 0;
    player.lastBounceSide = 0;
    if (p.type === "bouncy") {
        player.vy = -JUMP_V * 1.4 * adrenalineMul();
        player.onGround = false;
        player.standingPlatform = null;
        p.squash = 0.15;
        Sound.play("bounce");
        spawn(player.x + PLAYER_W / 2, p.y, 10, { col: ["#5ef09a", "#b8ffd6"], speed: 60, spread: 1.8, life: 0.45 });
    } else {
        player.vy = 0;
        player.onGround = true;
        player.standingPlatform = p;
        if (!wasGround && fallSpeed > 160) {
            Sound.play("land");
            spawn(player.x + PLAYER_W / 2, p.y, 6, { col: DUST, speed: 30, spread: 2.6, life: 0.35, jitter: 8 });
        }
        if (p.type === "crumbling" && p.crumbleTimer === null) { p.crumbleTimer = CRUMBLE_DELAY; Sound.play("crumble"); }
        chaosRubberLand(fallSpeed);                      // kaos: Gumeni lik odskace od poda
    }

    if (p.row > run.lastLandedRow) {
        const skip = p.row - run.lastLandedRow - 1;
        if (skip > 0) {
            showComboPopup(skip);
            Sound.play("combo", skip);
        }
        run.lastLandedRow = p.row;
    }
}

// ===== CRTANJE =====
function render() {
    if (!player) return;
    const shakeOff = shake > 0 ? Math.round((Math.random() - 0.5) * 5) : 0;
    const camY = Math.round(camera.top) + shakeOff;
    const bgCam = Math.round(camera.top * BG_PARALLAX);

    // --- pozadina po zonama: iznad svakog poda s trgovinom toranj je tamniji i razruseniji.
    // Granica je tocno na gornjem rubu poda, pa je sam pod prekriva.
    const segments = [];
    let segTop = 0, segZone = zoneAtWorldY(camY);
    run.shopYs.slice().sort((a, b) => a - b).forEach(b => {
        const sy = Math.round(b) - camY;
        if (sy > 0 && sy < VH && b > camY) {
            segments.push([segTop, sy, segZone]);
            segTop = sy;
            segZone = Math.max(0, segZone - 1);
        }
    });
    segments.push([segTop, VH, segZone]);
    segments.forEach(([top, bottom, zone]) => {
        g.save();
        g.beginPath();
        g.rect(0, top, VW, bottom - top);
        g.clip();
        drawBackground(zone, camY, bgCam);
        g.restore();
    });

    // --- razbijena greda na granici zona (u stilu bioma iznad nje) ---
    run.shopYs.forEach((b, i) => {
        const sy = Math.round(b) - camY;
        if (sy < -30 || sy > VH + 30) return;
        const bz = zoneBiome(i + 1).key;
        const beam = (bz === "castle" || bz === "ruins") ? ZONE_BEAM : biomeTextures(bz).beam;
        g.drawImage(beam, OX + INNER_L, sy - ZONE_BEAM.offY);
    });

    // --- trgovac s kolima, konjem i neonskim znakom ---
    platforms.forEach(p => { if (p.shop) drawShopScene(p, camY); });
    drawArenaSeal(camY);

    // --- oznake visine na lijevom stupu ---
    platforms.forEach(p => {
        if (p.row % 10 !== 0 || p.row === 0) return;
        const sy = p.y - camY - 4;
        if (sy < -10 || sy > VH) return;
        const str = String(Math.floor(-p.y / PIXELS_PER_METER));
        const pw = str.length * 4 + 3;
        const px0 = OX + Math.max(1, Math.floor((16 - pw) / 2));
        R(g, px0 - 1, sy - 1, pw + 2, 9, "#1a1b20");
        R(g, px0, sy, pw, 7, "#8a6a2e");
        R(g, px0, sy, pw, 1, "#c9a24a");
        drawDigits(g, str, px0 + 2, sy + 1, "#f6e2a8");
    });

    // --- platforme ---
    platforms.forEach(p => {
        if (p.removed) return;
        const sy = Math.round(p.y) - camY;
        if (sy < -40 || sy > VH + 4) return;
        let sx = OX + Math.round(p.x);
        if (p.type === "crumbling" && p.crumbleTimer !== null) sx += Math.round(Math.sin(time * 70) * 1);
        if (p.type === "moving") drawChains(sx, sy, p.width, p.sprite.theme);
        const img = (p.type === "bouncy" && p.squash > 0) ? p.sprite.img2 : p.sprite.img;
        g.drawImage(img, sx, sy - PLAT_TOP);
        if (p.burning > 0) {                         // platforma koju je zapalio Lavni Crv
            for (let x = 2; x < p.width - 2; x += 3) {
                const h = 3 + Math.round((Math.sin(time * 18 + x) + 1) * 2);
                R(g, sx + x, sy - h, 2, h, (x + Math.floor(time * 20)) % 6 < 3 ? "#ffd27a" : "#ff6a1a");
            }
            glowsDraw(GLOW_LAVA, sx + p.width / 2, sy - 2, 0.6);
        }
        if (p.cratered) { R(g, sx + p.width / 2 - 5, sy, 10, 3, "#1a1010"); P(g, sx + p.width / 2 - 2, sy + 1, "#ff6a1a"); }
        if (img.lanternX !== undefined) {
            glowsDraw(GLOW_CANDLE, sx + img.lanternX, sy - PLAT_TOP + img.lanternY, 0.3 + Math.sin(time * 6 + p.row) * 0.04);
        }
        if (p.type === "bouncy") {
            glowsDraw(GLOW_GREEN, sx + p.width / 2, sy + 2, 0.22 + Math.sin(time * 3 + p.row) * 0.08);
        }
    });

    drawArenaLava(camY);

    // --- cudovista i boss (tijela iza igraca) ---
    drawEnemies(camY, 0);
    drawBoss(camY, 0);

    // --- uze i kuka ---
    drawHook(camY);

    // --- igrac i njegovo oruzje ---
    drawChaosBack(camY);
    drawPlayer(camY);
    drawPowerFx(camY);
    drawPlayerShots(camY);
    drawChaosFront(camY);

    // --- nisan za kuku ---
    drawCrosshair(camY);

    // --- cestice ---
    particles.forEach(p => {
        g.globalAlpha = Math.min(1, p.life / p.max * 1.5);
        g.fillStyle = p.col;
        g.fillRect(OX + Math.round(p.x), Math.round(p.y) - camY, p.len || p.size, p.size);
    });
    g.globalAlpha = 1;
    drawFloatTexts(camY);

    // --- upozorenja i projektili (uvijek na vrhu, da se jasno vide) ---
    drawEnemies(camY, 1);
    drawBoss(camY, 1);
    drawOffscreenWarnings(camY);

    drawSlowmoFx();
    // --- atmosfera ---
    g.drawImage(vignette, 0, 0);

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buf, 0, 0, VW * SCALE, VH * SCALE);
}

function drawPillars(pL, pR, camY, dark, shadow) {
    const PH = pL.height;
    const py0 = -(((camY % PH) + PH) % PH);
    for (let y = py0; y < VH; y += PH) {
        g.drawImage(pL, OX, y);
        g.drawImage(pR, OX + INNER_R, y);
    }
    if (dark > 0) {
        g.fillStyle = "rgba(4,2,6," + (dark * 0.9) + ")";
        g.fillRect(OX, 0, INNER_L, VH);
        g.fillRect(OX + INNER_R, 0, WALL, VH);
    }
    [0.32, 0.2, 0.1, 0.05].forEach((a, i) => {
        g.fillStyle = "rgba(0,0,0," + (a * shadow) + ")";
        g.fillRect(OX + INNER_L + i, 0, 1, VH);
        g.fillRect(OX + INNER_R - 1 - i, 0, 1, VH);
    });
}

function drawBackground(zone, camY, bgCam) {
    const bio = zoneBiome(zone).key;
    if (bio !== "castle" && bio !== "ruins") {               // vulkan, oblaci, svemir (biomes.js)
        drawBiomeScene(bio, zoneLoop(zone), camY);
        g.fillStyle = "rgba(6,6,10," + outsideShade(bio) + ")";
        g.fillRect(0, 0, OX, VH);
        g.fillRect(OX + TOWER_W, 0, VW - OX - TOWER_W, VH);
        const bt = biomeTextures(bio);
        drawPillars(bt.pillarL, bt.pillarR, camY, Math.min(0.3, 0.08 * zoneLoop(zone)), bio === "clouds" ? 0.4 : 1);
        return;
    }
    const tex = zoneTex(zone);
    const zl = zoneLevel(zone);
    // zid u pozadini (cigla)
    const BT = tex.brick, TS = BT.width;
    const sx0 = ((OX % TS) + TS) % TS - TS;
    const sy0 = -(((bgCam % TS) + TS) % TS);
    for (let y = sy0; y < VH; y += TS) for (let x = sx0; x < VW; x += TS) g.drawImage(BT, x, y);

    // dekoracije
    const c0 = Math.floor(bgCam / CHUNK_H) - 1, c1 = Math.floor((bgCam + VH) / CHUNK_H) + 1;
    const glows = [];
    for (let ci = c0; ci <= c1; ci++) getChunk(ci, zl).forEach(it => drawBgItem(it, bgCam, glows));

    // tama razrusenog tornja (prije svjetla, da svijece i dalje svijetle)
    const dark = zoneDark(zone);
    if (dark > 0) { g.fillStyle = "rgba(4,2,6," + dark + ")"; g.fillRect(0, 0, VW, VH); }

    g.globalCompositeOperation = "lighter";
    glows.forEach(gl => { g.globalAlpha = gl.a; g.drawImage(gl.img, gl.x - gl.img.width / 2, gl.y - gl.img.height / 2); });
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";

    // prostor izvan tornja je u dubokoj sjeni
    g.fillStyle = "rgba(6,6,10,0.62)";
    g.fillRect(0, 0, OX, VH);
    g.fillRect(OX + TOWER_W, 0, VW - OX - TOWER_W, VH);

    // zidovi tornja (stupovi)
    drawPillars(tex.pillarL, tex.pillarR, camY, dark, 1);
}

// Putujuci trgovac: neonska strelica "SHOP" (Las Vegas stil) pokazuje prema kolima.
function drawShopScene(p, camY) {
    const fy = Math.round(p.y) - camY;          // gornji rub poda na ekranu
    if (fy < -10 || fy > VH + 120) return;
    const X = OX;

    // --- neonski znak na stupu ---
    const S = NEON_SIGN;
    const sx = X + 34, sy = fy - 86;
    // stup i podnozje
    R(g, sx + 18, sy + 34, 3, fy - (sy + 34), "#2a2c33");
    R(g, sx + 18, sy + 34, 1, fy - (sy + 34), "#5a5e68");
    R(g, sx + 14, fy - 3, 11, 3, "#3a3d45"); R(g, sx + 14, fy - 3, 11, 1, "#6b6e77");
    // drugi nosac
    R(g, sx + 50, sy + 34, 2, 6, "#2a2c33");
    g.drawImage(S.board, sx, sy);
    // natpis: neon tu i tamo zatreperi kao pravi stari znak
    const flick = hash2(Math.floor(time * 14), 7) < 0.035;
    g.drawImage(flick ? S.textOff : S.textOn, sx, sy);
    if (!flick) {
        const pulse = 0.55 + Math.sin(time * 4) * 0.08;
        glowsDraw(GLOW_PINK, sx + 35, sy + 21, pulse);
        glowsDraw(GLOW_PINK, sx + 20, sy + 21, pulse * 0.5);
        glowsDraw(GLOW_PINK, sx + 50, sy + 21, pulse * 0.5);
    }
    // zaruljice koje "trce" oko ruba prema vrhu strelice
    const chase = Math.floor(time * 10);
    S.bulbs.forEach(([bx, by], i) => {
        const on = (i + 300 - chase) % 3 !== 0;
        P(g, sx + bx, sy + by, on ? "#fff2a0" : "#6a5020");
        if (on && i % 2 === 0) glowsDraw(GLOW_GOLD, sx + bx, sy + by, 0.45);
    });

    // --- kola ---
    const cx = X + 158, cy = fy - CART_SPRITE.height + 1;
    g.drawImage(CART_SPRITE, cx, cy);
    const [lx, ly] = CART_SPRITE.lantern;
    glowsDraw(GLOW_CANDLE, cx + lx, cy + ly, 0.35 + Math.sin(time * 6) * 0.05);

    // --- konj (mase repom, povremeno spusti glavu) ---
    const hf = Math.sin(time * 0.7) > 0.85 ? 2 : (Math.floor(time * 2.5) % 5 === 0 ? 1 : 0);
    const horse = HORSE_FRAMES[hf];
    g.drawImage(horse, X + 220, fy - horse.height + 3);

    // --- prodavac (mase kad si blizu) ---
    const near = Math.abs(player.x + PLAYER_W / 2 - 150) < 70 && Math.abs(player.y + PLAYER_H - p.y) < 40;
    const mf = near && Math.floor(time * 4) % 2 === 0 ? 1 : 0;
    g.drawImage(MERCHANT_FRAMES[mf], X + 142, fy - 18);
}

function drawHook(camY) {
    const h = player.hook;
    if (!h) return;
    const a = h.state === "attached" ? hookAnchor(h) : { x: h.x, y: h.y };
    const px0 = OX + Math.round(player.x + PLAYER_W / 2), py0 = Math.round(player.y + PLAYER_H / 2) - camY;
    const hx = OX + Math.round(a.x), hy = Math.round(a.y) - camY;
    // uze: dvobojno da izgleda upleteno
    const dx = hx - px0, dy = hy - py0, len = Math.max(1, Math.hypot(dx, dy));
    for (let i = 0; i <= len; i += 1) {
        const x = Math.round(px0 + dx * i / len), y = Math.round(py0 + dy * i / len);
        P(g, x, y, (Math.floor(i / 2) % 2) ? "#8a6a40" : "#c9a46a");
    }
    // kuka (trokraka kandza)
    R(g, hx - 1, hy - 1, 3, 3, "#5a5e68");
    P(g, hx, hy, "#c3c8d0");
    P(g, hx - 2, hy - 2, "#8a909b"); P(g, hx + 2, hy - 2, "#8a909b"); P(g, hx - 2, hy + 2, "#8a909b"); P(g, hx + 2, hy + 2, "#8a909b");
}

function drawCrosshair(camY) {
    if (state !== "playing" || !run.hook || !mouse.inside) return;
    const mx = Math.round(mouse.x), my = Math.round(mouse.y);
    const pcx = OX + player.x + PLAYER_W / 2, pcy = player.y + PLAYER_H / 2 - camY;
    const inRange = Math.hypot(mx - pcx, my - pcy) <= run.hook.range;
    const ready = player.hookCd <= 0 && !player.hook;
    const col = !ready ? "#6b6e77" : (inRange ? "#7dffb4" : "#ff8a6a");
    // crveni CSS nisan ostaje u sredini; oko njega 4 kutna ugla u boji dometa kuke
    const o = ready ? 6 + (Math.floor(time * 4) % 2) : 6;
    g.fillStyle = col;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
        const cx = mx + sx * o, cy = my + sy * o;
        g.fillRect(sx > 0 ? cx - 2 : cx, cy, 3, 1);
        g.fillRect(cx, sy > 0 ? cy - 2 : cy, 1, 3);
    });
}

function glowsDraw(img, x, y, a) {
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = Math.max(0, a);
    g.drawImage(img, Math.round(x - img.width / 2), Math.round(y - img.height / 2));
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
}

function drawBgItem(it, bgCam, glows) {
    const x = OX + it.x, y = it.y - bgCam;
    if (it.kind === "spider") {
        const len = Math.round(it.len * (0.6 + 0.4 * (0.5 + 0.5 * Math.sin(time * it.speed + it.phase))));
        if (y + len + 8 < 0 || y > VH) return;
        g.fillStyle = "rgba(200,205,212,0.45)";
        g.fillRect(x + 3, y, 1, len);
        const f = Math.floor(time * 4 + it.phase) % 2;
        g.drawImage(SPIDER_FRAMES[f], x, y + len);
        return;
    }
    if (it.kind === "web") {
        if (y + 16 < 0 || y > VH) return;
        g.drawImage(it.img, x, y);
        return;
    }
    if (y + it.h < 0 || y > VH) return;
    if (it.kind === "candle") {
        g.drawImage(it.sc.c, x, y);
        if (it.lit === false) {
            // ugasena svijeca - samo tanak dim
            it.sc.flames.forEach(([fx, fy], i) => {
                for (let k = 0; k < 4; k++) {
                    const t = (time * 0.8 + it.phase + i * 0.3 + k * 0.25) % 1;
                    g.fillStyle = "rgba(150,150,160," + (0.35 * (1 - t)).toFixed(2) + ")";
                    g.fillRect(x + fx + Math.round(Math.sin(t * 6 + k) * 1.5), y + fy - 2 - Math.round(t * 12), 1, 1);
                }
            });
            return;
        }
        it.sc.flames.forEach(([fx, fy], i) => {
            const fl = Math.sin(time * 9 + it.phase + i * 1.7) + Math.sin(time * 23 + i) * 0.5;
            const tall = fl > 0.6 ? 3 : (fl > -0.6 ? 2 : 1);
            const lean = Math.sin(time * 5 + it.phase + i) > 0.7 ? 1 : 0;
            const bx = x + fx, by = y + fy - 1;
            P(g, bx, by, "#ffb347");
            for (let k = 1; k <= tall; k++) P(g, bx + (k === tall ? lean : 0), by - k, k === tall ? "#ffe27a" : "#ffcf5a");
            P(g, bx, by - 1, "#fff6d0");
            glows.push({ img: GLOW_SMALL, x: bx, y: by - 1, a: 0.55 + fl * 0.08 });
        });
        glows.push({ img: GLOW_CANDLE, x: x + it.w / 2, y: y + 2, a: 0.28 + Math.sin(time * 7 + it.phase) * 0.04 });
        return;
    }
    g.drawImage(it.img, x, y);
    if (it.web) g.drawImage(it.web.img, OX + it.web.x, it.web.y - bgCam);
}

function drawChains(sx, sy, w, theme) {
    if (theme === "space") {                         // lebdeca platforma s potisnicima
        [sx + 4, sx + w - 5].forEach(cx => {
            const fl = 2 + Math.round(Math.random() * 3);
            R(g, cx - 1, sy + 13, 3, 2, "#4a587a");
            R(g, cx, sy + 15, 1, fl, "#7ff6ff"); P(g, cx, sy + 15 + fl, "#ffffff");
            glowsDraw(GLOW_CYAN, cx, sy + 17, 0.35);
        });
        return;
    }
    if (theme === "clouds") {                        // splav na uzetima
        [sx + 4, sx + w - 5].forEach(cx => { for (let y = sy - 4; y > -4; y -= 2) P(g, cx, y, (y % 4) ? "#c8a47a" : "#8a6a4a"); });
        return;
    }
    [sx + 4, sx + w - 5].forEach(cx => {
        for (let y = sy - 6; y > -6; y -= 4) {
            g.fillStyle = "#2b2e35"; g.fillRect(cx - 1, y - 3, 3, 4);
            g.fillStyle = "#7d828d"; g.fillRect(cx - 1, y - 3, 1, 3);
            g.fillStyle = "#4d525d"; g.fillRect(cx, y - 2, 1, 1);
        }
    });
}

function drawPlayer(camY) {
    const p = player;
    let key;
    let facing = p.facing;
    if (p.onGround) {
        if (Math.abs(p.vx) > 8) {
            const fps = 8 + Math.abs(p.vx) / 14;
            key = "run" + (Math.floor(p.animT * fps) % 4);
        } else {
            key = "idle" + (Math.floor(p.animT * 1.6) % 2);
        }
    } else if (p.wallSliding) {
        key = "wall";
        facing = -p.touchWall;
    } else if (p.vy < -40) {
        key = "jump";
    } else {
        key = "fall" + (Math.floor(p.animT * 10) % 2);
    }
    const fk = facing < 0 ? "l" : "r";
    const spr = curFrames()[key][fk];
    p._ak = key; p._fk = fk;                          // za kaos sjenu
    const sx = OX + Math.round(p.x) - 3;
    const sy = Math.round(p.y) - camY - 2;

    // zeleni "duhovi" iza ninje nakon boost skoka
    p.trail.forEach(t => {
        g.globalAlpha = Math.min(0.55, t.life * 2.2);
        g.drawImage(ninjaSilhouette(key, fk), OX + Math.round(t.x) - 3, Math.round(t.y) - camY - 2);
    });
    g.globalAlpha = 1;

    // pun boost: ninja pulsira zelenim svjetlom
    if (p.boostReady) {
        glowsDraw(GLOW_GREEN, sx + 8, sy + 9, 0.45 + Math.sin(time * 14) * 0.15);
    }
    // mala sjena na platformi
    if (p.onGround) { g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(sx + 4, sy + 16, 8, 1); }
    // nakon udarca ninja trepce dok je neranjiv
    g.globalAlpha = chaosPlayerAlpha();                // kockica: nevidljivost
    if (!(p.invuln > 0 && Math.floor(time * 16) % 2 === 0)) g.drawImage(spr, sx, sy);
    g.globalAlpha = 1;
    if (p.slowT > 0) {                               // paukova mreza na ninji
        g.globalAlpha = Math.min(1, p.slowT);
        line(g, sx + 3, sy + 3, sx + 12, sy + 14, "#eef2f8"); line(g, sx + 12, sy + 3, sx + 3, sy + 14, "#eef2f8");
        line(g, sx + 2, sy + 9, sx + 13, sy + 9, "#cfd6e2");
        g.globalAlpha = 1;
    }
    if (p.boostReady && Math.floor(time * 10) % 2 === 0) {
        // bljesak obruba dok je boost spreman
        g.globalAlpha = 0.35;
        g.drawImage(ninjaSilhouette(key, fk), sx, sy);
        g.globalAlpha = 1;
    }

    // traka cooldowna kuke ispod nogu
    if (run.hook && p.hookCd > 0 && !p.hook) {
        const bw = 12, bx = sx + 2, by = sy + 18;
        const fill = 1 - p.hookCd / run.hook.cd;
        R(g, bx - 1, by - 1, bw + 2, 3, "#0a0b10");
        R(g, bx, by, Math.round(bw * fill), 1, "#c9a46a");
    }

    // traka punjenja iznad glave
    if (p.boostCharge > 0 && !p.boostReady) {
        const bw = 12, bx = sx + 2, by = sy - 3;
        R(g, bx - 1, by - 1, bw + 2, 4, "#0a0b10");
        R(g, bx, by, bw, 2, "#1d3a28");
        R(g, bx, by, Math.round(bw * p.boostCharge), 2, p.boostCharge > 0.75 ? "#b8ffd6" : "#3ddc84");
    }
}

const silhouetteCache = {};
function ninjaSilhouette(key, fk) {
    const id = selectedChar + key + fk;
    if (!silhouetteCache[id]) {
        const src = curFrames()[key][fk];
        const { c, g: sg } = makeCanvas(src.width, src.height);
        sg.drawImage(src, 0, 0);
        sg.globalCompositeOperation = "source-atop";
        sg.fillStyle = "#7dffb4";
        sg.fillRect(0, 0, src.width, src.height);
        silhouetteCache[id] = c;
    }
    return silhouetteCache[id];
}

// ===== START =====
goMainMenu();
requestAnimationFrame(frame);
// teksture ostalih bioma pripremi unaprijed (jedna po jedna), da ne zastane usred igre
BIOMES.forEach((b, i) => setTimeout(() => biomeTextures(b.key), 400 + i * 150));
