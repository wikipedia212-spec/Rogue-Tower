// ===== Rogue Tower - MOCI (kupuju se kod trgovca bodovima od ubijenih cudovista) =====
// Bodovi: obicno cudoviste 1, elitno 3, boss 10. Moci traju do pada (kao i nadogradnje).
// Svaka moc se kupuje jednom:
//  - Stit: obrani jedan udarac; ponovno se napuni nakon 5 super (boost) skokova
//  - Dupli skok: jedan dodatni skok u zraku (puni se doskokom)
//  - Sjenoviti trzaj (Shift): kratki brzi trzaj u stranu, za to vrijeme si neranjiv
//  - Udar o tlo (dolje u zraku): strmoglavi se dolje, udarni val pogodi cudovista oko tebe
//  - Vampirski zub: svakih 8 ubijenih cudovista vrati jedno srce
//  - Trazeci projektil: sve sto bacis skrece prema najblizem cudovistu
//  - Usporeno vrijeme (Q): svijet se 3 s krece upola sporije, a ti normalno - vise vremena za reakciju

const POWERS = {
    shield:  { name: "Guardian Shield", cost: 15, color: "#5ad8ff",
               desc: "Blocks one hit. Recharges after 5 super jumps." },
    airjump: { name: "Double Jump", cost: 20, color: "#b8ffd6",
               desc: "Jump once more in mid-air. Recharges when you land." },
    dash:    { name: "Shadow Dash", cost: 12, color: "#c49aff",
               desc: "SHIFT: a quick dash forward. You can't be hurt while dashing." },
    pound:   { name: "Ground Pound", cost: 14, color: "#ffb04a",
               desc: "DOWN in mid-air: slam down. The shockwave hits monsters near you." },
    vampire: { name: "Vampire Fang", cost: 18, color: "#ff5a6a",
               desc: "Every 8 monsters you defeat heal 1 heart." },
    seeker:  { name: "Seeker Throws", cost: 16, color: "#7affd0",
               desc: "Everything you throw curves toward the nearest monster." },
    slowmo:  { name: "Slow Motion", cost: 22, color: "#8ab4ff",
               desc: "Q: for 3 s the world moves at 40% speed - you don't. Recharges in 14 s." }
};
const POWER_ORDER = ["shield", "airjump", "dash", "pound", "vampire", "seeker", "slowmo"];
const SLOWMO_TIME = 3, SLOWMO_CD = 14, SLOWMO_SCALE = 0.4;
// koliko brzo tece vrijeme za svijet (cudovista, boss, projektili, platforme); igrac uvijek normalno
function worldScale() { return player && player.slowmoT > 0 ? SLOWMO_SCALE : 1; }
const SHIELD_CHARGE = 5;          // super skokova za punjenje stita
const VAMPIRE_KILLS = 8;          // ubijenih cudovista za jedno srce
const DASH_SPEED = 390, DASH_TIME = 0.17, DASH_CD = 1.4;
const POUND_SPEED = 540, POUND_RADIUS = 50;

function hasPower(k) { return !!(run && run.powers && run.powers[k]); }

// ----- bodovi -----
function addPoints(n, x, y) {
    if (!run) return;
    run.points = (run.points || 0) + n;
    chaosOnPoints(n);
    updatePointsHud(true);
    if (x !== undefined) floatText("+" + n, x, y, n >= 10 ? "#ffd24a" : "#e8d0ff");
}
const hudPoints = document.getElementById("hudPoints");
const hudPointsVal = document.getElementById("hudPointsVal");
function updatePointsHud(bump) {
    if (!hudPoints || !run) return;
    hudPointsVal.textContent = run.points || 0;
    if (bump) { hudPoints.classList.remove("bump"); void hudPoints.offsetWidth; hudPoints.classList.add("bump"); }
}

// mali leteci natpisi ("+1") u svijetu igre
let floatTexts = [];
function floatText(txt, x, y, col) { floatTexts.push({ txt, x, y, col, t: 0 }); }
function updateFloatTexts(dt) {
    floatTexts.forEach(f => { f.t += dt; f.y -= 22 * dt; });
    floatTexts = floatTexts.filter(f => f.t < 0.9);
}
function drawFloatTexts(camY) {
    floatTexts.forEach(f => {
        const a = f.t < 0.6 ? 1 : 1 - (f.t - 0.6) / 0.3;
        g.globalAlpha = Math.max(0, a);
        drawPixelText(f.txt, OX + Math.round(f.x), Math.round(f.y) - camY, f.col);
        g.globalAlpha = 1;
    });
}
// sitni pixel font 3x5 samo za znamenke i "+"
const MINI_FONT = {
    "0": ["111", "101", "101", "101", "111"], "1": ["010", "110", "010", "010", "111"], "2": ["111", "001", "111", "100", "111"],
    "3": ["111", "001", "111", "001", "111"], "4": ["101", "101", "111", "001", "001"], "5": ["111", "100", "111", "001", "111"],
    "6": ["111", "100", "111", "101", "111"], "7": ["111", "001", "010", "010", "010"], "8": ["111", "101", "111", "101", "111"],
    "9": ["111", "101", "111", "001", "111"], "+": ["000", "010", "111", "010", "000"]
};
function drawPixelText(txt, cx, y, col) {
    const w = txt.length * 4 - 1;
    let x = Math.round(cx - w / 2);
    for (const ch of txt) {
        const rows = MINI_FONT[ch];
        if (rows) rows.forEach((r, ry) => { for (let rx = 0; rx < 3; rx++) if (r[rx] === "1") { P(g, x + rx + 1, y + ry + 1, "#0b0c10"); } });
        if (rows) rows.forEach((r, ry) => { for (let rx = 0; rx < 3; rx++) if (r[rx] === "1") P(g, x + rx, y + ry, col); });
        x += 4;
    }
}

// poziva se iz killEnemy: bodovi + Vampirski zub
function onEnemyKilled(e) {
    if (!run || state !== "playing") return;
    const n = e.elite ? 3 : 1;
    chaosOnKill(e);                                   // kaos: lancana munja, roj
    addPoints(n, eCx(e), e.y - 4);
    if (hasPower("vampire")) {
        const v = run.powers.vampire;
        v.kills = Math.min(VAMPIRE_KILLS, v.kills + 1);
        if (v.kills >= VAMPIRE_KILLS && player.hp < player.maxHp) {
            v.kills = 0;
            player.hp++;
            updateHearts();
            Sound.play("vampHeal");
            spawn(pCx(), pCy(), 14, { col: ["#ff3a5a", "#ff9aaa", "#ffffff"], speed: 50, spread: 6.3, life: 0.6, grav: -60 });
        }
        updateRelicHud();
    }
}

// ----- kupnja -----
function buyPower(k) {
    const p = POWERS[k];
    if (!p || hasPower(k) || (run.points || 0) < p.cost) return false;
    run.points -= p.cost;
    run.powers[k] = k === "shield" ? { charged: true, charge: 0 } : (k === "vampire" ? { kills: 0 } : {});
    updatePointsHud(false);
    updateRelicHud();
    refreshPowerButtons();
    Sound.play("buyPower");
    return true;
}

// ----- Stit -----
// vraca true ako je stit progutao udarac
function shieldBlock(srcX) {
    if (!hasPower("shield")) return false;
    const s = run.powers.shield;
    if (!s.charged) return false;
    s.charged = false; s.charge = 0;
    player.invuln = 0.9;
    const dir = Math.sign(pCx() - srcX) || -player.facing;
    player.vx = dir * 120;
    player.vy = Math.min(player.vy, -160);
    player.onGround = false;
    player.standingPlatform = null;
    Sound.play("shieldBreak");
    shakeScreen(0.15);
    for (let i = 0; i < 18; i++) {
        const a = i / 18 * Math.PI * 2;
        spawn(pCx() + Math.cos(a) * 11, pCy() + Math.sin(a) * 11, 1, { col: ["#5ad8ff", "#c8f4ff", "#ffffff"], speed: 60, angle: a, spread: 0.4, life: 0.45 });
    }
    updateRelicHud();
    return true;
}
function onBoostJump() {
    if (!hasPower("shield")) return;
    const s = run.powers.shield;
    if (s.charged) return;
    s.charge++;
    if (s.charge >= SHIELD_CHARGE) {
        s.charged = true;
        Sound.play("shieldReady");
        spawn(pCx(), pCy(), 12, { col: ["#5ad8ff", "#ffffff"], speed: 40, spread: 6.3, life: 0.5 });
    }
    updateRelicHud();
}

// ----- Dupli skok -----
function tryAirJump() {
    if (!hasPower("airjump") || player.airJumpUsed || player.onGround || player.hook) return false;
    player.airJumpUsed = true;
    player.pounding = false;
    player.vy = -JUMP_V * 1.02 * adrenalineMul() * (player.slowT > 0 ? 0.85 : 1);
    Sound.play("airJump");
    // oblacic ispod nogu
    for (let i = 0; i < 10; i++) spawn(pCx() + (i - 4.5) * 1.4, player.y + PLAYER_H, 1, { col: ["#ffffff", "#d8f0ff", "#b8ffd6"], speed: 30, angle: Math.PI / 2 + (i - 4.5) * 0.25, spread: 0.3, life: 0.35 });
    return true;
}

// ----- Trzaj i udar o tlo: zahtjevi s tipkovnice / dodira -----
let powerReq = null;          // "dash" | "pound"
function hasDash() { return hasPower("dash") || hasChaos("overdash"); }
function requestPower(k) { if (state === "playing" && (k === "dash" ? hasDash() : hasPower(k))) powerReq = k; }

function updatePowers(dt, hooking) {
    if (player.dashCd > 0) player.dashCd -= dt;
    if (player.slowmoCd > 0) player.slowmoCd -= dt;
    if (player.slowmoT > 0) { player.slowmoT -= dt; if (player.slowmoT <= 0) Sound.play("slowOut"); }
    if (powerReq === "slowmo" && player.slowmoCd <= 0 && player.slowmoT <= 0) {
        player.slowmoT = SLOWMO_TIME; player.slowmoCd = SLOWMO_CD + SLOWMO_TIME;
        Sound.play("slowIn");
    }
    if (powerReq === "dash" && player.dashCd <= 0 && player.dashT <= 0 && !hooking) {
        player.dashT = DASH_TIME * (hasChaos("overdash") ? 3 : 1); player.dashCd = DASH_CD; player.dashDir = player.facing;
        player.pounding = false;
        Sound.play("shadowDash");
    }
    if (powerReq === "pound" && !player.onGround && !player.pounding && !hooking && player.dashT <= 0) {
        player.pounding = true;
        player.vy = Math.max(player.vy, POUND_SPEED * 0.7);
        Sound.play("poundStart");
    }
    powerReq = null;
    let dashing = false;
    if (player.dashT > 0) {
        player.dashT -= dt;
        const d = player.dashDir;
        const atWall = d < 0 ? player.x <= INNER_L + 0.5 : player.x + PLAYER_W >= INNER_R - 0.5;
        if (atWall && hasChaos("overdash")) {           // Prekomjerni trzaj: odbije se od zida i nastavi
            player.dashDir = -d; player.facing = -d; player.vx = -d * DASH_SPEED; player.vy = 0; dashing = true;
            Sound.play("boing");
        } else if (atWall) player.dashT = 0;
        else {
            player.vx = d * DASH_SPEED;
            player.vy = 0;
            dashing = true;
            player.trail.push({ x: player.x, y: player.y, life: 0.25, dash: true });
        }
        if (player.dashT <= 0) player.vx = player.dashDir * Math.min(DASH_SPEED, effectiveMaxRunSpeed());
    }
    if (player.pounding) {
        if (player.vy < 0 || player.onGround) player.pounding = false;
        else { player.vx = 0; player.vy = Math.max(player.vy, POUND_SPEED); }
    }
    return dashing;
}

// doskok nakon udara o tlo: udarni val
function poundImpact() {
    player.pounding = false;
    const cx = pCx(), feet = player.y + PLAYER_H;
    Sound.play("pound");
    shakeScreen(0.3);
    spawn(cx, feet, 18, { col: DUST, speed: 90, angle: -Math.PI / 2, spread: 2.6, life: 0.45, jitter: 10 });
    for (let i = 0; i < 2; i++) spawn(cx, feet - 1, 8, { col: ["#ffb04a", "#ffe08a", "#ffffff"], speed: 120, angle: i ? 0 : Math.PI, spread: 0.25, life: 0.3 });
    enemies.forEach(e => {
        if (e.dead || e.intang) return;
        const hb = EN[e.type].box ? EN[e.type].box(e) : e;
        if (!hb) return;
        const dx = Math.abs(hb.x + hb.w / 2 - cx), dy = feet - (hb.y + hb.h);
        if (dx < POUND_RADIUS + hb.w / 2 && dy > -16 && dy < 26) weaponHit(e, hb);
    });
    if (boss && !boss.dying) {
        const def = BOSS_DEFS[boss.type], hb = def.box(boss);
        if (hb && Math.abs(hb.x + hb.w / 2 - cx) < POUND_RADIUS + hb.w / 2 && Math.abs(hb.y + hb.h - feet) < 30 && def.vulnerable(boss) && boss.inv <= 0) hitBoss(boss);
    }
}

// ----- dodirni gumbi za trzaj i udar (vide se samo kad imas moc) -----
function refreshPowerButtons() {
    const bd = document.getElementById("btnDash"), bp = document.getElementById("btnPound");
    if (bd) bd.hidden = !hasDash();
    const br = document.getElementById("btnRocket");
    if (br) br.hidden = !hasChaos("rocket");
    const bs = document.getElementById("btnSlow");
    if (bs) bs.hidden = !hasPower("slowmo");
    if (bp) bp.hidden = !hasPower("pound");
}

// ----- efekti oko igraca -----
function drawPowerFx(camY) {
    if (!run || !player) return;
    const cx = OX + Math.round(pCx()), cy = Math.round(pCy()) - camY;
    if (hasPower("shield") && run.powers.shield.charged) {
        const r = 11 + Math.round(Math.sin(time * 4));
        g.globalAlpha = 0.5 + Math.sin(time * 6) * 0.15;
        for (let i = 0; i < 28; i++) {
            const a = i / 28 * Math.PI * 2 + time * 0.8;
            P(g, Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), i % 4 === 0 ? "#ffffff" : "#5ad8ff");
        }
        g.globalAlpha = 0.12;
        g.fillStyle = "#5ad8ff";
        g.beginPath(); g.arc(cx, cy, r - 1, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 1;
    }
    if (player.pounding) {
        for (let i = 0; i < 3; i++) R(g, cx - 6 + i * 5, cy - 14 - ((time * 90 + i * 7) % 10), 1, 5, "#ffe08a");
    }
    // traka cooldowna trzaja
    if (hasDash() && player.dashCd > 0 && player.dashT <= 0) {
        const bw = 12, bx = cx - 6, by = cy + 13;
        R(g, bx - 1, by - 1, bw + 2, 3, "#0a0b10");
        R(g, bx, by, Math.round(bw * (1 - player.dashCd / DASH_CD)), 1, "#c49aff");
    }
    // traka usporenog vremena: dok traje se prazni, a zatim se puni (cooldown)
    if (hasPower("slowmo") && (player.slowmoT > 0 || player.slowmoCd > 0)) {
        const bw = 12, bx = cx - 6, by = cy + 16;
        const k = player.slowmoT > 0 ? player.slowmoT / SLOWMO_TIME : 1 - player.slowmoCd / (SLOWMO_CD + SLOWMO_TIME);
        R(g, bx - 1, by - 1, bw + 2, 3, "#0a0b10");
        R(g, bx, by, Math.max(0, Math.round(bw * k)), 1, player.slowmoT > 0 ? "#ffffff" : "#8ab4ff");
    }
}

// usporeno vrijeme: plavkasti filter i "kazaljke" na rubovima ekrana
function drawSlowmoFx() {
    if (!player || !(player.slowmoT > 0)) return;
    const fade = Math.min(1, player.slowmoT * 3, (SLOWMO_TIME - player.slowmoT) * 6);
    g.globalAlpha = 0.16 * fade; g.fillStyle = "#3a6aff"; g.fillRect(0, 0, VW, VH);
    g.globalAlpha = 0.5 * fade;
    for (let i = 0; i < 8; i++) {                                  // okomite pruge koje polako klize
        const y = ((time * 20 + i * VH / 8) % VH) | 0;
        R(g, OX + INNER_L - 2, y, 2, 6, "#8ab4ff"); R(g, OX + INNER_R, y, 2, 6, "#8ab4ff");
    }
    g.globalAlpha = 1;
}

// ----- trgovina: dio s mocima -----
let powerCards = [];
function renderPowerShop() {
    const box = document.getElementById("runShopPowers");
    if (!box) return;
    document.getElementById("runShopPoints").textContent = run.points || 0;
    const list = document.getElementById("runShopPowerList");
    list.innerHTML = "";
    powerCards = [];
    POWER_ORDER.forEach(k => {
        const p = POWERS[k];
        const owned = hasPower(k), poor = !owned && (run.points || 0) < p.cost;
        const card = document.createElement("button");
        card.className = "pcard" + (owned ? " owned" : "") + (poor ? " poor" : "");
        card.style.setProperty("--pc", p.color);
        card.disabled = owned;
        const cv = document.createElement("canvas");
        cv.width = 32; cv.height = 32; cv.className = "pcard-icon";
        const nm = document.createElement("div"); nm.className = "pcard-name"; nm.textContent = p.name;
        const ds = document.createElement("div"); ds.className = "pcard-desc"; ds.textContent = p.desc;
        const pr = document.createElement("div"); pr.className = "pcard-price";
        pr.innerHTML = owned ? "OWNED" : '<span class="pts-ico"></span>' + p.cost;
        card.append(cv, nm, ds, pr);
        card.addEventListener("click", () => {
            if (owned) return;
            if (poor) { Sound.play("hookMiss"); card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake"); return; }
            if (buyPower(k)) renderPowerShop();
        });
        list.appendChild(card);
        powerCards.push({ q: cv.getContext("2d"), k, seed: powerCards.length * 1.3 });
    });
}
function animatePowerCards() {
    powerCards.forEach(pc => drawPowerIcon(pc.q, pc.k, time + pc.seed));
}

function drawPowerIcon(q, k, t) {
    q.imageSmoothingEnabled = false;
    const p = POWERS[k];
    q.fillStyle = "#121318"; q.fillRect(0, 0, 32, 32);
    q.fillStyle = p.color; q.globalAlpha = 0.1; q.fillRect(0, 0, 32, 32); q.globalAlpha = 1;
    const px = (x, y, c) => { q.fillStyle = c; q.fillRect(Math.round(x), Math.round(y), 1, 1); };
    const fr = curFrames();
    if (k === "shield") {
        // lik u mjehuru; 5 tockica se puni, pa mjehur zasja
        const ph = (t * 0.5) % 1, filled = Math.min(5, Math.floor(ph * 7));
        q.drawImage(fr.idle0.r, 8, 7);
        const full = filled >= 5;
        for (let i = 0; i < 32; i++) {
            const a = i / 32 * Math.PI * 2 + t;
            px(16 + Math.cos(a) * 12, 15 + Math.sin(a) * 12, full ? (i % 4 ? "#5ad8ff" : "#ffffff") : (i % 3 ? "rgba(90,216,255,0.25)" : "rgba(90,216,255,0.5)"));
        }
        for (let i = 0; i < 5; i++) q.fillStyle = i < filled ? "#5ad8ff" : "#2a3440", q.fillRect(7 + i * 4, 29, 3, 2);
    } else if (k === "airjump") {
        const ph = (t * 0.9) % 1;
        const y = 18 - Math.sin(Math.min(1, ph * 2) * Math.PI) * 8 - (ph > 0.5 ? Math.sin((ph - 0.5) * 2 * Math.PI) * 8 : 0);
        q.drawImage(fr.jump.r, 8, Math.round(y - 4));
        if (ph > 0.5 && ph < 0.7) for (let i = 0; i < 5; i++) px(12 + i * 2, y + 13 + (i % 2), "#ffffff");
        R(q, 4, 28, 24, 2, "#3a3d45");
    } else if (k === "dash") {
        const ph = (t * 1.2) % 1, x = -6 + ph * 34;
        for (let i = 1; i < 4; i++) { q.globalAlpha = 0.25 / i * 2; q.drawImage(fr.run1.r, Math.round(x - i * 6), 9); }
        q.globalAlpha = 1;
        q.drawImage(fr.run1.r, Math.round(x), 9);
        for (let i = 0; i < 3; i++) R(q, Math.round(x - 10 - i * 3), 12 + i * 4, 6, 1, "#c49aff");
        R(q, 0, 26, 32, 2, "#3a3d45");
    } else if (k === "pound") {
        const ph = (t * 0.8) % 1;
        const y = ph < 0.55 ? -14 + ph / 0.55 * 26 : 12;
        q.drawImage(fr.fall0.r, 8, Math.round(y));
        R(q, 0, 28, 32, 2, "#3a3d45");
        if (ph >= 0.55) {
            const w = (ph - 0.55) / 0.45;
            for (let i = 0; i < 4; i++) { px(16 - 4 - w * 12 - i, 27 - i % 2, "#ffb04a"); px(16 + 3 + w * 12 + i, 27 - i % 2, "#ffb04a"); }
            q.globalAlpha = 1 - w; R(q, 4, 26, 24, 1, "#ffe08a"); q.globalAlpha = 1;
        }
    } else if (k === "vampire") {
        // zub koji kapne u srce
        const ph = (t * 0.7) % 1;
        q.fillStyle = "#eef0f4"; q.fillRect(11, 4, 10, 3);
        q.fillRect(12, 7, 2, 4); q.fillRect(12, 11, 1, 2); q.fillRect(18, 7, 2, 4); q.fillRect(19, 11, 1, 2);
        const dy = 13 + ph * 8;
        if (ph < 0.8) { px(19, dy, "#ff2a4a"); px(19, dy + 1, "#c8102a"); }
        const beat = ph > 0.8 ? 1 : 0;
        q.drawImage(HEART_FULL, 9 - beat, 19 - beat, 14 + beat * 2, 12 + beat * 2);
    } else if (k === "seeker") {
        // projektil leti u luku i pogodi sismisa koji nije u ravnoj liniji
        const ph = (t * 0.8) % 1;
        const bx = 24, by = 8 + Math.sin(t * 3) * 2;
        R(q, bx - 3, by, 7, 2, "#3b2a44"); px(bx - 4, by - 1, "#3b2a44"); px(bx + 4, by - 1, "#3b2a44"); px(bx - 1, by, "#ff3a3a"); px(bx + 1, by, "#ff3a3a");
        q.drawImage(fr.idle0.r, 1, 15);
        for (let i = 0; i < 12; i++) {                         // zakrivljeni trag
            const u = Math.max(0, ph - i * 0.03);
            const x = 10 + u * (bx - 10), y = 20 - Math.sin(u * Math.PI * 0.5) * (20 - by) - Math.sin(u * Math.PI) * 4;
            px(x, y, i === 0 ? "#ffffff" : (i < 5 ? "#7affd0" : "rgba(122,255,208,0.35)"));
        }
        R(q, 0, 30, 32, 2, "#3a3d45");
    } else if (k === "slowmo") {
        // sat s kazaljkom koja se vrti sve sporije + plavi valovi
        const ph = (t * 0.5) % 1, sp = ph < 0.5 ? 1 : 0.25;
        for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; px(16 + Math.cos(a) * 10, 16 + Math.sin(a) * 10, i % 7 === 0 ? "#ffffff" : "#8ab4ff"); }
        const a = t * 6 * sp - Math.PI / 2;
        for (let r = 0; r < 8; r++) px(16 + Math.cos(a) * r, 16 + Math.sin(a) * r, "#ffffff");
        for (let r = 0; r < 5; r++) px(16 + Math.cos(a * 0.08 - 1) * r, 16 + Math.sin(a * 0.08 - 1) * r, "#8ab4ff");
        if (sp < 1) { q.globalAlpha = 0.25; q.fillStyle = "#3a6aff"; q.fillRect(0, 0, 32, 32); q.globalAlpha = 1; }
    }
}

// ----- crveni obrub cudovista koja upravo napadaju (lakse ih je uociti) -----
const DANGER_STATES = { bat: ["alert", "dive"], spider: ["down", "aim"], ghost: ["lunge"], harpy: ["aim", "swoop"] };
function isAttacking(e) { const s = DANGER_STATES[e.type]; return !!s && !(e.frozen > 0) && s.indexOf(e.state) >= 0; }

// ikona bodova: mala ljubicasta dusica (plamicak) - pixel art, bez emojija
const PTS_ICON = spriteFromStrings([
    "...k....", "..kPk...", "..kPPk..", ".kPpPk..", ".kpWpPk.", "kpWWWpk.", "kpWkWpk.", ".kpppk..", "..kkk..."
], { k: "#1a0a24", P: "#e8b0ff", p: "#a64aff", W: "#ffffff" });
document.documentElement.style.setProperty("--pts-icon", "url(" + PTS_ICON.toDataURL() + ")");
// ikone za dodirne gumbe trzaja i udara
(function () {
    const mk = (fn) => { const { c, g: q } = makeCanvas(11, 11); fn(q); return "url(" + c.toDataURL() + ")"; };
    const dash = mk(q => { R(q, 1, 3, 6, 1, "#c49aff"); R(q, 0, 5, 7, 1, "#c49aff"); R(q, 1, 7, 6, 1, "#c49aff"); R(q, 7, 2, 2, 7, "#ffffff"); R(q, 9, 4, 1, 3, "#ffffff"); });
    const pound = mk(q => { R(q, 4, 0, 3, 5, "#ffb04a"); R(q, 2, 4, 7, 1, "#ffb04a"); R(q, 3, 5, 5, 1, "#ffb04a"); R(q, 4, 6, 3, 1, "#ffb04a"); R(q, 5, 7, 1, 1, "#ffb04a"); R(q, 0, 9, 11, 2, "#ffffff"); });
    document.documentElement.style.setProperty("--dash-icon", dash);
    document.documentElement.style.setProperty("--pound-icon", pound);
    const slow = mk(q => { for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; R(q, Math.round(5 + Math.cos(a) * 4.5), Math.round(5 + Math.sin(a) * 4.5), 1, 1, "#8ab4ff"); } R(q, 5, 2, 1, 4, "#ffffff"); R(q, 5, 5, 3, 1, "#ffffff"); });
    document.documentElement.style.setProperty("--slow-icon", slow);
})();
