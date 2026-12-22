/**
 * objfx.js — Affichage des équipements déposés (V.objs) : mines, radar portatif, tourelle.
 * Les alliés voient tout ; les ennemis ne voient un objet que de près (filtre fait par l'hôte).
 */
const ObjFx = (() => {
    const aims = new Map(); // id de tourelle -> dernier cap de tir
    const aimTurret = (id, a) => aims.set(id, a);

    function drawWorld(ctx, bt) {
        for (const o of V.objs || []) {
            const mine = o.team === undefined || !teamsOn() ? o.own : teamOf(V.seat) === o.team || o.own;
            const c = mine ? "120,255,170" : "255,110,90";
            ctx.save(); ctx.translate(o.x, o.y);
            if (o.k === "ms" || o.k === "ma") {
                const armed = o.arm === 1, blink = armed && Math.sin(bt * 6 + o.id) > 0.6;
                ctx.globalAlpha = armed ? 1 : 0.55; // en cours d'armement : pâle
                ctx.fillStyle = o.k === "ms" ? "#39414a" : "#1f4a63"; ctx.strokeStyle = "#0b0f14"; ctx.lineWidth = 1.5;
                ctx.beginPath(); ctx.arc(0, 0, 9, 0, 6.3); ctx.fill(); ctx.stroke();
                for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 9, Math.sin(a) * 9); ctx.lineTo(Math.cos(a) * 14, Math.sin(a) * 14); ctx.stroke(); }
                ctx.fillStyle = blink ? "#ff5040" : "#702820"; ctx.beginPath(); ctx.arc(0, 0, 3, 0, 6.3); ctx.fill();
                if (mine) { ctx.globalAlpha = 0.5; ctx.strokeStyle = `rgba(${c},0.7)`; ctx.lineWidth = 1 / cam.zoom; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.arc(0, 0, o.k === "ms" ? Cfg.DEPLOY.mineS.radius * 0.5 : Cfg.DEPLOY.mineA.radius * 0.5, 0, 6.3); ctx.stroke(); }
                if (o.k === "ma") { ctx.globalAlpha = 0.9; ctx.fillStyle = "#9fd8ff"; ctx.fillRect(-1.5, -5, 3, 10); }
            } else if (o.k === "rd") {
                ctx.fillStyle = "#3b4752"; ctx.strokeStyle = "#0b0f14"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, 11, 0, 6.3); ctx.fill(); ctx.stroke();
                const a = bt * 2.5; ctx.strokeStyle = "#cfe8ff"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 14, Math.sin(a) * 14); ctx.stroke();
                if (mine) { // portée du radar : anneau discret + balayage
                    const R = Cfg.DEPLOY.radar.range; ctx.strokeStyle = `rgba(${c},0.25)`; ctx.lineWidth = 1.5 / cam.zoom; ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.3); ctx.stroke();
                    ctx.fillStyle = `rgba(${c},0.07)`; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, a - 0.5, a); ctx.closePath(); ctx.fill();
                }
            } else if (o.k === "tu") {
                const a = aims.get(o.id) ?? 0;
                ctx.fillStyle = "#4a5560"; ctx.strokeStyle = "#0b0f14"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, 12, 0, 6.3); ctx.fill(); ctx.stroke();
                ctx.rotate(a); ctx.fillStyle = "#222a31"; ctx.fillRect(0, -2.5, 20, 5); ctx.fillStyle = `rgb(${c})`; ctx.fillRect(-4, -4, 8, 8);
                if (mine) { ctx.rotate(-a); ctx.strokeStyle = `rgba(${c},0.2)`; ctx.lineWidth = 1.2 / cam.zoom; ctx.beginPath(); ctx.arc(0, 0, Cfg.DEPLOY.turret.range, 0, 6.3); ctx.stroke(); }
            }
            ctx.restore();
        }
    }
    return { drawWorld, aimTurret };
})();
