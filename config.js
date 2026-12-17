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
      hp: 1100, maxSpeed: 46, accel: 8, decel: 7, turn: 0.8, turnAccel: 0.56, latDrag: 1.8,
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
      hp: 1000, maxSpeed: 26, accel: 3, decel: 3.2, turn: 0.34, turnAccel: 0.24, latDrag: 1.3,
      length: 132, width: 19, turrets: [0.3, 0, -0.3], turretSpeed: 0.8,
      dmg: 100, reload: 4.8, range: 1500, spread: 0.016, radar: 2000, stealthRadar: 1, stealthVisual: 1,
    },
    eclaireur: {
      label: "Éclaireur", desc: "Très rapide, radar à très longue portée, armement léger.",
      hp: 1500, maxSpeed: 54, accel: 9, decel: 8, turn: 0.95, turnAccel: 0.66, latDrag: 2.0,
      length: 66, width: 11, turrets: [0.25], turretSpeed: 2.0,
      dmg: 80, reload: 1.5, range: 1100, spread: 0.022, radar: 3300, stealthRadar: 1, stealthVisual: 1,
    },
    furtif: {
      label: "Furtif", desc: "Difficile à repérer : radars et vue adverses portent moitié moins loin.",
      hp: 850, maxSpeed: 38, accel: 5.5, decel: 6, turn: 0.58, turnAccel: 0.4, latDrag: 1.7,
      length: 84, width: 13, turrets: [0.28, -0.28], turretSpeed: 1.3,
      dmg: 90, reload: 3.4, range: 1400, spread: 0.018, radar: 1800, stealthRadar: 0.5, stealthVisual: 0.6,
    },
  };

  const WORLD = 5000;
  const M = 520; // distance des points de départ aux bords
  /** Un point de départ par coin, cap vers le centre. Siège 0 haut-gauche, puis sens horaire. */
  const SPAWNS = [[M, M], [WORLD - M, M], [WORLD - M, WORLD - M], [M, WORLD - M]].map(([x, y]) => ({
    x, y, h: Math.atan2(WORLD / 2 - y, WORLD / 2 - x),
  }));

  BN.Config = Object.freeze({
    WORLD, PLAYERS: 4, SPAWNS,
    TICK: 30,              // pas de simulation (Hz)
    SNAP_HZ: 20,           // fréquence d'envoi des instantanés (Hz)
    SHELL_SPEED: 600,      // vitesse des obus (u/s)
    VISUAL_RANGE: 900,     // portée de vue directe
    REVEAL_RANGE: 1800,    // un navire qui tire se trahit jusqu'à cette distance...
    REVEAL_TIME: 3.5,      // ...pendant ce nombre de secondes
    RADAR_PERIOD: 3.5,     // durée d'un tour de balayage
    CONTACT_LIFE: 9,       // un écho s'efface après ces secondes sans nouveau ping
    MATCH_TIME: 720,       // fin de partie : le plus de coque restante gagne
    ISLANDS: 10,
    THR_RATE: 0.6,         // vitesse de variation de la manette des gaz (par s)
    RUD_RATE: 2.5,         // vitesse de variation de la barre (par s)
    TURRET_TOLERANCE: 0.035, // écart d'alignement toléré pour tirer (rad)
    CLASSES: Object.freeze(CLASSES),
  });
})((globalThis.BN = globalThis.BN || {}));
