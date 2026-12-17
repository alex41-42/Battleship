/**
 * battle.js — Écran de combat : lit les commandes, avance la prédiction, dessine la scène.
 *
 * Commandes : Z/W/↑ gaz +   S/↓ gaz −   Q/A/← barre à gauche   D/→ barre à droite
 *             souris = direction des canons ; clic gauche (maintenu) ou Espace = tirer
 *             molette = zoom   Entrée/Échap = menu à la fin de la partie
 * Les ordres sont envoyés à l'hôte ≈ 30 fois par seconde. Un tir très bref est « verrouillé »
 * 120 ms pour ne pas être perdu entre deux envois.
 */
const BATTLE = { lastSend: 0, lastKey: "", t: 0, fireLatch: 0 };

/** Ordres courants du joueur (même objet pour la prédiction et pour l'envoi). */
function readInput() {
    const now = performance.now();
    const k = (...n) => n.some((x) => keys[x]);
    const w = screenToWorld(mouseX, mouseY);
    const overUI = HUD.overUI(mouseX, mouseY);
    const fire = (mouseDown && !overUI) || keys[" "] || now - Math.max(spacePressedAt, overUI ? -1e9 : mouseDownAt) < 120;
    return {
        u: k("w", "z", "arrowup"), d: k("s", "arrowdown"), l: k("a", "q", "arrowleft"), r: k("d", "arrowright"),
        aim: { x: Math.round(w.x), y: Math.round(w.y) }, fire,
    };
}

function sendInput(inp) {
    const now = performance.now();
    const key = `${+inp.u}${+inp.d}${+inp.l}${+inp.r}${+inp.fire}`;
    if (now - BATTLE.lastSend < 33 && key === BATTLE.lastKey) return;
    BATTLE.lastSend = now; BATTLE.lastKey = key;
    clientSend({ type: "input", ...inp });
}

function drawBattle(dt) {
    if (!V.init || !V.me) { fillRect(ctx, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, ThemeColors.font); drawText(ctx, "Chargement...", SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2, 20, ThemeColors.text, 1, true); return; }
    dt = Math.min(dt, 0.1);
    BATTLE.t += dt;
    HUD.frame();
    const me = V.me;

    // --- commandes
    const input = me.alive && !V.over ? readInput() : { u: false, d: false, l: false, r: false, aim: null, fire: false };
    if (me.alive && !V.over) sendInput(input);
    viewPredict(dt, input);

    // --- caméra
    camUpdate(dt, me.x, me.y, mouseX, mouseY);

    // --- scène (monde)
    const ships = viewShips();
    Sea.drawWater(BATTLE.t);
    camApply(ctx);
    Sea.drawIslands(V.world.islands);
    Sea.drawBorder();
    for (const s of ships) FX.wake(s.id, s.s, Cfg.CLASSES[s.cls], dt);
    FX.update(dt);
    FX.drawLow(ctx);
    for (const s of ships) {
        if (!s.alive || !onScreen(s.s.x, s.s.y, 200)) continue;
        Sprites.draw(ctx, s.cls, PLAYER_COLORS[s.id], s.s, FX.recoilOf(s.id, Cfg.CLASSES[s.cls].turrets.length), s.alpha);
    }
    FX.drawHigh(ctx);
    if (me.alive) HUD.worldOverlay(me, BATTLE.t);

    // --- interface (écran)
    screenSpace(ctx);
    const visible = new Set(ships.map((s) => s.id));
    for (const s of ships) { // nom + coque au-dessus des navires
        if (s.self || !s.alive) continue;
        const p = worldToScreen(s.s.x, s.s.y - 0.0);
        const off = Cfg.CLASSES[s.cls].length * cam.zoom * 0.6 + 14;
        drawText(ctx, V.board[s.id]?.name ?? "", p.x, p.y - off, 12, PLAYER_COLORS[s.id], s.alpha, true);
        ctx.globalAlpha = s.alpha; fillRect(ctx, p.x - 24, p.y - off + 5, 48, 5, [0, 0, 0], 0.6);
        fillRect(ctx, p.x - 24, p.y - off + 5, 48 * U.clamp(s.hp / Cfg.CLASSES[s.cls].hp, 0, 1), 5, [220, 80, 70]); ctx.globalAlpha = 1;
    }
    if (me.alive) { HUD.contacts(me, visible); HUD.radar(me); HUD.gauges(me); if (!V.over) HUD.crosshair(me); }
    HUD.board(); HUD.feed();

    if (!me.alive && !V.over) {
        drawText(ctx, "Ton navire a coulé — la partie continue", SCREEN_WIDTH / 2, 60, 22, [255, 130, 110], 1, true);
        if (button("Quitter", SCREEN_WIDTH - 100, 12, 88, 30)) returnToMenu();
    } else if (!V.over && button("Menu", SCREEN_WIDTH - 100, 12, 88, 30)) returnToMenu();
    HUD.block(SCREEN_WIDTH - 100, 12, 88, 30);
    if (V.over) drawEnd();
    if (G.notice && performance.now() - G.noticeAt < 5000) drawText(ctx, G.notice, SCREEN_WIDTH / 2, 90, 16, [255, 200, 120], 1, true);
}

function drawEnd() {
    fillRect(ctx, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, [0, 0, 0], 0.55);
    const won = V.winner === V.seat, draw = V.winner == null;
    const cx = SCREEN_WIDTH / 2, y = SCREEN_HEIGHT * 0.22;
    drawText(ctx, draw ? "Match nul" : won ? "VICTOIRE" : `Victoire de ${V.board[V.winner]?.name}`, cx, y, 44, won ? [255, 215, 90] : ThemeColors.title, 1, true);
    V.board.forEach((b, i) => {
        const yy = y + 60 + i * 30;
        fillRect(ctx, cx - 190, yy - 16, 6, 20, PLAYER_COLORS[i]);
        drawText(ctx, `${b.name}  ${Cfg.CLASSES[b.cls].label}`, cx - 176, yy, 18, b.alive ? ThemeColors.title : [150, 150, 150]);
        drawText(ctx, `${b.alive ? Math.round(b.hp) + " pv" : "coulé"}  ${b.kills}✕`, cx + 60, yy, 18, ThemeColors.text);
    });
    const by = y + 60 + V.board.length * 30 + 20;
    if (G.isHost) { if (button("Nouvelle partie", cx - 170, by, 160, 40, { primary: true })) G.host.reset(); }
    else drawText(ctx, "L'hôte peut relancer une partie", cx - 100, by + 25, 14, ThemeColors.text);
    if (button("Menu", cx + 10, by, 160, 40)) returnToMenu();
}
