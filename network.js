/**
 * network.js — Multijoueur par code de salle, via PeerJS (WebRTC + petit serveur
 * d'intermédiation public, utilisé uniquement pour mettre les deux navigateurs en relation).
 *
 *   hôte   : Network.host(...)  → reçoit un code de 5 caractères (ex. K7QM2)
 *   invité : Network.join(code, ...) → tape le code, c'est connecté
 *
 * Une fois la liaison établie, les messages circulent directement de navigateur à navigateur
 * (JSON). Marche à travers Internet (STUN de PeerJS) et en réseau local.
 * Réglage avancé : définir `window.PEER_OPTIONS = { host, port, path, secure }` avant le chargement
 * pour utiliser son propre serveur PeerJS au lieu du serveur public.
 *
 * Une « session » = une liaison : { send(msg), close(), onOpen, onMessage, onClose }.
 */
(function (BN) {
  "use strict";
  const PREFIX = "navalcombat-";
  const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sans 0/O/1/I/L : pas de confusion à la dictée

  const options = () => Object.assign({ debug: 0 }, globalThis.PEER_OPTIONS || {});

  function newCode() {
    const r = crypto.getRandomValues(new Uint8Array(5));
    return Array.from(r, (v) => ALPHABET[v % ALPHABET.length]).join("");
  }

  /** Enveloppe une DataConnection PeerJS dans l'interface « session ». */
  function wrap(conn) {
    const s = {
      onOpen: null, onMessage: null, onClose: null, closed: false,
      send: (msg) => { if (conn.open) conn.send(msg); },
      close: () => { s.closed = true; try { conn.close(); } catch { /* déjà fermée */ } },
    };
    conn.on("open", () => s.onOpen?.());
    conn.on("data", (d) => s.onMessage?.(d));
    const end = () => { if (!s.closed) { s.closed = true; s.onClose?.(); } };
    conn.on("close", end);
    conn.on("error", end);
    return s;
  }

  /**
   * Ouvre une salle. onReady(code) quand le code est valide ; onGuest(session) à chaque arrivant
   * (l'appelant branche ses gestionnaires immédiatement) ; onError(texte).
   */
  function host({ onReady, onGuest, onError }) {
    let peer = null, tries = 0, stopped = false;
    const api = { code: null, close() { stopped = true; peer?.destroy(); } };
    function open() {
      const code = newCode();
      peer = new Peer(PREFIX + code, options());
      peer.on("open", () => { api.code = code; onReady(code); });
      peer.on("connection", (conn) => onGuest(wrap(conn)));
      peer.on("error", (e) => {
        if (stopped) return;
        if (e.type === "unavailable-id" && tries++ < 5) { peer.destroy(); return open(); } // code déjà pris
        onError(e.type === "network" || e.type === "server-error" || e.type === "socket-error"
          ? "Serveur de mise en relation injoignable." : "Erreur réseau : " + e.type);
      });
    }
    open();
    return api;
  }

  /** Rejoint la salle `code`. Retourne la session ; onError(texte) si introuvable / injoignable. */
  function join(code, { onError }) {
    const peer = new Peer(undefined, options());
    let session = null;
    const fail = (t) => { if (!session?.closed) onError(t); peer.destroy(); };
    const timer = setTimeout(() => { if (!session?.opened) fail("Pas de réponse de l'hôte."); }, 15000);
    const proxy = { onOpen: null, onMessage: null, onClose: null, closed: false, opened: false,
      send: (m) => session?.send(m), close: () => { proxy.closed = true; clearTimeout(timer); session?.close(); peer.destroy(); } };
    peer.on("open", () => {
      session = wrap(peer.connect(PREFIX + code.trim().toUpperCase(), { serialization: "json", reliable: true }));
      session.onOpen = () => { proxy.opened = true; clearTimeout(timer); proxy.onOpen?.(); };
      session.onMessage = (m) => proxy.onMessage?.(m);
      session.onClose = () => { clearTimeout(timer); if (!proxy.closed) { proxy.closed = true; proxy.onClose?.(); } };
    });
    peer.on("error", (e) => {
      clearTimeout(timer);
      fail(e.type === "peer-unavailable" ? "Code introuvable." : e.type === "network" || e.type === "server-error" || e.type === "socket-error" ? "Serveur de mise en relation injoignable." : "Erreur réseau : " + e.type);
    });
    return proxy;
  }

  BN.Network = { host, join };
})((globalThis.BN = globalThis.BN || {}));
