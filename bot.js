/**
 * bot.js — Pilote automatique. Il remplit ship.input comme le ferait un joueur,
 * avec les MÊMES informations : vue directe + échos radar (world.perceive).
 * Il ne lit jamais la position d'un adversaire qu'il n'a pas détecté.
 *
 * Comportement : chercher (waypoints, cap vers l'agresseur) -> poursuivre -> tourner
 * autour de la cible à bonne distance (flanc tourné vers elle) -> tirer en anticipant
 * son déplacement. Évite îles et bords, se dégage s'il reste coincé, fuit s'il est
 * presque coulé.
 */
(function (BN) {
  "use strict";
  const C = BN.Config;
  const U = BN.Util;
  const THINK_EVERY = 0.1; // les bots décident à 10 Hz, pas à chaque pas

  function createMemory(rand = Math.random) {
    return {
      rand, clock: 0, target: null, strafe: rand() < 0.5 ? 1 : -1, strafeUntil: 0,
      skill: 0.6 + rand() * 0.35,          // 1 = visée parfaite
      wp: null, wpUntil: 0, stuck: 0, backUntil: 0, lastHitSeen: 0,
    };
  }

  /** Répulsion des îles et des bords, au point où le navire sera dans quelques secondes. */
  function avoidance(w, ship) {
    const look = Math.max(160, Math.hypot(ship.vx, ship.vy) * 4.5);
    const px = ship.x + Math.cos(ship.h) * look, py = ship.y + Math.sin(ship.h) * look;
    let ax = 0, ay = 0;
    for (const isl of w.islands) for (const [qx, qy] of [[px, py], [ship.x, ship.y]]) {
      const d = U.dist(qx, qy, isl.x, isl.y) - isl.r - ship.cfg.width;
      if (d < 200) { const k = 1 - Math.max(d, 0) / 200, n = Math.hypot(qx - isl.x, qy - isl.y) || 1; ax += ((qx - isl.x) / n) * k; ay += ((qy - isl.y) / n) * k; }
    }
    const m = 380;
    if (px < m) ax += (m - px) / m; if (px > w.size - m) ax -= (px - (w.size - m)) / m;
    if (py < m) ay += (m - py) / m; if (py > w.size - m) ay -= (py - (w.size - m)) / m;
    return { ax, ay, strength: Math.hypot(ax, ay) };
  }

  /** Cibles possibles : navires visibles (position exacte) ou échos radar (position estimée). */
  function candidates(w, ship) {
    const { visible, contacts } = w.perceive(ship);
    const out = visible.map((o) => ({ id: o.id, x: o.x, y: o.y, vx: o.vx, vy: o.vy, exact: true, lock: 3 }));
    for (const c of contacts) {
      if (out.some((o) => o.id === c.id)) continue;
      out.push({ id: c.id, x: c.x + (c.lock >= 2 ? c.vx * c.age : 0), y: c.y + (c.lock >= 2 ? c.vy * c.age : 0), vx: c.vx, vy: c.vy, exact: false, lock: c.lock });
    }
    return out;
  }

  /** Point à viser pour toucher une cible mobile (l'obus met du temps à arriver). */
  function leadPoint(ship, t) {
    let ax = t.x, ay = t.y;
    for (let k = 0; k < 3; k++) {
      const flight = U.dist(ship.x, ship.y, ax, ay) / C.SHELL_SPEED;
      ax = t.x + t.vx * flight; ay = t.y + t.vy * flight;
    }
    return { x: ax, y: ay };
  }

  function pickWaypoint(w, mem) {
    for (let i = 0; i < 12; i++) {
      const centre = mem.rand() < 0.6;
      const x = centre ? w.size * (0.3 + mem.rand() * 0.4) : 400 + mem.rand() * (w.size - 800);
      const y = centre ? w.size * (0.3 + mem.rand() * 0.4) : 400 + mem.rand() * (w.size - 800);
      if (!w.islands.some((o) => U.dist(x, y, o.x, o.y) < o.r + 180)) return { x, y };
    }
    return { x: w.size / 2, y: w.size / 2 };
  }

  /** À appeler à chaque pas de simulation ; décide seulement toutes les 0,1 s. */
  function think(w, ship, mem, dt) {
    mem.clock += dt;
    mem.acc = (mem.acc || 0) + dt;
    if (!ship.alive || mem.acc < THINK_EVERY) return;
    const slice = mem.acc; mem.acc = 0;
    const c = ship.cfg, inp = ship.input, now = mem.clock;

    // --- cible (avec hystérésis pour ne pas zigzaguer entre deux ennemis)
    const cands = candidates(w, ship);
    let best = null;
    for (const t of cands) {
      const d = U.dist(ship.x, ship.y, t.x, t.y) * (t.exact ? 1 : 1.15);
      if (!best || d < best.d) best = { t, d };
    }
    const keep = mem.target != null && cands.find((t) => t.id === mem.target);
    const target = keep && best && U.dist(ship.x, ship.y, keep.x, keep.y) < best.d * 1.3 ? keep : best && best.t;
    mem.target = target ? target.id : null;

    // --- attaqué sans rien voir : se tourner vers l'agresseur
    if (ship.lastHit && ship.lastHit.t > mem.lastHitSeen) {
      mem.lastHitSeen = ship.lastHit.t;
      if (!target) { mem.wp = { x: ship.lastHit.x, y: ship.lastHit.y }; mem.wpUntil = now + 15; }
    }

    let desired = ship.h, thr = 0.8, fire = false, aim = null;
    if (target) {
      const d = U.dist(ship.x, ship.y, target.x, target.y);
      const bearing = Math.atan2(target.y - ship.y, target.x - ship.x);
      const pref = c.range * 0.72;
      if (now > mem.strafeUntil) { mem.strafe = mem.rand() < 0.5 ? 1 : -1; mem.strafeUntil = now + 8 + mem.rand() * 8; }
      if (ship.hp < c.hp * 0.25 && d < c.range * 1.2) { desired = bearing + Math.PI + mem.strafe * 0.4; thr = 1; } // fuite
      else if (d > pref * 1.2) { desired = bearing + mem.strafe * 0.2; thr = 1; }                    // rejoindre
      else if (d < pref * 0.6) { desired = bearing + mem.strafe * (Math.PI / 2 + 0.7); thr = 0.9; }  // s'écarter
      else { desired = bearing + mem.strafe * Math.PI / 2; thr = 0.65; }                              // tourner autour

      if (d <= c.range * 1.02 && (target.exact || target.lock >= 2)) {
        const p = leadPoint(ship, target);
        const err = (1 - mem.skill) * 0.03 * d * (target.exact ? 1 : 3); // moins précis, surtout sur un simple écho
        aim = { x: p.x + U.gauss(mem.rand) * err, y: p.y + U.gauss(mem.rand) * err };
        fire = true;
      } else aim = { x: target.x, y: target.y }; // les tourelles suivent même hors de portée
    } else {
      if (!mem.wp || now > mem.wpUntil || U.dist(ship.x, ship.y, mem.wp.x, mem.wp.y) < 250) { mem.wp = pickWaypoint(w, mem); mem.wpUntil = now + 60; }
      desired = Math.atan2(mem.wp.y - ship.y, mem.wp.x - ship.x);
    }

    // --- évitement et déblocage
    const av = avoidance(w, ship);
    if (av.strength > 0.05) {
      desired = Math.atan2(Math.sin(desired) + av.ay * 2.4, Math.cos(desired) + av.ax * 2.4);
      thr = Math.min(thr, av.strength > 0.6 ? 0.45 : 0.7);
    }
    const speed = Math.hypot(ship.vx, ship.vy);
    mem.stuck = speed < 2.5 && ship.thr > 0.3 ? mem.stuck + slice : 0;
    if (mem.stuck > 4) { mem.backUntil = now + 3.5; mem.stuck = 0; mem.escape = mem.rand() < 0.5 ? 1 : -1; }

    // --- ordres : barre proportionnelle avec amortissement (évite l'oscillation)
    const err = U.wrap(desired - ship.h);
    inp.rud = U.clamp(2 * err - 1.4 * (ship.w / c.turn), -1, 1);
    inp.thrTarget = thr;
    if (now < mem.backUntil) { inp.thrTarget = BN.Ship.REVERSE_MAX; inp.rud = mem.escape; }
    inp.aim = aim;
    inp.fire = fire;
  }

  BN.Bot = { createMemory, think };
})((globalThis.BN = globalThis.BN || {}));
