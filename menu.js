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
    drawText(ctx, "Combat naval en temps réel · 6 navires · radar", SCREEN_WIDTH * 0.5, titleY + 28, 16, ThemeColors["text"], 1, true);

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

function drawHowToPlay() {
    fillRect(ctx, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, ThemeColors["font"]);
    drawText(ctx, "Comment jouer", SCREEN_WIDTH * 0.5, SCREEN_HEIGHT * 0.1, 32, ThemeColors["title"], 1, true);
    const w = Math.min(760, SCREEN_WIDTH - 40);
    const x = (SCREEN_WIDTH - w) * 0.5;
    const lines = [
        "Pilote : Z/W (ou ↑) accélère, S (ou ↓) ralentit puis recule, Q/A et D (ou ← →) font tourner la barre. Le navire a de l'inertie : il glisse, freine et tourne progressivement.",
        "Canons : la souris oriente les tourelles (elles tournent à vitesse limitée), clic gauche ou Espace pour tirer. Un obus met du temps à arriver : vise EN AVANCE d'une cible qui bouge. Le viseur indique distance et temps de vol.",
        "Radar (en bas à gauche) : le balayage fait un tour toutes les 3,5 s. Un ennemi ne s'affiche que quand le faisceau le croise : d'abord un écho « ? », puis sa classe et sa vitesse, puis une position fiable. Les échos s'estompent entre deux passages.",
        "Armes (1/2/3) : canons illimités ; missiles (guidés s'ils ont un écho identifié) et torpilles (salve de 3, lentes, droites) sont en nombre LIMITÉ et font des dégâts de ZONE : le viseur montre le cercle touché. Les torpilles touchent aussi les sous-marins plongés.",
        "Sous-marin : X plonge. Plongé, il est invisible au radar, hors de portée des obus et missiles, mais son radar est coupé (sonar court) et il ne tire que des torpilles. Les autres navires le détectent au sonar de proche.",
        "Îles : elles arrêtent la vue, le radar, le sonar et les obus — cache-toi derrière ! Hors de portée de vue, ta coque se répare lentement ; à l'abri d'une île (aucun ennemi en ligne de vue) la réparation est environ 4× plus rapide.",
        "Deathmatch (bouton « Mode » de l'hôte) : chacun pour soi, sans élimination. Coulé, tu choisis un autre navire et tu réapparais après 8 s, protégé 3 s. Premier à 8 victimes (ou le plus de victimes en 10 min) gagne.",
        "Téléguidés : le porte-avions (touche 3) a un missile ultra rapide (900 u/s) ; le sous-marin (touche 4) a une torpille guidée tirable EN PLONGÉE, qui touche même les navires plongés. Ils suivent ton curseur en vol et la caméra les accompagne. Réapprovisionnement : quand ta coque est réparée à 100 % après avoir été touchée, missiles, torpilles, frappes et téléguidés sont remplis.",
        "Porte-avions : voit toute la carte et frappe n'importe où (touche 2 ou clic sur la mini-carte), impact 5 s après l'alerte. Il est lent et fragile de près : reste derrière une île.",
        "Modes d'équipe (bouton « Mode » de l'hôte dans le salon) : 3v3 = bord du haut contre bord du bas ; 2v2v2 = trois équipes de deux (bleue, rouge, verte). Vision et échos radar partagés, pas de tir ami, victoire quand il ne reste qu'une équipe.",
        "Vue directe : seulement ~900 u autour de toi. Un navire qui tire se trahit à longue distance pendant quelques secondes.",
        "Son : effets synthétisés (tirs, explosions, radar, moteur). Touche M pour couper ou rétablir.",
        "Molette : zoom. La caméra se décale vers la souris pour voir plus loin.",
        "Gagne en coulant tous les adversaires ; à la fin du temps, le plus de coque restante l'emporte.",
    ];
    let y = SCREEN_HEIGHT * 0.1 + 50;
    for (const line of lines) y = drawParagraph(ctx, line, x, y, w, 17, ThemeColors["text"]) + 10;
    drawText(ctx, "Press [Enter] to return to the Menu", SCREEN_WIDTH * 0.5, SCREEN_HEIGHT * 0.95, 18, ThemeColors["text"], 1, true);
}

function drawCredits() {
    fillRect(ctx, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, ThemeColors["font"]);
    drawText(ctx, "Crédits", SCREEN_WIDTH * 0.5, SCREEN_HEIGHT * 0.1, 32, ThemeColors["title"], 1, true);
    drawText(ctx, "Base du jeu et direction : toi", SCREEN_WIDTH * 0.5, SCREEN_HEIGHT * 0.3, 20, ThemeColors["text"], 1, true);
    drawText(ctx, "Moteur, bots et réseau pair à pair : Claude", SCREEN_WIDTH * 0.5, SCREEN_HEIGHT * 0.3 + 34, 20, ThemeColors["text"], 1, true);
    drawText(ctx, "Press [Enter] to return to the Menu", SCREEN_WIDTH * 0.5, SCREEN_HEIGHT * 0.9, 18, ThemeColors["text"], 1, true);
}
