/**
 * util.js — Petites fonctions mathématiques partagées (sans DOM).
 * Convention : angle 0 = est (+x), les angles croissent dans le sens horaire à
 * l'écran (y vers le bas). Un cap h pointe donc vers (cos h, sin h).
 */
(function (BN) {
  "use strict";
  const TAU = Math.PI * 2;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  /** Ramène un angle dans [-π, π]. */
  const wrap = (a) => {
    a %= TAU;
    if (a > Math.PI) a -= TAU;
    else if (a < -Math.PI) a += TAU;
    return a;
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpAngle = (a, b, t) => a + wrap(b - a) * t;
  const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

  /** Générateur pseudo-aléatoire à graine (mulberry32) : parties reproductibles. */
  function mulberry32(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Tirage gaussien centré réduit (Box-Muller). */
  function gauss(rand) {
    const u = Math.max(rand(), 1e-9);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * rand());
  }

  BN.Util = { TAU, clamp, wrap, lerp, lerpAngle, dist, mulberry32, gauss };
})((globalThis.BN = globalThis.BN || {}));
