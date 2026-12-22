/**
 * ship.js — Un navire : physique (accélération, inertie, rotation progressive),
 * tourelles orientables, collisions avec îles et bords. Sans DOM.
 *
 * stepShip / stepTurrets sont PARTAGÉS : l'hôte les exécute pour tout le monde,
 * et chaque client les rejoue pour son propre navire (prédiction), donc ils
 * ne dépendent que de leurs arguments.
 *
 * Entrée d'un navire (ship.input) :
 *   { u, d, l, r : touches (avant, arrière, barre gauche, barre droite),
 *     aim: {x, y} point visé, fire: bool,
 *     wpn: arme sélectionnée (0 canons, 1 missiles, 2 torpilles), dive: plongée demandée,
 *     thrTarget, rud : (bots) manette et barre analogiques, remplacent les touches }
 */
(function (BN) {
  "use strict";
  const C = BN.Config;
  const U = BN.Util;

  const REVERSE_MAX = -0.3; // marche arrière : 30 % de la vitesse max

  function createShip(seat, entry, spawn, id = seat) {
    const cls = C.CLASSES[entry.cls];
    return {
      id, seat, name: entry.name, clsId: entry.cls, cfg: cls, bot: Boolean(entry.bot),
      x: spawn.x, y: spawn.y, h: spawn.h, vx: 0, vy: 0, w: 0, // w : vitesse de rotation (rad/s)
      thr: 0, rud: 0,                                          // manette (-0.3..1) et barre (-1..1)
      hp: cls.hp, alive: true, kills: 0, deaths: 0, damageDealt: 0,
      respawnAt: null, nextCls: null, shieldUntil: 0,           // deathmatch : réapparition, navire choisi, protection
      tur: cls.turrets.map(() => 0),                           // angle de chaque tourelle / coque
      rel: cls.turrets.map((_, i) => 0.6 + i * 0.5),           // rechargement restant (s), décalé
      revealUntil: 0, lastHit: null,
      dmgAt: -99, regen: 0,                                    // dernier dégât subi ; état de réparation (0 non, 1 mer, 2 à l'abri)
      flag: null, slot: 0,                                      // capture du drapeau : équipe du drapeau porté ; rang dans l'équipe
      depth: 0,                                                // 0 = en surface, 1 = plongé (sous-marin)
      ammo: [cls.carrier ? cls.strikes : cls.missiles, cls.torpedoes, cls.guided, cls.asw], wrel: [0, 0, 0, 0], dep: cls.deploy.slice(), drel: 0, // [missiles | frappes, salves de torpilles, missiles téléguidés] et rechargements
      hurt: false,       // [missiles, salves de torpilles] et leurs rechargements
      input: { u: false, d: false, l: false, r: false, aim: null, fire: false, wpn: 0, dive: false },
      radar: { a: 0, contacts: new Map() },
    };
  }

  /** Position monde du pivot d'une tourelle. */
  function turretPos(ship, i) {
    const off = ship.cfg.turrets[i] * ship.cfg.length;
    return { x: ship.x + Math.cos(ship.h) * off, y: ship.y + Math.sin(ship.h) * off };
  }

  /** Les 3 cercles qui approchent la coque pour les collisions. */
  function hullCircles(ship) {
    const r = Math.max(ship.cfg.width * 0.7, 9);
    const L = ship.cfg.length * 0.3;
    const c = Math.cos(ship.h), s = Math.sin(ship.h);
    return [-1, 0, 1].map((k) => ({ x: ship.x + c * L * k, y: ship.y + s * L * k, r }));
  }

  /** Plongé : invisible au radar, hors de portée des armes de surface. */
  const isHidden = (ship) => ship.depth > C.HIDDEN_DEPTH;
  /** Assez proche de la surface pour être touché par obus et missiles. */
  const isSurfaced = (ship) => ship.depth < C.SHALLOW;

  /** Un point est-il sur la coque (rectangle agrandi pour pardonner la dispersion) ? */
  function hullContains(ship, px, py, margin = 7) {
    const dx = px - ship.x, dy = py - ship.y;
    const c = Math.cos(ship.h), s = Math.sin(ship.h);
    const lx = dx * c + dy * s, ly = -dx * s + dy * c;
    return Math.abs(lx) <= ship.cfg.length / 2 + margin && Math.abs(ly) <= ship.cfg.width / 2 + margin;
  }

  /** Repousse le navire hors des îles et des bords ; retourne true s'il a touché. */
  function collide(ship, world) {
    let touched = false;
    ship.impact = 0; // vitesse d'impact contre une île sur ce pas (dégâts calculés par l'hôte)
    for (const circle of hullCircles(ship)) {
      for (const isl of world.islands) {
        const dx = circle.x - isl.x, dy = circle.y - isl.y;
        const d = Math.hypot(dx, dy), min = isl.r + circle.r;
        if (d >= min) continue;
        const nx = d > 1e-6 ? dx / d : 1, ny = d > 1e-6 ? dy / d : 0;
        ship.x += nx * (min - d);
        ship.y += ny * (min - d);
        const into = ship.vx * nx + ship.vy * ny;
        if (-into > ship.impact) ship.impact = -into;
        if (into < 0) { ship.vx -= into * nx * 1.2; ship.vy -= into * ny * 1.2; } // on perd la vitesse vers l'île
        ship.vx *= 0.97; ship.vy *= 0.97;
        touched = true;
      }
    }
    const lo = 40, hi = world.size - 40;
    if (ship.x < lo) { ship.x = lo; ship.vx = Math.max(0, ship.vx); touched = true; }
    if (ship.x > hi) { ship.x = hi; ship.vx = Math.min(0, ship.vx); touched = true; }
    if (ship.y < lo) { ship.y = lo; ship.vy = Math.max(0, ship.vy); touched = true; }
    if (ship.y > hi) { ship.y = hi; ship.vy = Math.min(0, ship.vy); touched = true; }
    return touched;
  }

  /**
   * Avance la physique d'un navire de dt secondes.
   * Inertie : la vitesse est une vraie vitesse 2D. Seule sa composante avant est
   * poussée par l'hélice ; la composante latérale est freinée par la quille
   * (latDrag), d'où le dérapage dans les virages serrés.
   */
  /**
   * Météo à un endroit et un instant : événements {k:"fog"|"storm", x, y, vx, vy, r, t0, life}
   * qui dérivent en ligne droite (position analytique : hôte et clients s'accordent sans synchro).
   * Intensité 0..1 : plein cœur, décroissante sur le bord, avec fondu à l'apparition/disparition.
   */
  function envAt(list, x, y, t) {
    const env = { fog: 0, storm: 0, wx: 0, wy: 0 };
    if (!list) return env;
    const F = C.WEATHER.fade;
    for (const e of list) {
      const age = t - e.t0;
      if (age < 0 || age > e.life) continue;
      const d = Math.hypot(x - (e.x + e.vx * age), y - (e.y + e.vy * age));
      if (d >= e.r) continue;
      const k = Math.min(1, (e.r - d) / (0.35 * e.r)) * Math.min(1, age / F, (e.life - age) / F);
      if (e.k === "fog") env.fog = Math.max(env.fog, k);
      else if (k > env.storm) { env.storm = k; env.wx = Math.cos(e.wind) * C.WEATHER.wind * k; env.wy = Math.sin(e.wind) * C.WEATHER.wind * k; }
    }
    return env;
  }

  function stepShip(s, input, dt, world, wx) {
    const c = s.cfg;
    const env = wx ? envAt(wx.list, s.x, s.y, wx.t) : null;
    const storm = env ? env.storm : 0;
    if (c.canDive) s.depth = U.clamp(s.depth + (input.dive ? 1 : -1) * dt / C.DIVE_TIME, 0, 1);
    const vmax = c.maxSpeed * (1 - C.SUB_SLOW * s.depth) * (1 - C.WEATHER.stormSpeed * storm) * (s.flag != null ? C.CTF.slow : 1); // plongé ou en tempête : moins vite
    // Manette des gaz : continue, comme un télégraphe de machines.
    if (input.thrTarget != null) {
      s.thr += U.clamp(U.clamp(input.thrTarget, REVERSE_MAX, 1) - s.thr, -C.THR_RATE * dt, C.THR_RATE * dt);
    } else if (input.u) s.thr = Math.min(1, s.thr + C.THR_RATE * dt);
    else if (input.d) s.thr = Math.max(REVERSE_MAX, s.thr - C.THR_RATE * dt);
    // Barre : se recentre quand on la lâche.
    const rudTarget = input.rud != null ? U.clamp(input.rud, -1, 1) : (input.r ? 1 : 0) - (input.l ? 1 : 0);
    s.rud += U.clamp(rudTarget - s.rud, -C.RUD_RATE * dt, C.RUD_RATE * dt);

    const ch = Math.cos(s.h), sh = Math.sin(s.h);
    let fwd = s.vx * ch + s.vy * sh;
    let lat = -s.vx * sh + s.vy * ch;
    const target = s.thr * vmax;
    const accelerating = Math.abs(target) > Math.abs(fwd) && Math.sign(target) === Math.sign(fwd || target);
    const a = accelerating ? c.accel : c.decel;
    fwd += U.clamp(target - fwd, -a * dt, a * dt);
    lat *= Math.exp(-c.latDrag * dt);
    s.vx = fwd * ch - lat * sh;
    s.vy = fwd * sh + lat * ch;

    // Rotation progressive : la barre n'agit que si l'eau circule sur le gouvernail.
    const flow = U.clamp(Math.abs(fwd) / (vmax * 0.3), 0, 1);
    const wTarget = s.rud * c.turn * (1 - C.WEATHER.stormTurn * storm) * flow * (fwd < -0.5 ? -1 : 1);
    s.w += U.clamp(wTarget - s.w, -c.turnAccel * dt, c.turnAccel * dt);
    s.h = U.wrap(s.h + s.w * dt);
    // Un virage serré coûte de la vitesse.
    const bleed = 1 - 0.22 * Math.abs(s.w / c.turn) * dt;
    s.vx *= bleed; s.vy *= bleed;

    s.x += s.vx * dt;
    s.y += s.vy * dt;
    if (env && storm > 0) { // vent qui drosse le navire, houle qui fait embarder
      s.x += env.wx * dt; s.y += env.wy * dt;
      s.h = U.wrap(s.h + Math.sin(wx.t * 1.9 + s.id * 2.3) * 0.22 * storm * dt * 6);
    }
    return collide(s, world);
  }

  /** Fait tourner chaque tourelle vers le point visé et décompte les rechargements. */
  function stepTurrets(s, aim, dt) {
    const c = s.cfg;
    const target = aim || { x: s.x + Math.cos(s.h) * 1000, y: s.y + Math.sin(s.h) * 1000 };
    for (let i = 0; i < s.tur.length; i++) {
      const p = turretPos(s, i);
      const wanted = U.wrap(Math.atan2(target.y - p.y, target.x - p.x) - s.h); // relatif à la coque
      s.tur[i] = U.wrap(s.tur[i] + U.clamp(U.wrap(wanted - s.tur[i]), -c.turretSpeed * dt, c.turretSpeed * dt));
      s.rel[i] = Math.max(0, s.rel[i] - dt);
    }
  }

  BN.Ship = { envAt, createShip, stepShip, stepTurrets, turretPos, hullCircles, hullContains, isHidden, isSurfaced, REVERSE_MAX };
})((globalThis.BN = globalThis.BN || {}));
