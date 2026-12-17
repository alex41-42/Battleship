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
  function makeIslands(seed) {
    const rand = U.mulberry32(seed);
    const out = [];
    for (let attempt = 0; attempt < 800 && out.length < C.ISLANDS; attempt++) {
      const r = 90 + rand() * 170;
      const x = 450 + rand() * (C.WORLD - 900), y = 450 + rand() * (C.WORLD - 900);
      if (C.SPAWNS.some((p) => U.dist(x, y, p.x, p.y) < 800 + r)) continue;
      if (out.some((o) => U.dist(x, y, o.x, o.y) < o.r + r + 260)) continue;
      out.push({ x, y, r, seed: Math.floor(rand() * 1e9) });
    }
    return out;
  }

  /** @param {{name, cls, bot}[]} entries  un par siège */
  function createWorld(entries, seed = 1) {
    const crand = U.mulberry32(seed + 7919); // hasard du combat, reproductible
    const w = {
      seed, size: C.WORLD, t: 0, islands: makeIslands(seed),
      ships: entries.map((e, seat) => S.createShip(seat, e, C.SPAWNS[seat])),
      shells: [], events: [], nextEvent: 1, nextShell: 1,
      winner: null, over: false, timeLeft: C.MATCH_TIME,
    };
    w.cursor = w.ships.map(() => 0); // dernier événement envoyé à chaque joueur

    const emit = (e) => { e.id = w.nextEvent++; e.t = w.t; w.events.push(e); return e; };

    // ----- tir -----
    function tryFire(ship) {
      const aim = ship.input.aim;
      if (!aim) return;
      const c = ship.cfg;
      for (let i = 0; i < ship.tur.length; i++) {
        if (ship.rel[i] > 0) continue;
        const p = S.turretPos(ship, i);
        const want = Math.atan2(aim.y - p.y, aim.x - p.x);
        const angle = U.wrap(ship.h + ship.tur[i]);
        if (Math.abs(U.wrap(want - angle)) > C.TURRET_TOLERANCE) continue; // pas encore pointée
        const d = Math.min(U.dist(p.x, p.y, aim.x, aim.y), c.range);
        if (d < 50) continue;
        const a = angle + U.gauss(crand) * c.spread;
        const dd = d * (1 + U.gauss(crand) * 0.012);
        const tx = p.x + Math.cos(a) * dd, ty = p.y + Math.sin(a) * dd;
        const sx = p.x + Math.cos(angle) * 20, sy = p.y + Math.sin(angle) * 20; // bouche du canon
        const flight = U.dist(sx, sy, tx, ty) / C.SHELL_SPEED;
        const shell = { id: w.nextShell++, owner: ship.id, sx, sy, tx, ty, t0: w.t, tLand: w.t + flight, dmg: c.dmg };
        w.shells.push(shell);
        ship.rel[i] = c.reload;
        ship.revealUntil = w.t + C.REVEAL_TIME; // le tir trahit la position
        emit({ type: "shot", seat: ship.id, sx, sy, tx, ty, spd: C.SHELL_SPEED, sid: shell.id, tur: i });
      }
    }

    // ----- impact d'un obus -----
    function land(shell) {
      const owner = w.ships[shell.owner];
      const onIsland = w.islands.some((o) => U.dist(shell.tx, shell.ty, o.x, o.y) < o.r);
      let hit = null;
      if (!onIsland)
        for (const s of w.ships) if (s.alive && s !== owner && S.hullContains(s, shell.tx, shell.ty)) { hit = s; break; }
      if (!hit) return emit({ type: "splash", x: shell.tx, y: shell.ty, land: onIsland });
      const dmg = Math.round(shell.dmg * (0.85 + crand() * 0.3));
      hit.hp -= dmg;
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
    const radarRange = (ship, other) => ship.cfg.radar * other.cfg.stealthRadar;
    const visualRange = (other) => C.VISUAL_RANGE * other.cfg.stealthVisual;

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
        if (o === ship || !o.alive) continue;
        const d = U.dist(ship.x, ship.y, o.x, o.y);
        if (d > radarRange(ship, o)) continue;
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

    /** Ce que `ship` perçoit : navires visibles directement + échos radar. */
    function perceive(ship) {
      const visible = [], contacts = [];
      for (const o of w.ships) {
        if (o === ship || !o.alive) continue;
        const d = U.dist(ship.x, ship.y, o.x, o.y);
        if (d <= visualRange(o) || (o.revealUntil > w.t && d <= C.REVEAL_RANGE)) visible.push(o);
      }
      for (const c of ship.radar.contacts.values()) contacts.push({ ...c, age: w.t - c.t });
      return { visible, contacts };
    }

    // ----- pas de simulation -----
    function step(dt = DT) {
      if (w.over) return;
      w.t += dt;
      for (const s of w.ships) {
        if (!s.alive) continue;
        S.stepShip(s, s.input, dt, w);
        S.stepTurrets(s, s.input.aim, dt);
        if (s.input.fire) tryFire(s);
      }
      shipCollisions();
      for (const s of w.ships) if (s.alive) updateRadar(s, dt);
      for (let i = w.shells.length - 1; i >= 0; i--)
        if (w.t >= w.shells[i].tLand) land(w.shells.splice(i, 1)[0]);
      w.events = w.events.filter((e) => w.t - e.t < 8);
      w.timeLeft = Math.max(0, C.MATCH_TIME - w.t);

      const alive = w.ships.filter((s) => s.alive);
      if (alive.length <= 1) { w.over = true; w.winner = alive.length ? alive[0].id : null; }
      else if (w.timeLeft <= 0) { // temps écoulé : la coque la mieux conservée gagne
        w.over = true;
        w.winner = alive.reduce((a, b) => (b.hp / b.cfg.hp > a.hp / a.cfg.hp ? b : a)).id;
      }
    }

    const round = (v) => Math.round(v * 10) / 10;
    const pack = (s, self) => {
      const o = {
        id: s.id, x: round(s.x), y: round(s.y), h: Math.round(s.h * 1000) / 1000,
        vx: round(s.vx), vy: round(s.vy), w: Math.round(s.w * 1000) / 1000,
        hp: Math.round(s.hp), alive: s.alive, tur: s.tur.map((a) => Math.round(a * 1000) / 1000),
      };
      if (self) { o.thr = Math.round(s.thr * 1000) / 1000; o.rud = Math.round(s.rud * 1000) / 1000; o.rel = s.rel.map((r) => Math.round(r * 100) / 100); }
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
      const events = w.events.filter((e) => e.id > w.cursor[seat] && (e.type === "sink" || e.seat === seat || near(e)));
      w.cursor[seat] = w.nextEvent - 1;
      return {
        type: "snap", t: Math.round(w.t * 1000) / 1000, you: seat,
        self: pack(me, true), ships: visible.map((s) => pack(s, false)),
        radar: { a: Math.round(me.radar.a * 1000) / 1000, contacts: contacts.map((c) => ({
          id: c.id, x: Math.round(c.x), y: Math.round(c.y), lock: c.lock, age: Math.round(c.age * 10) / 10,
          ...(c.lock >= 2 ? { vx: round(c.vx), vy: round(c.vy), cls: w.ships[c.id].clsId } : {}),
        })) },
        events,
        board: w.ships.map((s) => ({ name: s.name, cls: s.clsId, alive: s.alive, hp: Math.round(s.hp), kills: s.kills })),
        winner: w.winner, over: w.over, timeLeft: Math.round(w.timeLeft),
      };
    }

    Object.assign(w, { step, snapshot, perceive, radarRange, visualRange, emit });
    return w;
  }

  BN.createWorld = createWorld;
  BN.World = { makeIslands, DT };
})((globalThis.BN = globalThis.BN || {}));
