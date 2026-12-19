/**
 * sprites.js — Navires vus du dessus, dessinés en code (aucune image à charger) puis
 * mis en cache par classe + couleur à 2× la résolution. La coque regarde vers +x.
 * Les tourelles ne sont PAS dans le cache : elles tournent et reculent à chaque image.
 */
const Sprites = (() => {
    const cache = new Map();
    const Q = 2;

    const rgb = (c, k = 1) => `rgb(${Math.min(255, c[0] * k) | 0},${Math.min(255, c[1] * k) | 0},${Math.min(255, c[2] * k) | 0})`;

    function hullPath(g, L, W, stealth) {
        const hl = L / 2, hw = W / 2;
        g.beginPath();
        g.moveTo(hl, 0);
        if (stealth) { // coque facettée
            g.lineTo(hl * 0.35, -hw); g.lineTo(-hl * 0.8, -hw); g.lineTo(-hl, -hw * 0.6);
            g.lineTo(-hl, hw * 0.6); g.lineTo(-hl * 0.8, hw); g.lineTo(hl * 0.35, hw);
        } else {
            g.quadraticCurveTo(hl * 0.55, -hw, hl * 0.1, -hw); g.lineTo(-hl * 0.85, -hw);
            g.quadraticCurveTo(-hl, -hw, -hl, -hw * 0.55); g.lineTo(-hl, hw * 0.55);
            g.quadraticCurveTo(-hl, hw, -hl * 0.85, hw); g.lineTo(hl * 0.1, hw);
            g.quadraticCurveTo(hl * 0.55, hw, hl, 0);
        }
        g.closePath();
    }

    function build(clsId, color) {
        const cfg = Cfg.CLASSES[clsId], L = cfg.length, W = cfg.width, stealth = clsId === "furtif";
        const c = document.createElement("canvas");
        c.width = Math.ceil((L + 8) * Q); c.height = Math.ceil((W + 8) * Q);
        const g = c.getContext("2d");
        g.scale(Q, Q); g.translate((L + 8) / 2, (W + 8) / 2);
        if (clsId === "sousmarin") { // coque en fuseau, kiosque au centre, pas de cheminée
            g.fillStyle = "rgba(0,0,0,0.35)"; g.beginPath(); g.ellipse(0, 0, L / 2 + 1.5, W / 2 + 1.5, 0, 0, 6.3); g.fill();
            g.fillStyle = "#39434d"; g.beginPath(); g.ellipse(0, 0, L / 2, W / 2, 0, 0, 6.3); g.fill();
            g.fillStyle = "#4a5661"; g.beginPath(); g.ellipse(L * 0.04, 0, L * 0.42, W * 0.32, 0, 0, 6.3); g.fill();
            g.fillStyle = rgb(color); g.fillRect(-L * 0.4, -W * 0.08, L * 0.2, W * 0.16);
            g.fillStyle = "#2a3036"; g.beginPath(); g.roundRect(-L * 0.04, -W * 0.2, L * 0.16, W * 0.4, 2); g.fill();
            g.fillStyle = "#5f6c77"; g.fillRect(L * 0.0, -W * 0.05, L * 0.08, W * 0.1);
            return c;
        }
        hullPath(g, L + 3, W + 3, stealth); g.fillStyle = "rgba(0,0,0,0.35)"; g.fill();            // ombre / liseré
        hullPath(g, L, W, stealth); g.fillStyle = stealth ? "#4b5560" : "#7b858f"; g.fill();       // coque
        g.lineWidth = 1.2; g.strokeStyle = "#2c333a"; g.stroke();
        g.save(); hullPath(g, L * 0.92, W * 0.78, stealth); g.fillStyle = stealth ? "#59636e" : "#98a2ab"; g.fill(); g.restore(); // pont
        if (clsId === "porteavions") { // pont d'envol dégagé : piste, ascenseurs, îlot sur tribord
            g.save(); hullPath(g, L * 0.97, W * 0.94, false); g.fillStyle = "#59636d"; g.fill(); g.restore();
            g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 1.2; g.setLineDash([7, 6]);
            g.beginPath(); g.moveTo(-L * 0.44, W * 0.08); g.lineTo(L * 0.4, W * 0.08); g.stroke(); g.setLineDash([]);
            g.strokeStyle = "rgba(255,230,120,0.6)"; g.beginPath(); g.moveTo(-L * 0.4, -W * 0.3); g.lineTo(L * 0.3, W * 0.02); g.stroke();
            g.fillStyle = "#3d454d"; g.fillRect(L * 0.12, -W * 0.34, W * 0.5, W * 0.3); g.fillRect(-L * 0.28, -W * 0.34, W * 0.5, W * 0.3);   // ascenseurs
            g.fillStyle = rgb(color); g.fillRect(-L * 0.47, -W * 0.46, L * 0.12, W * 0.09);                                            // marque d'équipe
            g.fillStyle = "#2f373e"; g.fillRect(-L * 0.06, W * 0.3, L * 0.16, W * 0.2);                                               // îlot
            g.fillStyle = "#6c7780"; g.fillRect(-L * 0.02, W * 0.33, L * 0.07, W * 0.14); g.fillStyle = rgb(color, 0.9); g.fillRect(L * 0.0, W * 0.36, L * 0.03, W * 0.08);
            return c;
        }
        g.fillStyle = rgb(color); g.fillRect(-L * 0.46, -W * 0.08, L * 0.28, W * 0.16);             // bande d'équipe (poupe)
        g.beginPath(); g.moveTo(L * 0.42, 0); g.lineTo(L * 0.3, -W * 0.14); g.lineTo(L * 0.3, W * 0.14); g.closePath(); g.fill(); // étrave
        const sx = -L * 0.02;                                                                       // superstructure
        g.fillStyle = "#566069"; g.fillRect(sx - L * 0.1, -W * 0.19, L * 0.2, W * 0.38);
        g.fillStyle = "#6c7780"; g.fillRect(sx - L * 0.05, -W * 0.13, L * 0.1, W * 0.26);
        g.fillStyle = "#2a3036"; g.fillRect(sx + L * 0.03, -W * 0.05, L * 0.035, W * 0.1);          // passerelle
        if (!stealth) { // cheminées
            const n = clsId === "cuirasse" || clsId === "croiseur" ? 2 : 1;
            for (let i = 0; i < n; i++) {
                const fx = -L * 0.2 - i * L * 0.09;
                g.fillStyle = "#2a3036"; g.beginPath(); g.ellipse(fx, 0, W * 0.13, W * 0.11, 0, 0, 6.3); g.fill();
                g.fillStyle = rgb(color, 0.85); g.fillRect(fx - W * 0.02, -W * 0.11, W * 0.05, W * 0.22);
            }
        }
        return c;
    }

    function hull(clsId, color) {
        const key = clsId + color.join(",");
        let c = cache.get(key);
        if (!c) cache.set(key, c = build(clsId, color));
        return c;
    }

    /**
     * Dessine un navire (contexte déjà en coordonnées monde).
     * s : {x, y, h, tur[]} ; recoil[i] ∈ [0,1] : recul de chaque tourelle.
     */
    function draw(g, clsId, color, s, recoil = null, alpha = 1) {
        const cfg = Cfg.CLASSES[clsId], img = hull(clsId, color), depth = s.depth || 0;
        g.save();
        g.globalAlpha = alpha * (1 - 0.62 * depth); // plongé : silhouette sombre et transparente
        g.translate(s.x, s.y); g.rotate(s.h);
        g.drawImage(img, -img.width / Q / 2, -img.height / Q / 2, img.width / Q, img.height / Q);
        if (depth < Cfg.HIDDEN_DEPTH) cfg.turrets.forEach((f, i) => {
            const r = cfg.width * 0.3 * (cfg.turretScale || 1), back = recoil ? (recoil[i] || 0) * 4 : 0;
            g.save();
            g.translate(f * cfg.length, 0); g.rotate(s.tur[i] || 0);
            g.fillStyle = "#2c333a"; g.fillRect(-r * 0.2 - back, -r * 0.55, r * 2.6 - 0 * back, r * 0.28); g.fillRect(-r * 0.2 - back, r * 0.27, r * 2.6, r * 0.28); // 2 canons
            g.fillStyle = "#59636e"; g.beginPath(); g.arc(0, 0, r, 0, 6.3); g.fill();
            g.strokeStyle = "#1e2429"; g.lineWidth = 1; g.stroke();
            g.fillStyle = rgb(color, 0.9); g.beginPath(); g.arc(0, 0, r * 0.35, 0, 6.3); g.fill();
            g.restore();
        });
        g.restore();
    }

    /** Position de la bouche des canons d'une tourelle (pour flammes et fumée). */
    function muzzle(clsId, s, i) {
        const cfg = Cfg.CLASSES[clsId], a = s.h + (s.tur[i] || 0), off = cfg.turrets[i] * cfg.length;
        const len = cfg.width * 0.3 * (cfg.turretScale || 1) * 2.4;
        return { x: s.x + Math.cos(s.h) * off + Math.cos(a) * len, y: s.y + Math.sin(s.h) * off + Math.sin(a) * len, a };
    }

    return { draw, muzzle };
})();
