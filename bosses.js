// ===== Rogue Tower - BOSSEVI =====
// Na kraju svakog bioma (svakih 500 m) je arena: pun pod, nekoliko izbocina i zapecaceni most
// iznad. Kamera se zakljuca dok boss ne padne. Boss se ozljeduje stompom SAMO dok je ranjiv
// (jasno vidljivo stanje), sve ostalo vrijeme stomp se samo odbije od oklopa.
// Nakon pobjede most se otvori, srca se napune i na mostu ceka trgovac.

let boss = null;
const BOSS_ORDER = ["knight", "king", "worm", "storm", "guardian"];
const BOSS_NAMES = { knight: "The Royal Knight", king: "The Fallen King", worm: "The Lava Worm", storm: "The Storm King", guardian: "The Star Guardian" };
const ARENA_H = 192;
// Izbocine u areni. Srednja izbocina je uvijek centrirana na x=160: lebdeci bossevi se iznad nje
// spuste dok su ranjivi. U areni Viteza i Cuvara prostor uz zidove ostaje slobodan, da se
// bossa zaglavljenog u zidu moze zgaziti odozgo.
const ARENA_LAYOUTS = {
    default: [{ dy: 48, xT: 1, wT: 5 }, { dy: 48, xT: 14, wT: 5 }, { dy: 96, xT: 7, wT: 6 }, { dy: 144, xT: 2, wT: 5 }, { dy: 144, xT: 13, wT: 5 }],
    openWalls: [{ dy: 48, xT: 4, wT: 4 }, { dy: 48, xT: 12, wT: 4 }, { dy: 96, xT: 8, wT: 4 }, { dy: 144, xT: 2, wT: 5 }, { dy: 144, xT: 13, wT: 5 }],
    worm: [{ dy: 44, xT: 1, wT: 4 }, { dy: 44, xT: 8, wT: 4 }, { dy: 44, xT: 15, wT: 4 }, { dy: 92, xT: 4, wT: 4 }, { dy: 92, xT: 12, wT: 4 }, { dy: 140, xT: 7, wT: 6 }]
};
const ARENA_LAYOUT_OF = { knight: "openWalls", guardian: "openWalls", worm: "worm" };
const WORM_GAPS = [40, 160, 280];           // sredine razmaka izmedu izbocina u areni crva
// gdje lebdi ranjivi boss: iznad srednje izbocine (dohvatljivo skokom s nje ili s gornjih izbocina)
function vulnerableHover(b) { return { x: 160 - b.w / 2, y: b.arena.floorY - 112 - b.h }; }

function bossMul(b) { return 1 + 0.15 * b.loop; }
function bWarn(b, base) { return Math.max(0.5, base * (1 - 0.06 * b.loop)); }
function bCx(b) { return b.x + b.w / 2; }
function bSet(b, s) { b.state = s; b.st = 0; }

// ----- arena: gradi se u generateRow kad se dode do granice bioma -----
function buildArenaRows(row) {
    const zone = zoneAtWorldY(run.lastRowY - 4);
    const A = run.lastRowY - 48;
    const type = BOSS_ORDER[zone % 5];
    const arena = { zone, type, floorY: A, ceilY: A - ARENA_H, state: "waiting", ledges: [], index: run.bossCount + 1 };
    const floor = makePlatform(row, A, INNER_L, INNER_R - INNER_L, "arenafloor");
    floor.arena = arena;
    platforms.push(floor);
    arena.floor = floor;
    const layout = ARENA_LAYOUTS[ARENA_LAYOUT_OF[type] || "default"];
    const rowFor = {};
    let r = row;
    layout.forEach(L => {
        if (rowFor[L.dy] === undefined) rowFor[L.dy] = ++r;
        const p = makePlatform(rowFor[L.dy], A - L.dy, L.xT * TILE, L.wT * TILE, "normal");
        p.arenaLedge = true; p.arena = arena;
        platforms.push(p);
        arena.ledges.push({ L, p, row: rowFor[L.dy], t: 0 });
    });
    r++;
    const bridge = makePlatform(r, A - ARENA_H, INNER_L, INNER_R - INNER_L, "shopfloor");
    bridge.shop = { index: run.bossCount + 1, offers: null, sold: {} };
    bridge.sealed = true;
    bridge.arena = arena;
    arena.bridge = bridge;
    platforms.push(bridge);
    run.shopYs.push(bridge.y - ZONE_GAP);
    run.arenas.push(arena);
    run.bossCount++;
    run.lastRowY = bridge.y;
    run.highestGeneratedRow = r;
    run.lastWasShop = true;
    run.lastCenterTile = 14;
    run.rowsIntoBiome = 0;
}

function checkArenaStart() {
    for (const a of run.arenas) {
        if (a.state !== "waiting") continue;
        if (player.onGround && player.y + PLAYER_H <= a.floorY + 1 && player.y > a.ceilY) startBossFight(a);
    }
}

function startBossFight(a) {
    a.state = "fight";
    run.activeArena = a;
    enemies.forEach(e => { if (e.y > a.ceilY - 30 && e.y < a.floorY + 60) e.dead = true; });
    foeShots = [];
    const zl = zoneLoop(a.zone);
    boss = { type: a.type, arena: a, loop: zl, x: 0, y: 0, w: 20, h: 26, vx: 0, vy: 0, facing: -1, hp: 3, state: "intro", st: 0, t: 0, flash: 0, inv: 0, count: 0 };
    BOSS_DEFS[a.type].init(boss);
    boss.maxHp = boss.hp;
    showBossBar(BOSS_NAMES[a.type] + (zl > 0 ? " " + (ROMAN_NUM[zl] || zl + 1) : ""));
    showBanner("~ " + BOSS_NAMES[a.type] + " ~");
    Sound.setTheme("boss");
    Sound.play("bossRoar");
    shakeScreen(0.5);
}

function hitBoss(b) {
    b.hp -= chaosDmg(); b.flash = 0.5; b.inv = 0.9;          // Staklena kost: dupla steta
    Sound.play("bossHit");
    shakeScreen(0.3);
    spawn(bCx(b), b.y + 4, 14, { col: ["#ffffff", "#ffe08a", "#ff8a6a"], speed: 80, spread: 6.3, life: 0.5 });
    updateBossBar();
    const def = BOSS_DEFS[b.type];
    if (b.hp <= 0) { b.dying = true; bSet(b, "dying"); Sound.play("bossDie"); return; }
    if (def.onHit) def.onHit(b);
}

function finishBoss(b) {
    const a = b.arena;
    a.state = "won";
    a.bridge.sealed = false;
    if (a.floor.lava) { a.floor.lava = false; a.floor.cooled = true; }
    run.activeArena = null;
    run.bossesBeaten = (run.bossesBeaten || 0) + 1;
    enemies.forEach(e => { if (e.y > a.ceilY - 30 && e.y < a.floorY + 60) killEnemy(e, undefined, true); });
    addPoints(10, bCx(b), b.y);
    foeShots = [];
    a.ledges.forEach(l => { if (l.p.removed) respawnLedge(a, l); l.p.burning = 0; });
    player.hp = player.maxHp;
    updateHearts();
    hideBossBar();
    boss = null;
    showBanner("VICTORY!");
    Sound.play("victory");
    Sound.setTheme(zoneBiome(a.zone).music);
    spawn(INNER_L + 144, a.ceilY + 20, 40, { col: ["#ffd24a", "#ffffff", "#ff8a6a", "#5ef09a"], speed: 120, spread: 6.3, life: 1.2, grav: 120 });
}

function respawnLedge(a, l) {
    const p = makePlatform(l.row, a.floorY - l.L.dy, l.L.xT * TILE, l.L.wT * TILE, "normal");
    p.arenaLedge = true; p.arena = a;
    platforms.push(p);
    l.p = p; l.t = 0;
    spawn(p.x + p.width / 2, p.y, 10, { col: DUST, speed: 50, spread: 6.3, life: 0.4 });
}

function updateBoss(dt) {
    if (!boss) return;
    const b = boss, a = b.arena;
    b.t += dt; b.st += dt;
    if (b.flash > 0) b.flash -= dt;
    if (b.inv > 0) b.inv -= dt;
    // urusene izbocine se obnove nakon nekoliko sekundi, goruce se ugase
    a.ledges.forEach(l => {
        if (l.p.removed) { l.t += dt; if (l.t > 5) respawnLedge(a, l); }
        if (l.p.burning > 0) l.p.burning -= dt;
    });
    if (player.onGround && player.standingPlatform && player.standingPlatform.burning > 0) {
        if (hurtPlayer(1, pCx())) player.vy = -300;
    }
    if (b.dying) {
        if (Math.random() < 0.5) spawn(b.x + Math.random() * b.w, b.y + Math.random() * b.h, 4, { col: ["#ffffff", "#ffd24a", "#ff6a2a"], speed: 60, spread: 6.3, life: 0.5 });
        if (Math.floor(b.st * 6) !== Math.floor((b.st - dt) * 6)) Sound.play("explode");
        if (b.st > 1.8) finishBoss(b);
        return;
    }
    BOSS_DEFS[b.type].update(b, dt);
    bossContact(b);
}

function bossContact(b) {
    const def = BOSS_DEFS[b.type];
    const hb = def.box(b);
    if (!hb || !boxHit(pBox(), hb)) return;
    if (player.boostTrail > 0) {                         // super skok: pogodi ranjivog bossa, inace bez stete
        if (def.vulnerable(b) && b.inv <= 0) { hitBoss(b); spawn(pCx(), pCy(), 12, { col: BOOST_COL, speed: 80, spread: 6.3, life: 0.45 }); }
        return;
    }
    const prevBottom = player.prevY + PLAYER_H;
    if (player.vy > 0 && prevBottom <= hb.y + 6) {
        stompBounce(hb.y);
        if (def.vulnerable(b) && b.inv <= 0) hitBoss(b);
        else Sound.play("clank");
        return;
    }
    if (!def.harmless || !def.harmless(b)) hurtPlayer(1, hb.x + hb.w / 2);
}

function drawBoss(camY, pass) {
    if (!boss) return;
    const b = boss;
    const sx = OX + Math.round(b.x), sy = Math.round(b.y) - camY;
    const def = BOSS_DEFS[b.type];
    if (pass === 0) {
        if (b.dying && Math.floor(b.st * 12) % 2 === 0) return;
        if (b.flash > 0) drawBossHurt(b, def, sx, sy);
        else def.draw(b, sx, sy);
        if (def.vulnerable(b) && Math.floor(time * 6) % 2 === 0) drawWeakMark(sx + b.w / 2, sy - 6);
    } else if (def.tele) def.tele(b, sx, sy);
}

// pogoden boss pocrveni u svom obliku: crta se u zaseban sloj pa se oboji samo ono sto je nacrtano
let bossHurtLayer = null;
function drawBossHurt(b, def, sx, sy) {
    if (!bossHurtLayer || bossHurtLayer.c.width !== VW || bossHurtLayer.c.height !== VH) bossHurtLayer = makeCanvas(VW, VH);
    const L = bossHurtLayer.g, main = g;
    L.globalCompositeOperation = "source-over"; L.globalAlpha = 1;
    L.clearRect(0, 0, VW, VH);
    g = L;
    try { def.draw(b, sx, sy); } finally { g = main; }
    L.globalCompositeOperation = "source-atop";
    L.globalAlpha = Math.min(0.85, 0.35 + b.flash);          // jace na pocetku pa izblijedi
    L.fillStyle = Math.floor(time * 16) % 2 ? "#ff2a2a" : "#ff6a5a";
    L.fillRect(0, 0, VW, VH);
    L.globalCompositeOperation = "source-over"; L.globalAlpha = 1;
    g.drawImage(bossHurtLayer.c, 0, 0);
}

// strelica "skoci ovdje" iznad bossa dok je ranjiv
function drawWeakMark(cx, y) {
    const x = Math.round(cx), yy = Math.round(y) + Math.round(Math.sin(time * 10) * 2);
    g.fillStyle = "#5ef09a";
    g.fillRect(x - 3, yy - 3, 7, 1); g.fillRect(x - 2, yy - 2, 5, 1); g.fillRect(x - 1, yy - 1, 3, 1); g.fillRect(x, yy, 1, 1);
    g.fillRect(x - 1, yy - 7, 3, 4);
}

// ----- traka zdravlja bossa (HTML) -----
function showBossBar(name) {
    document.getElementById("bossName").textContent = name;
    document.getElementById("bossBar").hidden = false;
    updateBossBar();
}
function updateBossBar() {
    if (!boss) return;
    document.getElementById("bossHpFill").style.width = Math.max(0, boss.hp / boss.maxHp * 100) + "%";
}
function hideBossBar() { document.getElementById("bossBar").hidden = true; }

// ----- zapecaceni most iznad arene -----
function drawArenaSeal(camY) {
    run.arenas.forEach(a => {
        if (!a.bridge.sealed) return;
        const y = Math.round(a.bridge.y) - camY + 16;
        if (y < -20 || y > VH + 20) return;
        for (let x = INNER_L; x < INNER_R; x += 8) {           // svjetlece runske resetke
            const on = (Math.floor(time * 4) + x / 8) % 3 !== 0;
            R(g, OX + x, y, 6, 2, on ? "#c03aff" : "#5a1a7a");
            P(g, OX + x + 2, y + 2, "#3a0a4a"); P(g, OX + x + 3, y + 3, "#3a0a4a");
        }
        glowsDraw(GLOW_PURPLE, OX + 80, y, 0.35); glowsDraw(GLOW_PURPLE, OX + 240, y, 0.35);
    });
}

// ----- lava u areni Lavnog Crva -----
function drawArenaLava(camY) {
    const a = run.activeArena;
    if (!a || (!a.floor.lava && !(a.lavaWarn > 0))) return;
    const y0 = Math.round(a.floorY) - camY;
    if (a.floor.lava) {
        for (let x = INNER_L; x < INNER_R; x++) {
            const h = 3 + Math.round(Math.sin(x * 0.3 + time * 4) * 1.5);
            const c = ((x + Math.floor(time * 30)) % 10) < 3 ? "#ffd27a" : "#ff6a1a";
            R(g, OX + x, y0 - h + 2, 1, h, c);
            R(g, OX + x, y0 + 2, 1, 12, "#c8340e");
        }
        glowsDraw(GLOW_LAVA, OX + 80, y0, 0.6); glowsDraw(GLOW_LAVA, OX + 160, y0, 0.6); glowsDraw(GLOW_LAVA, OX + 240, y0, 0.6);
    } else if (Math.floor(time * 10) % 2 === 0) {
        for (let x = INNER_L; x < INNER_R; x += 3) P(g, OX + x, y0 + 1 + (x % 2), "#ff6a1a");   // pod se zari prije nego postane lava
    }
}

const BOSS_DEFS = {};

// =====================================================================
// BOSS 1: KRALJEVSKI VITEZ - ruši platforme udarcem štita; ranjiv kad mu se mač zaglavi u zidu
// =====================================================================
BOSS_DEFS.knight = {
    init(b) { b.w = 20; b.h = 26; b.hp = 3 + b.loop; b.x = INNER_R - 70; b.y = b.arena.floorY - b.h; b.facing = -1; },
    box(b) { return { x: b.x, y: b.y, w: b.w, h: b.h }; },
    vulnerable(b) { return b.state === "stuck" || b.state === "pull"; },
    harmless(b) { return b.state === "stuck" || b.state === "pull" || b.state === "intro"; },
    update(b, dt) {
        const A = b.arena.floorY;
        b.y = A - b.h;
        const dx = pCx() - bCx(b);
        if (b.state === "intro") { if (b.st > 1.2) bSet(b, "walk"); }
        else if (b.state === "walk") {
            b.facing = Math.sign(dx) || b.facing;
            if (Math.abs(dx) > 20) b.x += b.facing * 32 * bossMul(b) * dt;
            if (b.st > 1.6) {
                b.count++;
                if (b.count % 3 === 0) { bSet(b, "bashWarn"); Sound.play("warn"); }
                else { bSet(b, "chargeWarn"); Sound.play("swordDraw"); }
            }
        } else if (b.state === "chargeWarn") {
            b.facing = Math.sign(dx) || b.facing;
            if (b.st > bWarn(b, 0.85)) { bSet(b, "charge"); Sound.play("dash"); }
        } else if (b.state === "charge") {
            b.x += b.facing * 240 * bossMul(b) * dt;
            if (Math.random() < 0.6) spawn(bCx(b) - b.facing * 10, A, 1, { col: DUST, speed: 30, life: 0.4 });
            if (b.x <= INNER_L || b.x + b.w >= INNER_R) {      // mac se zabije u zid tornja
                b.x = Math.max(INNER_L, Math.min(INNER_R - b.w, b.x));
                bSet(b, "stuck"); Sound.play("clank"); shakeScreen(0.35);
                spawn(b.facing > 0 ? INNER_R : INNER_L, b.y + 12, 14, { col: ["#ffe08a", "#ffffff", "#8a8f9a"], speed: 80, spread: 2, angle: b.facing > 0 ? Math.PI : 0, life: 0.5 });
            }
        } else if (b.state === "stuck") {
            if (Math.random() < 0.3) spawn(b.facing > 0 ? INNER_R - 2 : INNER_L + 2, b.y + 12, 1, { col: "#ffe08a", speed: 30, life: 0.25 });
            if (b.st > bWarn(b, 2.3)) { bSet(b, "pull"); Sound.play("swordDraw"); }
        } else if (b.state === "pull") {
            if (b.st > 0.5) { b.x -= b.facing * 6; bSet(b, "walk"); }
        } else if (b.state === "bashWarn") {
            if (b.st > bWarn(b, 0.8)) {
                bSet(b, "bash"); Sound.play("shockwave"); shakeScreen(0.45);
                [-1, 1].forEach(s => fireShot("wave", bCx(b) + s * 10, A - 4, s * 165 * bossMul(b), 0, { r: 4, life: 2.2 }));
                b.arena.ledges.forEach(l => {                    // udarac stita rusi izbocine u blizini
                    const p = l.p;
                    if (!p.removed && Math.abs(p.x + p.width / 2 - bCx(b)) < 110 && (p.crumbleTimer === null || p.crumbleTimer === undefined)) {
                        p.type = "crumbling"; p.crumbleTimer = 0.7;
                    }
                });
            }
        } else if (b.state === "bash") {
            if (b.st > 0.7) bSet(b, "walk");
        }
    },
    onHit(b) { b.x -= b.facing * 4; },
    draw(b, sx, sy) {
        const f = b.facing, st = b.state;
        const steel = "#8b93a6", steelD = "#5a6070", steelH = "#c8ced8", gold = "#e3b341", out = "#14161c";
        const walk = st === "walk" ? Math.round(Math.sin(b.t * 10) * 1.5) : 0;
        R(g, sx + 4, sy + 18 + walk, 5, 8 - walk, steelD); R(g, sx + 11, sy + 18 - walk, 5, 8 + walk, steelD);    // noge
        R(g, sx + 3, sy + 8, 14, 11, steel); R(g, sx + 3, sy + 8, 14, 2, steelH); R(g, sx + 3, sy + 16, 14, 2, gold);
        R(g, sx + 2, sy + 8, 1, 11, out); R(g, sx + 17, sy + 8, 1, 11, out);
        R(g, sx + 5, sy, 10, 9, steel); R(g, sx + 5, sy, 10, 1, steelH); R(g, sx + 4, sy + 1, 1, 7, out); R(g, sx + 15, sy + 1, 1, 7, out);
        const eyes = (st === "chargeWarn" || st === "charge" || st === "bashWarn") ? "#ff2a2a" : "#1a1a22";
        R(g, sx + 6, sy + 4, 8, 2, "#1a1a22"); P(g, sx + (f > 0 ? 10 : 7), sy + 4, eyes); P(g, sx + (f > 0 ? 12 : 9), sy + 4, eyes);
        for (let i = 0; i < 6; i++) P(g, sx + 10 - f * i, sy - 1 - (i < 3 ? 1 : 0) + Math.round(Math.sin(b.t * 8 + i) * 0.6), "#c8282a");    // perjanica
        // stit
        const shY = st === "bashWarn" ? sy - 6 : (st === "bash" ? sy + 12 : sy + 7);
        const shX = f > 0 ? sx + 16 : sx - 3;
        R(g, shX, shY, 7, 14, "#2a4a9a"); R(g, shX, shY, 7, 1, "#5a7ad8"); R(g, shX + 3, shY + 2, 1, 10, gold); R(g, shX + 1, shY + 5, 5, 1, gold);
        R(g, shX - 1, shY, 1, 14, out); R(g, shX + 7, shY, 1, 14, out);
        if (st === "bashWarn" && Math.floor(time * 12) % 2) glowsDraw(GLOW_GOLD, shX + 3, shY + 7, 0.9);
        // mac
        const hx = f > 0 ? sx + 4 : sx + 16, hy = sy + 13;
        const blade = "#e8ecf2";
        if (st === "chargeWarn") { line(g, hx, hy, hx - f * 16, hy - 2, blade); if (Math.floor(time * 12) % 2) glowsDraw(GLOW_PINK, hx - f * 14, hy - 2, 0.5); }
        else if (st === "charge" || st === "stuck" || st === "pull") {
            const tipX = st === "charge" ? (f > 0 ? sx + 34 : sx - 14) : (f > 0 ? OX + INNER_R + 2 : OX + INNER_L - 2);
            line(g, hx, hy - 1, tipX, hy - 1, blade); line(g, hx, hy, tipX, hy, "#a8b0c0");
        } else { line(g, hx, hy, hx - f * 4, hy + 12, blade); }
        R(g, hx - 1, hy - 1, 3, 3, gold);
        if (st === "stuck") { const k = Math.round(Math.sin(b.t * 30)); R(g, sx + 6 + k, sy - 4, 1, 2, "#ffffff"); P(g, sx + 6 + k, sy - 1, "#ffffff"); }   // znoj od napora
    },
    tele(b, sx, sy) {
        if (b.state === "chargeWarn") { drawAlert(sx + b.w / 2, sy - 4); dottedLine(sx + b.w / 2, sy + 13, b.facing > 0 ? OX + INNER_R : OX + INNER_L, sy + 13, "#ff6a6a", 4); }
        if (b.state === "bashWarn") drawAlert(sx + b.w / 2, sy - 8);
    }
};

// =====================================================================
// BOSS 2: PALI KRALJ - priziva kosture, ruši dijelove dvorca; ranjiv dok puni tamnu kuglu
// =====================================================================
BOSS_DEFS.king = {
    init(b) { b.w = 20; b.h = 26; b.hp = 3 + b.loop; b.x = INNER_L + 134; b.y = b.arena.ceilY + 34; b.homeY = b.y; b.facing = -1; },
    box(b) { return { x: b.x, y: b.y, w: b.w, h: b.h }; },
    vulnerable(b) { return b.state === "orbCharge"; },
    harmless(b) { return b.state === "orbCharge" || b.state === "intro" || b.state === "stagger"; },
    update(b, dt) {
        const A = b.arena.floorY;
        const dx = pCx() - bCx(b);
        b.facing = Math.sign(dx) || b.facing;
        const floatTo = (tx, ty, sp) => {
            const ddx = tx - b.x, ddy = ty - b.y, d = Math.hypot(ddx, ddy);
            if (d > 1) { const v = Math.min(d / dt, sp); b.x += ddx / d * v * dt; b.y += ddy / d * v * dt; }
            return d < 2;
        };
        if (b.state === "intro") { if (b.st > 1.3) bSet(b, "float"); }
        else if (b.state === "float") {
            floatTo(INNER_L + 134 + Math.sin(b.t * 0.7) * 100, b.homeY + Math.sin(b.t * 1.6) * 6, 60);
            if (b.st > 2.0) {
                b.count++;
                const k = b.count % 3;
                if (k === 1) {
                    bSet(b, "summonWarn"); Sound.play("summon");
                    b.runes = [INNER_L + 30 + Math.random() * 90, INNER_R - 120 + Math.random() * 90];
                } else if (k === 2) {
                    bSet(b, "rubbleWarn"); Sound.play("rumble"); shakeScreen(0.3);
                    b.marks = [pCx(), INNER_L + 20 + Math.random() * 260, INNER_L + 20 + Math.random() * 260];
                    if (b.loop > 0) b.marks.push(INNER_L + 20 + Math.random() * 260);
                } else { bSet(b, "orbDescend"); b.tx = Math.max(INNER_L + 30, Math.min(INNER_R - 50, pCx() - 10)); }
            }
        } else if (b.state === "summonWarn") {
            if (b.st > bWarn(b, 0.9)) {
                const alive = enemies.filter(e => !e.dead && e.type === "skeleton").length;
                b.runes.forEach(x => {
                    if (alive >= 3) return;
                    const e = makeEnemy("skeleton", x, A - 16, { loop: b.loop, elite: b.loop > 0 });
                    e.plat = b.arena.floor; e.grounded = true; e.y = A - e.h; e.cool = 1.5;
                    spawn(x + 5, A - 8, 12, { col: ["#b46cf0", "#e8c0ff"], speed: 50, spread: 6.3, life: 0.5 });
                });
                Sound.play("bones");
                bSet(b, "float");
            }
        } else if (b.state === "rubbleWarn") {
            if (b.st > bWarn(b, 1.0)) {
                b.marks.forEach(x => fireShot("rock", x, b.arena.ceilY + 20, 0, 40, { grav: 600, r: 5, solid: true, stopAt: b.arena.floor, life: 3 }));
                Sound.play("rubble");
                bSet(b, "float");
            }
        } else if (b.state === "orbDescend") {
            const hv = vulnerableHover(b);
            if (floatTo(hv.x, hv.y, 110)) { bSet(b, "orbCharge"); Sound.play("charge"); }
        } else if (b.state === "orbCharge") {
            if (Math.random() < 0.5) spawn(bCx(b) + (Math.random() - 0.5) * 30, b.y + 16 + (Math.random() - 0.5) * 30, 1, { col: ["#b46cf0", "#5a1a8a"], speed: 0, life: 0.4 });
            if (b.st > bWarn(b, 2.6)) {                          // nije prekinut - ispali kugle na sve strane
                const n = 8 + b.loop * 2;
                for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; fireShot("orb", bCx(b), b.y + 16, Math.cos(a) * 85, Math.sin(a) * 85, { r: 4, life: 3 }); }
                Sound.play("orbBlast"); shakeScreen(0.3);
                bSet(b, "ascend");
            }
        } else if (b.state === "stagger") {
            b.y -= 60 * dt;
            if (b.st > 0.7) bSet(b, "ascend");
        } else if (b.state === "ascend") {
            if (floatTo(b.x, b.homeY, 90)) bSet(b, "float");
        }
    },
    onHit(b) { bSet(b, "stagger"); },
    draw(b, sx, sy) {
        const out = "#120a18";
        g.globalAlpha = 0.92;
        for (let y = 8; y < 26; y++) {                            // plast
            const half = 4 + Math.floor((y - 8) * 0.45);
            for (let x = -half; x <= half; x++) {
                if (y > 22 && ((x + Math.floor(b.t * 6)) % 3 === 0)) continue;
                P(g, sx + 10 + x, sy + y, Math.abs(x) === half ? out : (x < 0 ? "#3a1a5a" : "#2a0e44"));
            }
        }
        g.globalAlpha = 1;
        disc(sx + 10, sy + 5, 4, "#d8d0c0"); P(g, sx + 8, sy + 5, "#2a0a2a"); P(g, sx + 12, sy + 5, "#2a0a2a");
        const eye = b.state === "orbCharge" || b.state === "summonWarn" ? "#ff5aff" : "#b46cf0";
        P(g, sx + 8 + (b.facing > 0 ? 1 : 0), sy + 4, eye); P(g, sx + 12 + (b.facing > 0 ? 1 : 0), sy + 4, eye);
        R(g, sx + 8, sy + 8, 5, 1, "#a8a090");                   // zubi
        R(g, sx + 5, sy - 2, 11, 2, "#c99a2a");                   // napukla kruna
        P(g, sx + 5, sy - 4, "#e3b341"); P(g, sx + 5, sy - 3, "#e3b341"); P(g, sx + 10, sy - 4, "#e3b341"); P(g, sx + 10, sy - 3, "#e3b341"); P(g, sx + 15, sy - 3, "#e3b341");
        P(g, sx + 10, sy - 2, "#c0302a");
        const scX = b.facing > 0 ? sx + 19 : sx + 1;               // zezlo
        const up = b.state === "summonWarn" ? -8 : 0;
        R(g, scX, sy + 6 + up, 1, 16, "#c99a2a"); disc(scX, sy + 5 + up, 2, "#8a3ad0"); P(g, scX - 1, sy + 4 + up, "#e8c0ff");
        if (b.state === "summonWarn") glowsDraw(GLOW_PURPLE, scX, sy + 5 + up, 0.8);
        if (b.state === "orbCharge") {
            const r = 2 + Math.floor(Math.min(1, b.st / 2.4) * 6);
            glowsDraw(GLOW_PURPLE, sx + 10, sy + 16, 0.6 + Math.sin(time * 20) * 0.2);
            disc(sx + 10, sy + 16, r, "#1a0628"); disc(sx + 10, sy + 16, Math.max(1, r - 2), "#6a1aa8"); P(g, sx + 9, sy + 15, "#e8c0ff");
        }
        glowsDraw(GLOW_PURPLE, sx + 10, sy + 12, 0.25);
    },
    tele(b, sx, sy) {
        const camY = Math.round(camera.top), A = b.arena.floorY;
        if (b.state === "summonWarn") b.runes.forEach(x => {     // runski krugovi na podu
            const cx = OX + Math.round(x) + 5, cy = Math.round(A) - camY - 1;
            for (let a = 0; a < Math.PI * 2; a += 0.4) P(g, Math.round(cx + Math.cos(a + time * 4) * 7), Math.round(cy + Math.sin(a + time * 4) * 2), "#d08aff");
            drawAlert(cx, cy - 6);
        });
        if (b.state === "rubbleWarn") b.marks.forEach(x => {      // oznake gdje ce pasti kamenje
            const cx = OX + Math.round(x), cy = Math.round(A) - camY - 2;
            const c = Math.floor(time * 10) % 2 ? "#ff3a2a" : "#ffd23a";
            R(g, cx - 4, cy, 9, 1, c); R(g, cx - 2, cy - 1, 5, 1, c);
            dottedLine(cx, Math.round(b.arena.ceilY) - camY + 20, cx, cy - 2, "#ff6a4a", 6);
        });
        if (b.state === "orbCharge") drawAlert(sx + b.w / 2, sy - 10);
    }
};

// ----- zajednicke radnje bossova -----
function bossFloatTo(b, tx, ty, sp, dt) {
    const dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy);
    if (d > 1) { const v = Math.min(d / dt, sp); b.x += dx / d * v * dt; b.y += dy / d * v * dt; }
    return d < 2;
}
function playerInArena(b) { return player.y + PLAYER_H > b.arena.ceilY + 16 && player.y < b.arena.floorY + 4; }
// stupovi munje od mosta do poda (upozorenje: tockasta linija)
function boltColumnsHit(b, cols) {
    if (!playerInArena(b)) return;
    if (cols.some(x => Math.abs(pCx() - x) < 6)) hurtPlayer(1, pCx() + 1);
}
function drawBoltColumns(b, cols, warn) {
    const camY = Math.round(camera.top);
    const top = Math.round(b.arena.ceilY) - camY + 18, bot = Math.round(b.arena.floorY) - camY;
    cols.forEach((x, i) => {
        const sx = OX + Math.round(x);
        if (warn) { dottedLine(sx, top, sx, bot, "#ffe04a", 4); drawAlert(sx, bot - 4); }
        else { drawBolt(sx, top, bot - top, i * 7); glowsDraw(GLOW_GOLD, sx, bot, 0.9); }
    });
}
function windPush(dir, dt, force) {
    player.windX = dir * force * 0.25;
    if (Math.random() < 0.6) particles.push({ x: dir > 0 ? INNER_L : INNER_R, y: camera.top + Math.random() * VH, vx: dir * 260, vy: 0, life: 1.2, max: 1.2, grav: 0, size: 1, len: 9, col: "rgba(255,255,255,0.75)" });
}
function drawWindArrows(dir) {
    for (let r = 0; r < 4; r++) {
        const ay = 40 + r * 40, ax = dir > 0 ? OX + INNER_L + 8 : OX + INNER_R - 8;
        for (let k = 0; k < 3; k++) {
            const x = ax + dir * (k * 6 + Math.floor(time * 24) % 6);
            P(g, x, ay - 2, "#ffffff"); P(g, x + dir, ay - 1, "#ffffff"); P(g, x + dir * 2, ay, "#ffffff"); P(g, x + dir, ay + 1, "#ffffff"); P(g, x, ay + 2, "#ffffff");
        }
    }
}

// =====================================================================
// BOSS 3: LAVNI CRV - izranja iz lave, pali platforme; ranjiv dok je vani
// =====================================================================
function wormSegments(b) {
    const segs = [];
    for (let i = 1; i <= 8; i++) {
        const p = b.trail[Math.min(b.trail.length - 1, i * 5)];
        if (p) segs.push({ x: p.x, y: p.y, r: Math.max(3, 7 - Math.floor(i * 0.5)) });
    }
    return segs;
}
BOSS_DEFS.worm = {
    init(b) { b.w = 14; b.h = 14; b.hp = 4 + b.loop; b.trail = []; b.x = INNER_L + 136; b.y = b.arena.floorY + 30; b.hidden = true; b.arena.lavaWarn = 1.5; },
    box(b) { return b.hidden ? null : { x: b.x, y: b.y, w: b.w, h: b.h }; },
    vulnerable(b) { return (b.state === "leap" && b.st > 0.3 && b.st < 1.4) || b.state === "rear"; },
    update(b, dt) {
        const a = b.arena, A = a.floorY;
        if (a.lavaWarn > 0) { a.lavaWarn -= dt; if (a.lavaWarn <= 0) { a.floor.lava = true; Sound.play("erupt"); } }
        b.trail.unshift({ x: bCx(b), y: b.y + b.h / 2 });
        if (b.trail.length > 60) b.trail.pop();
        const clampX = x => Math.max(INNER_L + 16, Math.min(INNER_R - 30, x));
        if (b.state === "intro") { b.hidden = true; if (b.st > 1.7) bSet(b, "submerged"); }
        else if (b.state === "submerged") {
            b.hidden = true; b.y = A + 30;
            if (b.st > 0.9) {
                b.count++;
                b.x1 = clampX(pCx() + (Math.random() - 0.5) * 40 - 7);
                if (b.count % 2) { b.x2 = clampX(b.x1 + (b.x1 < 150 ? 1 : -1) * (100 + Math.random() * 40)); bSet(b, "leapWarn"); }
                else {                                       // izroni u razmaku izmedu izbocina najblizem igracu
                    const gx = WORM_GAPS.reduce((best, x) => Math.abs(x - pCx()) < Math.abs(best - pCx()) ? x : best, WORM_GAPS[0]);
                    b.x1 = gx - b.w / 2;
                    bSet(b, "rearWarn");
                }
                Sound.play("rumble");
            }
        } else if (b.state === "leapWarn" || b.state === "rearWarn") {
            if (Math.random() < 0.6) spawn(b.x1 + 7 + (Math.random() - 0.5) * 14, A, 1, { col: ["#ffd27a", "#ff6a1a"], speed: 40, spread: 1, life: 0.4, grav: 200 });
            if (b.st > bWarn(b, 1.0)) {
                b.hidden = false; Sound.play("erupt");
                if (b.state === "leapWarn") bSet(b, "leap");
                else { bSet(b, "rear"); b.x = b.x1; b.y = A + 10; b.nextSpit = 0.7; }
            }
        } else if (b.state === "leap") {
            const T = 1.7 / bossMul(b), t = Math.min(1, b.st / T);
            b.x = b.x1 + (b.x2 - b.x1) * t;
            b.y = A + 6 - Math.sin(Math.PI * t) * 150 - b.h / 2;
            a.ledges.forEach(l => {                              // crv pali platforme kroz koje prode
                const p = l.p;
                if (!p.removed && b.x + b.w > p.x && b.x < p.x + p.width && b.y + b.h > p.y - 6 && b.y < p.y + 14 && !(p.burning > 0)) {
                    p.burning = 3.0; Sound.play("flare");
                }
            });
            if (Math.random() < 0.5) spawn(bCx(b), b.y + b.h, 1, { col: ["#ff8a2a", "#ffd27a"], speed: 20, life: 0.5, grav: 300 });
            if (t >= 1) { spawn(bCx(b), A, 16, { col: ["#ffd27a", "#ff6a1a"], speed: 80, spread: 2, life: 0.5, grav: 300 }); bSet(b, "submerged"); }
        } else if (b.state === "rear") {
            b.y += (A - 74 - b.y) * Math.min(1, dt * 6);
            if (b.st > b.nextSpit) {
                const dx = pCx() - bCx(b), dy = pCy() - (b.y + 6), d = Math.hypot(dx, dy) || 1;
                fireShot("fireball", bCx(b), b.y + 6, dx / d * 120 * bossMul(b), dy / d * 120 * bossMul(b), { r: 4, life: 3 });
                Sound.play("spit");
                b.nextSpit += Math.max(0.5, 0.7 - 0.05 * b.loop);
            }
            if (b.st > 2.4) bSet(b, "sink");
        } else if (b.state === "sink") {
            b.y += 160 * dt;
            if (b.y > A + 20) bSet(b, "submerged");
        }
        if (!b.hidden) wormSegments(b).forEach(s => {         // dodir s tijelom crva
            if (s.y < A && Math.hypot(pCx() - s.x, pCy() - s.y) < s.r + 5) hurtPlayer(1, s.x);
        });
    },
    onHit(b) { if (b.state === "rear") bSet(b, "sink"); },
    draw(b, sx, sy) {
        if (b.hidden) return;
        const camY = Math.round(camera.top), A = b.arena.floorY;
        const segs = wormSegments(b);
        for (let i = segs.length - 1; i >= 0; i--) {
            const s = segs[i];
            if (s.y > A + 4) continue;
            const x = OX + Math.round(s.x), y = Math.round(s.y) - camY;
            disc(x, y, s.r, "#4a1408"); disc(x, y, s.r - 1, "#7a2410");
            P(g, x - 1, y - s.r + 1, "#ff8a2a"); P(g, x + 1, y, "#ff6a1a");
            glowsDraw(GLOW_LAVA, x, y, 0.25);
        }
        const hx = sx + 7, hy = sy + 7;
        disc(hx, hy, 7, "#4a1408"); disc(hx, hy, 6, "#8a2a12");
        const spitSoon = b.state === "rear" && b.nextSpit - b.st < 0.35;
        R(g, hx - 4, hy + 2, 9, 3, spitSoon ? "#ffd27a" : "#2a0604");          // celjust
        P(g, hx - 3, hy + 2, "#ffffff"); P(g, hx + 3, hy + 2, "#ffffff");
        P(g, hx - 3, hy - 3, "#ffe04a"); P(g, hx + 3, hy - 3, "#ffe04a");
        glowsDraw(GLOW_LAVA, hx, hy, spitSoon ? 0.9 : 0.5);
    },
    tele(b, sx, sy) {
        const camY = Math.round(camera.top), A = b.arena.floorY;
        if (b.state === "leapWarn" || b.state === "rearWarn") drawAlert(OX + b.x1 + 7, Math.round(A) - camY - 4);
        if (b.state === "leapWarn") {                            // putanja skoka
            for (let k = 0; k <= 20; k++) {
                const t = k / 20, x = b.x1 + (b.x2 - b.x1) * t + 7, y = A + 6 - Math.sin(Math.PI * t) * 150;
                if ((k + Math.floor(time * 20)) % 2 === 0) P(g, OX + Math.round(x), Math.round(y) - camY, "#ff8a4a");
            }
        }
        if (b.state === "rear" && b.nextSpit - b.st < 0.35) drawAlert(sx + 7, sy - 4);
    }
};

// =====================================================================
// BOSS 4: KRALJ OLUJE - mijenja smjer vjetra; ranjiv dok puni munju
// =====================================================================
BOSS_DEFS.storm = {
    init(b) { b.w = 28; b.h = 18; b.hp = 4 + b.loop; b.x = INNER_L + 130; b.homeY = b.arena.ceilY + 26; b.y = b.homeY; },
    box(b) { return { x: b.x, y: b.y, w: b.w, h: b.h }; },
    vulnerable(b) { return b.state === "charge"; },
    harmless(b) { return b.state === "charge" || b.state === "stagger" || b.state === "intro"; },
    update(b, dt) {
        const A = b.arena.floorY;
        if (b.state === "intro") { if (b.st > 1.4) bSet(b, "drift"); }
        else if (b.state === "drift") {
            bossFloatTo(b, INNER_L + 130 + Math.sin(b.t * 0.6) * 100, b.homeY + Math.sin(b.t * 1.4) * 5, 70, dt);
            if (b.st > 1.8) {
                b.count++;
                const k = b.count % 3;
                if (k === 1) { b.windDir = Math.random() < 0.5 ? -1 : 1; bSet(b, "windWarn"); Sound.play("whistle"); }
                else if (k === 2) { b.cols = [pCx()]; for (let i = 0; i < 2 + b.loop; i++) b.cols.push(INNER_L + 16 + Math.random() * 256); bSet(b, "boltsWarn"); Sound.play("crackle"); }
                else { b.tx = Math.max(INNER_L + 10, Math.min(INNER_R - 38, pCx() - 14)); bSet(b, "descend"); }
            }
        } else if (b.state === "windWarn") {
            if (b.st > bWarn(b, 1.0)) { bSet(b, "wind"); Sound.play("gust"); }
        } else if (b.state === "wind") {
            if (playerInArena(b)) windPush(b.windDir, dt, 560 * bossMul(b));
            if (b.st > 3.0) bSet(b, "drift");
        } else if (b.state === "boltsWarn" || b.state === "dischargeWarn") {
            if (b.st > bWarn(b, b.state === "boltsWarn" ? 0.8 : 0.55)) { const next = b.state === "boltsWarn" ? "bolts" : "discharge"; bSet(b, next); Sound.play("thunder"); shakeScreen(0.3); }
        } else if (b.state === "bolts" || b.state === "discharge") {
            boltColumnsHit(b, b.cols);
            if (b.st > 0.25) bSet(b, b.state === "bolts" ? "drift" : "ascend");
        } else if (b.state === "descend") {
            const hv = vulnerableHover(b);
            if (bossFloatTo(b, hv.x, hv.y, 110, dt)) { bSet(b, "charge"); Sound.play("charge"); }
        } else if (b.state === "charge") {
            if (Math.random() < 0.5) spawn(b.x + Math.random() * b.w, b.y + b.h, 1, { col: ["#ffe04a", "#ffffff"], speed: 30, life: 0.3 });
            if (b.st > bWarn(b, 2.4)) {
                b.cols = [];
                for (let i = 0; i < 5 + b.loop; i++) b.cols.push(INNER_L + 16 + Math.random() * 256);
                bSet(b, "dischargeWarn"); Sound.play("crackle");
            }
        } else if (b.state === "stagger") {
            b.y -= 70 * dt;
            if (b.st > 0.6) bSet(b, "ascend");
        } else if (b.state === "ascend") {
            if (bossFloatTo(b, b.x, b.homeY, 90, dt)) bSet(b, "drift");
        }
    },
    onHit(b) { bSet(b, "stagger"); },
    draw(b, sx, sy) {
        const body = b.state === "charge" ? "#4a5070" : "#3a4058", mid = "#5a6488", hi = "#8a94b8";
        disc(sx + 7, sy + 10, 7, mid); disc(sx + 15, sy + 7, 8, mid); disc(sx + 22, sy + 10, 6, mid);
        R(g, sx + 1, sy + 11, 27, 7, body);
        P(g, sx + 13, sy, hi); P(g, sx + 14, sy, hi); P(g, sx + 6, sy + 4, hi); P(g, sx + 21, sy + 5, hi);
        for (let i = 0; i < 5; i++) {                            // kruna od munja
            const x = sx + 7 + i * 4, h = i % 2 ? 4 : 6;
            line(g, x, sy - 1, x + 1, sy - h, "#ffe04a"); P(g, x + 1, sy - h - 1, "#fff8c0");
        }
        const eye = b.state === "charge" || b.state === "dischargeWarn" ? "#ffffff" : "#ffe04a";
        R(g, sx + 9, sy + 9, 3, 2, eye); R(g, sx + 17, sy + 9, 3, 2, eye);
        R(g, sx + 8, sy + 8, 4, 1, "#1a1a2e"); R(g, sx + 17, sy + 8, 4, 1, "#1a1a2e");     // ljute obrve
        R(g, sx + 11, sy + 14, 7, 1, "#1a1a2e");
        if (b.state === "charge") {
            glowsDraw(GLOW_GOLD, sx + 14, sy + 12, 0.9);
            for (let k = 0; k < 3; k++) { const a = time * 9 + k * 2.1; line(g, sx + 14, sy + 12, sx + 14 + Math.round(Math.cos(a) * 16), sy + 12 + Math.round(Math.sin(a) * 10), "#fff8c0"); }
        }
    },
    tele(b, sx, sy) {
        if (b.state === "windWarn" || b.state === "wind") drawWindArrows(b.windDir);
        if (b.state === "windWarn") drawAlert(sx + b.w / 2, sy - 8);
        if (b.state === "boltsWarn" || b.state === "dischargeWarn") drawBoltColumns(b, b.cols, true);
        if (b.state === "bolts" || b.state === "discharge") drawBoltColumns(b, b.cols, false);
    }
};

// =====================================================================
// BOSS 5: ZVJEZDANI CUVAR - kombinira napade proslih bossova u tri faze
//   1. faza: zaleti se macem u zid (ranjiv dok je zaglavljen) + kisa meteora
//   2. faza: lebdi, priziva dronove, puni zvjezdanu kuglu (ranjiv dok puni)
//   3. faza: vjetar, munje i stupovi lave, pa puni munju (ranjiv dok puni)
// =====================================================================
BOSS_DEFS.guardian = {
    init(b) { b.w = 22; b.h = 28; b.hp = 6 + b.loop; b.x = INNER_L + 130; b.y = b.arena.floorY - b.h; b.phase = 1; b.homeY = b.arena.ceilY + 30; b.meteorT = 2; },
    phaseOf(b) { return b.hp > b.maxHp * 2 / 3 ? 1 : (b.hp > b.maxHp / 3 ? 2 : 3); },
    box(b) { return { x: b.x, y: b.y, w: b.w, h: b.h }; },
    vulnerable(b) { return b.state === "stuck" || b.state === "pull" || b.state === "orbCharge" || b.state === "charge"; },
    harmless(b) { return this.vulnerable(b) || b.state === "intro" || b.state === "shift" || b.state === "stagger"; },
    update(b, dt) {
        const a = b.arena, A = a.floorY;
        const ph = BOSS_DEFS.guardian.phaseOf(b);
        if (b.state !== "intro" && b.state !== "shift" && ph !== b.phase) {
            b.phase = ph; bSet(b, "shift"); Sound.play("bossRoar"); shakeScreen(0.5);
            spawn(bCx(b), b.y + 14, 30, { col: ["#5ff0ff", "#ffffff", "#ffd24a"], speed: 100, spread: 6.3, life: 0.7 });
        }
        if (b.state === "intro") { if (b.st > 1.5) bSet(b, "walk"); return; }
        if (b.state === "shift") {
            const tx = b.phase === 1 ? b.x : INNER_L + 130, ty = b.phase === 1 ? A - b.h : b.homeY;
            bossFloatTo(b, tx, ty, 160, dt);
            if (b.st > 1.2) bSet(b, b.phase === 1 ? "walk" : "drift");
            return;
        }
        const dx = pCx() - bCx(b);
        if (b.phase === 1) {
            b.y = A - b.h;
            b.meteorT -= dt;
            if (b.meteorT <= 0) {                                // kisa meteora na izbocine i pod
                b.meteorT = 2.6 - 0.3 * b.loop;
                const targets = a.ledges.map(l => l.p).filter(p => !p.removed).concat([a.floor]);
                spawnMeteor(targets[Math.floor(Math.random() * targets.length)], { loop: b.loop });
            }
            if (b.state === "walk") {
                b.facing = Math.sign(dx) || b.facing;
                if (Math.abs(dx) > 20) b.x += b.facing * 36 * bossMul(b) * dt;
                if (b.st > 1.4) { bSet(b, "chargeWarn"); Sound.play("swordDraw"); }
            } else if (b.state === "chargeWarn") {
                b.facing = Math.sign(dx) || b.facing;
                if (b.st > bWarn(b, 0.8)) { bSet(b, "charge1"); Sound.play("dash"); }
            } else if (b.state === "charge1") {
                b.x += b.facing * 250 * bossMul(b) * dt;
                if (b.x <= INNER_L || b.x + b.w >= INNER_R) {
                    b.x = Math.max(INNER_L, Math.min(INNER_R - b.w, b.x));
                    bSet(b, "stuck"); Sound.play("clank"); shakeScreen(0.35);
                }
            } else if (b.state === "stuck") { if (b.st > bWarn(b, 2.1)) bSet(b, "pull"); }
            else if (b.state === "pull") { if (b.st > 0.5) { b.x -= b.facing * 6; bSet(b, "walk"); } }
            else bSet(b, "walk");
            return;
        }
        // 2. i 3. faza: lebdi
        if (b.state === "drift" || b.state === "walk") {
            if (b.state === "walk") bSet(b, "drift");
            bossFloatTo(b, INNER_L + 130 + Math.sin(b.t * 0.7) * 100, b.homeY + Math.sin(b.t * 1.5) * 6, 80, dt);
            if (b.st > 1.6) {
                b.count++;
                const k = b.count % 3;
                if (b.phase === 2) {
                    if (k === 1) { bSet(b, "summonWarn"); Sound.play("summon"); }
                    else if (k === 2) { b.marks = [pCx(), INNER_L + 20 + Math.random() * 260, INNER_L + 20 + Math.random() * 260]; bSet(b, "rubbleWarn"); Sound.play("rumble"); }
                    else { b.tx = Math.max(INNER_L + 20, Math.min(INNER_R - 42, pCx() - 11)); bSet(b, "descend"); }
                } else {
                    if (k === 1) { b.windDir = Math.random() < 0.5 ? -1 : 1; b.cols = [pCx(), INNER_L + 16 + Math.random() * 256]; bSet(b, "stormWarn"); Sound.play("whistle"); }
                    else if (k === 2) { b.marks = [pCx(), INNER_L + 30 + Math.random() * 240, INNER_L + 30 + Math.random() * 240]; bSet(b, "lavaWarn"); Sound.play("rumble"); }
                    else { b.tx = Math.max(INNER_L + 20, Math.min(INNER_R - 42, pCx() - 11)); bSet(b, "descend"); }
                }
            }
        } else if (b.state === "summonWarn") {
            if (b.st > bWarn(b, 0.9)) {
                const alive = enemies.filter(e => !e.dead && e.type === "drone").length;
                for (let i = alive; i < 2; i++) makeEnemy("drone", INNER_L + 40 + i * 180, A - 120, { loop: b.loop, elite: true });
                Sound.play("summon");
                bSet(b, "drift");
            }
        } else if (b.state === "rubbleWarn" || b.state === "lavaWarn") {
            if (b.st > bWarn(b, 1.0)) {
                if (b.state === "rubbleWarn") b.marks.forEach(x => fireShot("spark", x, a.ceilY + 20, 0, 60, { grav: 500, r: 4, solid: true, stopAt: a.floor, life: 3 }));
                else { b.erupt = b.marks.slice(); Sound.play("erupt"); }
                bSet(b, b.state === "rubbleWarn" ? "drift" : "lavaCols");
            }
        } else if (b.state === "lavaCols") {
            if (playerInArena(b) && b.erupt.some(x => Math.abs(pCx() - x) < 7) && pCy() > A - 100) { if (hurtPlayer(1, pCx() + 1)) player.vy = -420; }
            if (b.st > 1.0) bSet(b, "drift");
        } else if (b.state === "stormWarn") {
            if (b.st > bWarn(b, 1.0)) { bSet(b, "storm"); Sound.play("gust"); }
        } else if (b.state === "storm") {
            if (playerInArena(b)) windPush(b.windDir, dt, 480 * bossMul(b));
            if (b.st > 1.2 && !b.boltDone) { b.boltDone = true; Sound.play("thunder"); }
            if (b.st > 1.2 && b.st < 1.45) boltColumnsHit(b, b.cols);
            if (b.st > 2.6) { b.boltDone = false; bSet(b, "drift"); }
        } else if (b.state === "descend") {
            const hv = vulnerableHover(b);
            if (bossFloatTo(b, hv.x, hv.y, 120, dt)) { bSet(b, b.phase === 2 ? "orbCharge" : "charge"); Sound.play("charge"); }
        } else if (b.state === "orbCharge" || b.state === "charge") {
            if (b.st > bWarn(b, 2.3)) {
                const n = 10 + b.loop * 2;
                for (let i = 0; i < n; i++) { const an = i / n * Math.PI * 2 + b.t; fireShot(b.phase === 2 ? "orb" : "spark", bCx(b), b.y + 14, Math.cos(an) * 90, Math.sin(an) * 90, { r: 4, life: 3 }); }
                Sound.play("orbBlast"); shakeScreen(0.3);
                bSet(b, "ascend");
            }
        } else if (b.state === "stagger") {
            b.y -= 70 * dt;
            if (b.st > 0.6) bSet(b, "ascend");
        } else if (b.state === "ascend") {
            if (bossFloatTo(b, b.x, b.homeY, 100, dt)) bSet(b, "drift");
        }
    },
    onHit(b) { if (b.state === "orbCharge" || b.state === "charge") bSet(b, "stagger"); },
    draw(b, sx, sy) {
        const navy = "#1a2050", navyH = "#2e3a80", gold = "#e3c341", out = "#06081a";
        const floating = b.phase > 1 || b.state === "shift";
        // plast od zvijezda
        for (let y = 8; y < 28; y++) {
            const half = 5 + Math.floor((y - 8) * 0.4);
            R(g, sx + 11 - half, sy + y, half * 2, 1, "#0a0e2a");
            if (hash2(y, Math.floor(b.t * 3)) < 0.3) P(g, sx + 11 - half + Math.floor(hash2(y, 9) * half * 2), sy + y, "#ffffff");
        }
        if (!floating) { R(g, sx + 5, sy + 20, 5, 8, navy); R(g, sx + 12, sy + 20, 5, 8, navy); }
        R(g, sx + 4, sy + 8, 14, 13, navy); R(g, sx + 4, sy + 8, 14, 2, navyH); R(g, sx + 4, sy + 17, 14, 1, gold);
        R(g, sx + 3, sy + 8, 1, 13, out); R(g, sx + 18, sy + 8, 1, 13, out);
        P(g, sx + 8, sy + 12, "#ffffff"); P(g, sx + 14, sy + 14, "#ffffff");
        R(g, sx + 6, sy, 10, 9, navy); R(g, sx + 6, sy, 10, 1, navyH);                       // kaciga
        R(g, sx + 7, sy + 4, 8, 2, "#5ff0ff"); glowsDraw(GLOW_CYAN, sx + 11, sy + 5, 0.4);
        for (let a = 0; a < Math.PI * 2; a += 0.3) {                                           // aureola
            const x = Math.round(sx + 11 + Math.cos(a + b.t * 2) * 8), y = Math.round(sy - 4 + Math.sin(a + b.t * 2) * 2);
            P(g, x, y, gold);
        }
        const f = b.facing;
        if (b.phase === 1) {                                                                  // mac od svjetla
            const hx = f > 0 ? sx + 18 : sx + 3, hy = sy + 14;
            if (b.state === "chargeWarn") line(g, hx, hy, hx - f * 18, hy - 3, "#9ffaff");
            else if (b.state === "charge1" || b.state === "stuck" || b.state === "pull") {
                const tipX = b.state === "charge1" ? hx + f * 20 : (f > 0 ? OX + INNER_R + 2 : OX + INNER_L - 2);
                line(g, hx, hy, tipX, hy, "#ffffff"); line(g, hx, hy + 1, tipX, hy + 1, "#5ff0ff");
            } else line(g, hx, hy, hx + f * 3, hy + 13, "#9ffaff");
            glowsDraw(GLOW_CYAN, hx, hy, 0.4);
        } else if (b.state === "orbCharge" || b.state === "charge") {
            const r = 2 + Math.floor(Math.min(1, b.st / 2.2) * 6);
            glowsDraw(b.phase === 2 ? GLOW_PURPLE : GLOW_GOLD, sx + 11, sy + 14, 0.8);
            disc(sx + 11, sy + 14, r, b.phase === 2 ? "#3a1a6a" : "#c8a020"); disc(sx + 11, sy + 14, Math.max(1, r - 2), "#ffffff");
        }
    },
    tele(b, sx, sy) {
        const camY = Math.round(camera.top), A = b.arena.floorY;
        if (b.state === "chargeWarn") { drawAlert(sx + b.w / 2, sy - 8); dottedLine(sx + b.w / 2, sy + 14, b.facing > 0 ? OX + INNER_R : OX + INNER_L, sy + 14, "#5ff0ff", 4); }
        if (b.state === "summonWarn" || b.state === "orbCharge" || b.state === "charge") drawAlert(sx + b.w / 2, sy - 10);
        if (b.state === "rubbleWarn" || b.state === "lavaWarn") b.marks.forEach(x => {
            const cx = OX + Math.round(x), cy = Math.round(A) - camY - 2;
            const c = Math.floor(time * 10) % 2 ? "#ff3a2a" : "#ffd23a";
            R(g, cx - 4, cy, 9, 1, c); R(g, cx - 2, cy - 1, 5, 1, c);
            if (b.state === "rubbleWarn") dottedLine(cx, Math.round(b.arena.ceilY) - camY + 20, cx, cy - 2, "#5ff0ff", 6);
            else drawAlert(cx, cy - 2);
        });
        if (b.state === "lavaCols") b.erupt.forEach(x => {
            const cx = OX + Math.round(x), cy = Math.round(A) - camY;
            for (let y = 0; y < 100; y++) R(g, cx - 4 + Math.round(Math.sin(y * 0.5 + time * 30)), cy - y, 8, 1, ((y + Math.floor(time * 60)) % 8) < 3 ? "#ffd27a" : "#ff7a2a");
            glowsDraw(GLOW_LAVA, cx, cy - 50, 0.8);
        });
        if (b.state === "stormWarn" || b.state === "storm") drawWindArrows(b.windDir);
        if (b.state === "stormWarn" || (b.state === "storm" && b.st < 1.2)) drawBoltColumns(b, b.cols, true);
        if (b.state === "storm" && b.st >= 1.2 && b.st < 1.45) drawBoltColumns(b, b.cols, false);
    }
};
