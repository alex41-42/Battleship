/**
 * sea.js — Décor : mer animée (vagues), îles, limites de la carte.
 *
 * La mer est faite de deux motifs de crêtes SANS COUTURE (dessinés 3 fois avec décalage),
 * ancrés au monde (ils défilent avec la caméra) et qui dérivent lentement en sens opposés,
 * ce qui donne l'impression de houle sans aucun calcul par vague.
 * Les îles sont dessinées une fois dans un canevas hors-écran, à partir de leur graine.
 */
const Sea = (() => {
    function makeTile(size, seed, crests, alpha, lw, len) {
        const c = document.createElement("canvas");
        c.width = c.height = size;
        const g = c.getContext("2d");
        const rand = U.mulberry32(seed);
        g.lineCap = "round";
        for (let i = 0; i < crests; i++) {
            const x = rand() * size, y = rand() * size, l = len * (0.6 + rand() * 0.8), bend = (rand() - 0.5) * l * 0.5;
            g.strokeStyle = `rgba(190,225,245,${alpha * (0.5 + rand() * 0.5)})`;
            g.lineWidth = lw * (0.7 + rand() * 0.6);
            for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { // coutures : on duplique autour
                g.beginPath();
                g.moveTo(x + ox - l / 2, y + oy);
                g.quadraticCurveTo(x + ox, y + oy + bend, x + ox + l / 2, y + oy);
                g.stroke();
            }
        }
        return c;
    }

    let tiles = null, patterns = null, shallowCache = new Map();

    function init() {
        tiles = [makeTile(256, 11, 34, 0.17, 1.6, 34), makeTile(512, 23, 36, 0.12, 2.6, 80), makeTile(384, 37, 26, 0.07, 4, 120)];
        patterns = tiles.map((t) => ctx.createPattern(t, "repeat"));
    }

    /** Fond + vagues. À appeler avant tout le reste, en coordonnées écran. */
    function drawWater(t) {
        if (!tiles) init();
        screenSpace(ctx);
        const g = ctx.createLinearGradient(0, 0, 0, SCREEN_HEIGHT);
        g.addColorStop(0, "#0d3f63"); g.addColorStop(1, "#0a3253");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
        const layers = [{ s: 1, par: 1, dx: 6, dy: 3 }, { s: 1, par: 1, dx: -4, dy: 5 }, { s: 1, par: 1, dx: 2, dy: -3 }];
        layers.forEach((L, i) => {
            const z = cam.zoom * L.s;
            const m = new DOMMatrix().translateSelf(SCREEN_WIDTH / 2 + (-cam.x + L.dx * t) * z + cam.sx, SCREEN_HEIGHT / 2 + (-cam.y + L.dy * t) * z + cam.sy).scaleSelf(z, z);
            patterns[i].setTransform(m);
            ctx.fillStyle = patterns[i];
            ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
        });
    }

    /** Dessine une île (forme irrégulière, plage, végétation) dans un canevas hors-écran. */
    function makeIsland(isl) {
        const Q = 1.5, pad = isl.r * 0.45 + 30, S = Math.ceil((isl.r + pad) * 2 * Q);
        const c = document.createElement("canvas");
        c.width = c.height = S;
        const g = c.getContext("2d");
        g.scale(Q, Q);
        g.translate(S / 2 / Q, S / 2 / Q);
        const rand = U.mulberry32(isl.seed);
        const ph = [rand() * 6.28, rand() * 6.28, rand() * 6.28];
        const radius = (a) => 1 + 0.13 * Math.sin(a * 3 + ph[0]) + 0.09 * Math.sin(a * 5 + ph[1]) + 0.05 * Math.sin(a * 9 + ph[2]);
        const path = (k) => {
            g.beginPath();
            for (let i = 0; i <= 48; i++) { const a = (i / 48) * 6.2832, r = isl.r * k * radius(a); g[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r); }
            g.closePath();
        };
        for (const [k, a] of [[1.45, 0.07], [1.32, 0.1], [1.2, 0.13], [1.1, 0.18]]) { path(k); g.fillStyle = `rgba(90,190,200,${a})`; g.fill(); } // hauts-fonds
        path(1.0); g.fillStyle = "#d9c98f"; g.fill();                      // plage
        path(0.9); g.fillStyle = "#b9a870"; g.fill();
        path(0.8); g.fillStyle = "#4f8a3b"; g.fill();                      // herbe
        path(0.55); g.fillStyle = "#3f7432"; g.fill();
        for (let i = 0; i < isl.r * 0.35; i++) {                           // arbres
            const a = rand() * 6.28, d = Math.sqrt(rand()) * isl.r * 0.72 * radius(a);
            g.fillStyle = rand() < 0.5 ? "#2c5f2a" : "#356c30";
            g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, 4 + rand() * 6, 0, 6.28); g.fill();
        }
        for (let i = 0; i < 5; i++) {                                      // rochers
            const a = rand() * 6.28, d = isl.r * (0.2 + rand() * 0.4);
            g.fillStyle = "#8a8f95"; g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, 5 + rand() * 7, 0, 6.28); g.fill();
        }
        return { canvas: c, scale: 1 / Q };
    }

    function drawIslands(islands) {
        for (const isl of islands) {
            if (!onScreen(isl.x, isl.y, isl.r * 1.6)) continue;
            let art = shallowCache.get(isl.seed);
            if (!art) shallowCache.set(isl.seed, art = makeIsland(isl));
            const w = art.canvas.width * art.scale, h = art.canvas.height * art.scale;
            ctx.drawImage(art.canvas, isl.x - w / 2, isl.y - h / 2, w, h);
        }
    }

    /** Hors carte : mer assombrie hachurée + ligne de limite (en coordonnées monde). */
    function drawBorder() {
        const S = WORLD, B = 6000;
        ctx.fillStyle = "rgba(4,12,20,0.92)";
        ctx.fillRect(-B, -B, B + B + S, B);           // haut
        ctx.fillRect(-B, S, B + B + S, B);            // bas
        ctx.fillRect(-B, 0, B, S);                    // gauche
        ctx.fillRect(S, 0, B, S);                     // droite
        ctx.strokeStyle = "rgba(255,90,70,0.85)"; ctx.lineWidth = 5 / cam.zoom; ctx.setLineDash([40, 30]);
        ctx.strokeRect(0, 0, S, S);
        ctx.setLineDash([]);
        const grad = (x0, y0, x1, y1, rect) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, "rgba(255,70,50,0.22)"); g.addColorStop(1, "rgba(255,70,50,0)"); ctx.fillStyle = g; ctx.fillRect(...rect); };
        grad(0, 0, 160, 0, [0, 0, 160, S]); grad(S, 0, S - 160, 0, [S - 160, 0, 160, S]);
        grad(0, 0, 0, 160, [0, 0, S, 160]); grad(0, S, 0, S - 160, [0, S - 160, S, 160]);
    }

    return { drawWater, drawIslands, drawBorder };
})();
