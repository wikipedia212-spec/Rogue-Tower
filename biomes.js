// ===== Rogue Tower - BIOMI =====
// Svakih 500 m novi biom: Dvorac -> Sruseni dvorac -> Vulkan -> Oblaci -> Svemir, pa ispocetka (teze).
// Na kraju svakog bioma je boss, nakon njega trgovac. Ovdje su teksture, dekoracije,
// izgled platformi i ambijent za nove biome (dvorac i rusevine su u art.js).

const BIOMES = [
    { key: "castle",  name: "Castle Keep",       music: "castle",  gravity: 1 },
    { key: "ruins",   name: "The Ruined Castle", music: "ruins",   gravity: 1 },
    { key: "volcano", name: "The Volcano",       music: "volcano", gravity: 1 },
    { key: "clouds",  name: "The Cloud Kingdom", music: "clouds",  gravity: 1 },
    { key: "space",   name: "Outer Space",       music: "space",   gravity: 0.62 }
];
function zoneBiome(z) { return BIOMES[z % BIOMES.length]; }
function zoneLoop(z) { return Math.floor(z / BIOMES.length); }
const ROMAN_NUM = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
function zoneTitle(z) {
    const l = zoneLoop(z);
    return zoneBiome(z).name + (l > 0 ? " " + (ROMAN_NUM[l] || String(l + 1)) : "");
}

function copyCanvas(src) {
    const { c, g } = makeCanvas(src.width, src.height);
    g.drawImage(src, 0, 0);
    return c;
}

// Gradijentna mapa: svaki piksel dobije boju iz rampe prema svojoj svjetlini.
// Tako isti kameni sprite postane bazalt, mramor ili asteroid, a detalji ostanu.
function gradientMap(c, ramp) {
    const q = c.getContext("2d");
    const img = q.getImageData(0, 0, c.width, c.height), d = img.data;
    const rgb = ramp.map(hexToRgb);
    const n = rgb.length - 1;
    for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const l = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255;
        const t = Math.min(0.9999, Math.max(0, (l - 0.04) / 0.82)) * n;
        const k = Math.floor(t), f = t - k;
        const a = rgb[k], b = rgb[Math.min(n, k + 1)];
        d[i] = a[0] + (b[0] - a[0]) * f;
        d[i + 1] = a[1] + (b[1] - a[1]) * f;
        d[i + 2] = a[2] + (b[2] - a[2]) * f;
    }
    q.putImageData(img, 0, 0);
    return c;
}

// alfa-kanal spritea procitan jednom; vraca funkciju (x, y) -> je li piksel neproziran
function alphaTester(c) {
    const w = c.width, h = c.height;
    const d = c.getContext("2d").getImageData(0, 0, w, h).data;
    return (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0;
}

// =====================================================================
// VULKAN
// =====================================================================
const RAMP_BASALT = ["#0c0706", "#1d1110", "#331d18", "#4c2b22", "#6a3c2c", "#8c5238"];

// Zid od bazalta: nepravilni kameni blokovi (Voronoi), neke pukotine su pune lave.
function buildVolcanoRock() {
    const S = 256;
    const { c, g: q } = makeCanvas(S, S);
    const rng = mulberry32(60617);
    const pts = [];
    for (let i = 0; i < 58; i++) pts.push({ x: rng() * S, y: rng() * S, tone: rng() });
    const base = ["#2c1b17", "#34201b", "#3c251e", "#2f1c18", "#45291f", "#3a2420"].map(hexToRgb);
    const img = q.createImageData(S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        let d1 = 1e9, d2 = 1e9, k1 = 0, k2 = 0;
        for (let i = 0; i < pts.length; i++) {
            let dx = Math.abs(x - pts[i].x); if (dx > S / 2) dx = S - dx;
            let dy = Math.abs(y - pts[i].y); if (dy > S / 2) dy = S - dy;
            const dd = dx * dx + dy * dy;
            if (dd < d1) { d2 = d1; k2 = k1; d1 = dd; k1 = i; } else if (dd < d2) { d2 = dd; k2 = i; }
        }
        const edge = Math.sqrt(d2) - Math.sqrt(d1);
        let r, gg, b;
        if (edge < 1.3) {
            if (hash2(Math.min(k1, k2) + 7, Math.max(k1, k2) + 99) < 0.24) {
                [r, gg, b] = edge < 0.55 ? [255, 206, 104] : [232, 92, 30];   // lava u pukotini
            } else [r, gg, b] = [14, 9, 8];
        } else {
            const bc = base[k1 % base.length];
            const n = (hash2(x >> 1, y >> 1) - 0.5) * 16 + (pts[k1].tone - 0.5) * 22;
            const f = edge < 2.6 ? 0.7 : 1;
            r = bc[0] * f + n; gg = bc[1] * f + n * 0.7; b = bc[2] * f + n * 0.6;
            if (hash2(x, y + 31) < 0.012) { r += 40; gg += 18; }        // sitni sjaj minerala
        }
        const i4 = (y * S + x) * 4;
        d[i4] = c255(r); d[i4 + 1] = c255(gg); d[i4 + 2] = c255(b); d[i4 + 3] = 255;
    }
    q.putImageData(img, 0, 0);
    return c;
}

function addLavaCracks(c, rng, count) {
    const q = c.getContext("2d");
    const w = c.width;
    const opaqueAt = alphaTester(c);
    const n = count || Math.max(2, Math.floor(w / 18));
    for (let k = 0; k < n; k++) {
        let x = irand(rng, 2, w - 3), y = PLAT_TOP + irand(rng, 1, 4);
        const len = irand(rng, 4, 10);
        for (let j = 0; j < len; j++) {
            if (opaqueAt(x, y)) {
                q.fillStyle = j % 3 === 0 ? "#ffd27a" : "#ff8a2a";
                q.fillRect(x, y, 1, 1);
            }
            y++;
            if (rng() < 0.5) x = Math.max(1, Math.min(w - 2, x + irand(rng, -1, 1)));
        }
    }
    // uzareni gornji rub tu i tamo
    for (let x = 1; x < w - 1; x++) {
        if (rng() < 0.18 && opaqueAt(x, PLAT_TOP)) { q.fillStyle = "#ff6a1a"; q.fillRect(x, PLAT_TOP, 1, 1); }
    }
    return c;
}

function buildVolcanoPillar() {
    const p = gradientMap(buildPillarTexture(), ["#090605", "#1a100e", "#2e1b16", "#432820", "#5c3727"]);
    const q = p.getContext("2d");
    const rng = mulberry32(911);
    for (let k = 0; k < 5; k++) {           // vruce vene lave kroz bazalt
        let x = irand(rng, 2, 12), y = irand(rng, 0, 80);
        for (let j = 0; j < irand(rng, 6, 16); j++) {
            q.fillStyle = j % 4 === 0 ? "#ffcf6a" : "#e8661e";
            q.fillRect(x, y, 1, 1);
            y++;
            if (rng() < 0.45) x = Math.max(1, Math.min(13, x + irand(rng, -1, 1)));
        }
    }
    return p;
}

function buildFissure(rng, h) {
    const { c, g: q } = makeCanvas(9, h);
    let x = 4;
    for (let y = 0; y < h; y++) {
        const wdt = (y > 2 && y < h - 3) ? (hash2(y, h) < 0.5 ? 2 : 1) : 1;
        q.fillStyle = "#2a0a06"; q.fillRect(x - wdt, y, wdt * 2 + 1, 1);
        q.fillStyle = "#e8561a"; q.fillRect(x - wdt + 1, y, Math.max(1, wdt * 2 - 1), 1);
        if (wdt > 1) { q.fillStyle = "#ffd27a"; q.fillRect(x, y, 1, 1); }
        if (rng() < 0.4) x = Math.max(2, Math.min(6, x + irand(rng, -1, 1)));
    }
    return c;
}

function buildObsidian(rng) {
    const { c, g: q } = makeCanvas(16, 14);
    const shards = irand(rng, 3, 5);
    for (let s = 0; s < shards; s++) {
        const bx = irand(rng, 2, 12), hgt = irand(rng, 5, 12), wdt = irand(rng, 2, 3);
        for (let y = 0; y < hgt; y++) {
            const ww = Math.max(1, Math.round(wdt * (y / hgt) + 0.5));
            const yy = 13 - hgt + y;
            q.fillStyle = "#1a1226"; q.fillRect(bx - ww, yy, ww * 2, 1);
            q.fillStyle = "#3b2a5a"; q.fillRect(bx - ww, yy, 1, 1);
            if (y < 2) { q.fillStyle = "#9a7ad8"; q.fillRect(bx - 1, yy, 1, 1); }
        }
    }
    return outlineCanvas(c, "#07050a");
}

function buildSteamVent() {
    const { c, g: q } = makeCanvas(14, 7);
    R(q, 1, 2, 12, 5, "#2a1a16"); R(q, 0, 4, 14, 3, "#1a100e");
    R(q, 4, 1, 6, 3, "#0d0706"); R(q, 5, 2, 4, 1, "#ff6a1a");
    P(q, 2, 2, "#4a2e24"); P(q, 11, 2, "#4a2e24");
    return c;
}

// =====================================================================
// OBLACI
// =====================================================================
const SKY_BANDS = ["#4f97de", "#64a8e6", "#7cb9ee", "#97caf2", "#b5daf4", "#d3e6f3", "#f2e4ea"];

// Puhasti oblak (za pozadinu i za platforme od oblaka)
function buildCloudShape(w, h, rng, pal) {
    pal = pal || { hi: "#ffffff", mid: "#f1f6fb", lo: "#d6e3f1", edge: "#b8cbe2" };
    const { c, g: q } = makeCanvas(w, h);
    const blobs = [];
    const n = Math.max(3, Math.floor(w / 9));
    for (let i = 0; i < n; i++) {
        const bx = (i + 0.5) / n * w + (rng() - 0.5) * 4;
        const r = Math.min(h * 0.55, 4 + rng() * h * 0.45);
        blobs.push({ x: bx, y: h - r - 1, r });
    }
    const inside = (x, y) => {
        if (y >= h - 3 && x > 2 && x < w - 3) return true;
        return blobs.some(b => (x + 0.5 - b.x) ** 2 + (y + 0.5 - b.y) ** 2 <= b.r * b.r);
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!inside(x, y)) continue;
        let col = pal.mid;
        if (!inside(x, y - 1) || !inside(x, y - 2)) col = pal.hi;
        else if (y > h - 4 || !inside(x, y + 2)) col = pal.lo;
        if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y + 1)) col = (y > h / 2) ? pal.edge : pal.hi;
        P(q, x, y, col);
    }
    return c;
}

function buildCloudPlatform(w, rng, thin) {
    const top = PLAT_TOP;
    const bodyH = thin ? 8 : 13;
    const H = top + bodyH + 3;
    const { c, g: q } = makeCanvas(w, H);
    const bumps = [];
    for (let x = 5; x < w - 4; x += irand(rng, 7, 11)) bumps.push({ x, r: irand(rng, 3, 5) });
    const under = [];
    for (let x = 8; x < w - 6; x += irand(rng, 10, 16)) under.push({ x, r: irand(rng, 2, 4) });
    const inside = (x, y) => {
        if (x < 0 || x >= w) return false;
        const cy = top + bodyH / 2, ry = bodyH / 2;
        const ex = Math.min(x + 0.5, w - x - 0.5);
        if (y >= top && y < top + bodyH) {
            if (ex >= ry) return true;
            const dx = (ry - ex) / ry, dy = (y + 0.5 - cy) / ry;
            if (dx * dx + dy * dy <= 1) return true;
        }
        if (bumps.some(b => (x + 0.5 - b.x) ** 2 + (y + 0.5 - (top + 2)) ** 2 <= b.r * b.r)) return true;
        return under.some(b => (x + 0.5 - b.x) ** 2 + (y + 0.5 - (top + bodyH - 1)) ** 2 <= b.r * b.r);
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
        if (!inside(x, y)) continue;
        if (thin && hash2(x * 5, y * 3 + w) < 0.12) continue;         // tanki oblak ima rupice
        let col = thin ? "#e9f1fa" : "#f3f7fc";
        if (!inside(x, y - 1)) col = "#ffffff";
        else if (!inside(x, y + 1) || y > top + bodyH - 2) col = thin ? "#c9d9ec" : "#cbdcef";
        else if (y > top + bodyH * 0.55) col = thin ? "#dae6f3" : "#dfe9f5";
        P(q, x, y, col);
    }
    const o = outlineCanvas(c, thin ? "#a9bfdc" : "#8ea9cc");
    if (thin) { const oq = o.getContext("2d"); oq.globalCompositeOperation = "destination-in"; oq.fillStyle = "rgba(0,0,0,0.78)"; oq.fillRect(0, 0, w, H); }
    return o;
}

function buildMarblePillar() {
    const p = gradientMap(buildPillarTexture(), ["#7a8396", "#a7b0bf", "#cad1dc", "#e5e9f0", "#fbfcfe"]);
    const q = p.getContext("2d");
    for (let y = 0; y < p.height; y += 32) {       // zlatni prstenovi
        R(q, 0, y, 15, 2, "#c99a2a"); R(q, 0, y, 15, 1, "#f2d27a");
    }
    return p;
}

function buildFloatingIsland(rng) {
    const w = irand(rng, 34, 56), h = irand(rng, 22, 30);
    const { c, g: q } = makeCanvas(w, h);
    const topY = 6;
    for (let y = topY; y < h; y++) {
        const t = (y - topY) / (h - topY);
        const half = (w / 2 - 1) * (1 - t * t * 0.95);
        const x0 = Math.round(w / 2 - half), x1 = Math.round(w / 2 + half);
        R(q, x0, y, Math.max(1, x1 - x0), 1, y < topY + 3 ? "#5fa04a" : (t < 0.4 ? "#8a7058" : "#6c5644"));
        if (y >= topY + 3) { P(q, x0, y, "#4c3c30"); if (hash2(y, w) < 0.4) P(q, x0 + irand(rng, 1, 3), y, "#a08468"); }
    }
    R(q, 2, topY, w - 4, 1, "#7cc05e");
    if (rng() < 0.8) {                                       // drvo na otoku
        const tx = irand(rng, 8, w - 9);
        R(q, tx, topY - 4, 1, 4, "#5a3a1e");
        for (let y = -3; y <= 2; y++) for (let x = -3; x <= 3; x++) if (x * x + y * y <= 9) P(q, tx + x, topY - 6 + y, (x + y) < 0 ? "#6fbf55" : "#3f8a34");
    }
    for (let k = 0; k < 3; k++) {                             // vodopad
        if (rng() < 0.35) { const wx = irand(rng, 6, w - 7); for (let y = h - 6; y < h; y++) P(q, wx, y, "#bfe4ff"); }
    }
    return c;
}

// =====================================================================
// SVEMIR
// =====================================================================
function buildStarLayer(seed, count, bright) {
    const S = 256;
    const { c, g: q } = makeCanvas(S, S);
    const rng = mulberry32(seed);
    for (let i = 0; i < count; i++) {
        const x = irand(rng, 0, S - 1), y = irand(rng, 0, S - 1);
        const r = rng();
        const col = r < 0.6 ? (bright ? "#ffffff" : "#8a8fb8") : r < 0.8 ? "#9fd8ff" : r < 0.93 ? "#ffe6a8" : "#ffb0c8";
        P(q, x, y, col);
        if (bright && rng() < 0.12) { q.globalAlpha = 0.45; P(q, x - 1, y, col); P(q, x + 1, y, col); P(q, x, y - 1, col); P(q, x, y + 1, col); q.globalAlpha = 1; }
    }
    return c;
}

function buildNebula(rng, w, h) {
    const { c, g: q } = makeCanvas(w, h);
    const pals = [["#3a1a5a", "#6a2a8a", "#b04ab8"], ["#12324a", "#1d6a7a", "#3ab8b0"], ["#4a1530", "#8a2a50", "#e0608a"]];
    const pal = pick(rng, pals);
    const blobs = [];
    for (let i = 0; i < 7; i++) blobs.push({ x: rng() * w, y: rng() * h, r: 8 + rng() * Math.min(w, h) * 0.35 });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let v = 0;
        blobs.forEach(b => { const d = Math.hypot(x - b.x, y - b.y) / b.r; if (d < 1) v += (1 - d) * 0.6; });
        v += (hash2(x >> 1, y >> 1) - 0.5) * 0.25;
        if (v < 0.18) continue;
        const lvl = v > 0.75 ? 2 : v > 0.42 ? 1 : 0;
        if (lvl === 0 && (x + y) % 2 === 0) continue;          // dither na rubovima
        q.globalAlpha = 0.35 + lvl * 0.18;
        P(q, x, y, pal[lvl]);
    }
    q.globalAlpha = 1;
    return c;
}

function buildPlanet(rng) {
    const kind = irand(rng, 0, 2);
    const r = irand(rng, 9, 17);
    const size = r * 2 + (kind === 0 ? 16 : 4);
    const { c, g: q } = makeCanvas(size + 2, size + 2);
    const cx = size / 2 + 1, cy = size / 2 + 1;
    const pals = [["#c8783a", "#e8a85a", "#8a4a26", "#f0d090"], ["#3a6ac8", "#6a9ae8", "#1e3a7a", "#b8d8ff"], ["#8a8a98", "#b8b8c4", "#5a5a68", "#e0e0e8"]];
    const pal = kind === 2 ? pals[2] : pick(rng, pals.slice(0, 2));
    const ringBack = [], ringFront = [];
    if (kind === 0) {                                     // prsten oko planeta
        for (let a = 0; a < Math.PI * 2; a += 0.02) {
            const x = Math.round(cx + Math.cos(a) * (r + 7)), y = Math.round(cy + Math.sin(a) * (r + 7) * 0.3);
            (Math.sin(a) < 0 ? ringBack : ringFront).push([x, y]);
        }
    }
    ringBack.forEach(([x, y]) => P(q, x, y, "#d8c8a0"));
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
        const d = x * x + y * y;
        if (d > r * r) continue;
        let col = pal[0];
        if (kind !== 2) { const band = Math.floor((y + r) / 3) % 3; col = band === 0 ? pal[0] : band === 1 ? pal[1] : pal[0]; }
        if (x + y > r * 0.6) col = pal[2];                    // sjena
        if (x + y < -r * 0.9) col = pal[3];                   // osvijetljeni rub
        P(q, Math.round(cx + x), Math.round(cy + y), col);
    }
    if (kind === 2) for (let k = 0; k < 5; k++) {             // krateri na mjesecu
        const kx = irand(rng, -r + 3, r - 3), ky = irand(rng, -r + 3, r - 3);
        if (kx * kx + ky * ky < (r - 3) * (r - 3)) { P(q, Math.round(cx + kx), Math.round(cy + ky), pal[2]); P(q, Math.round(cx + kx) - 1, Math.round(cy + ky) - 1, pal[3]); }
    }
    ringFront.forEach(([x, y]) => P(q, x, y, "#f0e0b8"));
    return c;
}

function buildSpacePillar() {
    const p = gradientMap(buildPillarTexture(), ["#06070f", "#12172a", "#222a46", "#353f66", "#55608c"]);
    const q = p.getContext("2d");
    for (let y = 2; y < p.height; y += 4) { q.fillStyle = (y % 12 === 2) ? "#7ff6ff" : "#2aa8c8"; q.fillRect(12, y, 1, 2); }
    for (let y = 8; y < p.height; y += 24) { R(q, 3, y, 6, 3, "#0a0c16"); P(q, 4, y + 1, "#ff4a6a"); P(q, 7, y + 1, "#4affa0"); }
    return p;
}

function addSpaceDetail(c, rng) {
    const q = c.getContext("2d");
    const w = c.width;
    const opaqueAt = alphaTester(c);
    for (let k = 0; k < Math.floor(w / 14); k++) {           // krateri
        const x = irand(rng, 3, w - 4), y = PLAT_TOP + irand(rng, 3, 8);
        if (!opaqueAt(x, y)) continue;
        q.fillStyle = "#151226"; q.fillRect(x, y, 2, 1);
        q.fillStyle = "#8a86b8"; q.fillRect(x, y + 1, 2, 1);
    }
    for (let x = 1; x < w - 1; x += 2) if (opaqueAt(x, PLAT_TOP)) { q.fillStyle = "#5ff0ff"; q.fillRect(x, PLAT_TOP, 1, 1); }
    return c;
}

// =====================================================================
// PLATFORME PO BIOMU
// =====================================================================
const PLATFORM_RAMPS = {
    volcano: { normal: RAMP_BASALT, crumbling: ["#120a08", "#3a1a10", "#6a2c16", "#a8461c", "#e8742a"], moving: ["#0a0808", "#1f1a1a", "#3a3030", "#5a4a44", "#8a6a5a"], bouncy: ["#2a0a04", "#7a1e08", "#c8461a", "#ff8a2a", "#ffd27a"] },
    clouds:  { normal: ["#8fa6c4", "#b8c9de", "#dbe5f0", "#f3f7fb", "#ffffff"], moving: ["#6a5040", "#9a7a5a", "#c8a47a", "#ead2a8", "#fff2d8"], bouncy: ["#2a6a9a", "#4a9ad0", "#8ad0f8", "#c8ecff", "#ffffff"], shopfloor: ["#8a93a6", "#b4bcca", "#d6dce6", "#eef1f6", "#ffffff"] },
    space:   { normal: ["#0a0816", "#1d1838", "#352c5a", "#54487e", "#7a6ca8"], crumbling: ["#0a1a2a", "#1a4a6a", "#3a8ab0", "#8ad8f0", "#e8fcff"], moving: ["#06080e", "#161c2c", "#2a3450", "#4a587a", "#7a8aaa"], bouncy: ["#2a0630", "#6a1a7a", "#c03ac8", "#ff7af0", "#ffe0ff"] }
};

// Sprite platforme za zadanu zonu (biom odreduje izgled, a dvorac i rusevine koriste art.js).
function buildBiomePlatform(type, w, seed, zone) {
    const bio = zoneBiome(zone).key;
    const baseType = type === "arenafloor" ? "shopfloor" : type;
    if (bio === "castle") return buildPlatformSprite(baseType, w, seed, 0);
    if (bio === "ruins") return buildPlatformSprite(baseType, w, seed, 0.6);
    const rng = mulberry32((seed ^ 0x5bd1e995) >>> 0);
    if (bio === "clouds" && (baseType === "normal" || baseType === "crumbling")) {
        return { img: buildCloudPlatform(w, rng, baseType === "crumbling"), theme: bio };
    }
    const s = buildPlatformSprite(baseType, w, seed, 0);
    const ramps = PLATFORM_RAMPS[bio];
    const ramp = ramps[baseType] || ramps.normal;
    const lx = s.img.lanternX, ly = s.img.lanternY;
    gradientMap(s.img, ramp);
    if (s.img2) gradientMap(s.img2, ramp);
    if (bio === "volcano" && baseType !== "moving" && baseType !== "bouncy") addLavaCracks(s.img, rng);
    if (bio === "space" && (baseType === "normal" || baseType === "shopfloor")) addSpaceDetail(s.img, rng);
    if (bio === "clouds" && baseType === "shopfloor") {                // mramorni most sa zlatnim rubom
        const q = s.img.getContext("2d");
        R(q, 0, PLAT_TOP, w, 1, "#f2d27a"); R(q, 0, PLAT_TOP + 11, w, 1, "#c99a2a");
    }
    s.img.lanternX = lx; s.img.lanternY = ly;
    s.theme = bio;
    return s;
}

// =====================================================================
// STUPOVI, GREDE NA GRANICI I OSTALE TEKSTURE PO BIOMU (gradi se kad zatreba)
// =====================================================================
const biomeTexCache = {};
function biomeTextures(bio) {
    if (biomeTexCache[bio]) return biomeTexCache[bio];
    let pl, bg = null, beam = buildZoneBeam(288);
    if (bio === "volcano") {
        pl = buildVolcanoPillar(); bg = buildVolcanoRock();
        gradientMap(beam, RAMP_BASALT); addLavaCracks(beam, mulberry32(3), 10);
    } else if (bio === "clouds") {
        pl = buildMarblePillar();
        gradientMap(beam, ["#8a93a6", "#b4bcca", "#d6dce6", "#eef1f6", "#ffffff"]);
    } else if (bio === "space") {
        pl = buildSpacePillar();
        gradientMap(beam, ["#06070f", "#161c30", "#2a3452", "#46527a", "#6c7aa8"]);
        bg = { far: buildStarLayer(77, 90, false), near: buildStarLayer(78, 55, true) };
    } else {
        pl = buildPillarTexture();
    }
    biomeTexCache[bio] = { pillarL: pl, pillarR: flipCanvas(pl), bg, beam };
    return biomeTexCache[bio];
}

const GLOW_LAVA = buildGlow(22, "255,110,30", 5);
const GLOW_SUN = buildGlow(40, "255,236,170", 6);
const GLOW_CYAN = buildGlow(16, "90,230,255", 4);

// =====================================================================
// DEKORACIJE POZADINE NOVIH BIOMA (po komadima, svaki sloj ima svoj paralaksni faktor)
// =====================================================================
const BIOME_LAYERS = {
    volcano: [{ name: "near", par: 0.6, ch: 160 }],
    clouds:  [{ name: "far", par: 0.22, ch: 220 }, { name: "near", par: 0.6, ch: 160 }],
    space:   [{ name: "far", par: 0.14, ch: 240 }, { name: "near", par: 0.35, ch: 160 }]
};
const biomeChunks = new Map();

function genBiomeChunk(bio, layer, ci, ch) {
    const rng = mulberry32((ci * 92821 + layer.length * 7 + bio.length * 1013 + 17) >>> 0);
    const y0 = ci * ch;
    const items = [];
    const place = (w, h, xMin, xMax) => {
        for (let a = 0; a < 20; a++) {
            const x = irand(rng, xMin, Math.max(xMin, xMax - w));
            const y = y0 + irand(rng, 0, Math.max(0, ch - h));
            if (items.every(it => x + w + 6 <= it.x || x >= it.x + it.w + 6 || y + h + 6 <= it.y || y >= it.y + it.h + 6)) return { x, y };
        }
        return null;
    };
    if (bio === "volcano") {
        if (rng() < 0.55) { const w = irand(rng, 6, 13), h = irand(rng, 60, 150), p = place(w, h, 24, 296); if (p) items.push({ kind: "lavafall", x: p.x, y: p.y, w, h, seed: rng() * 10 }); }
        for (let i = irand(rng, 1, 3); i > 0; i--) { const h = irand(rng, 14, 34), p = place(9, h, 20, 300); if (p) items.push({ kind: "fissure", x: p.x, y: p.y, w: 9, h, img: buildFissure(rng, h), seed: rng() * 10 }); }
        for (let i = irand(rng, 0, 2); i > 0; i--) { const p = place(16, 14, 20, 300); if (p) items.push({ kind: "img", x: p.x, y: p.y, w: 16, h: 14, img: buildObsidian(rng) }); }
        if (rng() < 0.45) { const p = place(14, 7, 24, 296); if (p) items.push({ kind: "vent", x: p.x, y: p.y, w: 14, h: 7, img: buildSteamVent(), seed: rng() * 10 }); }
    } else if (bio === "clouds") {
        if (layer === "far") {
            if (rng() < 0.6) { const img = buildFloatingIsland(rng); const p = place(img.width, img.height, -10, 330); if (p) items.push({ kind: "img", x: p.x, y: p.y, w: img.width, h: img.height, img, faded: 0.55 }); }
            for (let i = irand(rng, 1, 2); i > 0; i--) { const w = irand(rng, 40, 80), h = irand(rng, 14, 22); const img = buildCloudShape(w, h, rng, { hi: "#ffffff", mid: "#eef4fb", lo: "#d8e4f2", edge: "#c8d8ec" }); const p = place(w, h, -30, 350); if (p) items.push({ kind: "cloud", x: p.x, y: p.y, w, h, img, drift: (rng() - 0.5) * 6, faded: 0.75 }); }
        } else {
            for (let i = irand(rng, 1, 2); i > 0; i--) { const w = irand(rng, 24, 50), h = irand(rng, 10, 16); const img = buildCloudShape(w, h, rng); const p = place(w, h, -20, 340); if (p) items.push({ kind: "cloud", x: p.x, y: p.y, w, h, img, drift: (rng() - 0.5) * 12, faded: 0.9 }); }
            if (rng() < 0.5) { const p = place(30, 10, 20, 300); if (p) items.push({ kind: "birds", x: p.x, y: p.y, w: 30, h: 10, seed: rng() * 10, n: irand(rng, 2, 4) }); }
        }
    } else if (bio === "space") {
        if (layer === "far") {
            if (rng() < 0.55) { const w = irand(rng, 60, 110), h = irand(rng, 40, 70); const p = place(w, h, -40, 360); if (p) items.push({ kind: "img", x: p.x, y: p.y, w, h, img: buildNebula(rng, w, h) }); }
            if (rng() < 0.38) { const img = buildPlanet(rng); const p = place(img.width, img.height, -10, 330); if (p) items.push({ kind: "img", x: p.x, y: p.y, w: img.width, h: img.height, img }); }
        } else {
            for (let i = irand(rng, 4, 8); i > 0; i--) items.push({ kind: "twinkle", x: irand(rng, -20, 340), y: y0 + irand(rng, 0, ch), w: 1, h: 1, seed: rng() * 10, col: pick(rng, ["#ffffff", "#bfe8ff", "#ffe6b0"]) });
            if (rng() < 0.18) { const p = place(14, 8, 20, 300); if (p) items.push({ kind: "satellite", x: p.x, y: p.y, w: 14, h: 8, seed: rng() * 10 }); }
        }
    }
    return items;
}

function getBiomeChunk(bio, layer, ci) {
    const key = bio + ":" + layer.name + ":" + ci;
    let items = biomeChunks.get(key);
    if (!items) {
        if (biomeChunks.size > 240) biomeChunks.clear();
        items = genBiomeChunk(bio, layer.name, ci, layer.ch);
        biomeChunks.set(key, items);
    }
    return items;
}

function drawBiomeItem(it, x, y, glows) {
    if (it.kind === "img") {
        if (it.faded) g.globalAlpha = it.faded;
        g.drawImage(it.img, x, y);
        g.globalAlpha = 1;
    } else if (it.kind === "cloud") {
        const dx = Math.round(Math.sin(time * 0.1 + it.x) * 3 + it.drift * Math.sin(time * 0.05));
        g.globalAlpha = it.faded || 1;
        g.drawImage(it.img, x + dx, y);
        g.globalAlpha = 1;
    } else if (it.kind === "lavafall") {
        for (let yy = 0; yy < it.h; yy++) {
            const sy = y + yy;
            if (sy < -2 || sy > VH) continue;
            const flow = (((yy - time * 38 + it.seed * 40) % 14) + 14) % 14;
            const wob = Math.round(Math.sin((yy + time * 20) * 0.3 + it.seed) * 0.6);
            R(g, x + wob, sy, it.w, 1, flow < 2 ? "#ffd27a" : flow < 6 ? "#ff8a2a" : "#e2531c");
            P(g, x + wob, sy, "#7a1a0c"); P(g, x + wob + it.w - 1, sy, "#a02a10");
        }
        R(g, x - 3, y + it.h - 1, it.w + 6, 2, "#ffb040");
        if (Math.random() < 0.06) spawn(x - OX + it.w / 2, y + camera.top + it.h - 2, 1, { col: ["#ffd27a", "#ff8a2a"], speed: 30, spread: 2, life: 0.4, grav: 200 });
        glows.push({ img: GLOW_LAVA, x: x + it.w / 2, y: y + it.h - 2, a: 0.5 });
        glows.push({ img: GLOW_LAVA, x: x + it.w / 2, y: y + it.h * 0.4, a: 0.25 });
    } else if (it.kind === "fissure") {
        g.drawImage(it.img, x, y);
        glows.push({ img: GLOW_LAVA, x: x + 4, y: y + it.h / 2, a: 0.22 + Math.sin(time * 2 + it.seed) * 0.08 });
    } else if (it.kind === "vent") {
        g.drawImage(it.img, x, y);
        for (let k = 0; k < 5; k++) {                          // dim iz pukotine
            const t = (time * 0.5 + it.seed + k * 0.2) % 1;
            g.fillStyle = "rgba(120,110,110," + (0.3 * (1 - t)).toFixed(2) + ")";
            g.fillRect(x + 6 + Math.round(Math.sin(t * 7 + k) * 3), y - Math.round(t * 30), 2, 2);
        }
        glows.push({ img: GLOW_LAVA, x: x + 7, y: y + 2, a: 0.2 });
    } else if (it.kind === "birds") {
        for (let i = 0; i < it.n; i++) {
            const bx = x + ((time * 14 + it.seed * 40 + i * 9) % 340) - 20, by = y + i * 3 + Math.round(Math.sin(time * 3 + i) * 2);
            const up = Math.floor(time * 6 + i) % 2 === 0;
            g.fillStyle = "#3a4a66";
            g.fillRect(bx, by, 1, 1); g.fillRect(bx + 4, by, 1, 1);
            g.fillRect(bx + 1, by + (up ? -1 : 1), 1, 1); g.fillRect(bx + 3, by + (up ? -1 : 1), 1, 1);
            g.fillRect(bx + 2, by, 1, 1);
        }
    } else if (it.kind === "twinkle") {
        const a = 0.5 + 0.5 * Math.sin(time * 3 + it.seed * 5);
        g.globalAlpha = a;
        P(g, x, y, it.col);
        if (a > 0.8) { P(g, x - 1, y, it.col); P(g, x + 1, y, it.col); P(g, x, y - 1, it.col); P(g, x, y + 1, it.col); }
        g.globalAlpha = 1;
    } else if (it.kind === "satellite") {
        const bx = x + Math.round(Math.sin(time * 0.2 + it.seed) * 10);
        R(g, bx, y + 3, 4, 2, "#2a6ac8"); R(g, bx + 10, y + 3, 4, 2, "#2a6ac8");
        R(g, bx + 4, y + 2, 6, 4, "#b8bcc8"); P(g, bx + 7, y + 1, "#b8bcc8");
        if (Math.floor(time * 2 + it.seed) % 2 === 0) P(g, bx + 7, y, "#ff4a4a");
    }
}

// Pozadina novog bioma (sve osim stupova, koji su zajednicki u game.js)
function drawBiomeScene(bio, loop, camY) {
    const tex = biomeTextures(bio);
    const glows = [];
    if (bio === "volcano") {
        const TS = tex.bg.width, bgCam = Math.round(camY * 0.6);
        const sx0 = ((OX % TS) + TS) % TS - TS, sy0 = -(((bgCam % TS) + TS) % TS);
        for (let y = sy0; y < VH; y += TS) for (let x = sx0; x < VW; x += TS) g.drawImage(tex.bg, x, y);
    } else if (bio === "clouds") {
        const n = SKY_BANDS.length;
        for (let y = 0; y < VH; y += 3) {
            const t = y / VH * (n - 1), k = Math.min(n - 2, Math.floor(t));
            g.fillStyle = mix(SKY_BANDS[k], SKY_BANDS[k + 1], t - k);
            g.fillRect(0, y, VW, 3);
        }
        const sunX = OX + 250, sunY = 34;                    // sunce stoji na mjestu
        glows.push({ img: GLOW_SUN, x: sunX, y: sunY, a: 0.7 });
        for (let yy = -9; yy <= 9; yy++) for (let xx = -9; xx <= 9; xx++) {
            const d = xx * xx + yy * yy;
            if (d <= 81) P(g, sunX + xx, sunY + yy, d > 64 ? "#ffe8a0" : "#fff8d8");
        }
    } else if (bio === "space") {
        const grd = ["#05040e", "#080718", "#0c0a22"];
        for (let i = 0; i < 3; i++) { g.fillStyle = grd[i]; g.fillRect(0, Math.floor(VH * i / 3), VW, Math.ceil(VH / 3) + 1); }
        [[tex.bg.far, 0.06], [tex.bg.near, 0.2]].forEach(([img, par]) => {
            const TS = img.width, c2 = Math.round(camY * par);
            const sx0 = ((OX % TS) + TS) % TS - TS, sy0 = -(((c2 % TS) + TS) % TS);
            for (let y = sy0; y < VH; y += TS) for (let x = sx0; x < VW; x += TS) g.drawImage(img, x, y);
        });
        const k = Math.floor(time / 6.5);                    // povremeni zvjezdani krijes
        const ph = time / 6.5 - k;
        if (ph < 0.12) {
            const sx = OX + 30 + hash2(k, 3) * 260, sy = 20 + hash2(k, 5) * VH * 0.5;
            for (let i = 0; i < 10; i++) { g.globalAlpha = (1 - i / 10) * 0.9; P(g, Math.round(sx + ph * 600 - i * 2), Math.round(sy + ph * 300 - i), "#ffffff"); }
            g.globalAlpha = 1;
        }
    }
    BIOME_LAYERS[bio].forEach(layer => {
        const lc = Math.round(camY * layer.par);
        const c0 = Math.floor(lc / layer.ch) - 1, c1 = Math.floor((lc + VH) / layer.ch) + 1;
        for (let ci = c0; ci <= c1; ci++) getBiomeChunk(bio, layer, ci).forEach(it => {
            const x = OX + it.x, y = it.y - lc;
            if (y + it.h < -4 || y > VH + 4) return;
            drawBiomeItem(it, x, y, glows);
        });
    });
    if (bio === "volcano") {                                 // vrucina odozdo
        for (let i = 0; i < 6; i++) { g.fillStyle = "rgba(255,70,20," + (0.03 * (i + 1)).toFixed(2) + ")"; g.fillRect(0, VH - 60 + i * 10, VW, 10); }
    }
    const dark = (bio === "volcano" ? 0.14 : 0) + Math.min(0.3, 0.08 * loop);
    if (dark > 0) { g.fillStyle = "rgba(4,2,6," + dark.toFixed(2) + ")"; g.fillRect(0, 0, VW, VH); }
    g.globalCompositeOperation = "lighter";
    glows.forEach(gl => { g.globalAlpha = Math.max(0, gl.a); g.drawImage(gl.img, Math.round(gl.x - gl.img.width / 2), Math.round(gl.y - gl.img.height / 2)); });
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
}

// koliko je zatamnjen prostor izvan tornja
function outsideShade(bio) { return bio === "clouds" ? 0.22 : bio === "space" ? 0.4 : 0.62; }

// =====================================================================
// AMBIJENTALNE CESTICE (pepeo, zar, vjetar, svemirska prasina)
// =====================================================================
function biomeAmbient(bio, loop, dt) {
    const rnd = Math.random();
    const x = INNER_L + Math.random() * (INNER_R - INNER_L);
    if (bio === "ruins" && rnd < 0.3 + 0.05 * loop) {
        const ember = Math.random() < 0.15;
        particles.push({ x, y: camera.top - 2, vx: (Math.random() - 0.5) * 14, vy: 12 + Math.random() * 22, life: 9, max: 9, grav: 0, size: 1,
            col: ember ? (Math.random() < 0.5 ? "#ff7a3a" : "#ffb04a") : (Math.random() < 0.5 ? "#5a5860" : "#3e3c44") });
    } else if (bio === "volcano" && rnd < 0.45) {
        particles.push({ x, y: camera.top + VH + 2, vx: (Math.random() - 0.5) * 16, vy: -(18 + Math.random() * 30), life: 8, max: 8, grav: 0, size: 1,
            col: Math.random() < 0.6 ? "#ff8a2a" : (Math.random() < 0.5 ? "#ffd27a" : "#5a3a34") });
    } else if (bio === "clouds" && rnd < 0.12) {
        const dir = Math.random() < 0.5 ? -1 : 1;
        particles.push({ x: dir > 0 ? INNER_L : INNER_R, y: camera.top + Math.random() * VH, vx: dir * (60 + Math.random() * 50), vy: 0, life: 4, max: 4, grav: 0, size: 1, len: 6 + Math.floor(Math.random() * 8), col: "rgba(255,255,255,0.55)" });
    } else if (bio === "space" && rnd < 0.1) {
        particles.push({ x, y: camera.top + Math.random() * VH, vx: (Math.random() - 0.5) * 6, vy: (Math.random() - 0.5) * 6, life: 6, max: 6, grav: 0, size: 1, col: Math.random() < 0.5 ? "#6a74a8" : "#9fd8ff" });
    }
}
