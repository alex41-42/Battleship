/**
 * battle.js — Écran de combat : lit les commandes, avance la prédiction, dessine la scène.
 *
 * Commandes : Z/W/↑ gaz +   S/↓ gaz −   Q/A/← barre à gauche   D/→ barre à droite
 *             souris = visée ; clic gauche (maintenu) ou Espace = tirer l'arme choisie
 *             1/2/3 (ou E) = canons / missiles / torpilles (touches physiques : marche en AZERTY)
 *             X = plonger / remonter (sous-marin)   molette = zoom
 * Les ordres sont envoyés à l'hôte ≈ 30 fois par seconde. Un tir très bref est « verrouillé »
 * 120 ms pour ne pas être perdu entre deux envois.
 */
const BATTLE = { lastSend: 0, lastKey: "", t: 0, wpn: 0, dive: false, pick: null }; // pick : navire choisi pour la réapparition (deathmatch)

/** Ordres courants du joueur (même objet pour la prédiction et pour l'envoi). */
function readInput() {
    const now = performance.now();
    const k = (...n) => n.some((x) => keys[x]);
    const w = screenToWorld(mouseX, mouseY);
    const overUI = HUD.overUI(mouseX, mouseY);
    const fire = (mouseDown && !overUI) || keys[" "] || now - Math.max(spacePressedAt, overUI ? -1e9 : mouseDownAt) < 120;
    // armes et plongée : touches « physiques » (Digit1... = rangée de chiffres, quel que soit le clavier)
    const slots = HUD.slotIds(V.me.cfg); // touches 1..n = armes de la classe (porte-avions : canons, frappe, téléguidé)
    for (let i = 0; i < slots.length; i++) if (pressed.has("Digit" + (i + 1)) || pressed.has("Numpad" + (i + 1))) BATTLE.wpn = slots[i];
    if (!slots.includes(BATTLE.wpn)) BATTLE.wpn = 0;
    if (pressed.has("e")) BATTLE.wpn = slots[(slots.indexOf(BATTLE.wpn) + 1) % slots.length];
    if (pressed.has("x") && V.me.cfg.canDive) { BATTLE.dive = !BATTLE.dive; if (BATTLE.dive) BATTLE.wpn = 2; } // en plongée : seules les torpilles tirent
    // porte-avions : un clic sur la carte lance une frappe à cet endroit (touche 2 choisie d'office)
    const onMap = HUD.mapPoint(mouseX, mouseY, V.me);
    let aim = { x: Math.round(w.x), y: Math.round(w.y) }, shoot = fire;
    if (onMap) { aim = onMap; shoot = mouseDown || now - mouseDownAt < 120; if (shoot) BATTLE.wpn = 1; }
    // équipements déposables : R mine de surface, T mine anti-sous-marine, F radar portatif, G tourelle
    const dk = ["r", "t", "f", "g"].findIndex((c) => pressed.has(c));
    if (dk >= 0 && V.me.cfg.deploy.some((n) => n > 0)) { BATTLE.dseq = (BATTLE.dseq || 0) + 1; BATTLE.dk = dk; }
    return {
        dseq: BATTLE.dseq || 0, dk: BATTLE.dk ?? null,
        wpn: BATTLE.wpn, dive: BATTLE.dive,
        u: k("w", "z", "arrowup"), d: k("s", "arrowdown"), l: k("a", "q", "arrowleft"), r: k("d", "arrowright"),
        aim, fire: shoot,
    };
}

function sendInput(inp) {
    const now = performance.now();
    const key = `${+inp.u}${+inp.d}${+inp.l}${+inp.r}${+inp.fire}${inp.wpn}${+inp.dive}${inp.dseq}`;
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
    const input = me.alive && !V.over ? readInput() : { u: false, d: false, l: false, r: false, aim: null, fire: false, wpn: 0, dive: false };
    if (me.alive && !V.over) sendInput(input);
    viewPredict(dt, input);

    // --- son : écouteur = mon navire ; moteur selon la vitesse ; bruits d'armes et de plongée
    Sound.setListener(me.x, me.y);
    Sound.engine(Math.min(1, Math.hypot(me.vx, me.vy) / me.cfg.maxSpeed), me.alive && !V.over);
    if (BATTLE.wpn !== BATTLE.lastWpn) { if (BATTLE.lastWpn != null) Sound.select(); BATTLE.lastWpn = BATTLE.wpn; }
    if (BATTLE.dive !== BATTLE.lastDive) { if (BATTLE.lastDive != null) (BATTLE.dive ? Sound.dive() : Sound.surface()); BATTLE.lastDive = BATTLE.dive; }
    const wx = Weather.here(me); // ambiance : houle, vent, pluie ; étouffement sous l'eau ; corne de brume ; alarme de coque
    Sound.ambient(wx.storm, wx.fog); Sound.depth(me.alive ? me.depth : 0);
    if (wx.fog > 0.5 && !BATTLE.inFog) Sound.foghorn();
    BATTLE.inFog = wx.fog > 0.5;
    if (me.alive && !V.over && me.hp < me.cfg.hp * 0.25) Sound.alarm();

    // --- caméra : le porte-avions peut dézoomer jusqu'à voir toute la carte
    cam.minZoom = me.cfg.carrier ? Math.min(0.4, Math.min(SCREEN_WIDTH, SCREEN_HEIGHT) / WORLD) : 0.4;
    cam.zoom = Math.max(cam.zoom, cam.minZoom);
    const gm = viewProjectiles().find((p) => p.own && (p.k === "g" || p.k === "u")); // missile / torpille téléguidé en vol : la caméra le suit
    camUpdate(dt, gm ? gm.x : me.x, gm ? gm.y : me.y, mouseX, mouseY);

    // --- scène (monde)
    const ships = viewShips();
    Sea.drawWater(BATTLE.t);
    camApply(ctx);
    Sea.drawIslands(V.world.islands);
    Sea.drawBorder();
    const projs = viewProjectiles();
    for (const s of ships) if ((s.s.depth || 0) < Cfg.HIDDEN_DEPTH) FX.wake(s.id, s.s, Cfg.CLASSES[s.cls], dt); // plongé : pas de sillage
    for (const p of projs) FX.trail(p, dt);
    FX.update(dt);
    FX.drawLow(ctx);
    FX.drawProj(ctx, projs, true); // torpilles : sous les navires
    for (const s of ships) {
        if (!s.alive || !onScreen(s.s.x, s.s.y, 200)) continue;
        Sprites.draw(ctx, s.cls, seatColor(s.id), s.s, FX.recoilOf(s.id, Cfg.CLASSES[s.cls].turrets.length), s.alpha);
        if (s.s.sh || (s.self && me.shield)) { // protection de réapparition : bulle pulsante
            const p = 0.5 + 0.5 * Math.sin(BATTLE.t * 8), r = Cfg.CLASSES[s.cls].length * 0.62 + 6 * p;
            ctx.strokeStyle = `rgba(150,230,255,${0.5 + 0.3 * p})`; ctx.fillStyle = `rgba(120,200,255,${0.1 + 0.06 * p})`; ctx.lineWidth = 3 / cam.zoom;
            ctx.beginPath(); ctx.arc(s.s.x, s.s.y, r, 0, 6.3); ctx.fill(); ctx.stroke();
        }
    }
    FX.drawProj(ctx, projs, false); // missiles : au-dessus
    FX.drawHigh(ctx);
    Weather.drawWorld(ctx, BATTLE.t);
    CtfFx.drawWorld(ctx, BATTLE.t);
    ObjFx.drawWorld(ctx, BATTLE.t);
    if (me.alive) HUD.worldOverlay(me, BATTLE.t);

    // --- interface (écran)
    screenSpace(ctx);
    Weather.drawScreen(ctx, me, dt);
    CtfFx.drawScreen(ctx, me);
    const visible = new Set(ships.map((s) => s.id));
    for (const s of ships) { // nom + coque au-dessus des navires
        if (s.self || !s.alive) continue;
        const p = worldToScreen(s.s.x, s.s.y);
        const off = Cfg.CLASSES[s.cls].length * cam.zoom * 0.6 + 14;
        if (cam.zoom < 0.35) { ctx.strokeStyle = `rgba(${seatColor(s.id).join(",")},${s.alpha})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, 6.3); ctx.stroke(); } // très dézoomé : repère visible
        drawText(ctx, (isAlly(s.id) ? "♦ " : "") + (V.board[s.id]?.name ?? ""), p.x, p.y - off, 12, seatColor(s.id), s.alpha, true);
        ctx.globalAlpha = s.alpha; fillRect(ctx, p.x - 24, p.y - off + 5, 48, 5, [0, 0, 0], 0.6);
        fillRect(ctx, p.x - 24, p.y - off + 5, 48 * U.clamp(s.hp / Cfg.CLASSES[s.cls].hp, 0, 1), 5, [220, 80, 70]); ctx.globalAlpha = 1;
    }
    if (me.alive && me.cfg.carrier) HUD.worldMap(me, ships);
    if (me.alive) { HUD.contacts(me, visible); HUD.allies(me, ships); HUD.radar(me, ships); HUD.gauges(me); HUD.weapons(me); if (!V.over) HUD.crosshair(me, ships); }
    HUD.board(); HUD.feed();

    if (me.alive) BATTLE.pick = null;
    if (!me.alive && !V.over) {
        if (respawnOn()) drawRespawnPanel(me);
        else drawText(ctx, "Ton navire a coulé — la partie continue", SCREEN_WIDTH / 2, 60, 22, [255, 130, 110], 1, true);
        if (button("Quitter", SCREEN_WIDTH - 100, 12, 88, 30)) returnToMenu();
    } else if (!V.over && button("Menu", SCREEN_WIDTH - 100, 12, 88, 30)) returnToMenu();
    HUD.block(SCREEN_WIDTH - 100, 12, 88, 30);
    drawSoundHint();
    if (V.over) { if (!V.endPlayed) { V.endPlayed = true; Sound.jingle(V.init?.teams ? V.winnerTeam === teamOf(V.seat) : V.winner === V.seat); } drawEnd(); }
    if (G.notice && performance.now() - G.noticeAt < 5000) drawText(ctx, G.notice, SCREEN_WIDTH / 2, 90, 16, [255, 200, 120], 1, true);
}

/** Deathmatch : après un naufrage, choix du prochain navire pendant le compte à rebours. */
function drawRespawnPanel(me) {
    const ids = Object.keys(Cfg.CLASSES), cur = BATTLE.pick ?? me.next ?? V.me.clsId;
    const bw = 150, bh = 34, gap = 8, w = bw * 3 + gap * 2 + 40, x0 = SCREEN_WIDTH / 2 - w / 2, y0 = 70;
    const rows = Math.ceil(ids.length / 3), H = 66 + rows * (bh + gap) + 28;
    fillRect(ctx, x0, y0, w, H, [10, 14, 22], 0.78); drawRect(ctx, x0 + 0.5, y0 + 0.5, w - 1, H - 1, [90, 110, 160], 1);
    drawText(ctx, "Ton navire a coulé", SCREEN_WIDTH / 2, y0 + 28, 22, [255, 130, 110], 1, true);
    drawText(ctx, `Réapparition dans ${Math.ceil(me.respawn)} s — choisis ton prochain navire :`, SCREEN_WIDTH / 2, y0 + 52, 14, ThemeColors.title, 1, true);
    ids.forEach((id, i) => {
        const bx = x0 + 20 + (i % 3) * (bw + gap), by = y0 + 66 + Math.floor(i / 3) * (bh + gap);
        if (button(Cfg.CLASSES[id].label, bx, by, bw, bh, { active: id === cur })) { BATTLE.pick = id; clientSend({ type: "respawn", cls: id }); }
    });
    const c = Cfg.CLASSES[cur];
    drawText(ctx, c.carrier ? `${c.strikes} frappes aériennes · ${c.guided} téléguidés · voit toute la carte` : `${c.missiles} missiles · ${c.torpedoes} salves de torpilles${c.guided ? " · " + c.guided + (c.carrier ? " téléguidés" : " torpilles guidées") : ""}${c.canDive ? " · plonge" : ""}`, SCREEN_WIDTH / 2, y0 + H - 12, 12, ThemeColors.text, 1, true);
    HUD.block(x0, y0, w, H);
}

function drawEnd() {
    fillRect(ctx, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, [0, 0, 0], 0.55);
    const teams = Boolean(V.init?.teams), dm = dmOn(), ctf = ctfOn(), won = teams ? V.winnerTeam === teamOf(V.seat) : V.winner === V.seat, draw = V.winner == null;
    const cx = SCREEN_WIDTH / 2, y = SCREEN_HEIGHT * 0.22;
    if (ctf && V.ctf) drawText(ctx, `Bleus ${V.ctf.score[0]} — ${V.ctf.score[1]} Rouges`, cx, y + 36, 22, [255, 215, 90], 1, true);
    drawText(ctx, draw ? "Match nul" : won ? "VICTOIRE" : teams ? "DÉFAITE" : `Victoire de ${V.board[V.winner]?.name}`, cx, y, 44, won ? [255, 215, 90] : ThemeColors.title, 1, true);
    V.board.forEach((b, i) => {
        const yy = y + 60 + i * 30;
        fillRect(ctx, cx - 190, yy - 16, 6, 20, seatColor(i));
        drawText(ctx, `${b.name}  ${Cfg.CLASSES[b.cls].label}${teams ? " · " + ["bleus", "rouges", "verts"][b.team] : ""}`, cx - 176, yy, 18, b.alive ? ThemeColors.title : [150, 150, 150]);
        drawText(ctx, ctf ? `${b.caps ?? 0} capt. · ${b.kills}✕ · ${b.deaths ?? 0} morts` : dm ? `${b.kills} victimes · ${b.deaths ?? 0} morts` : `${b.alive ? Math.round(b.hp) + " pv" : "coulé"}  ${b.kills}✕`, cx + 60, yy, 18, ThemeColors.text);
    });
    const by = y + 60 + V.board.length * 30 + 20;
    if (G.isHost) { if (button("Nouvelle partie", cx - 170, by, 160, 40, { primary: true })) G.host.reset(); }
    else drawText(ctx, "L'hôte peut relancer une partie", cx - 100, by + 25, 14, ThemeColors.text);
    if (button("Menu", cx + 10, by, 160, 40)) returnToMenu();
}

/** Rappel discret sous le bouton Menu : M coupe / rétablit le son. */
function drawSoundHint() {
    ctx.font = "11px courier";
    const t = `M : son ${Sound.muted ? "coupé" : "activé"}`;
    drawText(ctx, t, SCREEN_WIDTH - 14 - ctx.measureText(t).width, 56, 11, ThemeColors.text, 0.7);
}
