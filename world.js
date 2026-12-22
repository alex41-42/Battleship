/**
 * world.js — La simulation : îles, navires, obus, dégâts, radar, visibilité.
 * Sans DOM ni réseau : tourne à pas fixe chez l'hôte (et dans les tests Node).
 *
 * Combat : un obus part de la tourelle, vole en ligne droite vers le point visé
 * (en tombant à cette distance, limitée par la portée) puis explose. Il touche si
 * un navire se trouve sur le point d'impact AU MOMENT de l'arrivée : il faut donc
 * anticiper le déplacement de la cible.
 *
 * Information : chaque joueur ne reçoit que ce qu'il peut voir (portée de vue,
 * navires qui viennent de tirer) ou a détecté au radar (voir updateRadar).
 */
(function (BN) {
  "use strict";
  const C = BN.Config;
  const U = BN.Util;
  const S = BN.Ship;
  const DT = 1 / C.TICK;
  const positiveAngle = (a) => ((a % U.TAU) + U.TAU) % U.TAU; // [0, 2π)

  /** Îles réparties au hasard (graine partagée avec les clients, qui les redessinent). */
  function makeIslands(seed, ctf) {
    const rand = U.mulberry32(seed);
    const out = [];
    for (let attempt = 0; attempt < 800 && out.length < C.ISLANDS; attempt++) {
      const r = 90 + rand() * 170;
      const x = 450 + rand() * (C.WORLD - 900), y = 450 + rand() * (C.WORLD - 900);
      if (C.SPAWNS.some((p) => U.dist(x, y, p.x, p.y) < 800 + r)) continue;
      if (ctf && C.BASES.some((b) => U.dist(x, y, b.x, b.y) < b.r + 250 + r)) continue; // les bases restent dégagées
      if (out.some((o) => U.dist(x, y, o.x, o.y) < o.r + r + 260)) continue;
      out.push({ x, y, r, seed: Math.floor(rand() * 1e9) });
    }
    return out;
  }

  /** @param {{name, cls, bot}[]} entries  un par siège */
  /**
   * @param {{teams?: boolean|number, dm?: boolean}} opts  dm : deathmatch (chacun pour soi, réapparition) ; teams : taille d'équipe (3 = 3v3 : sièges 0-2 contre 3-5 ; 2 = 2v2v2 : 0-1, 2-3, 4-5 ; true = 3), sinon chacun pour soi
   */
  function createWorld(entries, seed = 1, opts = {}) {
    const crand = U.mulberry32(seed + 7919); // hasard du combat, reproductible
    const wrand = U.mulberry32(seed + 31337); // hasard de la météo (indépendant du combat)
    const ctf = Boolean(opts.ctf) && !opts.dm;
    const teamSize = opts.dm ? 0 : ctf ? 4 : opts.teams === true ? 3 : [2, 3, 4].includes(Number(opts.teams)) ? Number(opts.teams) : 0;
    const nTeams = teamSize === 2 ? 3 : 2;
    // équipe de chaque siège : choisie (entry.team) ou, par défaut, siège / taille d'équipe ; rang = ordre dans l'équipe
    const teamOfSeat = entries.map((e, seat) => (teamSize ? (Number.isInteger(e.team) && e.team >= 0 && e.team < nTeams ? e.team : Math.floor(seat / teamSize)) : seat));
    const slots = teamOfSeat.map((t, i) => teamOfSeat.slice(0, i).filter((x) => x === t).length);
    const w = {
      seed, size: C.WORLD, t: 0, islands: makeIslands(seed, ctf),
      ships: entries.map((e, seat) => S.createShip(seat, e, teamSize ? C.teamSpawn(nTeams, teamSize, teamOfSeat[seat], slots[seat]) : C.SPAWNS[seat])),
      shells: [], proj: [], strikes: [], objs: [], nextObj: 1, weather: [], nextWeatherAt: C.WEATHER.first, nextWeatherId: 1, weatherOn: opts.weather !== false, events: [], nextEvent: 1, nextShell: 1, nextProj: 1,
      winner: null, winnerTeam: null, over: false, dm: Boolean(opts.dm), ctf: null, respawns: Boolean(opts.dm) || ctf,
      matchTime: opts.dm ? C.DM_TIME : ctf ? C.CTF.time : C.MATCH_TIME, timeLeft: opts.dm ? C.DM_TIME : ctf ? C.CTF.time : C.MATCH_TIME, onRespawn: null, teams: teamSize > 0, teamSize, nTeams,
    };
    w.ships.forEach((s, i) => { s.team = teamOfSeat[i]; s.slot = slots[i]; s.home = { x: s.x, y: s.y, h: s.h }; });
    if (ctf) w.ctf = { bases: C.BASES.map((b) => ({ ...b })), flags: [0, 1].map((t) => ({ team: t, state: "home", x: C.BASES[t].x, y: C.BASES[t].y, by: null, dropAt: 0 })), score: [0, 0], toWin: C.CTF.toWin };
    const ally = (a, b) => a !== b && a.team === b.team;
    w.cursor = w.ships.map(() => 0); // dernier événement envoyé à chaque joueur

    const emit = (e) => { e.id = w.nextEvent++; e.t = w.t; w.events.push(e); return e; };

    // ----- îles : abri, ligne de vue -----
    /** Paramètre t (0..1) où le segment A→B entre dans une île, ou null. */
    function islandEntry(ax, ay, bx, by) {
      let best = null;
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
      for (const o of w.islands) {
        const fx = ax - o.x, fy = ay - o.y;
        const b = (fx * dx + fy * dy) / len2, c = (fx * fx + fy * fy - o.r * o.r) / len2, disc = b * b - c;
        if (disc < 0) continue;
        const t = -b - Math.sqrt(disc);
        if (t > 0 && t < 1 && (best === null || t < best)) best = t;
      }
      return best;
    }
    /** Les îles arrêtent la vue, le radar, le sonar et les obus : on peut s'abriter derrière. */
    const blocked = (a, b) => islandEntry(a.x, a.y, b.x, b.y) !== null;
    const nearIsland = (s) => w.islands.some((o) => U.dist(s.x, s.y, o.x, o.y) - o.r < C.COVER_NEAR);
    /** À l'abri : près d'une île et aucun ennemi proche n'a de ligne de vue sur nous. */
    function sheltered(s) {
      if (!nearIsland(s)) return false;
      for (const e of w.ships)
        if (e.alive && e.team !== s.team && U.dist(s.x, s.y, e.x, e.y) < C.COVER_ENEMY_RANGE && !blocked(e, s)) return false;
      return true;
    }

    // ----- canons -----
    function tryFire(ship) {
      const aim = ship.input.aim;
      if (!aim || !S.isSurfaced(ship)) return; // plongé : les canons sont inutilisables
      const c = ship.cfg;
      for (let i = 0; i < ship.tur.length; i++) {
        if (ship.rel[i] > 0) continue;
        const p = S.turretPos(ship, i);
        const want = Math.atan2(aim.y - p.y, aim.x - p.x);
        const angle = U.wrap(ship.h + ship.tur[i]);
        if (Math.abs(U.wrap(want - angle)) > C.TURRET_TOLERANCE) continue; // pas encore pointée
        const d = Math.min(U.dist(p.x, p.y, aim.x, aim.y), c.range);
        if (d < 50) continue;
        const a = angle + U.gauss(crand) * c.spread * (1 + C.WEATHER.stormSpread * envOf(ship).storm);
        const dd = d * (1 + U.gauss(crand) * 0.012);
        let tx = p.x + Math.cos(a) * dd, ty = p.y + Math.sin(a) * dd;
        const sx = p.x + Math.cos(angle) * 20, sy = p.y + Math.sin(angle) * 20; // bouche du canon
        const cut = islandEntry(sx, sy, tx, ty); // une île sur la trajectoire : l'obus s'y écrase (on s'abrite derrière)
        if (cut !== null) { const L = U.dist(sx, sy, tx, ty), k = Math.min(1, cut + 6 / L); tx = sx + (tx - sx) * k; ty = sy + (ty - sy) * k; }
        const flight = U.dist(sx, sy, tx, ty) / C.SHELL_SPEED;
        const shell = { id: w.nextShell++, owner: ship.id, sx, sy, tx, ty, t0: w.t, tLand: w.t + flight, dmg: c.dmg };
        w.shells.push(shell);
        ship.rel[i] = c.reload;
        ship.revealUntil = w.t + C.REVEAL_TIME; // le tir trahit la position
        emit({ type: "shot", seat: ship.id, sx, sy, tx, ty, spd: C.SHELL_SPEED, sid: shell.id, tur: i });
      }
    }


    // ----- explosions de zone (missiles et torpilles) -----
    /** Dégâts de zone : pleins dans le noyau, décroissants jusqu'à MIN_FRAC au bord du rayon. */
    function areaDamage(x, y, radius, dmg, owner, surfaceOnly) {
      for (const s of w.ships) {
        if (!s.alive || s.shieldUntil > w.t || (surfaceOnly === true && !S.isSurfaced(s)) || (surfaceOnly === "sub" && s.depth <= 0.3) || ally(s, owner)) continue; // pas de tir ami (le tireur lui-même reste exposé)
        let dEff = Infinity; // distance à la coque (et non à son centre)
        for (const c of S.hullCircles(s)) dEff = Math.min(dEff, Math.max(0, U.dist(x, y, c.x, c.y) - c.r));
        if (dEff > radius) continue;
        const core = radius * C.FULL_FRAC;
        const k = dEff <= core ? 1 : 1 - (1 - C.MIN_FRAC) * (dEff - core) / (radius - core);
        const d = Math.round(dmg * k * (0.9 + crand() * 0.2));
        s.hp -= d; s.dmgAt = w.t;
        if (s !== owner) { s.lastHit = { by: owner.id, t: w.t, x: owner.x, y: owner.y }; owner.damageDealt += d; }
        emit({ type: "hit", x: s.x, y: s.y, dmg: d, seat: s.id, by: owner.id });
        if (s.hp <= 0) {
          s.hp = 0; s.alive = false;
          if (s !== owner) owner.kills++;
          emit({ type: "sink", seat: s.id, by: owner.id, x: s.x, y: s.y, h: s.h });
        }
      }
    }

    function explode(p) {
      const owner = w.ships[p.owner];
      emit({ type: "boom", k: p.k, x: p.x, y: p.y, r: p.radius, seat: p.owner });
      hitObjs(p.x, p.y, p.radius, p.dmg, owner);
      areaDamage(p.x, p.y, p.radius, p.dmg, owner, p.k === "m" || p.k === "g"); // un missile n'atteint pas un sous-marin plongé ; une torpille (même téléguidée) si
    }

    // ----- missiles -----
    /** Cible d'un missile : navire en surface proche du point visé que le tireur voit ou a identifié (écho ≥ 2). */
    function missileLock(ship, aim) {
      const { visible, contacts } = perceive(ship);
      const known = new Set(visible.map((o) => o.id));
      for (const c of contacts) if (c.lock >= 2) known.add(c.id);
      let best = null, bd = 260;
      for (const id of known) {
        const o = w.ships[id], d = U.dist(o.x, o.y, aim.x, aim.y);
        if (o.alive && o !== ship && !ally(o, ship) && S.isSurfaced(o) && d < bd) { best = o; bd = d; }
      }
      return best;
    }

    function fireMissile(ship) {
      const M = C.MISSILE, aim = ship.input.aim;
      if (!aim || ship.ammo[0] <= 0 || ship.wrel[0] > 0 || !S.isSurfaced(ship)) return;
      if (U.dist(ship.x, ship.y, aim.x, aim.y) < 150) return;
      const h = Math.atan2(aim.y - ship.y, aim.x - ship.x);
      const lock = missileLock(ship, aim);
      const d = Math.min(U.dist(ship.x, ship.y, aim.x, aim.y), M.range);
      const p = { id: w.nextProj++, k: "m", owner: ship.id, x: ship.x + Math.cos(h) * 30, y: ship.y + Math.sin(h) * 30, h,
        speed: M.speed, vx: Math.cos(h) * M.speed, vy: Math.sin(h) * M.speed, t0: w.t, life: M.range / M.speed + 1,
        tx: ship.x + Math.cos(h) * d, ty: ship.y + Math.sin(h) * d, target: lock ? lock.id : null, dmg: M.dmg, radius: M.radius };
      w.proj.push(p);
      ship.ammo[0]--; ship.wrel[0] = M.reload;
      ship.revealUntil = w.t + C.REVEAL_TIME; // le panache du missile trahit le tireur
      emit({ type: "launch", k: "m", seat: ship.id, x: p.x, y: p.y, h, lock: Boolean(lock) });
    }

    // ----- torpilles : salve en éventail, trajectoire droite, lentes -----
    function fireTorpedo(ship) {
      const T = C.TORPEDO, aim = ship.input.aim;
      if (!aim || ship.ammo[1] <= 0 || ship.wrel[1] > 0) return;
      if (U.dist(ship.x, ship.y, aim.x, aim.y) < 80) return;
      const h0 = Math.atan2(aim.y - ship.y, aim.x - ship.x);
      for (let i = 0; i < T.count; i++) {
        const a = h0 + (i - (T.count - 1) / 2) * T.fan;
        w.proj.push({ id: w.nextProj++, k: "t", owner: ship.id, h: a, speed: T.speed,
          x: ship.x + Math.cos(a) * (ship.cfg.length / 2 + 10), y: ship.y + Math.sin(a) * (ship.cfg.length / 2 + 10),
          vx: Math.cos(a) * T.speed, vy: Math.sin(a) * T.speed, t0: w.t, life: T.range / T.speed, dmg: T.dmg, radius: T.radius });
      }
      ship.ammo[1]--; ship.wrel[1] = T.reload;
      emit({ type: "launch", k: "t", seat: ship.id, x: ship.x, y: ship.y, h: h0 });
    }

    // ----- frappe aérienne (porte-avions) : zone n'importe où, impact après STRIKE.delay s -----
    function fireStrike(ship) {
      const K = C.STRIKE, aim = ship.input.aim;
      if (!ship.cfg.carrier || !aim || ship.ammo[0] <= 0 || ship.wrel[0] > 0) return;
      const x = U.clamp(aim.x, 0, w.size), y = U.clamp(aim.y, 0, w.size);
      w.strikes.push({ owner: ship.id, x, y, radius: K.radius, dmg: K.dmg, tHit: w.t + K.delay });
      ship.ammo[0]--; ship.wrel[0] = K.reload;
      emit({ type: "strike", seat: ship.id, x, y, sx: ship.x, sy: ship.y, delay: K.delay, r: K.radius });
    }

    function updateStrikes() {
      for (let i = w.strikes.length - 1; i >= 0; i--) {
        const k = w.strikes[i];
        if (w.t < k.tHit) continue;
        w.strikes.splice(i, 1);
        emit({ type: "boom", k: "s", x: k.x, y: k.y, r: k.radius, seat: k.owner });
        areaDamage(k.x, k.y, k.radius, k.dmg, w.ships[k.owner], true); // bombes : seulement les navires en surface
      }
    }

    // ----- missile téléguidé : très rapide, dirigé en vol vers le point visé par son pilote -----
    function fireGuided(ship) {
      const sub = !ship.cfg.carrier, G = sub ? C.GUIDED_TORP : C.GUIDED, aim = ship.input.aim; // tous les navires : torpille téléguidée (tirable plongé pour le sous-marin) ; porte-avions : missile
      if (!aim || ship.ammo[2] <= 0 || ship.wrel[2] > 0) return;
      const h = Math.atan2(aim.y - ship.y, aim.x - ship.x);
      w.proj.push({ id: w.nextProj++, k: sub ? "u" : "g", owner: ship.id, x: ship.x + Math.cos(h) * (ship.cfg.length / 2 + 10), y: ship.y + Math.sin(h) * (ship.cfg.length / 2 + 10), h,
        speed: G.speed, vx: Math.cos(h) * G.speed, vy: Math.sin(h) * G.speed, t0: w.t, life: G.range / G.speed, dmg: G.dmg, radius: G.radius });
      ship.ammo[2]--; ship.wrel[2] = G.reload;
      ship.revealUntil = w.t + C.REVEAL_TIME;
      emit({ type: "launch", k: sub ? "u" : "g", seat: ship.id, x: ship.x, y: ship.y, h });
    }

    // ----- torpille anti-sous-marine : tirée dans la direction visée, puis se dirige seule vers un sous-marin -----
    function fireAsw(ship) {
      const A = C.ASW, aim = ship.input.aim;
      if (!aim || ship.ammo[3] <= 0 || ship.wrel[3] > 0) return;
      const h = Math.atan2(aim.y - ship.y, aim.x - ship.x);
      w.proj.push({ id: w.nextProj++, k: "a", owner: ship.id, x: ship.x + Math.cos(h) * (ship.cfg.length / 2 + 10), y: ship.y + Math.sin(h) * (ship.cfg.length / 2 + 10), h,
        speed: A.speed, vx: Math.cos(h) * A.speed, vy: Math.sin(h) * A.speed, t0: w.t, life: A.range / A.speed, dmg: A.dmg, radius: A.radius, lockId: null });
      ship.ammo[3]--; ship.wrel[3] = A.reload;
      emit({ type: "launch", k: "a", seat: ship.id, x: ship.x, y: ship.y, h });
    }

    /** Sous-marin ennemi le plus proche du projectile, dans la portée d'accrochage (réduite par brouillard / tempête). */
    function aswTarget(p) {
      const owner = w.ships[p.owner];
      let best = null, bd = Infinity;
      for (const s of w.ships) {
        if (!s.alive || !s.cfg.canDive || s === owner || ally(s, owner) || s.shieldUntil > w.t) continue;
        const d = U.dist(p.x, p.y, s.x, s.y);
        if (d < Math.min(bd, C.ASW.lock * wxMul(owner, s).sonar)) { best = s; bd = d; }
      }
      return best;
    }

    const fireSelected = (ship) => {
      const k = ship.input.wpn;
      if (k === 4) return fireAsw(ship);
      return k === 3 ? fireGuided(ship) : k === 1 ? (ship.cfg.carrier ? fireStrike(ship) : fireMissile(ship)) : k === 2 ? fireTorpedo(ship) : tryFire(ship);
    };

    /** Avance missiles et torpilles ; détonation au contact, sur une île ou en fin de course. */
    function updateProjectiles(dt) {
      for (let i = w.proj.length - 1; i >= 0; i--) {
        const p = w.proj[i], torp = p.k === "t" || p.k === "u" || p.k === "a", missile = !torp, guided = p.k === "g" || p.k === "u", GP = p.k === "u" ? C.GUIDED_TORP : C.GUIDED;
        if (guided) { // le pilote dirige : le missile tourne vers son curseur (tout droit si le pilote est coulé ou ne vise plus)
          const owner = w.ships[p.owner], aim = owner.alive ? owner.input.aim : null;
          if (aim) p.h += U.clamp(U.wrap(Math.atan2(aim.y - p.y, aim.x - p.x) - p.h), -GP.turnRate * dt, GP.turnRate * dt);
          p.vx = Math.cos(p.h) * p.speed; p.vy = Math.sin(p.h) * p.speed;
        } else if (p.k === "a") { // anti-sous-marin : accroche et poursuit le sous-marin ennemi le plus proche, sinon va droit
          const tg = aswTarget(p);
          if (tg) { p.lockId = tg.id; p.h += U.clamp(U.wrap(Math.atan2(tg.y - p.y, tg.x - p.x) - p.h), -C.ASW.turnRate * dt, C.ASW.turnRate * dt); } else p.lockId = null;
          p.vx = Math.cos(p.h) * p.speed; p.vy = Math.sin(p.h) * p.speed;
        } else if (missile) {
          const tgt = p.target != null ? w.ships[p.target] : null;
          if (tgt && !(tgt.alive && S.isSurfaced(tgt))) p.target = null; // cible coulée ou plongée : le missile perd son verrouillage
          const gx = p.target != null ? tgt.x : p.tx, gy = p.target != null ? tgt.y : p.ty;
          if (p.target == null && U.dist(p.x, p.y, p.tx, p.ty) < 25) { explode(p); w.proj.splice(i, 1); continue; } // explosion en l'air au point visé
          p.h += U.clamp(U.wrap(Math.atan2(gy - p.y, gx - p.x) - p.h), -C.MISSILE.turnRate * dt, C.MISSILE.turnRate * dt);
          p.vx = Math.cos(p.h) * p.speed; p.vy = Math.sin(p.h) * p.speed;
        }
        p.x += p.vx * dt; p.y += p.vy * dt;
        let boom = w.islands.some((o) => U.dist(p.x, p.y, o.x, o.y) < o.r);
        if (!boom) for (const s of w.ships) {
          if (!s.alive || s.id === p.owner || ally(s, w.ships[p.owner])) continue; // ni soi-même (la zone, si) ni un allié
          if (missile && !S.isSurfaced(s)) continue;
          if (p.k === "a" && !s.cfg.canDive) continue; // ne touche que les sous-marins
          if (S.hullContains(s, p.x, p.y, p.k === "g" ? 32 : p.k === "u" ? 26 : p.k === "a" ? 24 : missile ? 22 : 6)) { boom = true; break; } // (pas de 30 u à 900 u/s : marge pour ne pas traverser une coque)
        }
        if (boom) { explode(p); w.proj.splice(i, 1); }
        else if (w.t - p.t0 >= p.life) { if (missile) explode(p); w.proj.splice(i, 1); } // la torpille finit sa course sans exploser
      }
    }

    // ----- impact d'un obus -----
    function land(shell) {
      const owner = w.ships[shell.owner];
      const onIsland = w.islands.some((o) => U.dist(shell.tx, shell.ty, o.x, o.y) < o.r);
      let hit = null;
      if (!onIsland)
        for (const s of w.ships) if (s.alive && s.shieldUntil <= w.t && s !== owner && !ally(s, owner) && S.isSurfaced(s) && S.hullContains(s, shell.tx, shell.ty)) { hit = s; break; }
      if (!hit) return emit({ type: "splash", x: shell.tx, y: shell.ty, land: onIsland });
      const dmg = Math.round(shell.dmg * (0.85 + crand() * 0.3));
      hit.hp -= dmg; hit.dmgAt = w.t;
      hit.lastHit = { by: owner.id, t: w.t, x: owner.x, y: owner.y };
      owner.damageDealt += dmg;
      emit({ type: "hit", x: shell.tx, y: shell.ty, dmg, seat: hit.id, by: owner.id });
      if (hit.hp <= 0) {
        hit.hp = 0; hit.alive = false; owner.kills++;
        emit({ type: "sink", seat: hit.id, by: owner.id, x: hit.x, y: hit.y, h: hit.h });
      }
    }

    // ----- collisions entre navires : poussée douce, sans dégâts -----
    function shipCollisions() {
      const alive = w.ships.filter((s) => s.alive);
      for (let i = 0; i < alive.length; i++) for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i], b = alive[j];
        if (U.dist(a.x, a.y, b.x, b.y) > (a.cfg.length + b.cfg.length) / 2) continue;
        for (const ca of S.hullCircles(a)) for (const cb of S.hullCircles(b)) {
          const dx = cb.x - ca.x, dy = cb.y - ca.y, d = Math.hypot(dx, dy), min = ca.r + cb.r;
          if (d >= min || d < 1e-6) continue;
          const push = (min - d) / 2 / d;
          a.x -= dx * push; a.y -= dy * push; b.x += dx * push; b.y += dy * push;
          a.vx *= 0.995; a.vy *= 0.995; b.vx *= 0.995; b.vy *= 0.995;
        }
      }
    }

    // ----- radar -----
    /** Portée à laquelle `ship` détecte `other` (la furtivité réduit la portée). */
    const envOf = (ship) => S.envAt(w.weather, ship.x, ship.y, w.t);
    /** Multiplicateurs météo entre un observateur et sa cible : la plus mauvaise des deux positions compte. */
    function wxMul(ship, other) {
      if (!w.weather.length) return { vis: 1, radar: 1, sonar: 1 };
      const a = envOf(ship), b = other ? envOf(other) : a;
      const fog = Math.max(a.fog, b.fog), storm = Math.max(a.storm, b.storm), W = C.WEATHER;
      return {
        vis: (1 - W.fogVisual * fog) * (1 - 0.3 * storm),
        radar: 1 - W.stormSensor * storm,
        sonar: (1 - W.stormSensor * storm) * (1 - W.fogSensor * fog),
      };
    }
    const radarRange = (ship, other) => ship.cfg.radar * other.cfg.stealthRadar * wxMul(ship, other).radar;
    const visualRange = (other, ship) => C.VISUAL_RANGE * other.cfg.stealthVisual * (ship ? wxMul(ship, other).vis : 1);

    /**
     * Balayage : le faisceau tourne ; chaque cible dans sa portée est « pingée » à
     * l'instant où il la croise. Les pings successifs affinent l'écho :
     *   lock 1 = écho brut (position seule), 2 = identifié (classe, cap, vitesse),
     *   3 = suivi fiable. Sans nouveau ping pendant CONTACT_LIFE s, l'écho s'efface.
     */
    function updateRadar(ship, dt) {
      const r = ship.radar;
      const prev = r.a;
      const step = (U.TAU / C.RADAR_PERIOD) * dt;
      r.a = U.wrap(r.a + step);
      for (const o of w.ships) {
        if (o === ship || !o.alive || ally(ship, o) || blocked(ship, o)) continue; // alliés vus autrement ; les îles font de l'ombre
        const d = U.dist(ship.x, ship.y, o.x, o.y);
        // Radar : coupé en plongée, aveugle aux navires plongés. Sonar : voit tout le monde, moins loin.
        const radarOk = !S.isHidden(ship) && !S.isHidden(o);
        if (d > Math.max(radarOk ? radarRange(ship, o) : 0, ship.cfg.sonar * o.cfg.stealthRadar * wxMul(ship, o).sonar)) continue;
        // Secteur balayé pendant ce pas, semi-ouvert (prev, a] : une cible exactement sur
        // la limite n'est comptée qu'une fois.
        const offset = positiveAngle(Math.atan2(o.y - ship.y, o.x - ship.x) - prev);
        if (offset === 0 || offset > step) continue;
        const old = r.contacts.get(o.id);
        const fresh = old && w.t - old.t < C.CONTACT_LIFE;
        const c = { id: o.id, x: o.x, y: o.y, t: w.t, lock: Math.min(3, (fresh ? old.lock : 0) + 1), vx: 0, vy: 0 };
        if (fresh && w.t - old.t > 0.2) { c.vx = (o.x - old.x) / (w.t - old.t); c.vy = (o.y - old.y) / (w.t - old.t); }
        r.contacts.set(o.id, c);
      }
      for (const [id, c] of r.contacts) if (w.t - c.t > C.CONTACT_LIFE || !w.ships[id].alive) r.contacts.delete(id);
    }

    /** Vue propre d'un navire : à l'œil (ligne de vue libre) + ses échos radar. */
    function perceiveSolo(ship) {
      const visible = [], contacts = [];
      for (const o of w.ships) {
        if (o === ship || !o.alive || ally(ship, o)) continue;
        const d = U.dist(ship.x, ship.y, o.x, o.y), hidden = S.isHidden(o);
        if (w.ctf && o.flag != null) { visible.push(o); continue; } // le porteur du drapeau est visible de tous, partout
        if (ship.cfg.carrier && !hidden) { visible.push(o); continue; } // porte-avions : ses avions et satellites voient toute la carte (pas les plongés)
        if (d <= (hidden ? C.SUB_VISUAL * wxMul(ship, o).vis : visualRange(o, ship)) || (!hidden && o.revealUntil > w.t && d <= C.REVEAL_RANGE))
          if (!blocked(ship, o)) visible.push(o);
      }
      const have = new Set(visible.map((o) => o.id));
      for (const r of w.objs) { // radars portatifs : voient les navires de surface ennemis à portée
        if (r.k !== "rd" || r.owner !== ship.id) continue;
        for (const o of w.ships) if (o.alive && !have.has(o.id) && !ally(ship, o) && !S.isHidden(o) && U.dist(r.x, r.y, o.x, o.y) <= C.DEPLOY.radar.range * o.cfg.stealthRadar * wxMul(ship, o).radar) { visible.push(o); have.add(o.id); }
      }
      for (const c of ship.radar.contacts.values()) contacts.push({ ...c, age: w.t - c.t });
      return { visible, contacts };
    }

    /**
     * Ce que `ship` perçoit. En équipe, la vision est PARTAGÉE : les alliés sont toujours
     * visibles et chacun profite de la vue et des échos radar de l'autre (le plus récent gagne).
     */
    function perceive(ship) {
      const mine = perceiveSolo(ship);
      if (!w.teams) return mine;
      const visible = new Map(mine.visible.map((o) => [o.id, o])), contacts = new Map(mine.contacts.map((c) => [c.id, c]));
      for (const a of w.ships) {
        if (!ally(ship, a) || !a.alive) continue;
        visible.set(a.id, a);
        const theirs = perceiveSolo(a);
        for (const o of theirs.visible) visible.set(o.id, o);
        for (const c of theirs.contacts) if (!contacts.has(c.id) || contacts.get(c.id).age > c.age) contacts.set(c.id, c);
      }
      for (const id of visible.keys()) contacts.delete(id); // inutile d'afficher un écho d'un navire déjà visible
      return { visible: [...visible.values()], contacts: [...contacts.values()] };
    }

    // ----- deathmatch : réapparition et fin de partie -----
    /** Le départ le plus éloigné des navires à flot (un peu de hasard pour varier). */
    function spawnPoint(seat) {
      if (w.teams) return w.ships[seat].home; // en équipe : on réapparaît dans son camp
      const others = w.ships.filter((s) => s.alive && s.id !== seat);
      let best = C.SPAWNS[0], bs = -1;
      for (const p of C.SPAWNS) {
        const d = others.length ? Math.min(...others.map((o) => U.dist(p.x, p.y, o.x, o.y))) : 1e9;
        const score = d + crand() * 300;
        if (score > bs) { bs = score; best = p; }
      }
      return best;
    }

    /** Choix du prochain navire d'un joueur coulé (valable jusqu'à la réapparition). */
    function setRespawnClass(seat, cls) {
      const s = w.ships[seat];
      if (!w.respawns || !s || s.alive || !Object.hasOwn(C.CLASSES, cls)) return false;
      s.nextCls = cls; return true;
    }

    function respawn(seat) {
      const old = w.ships[seat], ids = Object.keys(C.CLASSES);
      const cls = old.bot ? ids[Math.floor(crand() * ids.length)] : Object.hasOwn(C.CLASSES, old.nextCls) ? old.nextCls : old.clsId;
      const s = S.createShip(seat, { name: old.name, cls, bot: old.bot }, spawnPoint(seat));
      Object.assign(s, { kills: old.kills, deaths: old.deaths, damageDealt: old.damageDealt, team: old.team, slot: old.slot, home: old.home, caps: old.caps || 0, shieldUntil: w.t + C.SPAWN_SHIELD });
      w.ships[seat] = s;
      emit({ type: "spawn", seat, x: s.x, y: s.y });
      if (w.onRespawn) w.onRespawn(seat);
    }

    function updateRespawns() {
      for (let i = 0; i < w.ships.length; i++) {
        const s = w.ships[i];
        if (s.alive) continue;
        if (s.respawnAt == null) { s.deaths++; s.respawnAt = w.t + C.DM_RESPAWN; if (s.nextCls == null) s.nextCls = s.clsId; }
        else if (w.t >= s.respawnAt) respawn(i);
      }
    }

    /** Fin : DM_KILLS victimes atteintes, ou temps écoulé (le plus de victimes, puis le moins de morts). */
    function checkDeathmatch() {
      const top = [...w.ships].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.damageDealt - a.damageDealt)[0];
      if (top.kills < C.DM_KILLS && w.timeLeft > 0) return;
      w.over = true; w.winner = top.kills > 0 ? top.id : null; w.winnerTeam = w.winner == null ? null : top.team;
    }

    // ----- capture du drapeau -----
    const flagOf = (team) => w.ctf.flags[team];
    const baseOf = (team) => w.ctf.bases[team];
    const inOwnBase = (s) => Boolean(w.ctf) && U.dist(s.x, s.y, baseOf(s.team).x, baseOf(s.team).y) < baseOf(s.team).r;
    function flagReturn(f, by) { f.state = "home"; f.by = null; f.x = baseOf(f.team).x; f.y = baseOf(f.team).y; emit({ type: "flag", what: "return", team: f.team, by, x: f.x, y: f.y }); }
    function updateCtf() {
      const F = C.CTF;
      for (const f of w.ctf.flags) {
        if (f.state === "carried") {
          const c = w.ships[f.by];
          if (c && c.alive && c.flag === f.team) { f.x = c.x; f.y = c.y; c.revealUntil = Math.max(c.revealUntil, w.t + 0.6); continue; } // le porteur est repérable
          if (c) { c.flag = null; f.x = c.x; f.y = c.y; }
          f.state = "dropped"; f.dropAt = w.t; emit({ type: "flag", what: "drop", team: f.team, by: f.by, x: f.x, y: f.y }); // porteur coulé : drapeau lâché sur place
          f.by = null;
        }
        for (const s of w.ships) {
          if (!s.alive || !S.isSurfaced(s) || U.dist(s.x, s.y, f.x, f.y) > F.pick) continue;
          if (s.team !== f.team) { // ennemi : prise du drapeau (un seul à la fois)
            if (s.flag != null) continue;
            f.state = "carried"; f.by = s.id; s.flag = f.team;
            emit({ type: "flag", what: "pickup", team: f.team, by: s.id, x: f.x, y: f.y });
            break;
          }
          if (f.state === "dropped") { flagReturn(f, s.id); break; } // un allié le touche : retour immédiat
        }
        if (f.state === "dropped" && w.t - f.dropAt > F.returnTime) flagReturn(f, null);
      }
      for (const s of w.ships) { // dépôt : porteur dans sa base, son propre drapeau au chaud
        if (!s.alive || s.flag == null) continue;
        const b = baseOf(s.team);
        if (U.dist(s.x, s.y, b.x, b.y) > F.capture || flagOf(s.team).state !== "home") continue;
        const f = flagOf(s.flag); s.flag = null; w.ctf.score[s.team]++; s.caps = (s.caps || 0) + 1;
        emit({ type: "flag", what: "capture", team: s.team, by: s.id, x: b.x, y: b.y });
        f.state = "home"; f.by = null; f.x = baseOf(f.team).x; f.y = baseOf(f.team).y; // le drapeau capturé retourne chez son équipe
      }
      const sc = w.ctf.score;
      if (sc[0] >= w.ctf.toWin || sc[1] >= w.ctf.toWin || w.timeLeft <= 0) {
        w.over = true;
        w.winnerTeam = sc[0] === sc[1] ? null : sc[0] > sc[1] ? 0 : 1;
        const mates = w.winnerTeam == null ? [] : w.ships.filter((s) => s.team === w.winnerTeam);
        w.winner = mates.length ? mates.reduce((a, b) => ((b.caps || 0) * 1000 + b.kills > (a.caps || 0) * 1000 + a.kills ? b : a)).id : null;
      }
    }

    /** Coque à 100 % après avoir été touchée : munitions spéciales (missiles, torpilles, frappes, téléguidés) au maximum. */
    function resupply(s) {
      s.hurt = false;
      s.dep = s.cfg.deploy.slice();
      const full = [s.cfg.carrier ? s.cfg.strikes : s.cfg.missiles, s.cfg.torpedoes, s.cfg.guided, s.cfg.asw];
      if (s.ammo.every((n, i) => n >= full[i]) && !s.cfg.deploy.some((n) => n > 0)) return;
      s.ammo = full.slice();
      emit({ type: "resupply", seat: s.id });
    }

    // ----- équipements déposables : mines, radar portatif, tourelle -----
    const OBJ_KINDS = ["ms", "ma", "rd", "tu"]; // mine de surface, mine anti-sous-marine, radar, tourelle
    function deploy(ship, k) {
      const D = C.DEPLOY;
      if (!ship.alive || !Number.isInteger(k) || k < 0 || k > 3 || ship.dep[k] <= 0 || ship.drel > 0) return false; // les sous-marins peuvent aussi déposer en plongée
      const kind = OBJ_KINDS[k], P = [D.mineS, D.mineA, D.radar, D.turret][k];
      const mine = w.objs.filter((o) => o.owner === ship.id && o.k === kind);
      if (mine.length >= D.max) w.objs.splice(w.objs.indexOf(mine[0]), 1); // le plus ancien disparaît
      const off = ship.cfg.length / 2 + 14;
      w.objs.push({ id: w.nextObj++, k: kind, owner: ship.id, x: ship.x - Math.cos(ship.h) * off, y: ship.y - Math.sin(ship.h) * off, t0: w.t, life: P.life, hp: P.hp || 1, armAt: w.t + (P.arm || 0), rel: 0.5 });
      ship.dep[k]--; ship.drel = D.reload;
      emit({ type: "deploy", seat: ship.id, k: kind, x: ship.x, y: ship.y });
      return true;
    }
    /** Tout ce qui explose (obus, missiles, mines) abîme aussi les radars et tourelles ennemis dans le rayon. */
    function hitObjs(x, y, radius, dmg, owner) {
      for (const o of w.objs) {
        if ((o.k !== "rd" && o.k !== "tu") || ally(w.ships[o.owner], owner)) continue;
        if (U.dist(x, y, o.x, o.y) <= radius) o.hp -= dmg;
      }
    }
    const objEnemy = (o, s) => !ally(s, w.ships[o.owner]) && s.id !== o.owner;
    function updateObjs(dt) {
      const D = C.DEPLOY;
      for (let i = w.objs.length - 1; i >= 0; i--) {
        const o = w.objs[i], owner = w.ships[o.owner];
        if (w.t - o.t0 > o.life || o.hp <= 0) {
          if (o.hp <= 0) emit({ type: "boom", k: "mn", x: o.x, y: o.y, r: 60, seat: o.owner });
          w.objs.splice(i, 1); continue;
        }
        if (o.k === "ms" || o.k === "ma") {
          if (w.t < o.armAt) continue;
          const P = o.k === "ms" ? D.mineS : D.mineA;
          const hit = w.ships.find((s) => s.alive && s.shieldUntil <= w.t && objEnemy(o, s) && (o.k === "ms" ? S.isSurfaced(s) : s.depth > 0.3)
            && S.hullCircles(s).some((c) => U.dist(o.x, o.y, c.x, c.y) - c.r < P.trigger));
          if (hit) {
            w.objs.splice(i, 1);
            emit({ type: "boom", k: "mn", x: o.x, y: o.y, r: P.radius, seat: o.owner });
            areaDamage(o.x, o.y, P.radius, P.dmg, owner, o.k === "ms" ? true : "sub");
            hitObjs(o.x, o.y, P.radius, P.dmg, owner);
          }
        } else if (o.k === "tu") {
          o.rel -= dt;
          if (o.rel > 0) continue;
          const P = D.turret; let best = null, bd = P.range;
          for (const s of w.ships) {
            if (!s.alive || !objEnemy(o, s) || S.isHidden(s) || s.shieldUntil > w.t) continue;
            const d = U.dist(o.x, o.y, s.x, s.y);
            if (d < bd) { best = s; bd = d; }
          }
          if (!best) continue;
          const flight = bd / C.SHELL_SPEED, a0 = Math.atan2(best.y - o.y, best.x - o.x);
          const a = a0 + U.gauss(crand) * P.spread * (1 + C.WEATHER.stormSpread * envOf(owner).storm), dd = bd * (1 + U.gauss(crand) * 0.012);
          const tx = o.x + best.vx * flight * 0.9 + Math.cos(a) * dd, ty = o.y + best.vy * flight * 0.9 + Math.sin(a) * dd; // tir à l'avance sur la route de la cible
          const sx = o.x, sy = o.y, fl = U.dist(sx, sy, tx, ty) / C.SHELL_SPEED;
          const shell = { id: w.nextShell++, owner: o.owner, sx, sy, tx, ty, t0: w.t, tLand: w.t + fl, dmg: P.dmg };
          w.shells.push(shell); o.rel = P.reload;
          emit({ type: "tshot", oid: o.id, seat: o.owner, sx, sy, tx, ty, spd: C.SHELL_SPEED, sid: shell.id });
        }
      }
    }

    // ----- météo : brouillards et tempêtes qui dérivent -----
    function updateWeather() {
      const W = C.WEATHER;
      w.weather = w.weather.filter((e) => w.t - e.t0 < e.life);
      if (!w.weatherOn || w.t < w.nextWeatherAt) return;
      w.nextWeatherAt = w.t + W.every + (wrand() * 2 - 1) * W.jitter;
      if (w.weather.length >= W.max) return;
      const storm = wrand() < 0.45, rr = storm ? W.stormR : W.fogR;
      const r = rr[0] + wrand() * (rr[1] - rr[0]);
      const a = wrand() * U.TAU, sp = W.drift[0] + wrand() * (W.drift[1] - W.drift[0]);
      const e = {
        id: w.nextWeatherId++, k: storm ? "storm" : "fog", r: Math.round(r),
        x: Math.round(600 + wrand() * (w.size - 1200)), y: Math.round(600 + wrand() * (w.size - 1200)),
        vx: Math.round(Math.cos(a) * sp * 10) / 10, vy: Math.round(Math.sin(a) * sp * 10) / 10,
        t0: Math.round(w.t * 100) / 100, life: Math.round(W.life[0] + wrand() * (W.life[1] - W.life[0])),
        wind: Math.round(wrand() * U.TAU * 100) / 100,
      };
      w.weather.push(e);
      emit({ type: "weather", k: e.k, x: e.x, y: e.y });
    }

    /** Choc contre une île : dégâts selon la vitesse d'impact (hôte seul), sans crédit de victoire. */
    function crashDamage(s) {
      const K = C.CRASH, v = s.impact || 0;
      if (v <= K.threshold || s.shieldUntil > w.t || w.t - (s.crashAt ?? -9) < K.cooldown) return;
      s.crashAt = w.t;
      const d = Math.round((v - K.threshold) * K.factor);
      s.hp -= d; s.dmgAt = w.t;
      emit({ type: "crash", seat: s.id, x: s.x, y: s.y, v: Math.round(v), dmg: d });
      if (s.hp <= 0) {
        s.hp = 0; s.alive = false;
        const lh = s.lastHit && w.t - s.lastHit.t < 10 ? w.ships[s.lastHit.by] : null; // achevé par un ennemi récent : il garde le crédit
        if (lh && lh !== s) lh.kills++;
        emit({ type: "sink", seat: s.id, by: lh ? lh.id : s.id, x: s.x, y: s.y, h: s.h });
      }
    }

    // ----- pas de simulation -----
    function step(dt = DT) {
      if (w.over) return;
      w.t += dt;
      updateWeather();
      for (const s of w.ships) {
        if (!s.alive) continue;
        S.stepShip(s, s.input, dt, w, { list: w.weather, t: w.t });
        crashDamage(s);
        if (!s.alive) continue;
        S.stepTurrets(s, s.input.aim, dt);
        for (let j = 0; j < 4; j++) s.wrel[j] = Math.max(0, s.wrel[j] - dt);
        s.drel = Math.max(0, s.drel - dt);
        if (s.input.fire) fireSelected(s);
      }
      shipCollisions();
      for (const s of w.ships) if (s.alive) updateRadar(s, dt);
      updateProjectiles(dt);
      updateStrikes();
      updateObjs(dt);
      for (const s of w.ships) { // réparation : après REGEN_DELAY sans dégâts, bien plus vite à l'abri d'une île
        s.regen = 0;
        if (s.alive && s.hp < s.cfg.hp) s.hurt = true;
        if (!s.alive || s.hp >= s.cfg.hp || w.t - s.dmgAt < C.REGEN_DELAY) continue;
        s.regen = sheltered(s) || inOwnBase(s) ? 2 : 1; // abri d'une île ou base amie
        s.hp = Math.min(s.cfg.hp, s.hp + s.cfg.hp * (s.regen === 2 ? C.REGEN_COVER : C.REGEN) * (S.isHidden(s) ? C.SUB_REGEN_MUL : 1) * dt); // en plongée : réparation bien plus lente
        if (s.hp >= s.cfg.hp && s.hurt) resupply(s); // coque entièrement réparée : les soutes sont remplies
      }
      for (let i = w.shells.length - 1; i >= 0; i--)
        if (w.t >= w.shells[i].tLand) land(w.shells.splice(i, 1)[0]);
      w.events = w.events.filter((e) => w.t - e.t < 8);
      w.timeLeft = Math.max(0, w.matchTime - w.t);

      if (w.dm) { updateRespawns(); checkDeathmatch(); return; }
      if (w.ctf) { updateRespawns(); updateCtf(); return; }
      const alive = w.ships.filter((s) => s.alive);
      const teamsAlive = new Set(alive.map((s) => s.team));
      if (teamsAlive.size <= 1) { // une seule équipe (ou un seul joueur) à flot
        w.over = true; w.winnerTeam = alive.length ? alive[0].team : null; w.winner = alive.length ? alive[0].id : null;
      } else if (w.timeLeft <= 0) { // temps écoulé : l'équipe qui garde le plus de coque gagne
        const frac = (t) => w.ships.filter((s) => s.team === t).reduce((a, s) => a + s.hp, 0) / w.ships.filter((s) => s.team === t).reduce((a, s) => a + s.cfg.hp, 0);
        const best = [...teamsAlive].reduce((a, b) => (frac(b) > frac(a) ? b : a));
        w.over = true; w.winnerTeam = best;
        w.winner = alive.filter((s) => s.team === best).reduce((a, b) => (b.hp > a.hp ? b : a)).id;
      }
    }

    const round = (v) => Math.round(v * 10) / 10;
    const pack = (s, self) => {
      const o = {
        id: s.id, x: round(s.x), y: round(s.y), h: Math.round(s.h * 1000) / 1000,
        vx: round(s.vx), vy: round(s.vy), w: Math.round(s.w * 1000) / 1000,
        hp: Math.round(s.hp), alive: s.alive, sh: s.shieldUntil > w.t ? 1 : 0, tur: s.tur.map((a) => Math.round(a * 1000) / 1000), depth: Math.round(s.depth * 100) / 100,
      };
      if (self) { o.flag = s.flag; o.dep = s.dep; o.drel = Math.round(s.drel * 10) / 10; o.cls = s.clsId; o.respawn = s.alive || s.respawnAt == null ? 0 : Math.max(0, Math.round((s.respawnAt - w.t) * 10) / 10); o.next = s.nextCls; o.thr = Math.round(s.thr * 1000) / 1000; o.rud = Math.round(s.rud * 1000) / 1000; o.rel = s.rel.map((r) => Math.round(r * 100) / 100); o.regen = s.regen; o.ammo = s.ammo.slice(); o.wrel = s.wrel.map((r) => Math.round(r * 10) / 10); }
      return o;
    };

    /** Instantané pour un joueur : uniquement ce qu'il a le droit de voir. */
    function snapshot(seat) {
      const me = w.ships[seat];
      const { visible, contacts } = perceive(me);
      const near = (e) => {
        const x = e.x ?? e.tx, y = e.y ?? e.ty;
        return U.dist(me.x, me.y, x, y) < 2000 || U.dist(me.x, me.y, e.sx ?? x, e.sy ?? y) < 2000;
      };
      const events = w.events.filter((e) => e.id > w.cursor[seat] && (e.type === "sink" || e.type === "flag" || e.seat === seat || near(e)));
      w.cursor[seat] = w.nextEvent - 1;
      return {
        type: "snap", t: Math.round(w.t * 1000) / 1000, you: seat,
        self: pack(me, true), ships: visible.map((s) => pack(s, false)),
        radar: { a: Math.round(me.radar.a * 1000) / 1000, contacts: contacts.map((c) => ({
          id: c.id, x: Math.round(c.x), y: Math.round(c.y), lock: c.lock, age: Math.round(c.age * 10) / 10,
          ...(c.lock >= 2 ? { vx: round(c.vx), vy: round(c.vy), cls: w.ships[c.id].clsId } : {}),
        })) },
        proj: w.proj.filter((p) => p.owner === seat || U.dist(me.x, me.y, p.x, p.y) < 1400)
          .map((p) => ({ id: p.id, k: p.k, own: p.owner === seat, x: round(p.x), y: round(p.y), vx: round(p.vx), vy: round(p.vy), h: Math.round(p.h * 100) / 100, lk: p.lockId != null ? 1 : 0 })),
        objs: w.objs.filter((o) => {
          const P = C.DEPLOY[{ ms: "mineS", ma: "mineA", rd: "radar", tu: "turret" }[o.k]];
          return ally(me, w.ships[o.owner]) || o.owner === seat || U.dist(me.x, me.y, o.x, o.y) < P.seen; // les ennemis ne les voient que de près
        }).map((o) => ({ id: o.id, k: o.k, own: o.owner === seat, team: w.ships[o.owner].team, x: Math.round(o.x), y: Math.round(o.y), arm: o.armAt <= w.t ? 1 : 0, hp: o.hp > 0 ? Math.round(o.hp) : 0, age: Math.round((w.t - o.t0) * 10) / 10 })),
        events, weather: w.weather,
        board: w.ships.map((s) => ({ name: s.name, cls: s.clsId, alive: s.alive, hp: Math.round(s.hp), kills: s.kills, deaths: s.deaths, team: s.team, caps: s.caps || 0, flag: s.flag })),
        winner: w.winner, winnerTeam: w.winnerTeam, over: w.over, timeLeft: Math.round(w.timeLeft), dm: w.dm,
        ctf: w.ctf ? { score: w.ctf.score, flags: w.ctf.flags.map((f) => ({ team: f.team, state: f.state, x: Math.round(f.x), y: Math.round(f.y), by: f.by })) } : null,
      };
    }

    Object.assign(w, { deploy, step, fireStrike, setRespawnClass, areaDamage, snapshot, perceive, radarRange, visualRange, emit });
    return w;
  }

  BN.createWorld = createWorld;
  BN.World = { makeIslands, DT };
})((globalThis.BN = globalThis.BN || {}));
