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
    drawTopBar(G.seat < 0 ? "Connexion..." : fresh ? G.notice : teamsOn() ? "Choisis ton nom, ton équipe et ton navire, puis Prêt." : `Ton coin : ${CORNER_NAMES[G.seat]}. Choisis ton nom et ton navire, puis Prêt.`);
    if (button("Menu", SCREEN_WIDTH - 90, 4, 80, 28)) return returnToMenu();
    if (G.seat < 0) return;

    const pad = 20, colW = Math.min(250, SCREEN_WIDTH * 0.3), top = 56;
    // --- liste des classes
    if (!G.sent && G.seat >= 0 && teamsOn()) G.plan = lobbyPlan(G.lobby.map((s, i) => (i === G.seat ? { ...(s || { name: "…" }), team: G.team } : s)), G.teams, G.cap); // aperçu immédiat de mon choix d'équipe
    // --- nom (clic pour écrire, Entrée pour valider)
    drawText(ctx, "Nom", pad, top + 14, 16, ThemeColors.title);
    const nb = { x: pad, y: top + 22, w: colW, h: 30 };
    const hov = mouseX >= nb.x && mouseX <= nb.x + nb.w && mouseY >= nb.y && mouseY <= nb.y + nb.h;
    if (click && !G.sent) nameEdit.on = hov;
    fillRect(ctx, nb.x, nb.y, nb.w, nb.h, nameEdit.on ? [34, 44, 70] : [20, 26, 40]); drawRect(ctx, nb.x + 0.5, nb.y + 0.5, nb.w - 1, nb.h - 1, nameEdit.on ? [255, 215, 90] : [90, 110, 160], 1);
    const caret = nameEdit.on && Math.floor(performance.now() / 500) % 2 === 0 ? "|" : "";
    drawText(ctx, G.name ? G.name + caret : nameEdit.on ? caret : `Joueur ${G.seat + 1}`, nb.x + 8, nb.y + 21, 15, G.name || nameEdit.on ? ThemeColors.sel_text : ThemeColors.text, G.name || nameEdit.on ? 1 : 0.5);
    let y = nb.y + nb.h + 10;
    // --- équipe souhaitée (modes par équipes) : « Auto » ou une équipe, tant qu'elle n'est pas complète
    if (teamsOn()) {
        drawText(ctx, "Équipe", pad, y + 12, 16, ThemeColors.title);
        const opts = [null, ...Array.from({ length: teamCountOf() }, (_, t) => t)], bw = (colW - 4 * (opts.length - 1)) / opts.length;
        opts.forEach((t, i) => {
            const taken = t == null ? 0 : G.lobby.filter((s, k) => s && k !== G.seat && s.team === t).length;
            const full = t != null && taken >= teamSize();
            if (button(t == null ? "Auto" : TEAM_NAMES[t], pad + i * (bw + 4), y + 18, bw, 28, { active: G.team === t, enabled: !G.sent && !full, size: 12 })) G.team = t;
        });
        y += 56;
    }
    drawText(ctx, "Navire", pad, y + 10, 16, ThemeColors.title);
    y += 20;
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
        drawText(ctx, c.carrier ? `${c.strikes} frappes aériennes · ${c.guided} téléguidés · vision de toute la carte` : `${c.missiles} missiles · ${c.torpedoes} salve(s) de torpilles${c.guided ? " · " + c.guided + (c.carrier ? " téléguidés" : " torpilles guidées") : ""} · sonar ${c.sonar} u${c.canDive ? " · plonge" : ""}`, fx, yy + 32, 12, [255, 215, 90]);
    }
    // --- joueurs + actions
    const px = Math.max(fx + fw + 24, SCREEN_WIDTH - 260), pw = SCREEN_WIDTH - px - pad;
    if (pw > 150) {
        drawText(ctx, "Joueurs", px, top + 14, 16, ThemeColors.title);
        let py = top + 28;
        const label = modeLabel(G.teams, G.dm, G.ctf);
        if (G.isHost) {
            if (button("Mode : " + label, px, py, pw, 28, { size: 13 })) {
                const order = [0, 3, 2, 4, "ctf", "dm"], cur = G.dm ? "dm" : G.ctf ? "ctf" : G.teams;
                if (!G.host.setTeams(order[(order.indexOf(cur) + 1) % order.length])) notify("Mode refusé : des joueurs occupent des sièges absents de ce mode.");
            }
        } else drawText(ctx, "Mode : " + label, px, py + 18, 13, ThemeColors.sel_text);
        py += 36;
        const seatRow = (i) => {
            const s = G.lobby[i];
            const text = s ? `${s.name} ${s.ready ? "✓" : "…"}` : "libre (bot)";
            fillRect(ctx, px, py + 3, 4, 14, seatColor(i));
            drawText(ctx, text, px + 12, py + 15, 14, s ? ThemeColors.sel_text : ThemeColors.text, s ? 1 : 0.6);
            py += 22;
        };
        if (teamsOn()) {
            for (let t = 0; t < teamCountOf(); t++) {
                drawText(ctx, "Équipe " + TEAM_NAMES[t], px, py + 11, 11, TEAM_TEXT[t]); py += 16;
                for (let i = 0; i < G.cap; i++) if (G.plan.team[i] === t) seatRow(i);
            }
        } else for (let i = 0; i < G.cap; i++) seatRow(i);
        if (G.ctf) py = drawParagraph(ctx, `Capture du drapeau : prends le drapeau ennemi et ramène-le à ta base (${Cfg.CTF.toWin} captures). Les morts réapparaissent.`, px, py + 6, pw, 12, ThemeColors.text) - 6;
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
            nameEdit.on = false; G.name = G.name.trim();
            try { localStorage.setItem("bn-name", G.name); } catch { /* stockage indisponible : tant pis */ }
            clientSend({ type: "setup", name: G.name, cls: G.cls, team: teamsOn() ? G.team : null });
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
