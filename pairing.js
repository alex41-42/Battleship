/**
 * pairing.js — Création / connexion à une salle.
 *   hôte   : le code de salle s'affiche dans le salon (setup.js) ; les invités le tapent.
 *   invité : petite fenêtre HTML pour saisir le code (un champ texte est plus simple en DOM).
 * Topologie en étoile : chaque invité n'a qu'UNE liaison, avec l'hôte.
 */
const $ = (id) => document.getElementById(id);
let overlayOpen = false;
const links = new Set();     // hôte : liaisons d'invités ouvertes
let room = null;             // hôte : salle PeerJS ouverte
let pingTimer = null;        // invité : signal de vie vers l'hôte
let watchTimer = null;       // hôte : surveille les signaux de vie
const ALIVE_EVERY = 2000, ALIVE_TIMEOUT = 7000; // un onglet fermé n'est pas toujours signalé par WebRTC : on mesure le silence
let pairToken = 0;           // change à chaque retour au menu : ignore les événements tardifs

function showJoin(on) {
    overlayOpen = on;
    $("overlay").style.display = on ? "flex" : "none";
    if (on) { $("room-code").focus(); }
}

function returnToMenu(message) {
    pairToken++;
    clearInterval(pingTimer); clearInterval(watchTimer);
    G.host?.close();
    room?.close(); room = null;
    links.forEach((l) => l.close());
    links.clear();
    G.uplink?.close();
    showJoin(false);
    resetClient();
    state = "Menu";
    if (message) notify(message);
}

/** Solo (online = false) ou hôte (online = true) : le joueur local prend le premier siège. */
function startHost(online) {
    returnToMenu();
    G.host = BN.createHost();
    G.isHost = true;
    G.online = online;
    G.code = null;
    G.host.join(clientReceive); // le siège arrive par le message « seat »
    state = "Setup";
    if (!online) return;
    const mine = pairToken;
    room = BN.Network.host({
        onReady: (code) => { if (mine === pairToken) G.code = code; },
        onError: (text) => { if (mine === pairToken) { G.code = null; G.netError = text; } },
        onGuest(session) {
            let seat = -1;
            const drop = () => { if (seat >= 0 && links.delete(session)) { G.host?.leave(seat); notify("Un joueur est parti."); } };
            session.lastSeen = performance.now();
            session.onOpen = () => {
                seat = G.host.join(session.send);
                if (seat < 0) { session.send({ type: "error", text: "Partie complète ou déjà lancée." }); setTimeout(() => session.close(), 300); return; }
                links.add(session);
                notify("Joueur connecté.");
            };
            session.onMessage = (msg) => {
                session.lastSeen = performance.now();
                if (seat < 0) return;
                if (msg?.type !== "bye") return G.host?.receive(seat, msg);
                session.close(); links.delete(session); // l'invité annonce son départ : plus fiable que la fermeture WebRTC
                G.host?.leave(seat); notify("Un joueur est parti.");
            };
            session.onClose = drop;
            session.drop = drop;
        },
    });
    watchTimer = setInterval(() => {
        const now = performance.now();
        for (const l of [...links]) if (now - l.lastSeen > ALIVE_TIMEOUT) { l.drop(); l.close(); }
    }, 1000);
}

// ----- invité -----
function joinMenu() {
    returnToMenu();
    $("join-status").textContent = "Saisis le code affiché chez l'hôte.";
    $("room-code").value = "";
    showJoin(true);
}

function submitCode() {
    const code = $("room-code").value.trim();
    if (code.length < 4) { $("join-status").textContent = "Code trop court."; return; }
    G.uplink?.close();
    const mine = ++pairToken;
    $("join-status").textContent = "Connexion...";
    const session = BN.Network.join(code, {
        onError: (text) => { if (mine === pairToken) $("join-status").textContent = text; },
    });
    session.onOpen = () => { if (mine !== pairToken) return; clearInterval(pingTimer); pingTimer = setInterval(() => session.send({ type: "ping" }), ALIVE_EVERY); showJoin(false); state = "Setup"; notify("Connecté. Choisis ton navire."); };
    session.onMessage = (msg) => { // refus de l'hôte (salle pleine / partie lancée) avant d'avoir un siège
        if (msg?.type === "error" && G.seat < 0) return returnToMenu(msg.text);
        clientReceive(msg);
    };
    session.onClose = () => { if (mine === pairToken) returnToMenu("Connexion avec l'hôte perdue."); };
    G.uplink = session;
}

$("btn-join").onclick = submitCode;
$("room-code").addEventListener("keydown", (e) => { if (e.key === "Enter") submitCode(); });
$("btn-join-cancel").onclick = () => returnToMenu();

// Onglet fermé ou rechargé : prévenir l'hôte tout de suite.
window.addEventListener("pagehide", () => {
    if (G.uplink) G.uplink.send({ type: "bye" }); // sans fermer ici : fermer tout de suite peut perdre le message
    else returnToMenu();
});
