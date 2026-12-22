/**
 * menu.js — Menu, aide et crédits (même structure que ta base).
 * Le logo est favicon.png. Les rectangles des options sont mémorisés pour la souris.
 */
const logo = new Image();
logo.src = "favicon.png";

let menuRects = [];

function drawLogo(y, maxH) {
    if (!logo.complete || !logo.naturalWidth) return y;
    const h = Math.min(maxH, SCREEN_WIDTH * 0.5 * (logo.naturalHeight / logo.naturalWidth));
    const w = h * (logo.naturalWidth / logo.naturalHeight);
    ctx.drawImage(logo, (SCREEN_WIDTH - w) * 0.5, y, w, h);
    return y + h;
}

function drawMenu(selectedOption = 0, options = ["Play", "How to play", "Credits"]) {
    fillRect(ctx, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, ThemeColors["font"]);
    const logoBottom = drawLogo(SCREEN_HEIGHT * 0.04, SCREEN_HEIGHT * 0.26);
    const titleY = logoBottom + 44;
    drawText(ctx, "Naval Combat", SCREEN_WIDTH * 0.5, titleY, 40, ThemeColors["title"], 1, true);
    drawText(ctx, "Combat naval en temps réel · 8 navires · 7 classes · 6 modes · météo", SCREEN_WIDTH * 0.5, titleY + 28, 16, ThemeColors["text"], 1, true);

    const gap = 48;
    const yStart = titleY + 80;
    ctx.font = "28px courier";
    const maxWidth = Math.max(...options.map((option) => ctx.measureText("> " + option).width));
    const textX = (SCREEN_WIDTH - maxWidth) * 0.5;
    menuRects = [];
    options.forEach((label, index) => {
        const y = yStart + index * gap;
        const textSize = index === selectedOption ? 28 : 24;
        const textY = y + textSize * 0.5;
        const text = index === selectedOption ? "> " + label : label;
        const color = index === selectedOption ? ThemeColors["sel_text"] : ThemeColors["text"];
        drawText(ctx, text, textX, textY, textSize, color);
        menuRects.push({ x: textX, y: textY - 28, w: maxWidth, h: gap });
    });
    if (G.notice && performance.now() - G.noticeAt < 8000)
        drawText(ctx, G.notice, SCREEN_WIDTH * 0.5, SCREEN_HEIGHT - 28, 16, [255, 150, 150], 1, true);
}

/** Pages de l'aide (←/→ ou boutons pour tourner les pages). */
const HELP_PAGES = [
    { title: "Pilotage et vue", lines: [
        "Pilote : Z/W (ou ↑) accélère, S (ou ↓) ralentit puis recule, Q/A et D (ou ← →) tournent la barre. Le navire a de l'inertie : il glisse, freine et tourne progressivement.",
        "Tir : la souris oriente les tourelles (vitesse limitée), clic gauche ou Espace pour tirer. Un obus met du temps à arriver : vise EN AVANCE d'une cible qui bouge (le viseur donne distance et temps de vol).",
        "Armes : touches 1 / 2 / 3 / 4 (ou E pour changer) ou boutons en bas. 1 canons (illimités) · 2 missiles (frappe aérienne pour le porte-avions) · 3 torpilles (missile téléguidé pour le porte-avions) · 4 torpille guidée (tous les navires sauf le porte-avions). X plonge (sous-marin). Molette : zoom. M : son.",
        "Radar (bas gauche) : un tour toutes les 3,5 s. Un ennemi n'apparaît que quand le faisceau le croise : écho « ? », puis classe et vitesse, puis position fiable ; l'écho s'estompe entre deux passages.",
        "Vue directe : ~900 u autour de toi. Un navire qui tire se trahit de loin pendant quelques secondes.",
        "Îles : elles arrêtent la vue, le radar, le sonar et les obus : cache-toi derrière ! Après 6 s sans dégâts la coque se répare ; à l'abri d'une île (aucun ennemi en ligne de vue) c'est environ 4× plus rapide.",
        "Réapprovisionnement : quand ta coque est de nouveau à 100 % après avoir été touchée, tes missiles, torpilles, frappes et téléguidés sont remplis. Un navire jamais touché n'est pas réapprovisionné.",
    ] },
    { title: "Armes et navires", lines: [
        "Missiles et torpilles sont en nombre LIMITÉ et font des dégâts de ZONE (le viseur montre le cercle touché ; le tireur peut s'y blesser). Le missile se guide sur un écho identifié ; la torpille (salve de 3, lente, droite) touche aussi les plongés et s'arrête sur les îles.",
        "Classes : Destroyer (rapide, fragile) · Croiseur (équilibré) · Cuirassé (lent, résistant, gros canons) · Éclaireur (radar très long) · Furtif (repéré tard) · Sous-marin · Porte-avions.",
        "Sous-marin : X plonge. Plongé, il est invisible au radar, hors de portée des obus et missiles ; son radar est coupé (sonar court) et il ne tire que des torpilles. Torpille guidée (touche 4, 700 u/s, 1 à 2 par navire) : elle suit ton curseur et touche même les navires plongés ; le sous-marin peut la tirer EN PLONGÉE.",
        "Porte-avions : lent et fragile de près, mais il voit TOUTE la carte (sauf les plongés). Touche 2 ou clic sur la mini-carte : frappe aérienne n'importe où, impact 5 s après l'alerte (les cibles peuvent fuir). Touche 3 : missile téléguidé ultra rapide (900 u/s) qui suit ton curseur. Dézoome pour voir toute la carte.",
        "Téléguidés : la caméra suit le missile ou la torpille pendant son vol ; si le pilote est coulé, ils filent droit. Les dégâts du porte-avions sont modérés : frappe 130, missile 100.",
    ] },
    { title: "Anti-sous-marin", lines: [
        "Touche 5 (slot « Anti-sm ») : torpille anti-sous-marine. Tire-la dans la direction voulue : dès qu'un sous-marin ennemi (plongé ou non) passe à moins de 1500 u, elle s'y accroche et le poursuit toute seule. Elle ignore les navires de surface et les alliés.",
        "Stock : 3 pour le destroyer, 1 pour toutes les autres classes (recharge 7 s, dégâts 170, rayon 110, portée 2400). Le brouillard et la tempête réduisent sa portée d'accrochage. Réapprovisionnée avec le reste quand la coque est réparée à 100 %.",
        "Sous-marins : plongé, la réparation de coque est environ 3 fois plus lente (x0,35) ; remonte en surface pour te soigner vite.",
    ] },
    { title: "Équipements déposables", lines: [
        "Tous les navires, sous-marins compris (même plongés), en ont un de chaque ; le furtif (4 mines de surface, 3 anti-sous-marines, 2 radars, 2 tourelles), l'éclaireur (3 / 2 / 3 / 1) et le porte-avions (4 / 4 / 2 / 3) en ont davantage. Touches R, T, F, G ou boutons de la rangée du haut ; on dépose derrière soi, en surface, une pièce toutes les 1,5 s. Réapprovisionnés avec les munitions quand la coque est réparée à 100 %.",
        "R · Mine de surface : s'arme en 3 s puis explose (230 dégâts, rayon 170) sous un navire ennemi en surface. T · Mine anti-sous-marine : même principe mais ne vise que les sous-marins plongés (280 dégâts). Invisibles aux ennemis au-delà de ~260 u ; les alliés ne les déclenchent pas.",
        "F · Radar portatif : l'équipe voit tous les navires de surface ennemis dans 1300 u autour (pas les plongés), 240 s. G · Tourelle : tire seule sur l'ennemi le plus proche à 750 u (16 dégâts, 160 s). Radars et tourelles se détruisent avec des explosions ennemies.",
    ] },
    { title: "Météo et collisions", lines: [
        "Événements météo : toutes les ~30 s un brouillard ou une tempête se forme quelque part et dérive lentement (70 à 110 s). Ils apparaissent sur la mini-carte du porte-avions.",
        "Brouillard : la vue directe et le sonar sont réduits (jusqu'à -65 % / -50 %) pour qui est dedans, ou pour une cible qui s'y cache. Le radar n'est pas touché.",
        "Tempête : radar et sonar brouillés (-55 %), navire ralenti (-20 %), moins maniable, drossé par le vent et qui embarde ; tirs d'obus bien moins précis. Le porte-avions garde sa vision globale.",
        "Collision avec une île : dégâts = (vitesse d'impact - 6) x 3,5, soit ~85 PV à 30 u/s et ~140 à pleine vitesse ; le choc ralentit et repousse le navire. Pas de dégâts à petite vitesse, ni sous bouclier de réapparition, ni contre le bord de la carte. Un navire peut couler en s'écrasant.",
    ] },
    { title: "Modes de jeu et réseau", lines: [
        "L'hôte choisit le mode avec le bouton « Mode » du salon (8 sièges, 6 en 3v3 et 2v2v2 ; les libres sont pris par des bots). Chacun choisit son nom et, en équipe, son équipe (Auto ou une équipe pas encore complète) avant « Prêt ».",
        "Chacun pour soi : le dernier navire à flot gagne.",
        "4v4 : deux équipes de quatre (haut contre bas), mêmes règles que le 3v3.",
        "Capture du drapeau (4v4) : chaque équipe a une base (disque coloré) et un drapeau. Touche le drapeau ennemi (en surface) pour le prendre, ramène-le dans ta base tant que le tien y est, 3 captures ou 15 min. Le porteur est ralenti et visible de tous, partout sur la carte ; coulé, il lâche le drapeau : un allié qui le touche le ramène, sinon il revient seul après 20 s. On réapparaît dans son camp après 8 s ; la base répare vite.",
        "3v3 : bord du haut contre bord du bas. 2v2v2 : trois équipes de deux (bleue, rouge, verte). En équipe : vision et échos radar partagés, alliés toujours visibles, pas de tir ami ; victoire quand il ne reste qu'une équipe.",
        "Deathmatch : chacun pour soi, sans élimination. Coulé, tu choisis un autre navire et tu réapparais après 8 s, protégé 3 s (bulle bleue). Premier à 8 victimes, ou le plus de victimes après 10 min.",
        "Fin du temps (12 min hors deathmatch) : le plus de coque restante l'emporte.",
        "En ligne : « Héberger » affiche un code de 5 caractères, les autres choisissent « Rejoindre » et le tapent. Si un joueur part, un bot prend son navire.",
    ] },
];
let helpPage = 0;

/** Dessine la page d'aide courante ; retourne true quand on demande à revenir au menu. */
function drawHowToPlay() {
    fillRect(ctx, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, ThemeColors["font"]);
    const page = HELP_PAGES[helpPage];
    drawText(ctx, `Comment jouer — ${page.title}  (${helpPage + 1}/${HELP_PAGES.length})`, SCREEN_WIDTH * 0.5, SCREEN_HEIGHT * 0.08, 28, ThemeColors["title"], 1, true);
    const w = Math.min(780, SCREEN_WIDTH - 40);
    const x = (SCREEN_WIDTH - w) * 0.5;
    let y = SCREEN_HEIGHT * 0.08 + 36;
    for (const line of page.lines) y = drawParagraph(ctx, line, x, y, w, 16, ThemeColors["text"]) + 8;
    const by = SCREEN_HEIGHT - 52, bw = 150;
    let close = pressed.has("Enter") || pressed.has("Escape");
    if (button("← Précédent", SCREEN_WIDTH / 2 - bw * 1.5 - 10, by, bw, 36, { enabled: helpPage > 0 }) || (pressed.has("ArrowLeft") && helpPage > 0)) helpPage--;
    if (button("Menu", SCREEN_WIDTH / 2 - bw / 2, by, bw, 36)) close = true;
    if (button("Suivant →", SCREEN_WIDTH / 2 + bw / 2 + 10, by, bw, 36, { enabled: helpPage < HELP_PAGES.length - 1 }) || (pressed.has("ArrowRight") && helpPage < HELP_PAGES.length - 1)) helpPage++;
    if (close) helpPage = 0;
    return close;
}

function drawCredits() {
    fillRect(ctx, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, ThemeColors["font"]);
    drawText(ctx, "Crédits", SCREEN_WIDTH * 0.5, SCREEN_HEIGHT * 0.1, 32, ThemeColors["title"], 1, true);
    drawText(ctx, "Base du jeu et direction : toi", SCREEN_WIDTH * 0.5, SCREEN_HEIGHT * 0.3, 20, ThemeColors["text"], 1, true);
    drawText(ctx, "Moteur, bots et réseau pair à pair : Claude", SCREEN_WIDTH * 0.5, SCREEN_HEIGHT * 0.3 + 34, 20, ThemeColors["text"], 1, true);
    drawText(ctx, "Press [Enter] to return to the Menu", SCREEN_WIDTH * 0.5, SCREEN_HEIGHT * 0.9, 18, ThemeColors["text"], 1, true);
}
