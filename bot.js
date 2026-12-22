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
      skill: C.BOT.skillMin + rand() * (C.BOT.skillMax - C.BOT.skillMin), // 1 = visée parfaite
      wp: null, wpUntil: 0, nextTorp: 0, nextMis: 0, nextStrike: 0, nextGuided: 0, diveUntil: 0, stuck: 0, backUntil: 0, lastHitSeen: 0,
    };
  }

  /** Répulsion des îles et des bords, au point où le navire sera dans quelques secondes. */
  function avoidance(w, ship, tight = false) {
    const look = Math.max(160, Math.hypot(ship.vx, ship.vy) * 4.5);
    const px = ship.x + Math.cos(ship.h) * look, py = ship.y + Math.sin(ship.h) * look;
    let ax = 0, ay = 0;
    for (const isl of w.islands) for (const [qx, qy] of [[px, py], [ship.x, ship.y]]) {
      const d = U.dist(qx, qy, isl.x, isl.y) - isl.r - ship.cfg.width;
      const margin = tight ? 45 : 200; // à l'abri on veut longer l'île de près
      if (d < margin) { const k = 1 - Math.max(d, 0) / margin, n = Math.hypot(qx - isl.x, qy - isl.y) || 1; ax += ((qx - isl.x) / n) * k; ay += ((qy - isl.y) / n) * k; }
    }
    const m = 380;
    if (px < m) ax += (m - px) / m; if (px > w.size - m) ax -= (px - (w.size - m)) / m;
    if (py < m) ay += (m - py) / m; if (py > w.size - m) ay -= (py - (w.size - m)) / m;
    return { ax, ay, strength: Math.hypot(ax, ay) };
  }

  /** Cibles possibles : navires visibles (position exacte) ou échos radar (position estimée). */
  function candidates(w, ship) {
    const { visible, contacts } = w.perceive(ship);
    const out = visible.filter((o) => o.team !== ship.team).map((o) => ({ id: o.id, x: o.x, y: o.y, vx: o.vx, vy: o.vy, exact: true, lock: 3, hidden: BN.Ship.isHidden(o), cls: o.clsId, d: 0 }));
    for (const c of contacts) {
      if (out.some((o) => o.id === c.id)) continue;
      out.push({ id: c.id, x: c.x + (c.lock >= 2 ? c.vx * c.age : 0), y: c.y + (c.lock >= 2 ? c.vy * c.age : 0), vx: c.vx, vy: c.vy, exact: false, lock: c.lock, cls: c.lock >= 2 ? w.ships[c.id].clsId : null });
    }
    return out;
  }

  /** Objectif d'un bot en capture du drapeau : porteur → rentre ; rang 3 → défend ; les autres attaquent. */
  function ctfGoal(w, ship, mem, now) {
    const F = w.ctf, mine = F.flags[ship.team], theirs = F.flags[1 - ship.team], base = F.bases[ship.team];
    if (ship.flag != null) mem.laneDone = false;
    if (ship.flag != null) return mine.state === "home" ? base : { x: base.x, y: base.y + (ship.team === 0 ? 260 : -260) }; // drapeau chez soi : on le dépose ; sinon on attend près de la base
    if (ship.slot % 4 !== 3) { // attaquant (3 sur 4)
      if (theirs.state === "carried") { const c = w.ships[theirs.by]; return c && c !== ship ? { x: c.x + (base.x - c.x) * 0.15, y: c.y + (base.y - c.y) * 0.15 } : { x: base.x, y: base.y }; } // un équipier l'a : on l'escorte vers la base
      const lane = [900, 5100, 3000][ship.slot % 3], eb = F.bases[1 - ship.team]; // chaque attaquant passe par une voie différente (évite la mêlée du centre)
      if (!mem.laneDone && U.dist(ship.x, ship.y, lane, eb.y + (ship.team === 0 ? -900 : 900)) > 500) return { x: lane, y: eb.y + (ship.team === 0 ? -900 : 900) };
      if (!mem.laneDone) mem.laneAt = now;
      mem.laneDone = true;
      const pack = w.ships.filter((m) => m !== ship && m.alive && m.team === ship.team && m.slot % 4 !== 3 && U.dist(m.x, m.y, ship.x, ship.y) < 800).length; // on attaque groupés, pas au compte-gouttes
      if (pack < 1 && now - mem.laneAt < 30 && U.dist(ship.x, ship.y, theirs.x, theirs.y) > 1100) return { x: ship.x, y: ship.y };
      return { x: theirs.x, y: theirs.y };
    }
    if (mine.state !== "home") return { x: mine.x, y: mine.y }; // défenseur : poursuit le voleur ou ramène le drapeau lâché
    const a = now * 0.12 + ship.slot; // patrouille autour de la base
    return { x: base.x + Math.cos(a) * 380, y: base.y + Math.sin(a) * 380 };
  }

  /** Point à viser pour toucher une cible mobile (l'obus met du temps à arriver). */
  function leadPoint(ship, t, speed = C.SHELL_SPEED, mem = null) {
    const k = mem ? 1 + U.gauss(mem.rand) * C.BOT.leadErr * (1 - mem.skill) * 2 : 1; // anticipation imparfaite
    let ax = t.x, ay = t.y;
    for (let k = 0; k < 3; k++) {
      const flight = U.dist(ship.x, ship.y, ax, ay) / speed;
      ax = t.x + t.vx * k * flight; ay = t.y + t.vy * k * flight;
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

  /** Point à l'abri : de l'autre côté de l'île la plus proche par rapport à la menace. */
  function coverPoint(w, ship, threat) {
    let best = null, bd = Infinity;
    for (const o of w.islands) { const d = U.dist(ship.x, ship.y, o.x, o.y) - o.r; if (d < bd) { bd = d; best = o; } }
    if (!best) return null;
    const a = Math.atan2(best.y - threat.y, best.x - threat.x);
    return { x: best.x + Math.cos(a) * (best.r + 110), y: best.y + Math.sin(a) * (best.r + 110) };
  }

  /**
   * Porte-avions : il voit tout, donc il fuit les ennemis proches (il est lent et fragile de près), se met à l'abri
   * d'une île, et lance une frappe dès qu'elle est prête sur l'ennemi le plus lent (anticipation imparfaite).
   */
  function carrierBrain(w, ship, mem, now, cands) {
    const c = ship.cfg, K = C.STRIKE;
    const enemies = cands.filter((t) => t.exact && !t.hidden);
    let nearest = null, nd = Infinity;
    for (const t of enemies) { const d = U.dist(ship.x, ship.y, t.x, t.y); if (d < nd) { nd = d; nearest = t; } }
    let desired = ship.h, thr = 0.5, aim = null, fire = false, wpn = 0;
    if (nearest && nd < 1500) { desired = Math.atan2(ship.y - nearest.y, ship.x - nearest.x); thr = 1; }
    else {
      const cp = nearest ? coverPoint(w, ship, nearest) : null;
      if (cp && U.dist(ship.x, ship.y, cp.x, cp.y) > 100) { desired = Math.atan2(cp.y - ship.y, cp.x - ship.x); thr = 0.7; }
      else if (cp) thr = 0;
      else {
        if (!mem.wp || now > mem.wpUntil || U.dist(ship.x, ship.y, mem.wp.x, mem.wp.y) < 250) { mem.wp = pickWaypoint(w, mem); mem.wpUntil = now + 60; }
        desired = Math.atan2(mem.wp.y - ship.y, mem.wp.x - ship.x);
      }
    }
    if (ship.ammo[0] > 0 && ship.wrel[0] <= 0 && now >= mem.nextStrike && enemies.length) {
      let pick = null, bs = -Infinity;
      for (const t of enemies) { const s = -Math.hypot(t.vx || 0, t.vy || 0) + mem.rand() * 25; if (s > bs) { bs = s; pick = t; } }
      const k = 1 + U.gauss(mem.rand) * C.BOT.leadErr * (1 - mem.skill) * 2, err = (1 - mem.skill) * 90;
      aim = { x: pick.x + (pick.vx || 0) * K.delay * k + U.gauss(mem.rand) * err, y: pick.y + (pick.vy || 0) * K.delay * k + U.gauss(mem.rand) * err };
      wpn = 1; fire = true; mem.nextStrike = now + K.reload + 1 + mem.rand() * 3;
    } else if (nearest && ship.ammo[2] > 0 && ship.wrel[2] <= 0 && now >= mem.nextGuided && nd > 500 && nd < C.GUIDED.range * 0.8) {
      const p = leadPoint(ship, nearest, C.GUIDED.speed, mem); // le missile téléguidé sera ensuite dirigé vers `aim` à chaque décision
      aim = { x: p.x, y: p.y }; wpn = 3; fire = true; mem.nextGuided = now + 8 + mem.rand() * 6;
    } else if (nearest && nd < c.range * 1.02) {
      const p = leadPoint(ship, nearest, C.SHELL_SPEED, mem), e2 = (1 - mem.skill) * C.BOT.aimErr * nd;
      aim = { x: p.x + U.gauss(mem.rand) * e2, y: p.y + U.gauss(mem.rand) * e2 }; fire = true;
    } else if (nearest) aim = { x: nearest.x, y: nearest.y };
    return { desired, thr, aim, fire, wpn };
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

    // --- équipements déposables (furtif, éclaireur, porte-avions) : mines derrière soi quand on est suivi, tourelle quand on est blessé, radar au calme
    if (ship.dep.some((n) => n > 0) && ship.drel <= 0 && now >= (mem.nextDep || 0)) {
      const near = cands.filter((t) => U.dist(ship.x, ship.y, t.x, t.y) < 1000).sort((a, b) => U.dist(ship.x, ship.y, a.x, a.y) - U.dist(ship.x, ship.y, b.x, b.y))[0];
      let k = -1;
      if (near && near.cls === "sousmarin" && ship.dep[1] > 0) k = 1;
      else if (near && ship.dep[0] > 0 && U.dist(ship.x, ship.y, near.x, near.y) > 300) k = 0;
      else if (ship.hp < ship.cfg.hp * 0.6 && ship.dep[3] > 0) k = 3;
      else if (!near && ship.dep[2] > 0 && now > 20) k = 2;
      else if (near && ship.dep[3] > 0 && U.dist(ship.x, ship.y, near.x, near.y) > 500) k = 3;
      if (k >= 0) w.deploy(ship, k);
      mem.nextDep = now + 7 + mem.rand() * 8;
    }

    let desired = ship.h, thr = 0.8, fire = false, aim = null, wpn = 0;
    if (target) {
      const d = U.dist(ship.x, ship.y, target.x, target.y);
      const bearing = Math.atan2(target.y - ship.y, target.x - ship.x);
      const pref = c.canDive ? 750 : c.range * 0.72; // le sous-marin se place à portée utile de torpille
      if (now > mem.strafeUntil) { mem.strafe = mem.rand() < 0.5 ? 1 : -1; mem.strafeUntil = now + 8 + mem.rand() * 8; }
      if (ship.hp < c.hp * 0.25 && d < c.range * 1.2) { desired = bearing + Math.PI + mem.strafe * 0.4; thr = 1; } // fuite
      else if (d > pref * 1.2) { desired = bearing + mem.strafe * 0.2; thr = 1; }                    // rejoindre
      else if (d < pref * 0.6) { desired = bearing + mem.strafe * (Math.PI / 2 + 0.7); thr = 0.9; }  // s'écarter
      else { desired = bearing + mem.strafe * Math.PI / 2; thr = 0.65; }                              // tourner autour

      const known = target.exact || target.lock >= 2;
      const T = C.TORPEDO, M = C.MISSILE, surfaced = BN.Ship.isSurfaced(ship);
      if (d <= c.range * 1.02 && known && surfaced && !target.hidden) {   // canons : impossibles plongé ou contre un plongé
        const p = leadPoint(ship, target, C.SHELL_SPEED, mem);
        const err = (1 - mem.skill) * C.BOT.aimErr * d * (target.exact ? 1 : 3); // moins précis, surtout sur un simple écho
        aim = { x: p.x + U.gauss(mem.rand) * err, y: p.y + U.gauss(mem.rand) * err };
        fire = true;
      } else aim = { x: target.x, y: target.y }; // les tourelles suivent même hors de portée
      // Munitions spéciales, comptées : on ne les gaspille pas (délai aléatoire entre deux tirs).
      const sm = cands.filter((t) => t.cls === "sousmarin" && U.dist(ship.x, ship.y, t.x, t.y) < C.ASW.lock * 0.85).sort((a, b) => U.dist(ship.x, ship.y, a.x, a.y) - U.dist(ship.x, ship.y, b.x, b.y))[0];
      if (sm && ship.ammo[3] > 0 && ship.wrel[3] <= 0 && now >= (mem.nextAsw || 0)) { // sous-marin repéré à portée : torpille anti-sous-marine
        aim = { x: sm.x, y: sm.y }; wpn = 4; fire = true; mem.nextAsw = now + 6 + mem.rand() * 4;
      } else if (known && ship.ammo[1] > 0 && ship.wrel[1] <= 0 && now >= mem.nextTorp && d > 350 && d < T.range * 0.7) {
        const p = leadPoint(ship, target, T.speed, mem);
        aim = { x: p.x, y: p.y }; wpn = 2; fire = true; mem.nextTorp = now + 6 + mem.rand() * 6;
      } else if (!c.carrier && ship.ammo[2] > 0 && ship.wrel[2] <= 0 && now >= mem.nextGuided && known && d > 450 && d < C.GUIDED_TORP.range * 0.8) {
        const p = leadPoint(ship, target, C.GUIDED_TORP.speed, mem); // torpille téléguidée (tous sauf le porte-avions) : tirable plongé, touche même un plongé // téléguidé : ensuite `aim` suit la cible à chaque décision
        aim = { x: p.x, y: p.y }; wpn = 3; fire = true; mem.nextGuided = now + 8 + mem.rand() * 6;
      } else if (surfaced && ship.ammo[0] > 0 && ship.wrel[0] <= 0 && now >= mem.nextMis && d > 250 && d < M.range * 0.9
        && ((target.exact && !target.hidden) || (target.lock >= 2 && d > 1000))) {
        aim = { x: target.x, y: target.y }; wpn = 1; fire = true; mem.nextMis = now + 5 + mem.rand() * 5;
      }
    } else {
      if (!mem.wp || now > mem.wpUntil || U.dist(ship.x, ship.y, mem.wp.x, mem.wp.y) < 250) { mem.wp = pickWaypoint(w, mem); mem.wpUntil = now + 60; }
      desired = Math.atan2(mem.wp.y - ship.y, mem.wp.x - ship.x);
    }

    if (c.carrier) ({ desired, thr, aim, fire, wpn } = carrierBrain(w, ship, mem, now, cands));

    // --- capture du drapeau : le déplacement suit l'objectif (le tir reste libre contre ce qui est à portée)
    if (w.ctf && !c.carrier) {
      const g = ctfGoal(w, ship, mem, now);
      if (g) { desired = Math.atan2(g.y - ship.y, g.x - ship.x); thr = U.dist(ship.x, ship.y, g.x, g.y) < 120 ? 0.4 : 1; }
    }

    // --- frappe aérienne annoncée sur nous : on quitte la zone (l'impact arrive après STRIKE.delay s)
    const inc = w.strikes.find((k) => w.ships[k.owner].team !== ship.team && k.tHit - w.t < 3 && U.dist(ship.x, ship.y, k.x, k.y) < k.radius + 130); // réagit tard : les 2 premières secondes d'alerte lui échappent
    if (inc && !c.carrier) { desired = Math.atan2(ship.y - inc.y, ship.x - inc.x); thr = 1; }

    // --- à l'abri : très touché, on file derrière l'île la plus proche et on y reste le temps de se réparer
    if (ship.hp < c.hp * 0.35) mem.covering = true; else if (ship.hp > c.hp * 0.75) mem.covering = false;
    if (mem.covering) {
      const threat = target ? { x: target.x, y: target.y } : ship.lastHit ? { x: ship.lastHit.x, y: ship.lastHit.y } : { x: w.size / 2, y: w.size / 2 };
      const cp = coverPoint(w, ship, threat);
      if (cp) {
        const dc = U.dist(ship.x, ship.y, cp.x, cp.y);
        desired = Math.atan2(cp.y - ship.y, cp.x - ship.x);
        thr = dc < 90 ? 0 : dc < 250 ? 0.4 : 1;
      }
    }

    // --- évitement et déblocage
    const av = avoidance(w, ship, mem.covering);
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
    inp.wpn = wpn;
    if (c.canDive) { // plonge dès qu'un ennemi est proche, remonte (radar) quand il ne voit plus personne
      if (target && ship.ammo[1] > 0 && U.dist(ship.x, ship.y, target.x, target.y) < 1800) mem.diveUntil = now + 6; // sans torpilles, il n'a plus de raison de rester plongé
      inp.dive = now < (mem.diveUntil || 0);
    }
  }

  BN.Bot = { createMemory, think };
})((globalThis.BN = globalThis.BN || {}));
