// ===== Rogue Tower - LIKOVI I ORUZJE =====
// Pet likova koji se biraju prije starta. Svaki ima svoje oruzje za bacanje i jednu osobinu.
// Spriteovi su 16x16 kao i ninja: glava (10 redova) + tijelo (6 redova) + dodaci koji vijore
// (kosa, plast, repovi poveza) ovisno o pozi.

// ----- slaganje sprite frameova iz glave, tijela i dodataka -----
// dodatak: [x, y, slovo] popunjava samo prazan piksel; [x, y, slovo, 1] ga uvijek prekrije
function buildCharFrames(head, bodies, overlays, pal) {
    const defs = {
        idle0: ["idle", "hangA"], idle1: ["idle", "hangB"],
        run0: ["run1", "streamA"], run1: ["run2", "streamB"], run2: ["run3", "streamA"], run3: ["run2", "streamB"],
        jump: ["jump", "up"], fall0: ["fall", "streamA"], fall1: ["fall", "streamB"], wall: ["wall", "hangA"]
    };
    const out = {};
    Object.keys(defs).forEach(k => {
        const [bk, ok] = defs[k];
        const rows = head.concat(bodies[bk]).map(r => r.padEnd(16, ".").slice(0, 16).split(""));
        (overlays[ok] || []).concat(overlays.always || []).forEach(([x, y, ch, force]) => {
            if (rows[y] && (force || rows[y][x] === ".")) rows[y][x] = ch;
        });
        const strs = rows.map(r => r.join(""));
        out[k] = { r: spriteFromStrings(strs, pal, false), l: spriteFromStrings(strs, pal, true) };
    });
    return out;
}
const shiftRow = (row, n) => n > 0 ? ".".repeat(n) + row.slice(0, 16 - n) : row.slice(-n) + ".".repeat(-n);

// ----- Princeza: kruna, zlatna kosa koja vijori, ruzicasta haljina -----
const PRINCESS_HEAD = [
    "....c.c.c.c.....", "....ccjcccc.....", "...kHhhhhhhhk...", "..khhhhhhhhhk...", "..khhhssssssk...",
    "..khhsssesesk...", "..khhsssssmsk...", "..khhkssssk.....", "..khhhkkkk......", "...khhkssk......"
];
const PRINCESS_IDLE = ["....kPpppPk.....", "...kspppppsk....", "...kpPpppppk....", "..kpPppppppdk...", ".kpPpppppppddk..", ".kkkkkkkkkkkkk.."];
const PRINCESS_BODY = {
    idle: PRINCESS_IDLE,
    run1: PRINCESS_IDLE.map((r, i) => i >= 3 ? shiftRow(r, 1) : r),
    run2: PRINCESS_IDLE,
    run3: PRINCESS_IDLE.map((r, i) => i >= 3 ? shiftRow(r, -1) : r),
    jump: ["..s.kPpppPk.s...", "...kkpppppkk....", "...kpPpppppk....", ".kpPpppppppppdk.", "kpPpppppppppppdk", "kkkkkkkkkkkkkkkk"],
    fall: ["....kPpppPk.....", ".sskpppppkss....", "...kpPpppppk....", ".kpPppppppppdk..", "kpPpppppppppddk.", "kkkkkkkkkkkkkkk."],
    wall: ["....kPpppPk.....", ".sskpppppsk.....", "...kpPpppppk....", "..kpPppppppdk...", ".kpPpppppppddk..", ".kkkkkkkkkkkkk.."]
};
const PRINCESS_OVER = {
    hangA: [[2, 9, "h"], [2, 10, "h"], [1, 10, "h"], [2, 11, "H"]],
    hangB: [[2, 9, "h"], [2, 10, "h"], [2, 11, "h"], [1, 11, "h"]],
    streamA: [[1, 4, "h"], [1, 5, "h"], [0, 5, "h"], [1, 6, "H"], [0, 6, "h"], [1, 7, "h"], [1, 8, "h"]],
    streamB: [[1, 3, "h"], [1, 4, "h"], [0, 4, "h"], [1, 5, "h"], [0, 6, "h"], [1, 6, "H"], [1, 7, "h"]],
    up: [[2, 9, "h"], [2, 10, "h"], [2, 11, "h"], [2, 12, "h"], [1, 12, "h"]]
};
const PRINCESS_PAL = { k: "#1a0a14", s: "#f0c0a0", h: "#f2c84a", H: "#ffe890", c: "#ffd24a", j: "#ff3a7a", p: "#e85a9a", P: "#ff9ac8", d: "#a8326a", e: "#2a1a2a", m: "#c0405a" };

// ----- Crni vitez: crni oklop, zuti otvor na kacigi, tamnocrvena perjanica -----
const KNIGHT_HEAD = [
    ".....rrr........", ".rr.kkkkkkkk....", "...kAAaaaaaak...", "...kAaaaaaaak...", "...kaaaaaaaak...",
    "...kaaayYYyyk...", "...kaaaaaaaak...", "...kaDaDaDaak...", "...kaaaaaaaak...", "....kDDDDDDk...."
];
const KNIGHT_OVER = {
    streamA: [[0, 1, "r"], [0, 2, "r"]], streamB: [[0, 0, "r"], [0, 1, "r"]],
    up: [[1, 2, "r"], [2, 2, "r"]], hangA: [[1, 2, "r"]], hangB: [[2, 2, "r"]]
};
const KNIGHT_PAL = { k: "#05050a", a: "#24262e", A: "#4a4e5c", D: "#14151a", y: "#ffd23a", Y: "#fff3a0", r: "#7a1a2a", b: "#24262e", B: "#4a4e5c", d: "#ffd23a" };

// ----- Ludi znanstvenik: cupava bijela kosa, naocale za varenje na celu, kuta -----
const SCIENTIST_HEAD = [
    "....w..w.w......", "..w.wwWwwWw.w...", ".wwkkkkkkkkkkw..", "wwwkOoOOOOoOkww.", ".wwkssssssssk...",
    ".wwksssessesk...", "..wkssssssssk...", "...ksmwmwmssk...", "...kssssssssk...", "....kssssssk...."
];
const SCIENTIST_OVER = {
    streamA: [[3, 13, "b"], [2, 13, "b"], [2, 14, "b"], [1, 14, "b"]],
    streamB: [[3, 13, "b"], [2, 14, "b"], [1, 13, "b"], [2, 13, "B"]],
    up: [[3, 14, "b"], [3, 15, "b"]], hangA: [], hangB: []
};
const SCIENTIST_PAL = { w: "#f4f4f8", W: "#c8c8d4", k: "#14121a", O: "#5a4a3a", o: "#3ad0ff", s: "#f0c8a8", e: "#1a1a2a", m: "#7a1a1a", b: "#e8ecf0", B: "#ffffff", d: "#8a9ab0" };

// ----- Kapetan Skoro: plast, povez preko ociju, glumi superjunaka (ali nije) -----
const CAPTAIN_HEAD = [
    "................", ".......hh.......", "....kkkhkkkk....", "...khhhhhhhhk...", "...khhssssssk...",
    "...kmmmmmmmmk...", "...khsssssssk...", "...khssssrrsk...", "....kssssssk....", "....kkssssk....."
];
const CAPTAIN_CAPE_HANG = [[3, 10, "c"], [3, 12, "c"], [2, 12, "c"], [3, 13, "c"], [2, 13, "C"], [3, 14, "c"], [2, 14, "c"], [3, 15, "C"], [2, 15, "C"]];
const CAPTAIN_CAPE_STREAM = [[3, 10, "c"], [2, 10, "c"], [2, 11, "c"], [1, 11, "c"], [1, 12, "C"], [0, 12, "c"], [0, 13, "C"], [1, 13, "c"], [2, 12, "c"]];
const CAPTAIN_OVER = {
    always: [[7, 10, "y", 1], [7, 11, "y", 1], [8, 11, "y", 1]],                 // amblem na prsima
    hangA: CAPTAIN_CAPE_HANG.concat([[2, 5, "m"], [2, 6, "m"], [1, 7, "m"]]),
    hangB: CAPTAIN_CAPE_HANG.concat([[2, 5, "m"], [1, 6, "m"], [1, 7, "m"]]),
    streamA: CAPTAIN_CAPE_STREAM.concat([[2, 5, "m"], [1, 5, "m"], [0, 6, "m"]]),
    streamB: CAPTAIN_CAPE_STREAM.concat([[2, 5, "m"], [1, 4, "m"], [0, 5, "m"]]).map(([x, y, c]) => [x, y === 13 ? 14 : y, c]),
    up: [[3, 12, "c"], [3, 13, "c"], [3, 14, "C"], [3, 15, "c"], [2, 15, "C"], [2, 5, "m"], [2, 6, "m"], [2, 7, "m"]]
};
const CAPTAIN_PAL = { k: "#0d0b10", h: "#3a2414", s: "#e8b48c", m: "#151518", r: "#a83a3a", b: "#1f8a8a", B: "#3ac0b8", d: "#ffb030", c: "#e8582a", C: "#a8341a", y: "#ffe04a" };

// ----- svi likovi -----
const CHARS = {
    ninja: {
        name: "Ninja", weapon: "shuriken", color: "#3ddc84", greet: "little ninja",
        weaponText: "Shurikens - fast and straight.",
        traitText: "Agile: +1 wall jump.",
        frames: NINJA_FRAMES, hp: 3, wallBonus: 1
    },
    princess: {
        name: "Princess", weapon: "star", color: "#ff8ac0", greet: "your highness",
        weaponText: "Magic stars - fast, and fly through 2 monsters.",
        traitText: "Royal grace: floaty, lighter jumps.",
        frames: buildCharFrames(PRINCESS_HEAD, PRINCESS_BODY, PRINCESS_OVER, PRINCESS_PAL), hp: 3, gravMul: 0.88
    },
    knight: {
        name: "Black Knight", weapon: "axe", color: "#ffd23a", greet: "sir knight",
        weaponText: "Throwing axes - fly in an arc and cut through several monsters.",
        traitText: "Heavy armor: 4 hearts, but runs a bit slower.",
        frames: buildCharFrames(KNIGHT_HEAD, NINJA_BODY, KNIGHT_OVER, KNIGHT_PAL), hp: 4, speedMul: 0.92
    },
    scientist: {
        name: "Mad Scientist", weapon: "potion", color: "#3ad0ff", greet: "doctor",
        weaponText: "Potions - explode and hit everything nearby.",
        traitText: "Backup clone: starts with 1 Second Wind.",
        frames: buildCharFrames(SCIENTIST_HEAD, NINJA_BODY, SCIENTIST_OVER, SCIENTIST_PAL), hp: 3, secondWind: 1
    },
    captain: {
        name: "Captain Almost", weapon: "badge", color: "#ff7a3a", greet: "mighty hero... or whatever you are",
        weaponText: "Hero badge - a boomerang that comes back to him.",
        traitText: "Hold jump while falling to glide with the cape. (Definitely a real superhero.)",
        frames: buildCharFrames(CAPTAIN_HEAD, NINJA_BODY, CAPTAIN_OVER, CAPTAIN_PAL), hp: 3, glide: true
    }
};
const CHAR_ORDER = ["ninja", "princess", "knight", "scientist", "captain"];

// =====================================================================
// ORUZJE
// =====================================================================
// Projektili postuju pravila cudovista: pogodak djeluje kao stomp (oklop ga odbije, vatra ga
// spali, kroz prozirnog duha prolazi), a bossa pogada samo dok je ranjiv.
let pShots = [];

const WEAPONS = {
    shuriken: { cd: 0.3, sound: "throwStar",
        fire(x, y, dx, dy) { pShots.push({ kind: "shuriken", x, y, vx: dx * 320, vy: dy * 320, life: 0.6, r: 3 }); } },
    star: { cd: 0.5, sound: "magic",
        fire(x, y, dx, dy) { pShots.push({ kind: "star", x, y, vx: dx * 230, vy: dy * 230, life: 1.0, r: 3, pierce: 2 }); } },
    axe: { cd: 0.65, sound: "axeThrow",
        fire(x, y, dx, dy) { const s = Math.sign(dx) || player.facing; pShots.push({ kind: "axe", x, y, vx: s * 165, vy: -250 + dy * 110, grav: 760, life: 1.6, r: 4, pierce: 3 }); } },
    potion: { cd: 0.75, sound: "potionThrow",
        fire(x, y, dx, dy) { const s = Math.sign(dx) || player.facing; pShots.push({ kind: "potion", x, y, vx: s * 150, vy: -210 + dy * 120, grav: 680, life: 1.6, r: 3 }); } },
    badge: { cd: 0.2, sound: "boomerang", single: true,
        fire(x, y, dx, dy) { pShots.push({ kind: "badge", x, y, vx: dx * 270, vy: dy * 270, life: 2.5, r: 4, pierce: 99 }); } }
};

// baci oruzje: u smjeru pogleda, ili prema tocki aim = { x, y } u svijetu (mis)
function throwWeapon(aim) {
    if (state !== "playing" || !player || player.throwCd > 0) return false;
    const w = WEAPONS[curChar().weapon];
    if (w.single && pShots.some(s => s.kind === "badge")) return false;     // bumerang: samo jedan u zraku
    const cx = player.x + PLAYER_W / 2, cy = player.y + 8;          // iz ruke (visina prsa)
    let dx = player.facing, dy = 0;
    if (aim) {
        dx = aim.x - cx; dy = aim.y - cy;
        const d = Math.hypot(dx, dy) || 1;
        dx /= d; dy /= d;
        if (Math.abs(dx) > 0.05) player.facing = Math.sign(dx);
    }
    const n0 = pShots.length;
    w.fire(cx + player.facing * 4, cy, dx, dy);
    for (let i = n0; i < pShots.length; i++) {
        chaosTagShot(pShots[i]);                                 // Divlja magija
        if (hasPower("seeker")) pShots[i].homing = true;          // moc Trazeci projektil
    }
    player.throwCd = w.cd * chaosThrowCdMul();
    player.throwT = 0.18;
    Sound.play(w.sound);
    return true;
}

// pogodak cudovista oruzjem: "hit", "blocked" (odbijeno), "burn" (vatra) ili "pass"
function weaponHit(e, hb) {
    if (e.stompCd > 0) return "pass";
    const def = EN[e.type];
    let res = def.stomp ? def.stomp(e) : "kill";
    if (res === "hit" && chaosDmg() > 1 && def.stomp(e) === "kill") res = "kill";   // Staklena kost: dupla steta
    e.bigBounce = false;                                     // meteor pogoden oruzjem ne baca igraca
    if (res === "kill") { killEnemy(e); return "hit"; }
    if (res === "hit") { e.flash = 0.35; e.stompCd = 0.15; Sound.play("stomp"); return "hit"; }
    if (res === "bounce") {
        Sound.play("clank");
        spawn(hb.x + hb.w / 2, hb.y + hb.h / 2, 5, { col: ["#ffe08a", "#ffffff"], speed: 50, spread: 6.3, life: 0.25 });
        return "blocked";
    }
    if (res === "hurt") {
        spawn(hb.x + hb.w / 2, hb.y + hb.h / 2, 5, { col: ["#c8c0c0", "#8a8080"], speed: 30, spread: 6.3, life: 0.4, grav: -40 });
        return "burn";
    }
    return "pass";
}

function shotHitsBox(s, hb) { return s.x + s.r > hb.x && s.x - s.r < hb.x + hb.w && s.y + s.r > hb.y && s.y - s.r < hb.y + hb.h; }

function explodePotion(s) {
    if (s.exploded) return;
    s.exploded = true; s.life = 0;
    chaosElementHit(s, null);
    const R2 = 26;
    spawn(s.x, s.y, 22, { col: ["#7cff6a", "#c8ff9a", "#3ad06a", "#ffffff"], speed: 80, spread: 6.3, life: 0.5 });
    Sound.play("potionBoom");
    enemies.forEach(e => {
        if (e.dead || e.intang) return;
        const hb = EN[e.type].box ? EN[e.type].box(e) : e;
        if (hb && Math.hypot(hb.x + hb.w / 2 - s.x, hb.y + hb.h / 2 - s.y) < R2 + Math.max(hb.w, hb.h) / 2) weaponHit(e, hb);
    });
    if (boss && !boss.dying) {
        const hb = BOSS_DEFS[boss.type].box(boss);
        if (hb && Math.hypot(hb.x + hb.w / 2 - s.x, hb.y + hb.h / 2 - s.y) < R2 + Math.max(hb.w, hb.h) / 2 && BOSS_DEFS[boss.type].vulnerable(boss) && boss.inv <= 0) hitBoss(boss);
    }
}

function updatePlayerShots(dt) {
    if (player.throwCd > 0) player.throwCd -= dt;
    if (player.throwT > 0) player.throwT -= dt;
    for (const s of pShots) {
        s.t = (s.t || 0) + dt;
        s.life -= dt;
        if (s.homing && !s.back) {                           // moc Trazeci projektil: skrene prema najblizem cudovistu
            let best = null, bd = 150;
            enemies.forEach(e => { if (e.dead || e.intang) return; const d = Math.hypot(eCx(e) - s.x, eCy(e) - s.y); if (d < bd) { bd = d; best = e; } });
            if (boss && boss.state !== "intro" && !boss.hidden) { const d = Math.hypot(bCx(boss) - s.x, boss.y + boss.h / 2 - s.y); if (d < bd) { bd = d; best = { x: boss.x, y: boss.y, w: boss.w, h: boss.h }; } }
            if (best) {
                const sp = Math.hypot(s.vx, s.vy) || 170;
                const want = Math.atan2(best.y + best.h / 2 - s.y, best.x + best.w / 2 - s.x), cur = Math.atan2(s.vy, s.vx);
                let da = want - cur; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
                const na = cur + Math.max(-6 * dt, Math.min(6 * dt, da));
                s.vx = Math.cos(na) * sp; s.vy = Math.sin(na) * sp;
            }
            if (Math.random() < 0.6) spawn(s.x, s.y, 1, { col: ["#7affd0", "#d0fff0", "#ffffff"], speed: 10, life: 0.35 });
        }
        if (s.kind === "badge") {                            // bumerang: leti van, pa se vraca u ruku
            if (s.t > 0.34) s.back = true;
            if (s.back) {
                const dx = pCx() - s.x, dy = pCy() - s.y, d = Math.hypot(dx, dy) || 1;
                const k = Math.min(1, dt * 7);
                s.vx += (dx / d * 300 - s.vx) * k; s.vy += (dy / d * 300 - s.vy) * k;
                if (d < 10) { s.life = 0; Sound.play("catchBadge"); continue; }
                if (!s.returning) { s.returning = true; s.hitSet = null; s.hitBoss = false; }   // na povratku moze opet pogoditi
            } else { s.vx *= 1 - 1.6 * dt; s.vy *= 1 - 1.6 * dt; }
        }
        if (s.grav) s.vy += s.grav * dt;
        s.x += s.vx * dt; s.y += s.vy * dt;
        if (s.x < INNER_L || s.x > INNER_R) {                // zid tornja
            s.x = Math.max(INNER_L, Math.min(INNER_R, s.x));
            if (s.kind === "badge") s.back = true;
            else if (s.kind === "potion") { explodePotion(s); continue; }
            else { s.life = 0; spawn(s.x, s.y, 4, { col: ["#ffe08a", "#ffffff"], speed: 40, spread: 3, life: 0.2 }); Sound.play("clank"); continue; }
        }
        // cudovista
        for (const e of enemies) {
            if (s.life <= 0) break;
            if (e.dead || e.intang || (s.hitSet && s.hitSet.has(e))) continue;
            const hb = EN[e.type].box ? EN[e.type].box(e) : e;
            if (!hb || !shotHitsBox(s, hb)) continue;
            if (s.kind === "potion") { explodePotion(s); break; }
            (s.hitSet = s.hitSet || new Set()).add(e);
            const res = weaponHit(e, hb);
            if (res !== "pass") chaosElementHit(s, e);         // Divlja magija
            if (res === "blocked" || res === "burn") { if (s.kind === "badge") s.back = true; else s.life = 0; }
            else if (res === "hit" && s.kind !== "badge") { s.pierce = (s.pierce || 1) - 1; if (s.pierce <= 0) s.life = 0; }
        }
        // boss: pogodak samo dok je ranjiv
        if (boss && !boss.dying && s.life > 0 && !s.hitBoss) {
            const def = BOSS_DEFS[boss.type], hb = def.box(boss);
            if (hb && shotHitsBox(s, hb)) {
                if (s.kind === "potion") explodePotion(s);
                else {
                    s.hitBoss = true;
                    if (def.vulnerable(boss) && boss.inv <= 0) hitBoss(boss); else Sound.play("clank");
                    chaosElementHit(s, null);
                    if (s.kind === "badge") s.back = true; else s.life = 0;
                }
            }
        }
        // napitak se razbije kad padne na platformu
        if (s.kind === "potion" && s.life > 0 && s.vy > 0) for (const p of platforms) {
            if (p.removed || p.sealed) continue;
            if (s.x > p.x && s.x < p.x + p.width && s.y >= p.y && s.y - s.vy * dt <= p.y + 1) { explodePotion(s); break; }
        }
        // napitak koji nije nista pogodio razbije se tek ako je jos na ekranu
        if (s.life <= 0 && s.kind === "potion" && !s.exploded && s.y < camera.top + VH + 8) explodePotion(s);
    }
    pShots = pShots.filter(s => s.life > 0);
}

// ----- crtanje projektila (u bilo koji kontekst: igra, kartice likova, ikona gumba) -----
const SHOT_GLOW = {
    star: buildGlow(9, "255,140,210", 3),
    potion: buildGlow(9, "90,255,120", 3),
    badge: buildGlow(8, "255,190,80", 3)
};
function shotGlow(q, img, x, y, a) {
    q.globalCompositeOperation = "lighter";
    q.globalAlpha = a;
    q.drawImage(img, Math.round(x - img.width / 2), Math.round(y - img.height / 2));
    q.globalAlpha = 1;
    q.globalCompositeOperation = "source-over";
}
function drawShotSprite(q, s, x, y) {
    const t = s.t || 0;
    if (s.kind === "shuriken") {                            // celicna zvijezda koja se vrti
        const c = "#d8dde6", d = "#5a6070";
        if (Math.floor(t * 24) % 2 === 0) {
            P(q, x - 1, y - 1, c); P(q, x - 2, y - 2, c); P(q, x + 1, y + 1, c); P(q, x + 2, y + 2, c);
            P(q, x + 1, y - 1, c); P(q, x + 2, y - 2, c); P(q, x - 1, y + 1, c); P(q, x - 2, y + 2, c);
        } else {
            R(q, x - 2, y, 2, 1, c); R(q, x + 1, y, 2, 1, c); R(q, x, y - 2, 1, 2, c); R(q, x, y + 1, 1, 2, c);
            P(q, x - 1, y - 1, d); P(q, x + 1, y + 1, d);
        }
        P(q, x, y, d);
    } else if (s.kind === "star") {                         // carobna zvjezdica
        shotGlow(q, SHOT_GLOW.star, x, y, 0.55);
        const c = Math.floor(t * 12) % 2 ? "#ffe890" : "#ff9ac8";
        R(q, x - 1, y - 1, 3, 3, c); P(q, x, y - 2, c); P(q, x, y + 2, c); P(q, x - 2, y, c); P(q, x + 2, y, c); P(q, x, y, "#ffffff");
    } else if (s.kind === "axe") {                          // sjekira koja se okrece
        const a = t * 16 * (Math.sign(s.vx || 1));
        const hx = Math.round(Math.cos(a) * 3), hy = Math.round(Math.sin(a) * 3);
        line(q, x - hx, y - hy, x + hx, y + hy, "#8a5a32");
        const bx = x + hx, by = y + hy;
        R(q, bx - 1, by - 1, 3, 3, "#a8adb8");
        P(q, bx + Math.round(Math.cos(a + 1.57) * 2), by + Math.round(Math.sin(a + 1.57) * 2), "#eef2f8");
        P(q, bx, by, "#6a6e78");
    } else if (s.kind === "potion") {                       // zelena bocica s cepom
        shotGlow(q, SHOT_GLOW.potion, x, y, 0.45);
        const wob = Math.round(Math.sin(t * 18) * 0.6);
        R(q, x - 2, y - 1, 5, 4, "#2fb85a"); R(q, x - 2, y - 1, 5, 1, "#7cff6a");
        R(q, x - 1, y + 3, 3, 1, "#1f7a3e");
        R(q, x - 1 + wob, y - 3, 2, 2, "#c8e8f0"); P(q, x - 1 + wob, y - 4, "#8a6a4a"); P(q, x + wob, y - 4, "#8a6a4a");
        P(q, x - 1, y, "#ffffff");
    } else if (s.kind === "badge") {                        // znacka-bumerang (vrti se oko osi)
        shotGlow(q, SHOT_GLOW.badge, x, y, 0.5);
        const w = Math.max(0, Math.round(Math.abs(Math.cos(t * 14)) * 3));
        R(q, x - w, y - 3, w * 2 + 1, 7, "#c8401a");
        if (w > 0) R(q, x - w + 1, y - 2, w * 2 - 1, 5, "#ffb030");
        P(q, x, y - 1, "#ffe04a"); P(q, x, y + 1, "#ffe04a");
    }
}

function drawPlayerShots(camY) {
    pShots.forEach(s => {
        const x = OX + Math.round(s.x), y = Math.round(s.y) - camY;
        if (y < -20 || y > VH + 20) return;
        drawShotSprite(g, s, x, y);
        if (s.element) {                                   // Divlja magija: obojene iskre oko projektila
            const c = ELEMENT_COL[s.element];
            for (let i = 0; i < 3; i++) { const a = time * 9 + i * 2.1; P(g, x + Math.round(Math.cos(a) * 4), y + Math.round(Math.sin(a) * 4), c[i % 2]); }
        }
    });
}

// ikona oruzja (za dodirni gumb "baci")
function weaponIconURL(kind) {
    const { c, g: q } = makeCanvas(11, 11);
    drawShotSprite(q, { kind, t: kind === "shuriken" ? 0.05 : 0, vx: 1 }, 5, 5);
    return c.toDataURL();
}

// ----- animacija na kartici lika: trci po kamenom podu i baca svoje oruzje -----
const PREVIEW_W = 48, PREVIEW_H = 36;
function drawCharPreview(q, key, t, active) {
    const ch = CHARS[key];
    q.clearRect(0, 0, PREVIEW_W, PREVIEW_H);
    // kameni pod (pomice se dok lik trci)
    const scroll = active ? Math.floor(t * 40) : 0;
    R(q, 0, 30, PREVIEW_W, 6, "#3a3d45");
    R(q, 0, 30, PREVIEW_W, 1, "#7d818b");
    R(q, 0, 35, PREVIEW_W, 1, "#24262c");
    for (let i = -1; i < 7; i++) {
        const bx = i * 8 - (scroll % 8);
        P(q, bx, 31, "#24262c"); P(q, bx, 32, "#24262c"); P(q, bx, 33, "#24262c"); P(q, bx, 34, "#24262c");
        P(q, bx + 4, 33, "#4d525d");
    }
    // lik: odabrani trci, ostali disu
    const fr = active ? ch.frames["run" + (Math.floor(t * 11) % 4)].r : ch.frames["idle" + (Math.floor(t * 1.6) % 2)].r;
    q.fillStyle = "rgba(0,0,0,0.3)"; q.fillRect(9, 30, 8, 1);
    q.drawImage(fr, 5, 14);
    // bacanje svakih 1.6 s
    const cyc = (t % 1.6) / 0.6, hx = 18, hy = 20;
    const s = { kind: ch.weapon, t: t, vx: 1 };
    if (cyc <= 1) {
        const u = cyc;
        let x = hx + u * 30, y = hy;
        if (s.kind === "star") y = hy + Math.sin(u * 10) * 2;
        else if (s.kind === "axe") { x = hx + u * 26; y = hy - 16 * u + 22 * u * u; }
        else if (s.kind === "potion") { x = hx + u * 22; y = hy - 12 * u + 21 * u * u; }
        else if (s.kind === "badge") x = hx + Math.sin(u * Math.PI) * 24;
        drawShotSprite(q, s, Math.round(x), Math.round(y));
    } else if (s.kind === "potion" && cyc < 1.45) {         // napitak se razbije u zeleni oblacic
        const k = (cyc - 1) / 0.45, cx = hx + 22, cy = 27;
        for (let i = 0; i < 8; i++) {
            const a = i / 8 * Math.PI * 2, r = 2 + k * 7;
            P(q, Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r * 0.7), i % 2 ? "#7cff6a" : "#c8ff9a");
        }
    }
}
