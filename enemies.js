// ===== Rogue Tower - CUDOVISTA =====
// Pravila: svako cudoviste ima jasan znak upozorenja ("!", bljesak, zvuk) prije napada
// i jedan glavni nacin kako se ubija. Kasniji biomi imaju elitne verzije ranijih cudovista
// (crveno-zlatne, s krunicom, brze i izdrzljivije).
// Logika koristi globalne objekte iz game.js (player, platforms, camera...) tek tijekom igre.

let enemies = [];
let foeShots = [];          // projektili cudovista (kost, mreza, kugle, kamenje...)
const EN = {};

// ----- zajednicke pomocne funkcije -----
function enemyMul(e) { return (e.elite ? 1.3 : 1) * (1 + 0.12 * e.loop); }
function warnT(e, base) { return Math.max(0.45, base * (e.elite ? 0.85 : 1) * (1 - 0.05 * e.loop)); }
function pBox() { return { x: player.x, y: player.y, w: PLAYER_W, h: PLAYER_H }; }
function boxHit(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
function eCx(e) { return e.x + e.w / 2; }
function eCy(e) { return e.y + e.h / 2; }
function pCx() { return player.x + PLAYER_W / 2; }
function pCy() { return player.y + PLAYER_H / 2; }
function playerOnLevel(e, tol) { return player.onGround && Math.abs(player.y + PLAYER_H - (e.y + e.h)) <= (tol || 6); }
function setState(e, s) { e.state = s; e.st = 0; }

function makeEnemy(type, x, y, opts) {
    const e = Object.assign({
        type, x, y, w: 10, h: 10, vx: 0, vy: 0, facing: Math.random() < 0.5 ? -1 : 1,
        state: "idle", st: 0, t: Math.random() * 10, cool: 0.6, hp: 1, elite: false, loop: 0,
        flash: 0, dead: false, intang: false, stompCd: 0, plat: null, grounded: false
    }, opts || {});
    EN[type].init(e);
    enemies.push(e);
    return e;
}

function killEnemy(e, sound, noReward) {
    if (e.dead) return;
    e.dead = true;
    const def = EN[e.type];
    spawn(eCx(e), eCy(e), 12, { col: def.debris || ["#ffffff", "#c3c8d0"], speed: 70, spread: 6.3, life: 0.6, grav: 300, size: 2 });
    spawn(eCx(e), eCy(e), 5, { col: "#ffffff", speed: 40, spread: 6.3, life: 0.25 });
    Sound.play(sound || def.dieSound || "enemyDie");
    run.kills = (run.kills || 0) + 1;
    if (!noReward) onEnemyKilled(e);          // bodovi za moci (powers.js)
}

// odraz igraca nakon sto skoci cudovistu na glavu (drzanje skoka = visi odraz)
function stompBounce(top) {
    player.airJumpUsed = false;
    player.pounding = false;
    player.y = top - PLAYER_H;
    player.prevY = player.y;
    const strong = jumpBufferTimer > 0;
    player.vy = strong ? -400 : -290;
    if (strong) jumpBufferTimer = 0;
    player.onGround = false;
    player.wallJumpsLeft = maxWallJumps();
    player.gloveJumpsLeft = run.gloveJumps;
    player.lastWallJumpSide = 0;
    player.lastBounceSide = 0;
    spawn(pCx(), top, 6, { col: DUST, speed: 40, spread: 2.4, life: 0.3 });
}

// dodir igraca i cudovista: stomp odozgo ili ozljeda
function enemyContact(e) {
    const def = EN[e.type];
    if (e.intang || e.dead) return;
    const hb = def.box ? def.box(e) : e;
    if (!hb || !boxHit(pBox(), hb)) return;
    if (player.boostTrail > 0) { boostStrike(e, def, hb); return; }   // super skok udara iz bilo kojeg smjera
    const prevBottom = player.prevY + PLAYER_H;
    if (player.vy > 0 && prevBottom <= hb.y + 5 && e.stompCd <= 0) {
        let res = def.stomp ? def.stomp(e) : "kill";
        if (res === "pass") return;
        if (res === "hurt") { hurtPlayer(1, hb.x + hb.w / 2); return; }
        e.stompCd = 0.2;
        stompBounce(hb.y);
        chaosStomp(hb.y);                               // kaos: Eksplozivni stomp
        if (res === "hit" && chaosDmg() > 1 && def.stomp && def.stomp(e) === "kill") res = "kill";   // Staklena kost: dupla steta
        if (res === "kill") killEnemy(e);
        else if (res === "hit") { e.flash = 0.35; Sound.play("stomp"); }
        else if (res === "bounce") Sound.play("clank");
        return;
    }
    if (e.frozen > 0) return;                           // zaledeno cudoviste ne ozljeduje
    if (def.touch) def.touch(e, hb); else hurtPlayer(1, hb.x + hb.w / 2);
}

// Udarac boost (super) skokom: djeluje kao stomp iz bilo kojeg smjera i probija oklop.
// Vatru se ne moze udariti, ali tijekom super skoka ni ona ne ozljeduje igraca.
function boostStrike(e, def, hb) {
    if (e.stompCd > 0) return;
    let res = def.stomp ? def.stomp(e) : "kill";
    if (res === "bounce") { e.hp = (e.hp || 1) - 1; res = e.hp <= 0 ? "kill" : "hit"; }
    e.stompCd = 0.3;
    if (res === "kill" || res === "hit") {
        spawn(hb.x + hb.w / 2, hb.y + hb.h / 2, 12, { col: BOOST_COL, speed: 80, spread: 6.3, life: 0.45 });
        shakeScreen(0.15);
    }
    if (res === "kill") killEnemy(e);
    else if (res === "hit") { e.flash = 0.35; Sound.play("stomp"); }
}

// ----- kretanje po platformi -----
function groundPatrol(e, dt, speed) {
    const p = e.plat;
    if (!p) return;
    e.x += e.facing * speed * dt;
    if (e.x < p.x + 1) { e.x = p.x + 1; e.facing = 1; }
    if (e.x + e.w > p.x + p.width - 1) { e.x = p.x + p.width - 1 - e.w; e.facing = -1; }
}

// fizika za cudovista koja skacu/padaju (slijecu na platforme odozgo)
function enemyFall(e, dt, grav) {
    const prevB = e.y + e.h;
    e.vy = Math.min(520, e.vy + grav * dt);
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    if (e.x < INNER_L) { e.x = INNER_L; e.vx = Math.abs(e.vx); }
    if (e.x + e.w > INNER_R) { e.x = INNER_R - e.w; e.vx = -Math.abs(e.vx); }
    e.grounded = false;
    if (e.vy >= 0) for (const p of platforms) {
        if (p.removed || p.sealed) continue;
        if (prevB <= p.y + 0.01 && e.y + e.h >= p.y && e.x + e.w > p.x && e.x < p.x + p.width) {
            e.y = p.y - e.h; e.vy = 0; e.grounded = true; e.plat = p;
            return true;
        }
    }
    return false;
}

// ----- crtanje: spriteovi, elitne verzije, bljesak, upozorenje -----
function eSet(rows, pal) { const r = spriteFromStrings(rows, pal); return { r, l: flipCanvas(r) }; }
const eliteCache = new Map(), whiteCache = new Map();
function eliteOf(img) {
    let c = eliteCache.get(img);
    if (!c) {
        const m = makeCanvas(img.width + 2, img.height + 2);
        m.g.drawImage(img, 1, 1);
        m.g.globalCompositeOperation = "source-atop";
        m.g.fillStyle = "rgba(210,20,70,0.42)";
        m.g.fillRect(0, 0, m.c.width, m.c.height);
        c = outlineCanvas(m.c, "#ffd24a");
        eliteCache.set(img, c);
    }
    return c;
}
function whiteOf(img) {
    let c = whiteCache.get(img);
    if (!c) {
        const m = makeCanvas(img.width, img.height);
        m.g.drawImage(img, 0, 0);
        m.g.globalCompositeOperation = "source-atop";
        m.g.fillStyle = "#ffffff";
        m.g.fillRect(0, 0, img.width, img.height);
        c = m.c;
        whiteCache.set(img, c);
    }
    return c;
}
function drawSpr(e, fr, sx, sy) {
    const img = e.facing < 0 ? fr.l : fr.r;
    if (e.flash > 0 && Math.floor(time * 20) % 2 === 0) { g.drawImage(whiteOf(img), sx, sy); return; }
    if (e.elite) g.drawImage(eliteOf(img), sx - 1, sy - 1);
    else g.drawImage(img, sx, sy);
}
// boja za proceduralno crtana cudovista: elitne su crveno-zlatne
function ec(e, normal, elite) { return e.elite ? elite : normal; }

const ALERT_ROWS = [".k.", "kyk", "kyk", "kyk", ".k.", "kyk", ".k."];
function drawAlert(cx, top) {
    const col = Math.floor(time * 10) % 2 ? "#ffd23a" : "#ff3a2a";
    const x0 = Math.round(cx) - 1, y0 = Math.round(top) - 10 + Math.round(Math.sin(time * 14));
    for (let y = 0; y < ALERT_ROWS.length; y++) for (let x = 0; x < 3; x++) {
        const ch = ALERT_ROWS[y][x];
        if (ch === "k") P(g, x0 + x, y0 + y, "#1a0808");
        else if (ch === "y") P(g, x0 + x, y0 + y, col);
    }
}
function drawCrown(cx, top) {
    const x0 = Math.round(cx) - 2, y0 = Math.round(top) - 4;
    P(g, x0, y0, "#ffd24a"); P(g, x0 + 2, y0, "#ffd24a"); P(g, x0 + 4, y0, "#ffd24a");
    R(g, x0, y0 + 1, 5, 2, "#e8a820"); P(g, x0 + 2, y0 + 1, "#ff3a5a");
}
function disc(cx, cy, r, col) {
    for (let y = -r; y <= r; y++) {
        const w = Math.floor(Math.sqrt(Math.max(0, r * r - y * y)));
        R(g, Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1, col);
    }
}
function dottedLine(x0, y0, x1, y1, col, step) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.floor(len / (step || 3));
    const off = Math.floor(time * 20) % 2;
    for (let i = off; i <= n; i += 2) P(g, Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), col);
}

// =====================================================================
// BIOM 1: DVORAC
// =====================================================================

// ----- Strazar: hoda s kopljem, ubija se stompom -----
const GUARD_PAL = { k: "#0d0b10", S: "#8b929e", H: "#c9ced8", D: "#555b66", s: "#e2a982", e: "#1a1414", r: "#a3262a", R: "#6e1518", y: "#e3b341", p: "#2f2a3a", b: "#3a2414" };
const GUARD_BODY = [
    "...kkkkk....", "..kHHSSSk...", ".kkSSSSSSkk.", "..kDDDDDDk..", "..ksssseskk.", "..ksssssk...",
    "...kkssk....", "..kryyyrk...", ".kkrrrrrrkk.", ".ksrRrrRrsk.", "..krrRRrrk..", "..kpppppk..."
];
const GUARD_W0 = eSet(GUARD_BODY.concat(["..kpk.kpk...", "..kpk.kpk...", "..kbb.kbb..."]), GUARD_PAL);
const GUARD_W1 = eSet(GUARD_BODY.concat(["...kpkpk....", "...kpkpk....", "...kbbbb...."]), GUARD_PAL);

function drawSpear(e, sx, sy) {
    const f = e.facing;
    const hx = f > 0 ? sx + 8 : sx + 1, hy = sy + 9;
    const shaft = ec(e, "#8a5a2c", "#5a2a3a"), tip = ec(e, "#d8dde6", "#ffd24a");
    if (e.state === "walk" || e.state === "recover") {
        R(g, hx, hy - 15, 1, 19, shaft);
        R(g, hx, hy - 18, 1, 3, tip); P(g, hx - 1, hy - 16, tip); P(g, hx + 1, hy - 16, tip);
        return;
    }
    const a = e.state === "thrust" ? -2 : -14, b = e.state === "thrust" ? 16 : 4;
    const x0 = hx + f * a, x1 = hx + f * b;
    R(g, Math.min(x0, x1), hy - 2, Math.abs(x1 - x0), 1, shaft);
    R(g, f > 0 ? x1 : x1 - 3, hy - 2, 3, 1, tip);
    P(g, x1 + f * 3, hy - 2, tip); P(g, x1 + f, hy - 3, tip); P(g, x1 + f, hy - 1, tip);
    if (e.state === "windup" && Math.floor(time * 12) % 2 === 0) P(g, x1 + f * 2, hy - 2, "#ffffff");
}

EN.guard = {
    biome: 0, place: "ground", minW: 64, debris: ["#a3262a", "#8b929e", "#e3b341"],
    init(e) { e.w = 10; e.h = 15; e.grounded = true; e.hp = e.elite ? 2 : 1; e.state = "walk"; },
    update(e, dt) {
        if (e.state === "walk") {
            groundPatrol(e, dt, 22 * enemyMul(e));
            const dx = pCx() - eCx(e);
            if (e.cool <= 0 && playerOnLevel(e, 8) && Math.abs(dx) < 56) {
                e.facing = Math.sign(dx) || e.facing; setState(e, "windup"); Sound.play("warn");
            }
        } else if (e.state === "windup") {
            if (e.st > warnT(e, 0.55)) { setState(e, "thrust"); Sound.play("spear"); }
        } else if (e.state === "thrust") {
            // iskorak naprijed s ubodom (ne preko ruba platforme)
            const p = e.plat;
            e.x += e.facing * 80 * dt;
            if (p) e.x = Math.max(p.x + 1, Math.min(p.x + p.width - 1 - e.w, e.x));
            const tip = { x: e.facing > 0 ? e.x + e.w : e.x - 18, y: e.y + 5, w: 18, h: 6 };
            if (boxHit(pBox(), tip)) hurtPlayer(1, eCx(e));
            if (e.st > 0.28) setState(e, "recover");
        } else if (e.state === "recover") {
            if (e.st > 0.55) { setState(e, "walk"); e.cool = 1.0; }
        }
    },
    stomp(e) { e.hp--; return e.hp <= 0 ? "kill" : "hit"; },
    draw(e, sx, sy) {
        drawSpear(e, sx, sy);
        drawSpr(e, e.state === "walk" && Math.floor(e.t * 6) % 2 ? GUARD_W1 : GUARD_W0, sx - 1, sy);
    },
    tele(e, sx, sy) { if (e.state === "windup") drawAlert(sx + e.w / 2, sy - 3); }
};

// ----- Sismis iz tornja: visi ispod platforme i obrusi se odozgo -----
const BAT_PAL = { k: "#120c14", b: "#3b2a44", B: "#5a3f66", m: "#7a5a88", e: "#ff4a5a", f: "#ffffff" };
const BAT_UP = eSet(["kk..........kk", "kmk........kmk", "kmmk.kkkk.kmmk", ".kmmkbbbbkmmk.", "..kmkbeebkmk..", "...kkbbbbkk...", ".....kffk.....", ".............."], BAT_PAL);
const BAT_DOWN = eSet(["..............", ".....kkkk.....", "....kbbbbk....", "..kkkbeebkkk..", ".kmmkbbbbkmmk.", "kmmk.kffk.kmmk", "kmk........kmk", "kk..........kk"], BAT_PAL);
const BAT_HANG = eSet(["...kk...", "...kk...", "..kBBk..", ".kBmmBk.", ".kBmmBk.", ".kBmmBk.", ".kbeebk.", "..kbbk..", "...kk..."], BAT_PAL);

EN.bat = {
    biome: 0, place: "under", debris: ["#3b2a44", "#7a5a88", "#5a3f66"],
    init(e) { e.w = 8; e.h = 8; e.state = "hang"; e.homeX = e.x; e.homeY = e.y; },
    update(e, dt) {
        const sp = 175 * enemyMul(e);
        if (e.state === "hang") {
            const dy = pCy() - eCy(e);
            if (e.cool <= 0 && dy > 8 && dy < 130 && Math.abs(pCx() - eCx(e)) < 80) { setState(e, "alert"); Sound.play("batHic"); }
        } else if (e.state === "alert") {
            e.tx = pCx(); e.ty = pCy();
            if (e.st > warnT(e, e.second ? 0.45 : 0.65)) {
                const dx = e.tx - eCx(e), dy = e.ty - eCy(e), d = Math.hypot(dx, dy) || 1;
                e.vx = dx / d * sp; e.vy = dy / d * sp; e.facing = Math.sign(e.vx) || 1;
                setState(e, "dive"); e.travel = 0;
            }
        } else if (e.state === "dive") {
            e.x += e.vx * dt; e.y += e.vy * dt; e.travel += sp * dt;
            if (e.travel > 190 || e.x < INNER_L || e.x + e.w > INNER_R) {
                if (e.elite && !e.second) { e.second = true; setState(e, "alert"); Sound.play("batHic"); }
                else setState(e, "return");
            }
        } else if (e.state === "return") {
            const dx = e.homeX - e.x, dy = e.homeY - e.y, d = Math.hypot(dx, dy);
            if (d < 3) { e.x = e.homeX; e.y = e.homeY; e.second = false; setState(e, "hang"); e.cool = 1.4; }
            else { const v = Math.min(d / dt, 80 * enemyMul(e)); e.x += dx / d * v * dt; e.y += dy / d * v * dt; e.facing = Math.sign(dx) || e.facing; }
        }
    },
    stomp: () => "kill",
    draw(e, sx, sy) {
        if (e.state === "hang") { drawSpr(e, BAT_HANG, sx, sy - 1); return; }
        if (e.state === "alert" && e.st < 0.2 && !e.second) { drawSpr(e, BAT_HANG, sx + Math.round(Math.sin(time * 60)), sy - 1); return; }
        drawSpr(e, Math.floor(e.t * 12) % 2 ? BAT_UP : BAT_DOWN, sx - 3, sy);
    },
    tele(e, sx, sy) { if (e.state === "alert") drawAlert(sx + 4, sy - 2); }
};

// ----- Viteski oklop: kip koji ozivi i zamahne macem; ranjiv kad mu mac zapne u podu -----
const ARMOR_PAL = { k: "#0d0b10", S: "#7d8592", H: "#b8bfca", D: "#4a505a", v: "#14161c", g: "#c9a24a" };
const ARMOR_BODY = eSet([
    "....kkkkk.....", "...kHSSSSk....", "...kSSSSSSk...", "...kSvvvvSk...", "...kSSSSSSk...", "..kkkSSSSkkk..",
    ".kHSSkSSkSSDk.", ".kSSSSSSSSSSk.", ".kDkSgSSgSkDk.", "..kkSSggSSkk..", "...kSSSSSSk...", "...kDSSSSDk...",
    "...kSSkkSSk...", "...kSk..kSk...", "...kSk..kSk...", "...kSk..kSk...", "..kSSk..kSSk..", "..kkkk..kkkk.."
], ARMOR_PAL);

EN.armor = {
    biome: 0, place: "ground", minW: 64, debris: ["#7d8592", "#b8bfca", "#4a505a", "#c9a24a"], dieSound: "armorBreak",
    init(e) { e.w = 12; e.h = 18; e.grounded = true; e.hp = e.elite ? 2 : 1; e.state = "idle"; e.cool = 0; },
    update(e, dt) {
        const dx = pCx() - eCx(e);
        if (e.state === "idle") {
            if (e.cool <= 0 && playerOnLevel(e, 10) && Math.abs(dx) < 54) {
                e.facing = Math.sign(dx) || 1; setState(e, "windup"); Sound.play("warn");
            }
        } else if (e.state === "windup") {
            if (e.st > warnT(e, 0.7)) { setState(e, "swing"); Sound.play("swing"); }
        } else if (e.state === "swing") {
            const box = { x: e.facing > 0 ? e.x + e.w - 2 : e.x - 20, y: e.y - 6, w: 22, h: e.h + 6 };
            if (boxHit(pBox(), box)) hurtPlayer(1, eCx(e));
            if (e.st > 0.16) {
                setState(e, "stuck"); Sound.play("clank");
                spawn(e.facing > 0 ? e.x + e.w + 9 : e.x - 9, e.y + e.h, 8, { col: ["#ffe08a", "#ffffff"], speed: 60, spread: 2, life: 0.3 });
            }
        } else if (e.state === "stuck") {
            if (e.st > (e.elite ? 1.0 : 1.5)) setState(e, "pull");
        } else if (e.state === "pull") {
            if (e.st > 0.4) { setState(e, "idle"); e.cool = 1.0; }
        }
    },
    // kip je oklop: stomp ga ubija samo dok mu je mac zaglavljen u podu
    stomp(e) { if (e.state === "stuck" || e.state === "pull") { e.hp--; return e.hp <= 0 ? "kill" : "hit"; } return "bounce"; },
    touch() {},
    draw(e, sx, sy) {
        const f = e.facing;
        const hx = f > 0 ? sx + 11 : sx, hy = sy + 8;
        const blade = ec(e, "#d8dde6", "#ffd24a"), hilt = "#c9a24a";
        if (e.state === "idle") { R(g, hx, hy, 1, 10, blade); R(g, hx - 1, hy, 3, 1, hilt); }
        else if (e.state === "windup") { const hx2 = hx - f * 3; R(g, hx2, hy - 18, 1, 14, blade); R(g, hx2 - 1, hy - 4, 3, 1, hilt); }
        else if (e.state === "swing") { line(g, hx, hy, hx + f * 17, hy - 2, blade); line(g, hx, hy + 1, hx + f * 15, hy + 5, blade); }
        else { line(g, hx, hy, hx + f * 9, sy + 19, blade); R(g, hx - 1, hy, 3, 1, hilt); }
        drawSpr(e, ARMOR_BODY, sx - 1, sy);
        const awake = e.state !== "idle";
        if (awake) {                                          // crvene oci u viziru
            const ex = f > 0 ? sx + 5 : sx + 4;
            P(g, ex, sy + 3, "#ff3a30"); P(g, ex + 3, sy + 3, "#ff3a30");
        }
        if (e.state === "stuck" && Math.random() < 0.3) spawn(e.x + e.w / 2 + f * 10, e.y + e.h, 1, { col: "#ffe08a", speed: 30, life: 0.2 });
    },
    tele(e, sx, sy) { if (e.state === "windup") drawAlert(sx + e.w / 2, sy - 3); }
};

// =====================================================================
// PROJEKTILI CUDOVISTA
// =====================================================================
function fireShot(kind, x, y, vx, vy, opts) {
    foeShots.push(Object.assign({ kind, x, y, vx, vy, grav: 0, r: 3, life: 4, dmg: 1, t: 0 }, opts || {}));
}

function webPlayer(sec) {
    player.slowT = Math.max(player.slowT || 0, sec);
    Sound.play("webHit");
    spawn(pCx(), pCy(), 8, { col: ["#ffffff", "#d8dce6"], speed: 30, spread: 6.3, life: 0.4 });
}

function updateFoeShots(dt) {
    const pb = pBox();
    for (const s of foeShots) {
        s.t += dt;
        s.life -= dt;
        s.vy += s.grav * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.x < INNER_L - 6 || s.x > INNER_R + 6 || s.y > camera.top + VH + 40) s.life = 0;
        if (s.life <= 0) continue;
        if (s.x + s.r > pb.x && s.x - s.r < pb.x + pb.w && s.y + s.r > pb.y && s.y - s.r < pb.y + pb.h) {
            if (s.kind === "web") webPlayer(s.slow || 2.4);
            else hurtPlayer(s.dmg, s.x);
            s.life = 0;
            spawn(s.x, s.y, 6, { col: s.kind === "web" ? "#ffffff" : (s.kind === "orb" ? "#b46cf0" : "#ffb040"), speed: 40, spread: 6.3, life: 0.3 });
            continue;
        }
        if (s.solid && s.vy > 0) for (const p of platforms) {       // kamenje pada na platforme
            if (p.removed) continue;
            if (s.stopAt && p !== s.stopAt) continue;        // kamenje bossa prolazi kroz platforme, razbije se tek o pod arene
            if (s.x > p.x && s.x < p.x + p.width && s.y + s.r >= p.y && s.y + s.r - s.vy * dt <= p.y + 1) {
                s.life = 0;
                spawn(s.x, p.y, 8, { col: ["#8a8f9a", "#5a5e68", "#b4b8c0"], speed: 50, spread: 2.6, life: 0.4, grav: 300 });
                Sound.play("rubble");
                break;
            }
        }
    }
    foeShots = foeShots.filter(s => s.life > 0);
}

function drawFoeShots(camY) {
    foeShots.forEach(s => {
        const x = OX + Math.round(s.x), y = Math.round(s.y) - camY;
        if (y < -20 || y > VH + 20) return;
        if (s.kind === "bone") {
            const a = s.t * 14;
            const dx = Math.round(Math.cos(a) * 3), dy = Math.round(Math.sin(a) * 3);
            line(g, x - dx, y - dy, x + dx, y + dy, "#e6e0cc");
            P(g, x - dx, y - dy, "#ffffff"); P(g, x + dx, y + dy, "#ffffff");
        } else if (s.kind === "web") {
            disc(x, y, 3, "rgba(240,244,250,0.85)");
            g.fillStyle = "#a8b0c0";
            for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4 + s.t * 3; g.fillRect(Math.round(x + Math.cos(a) * 3), Math.round(y + Math.sin(a) * 3), 1, 1); }
        } else if (s.kind === "orb") {
            glowsDraw(GLOW_PURPLE, x, y, 0.5);
            disc(x, y, s.r, "#2a0a3a"); disc(x, y, Math.max(1, s.r - 2), "#8a3ad0"); P(g, x - 1, y - 1, "#e8c0ff");
        } else if (s.kind === "fireball") {
            glowsDraw(GLOW_LAVA, x, y, 0.5);
            disc(x, y, s.r, "#ff7a2a"); disc(x, y, Math.max(1, s.r - 1), "#ffd27a");
            if (Math.random() < 0.5) spawn(s.x, s.y, 1, { col: ["#ff8a2a", "#ffd27a"], speed: 10, life: 0.25 });
        } else if (s.kind === "rock") {
            R(g, x - s.r, y - s.r, s.r * 2, s.r * 2, "#5a5e68");
            R(g, x - s.r, y - s.r, s.r * 2, 1, "#8a8f9a");
            R(g, x - s.r, y + s.r - 1, s.r * 2, 1, "#2a2c33");
        } else if (s.kind === "spark") {
            glowsDraw(GLOW_CYAN, x, y, 0.5);
            disc(x, y, s.r, "#7ff6ff"); P(g, x, y, "#ffffff");
        } else if (s.kind === "wave") {                       // udarni val stita po podu
            for (let k = -5; k <= 5; k++) { const h = 5 - Math.abs(k); R(g, x + k, y + 4 - h, 1, h, Math.abs(k) < 2 ? "#fff0c0" : "#d8c8a0"); }
            glowsDraw(GLOW_GOLD, x, y + 2, 0.6);
        }
    });
}

// =====================================================================
// BIOM 2: SRUSENI DVORAC
// =====================================================================

// ----- Kostur: raspadne se od stompa; ako ga ne dovrsis, ponovno se sastavi -----
const SKEL_PAL = { k: "#14110e", w: "#e6e0cc" };
const SKEL_BODY = [
    "...kkkkk....", "..kwwwwwk...", "..kwkwwkwk..", "..kwwwwwwk..", "...kwkwkk...", "....kwk.....",
    "..kwwwwwk...", ".kwkwkwkwk..", "..kwkwkwk...", ".kwkwwwkwk..", "...kwwwk...."
];
const SKEL_W0 = eSet(SKEL_BODY.concat(["...kw.wk....", "...kw.kw....", "..kw...kw...", "..kw...kw...", ".kww...kww.."]), SKEL_PAL);
const SKEL_W1 = eSet(SKEL_BODY.concat(["...kw.wk....", "...kw.kw....", "...kw.kw....", "...kw.kw....", "..kww.kww..."]), SKEL_PAL);
const SKEL_PILE = eSet(["............", "....kkk.....", "..kkwwwk.k..", ".kwkwkwkwwk.", "kwwkwwwkwkwk", ".kkkkkkkkkk."], SKEL_PAL);

function skelPileTime(e) { return e.elite ? 2.2 : 3.2; }

EN.skeleton = {
    biome: 1, place: "ground", minW: 64, debris: ["#e6e0cc", "#a8a08a", "#6e6858"], dieSound: "bones",
    init(e) { e.w = 10; e.h = 16; e.grounded = true; e.state = "walk"; },
    box(e) { return (e.state === "pile" || e.state === "rise") ? { x: e.x - 1, y: e.y + e.h - 6, w: e.w + 2, h: 6 } : e; },
    update(e, dt) {
        if (e.state === "walk") {
            groundPatrol(e, dt, 24 * enemyMul(e));
            const dx = pCx() - eCx(e);
            if (e.cool <= 0 && Math.abs(dx) < 100 && Math.abs(pCy() - eCy(e)) < 60) {
                e.facing = Math.sign(dx) || e.facing; setState(e, "windup"); Sound.play("bones");
            }
        } else if (e.state === "windup") {
            if (e.st > warnT(e, 0.55)) {
                const dx = pCx() - eCx(e);
                fireShot("bone", eCx(e), e.y + 3, Math.max(-150, Math.min(150, dx * 1.5)), -180, { grav: 520, r: 3, life: 3 });
                Sound.play("throw");
                setState(e, "recover");
            }
        } else if (e.state === "recover") {
            if (e.st > 0.45) { setState(e, "walk"); e.cool = 2.0; }
        } else if (e.state === "pile") {
            if (e.st > skelPileTime(e)) { setState(e, "rise"); Sound.play("bones"); }
        } else if (e.state === "rise") {
            if (e.st > 0.5) { setState(e, "walk"); e.cool = 1.2; }
        }
    },
    // prvi stomp ga rusi u hrpu kostiju, drugi (dok je hrpa) ga dokrajci
    stomp(e) {
        if (e.state === "pile" || e.state === "rise") return "kill";
        setState(e, "pile"); Sound.play("bones");
        return "hit";
    },
    touch(e) { if (e.state !== "pile" && e.state !== "rise") hurtPlayer(1, eCx(e)); },
    draw(e, sx, sy) {
        if (e.state === "pile" || e.state === "rise") {
            const shake = (e.state === "rise" || e.st > skelPileTime(e) - 0.6) ? Math.round(Math.sin(time * 50)) : 0;
            drawSpr(e, SKEL_PILE, sx - 1 + shake, sy + e.h - 6);
            return;
        }
        drawSpr(e, e.state === "walk" && Math.floor(e.t * 6) % 2 ? SKEL_W1 : SKEL_W0, sx - 1, sy);
        const ex = e.facing > 0 ? sx + 3 : sx + 2;           // crvene tocke u ocnim supljinama
        P(g, ex, sy + 2, "#ff4a2a"); P(g, ex + 3, sy + 2, "#ff4a2a");
        if (e.state === "windup") { R(g, e.facing > 0 ? sx + 9 : sx - 2, sy + 1, 2, 4, "#e6e0cc"); }
    },
    tele(e, sx, sy) {
        if (e.state === "windup") drawAlert(sx + e.w / 2, sy - 3);
        if (e.state === "pile" && e.st > skelPileTime(e) - 0.6) drawAlert(sx + e.w / 2, sy + e.h - 8);
    }
};

// ----- Duh: prolazi kroz platforme i prati te; ranjiv samo dok je materijaliziran -----
function drawGhostBody(e, sx, sy) {
    const solid = e.state !== "drift";
    g.globalAlpha = solid ? 0.95 : 0.3 + Math.sin(e.t * 3) * 0.08;
    const body = ec(e, "#e6ecff", "#ffc2cc"), low = ec(e, "#a8b6e6", "#d87890");
    const cx = sx + 6;
    for (let y = 0; y < 13; y++) {
        if (y < 10) {
            const half = y < 6 ? Math.round(Math.sqrt(Math.max(0, 36 - (6 - y - 0.5) ** 2))) : 6;
            R(g, cx - half, sy + y, half * 2, 1, y > 7 ? low : body);
            if (solid) { P(g, cx - half - 1, sy + y, "#1a1a2e"); P(g, cx + half, sy + y, "#1a1a2e"); }
        } else {
            for (let x = -6; x < 6; x++) if (((x + 6 + Math.floor(e.t * 5)) % 4) <= 12 - y) P(g, cx + x, sy + y, low);
        }
    }
    const f = e.facing > 0 ? 1 : 0;
    if (e.state === "tired") { R(g, cx - 3 + f, sy + 5, 2, 1, "#2a2a4a"); R(g, cx + 1 + f, sy + 5, 2, 1, "#2a2a4a"); }
    else {
        const eye = solid ? ec(e, "#3ad0ff", "#ff2a2a") : "#2a2a4a";
        R(g, cx - 3 + f, sy + 4, 1, 2, eye); R(g, cx + 1 + f, sy + 4, 1, 2, eye);
        if (solid) R(g, cx - 1 + f, sy + 8, 2, 2, "#2a2a4a");           // otvorena usta
    }
    g.globalAlpha = 1;
    if (solid) glowsDraw(e.elite ? GLOW_PINK : GLOW_CYAN, cx, sy + 6, 0.25);
}

EN.ghost = {
    biome: 1, place: "air", debris: ["#e6ecff", "#a8b6e6", "#ffffff"], dieSound: "ghostDie",
    init(e) { e.w = 12; e.h = 13; e.state = "drift"; e.intang = true; e.cool = 1.5; },
    update(e, dt) {
        const dx = pCx() - eCx(e), dy = pCy() - eCy(e), d = Math.hypot(dx, dy) || 1;
        if (e.state === "drift") {
            e.intang = true;
            const sp = 16 * enemyMul(e);
            if (d < 170) { e.x += dx / d * sp * dt; e.y += dy / d * sp * dt; }
            e.y += Math.sin(e.t * 2) * 8 * dt;
            e.facing = Math.sign(dx) || e.facing;
            if (e.cool <= 0 && d < 88) { setState(e, "materialize"); Sound.play("wail"); }
        } else if (e.state === "materialize") {
            e.intang = false;
            if (e.st > warnT(e, 0.7)) { e.lx = dx / d; e.ly = dy / d; setState(e, "lunge"); }
        } else if (e.state === "lunge") {
            const sp = 145 * enemyMul(e);
            e.x = Math.max(INNER_L, Math.min(INNER_R - e.w, e.x + e.lx * sp * dt));
            e.y += e.ly * sp * dt;
            if (e.st > 0.45) setState(e, "tired");
        } else if (e.state === "tired") {
            if (e.st > (e.elite ? 0.8 : 1.15)) { setState(e, "drift"); e.cool = 2.2; }
        }
    },
    stomp(e) { return (e.state === "tired" || e.state === "materialize") ? "kill" : "pass"; },
    touch(e) { if (e.state === "lunge") hurtPlayer(1, eCx(e)); },
    draw(e, sx, sy) { drawGhostBody(e, sx, sy); if (e.elite) drawCrown(sx + 6, sy); },
    tele(e, sx, sy) { if (e.state === "materialize") drawAlert(sx + 6, sy - 2); }
};

// ----- Pauk iz rusevina: spusta se na niti i baca mrezu koja usporava -----
EN.spider = {
    biome: 1, place: "under", debris: ["#2a1a2e", "#5a3a5a", "#c03040"], dieSound: "squish",
    init(e) { e.w = 9; e.h = 7; e.anchorY = e.y; e.len = 4; e.state = "up"; e.cool = 0.8; },
    update(e, dt) {
        const dx = pCx() - eCx(e), dyA = pCy() - e.anchorY;
        if (e.state === "up") {
            if (e.cool <= 0 && dyA > 10 && dyA < 130 && Math.abs(dx) < 75) { setState(e, "down"); Sound.play("spiderDrop"); }
        } else if (e.state === "down") {
            e.len += 75 * enemyMul(e) * dt;
            const target = Math.min(120, Math.max(8, pCy() - e.anchorY - 4));
            if (e.len >= target) { e.len = target; setState(e, "aim"); Sound.play("spiderChitter"); }
        } else if (e.state === "aim") {
            if (e.st > warnT(e, 0.6)) {
                const ddx = pCx() - eCx(e), ddy = pCy() - (e.anchorY + e.len + 3), d = Math.hypot(ddx, ddy) || 1;
                const sp = 105 * enemyMul(e);
                const shots = e.elite ? [-0.3, 0.3] : [0];
                shots.forEach(a => {
                    const ca = Math.cos(a), sa = Math.sin(a);
                    const vx = (ddx / d) * ca - (ddy / d) * sa, vy = (ddx / d) * sa + (ddy / d) * ca;
                    fireShot("web", eCx(e), e.anchorY + e.len + 3, vx * sp, vy * sp, { r: 3, life: 2.5, slow: e.elite ? 3 : 2.4 });
                });
                Sound.play("webSpit");
                setState(e, "rest");
            }
        } else if (e.state === "rest") {
            if (e.st > 0.6) setState(e, "climb");
        } else if (e.state === "climb") {
            e.len -= 40 * dt;
            if (e.len <= 4) { e.len = 4; setState(e, "up"); e.cool = 2.2; }
        }
        e.y = e.anchorY + e.len;
    },
    stomp: () => "kill",
    under(e, sx, sy) {                                       // nit (crta se ispod, bez crvenog obruba)
        g.fillStyle = "rgba(220,225,235,0.6)";
        g.fillRect(sx + 4, sy - Math.round(e.len), 1, Math.round(e.len) + 2);
    },
    draw(e, sx, sy) {
        const body = ec(e, "#2a1a2e", "#5a0a1a"), hi = ec(e, "#5a3a5a", "#c83a4a");
        const legUp = Math.floor(e.t * 8) % 2;
        for (let k = 0; k < 3; k++) {                         // noge
            const ly = sy + 2 + k * 2;
            P(g, sx - 1, ly - legUp + (k === 1 ? 1 : 0), "#120a14"); P(g, sx - 2, ly + 1 - legUp, "#120a14");
            P(g, sx + 9, ly - legUp + (k === 1 ? 1 : 0), "#120a14"); P(g, sx + 10, ly + 1 - legUp, "#120a14");
        }
        disc(sx + 4, sy + 4, 3, body);
        P(g, sx + 3, sy + 2, hi);
        P(g, sx + 4, sy + 4, "#e8304a"); P(g, sx + 4, sy + 5, "#e8304a");       // crveni pjescani sat
        const eyes = e.state === "aim" ? "#ffee4a" : "#ff3a3a";
        P(g, sx + 3, sy + 7, eyes); P(g, sx + 5, sy + 7, eyes);
        if (e.elite) drawCrown(sx + 4, sy);
    },
    tele(e, sx, sy) { if (e.state === "aim") drawAlert(sx + 4, sy - 1); }
};

// =====================================================================
// BIOM 3: VULKAN
// =====================================================================

// ----- Magmic: skakuce po platformama; stomp ga dijeli na dva manja, mali umiru od stompa -----
EN.magmlet = {
    biome: 2, place: "ground", minW: 48, debris: ["#ff8a2a", "#ffd27a", "#3a1a10"], dieSound: "sizzle",
    init(e) {
        e.size = e.size || 2;
        e.w = e.size === 2 ? 12 : 7; e.h = e.size === 2 ? 9 : 6;
        e.state = e.state === "air" ? "air" : "idle";
        e.grounded = e.state !== "air";
        e.cool = 0.5 + Math.random();
    },
    update(e, dt) {
        if (e.state === "idle") {
            if (e.cool <= 0) {
                setState(e, "squash");
                if (Math.abs(pCx() - eCx(e)) < 110 && Math.abs(pCy() - eCy(e)) < 70) Sound.play("blob");
            }
        } else if (e.state === "squash") {
            if (e.st > warnT(e, 0.45)) {
                const dx = pCx() - eCx(e);
                const dir = Math.abs(dx) < 120 ? (Math.sign(dx) || 1) : (Math.random() < 0.5 ? -1 : 1);
                e.vx = dir * (e.size === 2 ? 70 : 95) * enemyMul(e);
                e.vy = e.size === 2 ? -235 : -205;
                e.grounded = false; e.plat = null;
                setState(e, "air");
            }
        } else if (e.state === "air") {
            if (enemyFall(e, dt, 760)) {
                setState(e, "idle"); e.vx = 0;
                e.cool = (e.size === 2 ? 0.9 : 0.6) + Math.random() * 0.5;
                spawn(eCx(e), e.y + e.h, 4, { col: ["#ff8a2a", "#ffd27a"], speed: 30, spread: 2.4, life: 0.3 });
            }
            if (e.y > camera.top + VH + 60) e.dead = true;
        }
    },
    stomp(e) {
        if (e.size === 2) {                                   // raspadne se na dva manja magmica
            [-1, 1].forEach(s => {
                const m = makeEnemy("magmlet", eCx(e) - 3, e.y + 2, { size: 1, elite: e.elite, loop: e.loop, state: "air" });
                m.vx = s * 95; m.vy = -170; m.cool = 0.4;
            });
            Sound.play("split");
        }
        return "kill";
    },
    draw(e, sx, sy) {
        let w = e.w, h = e.h, ox = 0;
        if (e.state === "squash") { const k = Math.min(1, e.st / 0.4); w = Math.round(e.w + 3 * k); h = Math.round(e.h - 2 * k); ox = -Math.round(1.5 * k); }
        else if (e.state === "air") { w = e.w - 1; h = e.h + 1; }
        const by = sy + e.h - h;
        const hot = e.state === "squash" && Math.floor(time * 16) % 2 === 0;
        const core = ec(e, hot ? "#fff0a0" : "#ffb040", "#ff5a7a"), crust = ec(e, "#3a1a10", "#4a0a1a"), rim = ec(e, "#ff6a1a", "#ffd24a");
        for (let y = 0; y < h; y++) {
            const t = (y + 0.5) / h;
            const half = Math.round((w / 2) * Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t) * 0.9)));
            const x0 = sx + ox + Math.round(w / 2) - half;
            R(g, x0, by + y, half * 2, 1, y < h * 0.45 ? crust : core);
            P(g, x0, by + y, rim); P(g, x0 + half * 2 - 1, by + y, rim);
        }
        for (let k = 0; k < 3; k++) P(g, sx + ox + 2 + k * Math.max(2, Math.floor(w / 3)), by + 1 + (k % 2), rim);   // pukotine u kori
        const f = e.facing > 0 ? 1 : 0;
        const ey = by + Math.max(1, Math.floor(h * 0.45));
        P(g, sx + ox + Math.round(w / 2) - 2 + f, ey, "#ffffff"); P(g, sx + ox + Math.round(w / 2) + 1 + f, ey, "#ffffff");
        if (e.size === 2) { P(g, sx + ox + Math.round(w / 2) - 2 + f, ey + 1, "#1a0a06"); P(g, sx + ox + Math.round(w / 2) + 1 + f, ey + 1, "#1a0a06"); }
        glowsDraw(GLOW_LAVA, sx + w / 2, by + h / 2, e.size === 2 ? 0.35 : 0.22);
    },
    tele(e, sx, sy) { if (e.state === "squash" && Math.abs(pCx() - eCx(e)) < 120) drawAlert(sx + e.w / 2, sy - 2); }
};

// ----- Vatreni duh: prati te kroz platforme; gasi se kad ga namamis da se zaleti u zid -----
EN.firespirit = {
    biome: 2, place: "air", debris: ["#ff8a2a", "#ffd27a", "#ff4a1a"], dieSound: "sizzle",
    init(e) { e.w = 10; e.h = 12; e.state = "follow"; e.cool = 1.2; },
    update(e, dt) {
        const dx = pCx() - eCx(e), dy = pCy() - eCy(e), d = Math.hypot(dx, dy) || 1;
        if (e.state === "follow") {
            const sp = 28 * enemyMul(e);
            if (d < 180) { e.x += dx / d * sp * dt; e.y += dy / d * sp * dt; }
            e.facing = Math.sign(dx) || e.facing;
            if (e.cool <= 0 && d < 115) { setState(e, "flare"); Sound.play("flare"); }
        } else if (e.state === "flare") {
            e.lx = dx / d; e.ly = dy / d;                     // nisani dok traje upozorenje
            if (e.st > warnT(e, 0.75)) { setState(e, "dash"); Sound.play("dash"); }
        } else if (e.state === "dash") {
            const sp = 215 * enemyMul(e);
            e.x += e.lx * sp * dt; e.y += e.ly * sp * dt;
            if (Math.random() < 0.7) spawn(eCx(e), eCy(e), 1, { col: ["#ff8a2a", "#ffd27a", "#ff4a1a"], speed: 15, life: 0.35 });
            if (e.x <= INNER_L || e.x + e.w >= INNER_R) {     // zaletio se u zid tornja - ugasi se
                spawn(eCx(e), eCy(e), 14, { col: ["#d8d8e0", "#a8a8b4", "#ffffff"], speed: 45, spread: 6.3, life: 0.8, grav: -40 });
                killEnemy(e, "sizzle");
                return;
            }
            if (e.st > 0.9) { setState(e, "follow"); e.cool = 1.8; }
        }
    },
    stomp: () => "hurt",                                     // vatru ne mozes zgaziti
    draw(e, sx, sy) {
        const big = e.state === "flare" ? 1 + Math.min(1, e.st / 0.5) * 0.35 : 1;
        const cx = sx + 5, base = sy + 11;
        const cols = e.elite ? ["#ff2a6a", "#ff7ab0", "#fff0f6"] : ["#ff4a1a", "#ffa02a", "#fff3b0"];
        for (let layer = 0; layer < 3; layer++) {
            const hgt = Math.round((12 - layer * 3) * big), wdt = (5 - layer) * big;
            for (let y = 0; y < hgt; y++) {
                const t = y / hgt;
                const half = Math.max(0, Math.round(wdt * (1 - t) * (0.8 + 0.2 * Math.sin(time * 18 + y + layer))));
                const lean = Math.round(Math.sin(time * 9 + y * 0.6) * t * 2) - (e.state === "dash" ? Math.round(e.lx * t * 4) : 0);
                R(g, cx - half + lean, base - y, half * 2 + 1, 1, cols[layer]);
            }
        }
        const eyeC = e.state === "flare" ? "#ffffff" : "#3a0a00";
        P(g, cx - 2 + (e.facing > 0 ? 1 : 0), sy + 6, eyeC); P(g, cx + 1 + (e.facing > 0 ? 1 : 0), sy + 6, eyeC);
        glowsDraw(GLOW_LAVA, cx, sy + 6, e.state === "flare" ? 0.7 : 0.4);
    },
    tele(e, sx, sy) {
        if (e.state === "flare") {
            drawAlert(sx + 5, sy - 3);
            dottedLine(sx + 5, sy + 6, sx + 5 + e.lx * 60, sy + 6 + e.ly * 60, "#ffd27a", 3);
        }
    }
};

// ----- Gejzir: izbacuje lavu (ozljedi i lansira te uvis); ubija se stompom dok se hladi -----
EN.geyser = {
    biome: 2, place: "ground", minW: 48, debris: ["#3a2420", "#ff8a2a", "#1a100e"], dieSound: "rubble",
    init(e) { e.w = 14; e.h = 7; e.grounded = true; e.state = "idle"; e.st = Math.random() * 2; e.idleT = 2.6 + Math.random() * 1.4; },
    update(e, dt) {
        const near = Math.abs(pCx() - eCx(e)) < 140 && Math.abs(pCy() - eCy(e)) < 140;
        if (e.state === "idle") {
            if (e.st > e.idleT) { setState(e, "rumble"); if (near) Sound.play("rumble"); }
        } else if (e.state === "rumble") {
            if (Math.random() < 0.4) spawn(eCx(e) + (Math.random() - 0.5) * 6, e.y, 1, { col: ["#c8c0c0", "#8a8080"], speed: 25, life: 0.6, grav: -30 });
            if (e.st > warnT(e, 1.0)) { setState(e, "erupt"); if (near) Sound.play("erupt"); }
        } else if (e.state === "erupt") {
            for (let k = 0; k < 3; k++) spawn(eCx(e) + (Math.random() - 0.5) * 8, e.y - Math.random() * 90, 1, { col: ["#ff8a2a", "#ffd27a", "#ff4a1a"], speed: 50, spread: 1.2, life: 0.5, grav: 300 });
            const col = { x: e.x + 2, y: e.y - 96, w: 10, h: 96 };
            if (boxHit(pBox(), col)) {                        // lava te ozljedi i baci uvis
                hurtPlayer(1, eCx(e));
                player.vy = Math.min(player.vy, -520);
                player.onGround = false;
            }
            if (e.st > 1.0) setState(e, "crust");
        } else if (e.state === "crust") {
            if (e.st > (e.elite ? 1.6 : 2.3)) { setState(e, "idle"); e.idleT = 2.4 + Math.random() * 1.2; }
        }
    },
    stomp(e) { return e.state === "crust" ? "kill" : (e.state === "idle" ? "pass" : "hurt"); },
    touch(e) { if (e.state === "rumble" || e.state === "erupt") hurtPlayer(1, eCx(e)); },
    draw(e, sx, sy) {
        const shake = e.state === "rumble" ? Math.round(Math.sin(time * 60)) : 0;
        const x = sx + shake;
        R(g, x + 1, sy + 2, 12, 5, ec(e, "#3a2420", "#4a1020")); R(g, x, sy + 4, 14, 3, ec(e, "#2a1a16", "#300a14"));
        R(g, x + 3, sy, 8, 3, ec(e, "#4a2e24", "#6a1a2a"));
        const hole = e.state === "crust" ? "#4a4440" : (e.state === "idle" ? "#7a2a10" : (Math.floor(time * 14) % 2 ? "#ffd27a" : "#ff6a1a"));
        R(g, x + 5, sy, 4, 2, hole);
        if (e.state === "crust") { P(g, x + 6, sy, "#2a2420"); P(g, x + 8, sy + 1, "#2a2420"); P(g, x + 5, sy + 1, "#6a6460"); }
        if (e.state === "erupt") {
            for (let y = 0; y < 96; y++) {
                const w = 8 + Math.round(Math.sin(y * 0.5 + time * 30) * 1.5);
                const c = ((y + Math.floor(time * 60)) % 8) < 3 ? "#ffd27a" : "#ff7a2a";
                R(g, x + 7 - w / 2, sy - y, w, 1, y > 88 ? "#fff0b0" : c);
            }
            glowsDraw(GLOW_LAVA, x + 7, sy - 40, 0.8);
            glowsDraw(GLOW_LAVA, x + 7, sy - 80, 0.6);
        } else if (e.state !== "crust") glowsDraw(GLOW_LAVA, x + 7, sy + 1, e.state === "rumble" ? 0.6 : 0.25);
    },
    tele(e, sx, sy) { if (e.state === "rumble") drawAlert(sx + 7, sy - 4); }
};

// =====================================================================
// BIOM 4: OBLACI
// =====================================================================

// koliko daleko udari munja ravno dolje (do prve platforme ispod)
function strikeLength(cx, top) {
    let best = 220;
    for (const p of platforms) {
        if (p.removed) continue;
        if (cx >= p.x && cx <= p.x + p.width && p.y > top && p.y - top < best) best = p.y - top;
    }
    return best;
}

function drawBolt(x, y0, len, seed) {
    let x0 = x;
    for (let y = 0; y < len; y += 4) {
        const x1 = x + Math.round((hash2(Math.floor(time * 30) + seed, y) - 0.5) * 6);
        line(g, x0, y0 + y, x1, y0 + Math.min(len, y + 4), "#fff8c0");
        line(g, x0 + 1, y0 + y, x1 + 1, y0 + Math.min(len, y + 4), "#ffe04a");
        x0 = x1;
    }
}

// ----- Gromic: olujni oblacic; munja ravno dolje uz upozorenje; ubija se stompom -----
EN.thunder = {
    biome: 3, place: "air", debris: ["#5a6070", "#8a90a0", "#ffee6a"], dieSound: "poof",
    init(e) { e.w = 16; e.h = 9; e.state = "float"; e.baseY = e.y; e.cool = 1; },
    update(e, dt) {
        const dx = pCx() - eCx(e);
        const below = pCy() > e.y + e.h && pCy() - e.y < 210;
        if (e.state === "float") {
            e.y = e.baseY + Math.sin(e.t * 1.5) * 3;
            if (below) {
                const sp = 36 * enemyMul(e);
                e.x += Math.sign(dx) * Math.min(Math.abs(dx), sp * dt);
                e.x = Math.max(INNER_L, Math.min(INNER_R - e.w, e.x));
            }
            if (e.cool <= 0 && below && Math.abs(dx) < 10) {
                setState(e, "charge"); e.strikeLen = strikeLength(eCx(e), e.y + e.h); Sound.play("crackle");
            }
        } else if (e.state === "charge") {
            if (e.st > warnT(e, 0.8)) { setState(e, "strike"); Sound.play("thunder"); shakeScreen(0.2); }
        } else if (e.state === "strike") {
            if (boxHit(pBox(), { x: e.x + 5, y: e.y + e.h, w: 6, h: e.strikeLen })) hurtPlayer(1, eCx(e));
            if (e.st > 0.22) setState(e, "rest");
        } else if (e.state === "rest") {
            if (e.st > 0.5) { setState(e, "float"); e.cool = 1.6; }
        }
    },
    stomp: () => "kill",
    draw(e, sx, sy) {
        const dark = ec(e, "#4a5060", "#5a1a2a"), mid = ec(e, "#6a7080", "#8a2a3a"), hi = ec(e, "#9aa0b0", "#c85a6a");
        disc(sx + 4, sy + 5, 4, mid); disc(sx + 9, sy + 3, 4, mid); disc(sx + 13, sy + 5, 3, mid);
        R(g, sx + 1, sy + 5, 15, 4, dark);
        P(g, sx + 7, sy, hi); P(g, sx + 8, sy, hi); P(g, sx + 3, sy + 2, hi);
        const f = e.facing > 0 ? 1 : 0;                       // ljute obrve i oci
        P(g, sx + 5 + f, sy + 4, "#1a1a22"); P(g, sx + 6 + f, sy + 5, "#ffee6a");
        P(g, sx + 10 + f, sy + 4, "#1a1a22"); P(g, sx + 9 + f, sy + 5, "#ffee6a");
        if (e.state === "charge" && Math.random() < 0.5) {
            const k = irand(mulberry32(Math.floor(time * 40)), 0, 15);
            P(g, sx + k, sy + 9 + (k % 3), "#ffee6a");
        }
        if (e.state === "strike") { drawBolt(sx + 8, sy + e.h, e.strikeLen, e.x); glowsDraw(GLOW_GOLD, sx + 8, sy + e.h + e.strikeLen, 0.9); }
    },
    tele(e, sx, sy) {
        if (e.state === "charge") { drawAlert(sx + 8, sy - 2); dottedLine(sx + 8, sy + e.h, sx + 8, sy + e.h + e.strikeLen, "#ffe04a", 3); }
    }
};

// ----- Harpija: obrusava se i gura te s platforme; ubija se stompom dok se odmara -----
function pushPlayer(dir) {
    player.vx = dir * 330;
    player.vy = Math.min(player.vy, -150);
    player.onGround = false;
    player.standingPlatform = null;
    Sound.play("whoosh");
    spawn(pCx(), pCy(), 6, { col: ["#9a76a8", "#e8d8f0"], speed: 40, spread: 6.3, life: 0.5, grav: 60 });
}

function drawHarpy(e, sx, sy) {
    const f = e.facing;
    const feather = ec(e, "#6b4a7a", "#8a1a3a"), light = ec(e, "#9a76a8", "#e05a7a"), out = "#140a18";
    const flying = e.state !== "perch";
    const flap = flying ? Math.sin(e.t * (e.state === "swoop" ? 26 : 14)) : -1;
    const cx = sx + 6;
    // krila
    const wy = Math.round(flap * 4);
    for (const side of [-1, 1]) {
        const tipX = cx + side * (flying ? 9 : 5), tipY = sy + 4 - (flying ? wy : -2);
        line(g, cx + side * 2, sy + 5, tipX, tipY, out);
        line(g, cx + side * 2, sy + 6, tipX, tipY + 1, feather);
        line(g, cx + side * 2, sy + 7, tipX - side, tipY + 2, light);
    }
    // tijelo i glava
    R(g, cx - 2, sy + 4, 5, 6, feather); R(g, cx - 1, sy + 5, 3, 4, light);
    disc(cx + (f > 0 ? 1 : -1), sy + 2, 2, "#e2b48c");
    R(g, cx - 2, sy - 1, 5, 2, "#3a1e4a"); P(g, cx - f * 3, sy + 1, "#3a1e4a"); P(g, cx - f * 4, sy + 2, "#3a1e4a");
    P(g, cx + (f > 0 ? 2 : -2), sy + 2, e.state === "aim" ? "#ff2a2a" : "#1a0a0a");
    P(g, cx - 1, sy + 10, "#e8c040"); P(g, cx + 1, sy + 10, "#e8c040");   // kandze
    if (!flying) { P(g, cx - 2, sy + 11, "#e8c040"); P(g, cx + 2, sy + 11, "#e8c040"); }
}

EN.harpy = {
    biome: 3, place: "ground", minW: 48, debris: ["#6b4a7a", "#9a76a8", "#e2b48c"], dieSound: "squawk",
    init(e) { e.w = 12; e.h = 12; e.grounded = true; e.state = "perch"; e.st = Math.random(); },
    update(e, dt) {
        if (e.homeOff === undefined && e.plat) e.homeOff = e.x - e.plat.x;
        if (e.state === "perch") {
            if (e.st > (e.elite ? 1.5 : 2.2) && Math.abs(pCy() - eCy(e)) < 120 && Math.abs(pCx() - eCx(e)) < 170) {
                setState(e, "rise"); e.grounded = false;
                e.side = pCx() < (INNER_L + INNER_R) / 2 ? 1 : -1;
            }
        } else if (e.state === "rise") {
            const tx = pCx() + e.side * 95 - e.w / 2, ty = pCy() - e.h / 2;
            const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy);
            const v = Math.min(d / dt, 125 * enemyMul(e));
            if (d > 0.5) { e.x += dx / d * v * dt; e.y += dy / d * v * dt; }
            e.x = Math.max(INNER_L, Math.min(INNER_R - e.w, e.x));
            e.facing = -e.side;
            if (d < 4 || e.st > 1.2) { setState(e, "aim"); Sound.play("screech"); }
        } else if (e.state === "aim") {
            e.y += (pCy() - e.h / 2 - e.y) * Math.min(1, dt * 3);
            if (e.st > warnT(e, 0.6)) { e.vx = -e.side * 215 * enemyMul(e); setState(e, "swoop"); e.pushed = false; Sound.play("swoop"); }
        } else if (e.state === "swoop") {
            e.x += e.vx * dt;
            if (!e.pushed && boxHit(pBox(), e)) { pushPlayer(Math.sign(e.vx)); e.pushed = true; }
            if (e.x <= INNER_L || e.x + e.w >= INNER_R || e.st > 1.4) { e.x = Math.max(INNER_L, Math.min(INNER_R - e.w, e.x)); setState(e, "home"); }
        } else if (e.state === "home") {
            if (!e.plat || e.plat.removed) { e.y -= 90 * dt; if (e.y < camera.top - 60) e.dead = true; return; }
            const tx = e.plat.x + Math.min(e.plat.width - e.w, Math.max(0, e.homeOff || 0)), ty = e.plat.y - e.h;
            const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy);
            if (d < 3) { e.x = tx; e.y = ty; setState(e, "perch"); e.grounded = true; }
            else { const v = Math.min(d / dt, 110 * enemyMul(e)); e.x += dx / d * v * dt; e.y += dy / d * v * dt; e.facing = Math.sign(dx) || e.facing; }
        }
    },
    stomp(e) { return e.state === "perch" ? "kill" : "bounce"; },
    touch() {},                                              // ne ozljeduje - samo gura dok se obrusava
    draw(e, sx, sy) { drawHarpy(e, sx, sy); },
    tele(e, sx, sy) { if (e.state === "aim") { drawAlert(sx + 6, sy - 3); dottedLine(sx + 6, sy + 6, sx + 6 - e.side * 70, sy + 6, "#e8d8f0", 4); } }
};

// ----- Vjetric: nevidljivi nalet vjetra preko cijele sirine; prije naleta se vidi kovitlac -----
EN.breeze = {
    biome: 3, place: "air", debris: ["#ffffff", "#bfe4ff", "#e8f4ff"], dieSound: "poof",
    init(e) { e.w = 8; e.h = 8; e.state = "calm"; e.st = Math.random() * 2; e.dir = Math.random() < 0.5 ? -1 : 1; e.intang = true; e.baseX = e.x; e.band = 70; },
    inBand(e) { const c = pCy(); return Math.abs(c - eCy(e)) < e.band / 2; },
    update(e, dt) {
        e.x = e.baseX + Math.sin(e.t * 0.7) * 20;
        const inside = EN.breeze.inBand(e);
        if (e.state === "calm") {
            e.intang = true;
            if (e.st > 2.4) { setState(e, "warn"); e.dir = Math.random() < 0.5 ? -1 : 1; if (inside) Sound.play("whistle"); }
        } else if (e.state === "warn") {
            e.intang = false;
            if (Math.random() < 0.5) spawn(e.dir > 0 ? INNER_L + 4 : INNER_R - 4, eCy(e) + (Math.random() - 0.5) * e.band, 1, { col: ["#7cc05e", "#bfe4ff", "#ffffff"], speed: 40, angle: e.dir > 0 ? 0 : Math.PI, spread: 0.6, life: 0.9 });
            if (e.st > warnT(e, 0.9)) { setState(e, "gust"); if (inside) Sound.play("gust"); }
        } else if (e.state === "gust") {
            e.intang = false;
            if (inside) player.windX = e.dir * 125 * enemyMul(e);     // vjetar gura neovisno o trcanju

            if (Math.random() < 0.6) particles.push({ x: e.dir > 0 ? INNER_L : INNER_R, y: eCy(e) + (Math.random() - 0.5) * e.band, vx: e.dir * 240, vy: 0, life: 1.2, max: 1.2, grav: 0, size: 1, len: 8, col: "rgba(255,255,255,0.7)" });
            if (e.st > 1.2) setState(e, "calm");
        }
    },
    stomp: () => "kill",
    touch() {},
    draw(e, sx, sy) {
        if (e.state === "calm") return;                     // nevidljiv dok miruje
        const a = e.state === "warn" ? Math.min(1, e.st * 2) : 1;
        g.globalAlpha = a;
        for (let i = 0; i < 14; i++) {                        // kovitlac
            const ang = time * 9 * e.dir + i * 0.7, r = 1 + i * 0.32;
            P(g, Math.round(sx + 4 + Math.cos(ang) * r), Math.round(sy + 4 + Math.sin(ang) * r), i < 5 ? "#ffffff" : ec(e, "#bfe4ff", "#ff9ab0"));
        }
        g.globalAlpha = 1;
    },
    tele(e, sx, sy) {
        if (e.state !== "warn") return;
        drawAlert(sx + 4, sy - 2);
        const ay = sy + 4, ax = e.dir > 0 ? OX + INNER_L + 6 : OX + INNER_R - 6;   // strelice smjera vjetra
        for (let k = 0; k < 3; k++) {
            const x = ax + e.dir * (k * 5 + Math.floor(time * 20) % 5);
            P(g, x, ay - 2, "#ffffff"); P(g, x + e.dir, ay - 1, "#ffffff"); P(g, x + e.dir * 2, ay, "#ffffff"); P(g, x + e.dir, ay + 1, "#ffffff"); P(g, x, ay + 2, "#ffffff");
        }
    }
};

// =====================================================================
// BIOM 5: SVEMIR (niska gravitacija)
// =====================================================================

// ----- Meteorit: pada dijagonalno uz nisan na meti; zgazi ga u letu (razbije se i baci te uvis) -----
EN.meteor = {
    biome: 4, place: "none", debris: ["#8a6a5a", "#ffb040", "#5a4a44"], dieSound: "explode",
    init(e) {
        e.w = 10; e.h = 10; e.state = "warn"; e.intang = true;
        e.dir = e.tx < (INNER_L + INNER_R) / 2 ? 1 : -1;
        e.x = e.tx - e.dir * 150 - 5; e.y = e.ty - 230 - 5;
        e.sx0 = e.x + 5; e.sy0 = e.y + 5;
    },
    update(e, dt) {
        if (e.state === "warn") {
            if (e.st > warnT(e, 1.0)) {
                const dx = e.tx - (e.x + 5), dy = e.ty - (e.y + 5), d = Math.hypot(dx, dy) || 1, sp = 200 * enemyMul(e);
                e.vx = dx / d * sp; e.vy = dy / d * sp;
                setState(e, "fall"); e.intang = false; Sound.play("meteor");
            }
        } else if (e.state === "fall") {
            e.x += e.vx * dt; e.y += e.vy * dt;
            if (Math.random() < 0.8) spawn(e.x + 5, e.y + 5, 1, { col: ["#ffb040", "#ff6a1a", "#ffd27a"], speed: 20, life: 0.35 });
            if (e.y + 5 >= e.ty) meteorImpact(e);
        }
    },
    stomp(e) { e.bigBounce = true; return "kill"; },
    touch(e) { hurtPlayer(1, eCx(e)); meteorImpact(e); },
    draw(e, sx, sy) {
        if (e.state !== "fall") return;
        glowsDraw(GLOW_LAVA, sx + 5, sy + 5, 0.6);
        disc(sx + 5, sy + 5, 5, ec(e, "#6a5048", "#6a1a2a"));
        disc(sx + 4, sy + 4, 3, ec(e, "#8a6a5a", "#a83040"));
        P(g, sx + 6, sy + 6, "#3a2a24"); P(g, sx + 3, sy + 3, "#b8a090");
    },
    tele(e, sx, sy) {
        if (e.state !== "warn") return;
        const tx = OX + Math.round(e.tx), ty = Math.round(e.ty) - Math.round(camera.top);
        dottedLine(OX + e.sx0, e.sy0 - Math.round(camera.top), tx, ty, "#ff6a4a", 5);
        const r = 6 - Math.round(e.st * 3);                  // nisan koji se steze
        const col = Math.floor(time * 10) % 2 ? "#ff3a2a" : "#ffd23a";
        R(g, tx - r, ty - 1, 3, 1, col); R(g, tx + r - 2, ty - 1, 3, 1, col);
        R(g, tx - 1, ty - r - 1, 1, 3, col); P(g, tx, ty - 1, col);
        drawAlert(tx, ty - 4);
    }
};

function meteorImpact(e) {
    if (e.dead) return;
    e.dead = true;
    const cx = e.tx, cy = e.ty;
    spawn(cx, cy, 18, { col: ["#ffb040", "#ff6a1a", "#8a6a5a", "#ffffff"], speed: 90, spread: 3.2, life: 0.6, grav: 250, size: 2 });
    Sound.play("explode");
    shakeScreen(0.25);
    if (Math.hypot(pCx() - cx, pCy() - cy) < 16) hurtPlayer(1, cx);
    const p = e.plat;                                        // krater: pogodena platforma se urusi
    if (p && !p.removed && p.type !== "floor" && p.type !== "shopfloor" && p.type !== "arenafloor" && !p.arenaLedge) {
        p.cratered = true;
        if (p.crumbleTimer === null || p.crumbleTimer === undefined) p.crumbleTimer = 0.55;
        p.type = "crumbling";
    }
}

// ---- generator meteora: u svemiru povremeno gadja platformu blizu igraca ----
function spawnMeteor(target, opts) {
    const tx = Math.max(target.x + 6, Math.min(target.x + target.width - 6, pCx() + (Math.random() - 0.5) * 50));
    return makeEnemy("meteor", 0, 0, Object.assign({ tx, ty: target.y, plat: target }, opts || {}));
}
function updateMeteorDirector(dt) {
    if (!run || boss) return;
    const z = zoneAtWorldY(player.y);
    if (zoneBiome(z).key !== "space") { run.meteorT = 2.5; return; }
    const loop = zoneLoop(z);
    run.meteorT = (run.meteorT === undefined ? 2.5 : run.meteorT) - dt;
    if (run.meteorT > 0) return;
    run.meteorT = Math.max(1.6, 3.6 - 0.4 * loop) + Math.random() * 1.5;
    const cands = platforms.filter(p => !p.removed && !p.sealed && p.y > camera.top + 50 && p.y < camera.top + VH - 10 && p.type !== "shopfloor" && p.type !== "arenafloor");
    if (!cands.length) return;
    cands.sort((a, b) => Math.abs(a.y - player.y) - Math.abs(b.y - player.y));
    spawnMeteor(cands[Math.floor(Math.random() * Math.min(3, cands.length))], { loop, elite: loop > 0 && Math.random() < 0.3 });
}

// ----- Vanzemaljski dron: nisani laserom (crvena linija), pa puca; ubija se stompom -----
EN.drone = {
    biome: 4, place: "air", debris: ["#8a90a8", "#3ad0ff", "#ff4a4a"], dieSound: "explode",
    init(e) { e.w = 14; e.h = 8; e.state = "patrol"; e.baseX = e.x; e.baseY = e.y; e.cool = 1.2; },
    update(e, dt) {
        if (e.state === "patrol") {
            e.x = Math.max(INNER_L, Math.min(INNER_R - e.w, e.baseX + Math.sin(e.t * 0.8) * 30));
            e.y = e.baseY + Math.sin(e.t * 2) * 3;
            if (e.cool <= 0 && Math.hypot(pCx() - eCx(e), pCy() - eCy(e)) < 150) { setState(e, "aim"); Sound.play("charge"); }
        } else if (e.state === "aim") {
            e.ax = pCx(); e.ay = pCy();
            if (e.st > warnT(e, 0.9)) setState(e, "lock");
        } else if (e.state === "lock") {
            if (e.st > 0.22) {
                const x0 = eCx(e), y0 = e.y + e.h, dx = e.ax - x0, dy = e.ay - y0, d = Math.hypot(dx, dy) || 1;
                e.ux = dx / d; e.uy = dy / d;
                let L = 260;
                if (e.ux < 0) L = Math.min(L, (x0 - INNER_L) / -e.ux);
                if (e.ux > 0) L = Math.min(L, (INNER_R - x0) / e.ux);
                e.beamL = L;
                setState(e, "fire"); Sound.play("laser");
            }
        } else if (e.state === "fire") {
            const x0 = eCx(e), y0 = e.y + e.h;
            const t = Math.max(0, Math.min(e.beamL, (pCx() - x0) * e.ux + (pCy() - y0) * e.uy));
            const px = x0 + e.ux * t, py = y0 + e.uy * t;
            if (Math.hypot(pCx() - px, pCy() - py) < 6) hurtPlayer(1, x0);
            if (e.st > 0.28) { setState(e, "patrol"); e.cool = 2.0; e.baseX = e.x; e.t = 0; }
        }
    },
    stomp: () => "kill",
    draw(e, sx, sy) {
        R(g, sx + 4, sy, 6, 3, "rgba(150,230,255,0.8)"); P(g, sx + 5, sy, "#ffffff");
        R(g, sx, sy + 3, 14, 3, ec(e, "#8a90a8", "#a83a4a")); R(g, sx + 1, sy + 3, 12, 1, ec(e, "#c8ccd8", "#ff8a9a"));
        R(g, sx + 2, sy + 6, 10, 2, ec(e, "#4a5068", "#5a1a2a"));
        const lit = Math.floor(time * 6) % 3;
        for (let k = 0; k < 3; k++) P(g, sx + 3 + k * 4, sy + 4, k === lit ? "#4affa0" : "#2a6a4a");
        const aiming = e.state === "aim" || e.state === "lock" || e.state === "fire";
        P(g, sx + 7, sy + 7, aiming ? "#ff2a2a" : "#3a1a1a");
        if (aiming) glowsDraw(GLOW_PINK, sx + 7, sy + 7, 0.3);
    },
    tele(e, sx, sy) {
        const x0 = sx + 7, y0 = sy + e.h;
        const camY = Math.round(camera.top);
        if (e.state === "aim") { drawAlert(x0, sy - 2); dottedLine(x0, y0, OX + e.ax, e.ay - camY, "#ff4a4a", 3); }
        else if (e.state === "lock") { if (Math.floor(time * 20) % 2) line(g, x0, y0, OX + Math.round(e.ax), Math.round(e.ay) - camY, "#ff8a8a"); }
        else if (e.state === "fire") {
            const x1 = Math.round(x0 + e.ux * e.beamL), y1 = Math.round(y0 + e.uy * e.beamL);
            line(g, x0 - 1, y0, x1 - 1, y1, "#ff2a4a"); line(g, x0, y0, x1, y1, "#ffffff"); line(g, x0 + 1, y0, x1 + 1, y1, "#ff2a4a");
            glowsDraw(GLOW_PINK, x1, y1, 0.7);
        }
    }
};

// ----- Crna rupica: privlaci; dodir sredista ozljeduje; unistava se BOOST super skokom kroz nju -----
EN.blackhole = {
    biome: 4, place: "air", debris: ["#2a0a3a", "#8a3ad0", "#ffffff"], dieSound: "implode",
    init(e) { e.w = 12; e.h = 12; e.state = "calm"; e.st = Math.random() * 1.5; e.intang = true; },
    update(e, dt) {
        const cx = eCx(e), cy = eCy(e), dx = cx - pCx(), dy = cy - pCy(), d = Math.hypot(dx, dy) || 1;
        const RAD = 95;
        let pull = 150;
        if (e.state === "calm") { if (e.st > 2.2) { setState(e, "warn"); if (d < 140) Sound.play("hum"); } }
        else if (e.state === "warn") { if (e.st > warnT(e, 0.85)) setState(e, "pull"); }
        else if (e.state === "pull") { pull = 430 * enemyMul(e); if (e.st > 1.4) setState(e, "calm"); }
        if (d < RAD && !player.hook) {
            const f = pull * (1 - d / RAD) + (e.state === "pull" ? 60 : 0);
            player.x += dx / d * f * 0.35 * dt;                      // privlacenje izravno pomice ninju
            player.vy += dy / d * f * dt * 0.8;
        }
        if (d < 11) {
            if (player.boostTrail > 0 || player.boostReady) {   // BOOST energija je urusi
                spawn(cx, cy, 24, { col: ["#ffffff", "#b46cf0", "#5ef09a"], speed: 90, spread: 6.3, life: 0.7 });
                killEnemy(e, "implode");
                shakeScreen(0.3);
                return;
            }
            if (hurtPlayer(1, cx)) { player.vy = -300; player.vx = -Math.sign(dx || 1) * 200; }
        }
    },
    stomp: () => "pass",
    draw(e, sx, sy) {
        const cx = sx + 6, cy = sy + 6;
        const spin = time * (e.state === "pull" ? 7 : 3);
        for (let arm = 0; arm < 3; arm++) {                   // spiralni krakovi
            for (let i = 0; i < 16; i++) {
                const a = spin + arm * 2.09 + i * 0.32, r = 2 + i * 0.75;
                P(g, Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), i < 6 ? ec(e, "#b46cf0", "#ff5a7a") : ec(e, "#5a2a8a", "#8a1a3a"));
            }
        }
        disc(cx, cy, 3, "#000000");
        P(g, cx - 1, cy - 4, "#ffffff");
        if (e.state === "warn") {                             // prstenovi koji se stezu prema sredistu
            const r = Math.round(20 - (e.st * 20) % 16);
            for (let a = 0; a < Math.PI * 2; a += 0.25) P(g, Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), "#d8a8ff");
        }
        glowsDraw(GLOW_PURPLE, cx, cy, e.state === "pull" ? 0.8 : 0.45);
    },
    tele(e, sx, sy) { if (e.state === "warn") drawAlert(sx + 6, sy - 6); }
};

// =====================================================================
// RASPORED CUDOVISTA PO PLATFORMAMA
// =====================================================================
const BIOME_POOLS = [["guard", "bat", "armor"], ["skeleton", "ghost", "spider"], ["magmlet", "firespirit", "geyser"], ["thunder", "harpy", "breeze"], ["drone", "blackhole", "drone"]];

function placeEnemy(type, plat, opts) {
    const def = EN[type];
    if (def.place === "ground") {
        if (plat.type !== "normal" || plat.width < (def.minW || 48)) return null;
        const e = makeEnemy(type, plat.x, plat.y, opts);
        e.x = plat.x + plat.width / 2 - e.w / 2 + (Math.random() - 0.5) * (plat.width - e.w - 8);
        e.y = plat.y - e.h; e.plat = plat; e.grounded = true;
        return e;
    }
    if (def.place === "under") {
        if (plat.type === "moving" || plat.type === "bouncy" || plat.width < 40) return null;
        return makeEnemy(type, plat.x + 8 + Math.random() * (plat.width - 24), plat.y + 16, opts);
    }
    if (def.place === "air") {
        const side = Math.random() < 0.5;
        const x = type === "blackhole" ? (side ? INNER_L + 24 + Math.random() * 50 : INNER_R - 84 + Math.random() * 50)
                                       : INNER_L + 20 + Math.random() * (INNER_R - INNER_L - 60);
        return makeEnemy(type, x, plat.y - 34 - Math.random() * 10, opts);
    }
    return null;
}

// poziva se iz generateRow za svaku obicnu platformu
function spawnForRow(plat, zone, rowsIntoBiome) {
    if (rowsIntoBiome < 5 || plat.row < 12) return;
    const biome = zone % 5, loop = Math.floor(zone / 5);
    const nearby = enemies.filter(e => !e.dead && Math.abs(e.y - plat.y) < 360).length;
    if (nearby >= 4 + loop) return;
    const chance = Math.min(0.55, 0.2 + 0.12 * Math.min(1, rowsIntoBiome / 90) + 0.06 * loop + 0.025 * biome);
    if (Math.random() > chance) return;
    const pool = [];
    BIOME_POOLS[biome].forEach(t => pool.push({ t, elite: loop > 0 && Math.random() < 0.25 + 0.15 * loop, w: 3 }));
    for (let b = 0; b < 5; b++) {                            // elitne verzije cudovista iz ranijih bioma
        if (b === biome || (loop === 0 && b > biome)) continue;
        BIOME_POOLS[b].forEach(t => pool.push({ t, elite: true, w: 0.5 }));
    }
    for (let attempt = 0; attempt < 4; attempt++) {
        let r = Math.random() * pool.reduce((s, o) => s + o.w, 0);
        let choice = pool[0];
        for (const o of pool) { r -= o.w; if (r <= 0) { choice = o; break; } }
        if (placeEnemy(choice.t, plat, { elite: choice.elite, loop })) return;
    }
}

// =====================================================================
// GLAVNA PETLJA CUDOVISTA
// =====================================================================
function updateEnemies(dt) {
    for (let i = 0, n = enemies.length; i < n; i++) {
        const e = enemies[i];
        if (e.dead) continue;
        e.t += dt; e.st += dt;
        if (e.cool > 0) e.cool -= dt;
        if (e.flash > 0) e.flash -= dt;
        if (e.stompCd > 0) e.stompCd -= dt;
        if (e.plat && e.grounded) {
            if (e.plat.removed) { e.grounded = false; e.falling = true; e.plat = null; e.vy = 0; }
            else { e.x += e.plat.dx || 0; e.y = e.plat.y - e.h; }
        }
        if (e.falling) {
            if (enemyFall(e, dt, 900)) e.falling = false;
            if (e.y > camera.top + VH + 60) e.dead = true;
            continue;
        }
        if (e.frozen > 0) { e.frozen -= dt; enemyContact(e); continue; }   // Divlja magija: led
        EN[e.type].update(e, dt);
        if (!e.dead) enemyContact(e);
        if (e.bigBounce && e.dead) { player.vy = Math.min(player.vy, -440); e.bigBounce = false; }
        if (e.elite && !e.dead && Math.random() < 0.05) spawn(eCx(e), e.y, 1, { col: ["#ffd24a", "#ff3a5a"], speed: 15, life: 0.5 });
    }
    updateFoeShots(dt);
    updateMeteorDirector(dt);
    const lim = camera.top + VH + 220;
    enemies = enemies.filter(e => !e.dead && e.y < lim);
}

// pass 0 = tijela (iza igraca), pass 1 = upozorenja i projektili (iznad svega)
// sloj za cudovista koja upravo napadaju: nacrtaju se u njega, pa se oko njih doda crveni obrub
let dangerLayer = null, dangerTint = null;
function drawEnemies(camY, pass) {
    const attackers = [];
    for (const e of enemies) {
        if (e.dead) continue;
        const sx = OX + Math.round(e.x), sy = Math.round(e.y) - camY;
        if (e.type !== "meteor" && (sy < -150 || sy > VH + 40)) continue;
        const def = EN[e.type];
        if (pass === 0) {
            if (def.under) def.under(e, sx, sy);               // npr. paukova nit (bez obruba)
            if (isAttacking(e)) { attackers.push([e, sx, sy]); continue; }
            drawEnemyBody(e, def, sx, sy);
        } else if (def.tele) def.tele(e, sx, sy);
    }
    if (attackers.length) drawAttackers(attackers);
    if (pass === 1) drawFoeShots(camY);
}
function drawEnemyBody(e, def, sx, sy) {
    def.draw(e, sx, sy);
    if (e.frozen > 0) drawFrozen(e, sx, sy);
    if (e.elite && e.type !== "ghost" && e.type !== "spider" && e.type !== "breeze") drawCrown(sx + e.w / 2, sy - 1);
}
function drawAttackers(list) {
    if (!dangerLayer || dangerLayer.c.width !== VW || dangerLayer.c.height !== VH) {
        dangerLayer = makeCanvas(VW, VH);
        dangerTint = makeCanvas(VW, VH);
    }
    const L = dangerLayer.g, T = dangerTint.g;
    L.clearRect(0, 0, VW, VH);
    const main = g;
    g = L;
    try { list.forEach(([e, sx, sy]) => drawEnemyBody(e, EN[e.type], sx, sy)); }
    finally { g = main; }
    // crvena silueta (pulsira) pomaknuta za 1 px u 4 smjera = obrub
    T.globalCompositeOperation = "copy";
    T.drawImage(dangerLayer.c, 0, 0);
    T.globalCompositeOperation = "source-in";
    T.fillStyle = Math.floor(time * 8) % 2 ? "#ff2a2a" : "#ff8a4a";
    T.fillRect(0, 0, VW, VH);
    T.globalCompositeOperation = "source-over";
    g.drawImage(dangerTint.c, 1, 0); g.drawImage(dangerTint.c, -1, 0);
    g.drawImage(dangerTint.c, 0, 1); g.drawImage(dangerTint.c, 0, -1);
    g.drawImage(dangerLayer.c, 0, 0);
}

// ----- upozorenje za cudovista koja jos nisu na ekranu -----
// Mali "!" na rubu ekrana pokazuje odakle cudoviste dolazi (iznad ekrana ili sa strane).
const OFFSCREEN_WARN = 90;               // koliko px izvan ekrana se cudoviste vec najavljuje
function drawOffscreenWarnings(camY) {
    if (!run || state !== "playing") return;
    for (const e of enemies) {
        if (e.dead || e.type === "meteor") continue;             // meteor ima svoj nisan
        const cx = eCx(e), bottom = e.y + e.h, sxc = OX + cx;
        let ax, ay, dir;                                         // dir: "up" | "left" | "right"
        if (bottom < camY && bottom > camY - OFFSCREEN_WARN) {
            ax = Math.max(OX + INNER_L + 4, Math.min(OX + INNER_R - 4, sxc)); ay = 2; dir = "up";
        } else if (e.y - camY > 0 && e.y - camY < VH && sxc < 0 && sxc > -OFFSCREEN_WARN) {
            ax = 3; ay = Math.round(e.y - camY); dir = "left";
        } else if (e.y - camY > 0 && e.y - camY < VH && sxc > VW && sxc < VW + OFFSCREEN_WARN) {
            ax = VW - 4; ay = Math.round(e.y - camY); dir = "right";
        } else continue;
        // sto je blize, to jace svijetli
        const dist = dir === "up" ? camY - bottom : (dir === "left" ? -sxc : sxc - VW);
        g.globalAlpha = 0.6 + 0.4 * (1 - dist / OFFSCREEN_WARN);
        const col = isAttacking(e) || Math.floor(time * 6) % 2 ? "#ff3a2a" : "#ffd23a";
        const x = Math.round(ax);
        if (dir === "up") {
            // strelica prema gore + "!" ispod nje
            R(g, x - 3, ay - 1, 7, 13, "rgba(20,6,6,0.55)");          // tamna podloga da se vidi na svakoj pozadini
            P(g, x, ay, col); R(g, x - 1, ay + 1, 3, 1, col); R(g, x - 2, ay + 2, 5, 1, col);
            R(g, x, ay + 4, 1, 4, col); P(g, x, ay + 9, col);
        } else {
            const s = dir === "left" ? 1 : -1;                    // strelica prema rubu ekrana
            P(g, x - s, ay, col); R(g, x, ay - 1, 1, 3, col);
            R(g, x + s * 3, ay - 4, 1, 5, col); P(g, x + s * 3, ay + 2, col);
        }
        g.globalAlpha = 1;
    }
}
