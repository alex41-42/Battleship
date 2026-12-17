/**
 * network.js — Liaison WebRTC directe (reprise de chat-p2p.html), sans DOM.
 *
 * Signalisation manuelle : offre et réponse sont échangées par QR code ou
 * copier-coller. Aucun serveur STUN/TURN : réseau local uniquement.
 */
(function (BN) {
  "use strict";

  /** Attend la fin de la collecte ICE (4 s au maximum). */
  function waitForIce(pc) {
    return new Promise((resolve) => {
      if (pc.iceGatheringState === "complete") return resolve();
      const done = () => {
        clearTimeout(timer);
        pc.removeEventListener("icegatheringstatechange", check);
        resolve();
      };
      const check = () => pc.iceGatheringState === "complete" && done();
      const timer = setTimeout(done, 4000);
      pc.addEventListener("icegatheringstatechange", check);
    });
  }

  /** Ne garde que les candidats locaux pour alléger le QR code. */
  function serialize(desc) {
    const sdp = desc.sdp
      .split("\r\n")
      .filter((l) => !l.startsWith("a=candidate") || l.includes(" typ host "))
      .join("\r\n");
    return JSON.stringify({ type: desc.type, sdp });
  }

  function parse(text, expectedType) {
    const desc = JSON.parse(text.trim());
    if (!desc || desc.type !== expectedType) {
      throw new Error(expectedType === "offer" ? "ce n'est pas une offre" : "ce n'est pas une réponse");
    }
    return desc;
  }

  /**
   * @param {object} handlers  { onOpen(), onMessage(msg), onClose() }
   * Après close(), plus aucun handler n'est appelé.
   */
  function createSession({ onOpen, onMessage, onClose }) {
    const pc = new RTCPeerConnection({ iceServers: [] });
    let channel = null;
    let closed = false;
    let lost = false;

    const reportLoss = () => {
      if (closed || lost) return;
      lost = true;
      onClose();
    };

    function setup(ch) {
      channel = ch;
      ch.onopen = () => !closed && onOpen();
      ch.onclose = reportLoss;
      ch.onmessage = (e) => {
        if (closed) return;
        let msg;
        try { msg = JSON.parse(e.data); } catch { return; }
        onMessage(msg);
      };
    }

    // "disconnected" peut être passager : seul "failed" est définitif.
    pc.onconnectionstatechange = () => pc.connectionState === "failed" && reportLoss();

    async function localDescription(desc) {
      await pc.setLocalDescription(desc);
      await waitForIce(pc);
      return serialize(pc.localDescription);
    }

    return {
      async createOffer() {
        setup(pc.createDataChannel("bataille"));
        return localDescription(await pc.createOffer());
      },
      async acceptOffer(text) {
        const offer = parse(text, "offer");
        pc.ondatachannel = (e) => setup(e.channel);
        await pc.setRemoteDescription(offer);
        return localDescription(await pc.createAnswer());
      },
      async acceptAnswer(text) {
        await pc.setRemoteDescription(parse(text, "answer"));
      },
      send(msg) {
        if (channel && channel.readyState === "open") channel.send(JSON.stringify(msg));
      },
      close() {
        closed = true;
        pc.close();
      },
    };
  }

  BN.Network = { createSession };
})((globalThis.BN = globalThis.BN || {}));
