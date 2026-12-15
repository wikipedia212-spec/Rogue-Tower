// ===== Rogue Tower - ART =====
// Sva grafika je proceduralni pixel-art na mrezi 16x16. Sve se crta jednom u male
// offscreen canvase (teksture, spriteovi, slike, prozori...) pa se u igri samo kopira.

const TILE = 16;

function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, w);
    c.height = Math.max(1, h);
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    return { c, g };
}

function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function hash2(a, b) {
    let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function irand(rng, a, b) { return a + Math.floor(rng() * (b - a + 1)); }
function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }

// ----- boje -----
function hexToRgb(h) {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function c255(v) { return Math.max(0, Math.min(255, Math.round(v))); }
function rgbToHex(r, g, b) {
    return "#" + ((1 << 24) | (c255(r) << 16) | (c255(g) << 8) | c255(b)).toString(16).slice(1);
}
function shade(hex, amt) {
    const [r, g, b] = hexToRgb(hex);
    if (amt >= 0) return rgbToHex(r + (255 - r) * amt, g + (255 - g) * amt, b + (255 - b) * amt);
    return rgbToHex(r * (1 + amt), g * (1 + amt), b * (1 + amt));
}
function mix(h1, h2, t) {
    const a = hexToRgb(h1), b = hexToRgb(h2);
    return rgbToHex(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
}

function P(g, x, y, c) { g.fillStyle = c; g.fillRect(x, y, 1, 1); }
function R(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }

function line(g, x0, y0, x1, y1, c) {
    x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    g.fillStyle = c;
    for (;;) {
        g.fillRect(x0, y0, 1, 1);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
    }
}

function spriteFromStrings(rows, pal, flip) {
    const h = rows.length, w = rows[0].length;
    const { c, g } = makeCanvas(w, h);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const ch = rows[y][flip ? w - 1 - x : x];
            if (ch !== "." && pal[ch]) P(g, x, y, pal[ch]);
        }
    }
    return c;
}

function flipCanvas(src) {
    const { c, g } = makeCanvas(src.width, src.height);
    g.translate(src.width, 0);
    g.scale(-1, 1);
    g.drawImage(src, 0, 0);
    return c;
}

// =====================================================================
// NINJA
// =====================================================================
const NINJA_PAL = {
    k: "#0a0b10", // obrub
    b: "#252a3a", // odijelo
    B: "#3c4562", // odsjaj odijela
    s: "#e2a982", // koza oko ociju
    g: "#1d5530", // tamno zelena traka
    G: "#2f7f47", // odsjaj trake
    d: "#123a20"  // repovi trake / pojas
};

const NINJA_HEAD = [
    "................",
    "................",
    "....kkkkkkkk....",
    "...kbBBBbbbbk...",
    "...kBbbbbbbbk...",
    "...kGGGGGGGGk...",
    "...kggggggggk...",
    "...kbbssssssk...",
    "...kbbskssksk...",
    "...kbbbbbbbbk..."
];

const NINJA_BODY = {
    idle: [
        "....kbbbbbbk....",
        "...kBbbbbbbBk...",
        "...kbddddddbk...",
        "....kbbbbbbk....",
        "....kbbkkbbk....",
        "....kkk..kkk...."
    ],
    run1: [
        "....kbbbbbbk....",
        "...kBbbbbbbbkk..",
        "...kbddddddbBk..",
        "....kbbbbbbk....",
        "...kbbk..kbbk...",
        "..kkk.....kkk..."
    ],
    run2: [
        "....kbbbbbbk....",
        "...kBbbbbbbBk...",
        "...kbddddddbk...",
        "....kbbbbbbk....",
        ".....kbbbbk.....",
        ".....kkkkkk....."
    ],
    run3: [
        "....kbbbbbbk....",
        "..kkbbbbbbbBk...",
        "..kBbddddddbk...",
        "....kbbbbbbk....",
        "....kbbk.kbbk...",
        "...kkk...kkk...."
    ],
    jump: [
        "..k.kbbbbbbk.k..",
        "..kBbbbbbbbbBk..",
        "...kbddddddbk...",
        "....kbbbbbbk....",
        "....kbbbbbbk....",
        ".....kk..kk....."
    ],
    fall: [
        "....kbbbbbbk....",
        ".kkBbbbbbbbbBkk.",
        "...kbddddddbk...",
        "....kbbbbbbk....",
        "....kbk..kbk....",
        "...kk.....kk...."
    ],
    wall: [
        "....kbbbbbbk....",
        ".kkBbbbbbbbbk...",
        "...kbddddddbk...",
        "....kbbbbbbk....",
        "....kbbk.kbk....",
        "....kkk..kk....."
    ]
};

// repovi trake za glavu (x, y, boja) - lik gleda desno pa repovi idu ulijevo
const NINJA_TAILS = {
    hangA:   [[2, 5, "g"], [2, 6, "d"], [1, 6, "d"], [1, 7, "d"], [0, 8, "d"], [2, 7, "d"]],
    hangB:   [[2, 5, "g"], [2, 6, "d"], [1, 6, "d"], [0, 7, "d"], [1, 8, "d"], [2, 7, "d"]],
    streamA: [[2, 5, "g"], [1, 5, "d"], [0, 5, "d"], [2, 6, "d"], [1, 6, "d"], [0, 7, "d"]],
    streamB: [[2, 5, "g"], [1, 5, "d"], [0, 4, "d"], [2, 6, "d"], [1, 7, "d"], [0, 6, "d"]],
    up:      [[2, 5, "g"], [2, 6, "d"], [2, 7, "d"], [1, 8, "d"], [1, 9, "d"], [0, 10, "d"]]
};

function buildNinjaFrame(bodyKey, tailKey) {
    const rows = NINJA_HEAD.concat(NINJA_BODY[bodyKey]).map(r => r.split(""));
    NINJA_TAILS[tailKey].forEach(([x, y, ch]) => { if (rows[y][x] === ".") rows[y][x] = ch; });
    return rows.map(r => r.join(""));
}

const NINJA_FRAMES = {};
(function buildNinja() {
    const defs = {
        idle0: ["idle", "hangA"], idle1: ["idle", "hangB"],
        run0: ["run1", "streamA"], run1: ["run2", "streamB"], run2: ["run3", "streamA"], run3: ["run2", "streamB"],
        jump: ["jump", "up"], fall0: ["fall", "streamA"], fall1: ["fall", "streamB"],
        wall: ["wall", "hangA"]
    };
    Object.keys(defs).forEach(k => {
        const rows = buildNinjaFrame(defs[k][0], defs[k][1]);
        NINJA_FRAMES[k] = { r: spriteFromStrings(rows, NINJA_PAL, false), l: spriteFromStrings(rows, NINJA_PAL, true) };
    });
})();

// =====================================================================
// POZADINA: siva cigla dvorca
// =====================================================================
const BRICK_COLORS = ["#4d5058", "#53565e", "#585b63", "#4a4c53", "#5c5e65", "#505259", "#56585d"];
const MORTAR = "#202127";

function makeBrickParams(rng, ruin) {
    let base = pick(rng, BRICK_COLORS);
    if (rng() < 0.09) base = mix(base, "#5c5246", 0.55);
    if (rng() < 0.07 + 0.2 * ruin) base = shade(base, -0.2);
    if (rng() < 0.05) base = mix(base, "#47544a", 0.35);
    if (ruin > 0) base = shade(mix(base, "#3d3532", 0.3 * ruin), -0.28 * ruin - (rng() < 0.2 * ruin ? 0.2 : 0));
    const specks = [];
    const n = irand(rng, 3, 9);
    for (let i = 0; i < n; i++) specks.push([irand(rng, 1, 13), irand(rng, 1, 5), rng() < 0.55 ? -0.13 : 0.1]);
    let crack = null;
    if (rng() < 0.1 + 0.3 * ruin) {
        crack = [];
        let cx = irand(rng, 2, 12);
        for (let cy = 0; cy < 7; cy++) {
            crack.push([cx, cy]);
            cx = Math.max(1, Math.min(13, cx + irand(rng, -1, 1)));
        }
    }
    const chip = rng() < 0.14 + 0.3 * ruin ? irand(rng, 0, 3) : -1;
    const missing = rng() < 0.07 * ruin;
    return { base, specks, crack, chip, missing };
}

function drawBrick(g, x0, y0, b) {
    if (b.missing) { // ispala cigla - rupa u zidu
        R(g, x0 - 1, y0 - 1, 17, 9, "#08080b");
        R(g, x0 - 1, y0 - 1, 17, 1, "#030304");
        R(g, x0 - 1, y0 + 7, 17, 1, "#2a2a30");
        P(g, x0 + 3, y0 + 6, "#3a3538"); P(g, x0 + 4, y0 + 6, "#2c282a"); P(g, x0 + 9, y0 + 6, "#3a3538");
        return;
    }
    R(g, x0, y0, 15, 7, b.base);
    R(g, x0, y0, 15, 1, shade(b.base, 0.13));
    R(g, x0, y0 + 1, 1, 5, shade(b.base, 0.07));
    R(g, x0, y0 + 6, 15, 1, shade(b.base, -0.24));
    R(g, x0 + 14, y0 + 1, 1, 5, shade(b.base, -0.15));
    b.specks.forEach(s => P(g, x0 + s[0], y0 + s[1], shade(b.base, s[2])));
    if (b.crack) b.crack.forEach(p => P(g, x0 + p[0], y0 + p[1], shade(b.base, -0.42)));
    if (b.chip >= 0) {
        const cx = (b.chip & 1) ? x0 + 13 : x0;
        const cy = (b.chip & 2) ? y0 + 5 : y0;
        R(g, cx, cy, 2, 2, MORTAR);
    }
}

function buildBrickTexture(ruin) {
    ruin = ruin || 0;
    const S = 256;
    const { c, g } = makeCanvas(S, S);
    const rng = mulberry32(9127 + Math.round(ruin * 1000));
    R(g, 0, 0, S, S, ruin > 0 ? shade(MORTAR, -0.4 * ruin) : MORTAR);
    const missingList = [];
    for (let row = 0; row < S / 8; row++) {
        const off = (row % 2) * 8;
        for (let bx = 0; bx < S / 16; bx++) {
            const x0 = bx * 16 + off, y0 = row * 8;
            const b = makeBrickParams(rng, ruin);
            if (b.missing && (x0 + 16 > S || row === 0 || row === S / 8 - 1)) b.missing = false;
            if (b.missing) { missingList.push([x0, y0, b]); continue; }
            drawBrick(g, x0, y0, b);
            if (x0 + 16 > S) drawBrick(g, x0 - S, y0, b);
        }
    }
    missingList.forEach(([x0, y0, b]) => drawBrick(g, x0, y0, b));
    if (ruin > 0) {
        // dugacke pukotine kroz vise cigli
        const nCracks = Math.round(6 * ruin);
        for (let k = 0; k < nCracks; k++) {
            let x = irand(rng, 10, S - 10), y = irand(rng, 4, S - 60);
            const len = irand(rng, 20, 50);
            for (let j = 0; j < len && x > 1 && x < S - 2 && y < S - 1; j++) {
                P(g, x, y, "#09090b");
                P(g, x + 1, y, "rgba(120,115,120,0.25)");
                x += irand(rng, -1, 1); y++;
            }
        }
        // cadj i mrlje od dima
        const nSoot = Math.round(10 * ruin);
        for (let k = 0; k < nSoot; k++) {
            const cx = irand(rng, 12, S - 12), cy = irand(rng, 12, S - 12), r = irand(rng, 5, 11);
            for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
                const d = (x * x + y * y) / (r * r);
                if (d < 1 && hash2(cx + x, cy + y) > d * 0.9) { g.fillStyle = "rgba(5,4,6,0.22)"; g.fillRect(cx + x, cy + y, 1, 1); }
            }
        }
    }
    return c;
}

// "Unistava" gotov sprite: tamnije, isprane boje, okrhnuti rubovi, pukotine i cadj.
function ruinSprite(c, ruin, rng) {
    if (!ruin || ruin <= 0) return c;
    const g = c.getContext("2d");
    const w = c.width, h = c.height;
    const img = g.getImageData(0, 0, w, h);
    const d = img.data;
    const dark = 1 - 0.45 * ruin, desat = 0.4 * ruin;
    for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
        d[i] = c255((d[i] + (l - d[i]) * desat) * dark + 4 * ruin);
        d[i + 1] = c255((d[i + 1] + (l - d[i + 1]) * desat) * dark);
        d[i + 2] = c255((d[i + 2] + (l - d[i + 2]) * desat) * dark);
    }
    g.putImageData(img, 0, 0);
    const opaque = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0;
    // okrhnuti rubovi (gore i dolje)
    const chips = Math.max(1, Math.round(w / 14 * ruin));
    for (let k = 0; k < chips; k++) {
        const x = irand(rng, 0, w - 3);
        let top = -1, bot = -1;
        for (let y = 0; y < h; y++) if (opaque(x, y)) { if (top < 0) top = y; bot = y; }
        if (top < 0) continue;
        const cw = irand(rng, 1, 3), ch = irand(rng, 1, 2);
        if (rng() < 0.5) g.clearRect(x, top, cw, ch);
        else g.clearRect(x, bot - ch + 1, cw, ch);
    }
    // pukotine
    const cracks = Math.max(1, Math.round(w / 22 * ruin));
    for (let k = 0; k < cracks; k++) {
        let x = irand(rng, 1, w - 2), y = 0;
        while (y < h && !opaque(x, y)) y++;
        const len = irand(rng, 4, Math.max(5, h));
        for (let j = 0; j < len && y < h; j++, y++) {
            if (opaque(x, y)) { g.fillStyle = "rgba(6,5,6,0.8)"; g.fillRect(x, y, 1, 1); }
            if (rng() < 0.5) x = Math.max(0, Math.min(w - 1, x + irand(rng, -1, 1)));
        }
    }
    // cadj
    g.globalCompositeOperation = "source-atop";
    const soot = Math.round(w / 10 * ruin);
    for (let k = 0; k < soot; k++) {
        const cx = irand(rng, 0, w - 1), cy = irand(rng, 0, h - 1);
        for (let j = 0; j < 8; j++) { g.fillStyle = "rgba(8,6,8,0.35)"; g.fillRect(cx + irand(rng, -2, 2), cy + irand(rng, -1, 1), 1, 1); }
    }
    g.globalCompositeOperation = "source-over";
    return c;
}

// stupovi (zidovi tornja) - veliki klesani blokovi
function buildPillarTexture() {
    const H = 96;
    const { c, g } = makeCanvas(16, H);
    const rng = mulberry32(4411);
    R(g, 0, 0, 16, H, "#1b1c21");
    for (let i = 0; i < H / 16; i++) {
        const y0 = i * 16;
        const parts = (i % 2 === 0) ? [[0, 16]] : [[0, 9], [9, 7]];
        parts.forEach(([px0, pw]) => {
            const base = shade(pick(rng, ["#71747d", "#6b6e77", "#767982", "#686b73"]), (rng() - 0.5) * 0.06);
            R(g, px0, y0, pw - 1, 15, base);
            R(g, px0, y0, pw - 1, 1, shade(base, 0.22));
            R(g, px0, y0 + 1, 1, 13, shade(base, 0.12));
            R(g, px0, y0 + 14, pw - 1, 1, shade(base, -0.3));
            R(g, px0 + pw - 2, y0 + 1, 1, 13, shade(base, -0.18));
            for (let k = 0; k < 7; k++) P(g, px0 + irand(rng, 1, pw - 3), y0 + irand(rng, 1, 13), shade(base, rng() < 0.5 ? -0.14 : 0.1));
            if (rng() < 0.3) {
                let cx = px0 + irand(rng, 2, pw - 3);
                for (let cy = y0 + irand(rng, 1, 5); cy < y0 + 13; cy++) {
                    P(g, cx, cy, shade(base, -0.45));
                    if (rng() < 0.4) cx = Math.max(px0 + 1, Math.min(px0 + pw - 3, cx + irand(rng, -1, 1)));
                }
            }
        });
    }
    // unutarnji rub prema tornju je u sjeni
    for (let y = 0; y < H; y++) {
        P(g, 15, y, "#16171b");
        g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(13, y, 2, 1);
    }
    return c;
}

// =====================================================================
// DEKORACIJE POZADINE
// =====================================================================

// ----- prozor s lukom, nocno nebo, resetke -----
function buildWindow(rng, w, h, ruin) {
    ruin = ruin || 0;
    const W2 = w + 4, H2 = h + 5;
    const { c, g } = makeCanvas(W2, H2);
    const ox = 2;
    const cxp = ox + w / 2;
    const ro = w / 2, ri = w / 2 - 3;
    const topO = 0, topI = 3;
    const bot = h - 1;

    function region(x, y, r, top, bottom, insetX) {
        if (y < top || y > bottom) return false;
        const dx = x + 0.5 - cxp;
        const dy = y + 0.5 - (top + r);
        if (dy < 0) return dx * dx + dy * dy <= r * r;
        return Math.abs(dx) <= r - insetX;
    }
    const inOuter = (x, y) => region(x, y, ro, topO, bot, 0);
    const inInner = (x, y) => region(x, y, ri, topI, bot - 2, 0);

    const stones = ["#7a7d86", "#71747d", "#80838c", "#75787f", "#6c6f77"];
    function sector(x, y) {
        const dx = x + 0.5 - cxp, dy = y + 0.5 - (topO + ro);
        if (dy < 0) return Math.floor((Math.atan2(dy, dx) + Math.PI) / (Math.PI / 6));
        return 100 + Math.floor((y - (topO + ro)) / 7) * 2 + (dx < 0 ? 0 : 1);
    }

    // okvir od kamenih blokova
    for (let y = 0; y <= bot; y++) {
        for (let x = 0; x < W2; x++) {
            if (!inOuter(x, y) || inInner(x, y)) continue;
            const s = sector(x, y);
            let col = stones[Math.floor(hash2(s, 77) * stones.length)];
            const edge = !inOuter(x - 1, y) || !inOuter(x + 1, y) || !inOuter(x, y - 1);
            if ((inOuter(x, y - 1) && !inInner(x, y - 1) && sector(x, y - 1) !== s) ||
                (inOuter(x - 1, y) && !inInner(x - 1, y) && sector(x - 1, y) !== s)) col = "#3a3b42";
            else if (!inOuter(x, y - 1) || !inOuter(x - 1, y)) col = shade(col, 0.15);
            if (edge && (!inOuter(x + 1, y))) col = shade(col, -0.25);
            if (hash2(x * 7 + y, s) < 0.08) col = shade(col, -0.12);
            P(g, x, y, col);
        }
    }
    // obrub okvira
    for (let y = 0; y <= bot; y++) {
        for (let x = 0; x < W2; x++) {
            if (inOuter(x, y)) continue;
            if (inOuter(x + 1, y) || inOuter(x - 1, y) || inOuter(x, y + 1)) P(g, x, y, "#1c1d22");
        }
    }

    // nocno nebo (dithered trake)
    const sky = ruin > 0
        ? ["#0c0508", "#16080c", "#240c10", "#361214", "#4c1a16"]   // zadimljeno, crvenkasto nebo
        : ["#080c1f", "#0d1433", "#141d47", "#1d2a5a", "#263668"];
    const innerTop = topI, innerBot = bot - 2;
    for (let y = innerTop; y <= innerBot; y++) {
        for (let x = 0; x < W2; x++) {
            if (!inInner(x, y)) continue;
            const t = (y - innerTop) / Math.max(1, innerBot - innerTop) * (sky.length - 1);
            const i0 = Math.floor(t), fr = t - i0;
            const useNext = fr > 0.5 ? ((x + y) % 2 === 0 || fr > 0.75) : (fr > 0.25 && (x + y) % 2 === 0 && (y % 2 === 0));
            P(g, x, y, sky[Math.min(sky.length - 1, i0 + (useNext ? 1 : 0))]);
        }
    }
    // zvijezde
    const nStars = irand(rng, 3, 3 + Math.floor(w / 5));
    for (let i = 0; i < nStars; i++) {
        const x = irand(rng, 0, W2 - 1), y = irand(rng, innerTop, innerBot - 6);
        if (inInner(x, y)) P(g, x, y, ruin > 0 ? (rng() < 0.6 ? "#ff8a4a" : "#7a3a2a") : (rng() < 0.7 ? "#cfd6ff" : "#fff3b0"));
    }
    // mjesec
    if (ruin > 0 && w >= 20 && rng() < 0.5) { // krvavi mjesec
        const mx = cxp + irand(rng, -3, 3), my = innerTop + ri + irand(rng, -2, 3);
        for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
            if (x * x + y * y <= 7 && inInner(Math.floor(mx + x), my + y)) P(g, Math.floor(mx + x), my + y, x > 0 && y > 0 ? "#8a3020" : "#d0603a");
        }
    } else if (ruin === 0 && rng() < 0.45 && w >= 20) {
        const mx = cxp + irand(rng, -3, 3), my = innerTop + ri + irand(rng, -2, 3);
        for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
            if (x * x + y * y <= 7 && inInner(Math.floor(mx + x), my + y)) {
                const lit = (x + 1.2) * (x + 1.2) + (y + 0.6) * (y + 0.6) > 5 && x > 0;
                P(g, Math.floor(mx + x), my + y, lit ? "#b9b38f" : "#f3eecb");
            }
        }
    }
    // brda u daljini
    let hh = irand(rng, 2, 5);
    for (let x = 0; x < W2; x++) {
        hh = Math.max(1, Math.min(7, hh + irand(rng, -1, 1)));
        for (let y = innerBot - hh; y <= innerBot; y++) if (inInner(x, y)) P(g, x, y, ruin > 0 ? (y === innerBot - hh ? "#3a1410" : "#0a0406") : (y === innerBot - hh ? "#121836" : "#070a18"));
    }
    // dubina - sjena na lijevom i gornjem unutarnjem rubu
    for (let y = innerTop; y <= innerBot; y++) for (let x = 0; x < W2; x++) {
        if (!inInner(x, y)) continue;
        if (!inInner(x - 1, y) || !inInner(x, y - 1)) P(g, x, y, "#2c2d34");
        else if (!inInner(x - 2, y) || !inInner(x, y - 2)) P(g, x, y, "#3a3c44");
    }
    // zeljezne resetke
    const midX = Math.floor(cxp) - 1;
    const transY = Math.floor(innerTop + ri + (innerBot - innerTop - ri) * 0.4);
    // u rusevinama su resetke slomljene: srednja sipka prekinuta i savijena
    const breakY = ruin > 0 ? irand(rng, transY + 2, innerBot - 2) : 9999;
    for (let y = innerTop + 1; y <= innerBot; y++) {
        if (y >= breakY && y < breakY + 3) continue;
        const bend = y > breakY ? Math.min(3, Math.floor((y - breakY) / 2)) : 0;
        if (inInner(midX + bend, y)) { P(g, midX + bend, y, "#3d4049"); P(g, midX + 1 + bend, y, "#15161b"); }
    }
    const transCut = ruin > 0 ? irand(rng, 0, W2 - 1) : -99;
    for (let x = 0; x < W2; x++) {
        if (Math.abs(x - transCut) < 3) continue;
        if (inInner(x, transY)) { P(g, x, transY, "#3d4049"); P(g, x, transY + 1, "#15161b"); }
    }
    if (w >= 24) {
        [Math.floor(cxp - ri / 2) - 1, Math.floor(cxp + ri / 2)].forEach(bx => {
            for (let y = innerTop + 2; y <= innerBot; y++) if (inInner(bx, y) && inInner(bx, y - 2)) P(g, bx, y, "#1a1b20");
        });
    }
    // klupcica (prozorska daska)
    const sy = bot - 1;
    R(g, 0, sy, W2, 1, "#9a9ea7");
    R(g, 0, sy + 1, W2, 2, "#7b7e87");
    R(g, 0, sy + 3, W2, 1, "#4c4e55");
    R(g, 0, sy + 4, W2, 1, "#1c1d22");
    P(g, 0, sy, "#1c1d22"); P(g, W2 - 1, sy, "#1c1d22");
    g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(1, sy + 5, W2 - 2, 1);
    // mahovina na klupcici
    if (rng() < 0.45) {
        const mx = irand(rng, 1, W2 - 6), mw = irand(rng, 3, 7);
        for (let x = mx; x < Math.min(W2 - 1, mx + mw); x++) {
            P(g, x, sy, rng() < 0.5 ? "#4f7a33" : "#3d5f2a");
            if (rng() < 0.4) P(g, x, sy - 1, "#66953f");
            if (rng() < 0.35) P(g, x, sy + 1, "#2f4a22");
            if (rng() < 0.2) { P(g, x, sy + 2, "#2f4a22"); P(g, x, sy + 3, "#2f4a22"); }
        }
    }
    if (ruin > 0) ruinSprite(c, ruin, rng);
    return c;
}

// ----- stare slike: nove (zlatni okvir), stare (izblijedjele) i ostecene (poderane, ogrebane) -----
function paintScene(g, w, h, rng) {
    const kind = irand(rng, 0, 4);
    if (kind === 0) { // pejzaz
        const sunset = rng() < 0.45;
        const skyCols = sunset ? ["#6b3f86", "#c85a5a", "#f08a4b", "#f6c86b"] : ["#4f8fd0", "#6fb7e8", "#9dd0f0", "#c4e4f5"];
        const hor = Math.floor(h * (0.55 + rng() * 0.15));
        for (let y = 0; y < hor; y++) R(g, 0, y, w, 1, skyCols[Math.min(3, Math.floor(y / hor * 4))]);
        const sx = irand(rng, 2, w - 4), sy = irand(rng, 2, Math.max(3, hor - 6));
        for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (x * x + y * y <= 4) P(g, sx + x, sy + y, sunset ? "#ffe9a3" : "#fff8d6");
        let mh = irand(rng, 2, 6);
        const mCol = sunset ? "#4a3560" : "#5d6b8a";
        for (let x = 0; x < w; x++) {
            mh = Math.max(1, Math.min(hor - 2, mh + irand(rng, -1, 1)));
            R(g, x, hor - mh, 1, mh, mCol);
            if (mh > 4) P(g, x, hor - mh, sunset ? "#e8b0a0" : "#eef2f7");
        }
        for (let y = hor; y < h; y++) R(g, 0, y, w, 1, ((y - hor) % 3 === 0) ? "#3b6d2c" : "#4f8a3a");
        if (rng() < 0.8) {
            const tx = irand(rng, 2, w - 4), ty = hor + 1;
            R(g, tx, ty - 2, 1, 3, "#5a3a1e");
            R(g, tx - 1, ty - 5, 3, 3, "#2d5a22"); P(g, tx, ty - 6, "#2d5a22"); P(g, tx - 1, ty - 5, "#3f7a2e");
        }
        if (rng() < 0.5) { // rijeka
            let rx = irand(rng, 2, w - 3);
            for (let y = hor; y < h; y++) { P(g, rx, y, "#7cb7d8"); P(g, rx + 1, y, "#5a98c0"); rx += irand(rng, -1, 1); }
        }
    } else if (kind === 1) { // portret
        const bg = pick(rng, ["#3b2a22", "#1f3a2e", "#2c2440", "#40261f"]);
        R(g, 0, 0, w, h, bg);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const dx = (x - w / 2) / w, dy = (y - h / 2) / h;
            if (dx * dx + dy * dy > 0.18 && (x + y) % 2 === 0) P(g, x, y, shade(bg, -0.35));
        }
        const robe = pick(rng, ["#8e2b2b", "#2b4a8e", "#5a2b7a", "#2b6b4a", "#6b5a2b"]);
        const cx = w / 2, shY = Math.floor(h * 0.66);
        for (let y = shY; y < h; y++) {
            const half = Math.floor(w * 0.26 + (y - shY) * 0.8);
            R(g, Math.floor(cx - half), y, half * 2, 1, robe);
            P(g, Math.floor(cx - half), y, shade(robe, 0.2));
        }
        R(g, Math.floor(cx) - 1, shY, 2, 2, "#e8e0d0");
        const hy = Math.floor(h * 0.42), rx = Math.max(2, w * 0.17), ry = Math.max(3, h * 0.2);
        const hair = pick(rng, ["#3a2416", "#1a1410", "#8a8a8a", "#a8742c"]);
        for (let y = -Math.ceil(ry) - 1; y <= ry; y++) for (let x = -Math.ceil(rx) - 1; x <= rx + 1; x++) {
            const v = (x * x) / (rx * rx) + (y * y) / (ry * ry);
            if (v <= 1) P(g, Math.floor(cx + x), hy + y, x > rx * 0.3 ? "#c48f6a" : "#e2b48c");
            else if (v <= 1.6 && y < 0) P(g, Math.floor(cx + x), hy + y, hair);
        }
        P(g, Math.floor(cx - rx * 0.45), hy, "#20140c"); P(g, Math.floor(cx + rx * 0.35), hy, "#20140c");
        P(g, Math.floor(cx), hy + Math.floor(ry * 0.6), "#8a4a3a");
        if (rng() < 0.35) { // kruna
            const ky = hy - Math.ceil(ry) - 2;
            R(g, Math.floor(cx - rx), ky, Math.ceil(rx * 2), 2, "#e8c040");
            P(g, Math.floor(cx - rx), ky - 1, "#e8c040"); P(g, Math.floor(cx), ky - 1, "#e8c040"); P(g, Math.floor(cx + rx) - 1, ky - 1, "#e8c040");
            P(g, Math.floor(cx), ky, "#c0392b");
        }
    } else if (kind === 2) { // more s brodom
        const hor = Math.floor(h * 0.5);
        for (let y = 0; y < hor; y++) R(g, 0, y, w, 1, y < hor / 2 ? "#5e86b5" : "#8fb3d6");
        for (let y = hor; y < h; y++) R(g, 0, y, w, 1, y < hor + 2 ? "#2f5d8a" : "#24496e");
        for (let i = 0; i < w; i++) if (rng() < 0.35) P(g, irand(rng, 0, w - 1), irand(rng, hor + 1, h - 1), "#a9c9e6");
        const bx = irand(rng, 2, Math.max(2, w - 10));
        R(g, bx, hor - 1, 8, 2, "#5a3a1e"); R(g, bx + 1, hor + 1, 6, 1, "#3e2814");
        R(g, bx + 4, hor - 8, 1, 7, "#3e2814");
        for (let y = 0; y < 6; y++) R(g, bx + 5, hor - 8 + y, Math.floor(y / 2) + 1, 1, "#f1ead8");
        for (let y = 0; y < 5; y++) R(g, bx + 4 - Math.floor(y / 2) - 1, hor - 7 + y, Math.floor(y / 2) + 1, 1, "#ddd3bd");
        P(g, bx + 4, hor - 9, "#b33");
        R(g, irand(rng, 1, w - 6), irand(rng, 1, 4), 4, 1, "#e8eef5");
    } else if (kind === 3) { // dvorac nocu
        for (let y = 0; y < h; y++) R(g, 0, y, w, 1, y < h * 0.4 ? "#141a3a" : "#1f2a52");
        for (let i = 0; i < 5; i++) P(g, irand(rng, 0, w - 1), irand(rng, 0, Math.floor(h * 0.5)), "#dfe6ff");
        const mx = irand(rng, 3, w - 4);
        for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (x * x + y * y <= 4) P(g, mx + x, 4 + y, "#f3eecb");
        const gy = Math.floor(h * 0.78);
        R(g, 0, gy, w, h - gy, "#0e1426");
        const cx = Math.floor(w / 2);
        R(g, cx - 6, gy - 6, 12, 6, "#0a0c16");
        R(g, cx - 7, gy - 11, 3, 11, "#0a0c16"); R(g, cx + 4, gy - 11, 3, 11, "#0a0c16");
        R(g, cx - 1, gy - 14, 3, 8, "#0a0c16");
        for (let x = cx - 6; x < cx + 6; x += 2) P(g, x, gy - 7, "#0a0c16");
        P(g, cx - 6, gy - 12, "#0a0c16"); P(g, cx + 6, gy - 12, "#0a0c16"); P(g, cx, gy - 15, "#0a0c16");
        P(g, cx - 3, gy - 4, "#f5c542"); P(g, cx + 2, gy - 4, "#f5c542"); P(g, cx, gy - 11, "#f5c542"); P(g, cx - 6, gy - 8, "#f5c542");
    } else { // mrtva priroda
        const bg = pick(rng, ["#2a2018", "#1d241c", "#2a1c24"]);
        R(g, 0, 0, w, h, bg);
        const ty = Math.floor(h * 0.68);
        R(g, 0, ty, w, h - ty, "#5a3a1e"); R(g, 0, ty, w, 1, "#7a5230");
        const vx = irand(rng, 2, Math.max(2, w - 8)), vc = pick(rng, ["#3d6aa8", "#a8503d", "#c9c2a8"]);
        const vh = Math.min(ty - 2, irand(rng, 6, 9));
        for (let y = 0; y < vh; y++) {
            const half = y < 2 ? 1 : (y < vh - 2 ? 2 + (y > vh / 2 ? 1 : 0) : 2);
            R(g, vx + 3 - half, ty - vh + y, half * 2, 1, vc);
            P(g, vx + 3 - half, ty - vh + y, shade(vc, 0.3));
        }
        for (let i = 0; i < 3; i++) P(g, vx + 2 + i, ty - vh - 1 - (i % 2), pick(rng, ["#e04848", "#f0d040", "#f0f0f0"]));
        const fruits = irand(rng, 2, 4);
        for (let i = 0; i < fruits; i++) {
            const fx = irand(rng, 2, w - 3), fc = pick(rng, ["#c0392b", "#e67e22", "#d4c430", "#6b2a7a"]);
            R(g, fx - 1, ty - 2, 3, 2, fc); P(g, fx, ty - 3, fc); P(g, fx - 1, ty - 2, shade(fc, 0.4));
        }
    }
}

function agePixels(cv, cond, rng) {
    if (cond === "new") return;
    const g = cv.getContext("2d");
    const img = g.getImageData(0, 0, cv.width, cv.height);
    const d = img.data;
    const desat = cond === "old" ? 0.4 : 0.55;
    const dark = cond === "old" ? 0.82 : 0.68;
    for (let i = 0; i < d.length; i += 4) {
        const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
        let r = d[i] + (l - d[i]) * desat, gg = d[i + 1] + (l - d[i + 1]) * desat, b = d[i + 2] + (l - d[i + 2]) * desat;
        r = r * dark + 14; gg = gg * dark + 8; b = b * dark - 6; // zuti lak
        const n = ((i / 4) * 2654435761 >>> 0) % 100;
        if (n < 6) { r -= 18; gg -= 18; b -= 14; }
        d[i] = c255(r); d[i + 1] = c255(gg); d[i + 2] = c255(b);
    }
    g.putImageData(img, 0, 0);
    // craquelure - fine pukotine boje
    const cracks = cond === "old" ? 3 : 6;
    for (let k = 0; k < cracks; k++) {
        let x = irand(rng, 0, cv.width - 1), y = irand(rng, 0, cv.height - 1);
        const len = irand(rng, 3, 8);
        for (let j = 0; j < len; j++) {
            g.fillStyle = "rgba(20,14,8,0.45)"; g.fillRect(x, y, 1, 1);
            x += irand(rng, -1, 1); y += irand(rng, 0, 1);
        }
    }
    if (cond === "damaged") { // plijesan
        for (let k = 0; k < 4; k++) {
            const mx = irand(rng, 0, cv.width - 1), my = irand(rng, 0, cv.height - 1);
            for (let j = 0; j < 5; j++) { g.fillStyle = "rgba(70,90,60,0.5)"; g.fillRect(mx + irand(rng, -1, 1), my + irand(rng, -1, 1), 1, 1); }
        }
    }
}

function buildPainting(rng, w, h, cond) {
    const top = 8;
    const { c, g } = makeCanvas(w, h + top);
    const FR = {
        new:     { m: "#e2b142", l: "#fbe08a", d: "#9c6c16", o: "#4a3206" },
        old:     { m: "#94743f", l: "#b3925a", d: "#654b24", o: "#2e2210" },
        damaged: { m: "#634b2e", l: "#7d6244", d: "#3f2e1a", o: "#1e150b" }
    }[cond];
    // vrpca i cavao
    const nx = Math.floor(w / 2);
    const brokenString = cond === "damaged" && rng() < 0.5;
    line(g, nx, 1, 3, top, "#3a2f22");
    if (!brokenString) line(g, nx, 1, w - 4, top, "#3a2f22");
    else line(g, w - 4, top, w - 3, top - 3, "#3a2f22");
    R(g, nx - 1, 0, 2, 2, "#8d9199"); P(g, nx - 1, 0, "#c0c4cc");

    // okvir
    R(g, 0, top, w, h, FR.o);
    R(g, 1, top + 1, w - 2, h - 2, FR.m);
    R(g, 1, top + 1, w - 2, 1, FR.l);
    R(g, 1, top + 1, 1, h - 2, FR.l);
    R(g, 1, top + h - 2, w - 2, 1, FR.d);
    R(g, w - 2, top + 1, 1, h - 2, FR.d);
    R(g, 2, top + 2, w - 4, h - 4, FR.d);
    if (cond === "new") {
        // ukrasi u kutovima + uzorak
        [[1, 1], [w - 3, 1], [1, h - 3], [w - 3, h - 3]].forEach(([x, y]) => { R(g, x, top + y, 2, 2, FR.l); P(g, x + 1, top + y + 1, "#fff4c0"); });
        for (let x = 4; x < w - 4; x += 3) P(g, x, top + 1, "#fff1b0");
        for (let x = 4; x < w - 4; x += 3) P(g, x, top + h - 2, FR.m);
    }
    // platno
    const iw = w - 6, ih = h - 6;
    const art = makeCanvas(iw, ih);
    paintScene(art.g, iw, ih, rng);
    agePixels(art.c, cond, rng);
    g.drawImage(art.c, 3, top + 3);
    g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(3, top + 3, iw, 1); g.fillRect(3, top + 3, 1, ih);

    if (cond === "new") {
        // odsjaj laka
        for (let i = 0; i < Math.min(iw, ih) - 2; i++) { g.fillStyle = "rgba(255,255,255,0.13)"; g.fillRect(4 + i, top + ih + 1 - i, 1, 1); }
    }
    if (cond === "old") {
        for (let x = 1; x < w - 1; x++) if (rng() < 0.35) P(g, x, top, "#7d7a72"); // prasina
    }
    if (cond === "damaged") {
        // poderotina - rupa u platnu s presavijenim komadom
        const corner = irand(rng, 0, 3);
        const s = irand(rng, 5, Math.max(6, Math.min(iw, ih) - 3));
        const hole = [];
        for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) {
            const lx = (corner & 1) ? iw - 1 - x : x;
            const ly = (corner & 2) ? ih - 1 - y : y;
            const edge = s + Math.floor(hash2(x * 3 + 11, y * 5 + 7) * 2.5);
            if (lx + ly < edge) hole.push([x, y, lx + ly >= edge - 1]);
        }
        hole.forEach(([x, y, rim]) => P(g, 3 + x, top + 3 + y, rim ? "#d8c7a2" : "#120d08"));
        // presavijeni komad (straznja strana platna)
        for (let i = 0; i < Math.floor(s / 2); i++) {
            for (let j = 0; j < Math.floor(s / 2) - i; j++) {
                const lx = i, ly = j;
                const x = (corner & 1) ? iw - 1 - lx : lx, y = (corner & 2) ? ih - 1 - ly : ly;
                P(g, 3 + x, top + 3 + y, (i + j) % 3 === 0 ? "#b5a27c" : "#c9b690");
            }
        }
        // ogrebotine
        const sc = irand(rng, 2, 4);
        for (let k = 0; k < sc; k++) {
            let x = irand(rng, 0, iw - 1), y = irand(rng, 0, ih - 1);
            const dx = rng() < 0.5 ? 1 : -1, len = irand(rng, 4, 9);
            for (let j = 0; j < len; j++) {
                if (x >= 0 && x < iw && y >= 0 && y < ih) { g.fillStyle = "rgba(225,215,190,0.7)"; g.fillRect(3 + x, top + 3 + y, 1, 1); }
                x += dx; y += (j % 2);
            }
        }
        // odlomljen komad okvira
        const fc = irand(rng, 0, 3);
        const fx = (fc & 1) ? w - 4 : 0, fy = (fc & 2) ? top + h - 4 : top;
        g.clearRect(fx, fy, 4, 4);
        for (let i = 0; i < 4; i++) {
            if (rng() < 0.6) g.clearRect(fx + ((fc & 1) ? -1 : 4), fy + i, 1, 1);
        }
        R(g, (fc & 1) ? fx - 1 : fx + 4, fy + ((fc & 2) ? 0 : 3), 1, 1, "#2a1d10");
    }
    return c;
}

// ----- svijece (zidni svijecnjak i kandelabar) -----
function buildSconce(kind) {
    const iron = "#2a2c33", ironL = "#4c4f59", wax = "#efe4c4", waxD = "#c9bb94", waxL = "#fff8e6";
    if (kind === "single") {
        const { c, g } = makeCanvas(9, 16);
        // zidna ploca
        R(g, 3, 9, 3, 7, iron); P(g, 3, 9, ironL); P(g, 4, 12, "#8a8e98");
        // krak i casica
        R(g, 4, 11, 1, 1, iron);
        R(g, 1, 9, 7, 1, ironL); R(g, 1, 10, 7, 1, iron); R(g, 2, 11, 5, 1, "#1d1e23");
        // svijeca
        R(g, 3, 4, 3, 5, wax); R(g, 5, 4, 1, 5, waxD); P(g, 3, 4, waxL);
        P(g, 2, 6, wax); P(g, 2, 7, waxD); // kapljica voska
        P(g, 4, 3, "#2a2420");
        return { c, flames: [[4, 3]] };
    }
    const { c, g } = makeCanvas(19, 18);
    R(g, 8, 11, 3, 7, iron); P(g, 8, 11, ironL); P(g, 9, 14, "#8a8e98");
    R(g, 2, 11, 15, 1, iron); R(g, 2, 10, 1, 1, iron); R(g, 16, 10, 1, 1, iron);
    R(g, 9, 9, 1, 2, iron);
    [[2, 7], [9, 4], [16, 7]].forEach(([x, ty]) => {
        R(g, x - 2, ty + 5 - (x === 9 ? 0 : 0), 5, 1, ironL);
        R(g, x - 1, ty, 3, 5, wax); P(g, x + 1, ty, waxD); R(g, x + 1, ty + 1, 1, 4, waxD); P(g, x - 1, ty, waxL);
        P(g, x, ty - 1, "#2a2420");
    });
    P(g, 7, 6, wax); P(g, 7, 7, waxD);
    return { c, flames: [[2, 6], [9, 3], [16, 6]] };
}

function buildGlow(r, rgb, steps) {
    const size = r * 2;
    const { c, g } = makeCanvas(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const d = Math.sqrt((x + 0.5 - r) ** 2 + (y + 0.5 - r) ** 2) / r;
        if (d >= 1) continue;
        const band = Math.floor((1 - d) * steps) / steps;
        let a = band * band * 0.55;
        if ((x + y) % 2 === 0 && ((1 - d) * steps) % 1 < 0.35) a *= 0.7; // dithering na rubovima traka
        g.fillStyle = `rgba(${rgb},${a.toFixed(3)})`;
        g.fillRect(x, y, 1, 1);
    }
    return c;
}

// ----- pauci i paucina -----
const SPIDER_PAL = { k: "#101115", B: "#3c3f4a", r: "#c0392b" };
const SPIDER_FRAMES = [
    spriteFromStrings(["k.....k", ".kkBkk.", "kkBBBkk", ".kkrkk.", "k.....k"], SPIDER_PAL),
    spriteFromStrings([".k...k.", "kkkBkkk", ".kBBBk.", "kkkrkkk", ".k...k."], SPIDER_PAL)
];

function buildCobweb(size, flip) {
    const { c, g } = makeCanvas(size, size);
    const col = "rgba(205,210,218,0.42)", col2 = "rgba(205,210,218,0.25)";
    const angles = [0, 0.4, 0.8, 1.17, 1.5707];
    angles.forEach(a => line(g, 0, 0, Math.round(Math.cos(a) * (size - 1)), Math.round(Math.sin(a) * (size - 1)), col));
    [0.3, 0.55, 0.8].forEach(rf => {
        const r = rf * (size - 1);
        for (let i = 0; i < angles.length - 1; i++) {
            const a0 = angles[i], a1 = angles[i + 1];
            const x0 = Math.round(Math.cos(a0) * r), y0 = Math.round(Math.sin(a0) * r);
            const x1 = Math.round(Math.cos(a1) * r), y1 = Math.round(Math.sin(a1) * r);
            // lagano provisena nit
            const mx = Math.round((x0 + x1) / 2 - 1), my = Math.round((y0 + y1) / 2 - 1);
            line(g, x0, y0, mx, my, col2);
            line(g, mx, my, x1, y1, col2);
        }
    });
    return flip ? flipCanvas(c) : c;
}

// ----- mahovina -----
const MOSS = ["#22371a", "#2d4721", "#3b5c29", "#4c7631", "#62913c", "#7aa84a"];
const MOSS_DEAD = ["#1f1d14", "#2b2818", "#3a361f", "#4a4428", "#5a5232", "#6b623c"];
function buildMoss(rng, w, h, ruin) {
    const pal = ruin > 0 ? MOSS_DEAD : MOSS;
    const { c, g } = makeCanvas(w, h + 9);
    const blobs = [];
    const n = irand(rng, 2, 5);
    for (let i = 0; i < n; i++) blobs.push({ x: rng() * w, y: h * 0.3 + rng() * h * 0.5, rx: 3 + rng() * w * 0.35, ry: 2 + rng() * h * 0.45 });
    const grid = [];
    for (let y = 0; y < h; y++) {
        grid.push([]);
        for (let x = 0; x < w; x++) {
            let best = 9;
            blobs.forEach(b => { const d = ((x - b.x) / b.rx) ** 2 + ((y - b.y) / b.ry) ** 2; if (d < best) best = d; });
            grid[y].push(best + hash2(x * 13, y * 7 + w) * 0.5 < 1);
        }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!grid[y][x]) continue;
        const topEdge = y === 0 || !grid[y - 1][x];
        const n2 = hash2(x * 31 + 5, y * 17 + 3);
        let idx = topEdge ? 4 + (n2 < 0.4 ? 1 : 0) : 1 + Math.floor(n2 * 3.2);
        if (y < h - 1 && !grid[y + 1][x]) idx = Math.min(idx, 1);
        P(g, x, y, pal[idx]);
    }
    // visece niti mahovine
    for (let x = 0; x < w; x++) {
        if (rng() > 0.3) continue;
        let low = -1;
        for (let y = h - 1; y >= 0; y--) if (grid[y][x]) { low = y; break; }
        if (low < 0) continue;
        const len = irand(rng, 1, 7);
        for (let k = 1; k <= len; k++) P(g, x, low + k, k === len ? pal[3] : pal[k % 2 ? 1 : 2]);
    }
    return c;
}

// ----- pukotina u zidu -----
function buildWallCrack(rng, w, h) {
    const { c, g } = makeCanvas(w, h);
    let x = irand(rng, 2, w - 3), y = 0;
    while (y < h) {
        P(g, x, y, "#17181c");
        if (x + 1 < w) P(g, x + 1, y, "rgba(140,145,155,0.35)");
        if (rng() < 0.18 && y > 2) { // grananje
            let bx = x, by = y;
            const dir = rng() < 0.5 ? -1 : 1;
            for (let k = 0; k < irand(rng, 2, 5); k++) { bx += dir; by += irand(rng, 0, 1); if (bx >= 0 && bx < w && by < h) P(g, bx, by, "#1d1e23"); }
        }
        x = Math.max(1, Math.min(w - 2, x + irand(rng, -1, 1)));
        y++;
    }
    return c;
}

// =====================================================================
// PLATFORME
// =====================================================================
const PLAT_TOP = 4; // koliko px iznad gornjeg ruba ima mjesta za mahovinu na spriteu

function segmentsFor(w, rng, choices) {
    const segs = [];
    let x = 0;
    while (x < w) {
        let len = pick(rng, choices);
        if (x + len > w || w - (x + len) < 8) len = w - x;
        segs.push([x, len]);
        x += len;
    }
    return segs;
}

function addMossTop(g, w, top, rng, amount) {
    if (rng() > amount) return;
    const n = irand(rng, 1, Math.max(1, Math.floor(w / 24)));
    for (let i = 0; i < n; i++) {
        const mx = irand(rng, 2, w - 8), mw = irand(rng, 3, 9);
        for (let x = mx; x < Math.min(w - 1, mx + mw); x++) {
            P(g, x, top, MOSS[irand(rng, 3, 4)]);
            if (rng() < 0.55) P(g, x, top - 1, MOSS[irand(rng, 4, 5)]);
            if (rng() < 0.2) P(g, x, top - 2, MOSS[5]);
            P(g, x, top + 1, MOSS[2]);
            if (rng() < 0.45) P(g, x, top + 2, MOSS[1]);
            if (rng() < 0.2) { P(g, x, top + 3, MOSS[1]); P(g, x, top + 4, MOSS[0]); }
        }
    }
}

function addVine(g, x, y, len, rng) {
    for (let k = 0; k < len; k++) {
        const vx = x + (Math.floor(k / 3) % 2);
        P(g, vx, y + k, MOSS[2]);
        if (k % 3 === 1) P(g, vx + (k % 2 ? 1 : -1), y + k, MOSS[4]);
    }
    P(g, x, y + len, MOSS[3]);
}

function buildStoneLedge(w, rng) {
    const top = PLAT_TOP;
    const { c, g } = makeCanvas(w, top + 34);
    const O = "#17181d";
    const segs = segmentsFor(w, rng, [16, 24, 32, 32]);
    segs.forEach(([sx, len]) => {
        const base = shade("#878b95", (rng() - 0.5) * 0.12);
        R(g, sx, top, len, 1, "#c2c6ce");
        R(g, sx, top + 1, len, 1, "#a4a8b1");
        R(g, sx, top + 2, len, 8, base);
        R(g, sx, top + 9, len, 1, shade(base, -0.12));
        // spojnica blokova
        if (sx > 0) {
            R(g, sx, top + 1, 1, 9, "#2a2b31");
            R(g, sx + 1, top + 2, 1, 8, shade(base, 0.12));
        }
        // tekstura
        for (let i = 0; i < len / 3; i++) P(g, sx + irand(rng, 1, len - 2), top + irand(rng, 2, 9), shade(base, rng() < 0.6 ? -0.12 : 0.1));
        // pukotina
        if (rng() < 0.35) {
            let cx = sx + irand(rng, 3, len - 4);
            for (let cy = top + 1; cy < top + irand(rng, 5, 10); cy++) {
                P(g, cx, cy, "#34363d"); P(g, cx + 1, cy, shade(base, 0.15));
                if (rng() < 0.45) cx += irand(rng, -1, 1);
            }
        }
        // mrlje od vode
        if (rng() < 0.4) {
            const wx = sx + irand(rng, 2, len - 3);
            for (let k = 0; k < irand(rng, 3, 7); k++) { g.fillStyle = "rgba(30,35,40,0.25)"; g.fillRect(wx, top + 3 + k, 1, 1); }
        }
    });
    // klesana profilacija
    R(g, 0, top + 10, w, 1, "#43464e");
    R(g, 0, top + 11, w, 1, "#9b9fa8");
    R(g, 0, top + 12, w, 1, "#787c86");
    R(g, 0, top + 13, w, 1, "#575a63");
    for (let x = 2; x < w - 2; x += 4) P(g, x, top + 12, "#61646d"); // zubci (dentili)
    R(g, 0, top + 14, w, 1, O);
    // obrub i zaobljeni krajevi
    R(g, 0, top, 1, 15, O); R(g, w - 1, top, 1, 15, O);
    g.clearRect(0, top, 1, 1); g.clearRect(w - 1, top, 1, 1);
    g.clearRect(0, top + 14, 1, 1); g.clearRect(w - 1, top + 14, 1, 1);
    P(g, 1, top, O); P(g, w - 2, top, O);
    // konzole (kameni nosaci ispod)
    const posts = [3, w - 11];
    for (let x = 35; x < w - 40; x += irand(rng, 32, 48)) posts.push(x);
    posts.forEach(px0 => {
        // stepenasta kamena konzola: tri sloja koji se suzuju, ravno dno
        const widths = [10, 10, 8, 8, 8, 6, 6];
        widths.forEach((ww, i) => {
            const x = px0 + Math.floor((10 - ww) / 2) - 1, y = top + 15 + i;
            const tierTop = i === 0 || widths[i - 1] !== ww;
            R(g, x, y, ww, 1, tierTop ? "#7d818b" : "#62666f");
            P(g, x, y, O);
            P(g, x + ww - 1, y, O);
            if (!tierTop) { P(g, x + 1, y, "#80848e"); P(g, x + ww - 2, y, "#43464e"); }
        });
        R(g, px0 + 1, top + 22, 6, 1, O);
        P(g, px0 + 3, top + 19, "#4a4d55"); P(g, px0 + 4, top + 19, "#9a9ea8"); // klesani ukras
    });
    addMossTop(g, w, top, rng, 0.55);
    if (rng() < 0.3) addVine(g, irand(rng, 10, w - 10), top + 15, irand(rng, 5, 14), rng);
    if (rng() < 0.22 && w >= 48) { // viseci fenjer
        const lx = irand(rng, 16, w - 18);
        for (let k = 0; k < 4; k++) P(g, lx + 2, top + 15 + k, k % 2 ? "#6b707a" : "#3c3f47");
        R(g, lx, top + 19, 5, 1, "#2a2c33"); P(g, lx + 2, top + 18, "#2a2c33");
        R(g, lx, top + 20, 5, 6, "#1d1e23");
        R(g, lx + 1, top + 21, 3, 4, "#ffd36b");
        P(g, lx + 2, top + 21, "#fff3c4"); P(g, lx + 2, top + 22, "#ffe9a0");
        R(g, lx + 2, top + 21, 1, 4, "#c98a2a"); P(g, lx + 2, top + 22, "#fff3c4");
        R(g, lx, top + 26, 5, 1, "#2a2c33"); P(g, lx + 2, top + 27, "#2a2c33");
        c.lanternX = lx + 2;
        c.lanternY = top + 23;
    } else if (rng() < 0.15) { // visi lanac
        const lx = irand(rng, 12, w - 12);
        for (let k = 0; k < 10; k++) P(g, lx, top + 15 + k, k % 3 === 0 ? "#6b707a" : "#3c3f47");
    }
    return c;
}

function buildCrumbleLedge(w, rng) {
    const top = PLAT_TOP;
    const { c, g } = makeCanvas(w, top + 26);
    const O = "#1e150e";
    const segs = segmentsFor(w, rng, [8, 16, 16, 24]);
    segs.forEach(([sx, len]) => {
        const base = shade("#9a7a5f", (rng() - 0.5) * 0.18);
        R(g, sx, top, len, 1, "#c7a88a");
        R(g, sx, top + 1, len, 10, base);
        R(g, sx, top + 10, len, 1, shade(base, -0.2));
        R(g, sx, top + 11, len, 1, shade(base, -0.35));
        if (sx > 0) { R(g, sx, top, 1, 12, "#3a2a1c"); }
        for (let i = 0; i < len / 2; i++) P(g, sx + irand(rng, 1, len - 2), top + irand(rng, 1, 10), shade(base, rng() < 0.6 ? -0.15 : 0.12));
        // rupice (erozija)
        for (let i = 0; i < 2; i++) if (rng() < 0.6) { const hx = sx + irand(rng, 1, len - 3), hy = top + irand(rng, 2, 8); R(g, hx, hy, 2, 1, shade(base, -0.4)); P(g, hx, hy + 1, shade(base, 0.15)); }
    });
    // duboke pukotine preko cijele visine
    const nc = Math.max(2, Math.floor(w / 18));
    for (let k = 0; k < nc; k++) {
        let cx = irand(rng, 3, w - 4);
        for (let cy = top; cy < top + 12; cy++) {
            P(g, cx, cy, "#2a1d12"); P(g, cx + 1, cy, "#b8987a");
            cx = Math.max(1, Math.min(w - 3, cx + irand(rng, -1, 1)));
        }
    }
    R(g, 0, top, 1, 12, O); R(g, w - 1, top, 1, 12, O);
    // nazubljen, otkrhnut donji rub
    for (let x = 0; x < w; x++) {
        const cut = hash2(x, w * 3) < 0.3 ? irand(rng, 1, 3) : 0;
        if (cut) g.clearRect(x, top + 12 - cut, 1, cut);
        else P(g, x, top + 12, O);
    }
    g.clearRect(0, top, 1, 1); g.clearRect(w - 1, top, 1, 1);
    // kamencici koji vise / padaju
    for (let i = 0; i < Math.floor(w / 20); i++) {
        const px0 = irand(rng, 4, w - 5), py = top + 14 + irand(rng, 0, 6);
        R(g, px0, py, 2, 2, "#7a5f48"); P(g, px0, py, "#a88a6e");
    }
    addMossTop(g, w, top, rng, 0.25);
    return c;
}

function buildWoodPlatform(w, rng) {
    const top = PLAT_TOP;
    const { c, g } = makeCanvas(w, top + 20);
    const planks = ["#9a6634", "#8d5c2e", "#a36d38", "#84552a"];
    [[top + 1, 4], [top + 6, 4]].forEach(([py, ph]) => {
        segmentsFor(w, rng, [24, 32, 40]).forEach(([sx, len]) => {
            const base = pick(rng, planks);
            R(g, sx, py, len, ph, base);
            R(g, sx, py, len, 1, shade(base, 0.15));
            if (sx > 0) { R(g, sx, py, 1, ph, "#3b2412"); P(g, sx + 1, py, shade(base, 0.25)); }
            // godovi
            for (let k = 0; k < len / 6; k++) {
                const gx = sx + irand(rng, 1, len - 6), gy = py + irand(rng, 1, ph - 1);
                R(g, gx, gy, irand(rng, 3, 6), 1, shade(base, -0.22));
            }
            if (rng() < 0.4) { const kx = sx + irand(rng, 3, len - 4); R(g, kx, py + 1, 2, 2, "#5a3517"); P(g, kx, py + 1, "#3b2412"); }
        });
    });
    R(g, 0, top, w, 1, "#c99a62");
    R(g, 0, top + 5, w, 1, "#3b2412");
    // zeljezna sina dolje
    R(g, 0, top + 10, w, 1, "#7d828d");
    R(g, 0, top + 11, w, 1, "#4a4e58");
    R(g, 0, top + 12, w, 1, "#2a2c33");
    R(g, 0, top + 13, w, 1, "#121317");
    // okovi s zakovicama
    const bands = [0, w - 4];
    for (let x = 28; x < w - 20; x += 28) bands.push(x);
    bands.forEach(bx => {
        R(g, bx, top - 1, 4, 15, "#4d525d");
        R(g, bx, top - 1, 4, 1, "#8a909b");
        R(g, bx, top - 1, 1, 15, "#6b717c");
        R(g, bx + 3, top - 1, 1, 15, "#2b2e35");
        P(g, bx + 1, top + 1, "#c3c8d0"); P(g, bx + 1, top + 7, "#c3c8d0");
        P(g, bx + 2, top + 2, "#1d1f24"); P(g, bx + 2, top + 8, "#1d1f24");
        R(g, bx, top + 14, 4, 1, "#121317");
    });
    // prstenovi za lance
    [3, w - 6].forEach(rx => { R(g, rx, top - 3, 3, 1, "#8a909b"); P(g, rx, top - 2, "#8a909b"); P(g, rx + 2, top - 2, "#4d525d"); });
    return c;
}

function buildBouncePad(w, rng, squashed) {
    const top = PLAT_TOP;
    const { c, g } = makeCanvas(w, top + 22);
    const padY = top + (squashed ? 3 : 0);
    // kameno postolje s mjedenim rubom
    const baseY = top + 7;
    R(g, 0, baseY, w, 9, "#565a64");
    R(g, 0, baseY, w, 1, "#f2d885");
    R(g, 0, baseY + 1, w, 1, "#cfa944");
    R(g, 0, baseY + 2, w, 1, "#8c6a1c");
    for (let x = 0; x < w; x++) if (hash2(x, 9) < 0.2) P(g, x, baseY + 3 + irand(rng, 0, 5), "#4a4e57");
    R(g, 0, baseY + 8, w, 1, "#2e3037");
    R(g, 0, baseY + 9, w, 1, "#15161a");
    // runske oznake koje svijetle
    const runes = [
        [[0, 0], [0, 1], [0, 2], [0, 3], [1, 1], [2, 0]],
        [[0, 0], [1, 1], [2, 2], [2, 0], [0, 2], [1, 3]],
        [[1, 0], [0, 1], [2, 1], [1, 2], [1, 3]],
        [[0, 0], [2, 0], [1, 1], [1, 2], [0, 3], [2, 3]]
    ];
    for (let x = 5; x < w - 5; x += 8) {
        const r = runes[Math.floor(hash2(x, w) * runes.length)];
        r.forEach(([rx, ry]) => P(g, x + rx, baseY + 4 + ry, "#5dfc9a"));
    }
    // opruge
    for (let sx = 4; sx < w - 4; sx += 10) {
        const sh = squashed ? 1 : 4;
        for (let k = 0; k < sh; k++) {
            const yy = baseY - 1 - k;
            P(g, sx + (k % 2), yy, "#c3c8d0"); P(g, sx + 1 + (k % 2), yy, "#6b707a"); P(g, sx + 2 - (k % 2), yy, "#3a3d45");
        }
    }
    // magicna membrana
    const padH = 4;
    R(g, 1, padY, w - 2, padH, "#2fbf6a");
    R(g, 1, padY, w - 2, 1, "#b8ffd6");
    R(g, 1, padY + 1, w - 2, 1, "#5ef09a");
    R(g, 1, padY + 3, w - 2, 1, "#14592f");
    P(g, 0, padY + 1, "#0e3a1f"); P(g, 0, padY + 2, "#0e3a1f"); P(g, w - 1, padY + 1, "#0e3a1f"); P(g, w - 1, padY + 2, "#0e3a1f");
    for (let x = 3; x < w - 3; x += 5) P(g, x, padY + 2, "#9dffc6");
    R(g, 0, baseY, 1, 10, "#15161a"); R(g, w - 1, baseY, 1, 10, "#15161a");
    return c;
}

function buildFloor(w, rng) {
    const top = PLAT_TOP;
    const depth = 140;
    const { c, g } = makeCanvas(w, top + depth);
    // gornja ploca poda
    R(g, 0, top, w, 1, "#b0b4bd");
    R(g, 0, top + 1, w, 1, "#9094a0");
    segmentsFor(w, rng, [32, 40, 48]).forEach(([sx, len]) => {
        const base = shade("#7d818b", (rng() - 0.5) * 0.1);
        R(g, sx, top + 2, len, 10, base);
        R(g, sx, top + 11, len, 1, shade(base, -0.25));
        if (sx > 0) { R(g, sx, top + 1, 1, 11, "#2a2b31"); R(g, sx + 1, top + 2, 1, 9, shade(base, 0.12)); }
        for (let i = 0; i < len / 3; i++) P(g, sx + irand(rng, 1, len - 2), top + irand(rng, 2, 10), shade(base, rng() < 0.6 ? -0.13 : 0.1));
        if (rng() < 0.4) {
            let cx = sx + irand(rng, 3, len - 4);
            for (let cy = top + 1; cy < top + 11; cy++) { P(g, cx, cy, "#33353c"); if (rng() < 0.5) cx += irand(rng, -1, 1); }
        }
    });
    R(g, 0, top + 12, w, 1, "#16171c");
    // temelji - redovi velikih blokova sve tamniji prema dolje
    for (let row = 0; row * 14 + top + 13 < top + depth; row++) {
        const y0 = top + 13 + row * 14;
        const dark = Math.min(0.75, 0.12 + row * 0.11);
        const off = (row % 2) * 16;
        for (let x = -off; x < w; x += 32) {
            const base = shade(shade("#6a6d76", (hash2(x, row) - 0.5) * 0.12), -dark);
            const x0 = Math.max(0, x), x1 = Math.min(w, x + 31);
            R(g, x0, y0, x1 - x0, 13, base);
            R(g, x0, y0, x1 - x0, 1, shade(base, 0.12));
            R(g, x0, y0 + 12, x1 - x0, 1, shade(base, -0.3));
            for (let i = 0; i < 6; i++) P(g, x0 + irand(rng, 1, Math.max(1, x1 - x0 - 2)), y0 + irand(rng, 1, 11), shade(base, -0.15));
        }
    }
    addMossTop(g, w, top, rng, 1);
    addMossTop(g, w, top, rng, 0.8);
    return c;
}

function buildPlatformSprite(type, w, seed, ruin) {
    const rng = mulberry32(seed);
    let s;
    if (type === "floor") s = { img: buildFloor(w, rng) };
    else if (type === "shopfloor") s = { img: buildShopBridge(w, rng) };
    else if (type === "crumbling") s = { img: buildCrumbleLedge(w, rng) };
    else if (type === "moving") s = { img: buildWoodPlatform(w, rng) };
    else if (type === "bouncy") {
        const r2 = mulberry32(seed);
        s = { img: buildBouncePad(w, rng, false), img2: buildBouncePad(w, r2, true) };
    } else s = { img: buildStoneLedge(w, rng) };
    if (ruin > 0) {
        const lx = s.img.lanternX, ly = s.img.lanternY;
        ruinSprite(s.img, ruin, mulberry32(seed + 7));
        if (s.img2) ruinSprite(s.img2, ruin, mulberry32(seed + 7));
        // u rusevinama vecina fenjera je ugasena
        if (lx !== undefined && hash2(seed, 3) < 0.6) { s.img.lanternX = undefined; s.img.getContext("2d").fillStyle = "#3a2a1a"; s.img.getContext("2d").fillRect(lx - 1, ly - 2, 3, 4); }
    }
    return s;
}

// =====================================================================
// SITNICE: novcic, relikt, font za brojke
// =====================================================================
const COIN_FRAMES = [3.6, 2.6, 1.1, 2.6].map((rx, f) => {
    const { c, g } = makeCanvas(8, 8);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const dx = (x + 0.5 - 4) / rx, dy = (y + 0.5 - 4) / 3.7;
        const d = dx * dx + dy * dy;
        if (d > 1) continue;
        let col = "#f5c542";
        if (d > 0.62) col = "#6a4507";
        else if (dx < -0.25) col = "#fff2a8";
        else if (dx > 0.35) col = "#c18a17";
        if (f === 0 && x === 4 && y >= 2 && y <= 5) col = "#c18a17";
        if (f === 2 && d <= 0.62) col = "#e0ac2e";
        P(g, x, y, col);
    }
    return c;
});

const RELIC_SPRITE = (function () {
    const { c, g } = makeCanvas(11, 11);
    for (let y = 0; y < 11; y++) for (let x = 0; x < 11; x++) {
        const dx = x - 5, dy = y - 5;
        const m = Math.abs(dx) + Math.abs(dy);
        if (m > 5) continue;
        let col;
        if (m === 5) col = "#2b0a45";
        else if (dy < 0) col = dx <= 0 ? "#e3b5ff" : "#b46cf0";
        else col = dx <= 0 ? "#9b4de0" : "#6a23a8";
        if (dy === 0 && m < 5) col = "#c98cf5";
        P(g, x, y, col);
    }
    P(g, 4, 3, "#ffffff"); P(g, 3, 4, "#f4e0ff");
    return c;
})();

const DIGITS = {
    0: ["111", "101", "101", "101", "111"], 1: ["010", "110", "010", "010", "111"],
    2: ["111", "001", "111", "100", "111"], 3: ["111", "001", "111", "001", "111"],
    4: ["101", "101", "111", "001", "001"], 5: ["111", "100", "111", "001", "111"],
    6: ["111", "100", "111", "101", "111"], 7: ["111", "001", "010", "010", "010"],
    8: ["111", "101", "111", "101", "111"], 9: ["111", "101", "111", "001", "111"]
};
function drawDigits(g, str, x, y, col) {
    g.fillStyle = col;
    for (let i = 0; i < str.length; i++) {
        const d = DIGITS[str[i]];
        if (!d) continue;
        for (let r = 0; r < 5; r++) for (let k = 0; k < 3; k++) if (d[r][k] === "1") g.fillRect(x + i * 4 + k, y + r, 1, 1);
    }
}

// =====================================================================
// RUSEVINE: proboj u zidu
// =====================================================================
function buildBreach(rng, w, h) {
    const { c, g } = makeCanvas(w, h);
    const sx = irand(rng, 0, 999), sy = irand(rng, 0, 999);
    const cx = w / 2, cy = h / 2;
    const field = (x, y) => {
        const bx = Math.floor(x / 2), by = Math.floor(y / 2);
        const nx = (x - cx) / (w / 2), ny = (y - cy) / (h / 2);
        return nx * nx + ny * ny + (hash2(bx + sx, by + sy) - 0.5) * 0.45;
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const d = field(x, y);
        if (d < 0.62) {
            let col = d > 0.48 ? "#0e0d11" : "#050506";
            // slabi crveni zar duboko unutra
            if (y > cy && d < 0.3 && (x + y) % 2 === 0) col = "#1e0808";
            P(g, x, y, col);
        } else if (d < 0.92) {
            const up = field(x, y - 1) < 0.62, left = field(x - 1, y) < 0.62;
            let col = (x + Math.floor(y / 4) * 3) % 8 === 0 ? "#1b1a1e" : "#3a383d";
            if (up) col = "#232126";          // sjena u gornjem rubu rupe
            else if (field(x, y + 1) < 0.62) col = "#5a575e"; // osvijetljen donji rub
            else if (left) col = "#2c2a2f";
            P(g, x, y, col);
        }
    }
    // krhotine na dnu rupe
    for (let i = 0; i < Math.floor(w / 3); i++) {
        const x = irand(rng, 2, w - 3);
        for (let y = h - 1; y > 0; y--) {
            if (field(x, y) < 0.6) { P(g, x, y, pick(rng, ["#3a383d", "#4a474e", "#2a282c"])); break; }
        }
    }
    return c;
}

// =====================================================================
// TRGOVINA: prodavac, konj, kola, neonski znak
// =====================================================================
function outlineCanvas(src, col) {
    const w = src.width, h = src.height;
    const sg = src.getContext("2d");
    const d = sg.getImageData(0, 0, w, h).data;
    const { c, g } = makeCanvas(w, h);
    g.drawImage(src, 0, 0);
    const op = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0;
    g.fillStyle = col;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (op(x, y)) continue;
        if (op(x - 1, y) || op(x + 1, y) || op(x, y - 1) || op(x, y + 1)) g.fillRect(x, y, 1, 1);
    }
    return c;
}

const MERCHANT_PAL = {
    k: "#140d16", p: "#5b2a7a", P: "#8048a8", d: "#3c1a52", s: "#e0a57c", n: "#b97a58",
    w: "#ece8e0", W: "#b9b4aa", y: "#e8c040", b: "#3a2414"
};
const MERCHANT_A = [
    "....kkkk....",
    "...kPPppk...",
    "..kPPpppdk..",
    "..kPkssssk..",
    "..kpskssks..",
    "..kpssssnnk.",
    "..kpwwwwwwk.",
    "..kdwwWwwwk.",
    ".kpPkwwwwk..",
    ".kPpPkwWk.k.",
    "kPppppkkpPk.",
    "kspyyyyyypsk",
    ".kpppdppppk.",
    ".kPppdpppPk.",
    ".kPppdppppk.",
    "..kppdpppk..",
    "..kbbk.kbbk.",
    "..kkkk.kkkk."
];
const MERCHANT_B = MERCHANT_A.slice();
MERCHANT_B[5] = "..kpssssnnks";
MERCHANT_B[6] = "..kpwwwwwwks";
MERCHANT_B[7] = "..kdwwWwwwkP";
MERCHANT_B[8] = ".kpPkwwwwkPk";
MERCHANT_B[9] = ".kPpPkwWkPk.";
MERCHANT_B[10] = "kPppppkkppk.";
MERCHANT_B[11] = "kspyyyyyyyk.";
const MERCHANT_FRAMES = [MERCHANT_A, MERCHANT_B].map(rows => spriteFromStrings(rows, MERCHANT_PAL));

function buildHorse(frame) {
    const { c, g } = makeCanvas(40, 32);
    const B = "#8a5530", L = "#a96d3f", D = "#6a3f22", M = "#2e1d10", HO = "#1e140c";
    const ox = 3, oy = 4;
    const p = (x, y, col) => P(g, ox + x, oy + y, col);
    const r = (x, y, w, h, col) => R(g, ox + x, oy + y, w, h, col);
    // noge
    [[7, 1], [10, 0], [20, 1], [23, 0]].forEach(([lx, back], i) => {
        const lift = frame === 1 && i === 3 ? 2 : 0;
        r(lx, 15, 2, 9 - lift, back ? D : B);
        p(lx, 15, back ? D : L);
        r(lx, 24 - lift, 2, 1, HO);
        if (!back) p(lx + 1, 20 - lift, D);
    });
    // tijelo
    for (let y = -5; y <= 5; y++) for (let x = -10; x <= 10; x++) {
        if (x * x / 100 + y * y / 25 <= 1) p(15 + x, 12 + y, y < -3 ? L : (y > 2 ? D : B));
    }
    // vrat
    const neckX = y => 21 + Math.floor((11 - y) * 0.45);
    for (let y = 2; y <= 11; y++) { const x0 = neckX(y); r(x0, y, 6, 1, B); p(x0 + 5, y, D); p(x0 + 1, y, L); }
    // glava
    const headDown = frame === 2 ? 1 : 0;
    r(26, 0 + headDown, 6, 5, B); r(26, 0 + headDown, 6, 1, L);
    r(31, 2 + headDown, 3, 4, D); p(33, 3 + headDown, "#120a06");
    p(28, 1 + headDown, "#0c0806");
    p(26, -1 + headDown, B); p(27, -2 + headDown, B); p(27, -1 + headDown, L);
    // griva
    for (let y = -1; y <= 9; y++) { const x0 = neckX(y); p(x0 - 1, y, M); if (y % 2) p(x0 - 2, y + 1, M); }
    p(26, 0 + headDown, M); p(25, 1 + headDown, M);
    // rep
    const tail = frame === 1
        ? [[4, 8], [3, 8], [2, 9], [1, 10], [1, 11], [0, 12], [0, 13], [1, 14]]
        : [[4, 8], [3, 9], [3, 10], [2, 11], [2, 12], [2, 13], [3, 14], [2, 15]];
    tail.forEach(([x, y]) => { p(x, y, M); p(x + 1, y, M); });
    // orma
    for (let x = 8; x <= 21; x++) p(x, 10, "#3a2414");
    r(22, 8, 6, 2, "#9b2c2c"); p(24, 8, "#e8c040"); p(25, 9, "#e8c040");
    p(30, 2 + headDown, "#9b2c2c"); p(29, 3 + headDown, "#9b2c2c"); p(31, 4 + headDown, "#9b2c2c");
    // sedlo/pokrivac
    r(11, 6, 7, 3, "#2f4f7a"); r(11, 6, 7, 1, "#4a6ea3"); p(11, 9, "#e8c040"); p(17, 9, "#e8c040");
    return outlineCanvas(c, "#140c08");
}
const HORSE_FRAMES = [buildHorse(0), buildHorse(1), buildHorse(2)];

function buildCart() {
    const W = 66, H = 50;
    const { c, g } = makeCanvas(W, H);
    const wood = "#8a5a2c", woodL = "#a8743c", woodD = "#5e3a1a", iron = "#4d525d";
    // rude prema konju
    R(g, 52, 31, 13, 1, woodL); R(g, 52, 32, 13, 1, woodD);
    // stupovi tende
    R(g, 6, 9, 2, 17, woodD); P(g, 6, 9, woodL);
    R(g, 50, 9, 2, 17, woodD); P(g, 50, 9, woodL);
    // sanduk kola
    R(g, 3, 25, 51, 12, wood);
    R(g, 3, 25, 51, 1, woodL);
    R(g, 3, 29, 51, 1, woodD); R(g, 3, 33, 51, 1, woodD);
    R(g, 3, 36, 51, 1, "#3a2412");
    for (let x = 6; x < 52; x += 7) { P(g, x, 27, woodD); P(g, x + 3, 31, woodD); P(g, x + 1, 35, woodD); }
    [3, 19, 35, 51].forEach(bx => {
        R(g, bx, 25, 3, 12, iron); R(g, bx, 25, 1, 12, "#7d828d");
        P(g, bx + 1, 27, "#c3c8d0"); P(g, bx + 1, 34, "#c3c8d0");
    });
    // roba na pultu
    // bacva
    R(g, 9, 16, 7, 9, "#7a4a22"); R(g, 9, 16, 7, 1, "#9a6232"); R(g, 10, 16, 1, 9, "#9a6232");
    R(g, 9, 18, 7, 1, iron); R(g, 9, 22, 7, 1, iron);
    // sanduk
    R(g, 17, 19, 8, 6, "#a07a3a"); R(g, 17, 19, 8, 1, "#c09a52"); line(g, 17, 19, 24, 24, "#6a4f22"); line(g, 24, 19, 17, 24, "#6a4f22");
    // napitci
    [["#d23a3a", 27], ["#3a7ad2", 31], ["#3ad27a", 35], ["#a23ad2", 39]].forEach(([col, bx]) => {
        R(g, bx, 20, 3, 5, col); P(g, bx, 20, shade(col, 0.5)); R(g, bx + 1, 18, 1, 2, "#d8d0c0"); P(g, bx + 1, 17, "#7a4a22");
        P(g, bx + 2, 23, shade(col, -0.4));
    });
    // vreca zlatnika
    R(g, 43, 20, 6, 5, "#a08050"); R(g, 44, 19, 4, 1, "#a08050"); P(g, 45, 18, "#6a5030");
    P(g, 44, 21, "#f5c542"); P(g, 46, 22, "#f5c542"); P(g, 45, 20, "#fff2a8");
    // prugasta tenda sa zaobljenim rubom
    for (let x = 1; x <= 56; x++) {
        const t = (x - 28.5) / 27.5;
        const y0 = 3 + Math.round(t * t * 4);
        const stripe = Math.floor((x - 1) / 5) % 2;
        const scallop = (x - 1) % 5;
        const y1 = 12 + (scallop === 2 ? 1 : (scallop === 0 || scallop === 4 ? -1 : 0));
        for (let y = y0; y <= y1; y++) {
            let col = stripe ? "#c0392b" : "#f1e3c0";
            if (y === y0) col = stripe ? "#e05a4a" : "#fffaf0";
            else if (y === y1) col = stripe ? "#8a2420" : "#c9b890";
            P(g, x, y, col);
        }
    }
    // kotaci
    [[14, 41], [43, 41]].forEach(([wx, wy]) => {
        const r = 8;
        for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
            const d = Math.sqrt(x * x + y * y);
            if (d <= r + 0.3 && d > r - 1.3) P(g, wx + x, wy + y, "#3a2412");
            else if (d <= r - 1.3 && d > r - 2.4) P(g, wx + x, wy + y, y < 0 ? woodL : woodD);
        }
        for (let k = 0; k < 8; k++) {
            const a = k * Math.PI / 4 + 0.2;
            line(g, wx, wy, Math.round(wx + Math.cos(a) * (r - 2)), Math.round(wy + Math.sin(a) * (r - 2)), wood);
        }
        R(g, wx - 1, wy - 1, 3, 3, iron); P(g, wx - 1, wy - 1, "#9aa0aa");
    });
    // fenjer na stupu
    R(g, 52, 13, 3, 1, iron); P(g, 54, 14, iron);
    R(g, 53, 15, 3, 4, "#1d1e23"); R(g, 54, 16, 1, 2, "#ffd36b");
    const out = outlineCanvas(c, "#140c08");
    out.lantern = [54, 17];
    return out;
}
const CART_SPRITE = buildCart();

// Neonski znak u obliku strelice (stil Las Vegasa) s natpisom SHOP i zaruljicama oko ruba.
const NEON_FONT = {
    S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
    H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."]
};
function buildNeonSign() {
    const W = 98, H = 42;
    const inArrow = (x, y) => {
        if (x >= 2 && x < 68 && y >= 8 && y <= 33) return true;
        if (x >= 68 && x <= 94) return Math.abs(y - 20.5) <= (94 - x) * (19 / 26);
        return false;
    };
    const board = makeCanvas(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (!inArrow(x, y)) continue;
        const edge = !inArrow(x - 1, y) || !inArrow(x + 1, y) || !inArrow(x, y - 1) || !inArrow(x, y + 1);
        const edge2 = !inArrow(x - 2, y) || !inArrow(x + 2, y) || !inArrow(x, y - 2) || !inArrow(x, y + 2);
        let col = (x + y) % 4 === 0 ? "#22102e" : "#1a0c24";
        if (edge) col = "#7a5a14";
        else if (edge2) col = (y < 20 ? "#e8c040" : "#b08a24");
        P(board.g, x, y, col);
    }
    // zakovice / nosaci na stupu
    const bulbs = [];
    for (let x = 6; x <= 64; x += 4) { bulbs.push([x, 11]); }
    for (let i = 0; i <= 6; i++) bulbs.push([Math.round(70 + i * 3.4), Math.round(9 + i * 2.1)]);
    for (let i = 6; i >= 0; i--) bulbs.push([Math.round(70 + i * 3.4), Math.round(32 - i * 2.1)]);
    for (let x = 64; x >= 6; x -= 4) bulbs.push([x, 30]);
    for (let y = 26; y >= 15; y -= 4) bulbs.push([5, y]);
    bulbs.forEach(([x, y]) => P(board.g, x, y, "#3a2a0a"));
    // natpis
    const mkText = (core, tube) => {
        const t = makeCanvas(W, H);
        let tx = 11;
        "SHOP".split("").forEach(ch => {
            NEON_FONT[ch].forEach((row, ry) => {
                for (let rx = 0; rx < 5; rx++) if (row[rx] === "#") {
                    R(t.g, tx + rx * 2, 14 + ry * 2, 2, 2, tube);
                    P(t.g, tx + rx * 2, 14 + ry * 2, core);
                }
            });
            tx += 13;
        });
        return t.c;
    };
    return {
        board: board.c, bulbs,
        textOn: mkText("#ffe0fa", "#ff3fd0"),
        textOff: mkText("#5a1f50", "#3a1234"),
        w: W, h: H
    };
}
const NEON_SIGN = buildNeonSign();

// Kamena greda preko cijelog tornja koja oznacava prijelaz u razruseni dio (gornji rub je okrhnut).
function buildZoneBeam(w) {
    const rng = mulberry32(4242);
    const H = 26;
    const { c, g } = makeCanvas(w, H);
    const top = 6;
    segmentsFor(w, rng, [24, 32, 40]).forEach(([sx, len]) => {
        const base = shade("#6e717a", (rng() - 0.5) * 0.12);
        R(g, sx, top, len, 9, base);
        R(g, sx, top, len, 1, shade(base, 0.2));
        R(g, sx, top + 8, len, 1, shade(base, -0.3));
        if (sx > 0) { R(g, sx, top, 1, 9, "#26272c"); R(g, sx + 1, top + 1, 1, 7, shade(base, 0.12)); }
        for (let i = 0; i < len / 3; i++) P(g, sx + irand(rng, 1, len - 2), top + irand(rng, 1, 7), shade(base, rng() < 0.6 ? -0.15 : 0.1));
    });
    // donji red zubaca (dentili)
    for (let x = 0; x < w; x += 6) { R(g, x + 1, top + 9, 4, 3, "#55585f"); P(g, x + 1, top + 9, "#7a7d86"); R(g, x + 1, top + 12, 4, 1, "#1c1d22"); }
    // okrhnut, razbijen gornji rub i krhotine koje strse
    for (let x = 0; x < w; x++) {
        const n = hash2(x >> 1, 99);
        if (n < 0.35) g.clearRect(x, top, 1, 1 + Math.floor(n * 8));
        else if (n > 0.9) { R(g, x, top - 2, 1, 2, "#5f626b"); P(g, x, top - 3, "#80838c"); }
    }
    // velike rupe u gredi
    for (let k = 0; k < Math.floor(w / 70); k++) {
        const hx = irand(rng, 10, w - 24), hw = irand(rng, 6, 14);
        for (let x = hx; x < hx + hw; x++) g.clearRect(x, top, 1, 3 + Math.floor(hash2(x, 5) * 4));
    }
    // pukotine
    for (let k = 0; k < Math.floor(w / 20); k++) {
        let x = irand(rng, 2, w - 3);
        for (let y = top + 1; y < top + 9; y++) { P(g, x, y, "#121216"); if (rng() < 0.5) x += irand(rng, -1, 1); }
    }
    // visi slomljen lanac i suha mahovina
    for (let k = 0; k < Math.floor(w / 60); k++) {
        const lx = irand(rng, 6, w - 6), len = irand(rng, 4, 10);
        for (let y = 0; y < len; y++) P(g, lx, top + 13 + y, y % 3 === 0 ? "#6b707a" : "#3c3f47");
    }
    for (let k = 0; k < Math.floor(w / 25); k++) {
        const mx = irand(rng, 2, w - 3);
        for (let y = 0; y < irand(rng, 2, 6); y++) P(g, mx, top + 13 + y, MOSS_DEAD[irand(rng, 1, 3)]);
    }
    c.offY = top + 4;
    return c;
}

// Pod trgovine: tanak kameni most preko tornja s lukovima ispod (ne prekriva platforme ispod sebe).
function buildShopBridge(w, rng) {
    const top = PLAT_TOP;
    const { c, g } = makeCanvas(w, top + 28);
    R(g, 0, top, w, 1, "#b0b4bd");
    R(g, 0, top + 1, w, 1, "#9094a0");
    segmentsFor(w, rng, [32, 40, 48]).forEach(([sx, len]) => {
        const base = shade("#7d818b", (rng() - 0.5) * 0.1);
        R(g, sx, top + 2, len, 9, base);
        R(g, sx, top + 10, len, 1, shade(base, -0.25));
        if (sx > 0) { R(g, sx, top + 1, 1, 10, "#2a2b31"); R(g, sx + 1, top + 2, 1, 8, shade(base, 0.12)); }
        for (let i = 0; i < len / 3; i++) P(g, sx + irand(rng, 1, len - 2), top + irand(rng, 2, 9), shade(base, rng() < 0.6 ? -0.13 : 0.1));
    });
    // profilacija
    R(g, 0, top + 11, w, 1, "#43464e");
    R(g, 0, top + 12, w, 1, "#9b9fa8");
    R(g, 0, top + 13, w, 1, "#6a6e78");
    R(g, 0, top + 14, w, 1, "#17181d");
    // niz lukova ispod mosta
    const span = 32;
    for (let ax = 0; ax < w; ax += span) {
        for (let y = 0; y < 12; y++) {
            for (let x = 0; x < span && ax + x < w; x++) {
                const dx = (x + 0.5 - span / 2) / (span / 2 - 3);
                const archY = 11 - Math.round(Math.sqrt(Math.max(0, 1 - dx * dx)) * 10);
                const pier = x < 3 || x >= span - 3;
                if (pier || y < archY) {
                    let col = (y + Math.floor(x / 6)) % 5 === 0 ? "#5a5e67" : "#686c76";
                    if (!pier && y === archY - 1) col = "#2a2b31";       // donji rub luka
                    if (pier && (x === 0 || x === span - 1)) col = "#3c3f47";
                    P(g, ax + x, top + 15 + y, col);
                }
            }
        }
        R(g, ax, top + 26, 3, 1, "#17181d"); R(g, ax + span - 3, top + 26, 3, 1, "#17181d");
        P(g, ax + span / 2 - 1, top + 15, "#9b9fa8"); P(g, ax + span / 2, top + 15, "#9b9fa8"); // kljucni kamen
    }
    addMossTop(g, w, top, rng, 1);
    for (let k = 0; k < Math.floor(w / 50); k++) addVine(g, irand(rng, 6, w - 6), top + 15, irand(rng, 4, 11), rng);
    return c;
}

// ===== IKONE ZA KARTICE NADOGRADNJI =====
const ICON_FEATHER = spriteFromStrings([
    "........kk",
    ".......kwk",
    "......kwWk",
    ".....kwWWk",
    "....kwWWk.",
    "...kwwWk..",
    "...kwWWk..",
    "..kwWWk...",
    "..kwWk....",
    ".kwWk.....",
    ".kqk......",
    "kq........",
    "q........."
], { k: "#2a2a35", w: "#f4f2ec", W: "#a9b8d0", q: "#a07a48" });

const ICON_BOLT = spriteFromStrings([
    ".....kkkk",
    "....kyYk.",
    "...kyYk..",
    "..kyYk...",
    ".kyYYkkk.",
    "kyYYYYYk.",
    "kkkkYYk..",
    "...kYyk..",
    "..kYyk...",
    "..kyk....",
    ".kyk.....",
    ".kk......"
], { k: "#2a1a05", y: "#ffd23a", Y: "#fff6b0" });

const ICON_CLOVER = (function () {
    const { c, g } = makeCanvas(15, 16);
    [[4.5, 4.5], [10.5, 4.5], [4.5, 10.5], [10.5, 10.5]].forEach(([cx, cy]) => {
        for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) {
            const d = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2;
            if (d <= 10) P(g, x, y, d < 3 ? "#7ee06a" : (x + 0.5 < cx ? "#4fb33c" : "#3a8a2c"));
        }
    });
    R(g, 7, 7, 1, 1, "#2a6a20");
    P(g, 9, 13, "#3a7a24"); P(g, 10, 14, "#3a7a24"); P(g, 11, 15, "#3a7a24");
    return outlineCanvas(c, "#10240c");
})();

const ICON_MAGNET = (function () {
    const { c, g } = makeCanvas(14, 15);
    // potkova okrenuta prema desno
    for (let y = 0; y < 15; y++) for (let x = 0; x < 14; x++) {
        const dx = x + 0.5 - 7.5, dy = y + 0.5 - 7.5;
        const d = Math.sqrt(dx * dx + dy * dy);
        const ring = d <= 7 && d >= 3.2;
        if (x <= 7 && ring) P(g, x, y, dy < 0 ? "#e04444" : "#b02a2a");
        if (x > 7 && (Math.abs(dy) >= 3.2 && Math.abs(dy) <= 7)) P(g, x, y, x >= 11 ? "#d8dde6" : (dy < 0 ? "#e04444" : "#b02a2a"));
    }
    return outlineCanvas(c, "#1a0606");
})();
