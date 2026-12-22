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
    let strikes = []; // frappes aériennes annoncées : { x, y, r, age, life, sx, sy }
    let zones = [];   // zones de dégâts des explosions de missiles / torpilles (disque qui s'estompe)
    const recoil = new Map(); // "siège:tourelle" → recul 0..1
    const wakeAcc = new Map();

    function reset() { parts = []; rings = []; shells = []; wrecks = []; zones = []; strikes = []; recoil.clear(); wakeAcc.clear(); }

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
            Sound.gun(e.sx, e.sy, ctxInfo.cls(e.seat) === "cuirasse", e.seat === ctxInfo.me);
            if (info) { const m = Sprites.muzzle(info.cls, info, e.tur); muzzleFlash(m.x, m.y, m.a, info.cls === "cuirasse" ? 1.5 : 1); }
            else muzzleFlash(e.sx, e.sy, Math.atan2(e.ty - e.sy, e.tx - e.sx));
        } else if (e.type === "splash") {
            if (e.land) dust(e.x, e.y); else splash(e.x, e.y);
            Sound.splash(e.x, e.y);
        } else if (e.type === "hit") {
            explosion(e.x, e.y, 0.6 + Math.min(1, e.dmg / 110));
            Sound.hit(e.x, e.y, e.seat === ctxInfo.me);
            if (e.seat === ctxInfo.me) cam.shake = Math.max(cam.shake, 10 + e.dmg * 0.1);
        } else if (e.type === "resupply") { // coque réparée : soutes pleines
            if (e.seat === ctxInfo.me) { notify("Coque réparée : munitions réapprovisionnées"); Sound.select(); }
        } else if (e.type === "deploy") {
            Sound.deploy(e.x, e.y, e.seat === ctxInfo.me); splash(e.x, e.y);
        } else if (e.type === "tshot") { // tourelle posée : obus + petite flamme
            ObjFx.aimTurret(e.oid, Math.atan2(e.ty - e.sy, e.tx - e.sx)); shell(e);
            Sound.turretShot(e.sx, e.sy); muzzleFlash(e.sx, e.sy, Math.atan2(e.ty - e.sy, e.tx - e.sx));
        } else if (e.type === "flag") { // drapeau pris / lâché / ramené / capturé : annonce et jingle
            notify(flagText(e)); Sound.flag(e.what);
        } else if (e.type === "weather") {
            notify(e.k === "storm" ? "Une tempête se forme à proximité" : "Un banc de brouillard se forme à proximité");
        } else if (e.type === "crash") { // choc contre une île
            dust(e.x, e.y); explosion(e.x, e.y, 0.5 + Math.min(1, e.dmg / 120));
            Sound.crash(e.x, e.y, e.seat === ctxInfo.me);
            if (e.seat === ctxInfo.me) cam.shake = Math.max(cam.shake, 12 + e.dmg * 0.15);
        } else if (e.type === "spawn") { // réapparition : onde bleutée
            rings.push({ x: e.x, y: e.y, age: 0, life: 1.2, r0: 10, r1: 120, col: [150, 230, 255], add: true });
            Sound.select();
        } else if (e.type === "strike") { // frappe aérienne annoncée : cercle d'alerte, avions, sirène
            strikes.push({ x: e.x, y: e.y, r: e.r, age: 0, life: e.delay, sx: e.sx, sy: e.sy });
            Sound.strikeWarn(e.x, e.y); Sound.planes(e.x, e.y, e.delay);
        } else if (e.type === "launch") {
            if (e.k === "m" || e.k === "g") Sound.missileLaunch(e.x, e.y); else Sound.torpedoLaunch(e.x, e.y);
            if (e.k === "m" || e.k === "g") { // panache de lancement vertical
                muzzleFlash(e.x, e.y, e.h, 1.6);
                for (let i = 0; i < 8; i++) add({ x: e.x + R(-6, 6), y: e.y + R(-6, 6), vx: R(-10, 10), vy: R(-10, 10), r: R(6, 10), grow: 14, life: R(2, 3.2), a0: 0.5, col: [210, 210, 210], drag: 1 });
            } else for (let i = 0; i < 12; i++) add({ x: e.x + Math.cos(e.h) * 40 + R(-6, 6), y: e.y + Math.sin(e.h) * 40 + R(-6, 6), r: R(2, 4), grow: 5, life: R(1, 1.8), a0: 0.6, col: [235, 248, 255] }); // bulles de tube lance-torpilles
        } else if (e.type === "boom") {
            zones.push({ x: e.x, y: e.y, r: e.r, age: 0, life: 0.8, k: e.k });
            if (e.k === "s") { // chapelet de bombes
                for (let i = 0; i < 9; i++) explosion(e.x + R(-e.r * 0.75, e.r * 0.75), e.y + R(-e.r * 0.75, e.r * 0.75), 0.9 + Math.random() * 0.6);
                Sound.bombs(e.x, e.y); cam.shake = Math.max(cam.shake, Math.hypot(e.x - ctxInfo.me_x, e.y - ctxInfo.me_y) < 500 ? 14 : 0);
            } else if (e.k === "mn") { // mine : gerbe d'eau et flamme
                explosion(e.x, e.y, 1.3); splash(e.x, e.y, 3); Sound.mine(e.x, e.y);
                rings.push({ x: e.x, y: e.y, age: 0, life: 1.2, r0: 10, r1: Math.max(60, e.r * 0.9), col: [255, 220, 160] });
            } else if (e.k === "m" || e.k === "g") { explosion(e.x, e.y, e.k === "g" ? 1.6 : 2); Sound.explosion(e.x, e.y, 1.3); }
            else { // torpille : colonne d'eau
                Sound.torpedoBoom(e.x, e.y);
                splash(e.x, e.y, 2.6);
                rings.push({ x: e.x, y: e.y, age: 0, life: 1.4, r0: 10, r1: e.r * 0.9, col: [200, 240, 255] });
                add({ x: e.x, y: e.y, r: 14, grow: 60, life: 0.35, a0: 0.9, col: [255, 255, 255], add: true });
            }
            if (Math.hypot(e.x - (ctxInfo.me_x ?? 1e9), e.y - (ctxInfo.me_y ?? 1e9)) < 600) cam.shake = Math.max(cam.shake, 8);
        } else if (e.type === "sink") {
            explosion(e.x, e.y, 2.4);
            Sound.sink(e.x, e.y);
            for (let i = 0; i < 4; i++) setTimeout(() => explosion(e.x + R(-30, 30), e.y + R(-30, 30), 1.4), i * 220);
            const info = ctxInfo.shipInfo(e.seat);
            wrecks.push({ cls: ctxInfo.cls(e.seat), color: seatColor(e.seat), x: e.x, y: e.y, h: e.h, tur: info ? info.tur : [0, 0, 0], age: 0, life: 6 });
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
        for (const k of strikes) k.age += dt;
        strikes = strikes.filter((k) => k.age < k.life);
        for (const z of zones) z.age += dt;
        zones = zones.filter((z) => z.age < z.life);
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
        for (const z of zones) { // la zone de dégâts, visible un instant : noyau plein puis bord
            const t = z.age / z.life, col = z.k === "t" || z.k === "u" || z.k === "a" ? "120,220,255" : "255,150,70";
            const gr = g.createRadialGradient(z.x, z.y, z.r * Cfg.FULL_FRAC, z.x, z.y, z.r);
            gr.addColorStop(0, `rgba(${col},${0.35 * (1 - t)})`); gr.addColorStop(1, `rgba(${col},${0.05 * (1 - t)})`);
            g.fillStyle = gr; g.beginPath(); g.arc(z.x, z.y, z.r, 0, 6.3); g.fill();
            g.strokeStyle = `rgba(${col},${0.8 * (1 - t)})`; g.lineWidth = 2; g.beginPath(); g.arc(z.x, z.y, z.r, 0, 6.3); g.stroke();
        }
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

    /** Alerte au sol : cercle rouge pulsant + anneau qui se referme jusqu'à l'impact. */
    function drawStrikeWarnings(g) {
        for (const k of strikes) {
            const left = 1 - k.age / k.life, pulse = 0.5 + 0.5 * Math.sin(k.age * 10);
            g.fillStyle = `rgba(255,70,50,${0.07 + 0.08 * pulse})`; g.beginPath(); g.arc(k.x, k.y, k.r, 0, 6.3); g.fill();
            g.strokeStyle = `rgba(255,90,60,${0.55 + 0.35 * pulse})`; g.lineWidth = 3; g.setLineDash([16, 10]); g.beginPath(); g.arc(k.x, k.y, k.r, 0, 6.3); g.stroke(); g.setLineDash([]);
            g.strokeStyle = "rgba(255,220,120,0.9)"; g.lineWidth = 2.5; g.beginPath(); g.arc(k.x, k.y, k.r * left, 0, 6.3); g.stroke();
            g.beginPath(); g.moveTo(k.x - 14, k.y); g.lineTo(k.x + 14, k.y); g.moveTo(k.x, k.y - 14); g.lineTo(k.x, k.y + 14); g.stroke();
        }
    }

    /** Avions : trois silhouettes qui survolent la zone juste avant l'impact (cap = du porte-avions vers la cible). */
    function drawPlanes(g) {
        for (const k of strikes) {
            const dur = 1.8, p = (k.age - (k.life - dur)) / dur;
            if (p < 0 || p > 1) continue;
            const dx = k.x - k.sx, dy = k.y - k.sy, n = Math.hypot(dx, dy) || 1, ux = dx / n, uy = dy / n, a = Math.atan2(uy, ux);
            for (let i = 0; i < 3; i++) {
                const q = p - i * 0.04, along = -1500 + 2200 * q, side = (i - 1) * 45;
                if (q < 0 || q > 1) continue;
                const x = k.x + ux * along - uy * side, y = k.y + uy * along + ux * side;
                g.save(); g.translate(x + 14, y + 14); g.rotate(a); g.fillStyle = "rgba(0,0,0,0.22)"; g.fillRect(-9, -2, 18, 4); g.fillRect(-3, -11, 6, 22); g.restore(); // ombre
                g.save(); g.translate(x, y); g.rotate(a);
                g.fillStyle = "#c9d2da"; g.beginPath(); g.moveTo(14, 0); g.lineTo(-10, -3); g.lineTo(-10, 3); g.closePath(); g.fill(); // fuselage
                g.fillStyle = "#9aa6b0"; g.beginPath(); g.moveTo(3, 0); g.lineTo(-6, -15); g.lineTo(-9, -15); g.lineTo(-6, 0); g.lineTo(-9, 15); g.lineTo(-6, 15); g.closePath(); g.fill(); // ailes
                g.restore();
            }
        }
    }

    /** Dessus : obus, flammes, fumée, éclairs (après les navires). */
    function drawHigh(g) {
        drawStrikeWarnings(g); drawPlanes(g);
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

    /** Traînées : bulles pour les torpilles, flamme et fumée pour les missiles (une bouffée par image). */
    function trail(p, dt) {
        if (p.k === "t") add({ x: p.x, y: p.y, r: 2, grow: 3, life: 2.4, a0: 0.5, col: [235, 248, 255] });
        else if (p.k === "a") add({ x: p.x - Math.cos(p.h) * 8, y: p.y - Math.sin(p.h) * 8, r: 2.2, grow: 3.5, life: 1.6, a0: 0.5, col: [200, 255, 215] });
        else if (p.k === "u") for (let i = 0; i < 2; i++) add({ x: p.x - Math.cos(p.h) * i * 12, y: p.y - Math.sin(p.h) * i * 12, r: 2.5, grow: 4, life: 1.8, a0: 0.55, col: [200, 245, 255] }); // torpille téléguidée : sillage de bulles dense
        else if (p.k === "g") { // téléguidé : sillage blanc-bleu très long (il va à 900 u/s : une bouffée tous les ~15 u)
            for (let i = 0; i < 2; i++) add({ x: p.x - Math.cos(p.h) * (6 + i * 14), y: p.y - Math.sin(p.h) * (6 + i * 14), r: 3, grow: 6, life: 1.2, a0: 0.45, col: [220, 235, 255], drag: 0.6 });
            add({ x: p.x - Math.cos(p.h) * 8, y: p.y - Math.sin(p.h) * 8, r: 4, grow: -8, life: 0.25, a0: 1, col: [150, 200, 255], add: true });
        } else {
            add({ x: p.x - Math.cos(p.h) * 8, y: p.y - Math.sin(p.h) * 8, r: 3.5, grow: 9, life: 1.8, a0: 0.4, col: [215, 215, 215], drag: 0.8 });
            add({ x: p.x - Math.cos(p.h) * 6, y: p.y - Math.sin(p.h) * 6, r: 3, grow: -4, life: 0.18, a0: 1, col: [255, 170, 70], add: true });
        }
    }

    /** Corps des projectiles : torpilles sous les navires (low = true), missiles au-dessus. */
    function drawProj(g, list, low) {
        for (const p of list) {
            if ((p.k === "t" || p.k === "u" || p.k === "a") !== low) continue; // torpilles sous les navires
            g.save(); g.translate(p.x, p.y); g.rotate(p.h);
            if (p.k === "u") { g.fillStyle = p.own ? "#c9f3ff" : "#ff8a7a"; g.fillRect(-14, -2.6, 28, 5.2); g.fillStyle = "#1f6f94"; g.fillRect(6, -2.6, 8, 5.2); g.fillStyle = "#2c333a"; g.fillRect(-15, -4, 4, 8); }
            else if (p.k === "a") { g.fillStyle = p.own ? "#d6ffd9" : "#ff8a7a"; g.fillRect(-12, -2.4, 24, 4.8); g.fillStyle = p.lk ? "#ffd75a" : "#2f8f4a"; g.fillRect(5, -2.4, 7, 4.8); g.fillStyle = "#2c333a"; g.fillRect(-13, -4, 3, 8); }
            else if (p.k === "t") { g.fillStyle = p.own ? "#e9f4ff" : "#ff8a7a"; g.fillRect(-9, -2.2, 18, 4.4); g.fillStyle = "#2c333a"; g.fillRect(5, -2.2, 4, 4.4); }
            else if (p.k === "g") { g.fillStyle = "#ffffff"; g.fillRect(-12, -2, 26, 4); g.fillStyle = p.own ? "#46c8ff" : "#ff5a4a"; g.fillRect(6, -2, 7, 4); g.fillStyle = "#9fb2c4"; g.fillRect(-13, -5, 5, 10); }
            else { g.fillStyle = "#f3f3f3"; g.fillRect(-9, -2.4, 18, 4.8); g.fillStyle = p.own ? "#5bb0ff" : "#ff5a4a"; g.fillRect(4, -2.4, 5, 4.8); g.fillStyle = "#aaa"; g.fillRect(-10, -4, 4, 8); }
            g.restore();
        }
    }

    return { reset, wake, trail, drawProj, event, update, drawLow, drawHigh, recoilOf, splash, explosion, pendingStrikes: () => strikes };
})();
