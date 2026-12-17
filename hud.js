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
    const blocks = []; // rectangles d'interface : un clic dessus ne tire pas
    const block = (x, y, w, h) => blocks.push({ x, y, w, h });
    const overUI = (x, y) => blocks.some((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    const col = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

    function bar(x, y, w, h, frac, color, back = "rgba(0,0,0,0.5)") {
        ctx.fillStyle = back; ctx.fillRect(x, y, w, h);
        ctx.fillStyle = color; ctx.fillRect(x, y, Math.max(0, w * U.clamp(frac, 0, 1)), h);
        ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }

    // ------------------------------------------------------------------ radar
    function radar(me) {
        const R = Math.round(Math.min(120, SCREEN_HEIGHT * 0.17)), cx = 16 + R, cy = SCREEN_HEIGHT - 30 - R;
        const range = me.cfg.radar, k = R / range;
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
        if (gun < R) { ctx.strokeStyle = "rgba(255,200,90,0.35)"; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.arc(cx, cy, gun, 0, 6.3); ctx.stroke(); ctx.setLineDash([]); }
        // balayage : secteur dégradé qui traîne derrière la ligne
        const a = V.radar.a;
        for (let i = 0; i < 36; i++) {
            const a0 = a - ((i + 1) / 36) * 1.1, a1 = a - (i / 36) * 1.1;
            ctx.fillStyle = `rgba(90,255,140,${0.26 * (1 - i / 36)})`;
            ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a0, a1 + 0.01); ctx.closePath(); ctx.fill();
        }
        ctx.strokeStyle = "rgba(150,255,180,0.95)"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke();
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
        ctx.fillText("N", cx, cy - R + 13); ctx.fillText(`RADAR ${Math.round(range)} u`, cx, cy + R + 14); ctx.textAlign = "left";
    }

    // ------------------------------------------------------- jauges du navire
    function gauges(me) {
        const w = Math.min(360, SCREEN_WIDTH - 340), x = SCREEN_WIDTH / 2 - w / 2, y = SCREEN_HEIGHT - 70;
        if (w < 160) return;
        const hpF = me.hp / me.cfg.hp;
        bar(x, y, w, 16, hpF, hpF > 0.5 ? "#4cc46a" : hpF > 0.25 ? "#e0b13a" : "#d9483b");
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

    // ------------------------------------------------------------ viseur
    function crosshair(me) {
        const w = screenToWorld(mouseX, mouseY);
        const d = Math.hypot(w.x - me.x, w.y - me.y), inRange = d <= me.cfg.range;
        const c = inRange ? "255,235,140" : "255,110,90";
        ctx.strokeStyle = `rgba(${c},0.95)`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(mouseX, mouseY, 13, 0, 6.3); ctx.moveTo(mouseX - 20, mouseY); ctx.lineTo(mouseX - 6, mouseY);
        ctx.moveTo(mouseX + 6, mouseY); ctx.lineTo(mouseX + 20, mouseY); ctx.moveTo(mouseX, mouseY - 20); ctx.lineTo(mouseX, mouseY - 6);
        ctx.moveTo(mouseX, mouseY + 6); ctx.lineTo(mouseX, mouseY + 20); ctx.stroke();
        const flight = Math.min(d, me.cfg.range) / Cfg.SHELL_SPEED;
        drawText(ctx, `${Math.round(d)} u · ${flight.toFixed(1)} s${inRange ? "" : " (hors portée)"}`, mouseX + 20, mouseY + 28, 11, inRange ? [255, 235, 140] : [255, 110, 90]);
    }

    /** Dans le monde : portée des canons, balayage radar, flèches des échos hors écran. */
    function worldOverlay(me, t) {
        camApply(ctx);
        ctx.strokeStyle = "rgba(255,225,130,0.22)"; ctx.lineWidth = 1.5 / cam.zoom; ctx.setLineDash([10 / cam.zoom, 10 / cam.zoom]);
        ctx.beginPath(); ctx.arc(me.x, me.y, me.cfg.range, 0, 6.3); ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = "rgba(110,255,160,0.12)"; ctx.lineWidth = 1 / cam.zoom;
        ctx.beginPath(); ctx.arc(me.x, me.y, me.cfg.radar, 0, 6.3); ctx.stroke();
        const a = V.radar.a;
        for (let i = 0; i < 14; i++) { // balayage visible sur la mer, très discret
            ctx.fillStyle = `rgba(110,255,160,${0.05 * (1 - i / 14)})`;
            ctx.beginPath(); ctx.moveTo(me.x, me.y); ctx.arc(me.x, me.y, me.cfg.radar, a - (i + 1) * 0.045, a - i * 0.045 + 0.005); ctx.closePath(); ctx.fill();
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
    function board() {
        const x = 12, y = 12, w = 230, rowH = 22;
        fillRect(ctx, x, y, w, 28 + V.board.length * rowH, [10, 14, 22], 0.6);
        const left = Math.max(0, V.timeLeft), mm = Math.floor(left / 60), ss = String(left % 60).padStart(2, "0");
        drawText(ctx, `Temps ${mm}:${ss}`, x + 8, y + 19, 14, ThemeColors.title);
        V.board.forEach((b, i) => {
            const yy = y + 28 + i * rowH;
            fillRect(ctx, x + 8, yy + 4, 4, 14, PLAYER_COLORS[i]);
            const alive = b.alive;
            drawText(ctx, `${b.name.slice(0, 12)}${i === V.seat ? " ★" : ""}`, x + 18, yy + 15, 12, alive ? ThemeColors.title : [140, 140, 140], alive ? 1 : 0.6);
            if (alive) bar(x + 128, yy + 6, 60, 8, b.hp / Cfg.CLASSES[b.cls].hp, "#4cc46a");
            else drawText(ctx, "coulé", x + 128, yy + 15, 12, [220, 110, 100]);
            drawText(ctx, `${b.kills}✕`, x + 196, yy + 15, 12, ThemeColors.text);
        });
        block(x, y, w, 28 + V.board.length * rowH);
    }

    function feed() {
        const t = performance.now() / 1000;
        V.feed.forEach((f, i) => {
            const a = U.clamp(8 - (t - f.at), 0, 1);
            ctx.font = "13px courier";
            drawText(ctx, f.text, SCREEN_WIDTH - 14 - ctx.measureText(f.text).width, 70 + i * 20, 13, PLAYER_COLORS[f.seat] || ThemeColors.title, a);
        });
    }

    function frame() { blocks.length = 0; }
    return { frame, block, overUI, radar, gauges, crosshair, worldOverlay, contacts, board, feed };
})();
