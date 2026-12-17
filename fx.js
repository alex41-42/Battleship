/**
 * fx.js — Effets visuels : sillages, obus en vol, tirs, gerbes d'eau, explosions,
 * fumées, épaves. Tout est en coordonnées monde. Les effets ne servent qu'à l'affichage :
 * aucune règle de jeu n'en dépend (les dégâts viennent de l'hôte).
 */
const FX = (() => {
    const MAX = 1800;
    let parts = [];   // particules génériques (cercles)
    let rings = [];   // ondes de choc / gerbes
    let shells = [];  // obus en vol (affichage)
    let wrecks = [];  // épaves qui coulent
    const recoil = new Map(); // "siège:tourelle" → recul 0..1
    const wakeAcc = new Map();

    function reset() { parts = []; rings = []; shells = []; wrecks = []; recoil.clear(); wakeAcc.clear(); }

    const R = (a, b) => a + Math.random() * (b - a);
    function add(p) { if (parts.length < MAX) parts.push(Object.assign({ age: 0, drag: 1, grow: 0, add: false, a0: 1, vx: 0, vy: 0, col: [255, 255, 255] }, p)); }

    /** Sillage : écume à la poupe + gerbe d'étrave, proportionnelles à la vitesse. */
    function wake(id, s, cfg, dt) {
        const sp = Math.hypot(s.vx, s.vy), k = sp / cfg.maxSpeed;
        if (k < 0.08) return;
        let acc = (wakeAcc.get(id) || 0) + dt * (10 + 30 * k);
        const ch = Math.cos(s.h), sh = Math.sin(s.h);
        while (acc >= 1) {
            acc -= 1;
            const sx = s.x - ch * cfg.length * 0.46, sy = s.y - sh * cfg.length * 0.46;
            add({ x: sx + R(-3, 3), y: sy + R(-3, 3), r: cfg.width * R(0.35, 0.55), grow: cfg.width * 0.22, life: 4.5, a0: 0.2 * Math.min(1, k + 0.2), col: [225, 240, 250] });
            if (Math.random() < 0.6) { // lignes en V : deux bouffées latérales qui s'écartent
                for (const side of [-1, 1])
                    add({ x: sx, y: sy, vx: -sh * side * R(3, 7) - ch * 2, vy: ch * side * R(3, 7) - sh * 2, r: cfg.width * 0.2, grow: cfg.width * 0.1, life: 3, a0: 0.14 * k, col: [225, 240, 250], drag: 1.2 });
            }
            if (k > 0.35) add({ x: s.x + ch * cfg.length * 0.46 + R(-2, 2), y: s.y + sh * cfg.length * 0.46 + R(-2, 2), vx: R(-4, 4), vy: R(-4, 4), r: R(1.5, 3), grow: 2, life: 0.9, a0: 0.5, col: [240, 250, 255], drag: 2 }); // gerbe d'étrave
        }
        wakeAcc.set(id, acc);
    }

    function muzzleFlash(x, y, a, big = 1) {
        add({ x, y, r: 4 * big, grow: 22 * big, life: 0.12, a0: 1, col: [255, 220, 130], add: true });
        for (let i = 0; i < 5; i++) {
            const d = a + R(-0.25, 0.25), v = R(30, 90) * big;
            add({ x, y, vx: Math.cos(d) * v, vy: Math.sin(d) * v, r: R(4, 8) * big, grow: R(10, 18), life: R(1.2, 2.2), a0: 0.55, col: [170, 170, 170], drag: 1.6 });
        }
    }

    function splash(x, y, size = 1) {
        rings.push({ x, y, age: 0, life: 1.1, r0: 4 * size, r1: 34 * size, col: [235, 248, 255] });
        for (let i = 0; i < 14 * size; i++) {
            const a = R(0, 6.28), v = R(25, 80) * size;
            add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: R(1.5, 4) * size, grow: -1, life: R(0.5, 1.1), a0: 0.85, col: [240, 250, 255], drag: 2.4 });
        }
        add({ x, y, r: 10 * size, grow: 14 * size, life: 1.8, a0: 0.4, col: [235, 248, 255] });
    }

    function explosion(x, y, size = 1) {
        rings.push({ x, y, age: 0, life: 0.55, r0: 6 * size, r1: 55 * size, col: [255, 200, 120], add: true });
        add({ x, y, r: 10 * size, grow: 50 * size, life: 0.2, a0: 1, col: [255, 240, 190], add: true });
        for (let i = 0; i < 18 * size; i++) {
            const a = R(0, 6.28), v = R(20, 120) * size;
            add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: R(5, 12) * size, grow: R(-6, 10), life: R(0.4, 0.9), a0: 0.9, col: [255, R(110, 200) | 0, 40], drag: 2.2, add: true });
        }
        for (let i = 0; i < 6 * size; i++) { // fumée noire qui s'attarde
            const a = R(0, 6.28), v = R(5, 40) * size;
            add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 6, r: R(5, 10) * size, grow: R(5, 10), life: R(2.5, 4.5), a0: 0.4, col: [45, 45, 48], drag: 0.7 });
        }
    }

    function dust(x, y) {
        for (let i = 0; i < 10; i++) {
            const a = R(0, 6.28), v = R(10, 50);
            add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: R(5, 10), grow: 14, life: R(1, 1.8), a0: 0.5, col: [190, 170, 120], drag: 1.8 });
        }
    }

    /** Obus : trajectoire rectiligne ; taille et ombre simulent l'altitude (arc balistique). */
    function shell(e) {
        const d = Math.hypot(e.tx - e.sx, e.ty - e.sy);
        shells.push({ sx: e.sx, sy: e.sy, tx: e.tx, ty: e.ty, flight: Math.max(0.05, d / e.spd), age: 0 });
    }

    /** Traite un événement de l'hôte (shot / splash / hit / sink). `ships` : id → classe & coordonnées. */
    function event(e, ctxInfo) {
        if (e.type === "shot") {
            const info = ctxInfo.shipInfo(e.seat);
            recoil.set(e.seat + ":" + e.tur, 1);
            shell(e);
            if (info) { const m = Sprites.muzzle(info.cls, info, e.tur); muzzleFlash(m.x, m.y, m.a, info.cls === "cuirasse" ? 1.5 : 1); }
            else muzzleFlash(e.sx, e.sy, Math.atan2(e.ty - e.sy, e.tx - e.sx));
        } else if (e.type === "splash") {
            if (e.land) dust(e.x, e.y); else splash(e.x, e.y);
        } else if (e.type === "hit") {
            explosion(e.x, e.y, 0.6 + Math.min(1, e.dmg / 110));
            if (e.seat === ctxInfo.me) cam.shake = Math.max(cam.shake, 10 + e.dmg * 0.1);
        } else if (e.type === "sink") {
            explosion(e.x, e.y, 2.4);
            for (let i = 0; i < 4; i++) setTimeout(() => explosion(e.x + R(-30, 30), e.y + R(-30, 30), 1.4), i * 220);
            const info = ctxInfo.shipInfo(e.seat);
            wrecks.push({ cls: ctxInfo.cls(e.seat), color: PLAYER_COLORS[e.seat], x: e.x, y: e.y, h: e.h, tur: info ? info.tur : [0, 0, 0], age: 0, life: 6 });
            if (e.seat === ctxInfo.me) cam.shake = 24;
        }
    }

    function update(dt) {
        for (const p of parts) {
            p.age += dt;
            const d = Math.exp(-p.drag * dt);
            p.vx *= d; p.vy *= d; p.x += p.vx * dt; p.y += p.vy * dt;
            p.r = Math.max(0.1, p.r + p.grow * dt);
        }
        parts = parts.filter((p) => p.age < p.life);
        for (const r of rings) r.age += dt;
        rings = rings.filter((r) => r.age < r.life);
        for (const s of shells) s.age += dt;
        shells = shells.filter((s) => s.age < s.flight);
        for (const w of wrecks) w.age += dt;
        wrecks = wrecks.filter((w) => w.age < w.life);
        for (const [k, v] of recoil) { const n = v - dt * 4; if (n <= 0) recoil.delete(k); else recoil.set(k, n); }
    }

    const recoilOf = (seat, n) => Array.from({ length: n }, (_, i) => recoil.get(seat + ":" + i) || 0);

    function drawParts(g, additive) {
        for (const p of parts) {
            if (p.add !== additive) continue;
            const t = p.age / p.life, a = p.a0 * (1 - t) * (p.add ? 1 : Math.min(1, (1 - t) * 3));
            if (a <= 0.01) continue;
            g.fillStyle = `rgba(${p.col[0]},${p.col[1]},${p.col[2]},${a})`;
            g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.3); g.fill();
        }
    }

    /** Dessous : écume, gerbes, épaves (avant les navires). */
    function drawLow(g) {
        drawParts(g, false);
        for (const r of rings) {
            if (r.add) continue;
            const t = r.age / r.life;
            g.strokeStyle = `rgba(${r.col},${0.7 * (1 - t)})`; g.lineWidth = 2.5 * (1 - t) + 0.5;
            g.beginPath(); g.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * Math.sqrt(t), 0, 6.3); g.stroke();
        }
        for (const w of wrecks) {
            const t = w.age / w.life;
            g.fillStyle = `rgba(10,10,10,${0.35 * (1 - t)})`; g.beginPath(); g.ellipse(w.x, w.y, 90 * (0.5 + t), 55 * (0.5 + t), w.h, 0, 6.3); g.fill(); // nappe de mazout
            Sprites.draw(g, w.cls, w.color, { x: w.x, y: w.y, h: w.h + t * 0.5, tur: w.tur }, null, Math.max(0, 1 - t * 1.3));
        }
    }

    /** Dessus : obus, flammes, fumée, éclairs (après les navires). */
    function drawHigh(g) {
        drawParts(g, false);
        for (const s of shells) {
            const p = s.age / s.flight, x = s.sx + (s.tx - s.sx) * p, y = s.sy + (s.ty - s.sy) * p, alt = Math.sin(p * Math.PI);
            const ux = (s.tx - s.sx) / Math.hypot(s.tx - s.sx, s.ty - s.sy || 1) || 0, uy = (s.ty - s.sy) / (Math.hypot(s.tx - s.sx, s.ty - s.sy) || 1);
            g.fillStyle = "rgba(0,0,0,0.25)"; g.beginPath(); g.arc(x + alt * 10, y + alt * 10, 2.5, 0, 6.3); g.fill(); // ombre au sol
            g.strokeStyle = "rgba(255,230,170,0.55)"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - ux * 22, y - uy * 22); g.lineTo(x, y); g.stroke();
            g.fillStyle = "#fff4cf"; g.beginPath(); g.arc(x, y, 2.4 + alt * 1.6, 0, 6.3); g.fill();
        }
        g.globalCompositeOperation = "lighter";
        drawParts(g, true);
        for (const r of rings) {
            if (!r.add) continue;
            const t = r.age / r.life;
            g.strokeStyle = `rgba(${r.col},${0.8 * (1 - t)})`; g.lineWidth = 4 * (1 - t) + 0.5;
            g.beginPath(); g.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * t, 0, 6.3); g.stroke();
        }
        g.globalCompositeOperation = "source-over";
    }

    return { reset, wake, event, update, drawLow, drawHigh, recoilOf, splash, explosion };
})();
