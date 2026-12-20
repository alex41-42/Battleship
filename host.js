/**
 * host.js — Le « serveur » hébergé dans la page de l'hôte (sans DOM ni réseau).
 *
 * 6 sièges : 4 coins + milieu des bords haut et bas. Un siège humain n'est qu'une fonction send(msg) : le joueur local
 * et les invités WebRTC passent par le même chemin. Les sièges vides sont pris par des bots.
 *
 * Reçu  : { type:"setup", name, cls }
 *         { type:"input", u,d,l,r, aim:{x,y}|null, fire }     (≈30 Hz pendant le combat)
 * Envoyé: { type:"seat", seat } | { type:"lobby", seats }
 *         | { type:"init", seed, size, islands, players }      (début de partie)
 *         | { type:"snap", ... }                               (20 Hz, filtré par siège)
 *         | { type:"error", text }
 *
 * Boucle : pas fixe de 1/30 s (accumulateur). Le client ne reçoit JAMAIS l'état complet :
 * world.snapshot(siège) ne contient que ce que ce joueur voit ou a détecté.
 * Pour les tests, `auto:false` désactive le minuteur et on appelle update(dt) à la main.
 */
(function (BN) {
  "use strict";
  const { PLAYERS, CLASSES, SNAP_HZ } = BN.Config;
  const U = BN.Util;
  const DT = BN.World.DT;
  const BOT_NAMES = ["Nelson", "Surcouf", "Grace", "Jean Bart", "Duguay", "Drake"];
  // Mode 3v3 : les sièges 0-2 (bord du haut) contre 3-5 (bord du bas).

  function createHost({ auto = true, random = Math.random, now = () => performance.now() } = {}) {
    const seats = Array(PLAYERS).fill(null); // { send, entry } ; send === null → bot
    let world = null, mems = [], timer = null, teams = 0, dm = false; // teams : taille d'équipe (0 = chacun pour soi, 3 = 3v3, 2 = 2v2v2)
    let acc = 0, snapAcc = 0, last = 0, overSent = false;

    const humans = () => seats.filter((s) => s && s.send);
    const pickClass = () => { const ids = Object.keys(CLASSES); return ids[Math.floor(random() * ids.length)]; };

    function broadcastLobby() {
      const list = seats.map((s) => (s ? { name: s.entry?.name || "…", cls: s.entry?.cls || null, ready: Boolean(s.entry) } : null));
      for (const s of humans()) s.send({ type: "lobby", seats: list, teams, dm });
    }

    function sendSnapshots() {
      seats.forEach((s, i) => s?.send && s.send(world.snapshot(i)));
    }

    /** Valide ce qui vient du réseau : un invité ne doit pouvoir envoyer que des ordres de pilotage. */
    function sanitizeInput(m) {
      const out = { u: m.u === true, d: m.d === true, l: m.l === true, r: m.r === true, fire: m.fire === true, aim: null,
        wpn: m.wpn === 1 || m.wpn === 2 || m.wpn === 3 || m.wpn === 4 ? m.wpn : 0, dive: m.dive === true };
      if (m.aim && Number.isFinite(m.aim.x) && Number.isFinite(m.aim.y))
        out.aim = { x: U.clamp(m.aim.x, -500, world.size + 500), y: U.clamp(m.aim.y, -500, world.size + 500) };
      return out;
    }

    function join(send) {
      const i = world ? -1 : seats.indexOf(null);
      if (i < 0) return -1;
      seats[i] = { send, entry: null };
      send({ type: "seat", seat: i });
      broadcastLobby();
      return i;
    }

    /** Départ d'un humain : un bot reprend son navire si la partie a commencé. */
    function leave(i) {
      if (!seats[i]) return;
      if (world) {
        seats[i].send = null;
        const ship = world.ships[i];
        ship.name += " (bot)";
        ship.bot = true;
        mems[i] = BN.Bot.createMemory(random);
      } else { seats[i] = null; broadcastLobby(); }
    }

    function receive(i, msg) {
      const seat = seats[i];
      if (!seat || !seat.send || !msg || typeof msg !== "object") return;
      if (msg.type === "setup" && !world) {
        if (!Object.hasOwn(CLASSES, msg.cls)) return seat.send({ type: "error", text: "Classe invalide." });
        const name = String(msg.name || "").trim().slice(0, 14) || "Joueur " + (i + 1);
        seat.entry = { name, cls: msg.cls };
        broadcastLobby();
      } else if (msg.type === "respawn" && world) { // deathmatch : choix du prochain navire pendant l'attente
        if (!world.setRespawnClass(i, msg.cls)) return;
      } else if (msg.type === "input" && world) {
        const ship = world.ships[i];
        if (ship && !ship.bot) ship.input = sanitizeInput(msg);
      }
    }

    function start() {
      if (world) return null;
      if (humans().some((s) => !s.entry)) return "Tous les joueurs ne sont pas prêts.";
      for (let i = 0; i < PLAYERS; i++) seats[i] ||= { send: null, entry: { name: BOT_NAMES[i], cls: pickClass() } };
      const entries = seats.map((s) => ({ name: s.entry.name, cls: s.entry.cls, bot: !s.send }));
      const seed = Math.floor(random() * 2 ** 31);
      world = BN.createWorld(entries, seed, { teams, dm });
      world.onRespawn = (i) => { mems[i] = BN.Bot.createMemory(random); }; // un bot qui réapparaît repart de zéro
      mems = entries.map(() => BN.Bot.createMemory(random));
      acc = snapAcc = 0; overSent = false; last = now();
      const init = { type: "init", teams, dm, seed, size: world.size, islands: world.islands, players: entries.map((e) => ({ name: e.name, cls: e.cls })) };
      for (const s of humans()) s.send(init);
      sendSnapshots();
      if (auto) timer = setInterval(() => { const t = now(); update(Math.min((t - last) / 1000, 0.25)); last = t; }, 1000 / 60);
      return null;
    }

    /** Avance la simulation de `dt` secondes réelles (pas fixes internes). */
    function update(dt) {
      if (!world) return;
      // Plus aucun humain à flot : on accélère la fin de partie.
      const watching = !world.dm && !seats.some((s, i) => s.send && world.ships[i].alive); // en deathmatch, tout le monde réapparaît
      acc += dt * (watching && !world.over ? 4 : 1);
      while (acc >= DT && !world.over) {
        world.ships.forEach((s, i) => { if (s.bot || !seats[i].send) BN.Bot.think(world, s, mems[i], DT); });
        world.step();
        acc -= DT;
      }
      snapAcc += dt;
      const period = 1 / SNAP_HZ;
      if (snapAcc >= period || (world.over && !overSent)) {
        snapAcc = Math.min(snapAcc - period, period); // garde le reliquat : cadence moyenne exacte
        if (snapAcc < 0) snapAcc = 0;
        sendSnapshots();
        if (world.over) overSent = true;
      }
    }

    function reset() {
      clearInterval(timer); timer = null; world = null; mems = [];
      seats.forEach((s, i) => { if (s && !s.send) seats[i] = null; else if (s) s.entry = null; });
      broadcastLobby();
    }

    /** Mode de jeu (hôte seulement, avant le lancement) : 0, 2 (2v2v2), 3 (3v3) ; true = 3v3. */
    function setTeams(mode) {
      if (world) return;
      dm = mode === "dm";
      teams = dm ? 0 : mode === true ? 3 : [2, 3].includes(Number(mode)) ? Number(mode) : 0;
      broadcastLobby();
    }

    return { join, leave, receive, start, reset, update, setTeams, get teams() { return teams; }, get dm() { return dm; }, close: () => clearInterval(timer), get world() { return world; } };
  }

  BN.createHost = createHost;
})((globalThis.BN = globalThis.BN || {}));
