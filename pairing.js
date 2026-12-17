/**
 * pairing.js — Appairage WebRTC (offre/réponse par QR code ou copier-coller),
 * dans une petite fenêtre HTML par-dessus le canevas : saisir du texte et
 * scanner une caméra sont bien plus simples en DOM qu'à la main sur canvas.
 *
 * Topologie en étoile : chaque invité a UNE liaison avec l'hôte ; les invités
 * ne se parlent jamais entre eux.
 */
const $ = (id) => document.getElementById(id);
let overlayOpen = false;
let pending = null;          // hôte : invitation en attente de réponse
const links = new Set();     // hôte : toutes les liaisons ouvertes ou en cours
let pairToken = 0;           // change à chaque retour au menu : ignore les réponses tardives

function showOverlay(which) {
    overlayOpen = Boolean(which);
    $("overlay").style.display = which ? "flex" : "none";
    $("pane-invite").hidden = which !== "invite";
    $("pane-join").hidden = which !== "join";
}

function returnToMenu(message) {
    pairToken++;
    BN.QR.stop();
    G.host?.close();
    links.forEach((l) => l.close());
    links.clear();
    G.uplink?.close();
    pending = null;
    for (const id of ["offer-text", "paste-answer", "paste-offer", "answer-text"]) $(id).value = "";
    showOverlay(null);
    resetClient();
    state = "Menu";
    if (message) notify(message);
}

/** Solo (inviting = false) ou hôte : le joueur local prend le premier siège. */
function startHost(inviting) {
    returnToMenu();
    G.host = BN.createHost();
    G.isHost = true;
    G.canInvite = inviting;
    G.host.join(clientReceive); // le siège arrive par le message « seat »
    state = "Setup";
    if (inviting) notify("Invite jusqu'à 3 joueurs, puis lance la partie.");
}

// ----- hôte : inviter un joueur -----
function cancelInvite() {
    BN.QR.stop();
    if (pending) { pending.close(); links.delete(pending); pending = null; }
    showOverlay(null);
}

async function invite() {
    cancelInvite();
    if (links.size >= Cfg.PLAYERS - 1) return notify("La partie est complète.");
    const mine = pairToken;
    let seat = -1;
    const session = BN.Network.createSession({
        onOpen: () => {
            seat = G.host.join(session.send);
            if (pending === session) { pending = null; BN.QR.stop(); showOverlay(null); }
            if (seat < 0) { session.close(); links.delete(session); return notify("Invitation arrivée trop tard."); }
            notify("Joueur connecté.");
        },
        onMessage: (msg) => {
            if (msg?.type !== "bye") return G.host?.receive(seat, msg);
            session.close(); // l'invité annonce son départ : plus fiable que la fermeture WebRTC
            links.delete(session);
            G.host?.leave(seat);
            notify("Un joueur s'est déconnecté.");
        },
        onClose: () => {
            links.delete(session);
            if (pending === session) { pending = null; showOverlay(null); return notify("La connexion a échoué."); }
            G.host?.leave(seat);
            notify("Un joueur s'est déconnecté.");
        },
    });
    links.add(session);
    pending = session;
    showOverlay("invite");
    $("offer-text").value = $("paste-answer").value = "";
    $("qr-offer").textContent = "";
    $("pair-status").textContent = "Création de l'invitation...";
    try {
        const offer = await session.createOffer();
        if (mine !== pairToken || pending !== session) return;
        BN.QR.render($("qr-offer"), offer);
        $("offer-text").value = offer;
        $("pair-status").textContent = "Envoie ce code à l'invité, puis colle sa réponse.";
    } catch (err) {
        if (mine === pairToken) { cancelInvite(); notify("Échec : " + err.message); }
    }
}

async function acceptAnswer(text) {
    BN.QR.stop();
    if (!pending) return;
    try {
        $("pair-status").textContent = "Connexion...";
        await pending.acceptAnswer(text);
    } catch (err) {
        $("pair-status").textContent = "Réponse invalide : " + err.message;
    }
}

// ----- invité -----
function joinMenu() {
    returnToMenu();
    $("answer-zone").hidden = true;
    $("join-status").textContent = "Scanne ou colle l'invitation de l'hôte.";
    showOverlay("join");
}

async function acceptOffer(text) {
    BN.QR.stop();
    G.uplink?.close(); // nouvel essai après une erreur
    const mine = ++pairToken;
    const session = BN.Network.createSession({
        onOpen: () => { showOverlay(null); state = "Setup"; notify("Connecté. Choisis ton navire."); },
        onMessage: clientReceive,
        onClose: () => returnToMenu("Connexion avec l'hôte perdue."),
    });
    G.uplink = session;
    try {
        const answer = await session.acceptOffer(text);
        if (mine !== pairToken) return;
        BN.QR.render($("qr-answer"), answer);
        $("answer-text").value = answer;
        $("answer-zone").hidden = false;
        $("join-status").textContent = "Renvoie cette réponse à l'hôte.";
    } catch (err) {
        if (mine === pairToken) $("join-status").textContent = "Invitation invalide : " + err.message;
    }
}

function scanInto(videoId, textId, handler) {
    BN.QR.scan($(videoId), (data) => { $(textId).value = data; handler(data); })
        .catch((err) => { $("pair-status").textContent = $("join-status").textContent = `Caméra indisponible (${err.message}). Utilise le copier-coller.`; });
}

async function copyText(textId) {
    try {
        await navigator.clipboard.writeText($(textId).value);
    } catch {
        $(textId).select();
    }
}

$("btn-cancel").onclick = cancelInvite;
$("btn-join-cancel").onclick = () => returnToMenu();
$("copy-offer").onclick = () => copyText("offer-text");
$("copy-answer").onclick = () => copyText("answer-text");
$("scan-answer").onclick = () => scanInto("video-answer", "paste-answer", acceptAnswer);
$("scan-offer").onclick = () => scanInto("video-offer", "paste-offer", acceptOffer);
$("submit-answer").onclick = () => acceptAnswer($("paste-answer").value);
$("submit-offer").onclick = () => acceptOffer($("paste-offer").value);

// Onglet fermé ou rechargé : prévenir l'hôte tout de suite.
window.addEventListener("pagehide", () => {
    G.uplink?.send({ type: "bye" });
    returnToMenu();
});
