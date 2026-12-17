/**
 * client.js — État de session côté joueur (G) et traitement des messages du moteur.
 * Identique pour l'hôte et les invités : seul l'acheminement de `clientSend` change.
 *   hôte   : G.host.receive(siège, msg)   (appel direct, aucun réseau)
 *   invité : G.uplink.send(msg)           (liaison WebRTC vers l'hôte)
 */
const G = {
    seat: -1, cls: "croiseur",
    sent: false,      // classe validée, en attente des autres
    lobby: [],        // sièges vus par le salon
    host: null, uplink: null, isHost: false, online: false,
    code: null, netError: "", // code de salle (hôte en ligne)
    notice: "", noticeAt: 0,
};

function notify(text) { G.notice = text; G.noticeAt = performance.now(); }

/** Remet la session à zéro (retour au menu). */
function resetClient() {
    Object.assign(G, { seat: -1, sent: false, lobby: [], host: null, uplink: null, isHost: false, online: false, code: null, netError: "" });
    V.seat = -1;
    viewReset();
    camReset();
}

function clientSend(msg) {
    if (G.host) G.host.receive(G.seat, msg);
    else if (G.uplink) G.uplink.send(msg);
}

function clientReceive(msg) {
    if (msg.type === "seat") {
        G.seat = V.seat = msg.seat;
    } else if (msg.type === "lobby") {
        G.lobby = msg.seats;
        if (V.init) { // l'hôte relance une partie : retour au salon
            viewReset(); camReset();
            G.sent = false;
            state = "Setup";
            notify("Nouvelle partie : choisis ton navire.");
        }
    } else if (msg.type === "init") {
        viewInit(msg);
        camReset();
        cam.x = V.me.x; cam.y = V.me.y;
        state = "Game";
    } else if (msg.type === "snap") {
        viewOnSnap(msg);
    } else if (msg.type === "error") {
        if (!V.init) { G.sent = false; notify(msg.text); }
    }
}
