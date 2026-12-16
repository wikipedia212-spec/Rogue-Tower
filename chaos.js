// ===== Rogue Tower - KAOS MOCI =====
// Jake, ali tesko kontrolirane moci. Igrac ih BIRA kod trgovca (besplatno, jedna po trgovcu,
// ili nijedna) - nikad nisu prisilne. Nasumicni efekti uvijek imaju upozorenje prije aktivacije.
// Smisljene su da se kombiniraju (npr. eksplozivni stomp + rikoset + sjena koja ponavlja eksplozije).

const CHAOS_CATS = {
    move:  { name: "Movement",    color: "#5ad8ff" },
    boom:  { name: "Explosions",  color: "#ff8a3a" },
    rand:  { name: "Randomness",  color: "#c46bff" },
    clone: { name: "Companions",  color: "#7dffb4" },
    cost:  { name: "With a price", color: "#ff4a5a" }
};
const CHAOS = {
    ricochet:  { cat: "move",  name: "Ricochet",        desc: "Walls throw you back much harder - you fly from side to side." },
    rocket:    { cat: "move",  name: "Rocket Boots",    desc: "Hold E to fly up. You can't steer while flying. Refuels on the ground." },
    rubber:    { cat: "move",  name: "Rubber Body",     desc: "You bounce off everything: floors, monsters and the ceiling." },
    overdash:  { cat: "move",  name: "Overdash",        desc: "SHIFT: a dash 3x longer that can't be stopped - it bounces off walls." },
    boomstomp: { cat: "boom",  name: "Explosive Stomp", desc: "Every stomp explodes and launches you even higher." },
    chain:     { cat: "boom",  name: "Chain Lightning", desc: "A defeated monster fires lightning at the nearest one." },
    bombs:     { cat: "boom",  name: "Pocket Bombs",    desc: "Every jump drops a bomb that blows up a second later. The blast throws you too." },
    firetrail: { cat: "boom",  name: "Fire Trail",      desc: "You leave fire behind you. It burns monsters and crumbling platforms." },
    dice:      { cat: "rand",  name: "Dice of Fate",    desc: "Every 10 s a random effect for 4 s: double speed, reversed controls, giant jump or invisibility. A rolling dice warns you first." },
    wild:      { cat: "rand",  name: "Wild Magic",      desc: "Every throw gets a random element: fire explodes, ice freezes, lightning jumps on." },
    teleport:  { cat: "rand",  name: "Blink Jump",      desc: "Now and then (purple sparkles warn you) a jump blinks you onto a platform above. The blink blasts nearby monsters and shields you for a moment." },
    shadow:    { cat: "clone", name: "Shadow",          desc: "A shadow clone repeats your moves half a second later - stomp explosions too." },
    spirit:    { cat: "clone", name: "Angry Spirit",    desc: "A furious spirit attacks every monster - but sometimes shoves you (it turns red first)." },
    swarm:     { cat: "clone", name: "Swarm",           desc: "Every defeated monster becomes a little ally wisp for a few seconds." },
    berserk:   { cat: "cost",  name: "Berserk",         desc: "The fewer hearts you have, the faster you run and throw." },
    glass:     { cat: "cost",  name: "Glass Bones",     desc: "You deal double damage - but you only ever have 1 heart." },
    greed:     { cat: "cost",  name: "Greed",           desc: "Every point makes you faster - but also speeds up the whole game." }
};
const CHAOS_ORDER = Object.keys(CHAOS);

function hasChaos(k) { return !!(run && run.chaos && run.chaos[k]); }

// stanje kaosa tijekom jednog uspona
let CX = null;
function resetChaos() {
    CX = {
        bombs: [], fires: [], bolts: [], zaps: [], wisps: [], booms: [], hist: [],
        spirit: null, dice: { t: 0, phase: "idle", eff: null, et: 0, tick: 0 },
        fuel: 1, rocket: false, rocketVx: 0, rocketSnd: 0,
        nextTele: false, fireDist: 0, greed: 0
    };
}
resetChaos();

// uzimanje kaos moci kod trgovca
function takeChaos(k) {
    if (!CHAOS[k] || hasChaos(k)) return;
    run.chaos[k] = true;
    if (k === "glass") { player.maxHp = 1; player.hp = 1; updateHearts(); }
    if (k === "spirit") CX.spirit = { x: pCx(), y: pCy() - 16, state: "orbit", t: 0, a: 0 };
    updateRelicHud();
    refreshPowerButtons();
    Sound.play("chaosTake");
}

// ----- modifikatori koje koristi game.js -----
function chaosSpeedMul() {
    if (!run || !run.chaos) return 1;
    let m = 1;
    if (hasChaos("berserk")) m *= 1 + 0.15 * Math.max(0, player.maxHp - player.hp);
    if (hasChaos("greed")) m *= 1 + Math.min(0.6, CX.greed * 0.01);
    if (CX.dice.eff === "fast") m *= 1.8;
    return m;
}
function chaosJumpMul() { return CX && CX.dice.eff === "giant" ? 1.45 : 1; }
function chaosDir(dir) { return CX && CX.dice.eff === "reverse" ? -dir : dir; }
function chaosTimeScale() { return hasChaos("greed") ? 1 + Math.min(0.45, CX.greed * 0.005) : 1; }
function chaosThrowCdMul() { return hasChaos("berserk") ? 1 / (1 + 0.3 * Math.max(0, player.maxHp - player.hp)) : 1; }
function chaosDmg() { return hasChaos("glass") ? 2 : 1; }
function chaosPlayerAlpha() { return CX && CX.dice.eff === "invisible" ? 0.1 + 0.06 * Math.sin(time * 12) : 1; }
function chaosOnPoints(n) { if (hasChaos("greed")) CX.greed += n; }

// ----- eksplozija (eksplozivni stomp, bombe, vatrena magija) -----
// pushPlayer: koliko jako baci igraca ako je blizu (bombe), 0 = ne dira ga
function chaosExplode(x, y, r, pushPlayer) {
    CX.booms.push({ x, y, r, t: 0 });
    Sound.play("chaosBoom");
    shakeScreen(0.2);
    spawn(x, y, 16, { col: ["#ffd27a", "#ff8a3a", "#ff4a2a", "#ffffff"], speed: 110, spread: 6.3, life: 0.45 });
    spawn(x, y, 8, { col: ["#5a5048", "#3a3430"], speed: 40, spread: 6.3, life: 0.8, grav: -30, size: 2 });
    enemies.forEach(e => {
        if (e.dead || e.intang) return;
        const hb = EN[e.type].box ? EN[e.type].box(e) : e;
        if (hb && Math.hypot(hb.x + hb.w / 2 - x, hb.y + hb.h / 2 - y) < r + Math.max(hb.w, hb.h) / 2) weaponHit(e, hb);
    });
    if (boss && !boss.dying) {
        const def = BOSS_DEFS[boss.type], hb = def.box(boss);
        if (hb && Math.hypot(hb.x + hb.w / 2 - x, hb.y + hb.h / 2 - y) < r + Math.max(hb.w, hb.h) / 2 && def.vulnerable(boss) && boss.inv <= 0) hitBoss(boss);
    }
    if (pushPlayer) {
        const dx = pCx() - x, dy = pCy() - y, d = Math.hypot(dx, dy);
        if (d < r + 14) {
            const k = 1 - d / (r + 14);
            player.vy = Math.min(player.vy, -(pushPlayer * (0.5 + k)));
            player.vx += (Math.sign(dx) || player.facing) * 160 * k;
            player.onGround = false; player.standingPlatform = null;
        }
    }
}

// ----- Rikoset: udarac u zid te baci jace -----
function chaosWallBounce(side, impact) {
    if (!hasChaos("ricochet")) return;
    player.vx = -side * Math.max(impact * 1.3, 240);
    player.vy = Math.min(player.vy, 0) - 70;
    spawn(side < 0 ? INNER_L : INNER_R, player.y + PLAYER_H / 2, 8, { col: ["#5ad8ff", "#ffffff"], speed: 70, angle: side < 0 ? 0 : Math.PI, spread: 1.2, life: 0.35 });
    Sound.play("boing");
}

// ----- Gumeni lik: odskok od poda, cudovista i stropa -----
function chaosRubberLand(fallSpeed) {
    if (!hasChaos("rubber") || fallSpeed < 150) return false;
    player.vy = -fallSpeed * 0.72;
    player.onGround = false;
    player.standingPlatform = null;
    Sound.play("boing");
    spawn(pCx(), player.y + PLAYER_H, 6, { col: ["#ff8ad8", "#ffd0f0"], speed: 40, spread: 2.4, life: 0.3 });
    return true;
}
function chaosRubberCeiling() {           // zapecaceni most iznad arene: jak odskok prema dolje
    if (!hasChaos("rubber")) return;
    player.vy = 260;
    Sound.play("boing");
}
function chaosKnockMul() { return hasChaos("rubber") ? 2.2 : 1; }

// ----- Eksplozivni stomp -----
function chaosStomp(top) {
    if (!hasChaos("boomstomp")) return;
    chaosExplode(pCx(), top + 4, 32, 0);
    player.vy -= 170;
    CX.pendingBoom = true;
}

// ----- skokovi: bombe i teleport -----
function chaosOnJump() {
    if (hasChaos("bombs")) {
        CX.bombs.push({ x: pCx(), y: player.y + PLAYER_H - 4, t: 1.0 });
        Sound.play("bombDrop");
    }
}
// vraca true ako je skok zamijenjen teleportom
const TELE_CHANCE = 0.12;                        // rijetko - i uvijek najavljeno iskricama
function chaosTeleportJump() {
    if (!hasChaos("teleport")) return false;
    const go = CX.nextTele;
    CX.nextTele = Math.random() < TELE_CHANCE;    // sljedeci skok - unaprijed odluceno, iskrice upozoravaju
    if (!go) return false;
    blinkBlast(pCx(), pCy());                     // udarni val na mjestu odlaska
    // cilj: najbliza platforma 1-2 reda iznad (nikad preko zapecacenog mosta ili iznad arene u borbi)
    const feet = player.y + PLAYER_H, a = run.activeArena;
    let best = null, bd = 1e9;
    platforms.forEach(p => {
        if (p.removed || p.sealed || p.type === "floor") return;
        const up = feet - p.y;
        if (up < 36 || up > 150) return;
        if (a && p.y < a.ceilY) return;
        const cx = Math.max(p.x + 2, Math.min(p.x + p.width - PLAYER_W - 2, player.x));
        const d = up + Math.abs(cx - player.x) * 0.5;
        if (d < bd) { bd = d; best = { p, x: cx }; }
    });
    if (best) {
        player.x = best.x; player.y = best.p.y - PLAYER_H; player.vy = 0;
        player.onGround = true; player.standingPlatform = best.p; player.coyote = COYOTE;
    } else {
        player.y -= 60; player.vy = -260;                       // nema platforme: barem jak skok gore
        player.onGround = false; player.standingPlatform = null; player.coyote = 0;
    }
    player.prevY = player.y;
    player.invuln = Math.max(player.invuln, 0.7);              // kratka zastita nakon bljeska
    blinkBlast(pCx(), pCy());                     // udarni val na mjestu dolaska
    Sound.play("blink");
    return true;
}

// ljubicasti udarni val teleporta: pogodi cudovista u blizini
function blinkBlast(x, y) {
    CX.booms.push({ x, y, r: 26, t: 0, cols: ["#c46bff", "#f0d0ff"] });
    spawn(x, y, 14, { col: ["#c46bff", "#f0d0ff", "#ffffff"], speed: 70, spread: 6.3, life: 0.4 });
    enemies.forEach(e => {
        if (e.dead || e.intang) return;
        const hb = EN[e.type].box ? EN[e.type].box(e) : e;
        if (hb && Math.hypot(hb.x + hb.w / 2 - x, hb.y + hb.h / 2 - y) < 26 + Math.max(hb.w, hb.h) / 2) weaponHit(e, hb);
    });
}

// ----- Raketne cizme -----
function chaosRocket(dt, hooking) {
    if (!hasChaos("rocket")) return false;
    if (player.onGround) CX.fuel = Math.min(1, CX.fuel + dt * 1.1);
    const want = keys.rocket && CX.fuel > 0 && !hooking;
    if (want && !CX.rocket) { CX.rocket = true; CX.rocketVx = player.vx; Sound.play("rocketStart"); }
    if (!want) CX.rocket = false;
    if (!CX.rocket) return false;
    if (player.touchWall !== 0) CX.rocketVx = player.vx;       // zid (ili rikoset) mijenja smjer leta
    player.vx = CX.rocketVx;                                    // ne mozes skretati
    player.vy = Math.max(-250, player.vy - 1700 * dt);
    player.onGround = false; player.standingPlatform = null;
    CX.fuel = Math.max(0, CX.fuel - dt / 1.3);
    CX.rocketSnd -= dt;
    if (CX.rocketSnd <= 0) { Sound.play("rocket"); CX.rocketSnd = 0.12; }
    spawn(pCx(), player.y + PLAYER_H, 2, { col: ["#ffd27a", "#ff8a3a", "#ffffff", "#7a7a80"], speed: 70, angle: Math.PI / 2, spread: 0.5, life: 0.3 });
    return true;
}

// ----- poziva se kad je cudoviste ubijeno -----
function chaosOnKill(e) {
    if (!CX) return;
    if (hasChaos("chain") && (e._chain || 0) < 5) chainZap(eCx(e), eCy(e), e._chain || 0, e);
    if (hasChaos("swarm") && CX.wisps.length < 6) CX.wisps.push({ x: eCx(e), y: eCy(e), t: 6, a: Math.random() * 6 });
}
function nearestEnemy(x, y, maxD, except) {
    let best = null, bd = maxD;
    enemies.forEach(o => {
        if (o.dead || o.intang || o === except) return;
        const d = Math.hypot(eCx(o) - x, eCy(o) - y);
        if (d < bd) { bd = d; best = o; }
    });
    return best;
}
function chainZap(x, y, depth, except) {
    const t = nearestEnemy(x, y, 110, except);
    if (!t) return;
    CX.bolts.push({ x0: x, y0: y, x1: eCx(t), y1: eCy(t), t: 0.25 });
    CX.zaps.push({ e: t, t: 0.1, depth: depth + 1 });
    Sound.play("zap");
}

// ----- Divlja magija: element projektila -----
const ELEMENTS = ["fire", "ice", "bolt"];
const ELEMENT_COL = { fire: ["#ff8a3a", "#ffd27a"], ice: ["#9ae8ff", "#ffffff"], bolt: ["#fff36a", "#ffffff"] };
function chaosTagShot(s) { if (hasChaos("wild")) s.element = ELEMENTS[Math.floor(Math.random() * 3)]; }
function chaosElementHit(s, e) {
    if (!s.element) return;
    if (s.element === "fire") chaosExplode(s.x, s.y, 20, 0);
    else if (s.element === "ice") { if (!e) e = nearestEnemy(s.x, s.y, 30); if (e && !e.dead) { e.frozen = 2.5; Sound.play("freeze"); spawn(s.x, s.y, 10, { col: ELEMENT_COL.ice, speed: 50, spread: 6.3, life: 0.4 }); } }
    else if (s.element === "bolt") chainZap(s.x, s.y, 3, e);
}

// ----- Kockica sudbine -----
const DICE_EFFECTS = ["fast", "reverse", "giant", "invisible"];
const DICE_NAMES = { fast: "DOUBLE SPEED", reverse: "REVERSED CONTROLS", giant: "GIANT JUMP", invisible: "INVISIBLE" };
function updateDice(dt) {
    const d = CX.dice;
    d.t += dt;
    if (d.phase === "idle" && d.t > 8.5) { d.phase = "warn"; d.t = 0; d.tick = 0; }
    else if (d.phase === "warn") {
        d.tick -= dt;
        if (d.tick <= 0) { Sound.play("diceTick"); d.tick = 0.22; }
        if (d.t > 1.5) {
            d.phase = "on"; d.t = 0;
            d.eff = DICE_EFFECTS[Math.floor(Math.random() * DICE_EFFECTS.length)];
            Sound.play("diceHit");
            showBanner("DICE: " + DICE_NAMES[d.eff] + "!");
        }
    } else if (d.phase === "on" && d.t > 4) { d.phase = "idle"; d.t = 0; d.eff = null; }
}

// ----- glavni update kaosa (svaki frame) -----
function updateChaos(dt) {
    if (!run || !run.chaos) return;
    // Staklena kost: uvijek samo 1 srce
    if (hasChaos("glass") && player.maxHp > 1) { player.maxHp = 1; player.hp = Math.min(player.hp, 1); updateHearts(); }
    if (hasChaos("dice")) updateDice(dt);
    // sjena: povijest polozaja (pola sekunde)
    if (hasChaos("shadow")) {
        CX.hist.push({ x: player.x, y: player.y, k: player._ak || "idle0", fk: player._fk || "r", t: time, boom: !!CX.pendingBoom });
        CX.pendingBoom = false;
        while (CX.hist.length > 2 && CX.hist[1].t <= time - 0.5) {
            const old = CX.hist.shift();
            if (old.boom) chaosExplode(old.x + PLAYER_W / 2, old.y + PLAYER_H, 32, 0);   // sjena ponovi eksploziju
        }
        const sh = CX.hist[0];
        if (sh && sh.t <= time - 0.45) {
            const box = { x: sh.x, y: sh.y, w: PLAYER_W, h: PLAYER_H };
            enemies.forEach(e => {
                if (e.dead || e.intang || (e.shadowCd || 0) > 0) return;
                const hb = EN[e.type].box ? EN[e.type].box(e) : e;
                if (hb && boxHit(box, hb)) { e.shadowCd = 0.5; weaponHit(e, hb); }
            });
        }
    }
    enemies.forEach(e => { if (e.shadowCd > 0) e.shadowCd -= dt; if (e.burnCd > 0) e.burnCd -= dt; });
    // bombe
    CX.bombs.forEach(b => { b.t -= dt; if (b.t <= 0) chaosExplode(b.x, b.y, 30, 330); });
    CX.bombs = CX.bombs.filter(b => b.t > 0);
    // vatreni trag
    if (hasChaos("firetrail") && player.onGround && player.standingPlatform && Math.abs(player.vx) > 30) {
        CX.fireDist += Math.abs(player.vx) * dt;
        if (CX.fireDist > 7) {
            CX.fireDist = 0;
            const p = player.standingPlatform;
            CX.fires.push({ x: pCx() - player.facing * 4, p, t: 2.5 });
            if (CX.fires.length > 50) CX.fires.shift();
        }
    }
    CX.fires.forEach(f => {
        f.t -= dt;
        if (f.p.removed) { f.t = 0; return; }
        const fy = f.p.y;
        if (f.p.type === "crumbling" && f.p.crumbleTimer === null) { f.p.crumbleTimer = CRUMBLE_DELAY * 1.5; }
        enemies.forEach(e => {
            if (e.dead || e.intang || (e.burnCd || 0) > 0) return;
            const hb = EN[e.type].box ? EN[e.type].box(e) : e;
            if (hb && f.x > hb.x - 3 && f.x < hb.x + hb.w + 3 && hb.y + hb.h > fy - 10 && hb.y < fy + 2) { e.burnCd = 0.5; weaponHit(e, hb); }
        });
        if (Math.random() < 0.08) spawn(f.x, fy - 2, 1, { col: ["#ff8a3a", "#ffd27a"], speed: 12, angle: -Math.PI / 2, spread: 0.6, life: 0.4 });
    });
    CX.fires = CX.fires.filter(f => f.t > 0);
    // lancana munja: odgodeni pogoci
    CX.zaps.forEach(z => {
        z.t -= dt;
        if (z.t <= 0 && !z.e.dead) {
            z.e._chain = z.depth;
            const hb = EN[z.e.type].box ? EN[z.e.type].box(z.e) : z.e;
            if (hb) weaponHit(z.e, hb);
        }
    });
    CX.zaps = CX.zaps.filter(z => z.t > 0);
    CX.bolts.forEach(b => b.t -= dt); CX.bolts = CX.bolts.filter(b => b.t > 0);
    CX.booms.forEach(b => b.t += dt); CX.booms = CX.booms.filter(b => b.t < 0.3);
    // roj saveznika
    CX.wisps.forEach(w => {
        w.t -= dt; w.a += dt * 4;
        const tgt = nearestEnemy(w.x, w.y, 170);
        let tx, ty;
        if (tgt) { tx = eCx(tgt); ty = eCy(tgt); } else { tx = pCx() + Math.cos(w.a) * 16; ty = pCy() - 8 + Math.sin(w.a) * 10; }
        const dx = tx - w.x, dy = ty - w.y, d = Math.hypot(dx, dy) || 1, sp = tgt ? 160 : 90;
        w.x += dx / d * Math.min(d, sp * dt); w.y += dy / d * Math.min(d, sp * dt);
        if (tgt && d < 6) {
            const hb = EN[tgt.type].box ? EN[tgt.type].box(tgt) : tgt;
            if (hb) weaponHit(tgt, hb);
            w.t = 0;
            spawn(w.x, w.y, 8, { col: ["#7dffb4", "#ffffff"], speed: 40, spread: 6.3, life: 0.3 });
        }
    });
    CX.wisps = CX.wisps.filter(w => w.t > 0);
    // ljuti duh
    if (hasChaos("spirit")) updateSpirit(dt);
}

function updateSpirit(dt) {
    if (!CX.spirit) CX.spirit = { x: pCx(), y: pCy() - 16, state: "orbit", t: 0, a: 0 };
    const s = CX.spirit;
    s.t += dt; s.a += dt * 3;
    const move = (tx, ty, sp) => { const dx = tx - s.x, dy = ty - s.y, d = Math.hypot(dx, dy) || 1; s.x += dx / d * Math.min(d, sp * dt); s.y += dy / d * Math.min(d, sp * dt); return d; };
    if (s.state === "orbit") {
        move(pCx() + Math.cos(s.a) * 18, pCy() - 10 + Math.sin(s.a) * 8, 200);
        if (s.t > 1.5) {
            s.t = 0;
            if (Math.random() < 0.15) { s.state = "warn"; Sound.play("spiritGrowl"); }
            else { const e = nearestEnemy(s.x, s.y, 140); if (e) { s.state = "charge"; s.target = e; Sound.play("spiritCharge"); } }
        }
    } else if (s.state === "charge") {
        const e = s.target;
        if (!e || e.dead) { s.state = "orbit"; s.t = 0; return; }
        if (move(eCx(e), eCy(e), 280) < 6 || s.t > 1.2) {
            const hb = EN[e.type].box ? EN[e.type].box(e) : e;
            if (hb && !e.dead && !e.intang) weaponHit(e, hb);
            s.state = "orbit"; s.t = 0;
        }
    } else if (s.state === "warn") {
        move(pCx() + Math.cos(s.a) * 18, pCy() - 14, 120);
        if (s.t > 0.8) { s.state = "shove"; s.t = 0; }
    } else if (s.state === "shove") {
        if (move(pCx(), pCy(), 320) < 6 || s.t > 0.6) {
            const dir = Math.random() < 0.5 ? -1 : 1;
            player.vx = dir * 230; player.vy = Math.min(player.vy, -210);
            player.onGround = false; player.standingPlatform = null;
            Sound.play("spiritShove");
            spawn(pCx(), pCy(), 10, { col: ["#ff4a5a", "#ffffff"], speed: 60, spread: 6.3, life: 0.3 });
            s.state = "orbit"; s.t = -0.5;
        }
    }
}

// ----- crtanje kaosa -----
function drawChaosBack(camY) {             // ispod igraca: vatra, bombe, sjena
    if (!CX) return;
    CX.fires.forEach(f => {
        const x = OX + Math.round(f.x), y = Math.round(f.p.y) - camY;
        const h = 2 + Math.round((Math.sin(time * 20 + f.x) + 1) * 1.5) + (f.t > 0.5 ? 1 : 0);
        R(g, x - 1, y - h, 3, h, "#ff6a1a"); R(g, x, y - h - 1, 1, h, "#ffd27a"); P(g, x, y - 1, "#ffffff");
    });
    CX.bombs.forEach(b => {
        const x = OX + Math.round(b.x), y = Math.round(b.y) - camY;
        R(g, x - 2, y - 2, 5, 5, "#1a1a22"); R(g, x - 1, y - 3, 3, 1, "#1a1a22"); P(g, x - 1, y - 1, "#5a5a6a");
        P(g, x + 1, y - 4, "#8a6a4a");
        if (Math.floor(b.t * (b.t < 0.4 ? 30 : 12)) % 2) { P(g, x + 2, y - 5, "#ffd27a"); P(g, x + 1, y - 6, "#ff6a1a"); }
    });
    if (hasChaos("shadow") && CX.hist.length) {
        const sh = CX.hist[0];
        const fr = curFrames()[sh.k] && curFrames()[sh.k][sh.fk];
        if (fr) {
            g.globalAlpha = 0.55;
            g.drawImage(shadowSilhouette(sh.k, sh.fk), OX + Math.round(sh.x) - 3, Math.round(sh.y) - camY - 2);
            g.globalAlpha = 1;
        }
    }
}
const shadowCache = {};
function shadowSilhouette(k, fk) {
    const id = selectedChar + k + fk;
    if (!shadowCache[id]) {
        const src = curFrames()[k][fk];
        const { c, g: q } = makeCanvas(src.width, src.height);
        q.drawImage(src, 0, 0);
        q.globalCompositeOperation = "source-atop";
        q.fillStyle = "#3a1a5a"; q.fillRect(0, 0, src.width, src.height);
        q.fillStyle = "#c46bff"; q.fillRect(0, 0, src.width, 1);
        shadowCache[id] = c;
    }
    return shadowCache[id];
}
function drawChaosFront(camY) {            // iznad igraca: eksplozije, munje, duh, roj, upozorenja
    if (!CX || !run) return;
    CX.booms.forEach(b => {
        const k = b.t / 0.3, r = Math.round(b.r * (0.4 + k * 0.8));
        g.globalAlpha = 1 - k;
        const x = OX + Math.round(b.x), y = Math.round(b.y) - camY;
        for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; P(g, Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), (b.cols || ["#ff6a1a", "#ffd27a"])[i % 2]); }
        g.globalAlpha = 1;
    });
    CX.bolts.forEach(b => {
        g.globalAlpha = Math.min(1, b.t * 6);
        let px = b.x0, py = b.y0;
        for (let i = 1; i <= 6; i++) {
            const nx = b.x0 + (b.x1 - b.x0) * i / 6 + (i < 6 ? (Math.random() - 0.5) * 8 : 0);
            const ny = b.y0 + (b.y1 - b.y0) * i / 6 + (i < 6 ? (Math.random() - 0.5) * 8 : 0);
            line(g, OX + Math.round(px), Math.round(py) - camY, OX + Math.round(nx), Math.round(ny) - camY, i % 2 ? "#fff36a" : "#ffffff");
            px = nx; py = ny;
        }
        g.globalAlpha = 1;
    });
    CX.wisps.forEach(w => {
        const x = OX + Math.round(w.x), y = Math.round(w.y) - camY;
        g.globalAlpha = Math.min(1, w.t);
        R(g, x - 1, y - 1, 3, 3, "#3ad08a"); P(g, x, y, "#ffffff"); P(g, x, y - 2, "#7dffb4");
        g.globalAlpha = 1;
    });
    if (hasChaos("spirit") && CX.spirit) {
        const s = CX.spirit, x = OX + Math.round(s.x), y = Math.round(s.y) - camY;
        const angry = s.state === "warn" || s.state === "shove";
        const body = angry ? "#ff4a5a" : "#7ae8ff", hi = angry ? "#ffb0b0" : "#e0faff";
        const fl = Math.floor(time * 10) % 2;
        R(g, x - 3, y - 2, 7, 6, body); R(g, x - 2, y - 4 - fl, 5, 2, body); P(g, x, y - 5 - fl, hi);
        P(g, x - 3, y + 4, body); P(g, x + 3, y + 4, body); P(g, x, y + 4 + fl, body);
        P(g, x - 1, y, "#14121a"); P(g, x + 1, y, "#14121a");
        R(g, x - 2, y - 1, 2, 1, "#14121a"); R(g, x + 1, y - 1, 2, 1, "#14121a");      // ljute obrve
        if (s.state === "warn") drawAlert(x, y - 6);
    }
    // upozorenja i trake iznad igraca
    const cx = OX + Math.round(pCx()), top = Math.round(player.y) - camY;
    if (hasChaos("teleport") && CX.nextTele && Math.random() < 0.5) {
        P(g, cx + Math.round((Math.random() - 0.5) * 14), top + Math.round(Math.random() * 16), Math.random() < 0.5 ? "#c46bff" : "#f0d0ff");
    }
    if (hasChaos("dice") && CX.dice.phase === "warn") drawDice(cx, top - 14, Math.floor(time * 12) % 6 + 1);
    if (hasChaos("dice") && CX.dice.phase === "on") drawDiceEffect(cx, top - 12, CX.dice.eff);
    if (hasChaos("rocket") && CX.fuel < 1) {
        const bx = cx - 6, by = top + 20;
        R(g, bx - 1, by - 1, 14, 3, "#0a0b10");
        R(g, bx, by, Math.round(12 * CX.fuel), 1, CX.fuel > 0.3 ? "#ff8a3a" : "#ff3a3a");
    }
    if (hasChaos("berserk") && player.hp < player.maxHp && Math.random() < 0.3) {
        spawn(pCx() + (Math.random() - 0.5) * 10, player.y + 12, 1, { col: ["#ff3a3a", "#ff8a6a"], speed: 20, angle: -Math.PI / 2, spread: 0.5, life: 0.3 });
    }
}
function drawDice(cx, y, n) {
    R(g, cx - 4, y - 4, 9, 9, "#14121a"); R(g, cx - 3, y - 3, 7, 7, "#f4f0ff");
    const pips = { 1: [[0, 0]], 2: [[-2, -2], [2, 2]], 3: [[-2, -2], [0, 0], [2, 2]], 4: [[-2, -2], [2, -2], [-2, 2], [2, 2]], 5: [[-2, -2], [2, -2], [0, 0], [-2, 2], [2, 2]], 6: [[-2, -2], [2, -2], [-2, 0], [2, 0], [-2, 2], [2, 2]] }[n];
    pips.forEach(([dx, dy]) => P(g, cx + dx, y + dy, "#c46bff"));
}
function drawDiceEffect(cx, y, eff) {
    const c = "#c46bff";
    if (eff === "fast") { R(g, cx - 4, y - 1, 3, 1, c); R(g, cx - 1, y - 1, 3, 1, c); P(g, cx + 2, y - 2, c); P(g, cx + 2, y, c); P(g, cx - 1, y - 2, c); P(g, cx - 1, y, c); }
    else if (eff === "reverse") { R(g, cx - 3, y - 1, 7, 1, c); P(g, cx - 2, y - 2, c); P(g, cx - 2, y, c); P(g, cx + 2, y - 2, c); P(g, cx + 2, y, c); }
    else if (eff === "giant") { R(g, cx, y - 3, 1, 6, c); P(g, cx - 1, y - 2, c); P(g, cx + 1, y - 2, c); P(g, cx - 2, y - 1, c); P(g, cx + 2, y - 1, c); }
    else if (eff === "invisible") { R(g, cx - 2, y - 2, 5, 4, c); P(g, cx - 1, y - 1, "#14121a"); P(g, cx + 1, y - 1, "#14121a"); }
}
// smrznuta cudovista: ledeni okvir
function drawFrozen(e, sx, sy) {
    if (!(e.frozen > 0)) return;
    g.globalAlpha = 0.45; R(g, sx - 1, sy - 1, e.w + 2, e.h + 2, "#9ae8ff"); g.globalAlpha = 1;
    P(g, sx - 1, sy - 1, "#ffffff"); P(g, sx + e.w, sy + e.h, "#ffffff"); P(g, sx + e.w, sy - 1, "#d0f6ff");
}

// ----- trgovina: kaos kartice (3 ponude, uzmi jednu ili nijednu) -----
let chaosCards = [];
function renderChaosShop(shop) {
    const list = document.getElementById("runShopChaosList");
    if (!list) return;
    if (!shop.chaosOffers) {
        const pool = CHAOS_ORDER.filter(k => !hasChaos(k));
        for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
        shop.chaosOffers = pool.slice(0, 2);
        shop.chaosChosen = null;
    }
    list.innerHTML = "";
    chaosCards = [];
    document.getElementById("runShopChaos").hidden = !shop.chaosOffers.length;
    shop.chaosOffers.forEach(k => {
        const c = CHAOS[k], cat = CHAOS_CATS[c.cat];
        const chosen = shop.chaosChosen === k, locked = shop.chaosChosen && !chosen;
        const card = document.createElement("button");
        card.className = "ccard2" + (chosen ? " chosen" : "") + (locked ? " locked" : "");
        card.style.setProperty("--kc", cat.color);
        card.disabled = !!shop.chaosChosen;
        const lab = document.createElement("div"); lab.className = "ccard2-cat"; lab.textContent = cat.name;
        const cv = document.createElement("canvas"); cv.width = 32; cv.height = 32; cv.className = "ccard2-icon";
        const nm = document.createElement("div"); nm.className = "ccard2-name"; nm.textContent = c.name;
        const ds = document.createElement("div"); ds.className = "ccard2-desc"; ds.textContent = c.desc;
        const pr = document.createElement("div"); pr.className = "ccard2-price"; pr.textContent = chosen ? "TAKEN" : (locked ? "-" : "TAKE");
        card.append(lab, cv, nm, ds, pr);
        card.addEventListener("click", () => {
            if (shop.chaosChosen) return;
            shop.chaosChosen = k;
            takeChaos(k);
            renderChaosShop(shop);
        });
        list.appendChild(card);
        chaosCards.push({ q: cv.getContext("2d"), k, seed: chaosCards.length * 0.9 });
    });
}
function animateChaosCards() { chaosCards.forEach(c => drawChaosIcon(c.q, c.k, time + c.seed)); }

function drawChaosIcon(q, k, t) {
    q.imageSmoothingEnabled = false;
    const col = CHAOS_CATS[CHAOS[k].cat].color;
    q.fillStyle = "#121318"; q.fillRect(0, 0, 32, 32);
    q.fillStyle = col; q.globalAlpha = 0.12; q.fillRect(0, 0, 32, 32); q.globalAlpha = 1;
    const fr = curFrames();
    const px = (x, y, c) => { q.fillStyle = c; q.fillRect(Math.round(x), Math.round(y), 1, 1); };
    const rect = (x, y, w, h, c) => { q.fillStyle = c; q.fillRect(Math.round(x), Math.round(y), w, h); };
    const ph = t % 1;
    if (k === "ricochet") {
        rect(0, 0, 3, 32, "#3a3d45"); rect(29, 0, 3, 32, "#3a3d45");
        const u = (t * 0.9) % 2, x = u < 1 ? 3 + u * 13 : 16 - (u - 1) * 13;
        q.drawImage(u < 1 ? fr.jump.r : fr.jump.l, Math.round(x), Math.round(10 - Math.sin(u * Math.PI) * 6));
    } else if (k === "rocket") {
        const y = 22 - ph * 26;
        q.drawImage(fr.jump.r, 8, Math.round(y));
        for (let i = 0; i < 5; i++) px(15 + (Math.random() - 0.5) * 4, y + 16 + i, i < 2 ? "#ffffff" : (i < 4 ? "#ffd27a" : "#ff6a1a"));
    } else if (k === "rubber") {
        const b = Math.abs(Math.sin(t * 4));
        q.drawImage(fr.fall0.r, 8, Math.round(12 - b * 12));
        rect(4, 28, 24, 2, "#ff8ad8");
    } else if (k === "overdash") {
        const x = ((t * 60) % 60) - 14;
        for (let i = 0; i < 5; i++) rect(x - 4 - i * 5, 10 + (i % 3) * 4, 6, 1, col);
        q.drawImage(fr.run1.r, Math.round(x), 8);
    } else if (k === "boomstomp" || k === "bombs") {
        if (k === "bombs") { rect(12, 14, 8, 8, "#1a1a22"); rect(14, 12, 4, 2, "#1a1a22"); px(17, 10, "#8a6a4a"); if (Math.floor(t * 8) % 2) { px(18, 9, "#ffd27a"); px(19, 8, "#ff6a1a"); } }
        else q.drawImage(fr.fall0.r, 8, 6);
        const r = (ph * 14) | 0;
        for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; px(16 + Math.cos(a) * r, 22 + Math.sin(a) * r * 0.6, i % 2 ? "#ffd27a" : "#ff6a1a"); }
    } else if (k === "chain") {
        rect(4, 20, 5, 5, "#5a3a5a"); rect(23, 8, 5, 5, "#5a3a5a"); rect(22, 24, 5, 5, "#5a3a5a");
        if (Math.floor(t * 6) % 2) { let x = 7, y = 22; for (let i = 0; i < 8; i++) { const nx = 7 + i * 2.2, ny = 22 - i * 1.5 + ((i % 2) ? 2 : -2); px(nx, ny, "#fff36a"); x = nx; y = ny; } }
        else for (let i = 0; i < 7; i++) px(25 + ((i % 2) ? 1 : -1), 12 + i * 2, "#fff36a");
    } else if (k === "firetrail") {
        const x = ((t * 40) % 48) - 8;
        for (let i = 0; i < 6; i++) { const fx = x - i * 5, h = 3 + ((i + Math.floor(t * 10)) % 3); rect(fx, 26 - h, 2, h, "#ff6a1a"); px(fx, 25 - h, "#ffd27a"); }
        q.drawImage(fr.run2.r, Math.round(x - 2), 12);
        rect(0, 26, 32, 2, "#3a3d45");
    } else if (k === "dice") {
        const n = Math.floor(t * 4) % 6 + 1;
        rect(8, 8, 16, 16, "#14121a"); rect(9, 9, 14, 14, "#f4f0ff");
        const pips = { 1: [[0, 0]], 2: [[-4, -4], [4, 4]], 3: [[-4, -4], [0, 0], [4, 4]], 4: [[-4, -4], [4, -4], [-4, 4], [4, 4]], 5: [[-4, -4], [4, -4], [0, 0], [-4, 4], [4, 4]], 6: [[-4, -4], [4, -4], [-4, 0], [4, 0], [-4, 4], [4, 4]] }[n];
        pips.forEach(([dx, dy]) => rect(15 + dx, 15 + dy, 2, 2, "#c46bff"));
    } else if (k === "wild") {
        ["#ff8a3a", "#9ae8ff", "#fff36a"].forEach((c, i) => {
            const a = t * 2 + i * 2.09;
            rect(14 + Math.cos(a) * 9, 14 + Math.sin(a) * 9, 4, 4, c);
        });
    } else if (k === "teleport") {
        const on = ph < 0.5;
        q.drawImage(fr.idle0.r, on ? 4 : 14, on ? 14 : 2);
        for (let i = 0; i < 6; i++) px(Math.random() * 32, Math.random() * 32, i % 2 ? "#c46bff" : "#f0d0ff");
    } else if (k === "shadow") {
        const x = 4 + Math.sin(t * 2) * 6, xs = 4 + Math.sin(t * 2 - 1.2) * 6;
        q.globalAlpha = 0.6; q.drawImage(shadowSilhouette("run1", "r"), Math.round(xs + 10), 10); q.globalAlpha = 1;
        q.drawImage(fr.run1.r, Math.round(x), 10);
    } else if (k === "spirit") {
        q.drawImage(fr.idle0.r, 8, 14);
        const a = t * 3, x = 16 + Math.cos(a) * 11, y = 10 + Math.sin(a) * 4;
        const angry = ph > 0.8;
        rect(x - 3, y - 2, 7, 6, angry ? "#ff4a5a" : "#7ae8ff"); px(x - 1, y, "#14121a"); px(x + 1, y, "#14121a");
    } else if (k === "swarm") {
        for (let i = 0; i < 6; i++) { const a = t * 2.5 + i * 1.05, r = 7 + (i % 3) * 3; rect(16 + Math.cos(a) * r, 16 + Math.sin(a) * r, 2, 2, i % 2 ? "#7dffb4" : "#3ad08a"); }
    } else if (k === "berserk" || k === "glass") {
        const beat = Math.floor(t * (k === "berserk" ? 4 : 1.5)) % 2;
        q.drawImage(HEART_FULL, 8 - beat, 8 - beat, 16 + beat * 2, 14 + beat * 2);
        if (k === "glass") { px(14, 10, "#ffffff"); px(15, 11, "#ffffff"); px(15, 12, "#ffffff"); px(16, 13, "#ffffff"); px(17, 14, "#ffffff"); px(16, 15, "#ffffff"); }
        else for (let i = 0; i < 4; i++) px(6 + i * 7, 28 - ((t * 20 + i * 5) % 8), "#ff3a3a");
    } else if (k === "greed") {
        q.drawImage(PTS_ICON, 10, 8, 12, 14);
        for (let i = 0; i < 3; i++) rect(((t * 50 + i * 11) % 32), 25 + i * 2, 5, 1, "#e8c8ff");
    }
}

// ----- nisan misa: crveni plus s prazninom u sredini -----
const GAME_CURSOR = (function () {
    const S = 27, m = 13;
    const { c, g: q } = makeCanvas(S, S);
    const arm = (x, y, w, h) => { q.fillStyle = "#14060a"; q.fillRect(x - 1, y - 1, w + 2, h + 2); };
    const fill = (x, y, w, h) => { q.fillStyle = "#ff2a3a"; q.fillRect(x, y, w, h); };
    const gap = 4, len = 7;
    const arms = [[m - 1, m - gap - len, 3, len], [m - 1, m + gap + 1, 3, len], [m - gap - len, m - 1, len, 3], [m + gap + 1, m - 1, len, 3]];
    arms.forEach(a => arm(...a));
    arms.forEach(a => fill(...a));
    q.fillStyle = "#ffffff"; q.fillRect(m, m - gap - len + 1, 1, 2); q.fillRect(m, m + gap + len - 2, 1, 2);
    q.fillRect(m - gap - len + 1, m, 2, 1); q.fillRect(m + gap + len - 2, m, 2, 1);
    return "url(" + c.toDataURL() + ") " + m + " " + m + ", crosshair";
})();

// ikona za dodirni gumb raketnih cizama
(function () {
    const { c, g: q } = makeCanvas(11, 11);
    R(q, 3, 0, 5, 6, "#d8d8e0"); R(q, 4, 0, 3, 1, "#ff4a5a"); R(q, 2, 4, 1, 3, "#ff4a5a"); R(q, 8, 4, 1, 3, "#ff4a5a");
    R(q, 4, 6, 3, 2, "#ffd27a"); R(q, 5, 8, 1, 3, "#ff8a3a");
    document.documentElement.style.setProperty("--rocket-icon", "url(" + c.toDataURL() + ")");
})();
