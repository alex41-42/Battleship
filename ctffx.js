/**
 * ctffx.js — Capture du drapeau côté client : bases, drapeaux, score, flèches vers les objectifs.
 * Les données viennent du dernier instantané (V.ctf) et de l'init (V.init.bases).
 */
const CtfFx = (() => {
    const col = (t, a = 1) => `rgba(${TEAM_COLORS[t][0].join(",")},${a})`;

    function flag(ctx, x, y, t, bt, scale = 1) {
        ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
        ctx.strokeStyle = "#ddd"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -46); ctx.stroke();
        const w = Math.sin(bt * 5) * 3;
        ctx.fillStyle = col(t); ctx.beginPath(); ctx.moveTo(0, -46); ctx.quadraticCurveTo(14, -52 + w, 30, -44); ctx.quadraticCurveTo(14, -36 - w, 0, -30); ctx.fill();
        ctx.restore();
    }

    function drawWorld(ctx, bt) {
        if (!V.init?.bases) return;
        V.init.bases.forEach((b, t) => { // bases : disque teinté, anneau de capture
            const p = 0.5 + 0.5 * Math.sin(bt * 2 + t);
            ctx.fillStyle = col(t, 0.10); ctx.strokeStyle = col(t, 0.55 + 0.2 * p); ctx.lineWidth = 3 / cam.zoom;
            ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.3); ctx.fill(); ctx.stroke();
            ctx.setLineDash([10, 12]); ctx.beginPath(); ctx.arc(b.x, b.y, Cfg.CTF.capture, 0, 6.3); ctx.stroke(); ctx.setLineDash([]);
        });
        for (const f of V.ctf?.flags || []) {
            if (f.state === "carried") { // porté : petit fanion au-dessus du porteur
                flag(ctx, f.x, f.y - 6, f.team, bt, 1.1);
                continue;
            }
            if (f.state === "dropped") { ctx.strokeStyle = col(f.team, 0.8); ctx.lineWidth = 2 / cam.zoom; ctx.beginPath(); ctx.arc(f.x, f.y, Cfg.CTF.pick * (0.8 + 0.2 * Math.sin(bt * 6)), 0, 6.3); ctx.stroke(); }
            flag(ctx, f.x, f.y, f.team, bt, 1.4);
        }
    }

    /** Bandeau de score, état des drapeaux et flèches vers les objectifs hors écran. */
    function drawScreen(ctx, me) {
        const F = V.ctf;
        if (!F) return;
        const cx = SCREEN_WIDTH / 2;
        fillRect(ctx, cx - 120, 8, 240, 34, [10, 14, 22], 0.65);
        drawText(ctx, `${F.score[0]}`, cx - 70, 33, 26, TEAM_TEXT[0], 1, true);
        drawText(ctx, `${F.score[1]}`, cx + 70, 33, 26, TEAM_TEXT[1], 1, true);
        drawText(ctx, `première à ${Cfg.CTF.toWin}`, cx, 30, 12, ThemeColors.text, 1, true);
        const mine = V.board[V.seat]?.team ?? teamOf(V.seat);
        const st = (f) => (f.state === "home" ? "à la base" : f.state === "dropped" ? "au sol" : "volé");
        drawText(ctx, `Ton drapeau : ${st(F.flags[mine])}  ·  drapeau ennemi : ${st(F.flags[1 - mine])}`, cx, 58, 12, [255, 215, 90], 1, true);
        if (me.flag != null) drawText(ctx, "TU PORTES LE DRAPEAU : ramène-le à ta base !", cx, 78, 15, [255, 235, 120], 1, true);
        for (const f of F.flags) { // flèche vers chaque drapeau hors écran
            const p = worldToScreen(f.x, f.y);
            if (p.x > 24 && p.x < SCREEN_WIDTH - 24 && p.y > 24 && p.y < SCREEN_HEIGHT - 24) continue;
            const dx = p.x - SCREEN_WIDTH / 2, dy = p.y - SCREEN_HEIGHT / 2, k = Math.min((SCREEN_WIDTH / 2 - 40) / Math.abs(dx || 1e-6), (SCREEN_HEIGHT / 2 - 40) / Math.abs(dy || 1e-6));
            const ex = SCREEN_WIDTH / 2 + dx * k, ey = SCREEN_HEIGHT / 2 + dy * k, a = Math.atan2(dy, dx);
            ctx.fillStyle = col(f.team);
            ctx.beginPath(); ctx.moveTo(ex + Math.cos(a) * 13, ey + Math.sin(a) * 13); ctx.lineTo(ex + Math.cos(a + 2.5) * 11, ey + Math.sin(a + 2.5) * 11); ctx.lineTo(ex + Math.cos(a - 2.5) * 11, ey + Math.sin(a - 2.5) * 11); ctx.fill();
            drawText(ctx, `⚑ ${Math.round(Math.hypot(f.x - me.x, f.y - me.y))}u`, ex - Math.cos(a) * 16, ey - Math.sin(a) * 16 + 4, 11, TEAM_TEXT[f.team], 1, true);
        }
    }

    /** Carte du porte-avions : bases et drapeaux. */
    function drawMap(ctx, X, Y, k) {
        if (!V.init?.bases) return;
        V.init.bases.forEach((b, t) => { ctx.strokeStyle = col(t, 0.9); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(X(b.x), Y(b.y), b.r * k, 0, 6.3); ctx.stroke(); });
        for (const f of V.ctf?.flags || []) { ctx.fillStyle = col(f.team); ctx.fillRect(X(f.x) - 3, Y(f.y) - 3, 6, 6); }
    }

    return { drawWorld, drawScreen, drawMap };
})();
