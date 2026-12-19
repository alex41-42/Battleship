/**
 * camera.js — Caméra qui suit le navire. Convertit monde (u) ↔ écran (px).
 *
 * La caméra vise le navire décalé vers la souris (30 % du chemin) : on voit plus loin
 * dans la direction où l'on tire. Molette = zoom. Tremblement lors des impacts proches.
 */
const cam = { x: WORLD / 2, y: WORLD / 2, zoom: 1.0, shake: 0, sx: 0, sy: 0, minZoom: 0.4, maxZoom: 2.2 }; // minZoom : plus bas = vue plus large mais navires plus petits
const LOOK_AHEAD = 0.3;

function camReset() {
    Object.assign(cam, { x: WORLD / 2, y: WORLD / 2, zoom: 1.0, shake: 0, sx: 0, sy: 0 });
}

/** Suit (tx, ty) ; (px, py) = position de la souris à l'écran pour le décalage. */
function camUpdate(dt, tx, ty, px, py, snap = false) {
    if (wheelSteps) {
        cam.zoom = U.clamp(cam.zoom * Math.pow(1.15, -wheelSteps), cam.minZoom, cam.maxZoom);
        wheelSteps = 0;
    }
    const ox = (px - SCREEN_WIDTH / 2) / cam.zoom * LOOK_AHEAD;
    const oy = (py - SCREEN_HEIGHT / 2) / cam.zoom * LOOK_AHEAD;
    const k = snap ? 1 : 1 - Math.exp(-dt * 9);
    cam.x += (tx + ox - cam.x) * k;
    cam.y += (ty + oy - cam.y) * k;
    cam.shake = Math.max(0, cam.shake - dt * 18);
    cam.sx = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake : 0;
    cam.sy = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake : 0;
}

/** Fixe la transformation du contexte : on dessine ensuite en coordonnées monde. */
function camApply(c) {
    const z = cam.zoom;
    c.setTransform(DPR * z, 0, 0, DPR * z, DPR * (SCREEN_WIDTH / 2 - cam.x * z + cam.sx), DPR * (SCREEN_HEIGHT / 2 - cam.y * z + cam.sy));
}

/** Retour aux coordonnées écran (px CSS). */
function screenSpace(c) { c.setTransform(DPR, 0, 0, DPR, 0, 0); }

function worldToScreen(x, y) {
    return { x: (x - cam.x) * cam.zoom + SCREEN_WIDTH / 2 + cam.sx, y: (y - cam.y) * cam.zoom + SCREEN_HEIGHT / 2 + cam.sy };
}

function screenToWorld(px, py) {
    return { x: (px - SCREEN_WIDTH / 2 - cam.sx) / cam.zoom + cam.x, y: (py - SCREEN_HEIGHT / 2 - cam.sy) / cam.zoom + cam.y };
}

/** Un disque (x, y, r) est-il (au moins en partie) à l'écran ? */
function onScreen(x, y, r = 0) {
    const p = worldToScreen(x, y), rr = r * cam.zoom;
    return p.x + rr > 0 && p.x - rr < SCREEN_WIDTH && p.y + rr > 0 && p.y - rr < SCREEN_HEIGHT;
}

/** Point du monde sous la souris. */
const worldMouse = () => screenToWorld(mouseX, mouseY);
