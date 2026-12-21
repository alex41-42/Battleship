/**
 * client.js — État de session côté joueur (G) et traitement des messages du moteur.
 * Identique pour l'hôte et les invités : seul l'acheminement de `clientSend` change.
 *   hôte   : G.host.receive(siège, msg)   (appel direct, aucun réseau)
 *   invité : G.uplink.send(msg)           (liaison WebRTC vers l'hôte)
 */
const G = {
    seat: -1, cls: "croiseur", team: null, // team : équipe souhaitée (null = automatique)
    name: (() => { try { return localStorage.getItem("bn-name") || ""; } catch { return ""; } })(),
    sent: false,      // classe validée, en attente des autres
    lobby: [],        // sièges vus par le salon
    dm: false,       // deathmatch choisi par l'hôte
    ctf: false, cap: 8, plan: { team: [], slot: [] }, // capture du drapeau ; nombre de sièges ; équipes prévues par le salon
    teams: 0,         // taille d'équipe choisie par l'hôte (0 = chacun pour soi, 3 = 3v3, 2 = 2v2v2)
    host: null, uplink: null, isHost: false, online: false,
    code: null, netError: "", // code de salle (hôte en ligne)
    notice: "", noticeAt: 0,
};

function notify(text) { G.notice = text; G.noticeAt = performance.now(); }

/** Remet la session à zéro (retour au menu). */
function resetClient() {
    Object.assign(G, { seat: -1, sent: false, lobby: [], teams: 0, dm: false, ctf: false, team: null, plan: { team: [], slot: [] }, host: null, uplink: null, isHost: false, online: false, code: null, netError: "" });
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
        const modeKey = `${msg.teams}|${Boolean(msg.dm)}|${Boolean(msg.ctf)}`;
        if (G.modeKey !== modeKey) { G.modeKey = modeKey; G.team = null; if (G.sent && !V.init) G.sent = false; } // nouveau mode : choix d'équipe à refaire
        G.lobby = msg.seats; G.teams = Number(msg.teams) || 0; G.dm = Boolean(msg.dm); G.ctf = Boolean(msg.ctf); G.cap = msg.cap || 8;
        G.plan = lobbyPlan(G.lobby, G.teams, G.cap);
        if (V.init) { // l'hôte relance une partie : retour au salon
            viewReset(); camReset();
            G.sent = false;
            state = "Setup";
            notify("Nouvelle partie : choisis ton navire.");
        }
    } else if (msg.type === "init") {
        viewInit(msg);
        BATTLE.wpn = 0; BATTLE.dive = false;
        camReset();
        cam.x = V.me.x; cam.y = V.me.y;
        state = "Game";
    } else if (msg.type === "snap") {
        viewOnSnap(msg);
    } else if (msg.type === "error") {
        if (!V.init) { G.sent = false; notify(msg.text); }
    }
}
