/**
 * ui.js — Boutons « mode immédiat » : on dessine ET on teste le clic dans le même appel.
 * Dépend de mouseX, mouseY et click (main.js).
 */

/** Dessine un bouton ; retourne true s'il vient d'être cliqué. */
function button(label, x, y, w, h, o = {}) {
    const enabled = o.enabled !== false;
    const hover = enabled && mouseX >= x && mouseX <= x + w && mouseY >= y && mouseY <= y + h;
    const base = o.active ? [60, 105, 220] : o.primary ? [70, 100, 200] : hover ? [44, 50, 72] : [29, 33, 48];
    fillRect(ctx, x, y, w, h, base, enabled ? 1 : 0.5);
    drawRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, hover ? ThemeColors["sel_text"] : [60, 66, 90], 1);
    const size = o.size || 14;
    drawText(ctx, label, x + w * 0.5, y + h * 0.5 + size * 0.33, size, ThemeColors["title"], enabled ? 1 : 0.4, true);
    if (hover && click) {
        click = null; // le clic est consommé : la carte ne le reçoit pas
        Sound.click();
        return true;
    }
    return false;
}

/** Bandeau du haut : titre à gauche, message à droite (ou au centre si étroit). */
function drawTopBar(text, color = ThemeColors["text"]) {
    fillRect(ctx, 0, 0, SCREEN_WIDTH, 36, [20, 23, 33]);
    drawText(ctx, "Naval Combat", 12, 24, 18, ThemeColors["title"]);
    drawText(ctx, text, 190, 24, 15, color);
}
