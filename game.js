// ===== Rogue Tower =====
// Icy Tower-stil vertikalni climber: gradis brzinu trcanjem pa skaces sto vise mozes,
// uz roguelike sloj - novcici preživljavaju pad kao trajna valuta (essence), a tijekom
// jednog pokusaja mozes pokupiti nasumicni relikt koji mijenja pravila do kraja tog pokusaja.

// ===== CANVAS =====
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
let W = 0, H = 0;

function resize() {
    W = canvas.width = window.innerWidth;
    H = canvas.height = window.innerHeight;
}
window.addEventListener("resize", resize);
resize();

// ===== PERZISTENCIJA (essence, best height, trajne nadogradnje) =====
const UPGRADES = {
    secondwind: { name: "Second Wind Charm", desc: "+1 free Second Wind charge at the start of each run", maxLevel: 3, baseCost: 30, costStep: 25 },
    momentum:   { name: "Momentum Training", desc: "Builds running speed faster", maxLevel: 3, baseCost: 25, costStep: 20 },
    luck:       { name: "Lucky Charm", desc: "Coins appear more often", maxLevel: 3, baseCost: 20, costStep: 18 },
    lightfeet:  { name: "Light Feet", desc: "Slightly lower gravity - easier jumps", maxLevel: 3, baseCost: 35, costStep: 30 }
};

let totalEssence = 0;
let bestHeightM = 0;
let upgradeLevels = {};

function loadMeta() {
    try { totalEssence = parseInt(localStorage.getItem("roguetower_essence"), 10) || 0; } catch (e) { totalEssence = 0; }
    try { bestHeightM = parseFloat(localStorage.getItem("roguetower_best_height")) || 0; } catch (e) { bestHeightM = 0; }
    try {
        const raw = localStorage.getItem("roguetower_upgrades");
        upgradeLevels = raw ? JSON.parse(raw) : {};
    } catch (e) { upgradeLevels = {}; }
    Object.keys(UPGRADES).forEach(k => { if (!upgradeLevels[k]) upgradeLevels[k] = 0; });
}

function saveMeta() {
    try { localStorage.setItem("roguetower_essence", String(totalEssence)); } catch (e) {}
    try { localStorage.setItem("roguetower_best_height", String(bestHeightM)); } catch (e) {}
    try { localStorage.setItem("roguetower_upgrades", JSON.stringify(upgradeLevels)); } catch (e) {}
}

function upgradeCost(key) {
    const def = UPGRADES[key];
    const lvl = upgradeLevels[key] || 0;
    return def.baseCost + def.costStep * lvl;
}

loadMeta();

// ===== TUNABLES =====
const BASE_GRAVITY = 1700;             // px/s^2
const JUMP_VELOCITY = 880;             // px/s (negativna brzina prema gore)
const MOVE_ACCEL = 1400;               // px/s^2
const MOVE_DECEL = 1700;               // px/s^2 kad nema inputa
const MOVE_MAX_SPEED_BASE = 220;       // px/s - bez izgradjenog zaleta
const MOVE_MAX_SPEED_RUN = 420;        // px/s - puni zalet
const RUN_BUILD_TIME_BASE = 1.1;       // s drzanja smjera do punog zaleta
const PIXELS_PER_METER = 20;
const ROW_SPACING_MIN = 60;
const ROW_SPACING_MAX = 85;
const MAX_ROW_X_OFFSET = 200;
const PLAYER_W = 30, PLAYER_H = 42;
const JUMP_BUFFER = 0.12;              // s - koliko dugo se pamti pritisak skoka prije slijetanja
const CRUMBLE_DELAY = 0.35;            // s dok trule platforma ne nestane

const RELIC_POOL = ["feather", "magnet", "adrenaline", "secondwind", "greed"];
const RELIC_INFO = {
    feather:     { label: "🪶 Feather", desc: "Lower gravity - float longer" },
    magnet:      { label: "🧲 Magnet", desc: "Coins pulled in from afar" },
    adrenaline:  { label: "⚡ Adrenaline", desc: "Bigger, faster jumps" },
    secondwind:  { label: "💫 Second Wind", desc: "+1 charge: survive a fall" },
    greed:       { label: "💰 Greed", desc: "2x coins, narrower platforms" }
};

// ===== STANJE IGRE =====
let state = "menu"; // menu | playing | gameover
let player, platforms, camera, run;

function effectiveGravity() {
    const lightfeetLvl = upgradeLevels.lightfeet || 0;
    let g = BASE_GRAVITY * (1 - 0.05 * lightfeetLvl);
    if (run && run.relics.feather) g *= 0.7;
    return g;
}

function effectiveJumpVelocity() {
    let v = JUMP_VELOCITY;
    if (run && run.relics.adrenaline) v *= 1.15;
    return v;
}

function effectiveMaxRunSpeed() {
    let v = MOVE_MAX_SPEED_RUN;
    if (run && run.relics.adrenaline) v *= 1.15;
    return v;
}

function runBuildTime() {
    const lvl = upgradeLevels.momentum || 0;
    return RUN_BUILD_TIME_BASE * (1 - 0.18 * lvl);
}

// ===== NOVI POKUSAJ (run) =====
function resetRun() {
    const groundY = 0;
    player = {
        x: W / 2 - PLAYER_W / 2,
        y: groundY - PLAYER_H,
        prevY: groundY - PLAYER_H,
        vx: 0,
        vy: 0,
        onGround: true,
        runDir: 0,
        runTime: 0,
        standingPlatform: null
    };

    camera = { top: groundY - H + 10 };

    run = {
        coins: 0,
        maxHeightPx: 0,
        lastLandedRow: 0,
        combo: 0,
        relics: { feather: false, magnet: false, adrenaline: false, greed: false },
        secondWindCharges: upgradeLevels.secondwind || 0,
        nextRelicRow: 10 + Math.floor(Math.random() * 6),
        highestGeneratedRow: 0
    };

    run.lastRowY = 0;

    platforms = [];
    // startna platforma pod igracem
    platforms.push(makePlatform(0, 0, W / 2 - 70, 140, "normal"));
    generateUpTo(30);
}

function makePlatform(row, y, x, width, type) {
    const p = { row, x, y, width, type, crumbleTimer: null, removed: false };
    if (type === "moving") {
        p.minX = Math.max(10, x - 90);
        p.maxX = Math.min(W - width - 10, x + 90);
        p.vx = (Math.random() < 0.5 ? -1 : 1) * (60 + Math.random() * 50);
    }
    // novcic iznad platforme
    const luckLvl = upgradeLevels.luck || 0;
    const coinChance = 0.30 + 0.06 * luckLvl;
    if (row > 0 && Math.random() < coinChance) {
        p.coin = { x: x + width / 2, y: p.y - 34, taken: false };
    }
    return p;
}

let rowSpacingCache = {};
function rowSpacingForRow(row) {
    if (rowSpacingCache[row] === undefined) {
        rowSpacingCache[row] = ROW_SPACING_MIN + Math.random() * (ROW_SPACING_MAX - ROW_SPACING_MIN);
    }
    return rowSpacingCache[row];
}

function difficultyT(row) {
    return Math.min(1, row / 180);
}

function pickPlatformType(row) {
    const t = difficultyT(row);
    const hazardChance = 0.35 * t;
    if (row < 8) return "normal";
    const r = Math.random();
    if (r < hazardChance * 0.4) return "crumbling";
    if (r < hazardChance * 0.7) return "moving";
    if (r < hazardChance) return "bouncy";
    return "normal";
}

function generateUpTo(targetRow) {
    let lastX = platforms.length ? platforms[platforms.length - 1].x + platforms[platforms.length - 1].width / 2 : W / 2;
    let startRow = run.highestGeneratedRow + 1;
    for (let row = startRow; row <= targetRow; row++) {
        const t = difficultyT(row);
        const width = Math.max(55, (150 - 55 * t) - Math.random() * 20);
        let x = lastX + (Math.random() * 2 - 1) * MAX_ROW_X_OFFSET;
        x = Math.max(20, Math.min(W - width - 20, x));
        const type = pickPlatformType(row);
        const y = run.lastRowY - rowSpacingForRow(row);
        run.lastRowY = y;
        const plat = makePlatform(row, y, x, width, type);

        if (row === run.nextRelicRow) {
            plat.relic = { taken: false };
            run.nextRelicRow = row + 10 + Math.floor(Math.random() * 7);
        }

        platforms.push(plat);
        lastX = x + width / 2;
    }
    run.highestGeneratedRow = Math.max(run.highestGeneratedRow, targetRow);
}

// ===== INPUT =====
const keys = { left: false, right: false };
let jumpBufferTimer = 0;

window.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = true;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = true;
    if (e.key === " " || e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
        jumpBufferTimer = JUMP_BUFFER;
    }
});
window.addEventListener("keyup", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = false;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = false;
});

function bindTouchButton(el, onDown, onUp) {
    el.addEventListener("touchstart", (e) => { e.preventDefault(); onDown(); }, { passive: false });
    el.addEventListener("touchend", (e) => { e.preventDefault(); onUp && onUp(); }, { passive: false });
    el.addEventListener("mousedown", onDown);
    el.addEventListener("mouseup", () => onUp && onUp());
    el.addEventListener("mouseleave", () => onUp && onUp());
}

const btnLeft = document.getElementById("btnLeft");
const btnRight = document.getElementById("btnRight");
const btnJump = document.getElementById("btnJump");
bindTouchButton(btnLeft, () => keys.left = true, () => keys.left = false);
bindTouchButton(btnRight, () => keys.right = true, () => keys.right = false);
bindTouchButton(btnJump, () => jumpBufferTimer = JUMP_BUFFER);

// ===== UI / EKRANI =====
const screens = {
    main: document.getElementById("screen-main"),
    shop: document.getElementById("screen-shop"),
    how: document.getElementById("screen-how"),
    gameover: document.getElementById("screen-gameover")
};
const hud = document.getElementById("hud");
const touchControls = document.getElementById("touchControls");
const hudHeight = document.getElementById("hudHeight");
const hudCoins = document.getElementById("hudCoins");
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
    document.getElementById("totalEssence").textContent = "🪙 " + totalEssence;
}

function goMainMenu() {
    state = "menu";
    hud.hidden = true;
    touchControls.hidden = true;
    updateMainScreenStats();
    showScreen("main");
}

function startRun() {
    state = "playing";
    resetRun();
    showScreen(null);
    hud.hidden = false;
    touchControls.hidden = !isTouchDevice();
    hudRelic.hidden = true;
}

function endRun() {
    state = "gameover";
    const heightM = Math.floor(run.maxHeightPx / PIXELS_PER_METER);
    totalEssence += run.coins;
    let isRecord = false;
    if (heightM > bestHeightM) { bestHeightM = heightM; isRecord = true; }
    saveMeta();

    document.getElementById("finalHeight").textContent = heightM;
    document.getElementById("finalCoins").textContent = run.coins;
    document.getElementById("newRecord").hidden = !isRecord;

    hud.hidden = true;
    touchControls.hidden = true;
    showScreen("gameover");
}

document.getElementById("btnStart").addEventListener("click", startRun);
document.getElementById("btnRetry").addEventListener("click", startRun);
document.getElementById("btnGoMain").addEventListener("click", goMainMenu);
document.getElementById("btnHow").addEventListener("click", () => showScreen("how"));
document.getElementById("btnHowBack").addEventListener("click", () => showScreen("main"));
document.getElementById("btnShop").addEventListener("click", () => { renderShop(); showScreen("shop"); });
document.getElementById("btnShopBack").addEventListener("click", () => { updateMainScreenStats(); showScreen("main"); });

function renderShop() {
    document.getElementById("shopEssence").textContent = totalEssence;
    const list = document.getElementById("shopList");
    list.innerHTML = "";
    Object.keys(UPGRADES).forEach(key => {
        const def = UPGRADES[key];
        const lvl = upgradeLevels[key] || 0;
        const maxed = lvl >= def.maxLevel;
        const cost = upgradeCost(key);

        const item = document.createElement("div");
        item.className = "shop-item" + (maxed ? " maxed" : "");

        const info = document.createElement("div");
        info.className = "shop-item-info";
        const name = document.createElement("div");
        name.className = "shop-item-name";
        name.textContent = def.name + " Lv." + lvl + "/" + def.maxLevel;
        const desc = document.createElement("div");
        desc.className = "shop-item-desc";
        desc.textContent = def.desc;
        info.appendChild(name);
        info.appendChild(desc);

        const btn = document.createElement("button");
        btn.textContent = maxed ? "MAX" : ("🪙 " + cost);
        btn.disabled = maxed || totalEssence < cost;
        btn.addEventListener("click", () => {
            if (upgradeLevels[key] >= def.maxLevel) return;
            const c = upgradeCost(key);
            if (totalEssence < c) return;
            totalEssence -= c;
            upgradeLevels[key] = (upgradeLevels[key] || 0) + 1;
            saveMeta();
            renderShop();
        });

        item.appendChild(info);
        item.appendChild(btn);
        list.appendChild(item);
    });
}

// ===== COMBO POPUP =====
let comboPopTimer = null;
function showComboPopup(skip, bonus) {
    comboPop.textContent = "COMBO x" + (skip + 1) + "  +" + bonus;
    comboPop.hidden = false;
    comboPop.classList.remove("show");
    void comboPop.offsetWidth;
    comboPop.classList.add("show");
    if (comboPopTimer) clearTimeout(comboPopTimer);
    comboPopTimer = setTimeout(() => { comboPop.hidden = true; }, 750);
}

function grantRelic(key) {
    if (key === "secondwind") {
        run.secondWindCharges++;
    } else {
        run.relics[key] = true;
    }
    updateRelicHud();
}

function updateRelicHud() {
    const active = [];
    RELIC_POOL.forEach(k => {
        if (k === "secondwind") {
            if (run.secondWindCharges > 0) active.push(RELIC_INFO.secondwind.label + " x" + run.secondWindCharges);
        } else if (run.relics[k]) {
            active.push(RELIC_INFO[k].label);
        }
    });
    if (active.length) {
        hudRelic.hidden = false;
        hudRelic.textContent = active.join("   ");
    } else {
        hudRelic.hidden = true;
    }
}

// ===== GLAVNA PETLJA =====
let lastT = performance.now();

function frame(t) {
    let dt = (t - lastT) / 1000;
    lastT = t;
    if (dt > 0.05) dt = 0.05; // sprjecava skok fizike nakon pauze taba

    if (state === "playing") {
        update(dt);
        render();
    }
    requestAnimationFrame(frame);
}

function update(dt) {
    // horizontalno kretanje + izgradnja zaleta
    const dir = (keys.left ? -1 : 0) + (keys.right ? 1 : 0);
    if (dir !== 0) {
        if (dir === player.runDir) {
            player.runTime += dt;
        } else {
            player.runDir = dir;
            player.runTime = 0;
        }
        const buildT = runBuildTime();
        const speedT = Math.min(1, player.runTime / buildT);
        const maxSpeed = MOVE_MAX_SPEED_BASE + (effectiveMaxRunSpeed() - MOVE_MAX_SPEED_BASE) * speedT;
        player.vx += dir * MOVE_ACCEL * dt;
        if (Math.abs(player.vx) > maxSpeed) player.vx = Math.sign(player.vx) * maxSpeed;
    } else {
        player.runDir = 0;
        player.runTime = 0;
        const decel = MOVE_DECEL * dt;
        if (Math.abs(player.vx) <= decel) player.vx = 0;
        else player.vx -= Math.sign(player.vx) * decel;
    }

    if (jumpBufferTimer > 0) jumpBufferTimer -= dt;

    // skok
    if (player.onGround && jumpBufferTimer > 0) {
        player.vy = -effectiveJumpVelocity();
        player.onGround = false;
        player.standingPlatform = null;
        jumpBufferTimer = 0;
    }

    // gravitacija
    player.vy += effectiveGravity() * dt;
    player.prevY = player.y;
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    if (player.x < 0) { player.x = 0; player.vx = 0; }
    if (player.x > W - PLAYER_W) { player.x = W - PLAYER_W; player.vx = 0; }

    // jasi na pokretnoj platformi
    if (player.onGround && player.standingPlatform && player.standingPlatform.type === "moving" && !player.standingPlatform.removed) {
        player.x += player.standingPlatform.vx * dt;
    }

    // provjera slijetanja (samo dok pada)
    if (player.vy >= 0) {
        for (let i = 0; i < platforms.length; i++) {
            const p = platforms[i];
            if (p.removed || p.type === "crumbling" && p.crumbleTimer !== null) continue;
            const prevBottom = player.prevY + PLAYER_H;
            const newBottom = player.y + PLAYER_H;
            if (prevBottom <= p.y && newBottom >= p.y &&
                player.x + PLAYER_W > p.x && player.x < p.x + p.width) {
                landOn(p);
                break;
            }
        }
    }

    // pokretne platforme
    platforms.forEach(p => {
        if (p.type === "moving" && !p.removed) {
            p.x += p.vx * dt;
            if (p.x < p.minX) { p.x = p.minX; p.vx *= -1; }
            if (p.x > p.maxX) { p.x = p.maxX; p.vx *= -1; }
        }
        if (p.type === "crumbling" && p.crumbleTimer !== null) {
            p.crumbleTimer -= dt;
            if (p.crumbleTimer <= 0) p.removed = true;
        }
    });

    // pokupljeni novcici / relikti
    const magnetRadius = run.relics.magnet ? 90 : 26;
    platforms.forEach(p => {
        if (p.coin && !p.coin.taken) {
            const dx = (p.coin.x) - (player.x + PLAYER_W / 2);
            const dy = (p.coin.y) - (player.y + PLAYER_H / 2);
            if (Math.sqrt(dx * dx + dy * dy) < magnetRadius) {
                p.coin.taken = true;
                run.coins += run.relics.greed ? 2 : 1;
            }
        }
        if (p.relic && !p.relic.taken) {
            const dx = (p.x + p.width / 2) - (player.x + PLAYER_W / 2);
            const dy = (p.y - 30) - (player.y + PLAYER_H / 2);
            if (Math.sqrt(dx * dx + dy * dy) < 34) {
                p.relic.taken = true;
                const key = RELIC_POOL[Math.floor(Math.random() * RELIC_POOL.length)];
                grantRelic(key);
            }
        }
    });

    // visina / kamera
    const heightPx = -player.y;
    if (heightPx > run.maxHeightPx) run.maxHeightPx = heightPx;

    const followOffset = H * 0.42;
    camera.top = Math.min(camera.top, player.y - followOffset);

    // generiraj nove redove kad se priblizimo vrhu generiranog podrucja
    const topRowNeeded = Math.ceil((-(camera.top) + H) / ROW_SPACING_MIN) + 10;
    if (topRowNeeded > run.highestGeneratedRow) generateUpTo(topRowNeeded);

    // ocisti platforme daleko ispod kamere
    const cleanupY = camera.top + H + 300;
    platforms = platforms.filter(p => p.y < cleanupY);

    // smrt: pao ispod vidljivog ekrana
    const screenBottom = camera.top + H;
    if (player.y > screenBottom + 60) {
        if (run.secondWindCharges > 0) {
            run.secondWindCharges--;
            updateRelicHud();
            // vrati igraca na najblizu vidljivu platformu, veliki odskok prema gore
            let best = null, bestDist = Infinity;
            platforms.forEach(p => {
                if (p.removed) return;
                const d = Math.abs(p.y - camera.top - H * 0.5);
                if (d < bestDist) { bestDist = d; best = p; }
            });
            if (best) {
                player.x = Math.max(0, Math.min(W - PLAYER_W, best.x + best.width / 2 - PLAYER_W / 2));
                player.y = best.y - PLAYER_H - 4;
            }
            player.vy = -effectiveJumpVelocity() * 1.1;
            player.vx = 0;
            player.onGround = false;
        } else {
            endRun();
            return;
        }
    }

    // HUD
    hudHeight.textContent = Math.floor(run.maxHeightPx / PIXELS_PER_METER);
    hudCoins.textContent = run.coins;
}

function landOn(p) {
    if (p.type === "bouncy") {
        player.y = p.y - PLAYER_H;
        player.vy = -effectiveJumpVelocity() * 1.3;
        player.onGround = false;
        player.standingPlatform = null;
    } else {
        player.y = p.y - PLAYER_H;
        player.vy = 0;
        player.onGround = true;
        player.standingPlatform = p;
        if (p.type === "crumbling" && p.crumbleTimer === null) {
            p.crumbleTimer = CRUMBLE_DELAY;
        }
    }

    if (p.row > run.lastLandedRow) {
        const skip = p.row - run.lastLandedRow - 1;
        if (skip > 0) {
            const bonus = skip * 5;
            run.coins += bonus;
            showComboPopup(skip, bonus);
        }
        run.lastLandedRow = p.row;
    }
}

// ===== CRTANJE =====
const PLATFORM_COLORS = {
    normal: "#475569",
    crumbling: "#92400e",
    moving: "#0ea5e9",
    bouncy: "#22c55e"
};

function worldToScreenY(y) {
    return y - camera.top;
}

function render() {
    ctx.clearRect(0, 0, W, H);

    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "#1e293b");
    grad.addColorStop(1, "#0b0f16");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // oznake visine sa strane svakih 10 redova
    ctx.font = "11px Arial";
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    platforms.forEach(p => {
        if (p.row % 10 === 0) {
            const sy = worldToScreenY(p.y);
            ctx.fillRect(0, sy, W, 1);
            ctx.fillText(Math.floor(-p.y / PIXELS_PER_METER) + "m", 6, sy - 4);
        }
    });

    platforms.forEach(p => {
        if (p.removed) return;
        const sy = worldToScreenY(p.y);
        if (sy < -20 || sy > H + 20) return;

        let alpha = 1;
        if (p.type === "crumbling" && p.crumbleTimer !== null) {
            alpha = Math.max(0.15, p.crumbleTimer / CRUMBLE_DELAY);
        }
        ctx.globalAlpha = alpha;
        ctx.fillStyle = PLATFORM_COLORS[p.type] || PLATFORM_COLORS.normal;
        roundRect(p.x, sy, p.width, 14, 5);
        ctx.fill();
        ctx.globalAlpha = 1;

        if (p.coin && !p.coin.taken) {
            const csy = worldToScreenY(p.coin.y);
            ctx.fillStyle = "#fde047";
            ctx.beginPath();
            ctx.arc(p.coin.x, csy, 8, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#ca8a04";
            ctx.lineWidth = 1.5;
            ctx.stroke();
        }

        if (p.relic && !p.relic.taken) {
            const rsy = worldToScreenY(p.y - 30);
            ctx.save();
            ctx.translate(p.x + p.width / 2, rsy);
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = "#a855f7";
            ctx.shadowColor = "#a855f7";
            ctx.shadowBlur = 12;
            ctx.fillRect(-9, -9, 18, 18);
            ctx.restore();
        }
    });

    // igrac
    const psy = worldToScreenY(player.y);
    ctx.fillStyle = "#f8fafc";
    roundRect(player.x, psy, PLAYER_W, PLAYER_H, 8);
    ctx.fill();
    ctx.fillStyle = "#1f2937";
    const eyeDir = player.vx > 10 ? 2 : (player.vx < -10 ? -2 : 0);
    ctx.fillRect(player.x + PLAYER_W / 2 - 7 + eyeDir, psy + 10, 4, 4);
    ctx.fillRect(player.x + PLAYER_W / 2 + 3 + eyeDir, psy + 10, 4, 4);
}

function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

// ===== START =====
goMainMenu();
requestAnimationFrame(frame);
