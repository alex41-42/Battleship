/**
 * config.js — Tous les réglages. Unités : mètres de jeu (u) et secondes.
 * Modifier ici, nulle part ailleurs : le moteur, les bots et l'interface lisent ce fichier.
 */
(function (BN) {
  "use strict";

  /**
   * Un navire = une coque + des tourelles orientables.
   *  turrets : position le long de la coque (fraction de la longueur, + = proue)
   *  turretSpeed : rad/s ; spread : écart-type de dispersion (rad)
   *  radar : portée en u ; stealthRadar / stealthVisual : multiplient la portée à laquelle
   *          les AUTRES te repèrent (0.6 = repéré 40 % plus tard)
   */
  const CLASSES = {
    destroyer: {
      label: "Destroyer", desc: "Rapide et agile, fragile. Chasse en meute.",
      hp: 820, maxSpeed: 46, accel: 8, decel: 7, turn: 0.8, turnAccel: 0.56, latDrag: 1.8,
      length: 76, width: 13, turrets: [0.3, -0.3], turretSpeed: 1.7,
      dmg: 76, reload: 2.1, range: 1200, spread: 0.02, radar: 2000, stealthRadar: 1, stealthVisual: 1,
    },
    croiseur: {
      label: "Croiseur", desc: "Équilibré : bonne vitesse, trois tourelles.",
      hp: 1050, maxSpeed: 36, accel: 5.5, decel: 5, turn: 0.52, turnAccel: 0.36, latDrag: 1.6,
      length: 100, width: 15, turrets: [0.32, 0, -0.32], turretSpeed: 1.3,
      dmg: 75, reload: 3.0, range: 1300, spread: 0.019, radar: 2200, stealthRadar: 1, stealthVisual: 1,
    },
    cuirasse: {
      label: "Cuirassé", desc: "Lent et très résistant, gros canons à longue portée.",
      hp: 1300, maxSpeed: 26, accel: 3, decel: 3.2, turn: 0.34, turnAccel: 0.24, latDrag: 1.3,
      length: 132, width: 19, turrets: [0.3, 0, -0.3], turretSpeed: 0.8,
      dmg: 125, reload: 4.4, range: 1500, spread: 0.016, radar: 2000, stealthRadar: 1, stealthVisual: 1,
    },
    eclaireur: {
      label: "Éclaireur", desc: "Très rapide, radar à très longue portée, armement léger.",
      hp: 850, maxSpeed: 54, accel: 9, decel: 8, turn: 0.95, turnAccel: 0.66, latDrag: 2.0,
      length: 66, width: 11, turrets: [0.25], turretSpeed: 2.0,
      dmg: 80, reload: 1.5, range: 1100, spread: 0.022, radar: 3300, stealthRadar: 1, stealthVisual: 1,
    },
    furtif: {
      label: "Furtif", desc: "Difficile à repérer : radars et vue adverses portent moitié moins loin.",
      hp: 850, maxSpeed: 38, accel: 5.5, decel: 6, turn: 0.58, turnAccel: 0.4, latDrag: 1.7,
      length: 84, width: 13, turrets: [0.28, -0.28], turretSpeed: 1.3,
      dmg: 90, reload: 3.4, range: 1400, spread: 0.018, radar: 1800, stealthRadar: 0.5, stealthVisual: 0.6,
    },
    sousmarin: {
      label: "Sous-marin", desc: "Plonge (X) : invisible au radar, intouchable par les obus et missiles. Torpilles en salve, mais il faut s'approcher.",
      hp: 1100, maxSpeed: 30, accel: 4.5, decel: 5, turn: 0.6, turnAccel: 0.42, latDrag: 1.8,
      length: 90, width: 10, turrets: [0.15], turretSpeed: 1.4,
      dmg: 40, reload: 2.5, range: 800, spread: 0.03, radar: 1500, stealthRadar: 1, stealthVisual: 0.8,
    },
    porteavions: {
      label: "Porte-avions", carrier: true, turretScale: 0.55,
      desc: "Très lent et gros, canons faibles. Mais il voit TOUTE la carte (sauf les sous-marins plongés) et lance des frappes aériennes n'importe où (touche 2, 5 s d'avertissement).",
      hp: 1800, maxSpeed: 18, accel: 2.4, decel: 2.8, turn: 0.24, turnAccel: 0.17, latDrag: 1.2,
      length: 190, width: 32, turrets: [0.38, -0.32], turretSpeed: 1.2,
      dmg: 22, reload: 1.3, range: 800, spread: 0.035, radar: 2500, stealthRadar: 1.0, stealthVisual: 1.0,
    },
  };

  /**
   * Munitions (limitées, sans réapprovisionnement) et sonar de chaque classe.
   *  missiles : nombre de missiles ;  torpedoes : nombre de SALVES (une salve = 3 torpilles en éventail)
   *  sonar : portée de détection des navires plongés (le radar ne les voit pas)
   *  canDive : peut plonger
   */
  const ARMS = {
    destroyer: { missiles: 4, torpedoes: 3, guided: 2, asw: 3, sonar: 1300 },
    croiseur: { missiles: 6, torpedoes: 2, guided: 2, asw: 1, sonar: 900 },
    cuirasse: { missiles: 3, torpedoes: 1, guided: 2, asw: 1, sonar: 650 },
    eclaireur: { deploy: [3, 2, 3, 1], missiles: 3, torpedoes: 1, guided: 1, asw: 1, sonar: 1100 },
    furtif: { deploy: [4, 3, 2, 2], missiles: 4, torpedoes: 2, guided: 2, asw: 1, sonar: 900 },
    sousmarin: { missiles: 2, torpedoes: 5, guided: 2, asw: 1, sonar: 900, canDive: true },
    porteavions: { deploy: [4, 4, 2, 3], missiles: 0, torpedoes: 0, strikes: 8, guided: 6, asw: 1, sonar: 500 }, // pas de missiles ni de torpilles : la frappe aérienne prend la touche 2
  };
  for (const id in ARMS) Object.assign(CLASSES[id], { canDive: false, guided: 0, asw: 0, deploy: [1, 1, 1, 1] }, ARMS[id]);

  const WORLD = 6000; // 6 joueurs : carte agrandie (5000 à 4 joueurs)
  const M = 520; // distance des points de départ aux bords
  /** 6 départs : 4 coins + milieu des bords haut et bas, cap vers le centre. Siège 0 haut-gauche, puis sens horaire. */
  const toSpawn = ([x, y]) => ({ x, y, h: Math.atan2(WORLD / 2 - y, WORLD / 2 - x) });
  /** 8 départs (chacun pour soi, deathmatch) : 4 coins + milieu des 4 bords, sens horaire depuis le haut-gauche. */
  const SPAWNS = [[M, M], [WORLD / 2, M], [WORLD - M, M], [WORLD - M, WORLD / 2], [WORLD - M, WORLD - M], [WORLD / 2, WORLD - M], [M, WORLD - M], [M, WORLD / 2]].map(toSpawn);
  /** 6 départs (2v2v2) : 4 coins + milieu des bords haut et bas. */
  const SPAWNS6 = [[M, M], [WORLD / 2, M], [WORLD - M, M], [WORLD - M, WORLD - M], [WORLD / 2, WORLD - M], [M, WORLD - M]].map(toSpawn);
  /** Départ d'un joueur en équipe : 2 équipes = deux rangées (haut / bas), 3 équipes = paires du pourtour. */
  function teamSpawn(nTeams, size, team, idx) {
    if (nTeams === 3) return SPAWNS6[(team * 2 + idx) % 6];
    const y = team === 0 ? M : WORLD - M, x = size <= 1 ? WORLD / 2 : M + (WORLD - 2 * M) * idx / (size - 1);
    return toSpawn([x, y]);
  }
  /** Capture du drapeau : une base par équipe (haut / bas), drapeau au centre de la base. */
  const BASES = [{ x: WORLD / 2, y: 1300, r: 300 }, { x: WORLD / 2, y: WORLD - 1300, r: 300 }];

  BN.Config = Object.freeze({
    WORLD, PLAYERS: 8, TEAM_SIZE: 3, SPAWNS, SPAWNS6, teamSpawn, BASES,
    CTF: { toWin: 3, time: 900, pick: 120, capture: 230, returnTime: 20, slow: 0.88, respawn: 8 }, // pick : rayon de prise/retour du drapeau ; capture : rayon de dépôt
    TICK: 30,              // pas de simulation (Hz)
    SNAP_HZ: 20,           // fréquence d'envoi des instantanés (Hz)
    // Missile : guidé s'il a un écho identifié ; explose au contact d'un navire en surface ou en fin de course.
    // Torpille : lente, droite, touche tout navire (même plongé) ; salve de 3 en éventail.
    // La zone de dégâts (radius) est une explosion de zone : pleins dégâts dans le noyau
    // (FULL_FRAC du rayon), puis décroissance linéaire jusqu'à MIN_FRAC des dégâts au bord.
    // Frappe aérienne du porte-avions : zone visée n'importe où sur la carte ; les avions arrivent après `delay` s (les cibles peuvent fuir).
    // Ne touche que les navires en surface ; mêmes zones de dégâts que les missiles.
    STRIKE: { delay: 5, radius: 150, dmg: 130, reload: 8 },
    MISSILE: { speed: 340, turnRate: 1.6, range: 2400, dmg: 150, radius: 140, arm: 1.0, reload: 3.5 },
    // Missile téléguidé (porte-avions et sous-marin) : ultra rapide, il suit en direct le curseur de son pilote (la caméra le suit).
    // Un sous-marin ne peut le lancer qu'à faible profondeur ; comme les missiles, il épargne les navires plongés.
    GUIDED: { speed: 900, turnRate: 2.6, range: 3600, dmg: 100, radius: 110, reload: 5 },
    // Torpille téléguidée (tous les navires sauf le porte-avions, qui a le missile GUIDED) : sous l'eau, donc tirable en plongée pour le sous-marin, touche tout navire (même plongé), s'écrase sur les îles.
    // Torpille anti-sous-marine : se dirige seule vers le sous-marin ennemi le plus proche (plongé ou non), ignore les navires de surface
    ASW: { speed: 420, turnRate: 2.0, range: 2400, lock: 1500, dmg: 170, radius: 110, reload: 7 },
    // Équipements déposables (touches R T F G) : mine de surface, mine anti-sous-marine, radar portatif, tourelle. Stocks : ARMS.deploy
    DEPLOY: {
      reload: 1.5, max: 6,                                                   // délai entre deux dépôts ; maximum par type et par propriétaire
      mineS: { trigger: 60, radius: 170, dmg: 230, arm: 3, life: 420, seen: 260 },  // seen : distance à laquelle un ennemi la voit
      mineA: { trigger: 70, radius: 185, dmg: 280, arm: 3, life: 420, seen: 260 },
      radar: { range: 1300, life: 240, hp: 150, seen: 500 },
      turret: { range: 750, dmg: 16, reload: 0.6, spread: 0.035, life: 160, hp: 220, seen: 550 },
    },
    SUB_REGEN_MUL: 0.35, // un sous-marin plongé se répare bien plus lentement
    GUIDED_TORP: { speed: 700, turnRate: 2.2, range: 3000, dmg: 150, radius: 120, reload: 9 },
    TORPEDO: { speed: 80, range: 1800, dmg: 240, radius: 170, arm: 2.0, reload: 6, fan: 0.1, count: 3 },
    FULL_FRAC: 0.35, MIN_FRAC: 0.4,
    REGEN_DELAY: 6,        // secondes sans dégâts avant que la coque se répare
    REGEN: 0.008,          // réparation en mer : part des PV max par seconde
    REGEN_COVER: 0.03,     // à l'abri derrière une île (aucun ennemi n'a de ligne de vue) : bien plus vite
    COVER_NEAR: 350,       // « à l'abri » exige d'être à moins de cette distance d'une île
    COVER_ENEMY_RANGE: 2400, // un ennemi plus loin que ça ne compte pas (portée max des missiles)
    // Précision des bots : skill tiré dans [min, max] (1 = parfait) ; erreur de visée = (1-skill)×aimErr×distance ;
    // leadErr = erreur relative sur la vitesse de la cible quand le bot anticipe son déplacement.
    BOT: { skillMin: 0.45, skillMax: 0.7, aimErr: 0.04, leadErr: 0.25 },
    DIVE_TIME: 5,          // secondes pour plonger ou remonter
    SUB_SLOW: 0.5,         // vitesse maximale perdue en immersion (×(1 - SUB_SLOW))
    HIDDEN_DEPTH: 0.5,     // au-delà : plongé (invisible au radar, hors de portée des obus et missiles)
    SHALLOW: 0.35,         // en deçà : en surface pour les armes de surface
    SUB_VISUAL: 220,       // un sous-marin plongé n'est vu à l'œil qu'à cette distance
    SHELL_SPEED: 600,      // vitesse des obus (u/s)
    VISUAL_RANGE: 900,     // portée de vue directe
    REVEAL_RANGE: 1800,    // un navire qui tire se trahit jusqu'à cette distance...
    REVEAL_TIME: 3.5,      // ...pendant ce nombre de secondes
    RADAR_PERIOD: 3.5,     // durée d'un tour de balayage
    // Météo : brouillards et tempêtes dérivantes (voir ship.js envAt)
    WEATHER: { first: 15, every: 28, jitter: 14, max: 4, life: [70, 110], fade: 8,
      fogR: [650, 1050], stormR: [500, 800], drift: [6, 14], wind: 14,
      fogVisual: 0.65, fogSensor: 0.5, stormSensor: 0.55, stormSpeed: 0.2, stormTurn: 0.3, stormSpread: 0.9 },
    // Collision avec une île : dégâts = (vitesse d'impact - seuil) * facteur
    CRASH: { threshold: 6, factor: 3.5, cooldown: 0.8 },
    CONTACT_LIFE: 9,       // un écho s'efface après ces secondes sans nouveau ping
    MATCH_TIME: 720,       // fin de partie : le plus de coque restante gagne
    ISLANDS: 14,
    // Deathmatch : on réapparaît après DM_RESPAWN s (avec un autre navire au choix), protégé SPAWN_SHIELD s. Fin : DM_KILLS victimes ou DM_TIME s.
    DM_KILLS: 8, DM_TIME: 600, DM_RESPAWN: 8, SPAWN_SHIELD: 3,
    THR_RATE: 0.6,         // vitesse de variation de la manette des gaz (par s)
    RUD_RATE: 2.5,         // vitesse de variation de la barre (par s)
    TURRET_TOLERANCE: 0.035, // écart d'alignement toléré pour tirer (rad)
    CLASSES: Object.freeze(CLASSES),
  });
})((globalThis.BN = globalThis.BN || {}));
