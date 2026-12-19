/**
 * setup.js — Salon : choix du navire (classe), liste des joueurs, lancement.
 * Plus de placement de flotte : le combat se joue en temps réel sur une carte continue.
 */
const STAT_BARS = [
    ["Vitesse", (c) => c.maxSpeed / 54], ["Coque", (c) => c.hp / 1700], ["Puissance", (c) => (c.dmg * c.turrets.length / c.reload) / 130],
    ["Portée", (c) => c.range / 1600], ["Radar", (c) => c.radar / 3300], ["Discrétion", (c) => 1 / (c.stealthRadar * 0.5 + c.stealthVisual * 0.5) / 1.8],
];

function drawSetup() {
    fillRect(ctx, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, ThemeColors.font);
    const fresh = G.notice && performance.now() - G.noticeAt < 8000;
    drawTopBar(G.seat < 0 ? "Connexion..." : fresh ? G.notice : `Ton coin : ${CORNER_NAMES[G.seat]}. Choisis ton navire, puis Prêt.`);
    if (button("Menu", SCREEN_WIDTH - 90, 4, 80, 28)) return returnToMenu();
    if (G.seat < 0) return;

    const pad = 20, colW = Math.min(250, SCREEN_WIDTH * 0.3), top = 56;
    // --- liste des classes
    drawText(ctx, "Navire", pad, top + 14, 16, ThemeColors.title);
    let y = top + 24;
    for (const [id, c] of Object.entries(Cfg.CLASSES)) {
        if (button(c.label, pad, y, colW, 34, { active: G.cls === id, enabled: !G.sent })) G.cls = id;
        y += 38;
    }
    // --- fiche
    const c = Cfg.CLASSES[G.cls], fx = pad + colW + 24, fw = Math.min(380, SCREEN_WIDTH - fx - pad);
    if (fw > 150) {
        const bx = fx + fw / 2, by = top + 80;
        fillRect(ctx, fx, top + 24, fw, 120, [20, 26, 40]);
        ctx.save(); ctx.beginPath(); ctx.rect(fx, top + 24, fw, 120); ctx.clip();
        ctx.translate(bx, by); ctx.scale(Math.min(1.7, (fw - 30) / c.length), Math.min(1.7, (fw - 30) / c.length));
        Sprites.draw(ctx, G.cls, seatColor(G.seat), { x: 0, y: 0, h: Math.sin(performance.now() / 2500) * 0.3, tur: c.turrets.map(() => Math.sin(performance.now() / 900) * 0.8) });
        ctx.restore();
        let yy = drawParagraph(ctx, c.desc, fx, top + 166, fw, 14, ThemeColors.text) + 10;
        for (const [label, f] of STAT_BARS) {
            drawText(ctx, label, fx, yy + 10, 12, ThemeColors.text);
            fillRect(ctx, fx + 90, yy, fw - 90, 10, [30, 36, 52]);
            fillRect(ctx, fx + 90, yy, (fw - 90) * U.clamp(f(c), 0.05, 1), 10, seatColor(G.seat));
            yy += 18;
        }
        drawText(ctx, `${c.turrets.length} tourelle(s) · ${c.dmg} dégâts · recharge ${c.reload}s`, fx, yy + 14, 12, ThemeColors.text);
        drawText(ctx, c.carrier ? `${c.strikes} frappes aériennes · ${c.guided} téléguidés · vision de toute la carte` : `${c.missiles} missiles · ${c.torpedoes} salve(s) de torpilles${c.guided ? " · " + c.guided + (c.canDive ? " torpilles guidées" : " téléguidés") : ""} · sonar ${c.sonar} u${c.canDive ? " · plonge" : ""}`, fx, yy + 32, 12, [255, 215, 90]);
    }
    // --- joueurs + actions
    const px = Math.max(fx + fw + 24, SCREEN_WIDTH - 260), pw = SCREEN_WIDTH - px - pad;
    if (pw > 150) {
        drawText(ctx, "Joueurs", px, top + 14, 16, ThemeColors.title);
        let py = top + 28;
        if (G.isHost) { if (button("Mode : " + modeLabel(G.teams, G.dm), px, py, pw, 28, { size: 13 })) G.host.setTeams(G.dm ? 0 : G.teams === 0 ? 3 : G.teams === 3 ? 2 : "dm"); }
        else drawText(ctx, "Mode : " + modeLabel(G.teams, G.dm), px, py + 18, 13, ThemeColors.sel_text);
        py += 36;
        for (let i = 0; i < Cfg.PLAYERS; i++) {
            if (G.teams && i % G.teams === 0) { drawText(ctx, "Équipe " + TEAM_NAMES[teamOf(i)], px, py + 11, 11, TEAM_TEXT[teamOf(i)]); py += 16; }
            const s = G.lobby[i];
            const label = s ? `${s.name} ${s.ready ? "✓ prêt" : "se prépare"}` : "libre (un bot au lancement)";
            fillRect(ctx, px, py + 3, 4, 14, seatColor(i));
            drawText(ctx, label, px + 12, py + 15, 14, s ? ThemeColors.sel_text : ThemeColors.text, s ? 1 : 0.6);
            py += 22;
        }
        py += 6;
        if (G.isHost && G.online) {
            drawText(ctx, "Code de la salle", px, py + 14, 13, ThemeColors.text);
            drawText(ctx, G.code || (G.netError ? "—" : "..."), px, py + 46, 34, G.code ? [255, 215, 90] : ThemeColors.text);
            if (G.netError) py = drawParagraph(ctx, G.netError, px, py + 66, pw, 12, [255, 140, 120]) - 20;
            py += 60;
        }
        py += 8;
        if (button(G.sent ? "En attente des autres..." : "Prêt", px, py, pw, 38, { enabled: !G.sent, primary: true })) {
            G.sent = true;
            clientSend({ type: "setup", name: "", cls: G.cls });
        }
        py += 46;
        if (G.isHost) {
            if (button("Lancer", px, py, pw, 38, { enabled: G.sent, primary: true })) {
                const problem = G.host.start();
                if (problem) notify(problem);
            }
        } else if (G.sent) drawText(ctx, "L'hôte lancera la partie.", px, py + 20, 13, ThemeColors.text);
    }
}
