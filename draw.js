/**
 * draw.js — Fonctions de dessin (reprise de ta base).
 * Corrections : `PI` n'était défini nulle part (fillCircle/drawCircle plantaient),
 * et mixColors calculait le bleu avec col2[1] au lieu de col2[2].
 */
const colorCache = new Map();

function RGBtoHEX(col, A = 1) {
    const key = `${col[0]},${col[1]},${col[2]},${A}`;

    if (!colorCache.has(key)) {
        colorCache.set(key, `rgba(${col[0]},${col[1]},${col[2]},${A})`);
    }

    return colorCache.get(key);
}

function mixColors(col1, col2, c1 = 0.5, c2 = 0.5) {
    return [Math.round(col1[0] * c1 + col2[0] * c2), Math.round(col1[1] * c1 + col2[1] * c2), Math.round(col1[2] * c1 + col2[2] * c2)];
}

function fillRect(ctx, x, y, w, h, color, A = 1) {
    ctx.fillStyle = RGBtoHEX(color, A);
    ctx.fillRect(x, y, w, h);
}

function drawRect(ctx, x, y, w, h, color, A = 1, L = 1) {
    ctx.strokeStyle = RGBtoHEX(color, A);
    ctx.lineWidth = L;
    ctx.strokeRect(x, y, w, h);
}

function fillCircle(ctx, x, y, r, color, A = 1) {
    ctx.fillStyle = RGBtoHEX(color, A);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
}

function drawCircle(ctx, x, y, r, color, A = 1, L = 1) {
    ctx.strokeStyle = RGBtoHEX(color, A);
    ctx.lineWidth = L;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.stroke();
}

function drawLine(ctx, x1, y1, x2, y2, color, A = 1, L = 1) {
    ctx.strokeStyle = RGBtoHEX(color, A);
    ctx.lineWidth = L;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
}

function drawText(ctx, text, x, y, s, color, A = 1, center = false, style = "courier") {
    ctx.font = `${s}px ${style}`;
    ctx.fillStyle = RGBtoHEX(color, A);
    if (center) {
        ctx.fillText(text, x - ctx.measureText(text).width * 0.5, y);
    } else {
        ctx.fillText(text, x, y);
    }
}

/** Découpe un texte en lignes qui tiennent dans `maxWidth` pixels. */
function wrapText(ctx, text, maxWidth, s, style = "courier") {
    ctx.font = `${s}px ${style}`;
    const lines = [];
    let line = "";
    for (const word of String(text).split(" ")) {
        const test = line ? line + " " + word : word;
        if (line && ctx.measureText(test).width > maxWidth) {
            lines.push(line);
            line = word;
        } else {
            line = test;
        }
    }
    if (line) lines.push(line);
    return lines;
}

/** Dessine un paragraphe ; retourne l'ordonnée sous la dernière ligne. */
function drawParagraph(ctx, text, x, y, maxWidth, s, color, A = 1, center = false) {
    for (const line of wrapText(ctx, text, maxWidth, s)) {
        drawText(ctx, line, center ? x + maxWidth * 0.5 : x, y, s, color, A, center);
        y += s * 1.35;
    }
    return y;
}
