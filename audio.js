// ===== Rogue Tower - AUDIO =====
// Jednostavna chiptune glazba i zvucni efekti, sve generirano Web Audio API-jem (bez datoteka).
//
// VLASTITA GLAZBA: kad napravis svoje pjesme, upisi putanje ovdje (npr. "music/castle.mp3").
// Ako je putanja postavljena, svira ta datoteka umjesto generirane glazbe za tu zonu.
const MUSIC_FILES = {
    castle: null,
    ruins: null
};

const Sound = (function () {
    let ac = null, master = null, musicBus = null, sfxBus = null, noiseBuf = null;
    let muted = false;
    try { muted = localStorage.getItem("roguetower_muted") === "1"; } catch (e) {}

    const MUSIC_VOL = 0.2, MUSIC_DUCK = 0.06, SFX_VOL = 0.45;

    function init() {
        if (ac) { if (ac.state === "suspended") ac.resume(); return; }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ac = new AC();
        master = ac.createGain();
        master.gain.value = muted ? 0 : 1;
        master.connect(ac.destination);
        musicBus = ac.createGain();
        musicBus.gain.value = MUSIC_VOL;
        musicBus.connect(master);
        sfxBus = ac.createGain();
        sfxBus.gain.value = SFX_VOL;
        sfxBus.connect(master);
        // bijeli sum za bubnjeve i efekte
        noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        startMusic(currentTheme);
    }

    // ----- osnovni gradivni blokovi -----
    const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

    function tone(freq, dur, opts) {
        if (!ac) return;
        opts = opts || {};
        const t0 = opts.at !== undefined ? opts.at : ac.currentTime;
        const osc = ac.createOscillator();
        const gn = ac.createGain();
        osc.type = opts.type || "square";
        osc.frequency.setValueAtTime(freq, t0);
        if (opts.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slide), t0 + dur);
        if (opts.vib) {
            const lfo = ac.createOscillator(), lg = ac.createGain();
            lfo.frequency.value = opts.vib; lg.gain.value = freq * 0.03;
            lfo.connect(lg); lg.connect(osc.frequency);
            lfo.start(t0); lfo.stop(t0 + dur + 0.05);
        }
        const vol = opts.vol !== undefined ? opts.vol : 0.3;
        const att = opts.attack || 0.005;
        gn.gain.setValueAtTime(0.0001, t0);
        gn.gain.exponentialRampToValueAtTime(vol, t0 + att);
        gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(gn);
        gn.connect(opts.dest || sfxBus);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
    }

    function noise(dur, opts) {
        if (!ac) return;
        opts = opts || {};
        const t0 = opts.at !== undefined ? opts.at : ac.currentTime;
        const src = ac.createBufferSource();
        src.buffer = noiseBuf;
        const f = ac.createBiquadFilter();
        f.type = opts.filter || "lowpass";
        f.frequency.setValueAtTime(opts.freq || 2000, t0);
        if (opts.freqEnd) f.frequency.exponentialRampToValueAtTime(opts.freqEnd, t0 + dur);
        const gn = ac.createGain();
        gn.gain.setValueAtTime(opts.vol !== undefined ? opts.vol : 0.2, t0);
        gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        src.connect(f); f.connect(gn); gn.connect(opts.dest || sfxBus);
        src.start(t0, Math.random() * 0.5);
        src.stop(t0 + dur + 0.02);
    }

    function arp(notes, step, opts) {
        if (!ac) return;
        const t0 = ac.currentTime;
        notes.forEach((m, i) => tone(mtof(m), (opts && opts.len) || step * 1.6, Object.assign({}, opts, { at: t0 + i * step })));
    }

    // ----- zvucni efekti -----
    const lastPlayed = {};
    function throttle(name, ms) {
        const now = performance.now();
        if (lastPlayed[name] && now - lastPlayed[name] < ms) return true;
        lastPlayed[name] = now;
        return false;
    }

    const sfx = {
        jump()        { tone(320, 0.12, { slide: 640, vol: 0.16 }); },
        boostJump()   { tone(180, 0.32, { slide: 1100, vol: 0.2 }); tone(360, 0.3, { type: "triangle", slide: 1600, vol: 0.18 }); noise(0.35, { filter: "bandpass", freq: 600, freqEnd: 4000, vol: 0.18 }); },
        boostReady()  { arp([81, 85, 88, 93], 0.045, { type: "square", vol: 0.1, len: 0.08 }); },
        wallJump()    { tone(420, 0.09, { slide: 840, vol: 0.15 }); noise(0.05, { filter: "highpass", freq: 3000, vol: 0.1 }); },
        wallBounce()  { if (throttle("wb", 80)) return; tone(160, 0.08, { type: "triangle", slide: 90, vol: 0.3 }); noise(0.06, { freq: 900, vol: 0.12 }); },
        land()        { if (throttle("land", 60)) return; noise(0.07, { freq: 700, freqEnd: 200, vol: 0.18 }); tone(110, 0.06, { type: "triangle", slide: 60, vol: 0.2 }); },
        coin()        { tone(988, 0.06, { vol: 0.12 }); tone(1319, 0.16, { vol: 0.12, at: ac ? ac.currentTime + 0.06 : 0 }); },
        combo(n)      { const base = 72; const notes = []; for (let i = 0; i < Math.min(6, n + 2); i++) notes.push(base + [0, 4, 7, 12, 16, 19][i]); arp(notes, 0.05, { vol: 0.1 }); },
        crumble()     { noise(0.35, { freq: 1200, freqEnd: 300, vol: 0.12 }); },
        crumbleBreak(){ noise(0.45, { freq: 900, freqEnd: 80, vol: 0.22 }); tone(90, 0.3, { type: "triangle", slide: 40, vol: 0.2 }); },
        bounce()      { tone(220, 0.28, { type: "triangle", slide: 880, vol: 0.28, vib: 18 }); tone(440, 0.2, { type: "square", slide: 1200, vol: 0.06 }); },
        shopOpen()    { arp([72, 76, 79, 84, 88], 0.07, { type: "square", vol: 0.1, len: 0.14 }); arp([60, 67], 0.14, { type: "triangle", vol: 0.2, len: 0.3 }); },
        buy(rarity)   {
            const r = { common: 0, uncommon: 1, rare: 2, epic: 3 }[rarity] || 0;
            const seqs = [[76, 84], [76, 81, 88], [76, 81, 85, 88, 93], [72, 76, 79, 84, 88, 91, 96, 100]];
            arp(seqs[r], 0.06, { type: "square", vol: 0.12, len: 0.12 });
            if (r >= 2) noise(0.5, { filter: "highpass", freq: 6000, vol: 0.06 });
        },
        zone()        { if (!ac) return; [38, 41, 45, 50].forEach((m, i) => tone(mtof(m), 2.2, { type: "sawtooth", vol: 0.06, attack: 0.6, at: ac.currentTime + i * 0.05 })); noise(1.8, { freq: 300, vol: 0.08 }); },
        secondWind()  { arp([67, 71, 74, 79, 83, 86], 0.06, { type: "triangle", vol: 0.25, len: 0.15 }); },
        death()       { tone(620, 0.8, { slide: 70, vol: 0.2 }); tone(310, 0.8, { type: "triangle", slide: 40, vol: 0.2 }); noise(0.6, { freq: 1500, freqEnd: 100, vol: 0.1 }); },
        click()       { tone(660, 0.04, { vol: 0.08 }); },
        hookFire()    { noise(0.15, { filter: "bandpass", freq: 2500, freqEnd: 800, vol: 0.14 }); tone(900, 0.1, { type: "triangle", slide: 500, vol: 0.1 }); },
        hookHit()     { tone(1400, 0.05, { type: "square", vol: 0.1 }); tone(700, 0.12, { type: "triangle", vol: 0.15 }); noise(0.05, { filter: "highpass", freq: 4000, vol: 0.12 }); },
        hookMiss()    { tone(500, 0.15, { type: "triangle", slide: 250, vol: 0.1 }); },
        start()       { arp([69, 72, 76, 81], 0.07, { vol: 0.11, len: 0.12 }); }
    };

    // ----- glazba: jednostavan sekvencer (16-inke) -----
    // Tema dvorca (a-mol, avanturisticki) i tema rusevina (d-mol, sporije i mracnije).
    const THEMES = {
        castle: {
            bpm: 120,
            chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
            melody: [
                69, 0, 0, 72, 0, 0, 76, 0, 74, 0, 72, 0, 71, 0, 72, 0,
                69, 0, 0, 0, 65, 0, 69, 0, 72, 0, 0, 0, 69, 0, 0, 0,
                67, 0, 0, 72, 0, 0, 76, 0, 79, 0, 76, 0, 74, 0, 72, 0,
                74, 0, 0, 0, 71, 0, 67, 0, 71, 0, 74, 0, 71, 0, 0, 0
            ],
            melody2: [
                76, 0, 74, 0, 72, 0, 76, 0, 81, 0, 0, 0, 79, 0, 76, 0,
                77, 0, 0, 0, 76, 0, 74, 0, 72, 0, 0, 0, 69, 0, 0, 0,
                72, 0, 74, 0, 76, 0, 79, 0, 84, 0, 0, 0, 83, 0, 79, 0,
                74, 0, 76, 0, 74, 0, 71, 0, 67, 0, 0, 0, 0, 0, 0, 0
            ],
            leadType: "square", leadVol: 0.07, arpVol: 0.035, bassVol: 0.16, drums: true
        },
        ruins: {
            bpm: 92,
            chords: [[50, 53, 57], [46, 50, 53], [43, 46, 50], [45, 49, 52]],
            melody: [
                62, 0, 0, 0, 65, 0, 0, 0, 69, 0, 0, 0, 67, 0, 65, 0,
                62, 0, 0, 0, 0, 0, 58, 0, 62, 0, 0, 0, 0, 0, 0, 0,
                67, 0, 0, 0, 70, 0, 0, 0, 69, 0, 67, 0, 65, 0, 0, 0,
                64, 0, 0, 0, 61, 0, 0, 0, 64, 0, 0, 0, 0, 0, 0, 0
            ],
            melody2: [
                74, 0, 0, 0, 72, 0, 70, 0, 69, 0, 0, 0, 65, 0, 0, 0,
                70, 0, 0, 0, 69, 0, 67, 0, 65, 0, 0, 0, 62, 0, 0, 0,
                67, 0, 0, 0, 65, 0, 63, 0, 62, 0, 0, 0, 58, 0, 0, 0,
                61, 0, 0, 0, 64, 0, 67, 0, 69, 0, 0, 0, 0, 0, 0, 0
            ],
            leadType: "triangle", leadVol: 0.16, arpVol: 0.03, bassVol: 0.18, drums: true, dark: true
        }
    };

    let currentTheme = "castle";
    let step = 0, nextTime = 0, timer = null, loopCount = 0;
    let fileAudio = null;

    function scheduleStep(th, s, t) {
        const bar = Math.floor(s / 16) % 4, pos = s % 16;
        const chord = th.chords[bar];
        const st = 60 / th.bpm / 4;
        // bas
        if (pos % 2 === 0) {
            const bn = chord[0] - 12 + (pos % 4 === 2 ? 12 : 0);
            tone(mtof(bn), st * 1.8, { type: "triangle", vol: th.bassVol, at: t, dest: musicBus });
        }
        // arpeggio akorda
        const ap = [0, 1, 2, 1][pos % 4];
        tone(mtof(chord[ap] + 12), st * 0.9, { type: "square", vol: th.arpVol, at: t, dest: musicBus });
        // melodija (svaki drugi krug varijacija)
        const mel = (loopCount % 2 === 1) ? th.melody2 : th.melody;
        const m = mel[(s % 64)];
        if (m) {
            let len = 1;
            while (len < 4 && !mel[(s + len) % 64]) len++;
            tone(mtof(m), st * len * 0.95, { type: th.leadType, vol: th.leadVol, at: t, dest: musicBus, vib: th.dark ? 5 : 0 });
        }
        // bubnjevi
        if (th.drums) {
            if (pos === 0 || pos === 8 || (!th.dark && pos === 10)) {
                tone(150, 0.12, { type: "sine", slide: 40, vol: 0.35, at: t, dest: musicBus });
            }
            if (pos === 4 || pos === 12) noise(th.dark ? 0.2 : 0.12, { filter: "bandpass", freq: th.dark ? 900 : 1800, vol: th.dark ? 0.12 : 0.15, at: t, dest: musicBus });
            if (!th.dark && pos % 2 === 1) noise(0.03, { filter: "highpass", freq: 7000, vol: 0.05, at: t, dest: musicBus });
            if (th.dark && pos % 4 === 2) noise(0.05, { filter: "highpass", freq: 5000, vol: 0.03, at: t, dest: musicBus });
        }
    }

    function tick() {
        if (!ac) return;
        const th = THEMES[currentTheme];
        const st = 60 / th.bpm / 4;
        while (nextTime < ac.currentTime + 0.12) {
            scheduleStep(th, step, nextTime);
            nextTime += st;
            step++;
            if (step % 64 === 0) loopCount++;
        }
    }

    function startMusic(theme) {
        currentTheme = theme;
        if (!ac) return;
        stopMusic();
        const file = MUSIC_FILES[theme];
        if (file) {
            fileAudio = new Audio(file);
            fileAudio.loop = true;
            fileAudio.volume = muted ? 0 : 0.6;
            fileAudio.play().catch(() => {});
            return;
        }
        step = 0; loopCount = 0;
        nextTime = ac.currentTime + 0.05;
        timer = setInterval(() => {
            try { tick(); }
            catch (err) { stopMusic(); console.warn("Rogue Tower: glazba zaustavljena zbog greske:", err); }
        }, 25);
    }

    function stopMusic() {
        if (timer) { clearInterval(timer); timer = null; }
        if (fileAudio) { fileAudio.pause(); fileAudio = null; }
    }

    function setTheme(theme) {
        if (theme === currentTheme && (timer || fileAudio)) return;
        if (!ac) { currentTheme = theme; return; }
        // kratko utisavanje pa nova tema
        musicBus.gain.setTargetAtTime(0.0001, ac.currentTime, 0.15);
        setTimeout(() => {
            startMusic(theme);
            musicBus.gain.setTargetAtTime(MUSIC_VOL, ac.currentTime, 0.3);
        }, 500);
    }

    function duck(on) {
        if (!ac) return;
        musicBus.gain.setTargetAtTime(on ? MUSIC_DUCK : MUSIC_VOL, ac.currentTime, 0.2);
        if (fileAudio) fileAudio.volume = muted ? 0 : (on ? 0.2 : 0.6);
    }

    function setMuted(m) {
        muted = m;
        try { localStorage.setItem("roguetower_muted", m ? "1" : "0"); } catch (e) {}
        if (master) master.gain.setTargetAtTime(m ? 0 : 1, ac.currentTime, 0.05);
        if (fileAudio) fileAudio.volume = m ? 0 : 0.6;
    }

    // Zvuk nikad ne smije srusiti igru: svaka greska u audiju se samo zapise u konzolu.
    let failed = false;
    function safe(fn) {
        return function () {
            if (failed) return;
            try { return fn.apply(null, arguments); }
            catch (err) {
                failed = true;
                try { stopMusic(); } catch (e) {}
                console.warn("Rogue Tower: zvuk je iskljucen zbog greske:", err);
            }
        };
    }

    // zvuk smije krenuti tek nakon prve interakcije korisnika (pravilo preglednika)
    const safeInit = safe(init);
    ["pointerdown", "keydown", "touchstart"].forEach(ev => window.addEventListener(ev, safeInit, { passive: true }));

    return {
        init: safeInit,
        play: safe((name, arg) => { if (ac && !muted && sfx[name]) sfx[name](arg); }),
        setTheme: safe(setTheme),
        duck: safe(duck),
        setMuted: safe(setMuted),
        isMuted: () => muted,
        restartTheme: safe(theme => { currentTheme = theme; if (ac) startMusic(theme); })
    };
})();
