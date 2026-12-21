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
    let ac = null, master = null, noiseBuf = null, engine = null;
    let muted = false, active = 0;
    const MAX_VOICES = 28, VOLUME = 0.6, HEARING = 2600; // portée d'audition des sons du monde (u)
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
        master.connect(ac.destination);
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        return ac;
    }

    function unlock() {
        ensure();
        if (ac && ac.state === "suspended" && ac.resume) ac.resume();
    }

    /** Volume et balance d'un son situé en (x, y) ; sans position : son d'interface, plein volume. */
    function spatial(x, y, base = 1) {
        if (x == null) return { gain: base, pan: 0 };
        const dx = x - listener.x, d = Math.hypot(dx, y - listener.y);
        return { gain: base * Math.pow(Math.max(0, 1 - d / HEARING), 1.5), pan: Math.max(-1, Math.min(1, dx / 900)) };
    }

    /** Sortie d'une voix : gain + balance → master. */
    function sink(sp) {
        const g = ac.createGain();
        g.gain.value = 1;
        if (sp.pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = sp.pan; g.connect(p); p.connect(master); }
        else g.connect(master);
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
        f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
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

    const UI = { gain: 1, pan: 0 };

    // ------------------------------------------------------------ effets du monde
    const effects = {
        /** Coup de canon ; `heavy` pour un cuirassé. */
        gun(x, y, heavy = false, own = false) {
            const sp = spatial(x, y, own ? 1 : 0.8);
            noise({ dur: heavy ? 0.6 : 0.4, f0: 1800, f1: 220, gain: heavy ? 1 : 0.8 }, sp);
            tone({ f0: heavy ? 90 : 120, f1: 40, dur: heavy ? 0.45 : 0.3, gain: 0.9 }, sp);
        },
        splash(x, y) { noise({ dur: 0.55, f0: 1800, f1: 600, type: "bandpass", q: 1, gain: 0.45 }, spatial(x, y)); },
        /** Obus qui touche : choc métallique + explosion courte. */
        hit(x, y, own = false) {
            const sp = spatial(x, y, own ? 1 : 0.85);
            noise({ dur: 0.6, f0: 2500, f1: 200, gain: 0.8 }, sp);
            tone({ type: "square", f0: 240, f1: 80, dur: 0.16, gain: 0.25 }, sp);
            if (own) tone({ type: "triangle", f0: 1500, f1: 900, dur: 0.25, gain: 0.22 }, UI); // « clang » : tu es touché
        },
        explosion(x, y, size = 1) {
            const sp = spatial(x, y);
            noise({ dur: 0.9 * size, f0: 1500, f1: 70, gain: 1 }, sp);
            tone({ f0: 70, f1: 26, dur: 0.8 * size, gain: 1 }, sp);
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
        thunder() { noise({ dur: 2.6, f0: 500, f1: 40, gain: 0.7 }, UI); tone({ f0: 48, f1: 24, dur: 2.2, gain: 0.6 }, UI); },
        /** Drapeau : prise (deux notes montantes), perte (descendantes), capture (fanfare courte). */
        flag(kind) {
            const seq = kind === "capture" ? [523, 659, 784, 1047] : kind === "pickup" ? [440, 660] : kind === "drop" ? [440, 294] : [392, 523];
            seq.forEach((f, i) => tone({ type: "triangle", f0: f, dur: 0.22, gain: 0.35, t0: i * 0.12 }, UI));
        },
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
        },
        // ---------------------------------------------------------- interface
        /** Bip de radar quand le faisceau croise un écho : plus aigu si le suivi est fiable. */
        ping(lock = 1) { tone({ f0: 1000 + lock * 280, f1: 900 + lock * 220, dur: 0.14, gain: 0.14 }, UI); },
        dive() { noise({ dur: 1.4, f0: 320, f1: 110, type: "bandpass", q: 0.8, gain: 0.45 }, UI); },
        click() { tone({ type: "square", f0: 900, f1: 700, dur: 0.04, gain: 0.07 }, UI); },
        select() { tone({ f0: 620, f1: 620, dur: 0.06, gain: 0.1 }, UI); },
        jingle(win) {
            (win ? [523, 659, 784, 1046] : [392, 330, 262, 196]).forEach((f, i) => tone({ type: "triangle", f0: f, dur: 0.38, gain: 0.3, t0: i * 0.22 }, UI));
        },
    };

    /** Moteur : ronronnement continu dont la hauteur et le volume suivent la vitesse (0..1). */
    function setEngine(frac, on = true) {
        if (!ac || muted) { if (engine) engine.gain.gain.setTargetAtTime(0, ac.currentTime, 0.1); return; }
        if (!engine) {
            const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
            o.type = "sawtooth"; o.frequency.value = 40; f.type = "lowpass"; f.frequency.value = 220; g.gain.value = 0;
            o.connect(f); f.connect(g); g.connect(master); o.start();
            engine = { o, g };
        }
        const t = ac.currentTime;
        engine.o.frequency.setTargetAtTime(38 + 55 * frac, t, 0.15);
        engine.g.gain.setTargetAtTime(on ? 0.015 + 0.07 * frac : 0, t, 0.2);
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
        get muted() { return muted; }, get ready() { return Boolean(ac); },
        useContext: ensure, // tests : fournir un OfflineAudioContext
    };
})();
