/**
 * weatherfx.js — Affichage de la météo (brouillards et tempêtes) et alerte HUD.
 * La position des événements est analytique (voir BN.Ship.envAt) : on les dessine à V.simT.
 */
const Weather = (() => {
    let flash = 0, nextFlash = 3, thunderAt = -1;

    const pos = (e, t) => { const a = t - e.t0; return { x: e.x + e.vx * a, y: e.y + e.vy * a, a }; };
    const fade = (e, a) => Math.max(0, Math.min(1, a / Cfg.WEATHER.fade, (e.life - a) / Cfg.WEATHER.fade));

    /** Météo sous mon navire (même calcul que l'hôte). */
    function here(me) { return BN.Ship.envAt(V.weather, me.x, me.y, V.simT || 0); }

    /** Nuages dans le monde : au-dessus des navires, sous l'interface. */
    function drawWorld(ctx, bt) {
        const t = V.simT || 0;
        for (const e of V.weather || []) {
            const p = pos(e, t), f = fade(e, p.a);
            if (f <= 0 || !onScreen(p.x, p.y, e.r)) continue;
            if (e.k === "fog") {
                for (let i = 0; i < 5; i++) { // plusieurs bouffées qui se déplacent lentement
                    const a = bt * 0.05 + i * 1.256, o = e.r * 0.35 * (i ? 1 : 0);
                    const cx = p.x + Math.cos(a) * o, cy = p.y + Math.sin(a * 1.3) * o, rr = e.r * (0.65 + 0.1 * Math.sin(bt * 0.3 + i));
                    const g = ctx.createRadialGradient(cx, cy, rr * 0.15, cx, cy, rr);
                    g.addColorStop(0, `rgba(215,225,232,${0.5 * f})`); g.addColorStop(1, "rgba(215,225,232,0)");
                    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, rr, 0, 6.3); ctx.fill();
                }
            } else {
                const g = ctx.createRadialGradient(p.x, p.y, e.r * 0.1, p.x, p.y, e.r);
                g.addColorStop(0, `rgba(25,32,48,${0.62 * f})`); g.addColorStop(0.7, `rgba(35,45,62,${0.4 * f})`); g.addColorStop(1, "rgba(35,45,62,0)");
                ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, e.r, 0, 6.3); ctx.fill();
                ctx.strokeStyle = `rgba(170,190,215,${0.35 * f})`; ctx.lineWidth = 1.2 / cam.zoom; // pluie battante
                ctx.beginPath();
                for (let i = 0; i < 70; i++) {
                    const s = Math.sin(i * 91.7 + e.id) * 43758.5, u = s - Math.floor(s), s2 = Math.sin(i * 12.9 + e.id * 3) * 24634.6, v = s2 - Math.floor(s2);
                    const ang = u * 6.283, rad = Math.sqrt(v) * e.r * 0.9, fall = ((bt * 1.6 + u * 7) % 1);
                    const x = p.x + Math.cos(ang) * rad, y = p.y + Math.sin(ang) * rad + fall * 90 - 45;
                    ctx.moveTo(x, y); ctx.lineTo(x - 9, y + 26);
                }
                ctx.stroke();
            }
        }
    }

    /** Teinte d'écran, pluie, éclairs et bandeau d'alerte. */
    function drawScreen(ctx, me, dt) {
        const env = here(me);
        if (env.fog > 0.02) { ctx.fillStyle = `rgba(210,220,228,${0.28 * env.fog})`; ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT); }
        if (env.storm > 0.02) {
            ctx.fillStyle = `rgba(10,16,30,${0.3 * env.storm})`; ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
            ctx.strokeStyle = `rgba(190,210,235,${0.25 * env.storm})`; ctx.lineWidth = 1; ctx.beginPath();
            const bt = BATTLE.t;
            for (let i = 0; i < 90; i++) {
                const s = Math.sin(i * 78.2) * 43758.5, u = s - Math.floor(s), s2 = Math.sin(i * 37.7) * 24634.6, v = s2 - Math.floor(s2);
                const x = u * SCREEN_WIDTH, y = ((v + bt * 1.3 + u) % 1) * SCREEN_HEIGHT;
                ctx.moveTo(x, y); ctx.lineTo(x - 6, y + 18);
            }
            ctx.stroke();
            nextFlash -= dt * (0.4 + env.storm);
            if (nextFlash <= 0) { flash = 1; nextFlash = 3 + Math.random() * 6; thunderAt = 0.5 + Math.random() * 1.2; }
            if (thunderAt >= 0) { thunderAt -= dt; if (thunderAt < 0) Sound.thunder(); }
            cam.shake = Math.max(cam.shake, 1.5 * env.storm);
        }
        if (flash > 0) { ctx.fillStyle = `rgba(230,240,255,${0.45 * flash})`; ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT); flash = Math.max(0, flash - dt * 3); }
        const msg = env.storm > 0.05 ? "TEMPÊTE · radar et sonar brouillés, navigation difficile" : env.fog > 0.05 ? "BROUILLARD · vue et sonar réduits" : null;
        if (msg) drawText(ctx, msg, SCREEN_WIDTH / 2, 62, 15, env.storm > 0.05 ? [170, 200, 255] : [225, 232, 238], 0.6 + 0.4 * Math.max(env.storm, env.fog), true);
    }

    /** Carte du porte-avions : zones météo. */
    function drawMap(ctx, X, Y, k) {
        const t = V.simT || 0;
        for (const e of V.weather || []) {
            const p = pos(e, t), f = fade(e, p.a);
            if (f <= 0) continue;
            ctx.fillStyle = e.k === "fog" ? `rgba(220,230,235,${0.3 * f})` : `rgba(60,80,130,${0.45 * f})`;
            ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), e.r * k, 0, 6.3); ctx.fill();
        }
    }

    return { drawWorld, drawScreen, drawMap, here };
})();
