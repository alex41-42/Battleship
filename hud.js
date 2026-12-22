/**
 * hud.js — Interface de combat (coordonnées écran) : radar circulaire à balayage rotatif,
 * jauges du navire, viseur, tableau des scores, journal des coulés, repères d'échos hors écran.
 *
 * Radar : nord en haut, portée = celle de la classe. Le balayage tourne à la même vitesse
 * que celui de l'hôte (V.radar.a). Un écho apparaît quand le balayage passe sur la cible,
 * puis s'estompe jusqu'au tour suivant (CONTACT_LIFE) :
 *   verrouillage 1 : point jaune « ? »   2 : classe + vecteur vitesse   3 : fiable (rouge)
 */
const HUD = (() => {
    const blocks = []; // rectangles d'interface de l'image en cours
    let prev = [];     // ... et de l'image précédente : les commandes sont lues AVANT le dessin du HUD
    const block = (x, y, w, h) => blocks.push({ x, y, w, h });
    const overUI = (x, y) => prev.some((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    const col = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

    function bar(x, y, w, h, frac, color, back = "rgba(0,0,0,0.5)") {
        ctx.fillStyle = back; ctx.fillRect(x, y, w, h);
        ctx.fillStyle = color; ctx.fillRect(x, y, Math.max(0, w * U.clamp(frac, 0, 1)), h);
        ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }

    // ------------------------------------------------------------------ radar
    function radar(me, ships = []) {
        const R = Math.round(Math.min(120, SCREEN_HEIGHT * 0.17)), cx = 16 + R, cy = SCREEN_HEIGHT - 30 - R;
        const diving = me.depth > Cfg.HIDDEN_DEPTH;
        const range = diving ? me.cfg.sonar : me.cfg.radar, k = R / range; // plongé : radar coupé, il ne reste que le sonar
        block(cx - R, cy - R, R * 2, R * 2);
        ctx.save();
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.3); ctx.clip();
        ctx.fillStyle = "rgba(4,24,16,0.82)"; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
        // relief connu : les îles se lisent comme des taches vertes
        ctx.fillStyle = "rgba(70,170,90,0.55)";
        for (const isl of V.world.islands) { const dx = (isl.x - me.x) * k, dy = (isl.y - me.y) * k; if (Math.hypot(dx, dy) < R + isl.r * k) { ctx.beginPath(); ctx.arc(cx + dx, cy + dy, isl.r * k, 0, 6.3); ctx.fill(); } }
        // limites de la carte
        ctx.strokeStyle = "rgba(255,90,70,0.6)"; ctx.lineWidth = 1.5;
        ctx.strokeRect(cx + (0 - me.x) * k, cy + (0 - me.y) * k, WORLD * k, WORLD * k);
        // anneaux et réticule
        ctx.strokeStyle = "rgba(90,230,130,0.28)"; ctx.lineWidth = 1;
        for (const f of [1 / 3, 2 / 3]) { ctx.beginPath(); ctx.arc(cx, cy, R * f, 0, 6.3); ctx.stroke(); }
        ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();
        // portée des canons
        const gun = me.cfg.range * k;
        if (gun < R && !diving) { ctx.strokeStyle = "rgba(255,200,90,0.35)"; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.arc(cx, cy, gun, 0, 6.3); ctx.stroke(); ctx.setLineDash([]); }
        // balayage : secteur dégradé qui traîne derrière la ligne
        const a = V.radar.a;
        for (let i = 0; i < 36; i++) {
            const a0 = a - ((i + 1) / 36) * 1.1, a1 = a - (i / 36) * 1.1;
            ctx.fillStyle = `rgba(90,255,140,${0.26 * (1 - i / 36)})`;
            ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a0, a1 + 0.01); ctx.closePath(); ctx.fill();
        }
        ctx.strokeStyle = "rgba(150,255,180,0.95)"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke();
        // drapeaux (au sol, à la base ou portés) : toujours sur le radar, collés au bord s'ils sont hors portée
        for (const f of V.ctf?.flags || []) {
            let dx = (f.x - me.x) * k, dy = (f.y - me.y) * k; const m = Math.hypot(dx, dy), lim = R - 7;
            if (m > lim) { dx *= lim / m; dy *= lim / m; }
            const c = TEAM_COLORS[f.team][0].join(",");
            ctx.fillStyle = `rgb(${c})`; ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.moveTo(cx + dx - 4, cy + dy + 6); ctx.lineTo(cx + dx - 4, cy + dy - 6); ctx.lineTo(cx + dx + 6, cy + dy - 3); ctx.lineTo(cx + dx - 4, cy + dy); ctx.closePath(); ctx.fill();
            if (f.state === "carried") { ctx.beginPath(); ctx.arc(cx + dx, cy + dy, 9 + 2 * Math.sin(performance.now() / 150), 0, 6.3); ctx.stroke(); }
        }
        // échos
        const t = performance.now() / 1000;
        for (const c of V.radar.contacts) {
            const fade = U.clamp(1 - c.age / Cfg.CONTACT_LIFE, 0.12, 1);
            const ex = cx + (c.x + (c.lock >= 2 ? c.vx * c.age : 0) - me.x) * k, ey = cy + (c.y + (c.lock >= 2 ? c.vy * c.age : 0) - me.y) * k;
            const color = c.lock === 1 ? [255, 235, 90] : c.lock === 2 ? [255, 160, 60] : [255, 70, 70];
            const pulse = c.age < 0.6 ? 1 + (0.6 - c.age) * 6 : 1;   // « bip » au moment du ping
            ctx.fillStyle = col(color, fade); ctx.beginPath(); ctx.arc(ex, ey, (c.lock === 1 ? 3 : 4) * pulse, 0, 6.3); ctx.fill();
            if (c.lock >= 2) {
                ctx.strokeStyle = col(color, fade); ctx.lineWidth = 1.5;
                ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex + c.vx * 2.2 * k * 10, ey + c.vy * 2.2 * k * 10); ctx.stroke();
            }
            if (c.lock === 1) { ctx.fillStyle = col(color, fade); ctx.font = "bold 10px courier"; ctx.fillText("?", ex + 5, ey - 4); }
            else if (c.cls) { ctx.fillStyle = col(color, fade); ctx.font = "bold 10px courier"; ctx.fillText(Cfg.CLASSES[c.cls].label.slice(0, 4), ex + 6, ey - 4); }
        }
        // navires vus à l'œil ou alliés : points pleins (alliés en cyan, ennemis en rouge)
        for (const s of ships) {
            if (s.self || !s.alive) continue;
            const ex = cx + (s.s.x - me.x) * k, ey = cy + (s.s.y - me.y) * k, ally = isAlly(s.id);
            ctx.fillStyle = ally ? "#5fe6ff" : "#ff5a4a"; ctx.globalAlpha = s.alpha;
            ctx.beginPath(); ctx.arc(ex, ey, ally ? 4 : 3.5, 0, 6.3); ctx.fill();
            if (ally) { ctx.strokeStyle = "#5fe6ff"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(ex, ey, 7, 0, 6.3); ctx.stroke(); }
            ctx.globalAlpha = 1;
        }
        // mon navire et son cap
        ctx.fillStyle = "#fff"; ctx.beginPath();
        ctx.moveTo(cx + Math.cos(me.h) * 7, cy + Math.sin(me.h) * 7);
        ctx.lineTo(cx + Math.cos(me.h + 2.5) * 5, cy + Math.sin(me.h + 2.5) * 5);
        ctx.lineTo(cx + Math.cos(me.h - 2.5) * 5, cy + Math.sin(me.h - 2.5) * 5); ctx.fill();
        // zone visible à l'écran
        const w = SCREEN_WIDTH / cam.zoom * k, h = SCREEN_HEIGHT / cam.zoom * k;
        ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 1; ctx.strokeRect(cx + (cam.x - me.x) * k - w / 2, cy + (cam.y - me.y) * k - h / 2, w, h);
        ctx.restore();
        ctx.strokeStyle = "rgba(120,255,160,0.9)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.3); ctx.stroke();
        ctx.fillStyle = "rgba(150,255,180,0.9)"; ctx.font = "bold 11px courier"; ctx.textAlign = "center";
        ctx.fillText("N", cx, cy - R + 13); ctx.fillText(`${diving ? "SONAR" : "RADAR"} ${Math.round(range)} u`, cx, cy + R + 14); ctx.textAlign = "left";
    }

    // ------------------------------------------------------- jauges du navire
    /**
     * Zone du bas : une seule colonne centrée (barre de vie, boutons d'armes et d'équipements ont la MÊME largeur),
     * limitée par le radar à gauche et, pour le porte-avions, par la carte à droite : rien ne déborde, quelle que soit la fenêtre.
     */
    function panel(me) {
        const R = Math.round(Math.min(120, SCREEN_HEIGHT * 0.17)), left = 16 + 2 * R + 26;
        const right = me && me.cfg.carrier ? mapRect().s + 30 : 26, m = Math.max(left, right);
        const w = Math.max(240, Math.min(640, SCREEN_WIDTH - 2 * m));
        return { x: SCREEN_WIDTH / 2 - w / 2, w };
    }
    /** Taille de police qui fait tenir `label` (police à chasse fixe) dans `w` pixels. */
    const fitSize = (label, w, max = 12) => Math.max(8, Math.min(max, Math.floor((w - 8) / (label.length * 0.6))));
    function gauges(me) {
        const { x, w } = panel(me), y = SCREEN_HEIGHT - 64;
        const hpF = me.hp / me.cfg.hp;
        bar(x, y, w, 16, hpF, hpF > 0.5 ? "#4cc46a" : hpF > 0.25 ? "#e0b13a" : "#d9483b");
        if (me.regen) { // réparation en cours : liseré vert pulsé + texte
            ctx.strokeStyle = `rgba(120,255,160,${0.5 + 0.4 * Math.sin(performance.now() / 200)})`; ctx.lineWidth = 2; ctx.strokeRect(x - 2, y - 2, w + 4, 20);
            drawText(ctx, me.regen === 2 ? "À L'ABRI · réparation rapide" : "réparation", x + w - 4 - (me.regen === 2 ? 190 : 80), y - 6, 12, [120, 255, 160]);
        }
        drawText(ctx, `${Math.max(0, Math.round(me.hp))} / ${me.cfg.hp}`, x + w / 2, y + 13, 12, [255, 255, 255], 1, true);
        // canons : une barre par tourelle (pleine = prête)
        const n = me.cfg.turrets.length, bw = (w - (n - 1) * 4) / n;
        for (let i = 0; i < n; i++) bar(x + i * (bw + 4), y + 21, bw, 7, 1 - me.rel[i] / me.cfg.reload, me.rel[i] <= 0 ? "#ffd75a" : "#a77f2b");
        // vitesse
        const sp = Math.hypot(me.vx, me.vy), fwd = me.vx * Math.cos(me.h) + me.vy * Math.sin(me.h);
        drawText(ctx, `${Math.round(Math.abs(fwd) * 1.94)} nds${fwd < -1 ? " (arrière)" : ""}`, x, y + 46, 13, ThemeColors.title);
        // manette des gaz (-30 % .. 100 %) et barre
        const gx = x + 96, gw = w - 96;
        const zero = gw * (0.3 / 1.3);
        ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(gx, y + 35, gw, 6);
        ctx.fillStyle = me.thr >= 0 ? "#5b9cff" : "#ff8a5b";
        ctx.fillRect(gx + zero, y + 35, gw * (me.thr / 1.3), 6);
        ctx.fillStyle = "#fff"; ctx.fillRect(gx + zero - 1, y + 33, 2, 10);
        ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(gx, y + 46, gw, 6);
        ctx.fillStyle = "#fff"; ctx.fillRect(gx + gw / 2 + me.rud * gw / 2 - 2, y + 44, 4, 10);
        drawText(ctx, "gaz", gx - 30, y + 42, 10, ThemeColors.text); drawText(ctx, "barre", gx - 40, y + 53, 10, ThemeColors.text);
    }

    // ----------------------------------------- armes, munitions, profondeur
    /** Barre d'armes : 1 canons (illimités), 2 missiles, 3 torpilles. Cliquable ; la jauge basse = rechargement. */
    /** Armes de la classe dans l'ordre des touches 1, 2, 3, 4 : 0 canons, 1 missiles (frappe pour le porte-avions), 2 torpilles, 3 téléguidé. */
    const slotIds = (cfg) => (cfg.carrier ? [0, 1, 3, 4] : cfg.guided > 0 ? [0, 1, 2, 3, 4] : [0, 1, 2, 4]);
    function weapons(me) {
        const P = panel(me), y = SCREEN_HEIGHT - 102;
        const defs = {
            0: { label: "Canons", n: "∞", ready: me.cfg.carrier || me.depth <= Cfg.SHALLOW, rel: Math.min(...me.rel) / me.cfg.reload },
            1: me.cfg.carrier ? { label: "Frappe", n: me.ammo[0], ready: me.ammo[0] > 0, rel: me.wrel[0] / Cfg.STRIKE.reload }
                : { label: "Missiles", n: me.ammo[0], ready: me.depth <= Cfg.SHALLOW && me.ammo[0] > 0, rel: me.wrel[0] / Cfg.MISSILE.reload },
            2: { label: "Torpilles", n: me.ammo[1], ready: me.ammo[1] > 0, rel: me.wrel[1] / Cfg.TORPEDO.reload },
            3: !me.cfg.carrier ? { label: "Torp.guidée", n: me.ammo[2], ready: me.ammo[2] > 0, rel: me.wrel[2] / Cfg.GUIDED_TORP.reload } : { label: "Guidé", n: me.ammo[2], ready: me.ammo[2] > 0, rel: me.wrel[2] / Cfg.GUIDED.reload },
        };
        defs[4] = { label: "Anti-sm", n: me.ammo[3], ready: me.ammo[3] > 0, rel: me.wrel[3] / Cfg.ASW.reload };
        const ids = slotIds(me.cfg), n = ids.length, gap = 4, w2 = (P.w - gap * (n - 1)) / n, xs = P.x;
        ids.forEach((id, i) => {
            const s = defs[id], x = xs + i * (w2 + gap), label = `${i + 1} ${s.label} ${s.n}`;
            if (button(label, x, y, w2, 26, { active: BATTLE.wpn === id, enabled: s.ready, size: fitSize(label, w2) })) BATTLE.wpn = id;
            bar(x, y + 26, w2, 4, s.ready ? 1 - s.rel : 0, s.rel > 0 ? "#a77f2b" : "#ffd75a");
        });
        block(xs, y, P.w, 30);
        // équipements déposables : R mines de surface, T mines anti-sous-marines, F radar portatif, G tourelle
        if (me.cfg.deploy.some((c) => c > 0)) {
            const names = ["Mine", "Mine A-SM", "Radar", "Tourelle"], keys = ["R", "T", "F", "G"], items = [0, 1, 2, 3].filter((k) => me.cfg.deploy[k] > 0);
            const bw = (P.w - gap * (items.length - 1)) / items.length, ry = y - 28, can = me.drel <= 0;
            items.forEach((k, i) => {
                const label = `${keys[k]} ${names[k]} ${me.dep[k]}`, x = xs + i * (bw + gap);
                if (button(label, x, ry, bw, 22, { enabled: me.dep[k] > 0 && can, size: fitSize(label, bw, 11) })) { BATTLE.dseq = (BATTLE.dseq || 0) + 1; BATTLE.dk = k; }
            });
            block(xs, ry, P.w, 22);
        }
        if (me.cfg.canDive) { // jauge de profondeur à gauche de la colonne : X plonge / remonte
            const dx = xs - 16;
            bar(dx, y, 10, 30, me.depth, "#3b7fd9");
            drawText(ctx, "X", dx + 1, y + 44, 11, [255, 215, 90]);
            drawText(ctx, me.depth > 0.95 ? "plongé" : me.depth < 0.05 ? "surface" : "...", xs + P.w - 56, y - 6, 11, ThemeColors.text);
        }
    }

    // ------------------------------------------------------------ carte du porte-avions
    /** Rectangle de la carte : en bas à droite. */
    const mapRect = () => { const s = Math.round(Math.min(220, SCREEN_HEIGHT * 0.32, SCREEN_WIDTH * 0.2)); return { x: SCREEN_WIDTH - s - 14, y: SCREEN_HEIGHT - s - 14, s }; };
    /** Point du monde sous la souris si elle est sur la carte du porte-avions, sinon null. */
    function mapPoint(px, py, me) {
        if (!me.cfg.carrier || !me.alive) return null;
        const r = mapRect();
        if (px < r.x || px > r.x + r.s || py < r.y || py > r.y + r.s) return null;
        return { x: Math.round((px - r.x) / r.s * WORLD), y: Math.round((py - r.y) / r.s * WORLD) };
    }
    /** Toute la carte : îles, tous les navires vus, frappes annoncées, champ de la caméra. Cliquer = frappe à cet endroit. */
    function worldMap(me, ships) {
        const r = mapRect(), k = r.s / WORLD, X = (x) => r.x + x * k, Y = (y) => r.y + y * k;
        fillRect(ctx, r.x, r.y, r.s, r.s, [6, 22, 34], 0.82);
        ctx.strokeStyle = "rgba(120,200,255,0.6)"; ctx.lineWidth = 1.5; ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.s - 1, r.s - 1);
        ctx.fillStyle = "rgba(110,150,110,0.85)";
        for (const o of V.world.islands) { ctx.beginPath(); ctx.arc(X(o.x), Y(o.y), Math.max(2, o.r * k), 0, 6.3); ctx.fill(); }
        Weather.drawMap(ctx, X, Y, k); CtfFx.drawMap(ctx, X, Y, k);
        for (const kk of FX.pendingStrikes()) { // frappes annoncées
            ctx.strokeStyle = "rgba(255,110,70,0.95)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(X(kk.x), Y(kk.y), Math.max(4, kk.r * k) * (0.6 + 0.4 * (1 - kk.age / kk.life)), 0, 6.3); ctx.stroke();
        }
        for (const s of ships) {
            if (s.self || !s.alive) continue;
            ctx.fillStyle = col(seatColor(s.id)); ctx.fillRect(X(s.s.x) - 2.5, Y(s.s.y) - 2.5, 5, 5);
        }
        const vx0 = cam.x - SCREEN_WIDTH / 2 / cam.zoom, vy0 = cam.y - SCREEN_HEIGHT / 2 / cam.zoom;
        ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.s, r.s); ctx.clip(); // le champ de la caméra peut dépasser la carte
        ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 1; ctx.strokeRect(X(vx0), Y(vy0), SCREEN_WIDTH / cam.zoom * k, SCREEN_HEIGHT / cam.zoom * k);
        ctx.restore();
        ctx.fillStyle = "#fff"; ctx.save(); ctx.translate(X(me.x), Y(me.y)); ctx.rotate(me.h); ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-4, -4); ctx.lineTo(-4, 4); ctx.fill(); ctx.restore();
        drawText(ctx, "CARTE · clic = frappe", r.x + 6, r.y + 13, 11, [160, 220, 255]);
        const m = mapPoint(mouseX, mouseY, me);
        if (m) { ctx.strokeStyle = "rgba(255,140,90,0.95)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(X(m.x), Y(m.y), Math.max(4, Cfg.STRIKE.radius * k), 0, 6.3); ctx.stroke(); }
        block(r.x, r.y, r.s, r.s);
    }

    // ------------------------------------------------------------ viseur
    function crosshair(me, ships = []) {
        const w = screenToWorld(mouseX, mouseY);
        const d = Math.hypot(w.x - me.x, w.y - me.y), inRange = d <= me.cfg.range;
        const c = inRange ? "255,235,140" : "255,110,90";
        ctx.strokeStyle = `rgba(${c},0.95)`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(mouseX, mouseY, 13, 0, 6.3); ctx.moveTo(mouseX - 20, mouseY); ctx.lineTo(mouseX - 6, mouseY);
        ctx.moveTo(mouseX + 6, mouseY); ctx.lineTo(mouseX + 20, mouseY); ctx.moveTo(mouseX, mouseY - 20); ctx.lineTo(mouseX, mouseY - 6);
        ctx.moveTo(mouseX, mouseY + 6); ctx.lineTo(mouseX, mouseY + 20); ctx.stroke();
        const wpn = BATTLE.wpn;
        if (wpn === 4) { // anti-sous-marin : tir dans la direction visée, puis autoguidage
            drawText(ctx, V.proj.list.some((p) => p.own && p.k === "a" && p.lk) ? "ANTI-SM · sous-marin accroché" : "ANTI-SM · s'autoguide vers un sous-marin (≤ " + Cfg.ASW.lock + " u)", Math.min(mouseX + 20, SCREEN_WIDTH - 300), mouseY + 32, 12, [170, 255, 190]);
            return;
        }
        if (wpn === 3) { // missile téléguidé : il tourne vers ton curseur ; zone d'explosion autour du curseur
            const GW = me.cfg.carrier ? Cfg.GUIDED : Cfg.GUIDED_TORP, rr = Math.max(GW.radius * cam.zoom, 6);
            ctx.strokeStyle = "rgba(120,210,255,0.9)"; ctx.fillStyle = "rgba(120,210,255,0.12)"; ctx.setLineDash([5, 5]); ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(mouseX, mouseY, rr, 0, 6.3); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
            drawText(ctx, V.proj.list.some((p) => p.own && (p.k === "g" || p.k === "u")) ? "TÉLÉGUIDÉ · dirige-le avec le curseur" : `${me.cfg.carrier ? "missile" : "torpille"} téléguidé${me.cfg.canDive ? " (tirable en plongée)" : ""} · ${GW.speed} u/s`, Math.min(mouseX + 22, SCREEN_WIDTH - 300), mouseY + 36, 11, [160, 225, 255]);
            return;
        }
        if (me.cfg.carrier && wpn === 1) { // frappe aérienne : zone au sol, aucune limite de portée
            const rr = Cfg.STRIKE.radius * cam.zoom;
            ctx.fillStyle = "rgba(255,90,60,0.14)"; ctx.strokeStyle = "rgba(255,110,70,0.9)"; ctx.setLineDash([6, 5]); ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(mouseX, mouseY, Math.max(rr, 6), 0, 6.3); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
            drawText(ctx, `frappe · zone ${Cfg.STRIKE.radius} u · impact ${Cfg.STRIKE.delay} s après`, Math.min(mouseX + 22, SCREEN_WIDTH - 300), mouseY + 36, 11, [255, 200, 140]);
            return;
        }
        if (wpn === 0) {
            const flight = Math.min(d, me.cfg.range) / Cfg.SHELL_SPEED;
            drawText(ctx, `${Math.round(d)} u · ${flight.toFixed(1)} s${inRange ? "" : " (hors portée)"}`, mouseX + 20, mouseY + 28, 11, inRange ? [255, 235, 140] : [255, 110, 90]);
            return;
        }
        // Missile / torpille : on dessine la ZONE DE DÉGÂTS (noyau plein, décroissance jusqu'au bord).
        const W = wpn === 1 ? Cfg.MISSILE : Cfg.TORPEDO, rr = W.radius * cam.zoom, col2 = wpn === 1 ? "255,150,70" : "120,220,255";
        const g = ctx.createRadialGradient(mouseX, mouseY, rr * Cfg.FULL_FRAC, mouseX, mouseY, rr);
        g.addColorStop(0, `rgba(${col2},0.28)`); g.addColorStop(1, `rgba(${col2},0.04)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(mouseX, mouseY, rr, 0, 6.3); ctx.fill();
        ctx.strokeStyle = `rgba(${col2},0.8)`; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.arc(mouseX, mouseY, rr, 0, 6.3); ctx.stroke(); ctx.setLineDash([]);
        let note = `zone ${W.radius} u`;
        if (wpn === 1) {
            const near = [...ships.filter((s) => !s.self).map((s) => ({ x: s.s.x, y: s.s.y })), ...V.radar.contacts.filter((c) => c.lock >= 2)]
                .some((o) => Math.hypot(o.x - w.x, o.y - w.y) < 260);
            note += near ? " · VERROUILLÉ" : " · sans verrou (tir au point)";
            if (near) { ctx.strokeStyle = "#ff5a4a"; ctx.lineWidth = 2; ctx.strokeRect(mouseX - 22, mouseY - 22, 44, 44); }
        } else note += ` · ${(Math.min(d, W.range) / W.speed).toFixed(0)} s`;
        drawText(ctx, note, mouseX + 22, mouseY + 36, 11, [255, 235, 140]);
    }

    /** Dans le monde : portée des canons, balayage radar, flèches des échos hors écran. */
    function worldOverlay(me, t) {
        camApply(ctx);
        ctx.strokeStyle = "rgba(255,225,130,0.22)"; ctx.lineWidth = 1.5 / cam.zoom; ctx.setLineDash([10 / cam.zoom, 10 / cam.zoom]);
        if (me.depth <= Cfg.SHALLOW && BATTLE.wpn === 0) { ctx.beginPath(); ctx.arc(me.x, me.y, me.cfg.range, 0, 6.3); ctx.stroke(); }
        ctx.setLineDash([]);
        const rr = me.depth > Cfg.HIDDEN_DEPTH ? me.cfg.sonar : me.cfg.radar;
        ctx.strokeStyle = "rgba(110,255,160,0.12)"; ctx.lineWidth = 1 / cam.zoom;
        ctx.beginPath(); ctx.arc(me.x, me.y, rr, 0, 6.3); ctx.stroke();
        if (BATTLE.wpn === 2) { // torpilles : éventail de la salve jusqu'à la portée
            const T = Cfg.TORPEDO, a0 = Math.atan2(worldMouse().y - me.y, worldMouse().x - me.x);
            ctx.strokeStyle = "rgba(120,220,255,0.35)"; ctx.lineWidth = 1.5 / cam.zoom; ctx.setLineDash([14 / cam.zoom, 10 / cam.zoom]);
            for (let i = 0; i < T.count; i++) { const a = a0 + (i - (T.count - 1) / 2) * T.fan; ctx.beginPath(); ctx.moveTo(me.x, me.y); ctx.lineTo(me.x + Math.cos(a) * T.range, me.y + Math.sin(a) * T.range); ctx.stroke(); }
            ctx.setLineDash([]);
        }
        const a = V.radar.a;
        for (let i = 0; i < 14; i++) { // balayage visible sur la mer, très discret
            ctx.fillStyle = `rgba(110,255,160,${0.05 * (1 - i / 14)})`;
            ctx.beginPath(); ctx.moveTo(me.x, me.y); ctx.arc(me.x, me.y, rr, a - (i + 1) * 0.045, a - i * 0.045 + 0.005); ctx.closePath(); ctx.fill();
        }
        screenSpace(ctx);
    }

    /** Repères d'échos : cercle sur la carte, flèche au bord de l'écran si hors champ. */
    function contacts(me, visibleIds) {
        for (const c of V.radar.contacts) {
            if (visibleIds.has(c.id)) continue;
            const fade = U.clamp(1 - c.age / Cfg.CONTACT_LIFE, 0.15, 1);
            const color = c.lock === 1 ? [255, 235, 90] : c.lock === 2 ? [255, 160, 60] : [255, 70, 70];
            const p = worldToScreen(c.x + (c.lock >= 2 ? c.vx * c.age : 0), c.y + (c.lock >= 2 ? c.vy * c.age : 0));
            const label = c.lock === 1 ? "écho ?" : `${Cfg.CLASSES[c.cls].label}${c.lock === 3 ? " · " + (V.board[c.id]?.name ?? "") : ""}`;
            const inside = p.x > 20 && p.x < SCREEN_WIDTH - 20 && p.y > 20 && p.y < SCREEN_HEIGHT - 20;
            ctx.strokeStyle = col(color, fade); ctx.fillStyle = col(color, fade); ctx.lineWidth = 2;
            if (inside) {
                const rr = 16 + 6 * Math.sin(performance.now() / 250);
                ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, 6.3); ctx.stroke();
                drawText(ctx, label, p.x, p.y + 32, 12, color, fade, true);
            } else {
                const dx = p.x - SCREEN_WIDTH / 2, dy = p.y - SCREEN_HEIGHT / 2, s = Math.min((SCREEN_WIDTH / 2 - 26) / Math.abs(dx || 1e-6), (SCREEN_HEIGHT / 2 - 26) / Math.abs(dy || 1e-6));
                const ex = SCREEN_WIDTH / 2 + dx * s, ey = SCREEN_HEIGHT / 2 + dy * s, a = Math.atan2(dy, dx);
                ctx.beginPath(); ctx.moveTo(ex + Math.cos(a) * 12, ey + Math.sin(a) * 12); ctx.lineTo(ex + Math.cos(a + 2.5) * 10, ey + Math.sin(a + 2.5) * 10); ctx.lineTo(ex + Math.cos(a - 2.5) * 10, ey + Math.sin(a - 2.5) * 10); ctx.fill();
                drawText(ctx, `${label} ${Math.round(Math.hypot(c.x - me.x, c.y - me.y))}u`, ex - Math.cos(a) * 14, ey - Math.sin(a) * 14 + 4, 11, color, fade, true);
            }
        }
    }

    // --------------------------------------------- tableau, chrono, journal
    /** Alliés hors écran : flèche cyan au bord avec leur nom. */
    function allies(me, ships) {
        for (const s of ships) {
            if (!isAlly(s.id) || !s.alive) continue;
            const p = worldToScreen(s.s.x, s.s.y);
            if (p.x > 20 && p.x < SCREEN_WIDTH - 20 && p.y > 20 && p.y < SCREEN_HEIGHT - 20) continue;
            const dx = p.x - SCREEN_WIDTH / 2, dy = p.y - SCREEN_HEIGHT / 2, k = Math.min((SCREEN_WIDTH / 2 - 26) / Math.abs(dx || 1e-6), (SCREEN_HEIGHT / 2 - 26) / Math.abs(dy || 1e-6));
            const ex = SCREEN_WIDTH / 2 + dx * k, ey = SCREEN_HEIGHT / 2 + dy * k, a = Math.atan2(dy, dx);
            ctx.fillStyle = "#5fe6ff";
            ctx.beginPath(); ctx.moveTo(ex + Math.cos(a) * 12, ey + Math.sin(a) * 12); ctx.lineTo(ex + Math.cos(a + 2.5) * 10, ey + Math.sin(a + 2.5) * 10); ctx.lineTo(ex + Math.cos(a - 2.5) * 10, ey + Math.sin(a - 2.5) * 10); ctx.fill();
            drawText(ctx, `${V.board[s.id]?.name ?? "allié"} ${Math.round(Math.hypot(s.s.x - me.x, s.s.y - me.y))}u`, ex - Math.cos(a) * 14, ey - Math.sin(a) * 14 + 4, 11, [95, 230, 255], 1, true);
        }
    }

    function board() {
        const x = 12, y = 12, w = 230, rowH = 22;
        fillRect(ctx, x, y, w, 28 + V.board.length * rowH + (dmOn() ? 22 : 0), [10, 14, 22], 0.6);
        if (V.init?.teams || dmOn() || ctfOn()) { ctx.font = "14px courier"; const ml = ctfOn() ? "drapeau" : modeLabel(); drawText(ctx, ml, x + w - 8 - ctx.measureText(ml).width, y + 19, 14, [255, 215, 90]); }
        const left = Math.max(0, V.timeLeft), mm = Math.floor(left / 60), ss = String(left % 60).padStart(2, "0");
        drawText(ctx, `Temps ${mm}:${ss}`, x + 8, y + 19, 14, ThemeColors.title);
        V.board.forEach((b, i) => {
            const yy = y + 28 + i * rowH;
            fillRect(ctx, x + 8, yy + 4, 4, 14, seatColor(i));
            const alive = b.alive;
            drawText(ctx, `${b.name.slice(0, 12)}${i === V.seat ? " ★" : ""}${b.flag != null ? " ⚑" : ""}`, x + 18, yy + 15, 12, alive ? ThemeColors.title : [140, 140, 140], alive ? 1 : 0.6);
            if (alive) bar(x + 128, yy + 6, 60, 8, b.hp / Cfg.CLASSES[b.cls].hp, "#4cc46a");
            else drawText(ctx, "coulé", x + 128, yy + 15, 12, [220, 110, 100]);
            drawText(ctx, `${b.kills}✕`, x + 196, yy + 15, 12, ThemeColors.text);
        });
        if (dmOn()) drawText(ctx, `Objectif : ${Cfg.DM_KILLS} victimes`, x + 8, y + 28 + V.board.length * rowH + 14, 12, [255, 215, 90]);
        block(x, y, w, 28 + V.board.length * rowH + (dmOn() ? 22 : 0));
    }

    function feed() {
        const t = performance.now() / 1000;
        V.feed.forEach((f, i) => {
            const a = U.clamp(8 - (t - f.at), 0, 1);
            ctx.font = "13px courier";
            drawText(ctx, f.text, SCREEN_WIDTH - 14 - ctx.measureText(f.text).width, 70 + i * 20, 13, seatColor(f.seat) || ThemeColors.title, a);
        });
    }

    function frame() { prev = blocks.splice(0); }
    return { frame, block, overUI, allies, radar, gauges, weapons, crosshair, worldOverlay, contacts, board, feed, worldMap, mapPoint, slotIds };
})();
