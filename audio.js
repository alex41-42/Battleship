/**
 * audio.js — Effets sonores synthétisés avec Web Audio (aucun fichier, aucune dépendance).
 *
 * Chaque son est fabriqué à la volée : du bruit filtré (explosions, vagues, souffle) et des
 * oscillateurs (coups sourds, bips, jingle). Les sons du monde sont SPATIALISÉS : volume selon la
 * distance à l'écouteur (mon navire) et balance gauche/droite selon l'écart horizontal.
 *
 * Le navigateur interdit de démarrer le son sans geste de l'utilisateur : `unlock()` est appelé au
 * premier clic ou à la première touche (voir globals.js). Touche M : son coupé / activé.
 */
const Sound = (() => {
    let ac = null, master = null, wetBus = null, uw = null, noiseBuf = null, engine = null, amb = null, lastAlarm = 0;
    let muted = false, active = 0;
    const MAX_VOICES = 40, VOLUME = 0.7, HEARING = 2600; // portée d'audition des sons du monde (u)
    const listener = { x: 0, y: 0 };
    try { muted = localStorage.getItem("nc_muted") === "1"; } catch { /* stockage indisponible : on garde le son */ }

    /** Crée le contexte audio (ou utilise `override`, pour les tests hors ligne). */
    function ensure(override) {
        if (ac) return ac;
        const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!override && !AC) return null;
        ac = override || new AC();
        master = ac.createGain();
        master.gain.value = muted ? 0 : VOLUME;
        uw = ac.createBiquadFilter(); uw.type = "lowpass"; uw.frequency.value = 20000; // sous l'eau, tout devient étouffé
        const comp = ac.createDynamicsCompressor(); // évite la saturation quand 10 explosions se superposent
        comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.25;
        master.connect(uw); uw.connect(comp); comp.connect(ac.destination);
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        // réverbération : réponse impulsionnelle synthétique (bruit qui décroît, plus sombre avec le temps) ; envoi « wet »
        const len = Math.floor(ac.sampleRate * 2.2), imp = ac.createBuffer(2, len, ac.sampleRate);
        for (let c = 0; c < 2; c++) { const ch = imp.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { const k = i / len; lp += (Math.random() * 2 - 1 - lp) * (0.9 - 0.75 * k); ch[i] = lp * Math.pow(1 - k, 2.6); } }
        const conv = ac.createConvolver(); conv.buffer = imp;
        wetBus = ac.createGain(); wetBus.gain.value = 0.55; wetBus.connect(conv); conv.connect(master);
        return ac;
    }

    function unlock() {
        ensure();
        if (ac && ac.state === "suspended" && ac.resume) ac.resume();
    }

    /** Volume et balance d'un son situé en (x, y) ; sans position : son d'interface, plein volume. */
    function spatial(x, y, base = 1) {
        if (x == null) return { gain: base, pan: 0, dull: 1, wet: 0.06 };
        const dx = x - listener.x, d = Math.hypot(dx, y - listener.y), k = Math.min(1, d / HEARING);
        // loin : plus faible, plus sourd (l'air absorbe les aigus) et plus réverbéré
        return { gain: base * Math.pow(Math.max(0, 1 - k), 1.5), pan: Math.max(-1, Math.min(1, dx / 900)), dull: 1 - 0.7 * k, wet: 0.1 + 0.5 * k };
    }

    /** Sortie d'une voix : gain + balance → master. */
    function sink(sp) {
        const g = ac.createGain();
        g.gain.value = 1;
        let out = g;
        if (sp.pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = sp.pan; g.connect(p); out = p; }
        out.connect(master);
        if (sp.wet && wetBus) { const w = ac.createGain(); w.gain.value = sp.wet; out.connect(w); w.connect(wetBus); }
        return g;
    }

    function envelope(param, t, dur, peak) {
        param.setValueAtTime(0.0001, t);
        param.linearRampToValueAtTime(peak, t + 0.008);
        param.exponentialRampToValueAtTime(0.0001, t + dur);
    }

    function take() { if (active >= MAX_VOICES) return false; active++; return true; }

    /** Bruit filtré dont la fréquence glisse de f0 à f1 : explosions, vagues, souffle. */
    function noise({ dur, f0, f1, type = "lowpass", q = 0.7, gain = 1, t0 = 0 }, sp) {
        if (!ac || muted || sp.gain * gain < 0.01 || !take()) return;
        const t = ac.currentTime + t0, src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
        src.buffer = noiseBuf;
        f.type = type; f.Q.value = q;
        const dl = type === "highpass" ? 1 : (sp.dull ?? 1);
        f.frequency.setValueAtTime(f0 * dl, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * dl), t + dur);
        envelope(g.gain, t, dur, gain * sp.gain);
        src.connect(f); f.connect(g); g.connect(sink(sp));
        src.onended = () => { active--; };
        src.start(t, Math.random() * 1.4, dur + 0.05);
    }

    /** Oscillateur dont la hauteur glisse de f0 à f1 : coups sourds, bips. */
    function tone({ type = "sine", f0, f1 = f0, dur, gain = 1, t0 = 0 }, sp) {
        if (!ac || muted || sp.gain * gain < 0.005 || !take()) return;
        const t = ac.currentTime + t0, o = ac.createOscillator(), g = ac.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur);
        envelope(g.gain, t, dur, gain * sp.gain);
        o.connect(g); g.connect(sink(sp));
        o.onended = () => { active--; };
        o.start(t); o.stop(t + dur + 0.05);
    }

    const UI = { gain: 1, pan: 0, dull: 1, wet: 0.06 };
    const rnd = (a, b) => a + Math.random() * (b - a);

    // ------------------------------------------------------------ effets du monde
    const effects = {
        /** Coup de canon ; `heavy` pour un cuirassé. */
        gun(x, y, heavy = false, own = false) {
            const sp = spatial(x, y, own ? 1 : 0.8), v = rnd(0.92, 1.08);
            noise({ dur: 0.05, f0: 5000, f1: 2500, type: "highpass", gain: 0.7 }, sp);                       // claquement sec
            noise({ dur: heavy ? 0.7 : 0.45, f0: 2200 * v, f1: 200, gain: heavy ? 1 : 0.8 }, sp);            // souffle
            tone({ f0: (heavy ? 95 : 130) * v, f1: 38, dur: heavy ? 0.55 : 0.34, gain: 0.95 }, sp);            // coup sourd
            noise({ dur: heavy ? 1.3 : 0.9, f0: 420, f1: 70, gain: 0.3, t0: 0.08 }, sp);                      // grondement qui s'étire (écho)
        },
        splash(x, y) {
            const sp = spatial(x, y);
            noise({ dur: 0.5, f0: 2400, f1: 700, type: "bandpass", q: 1, gain: 0.45 }, sp);
            noise({ dur: 0.9, f0: 500, f1: 120, gain: 0.25, t0: 0.05 }, sp); // retombée de l'eau
        },
        /** Obus qui touche : choc métallique + explosion courte. */
        hit(x, y, own = false) {
            const sp = spatial(x, y, own ? 1 : 0.85);
            noise({ dur: 0.6, f0: 2500, f1: 200, gain: 0.8 }, sp);
            tone({ type: "square", f0: 240, f1: 80, dur: 0.16, gain: 0.25 }, sp);
            for (const [f, g] of [[1180, 0.14], [1870, 0.1], [2650, 0.07]]) tone({ type: "sine", f0: f * rnd(0.97, 1.03), dur: 0.35, gain: g }, sp); // résonance métallique
            if (own) tone({ type: "triangle", f0: 1500, f1: 900, dur: 0.25, gain: 0.22 }, UI); // « clang » : tu es touché
        },
        explosion(x, y, size = 1) {
            const sp = spatial(x, y);
            noise({ dur: 0.9 * size, f0: 1500, f1: 70, gain: 1 }, sp);
            tone({ f0: 70, f1: 26, dur: 0.8 * size, gain: 1 }, sp);
            noise({ dur: 0.06, f0: 6000, f1: 3000, type: "highpass", gain: 0.5 }, sp);                      // éclat initial
            for (let i = 0; i < 4; i++) noise({ dur: 0.12, f0: rnd(900, 2400), f1: 300, type: "bandpass", q: 2, gain: 0.25, t0: 0.12 + i * 0.09 + rnd(0, 0.05) }, sp); // débris
            noise({ dur: 1.6 * size, f0: 350, f1: 50, gain: 0.35, t0: 0.15 }, sp);                          // roulement
        },
        /** Torpille : détonation sourde, étouffée par l'eau. */
        torpedoBoom(x, y) {
            const sp = spatial(x, y);
            noise({ dur: 1.4, f0: 600, f1: 50, gain: 1 }, sp);
            tone({ f0: 55, f1: 22, dur: 1.3, gain: 1 }, sp);
            noise({ dur: 0.7, f0: 1600, f1: 500, type: "bandpass", q: 1, gain: 0.35, t0: 0.15 }, sp); // colonne d'eau
        },
        /** Choc de la coque contre la roche : craquement grave + métal tordu. */
        crash(x, y, own = false) {
            const sp = spatial(x, y, own ? 1 : 0.85);
            noise({ dur: 0.8, f0: 900, f1: 90, gain: 0.9 }, sp);
            tone({ type: "sawtooth", f0: 120, f1: 40, dur: 0.5, gain: 0.45 }, sp);
            if (own) tone({ type: "square", f0: 420, f1: 160, dur: 0.3, gain: 0.2 }, UI);
        },
        /** Tonnerre lointain pendant une tempête. */
        thunder() {
            const sp = { ...UI, wet: 0.6 };
            noise({ dur: 0.25, f0: 3500, f1: 600, gain: 0.5 }, sp); // craquement
            for (let i = 0; i < 3; i++) noise({ dur: rnd(1.2, 2.2), f0: rnd(350, 600), f1: 40, gain: 0.55, t0: 0.2 + i * rnd(0.4, 0.8) }, sp); // roulements
            tone({ f0: 48, f1: 22, dur: 2.8, gain: 0.55, t0: 0.2 }, sp);
        },
        /** Drapeau : prise (deux notes montantes), perte (descendantes), capture (fanfare courte). */
        flag(kind) {
            const seq = kind === "capture" ? [523, 659, 784, 1047] : kind === "pickup" ? [440, 660] : kind === "drop" ? [440, 294] : [392, 523];
            seq.forEach((f, i) => { // cuivres : deux dents de scie légèrement désaccordées + octave
                tone({ type: "sawtooth", f0: f, dur: kind === "capture" ? 0.4 : 0.26, gain: 0.12, t0: i * 0.13 }, UI);
                tone({ type: "sawtooth", f0: f * 1.006, dur: kind === "capture" ? 0.4 : 0.26, gain: 0.1, t0: i * 0.13 }, UI);
                tone({ type: "triangle", f0: f * 2, dur: 0.2, gain: 0.1, t0: i * 0.13 }, UI);
            });
        },
        /** Mise à l'eau d'un équipement : plouf sourd + clic. */
        deploy(x, y, own = false) {
            const sp = own ? UI : spatial(x, y, 0.7);
            noise({ dur: 0.35, f0: 700, f1: 160, gain: 0.5 }, sp); tone({ type: "square", f0: 320, f1: 200, dur: 0.12, gain: 0.18, t0: 0.08 }, sp);
        },
        /** Tourelle déposée : petit coup sec. */
        turretShot(x, y) { const sp = spatial(x, y, 0.7); noise({ dur: 0.04, f0: 5000, f1: 2500, type: "highpass", gain: 0.5 }, sp); noise({ dur: 0.22, f0: 1800, f1: 250, gain: 0.5 }, sp); tone({ f0: 160, f1: 60, dur: 0.15, gain: 0.5 }, sp); },
        /** Mine qui explose : gerbe d'eau puis détonation. */
        mine(x, y) { const sp = spatial(x, y); noise({ dur: 1.0, f0: 900, f1: 60, gain: 1 }, sp); tone({ f0: 60, f1: 24, dur: 0.9, gain: 1 }, sp); noise({ dur: 0.8, f0: 1800, f1: 500, type: "bandpass", q: 1, gain: 0.4, t0: 0.12 }, sp); },
        /** Corne de brume (entrée dans le brouillard). */
        foghorn() { const sp = { ...UI, wet: 0.5 }; tone({ type: "sawtooth", f0: 98, f1: 92, dur: 1.6, gain: 0.14 }, sp); tone({ type: "sawtooth", f0: 147, f1: 138, dur: 1.6, gain: 0.07 }, sp); },
        missileLaunch(x, y) { noise({ dur: 1.2, f0: 400, f1: 3200, type: "bandpass", q: 0.8, gain: 0.55 }, spatial(x, y)); },
        torpedoLaunch(x, y) {
            const sp = spatial(x, y);
            tone({ f0: 280, f1: 90, dur: 0.35, gain: 0.55 }, sp);
            noise({ dur: 0.6, f0: 1100, f1: 500, type: "bandpass", q: 2, gain: 0.25 }, sp);
        },
        /** Alerte : une frappe aérienne arrive près de toi. */
        strikeWarn(x, y) {
            const sp = spatial(x, y, 1);
            tone({ type: "square", f0: 880, f1: 880, dur: 0.18, gain: 0.18 }, UI);
            tone({ type: "square", f0: 880, f1: 880, dur: 0.18, gain: 0.18, t0: 0.3 }, UI);
            tone({ type: "square", f0: 880, f1: 880, dur: 0.18, gain: 0.18, t0: 0.6 }, UI);
            void sp;
        },
        /** Passage des avions : souffle de réacteurs qui monte puis s'éloigne, synchronisé avec l'impact (`delay` s). */
        planes(x, y, delay = 5) {
            const sp = spatial(x, y, 0.9), t0 = Math.max(0, delay - 1.7);
            noise({ dur: 1.8, f0: 300, f1: 1400, type: "bandpass", q: 1.2, gain: 0.5, t0 }, sp);
            tone({ type: "sawtooth", f0: 160, f1: 260, dur: 1.6, gain: 0.12, t0 }, sp);
        },
        /** Chapelet de bombes. */
        bombs(x, y) {
            const sp = spatial(x, y);
            for (let i = 0; i < 4; i++) {
                noise({ dur: 0.9, f0: 1500, f1: 70, gain: 0.8, t0: i * 0.12 }, sp);
                tone({ f0: 70, f1: 26, dur: 0.7, gain: 0.8, t0: i * 0.12 }, sp);
            }
        },
        sink(x, y) {
            const sp = spatial(x, y);
            noise({ dur: 2.6, f0: 450, f1: 40, gain: 0.9 }, sp);
            tone({ type: "sawtooth", f0: 130, f1: 28, dur: 2.3, gain: 0.3 }, sp);
            for (let i = 0; i < 6; i++) tone({ f0: rnd(260, 520), f1: rnd(500, 900), dur: 0.12, gain: 0.07, t0: 0.4 + i * rnd(0.15, 0.3) }, sp); // bulles
            tone({ type: "sawtooth", f0: 62, f1: 30, dur: 2.6, gain: 0.22, t0: 0.3 }, sp);                                                  // gémissement de la coque
        },
        // ---------------------------------------------------------- interface
        /** Bip de radar quand le faisceau croise un écho : plus aigu si le suivi est fiable. */
        ping(lock = 1) { tone({ f0: 1000 + lock * 280, f1: 900 + lock * 220, dur: 0.14, gain: 0.14 }, UI); tone({ f0: (1000 + lock * 280) * 2, dur: 0.1, gain: 0.04 }, UI); },
        /** Ping de sonar : long, grave et résonnant (quand un sous-marin détecte). */
        sonar() { const sp = { ...UI, wet: 0.5 }; tone({ f0: 1250, f1: 1180, dur: 0.9, gain: 0.16 }, sp); tone({ f0: 2500, dur: 0.5, gain: 0.04 }, sp); },
        /** Plongée : remous qui s'étouffe, puis bulles. */
        dive() {
            noise({ dur: 1.5, f0: 900, f1: 110, type: "bandpass", q: 0.8, gain: 0.45 }, UI);
            for (let i = 0; i < 7; i++) tone({ f0: rnd(300, 600), f1: rnd(700, 1300), dur: 0.09, gain: 0.07, t0: 0.15 + i * rnd(0.08, 0.2) }, UI);
        },
        /** Remontée : jet d'air et souffle. */
        surface() { noise({ dur: 1.1, f0: 150, f1: 1800, type: "bandpass", q: 0.8, gain: 0.4 }, UI); noise({ dur: 0.7, f0: 2000, f1: 700, type: "bandpass", q: 1, gain: 0.25, t0: 0.9 }, UI); },
        /** Coque en danger (< 25 %) : double bip grave, au plus toutes les 2,2 s. */
        alarm() {
            if (!ac || ac.currentTime - lastAlarm < 2.2) return;
            lastAlarm = ac.currentTime;
            tone({ type: "square", f0: 520, dur: 0.14, gain: 0.1 }, UI); tone({ type: "square", f0: 410, dur: 0.18, gain: 0.1, t0: 0.18 }, UI);
        },
        click() { tone({ type: "square", f0: 900, f1: 700, dur: 0.04, gain: 0.07 }, UI); },
        select() { tone({ f0: 620, f1: 620, dur: 0.06, gain: 0.1 }, UI); tone({ f0: 930, dur: 0.05, gain: 0.04 }, UI); },
        jingle(win) {
            (win ? [523, 659, 784, 1046] : [392, 330, 262, 196]).forEach((f, i) => {
                tone({ type: "triangle", f0: f, dur: 0.5, gain: 0.26, t0: i * 0.22 }, { ...UI, wet: 0.35 });
                tone({ type: "sine", f0: f * 2, dur: 0.4, gain: 0.07, t0: i * 0.22 }, { ...UI, wet: 0.35 });
            });
        },
    };

    /**
     * Moteur : ronronnement continu dont la hauteur et le volume suivent la vitesse (0..1).
     * Deux dents de scie désaccordées + un souffle d'hélice dont le « battement » accélère avec la vitesse.
     */
    function setEngine(frac, on = true) {
        if (!ac || muted) { if (engine) engine.g.gain.setTargetAtTime(0, ac.currentTime, 0.1); return; }
        if (!engine) {
            const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
            o.type = o2.type = "sawtooth"; o.frequency.value = o2.frequency.value = 40; f.type = "lowpass"; f.frequency.value = 220; g.gain.value = 0;
            const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 6; lg.gain.value = 0.25; // battement des hélices
            const am = ac.createGain(); am.gain.value = 0.75; lfo.connect(lg); lg.connect(am.gain);
            o.connect(f); o2.connect(f); f.connect(am); am.connect(g); g.connect(master); o.start(); o2.start(); lfo.start();
            engine = { o, o2, f, lfo, g };
        }
        const t = ac.currentTime;
        engine.o.frequency.setTargetAtTime(38 + 55 * frac, t, 0.15);
        engine.o2.frequency.setTargetAtTime((38 + 55 * frac) * 1.012, t, 0.15);
        engine.lfo.frequency.setTargetAtTime(4 + 9 * frac, t, 0.3);
        engine.f.frequency.setTargetAtTime(180 + 260 * frac, t, 0.3);
        engine.g.gain.setTargetAtTime(on ? 0.015 + 0.08 * frac : 0, t, 0.2);
    }

    /**
     * Ambiance : houle et vent en continu (plus fort avec la tempête, plus étouffé dans le brouillard), pluie sous l'orage.
     * `storm`, `fog` : 0..1 à la position du joueur.
     */
    function setAmbient(storm = 0, fog = 0) {
        if (!ac || muted) { if (amb) { amb.sea.gain.setTargetAtTime(0, ac.currentTime, 0.2); amb.rain.gain.setTargetAtTime(0, ac.currentTime, 0.2); } return; }
        if (!amb) {
            const mk = (type, f, q) => { const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(master); s.start(0, Math.random()); return { s, fl, g, gain: g.gain }; };
            const sea = mk("lowpass", 380, 0.5), rain = mk("highpass", 3200, 0.4);
            const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.11; lg.gain.value = 140; lfo.connect(lg); lg.connect(sea.fl.frequency); lfo.start(); // la houle respire
            amb = { sea, rain, lfo, seaF: sea.fl };
        }
        const t = ac.currentTime;
        amb.sea.gain.setTargetAtTime(0.035 + 0.07 * storm, t, 0.6);
        amb.seaF.frequency.setTargetAtTime(380 + 500 * storm - 120 * fog, t, 0.6);
        amb.rain.gain.setTargetAtTime(0.05 * storm, t, 0.5);
    }

    /** Étouffement sous l'eau : `depth` 0 (surface) .. 1 (plongé) pour mon propre navire. */
    function setDepth(depth) {
        if (!ac || !uw) return;
        uw.frequency.setTargetAtTime(depth > 0.5 ? 650 : 20000, ac.currentTime, depth > 0.5 ? 0.25 : 0.15);
    }

    function toggleMute() {
        muted = !muted;
        try { localStorage.setItem("nc_muted", muted ? "1" : "0"); } catch { /* ignoré */ }
        if (master) master.gain.setTargetAtTime(muted ? 0 : VOLUME, ac.currentTime, 0.05);
        if (!muted) unlock();
        return muted;
    }

    const wrapped = {};
    for (const k in effects) wrapped[k] = (...a) => { try { effects[k](...a); } catch { /* un son raté ne doit jamais casser le jeu */ } };
    return {
        ...wrapped, unlock, toggleMute, engine: (f, on) => { try { setEngine(f, on); } catch { /* idem */ } },
        setListener: (x, y) => { listener.x = x; listener.y = y; },
        ambient: (s, f) => { try { setAmbient(s, f); } catch { /* idem */ } }, depth: (d) => { try { setDepth(d); } catch { /* idem */ } },
        get muted() { return muted; }, get ready() { return Boolean(ac); },
        useContext: ensure, // tests : fournir un OfflineAudioContext
    };
})();
