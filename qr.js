/**
 * qr.js — Affichage et lecture de QR codes.
 * Les bibliothèques viennent d'un CDN : si elles manquent (hors ligne),
 * le copier-coller reste utilisable.
 */
(function (BN) {
  "use strict";

  let frame = null;
  let stream = null;
  let video = null;
  let generation = 0; // invalide les demandes de caméra devenues obsolètes

  function render(container, text) {
    container.innerHTML = "";
    if (typeof QRCode === "undefined") {
      container.textContent = "QR indisponible : utilise le texte.";
      return;
    }
    try {
      new QRCode(container, { text, width: 260, height: 260, correctLevel: QRCode.CorrectLevel.L });
    } catch {
      container.textContent = "Texte trop long pour un QR : copie-le.";
    }
  }

  /** Coupe la caméra. Sans effet si elle est déjà coupée. */
  function stop() {
    generation++;
    cancelAnimationFrame(frame);
    if (stream) stream.getTracks().forEach((t) => t.stop());
    if (video) { video.srcObject = null; video.hidden = true; }
    stream = video = null;
  }

  /** Lit un QR code avec la caméra. Lève une erreur si elle est indisponible. */
  async function scan(videoEl, onResult) {
    stop(); // jamais deux flux en parallèle
    if (typeof jsQR === "undefined") throw new Error("lecteur QR non chargé");
    if (!navigator.mediaDevices) throw new Error("caméra non disponible dans ce contexte");

    const mine = generation;
    const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    if (mine !== generation) { media.getTracks().forEach((t) => t.stop()); return; }

    stream = media;
    video = videoEl;
    video.srcObject = media;
    video.hidden = false;
    await video.play();

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    (function tick() {
      if (mine !== generation) return;
      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(img.data, img.width, img.height);
        if (code && code.data) { stop(); onResult(code.data); return; }
      }
      frame = requestAnimationFrame(tick);
    })();
  }

  BN.QR = { render, scan, stop };
})((globalThis.BN = globalThis.BN || {}));
