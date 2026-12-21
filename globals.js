/**
 * globals.js — Canvas, entrées (clavier / souris / tactile) et raccourcis partagés par
 * l'interface. Style « variables globales » de ta base. Chargé après le moteur (BN.*).
 *
 * Les touches sont stockées en minuscules ET sous leur nom exact : `keys.w`, `keys.arrowup`.
 * Le pilotage fonctionne en AZERTY (Z Q S D) comme en QWERTY (W A S D) et avec les flèches.
 */
const Cfg = BN.Config;
const U = BN.Util;
const WORLD = Cfg.WORLD;
const PLAYER_COLORS = [[90, 160, 255], [240, 100, 100], [90, 215, 140], [240, 205, 90], [200, 130, 255], [255, 150, 200], [255, 160, 70], [120, 220, 230]]; // un par siège
const CORNER_NAMES = ["en haut à gauche", "en haut au milieu", "en haut à droite", "en bas à droite", "en bas au milieu", "en bas à gauche"];
const nameEdit = { on: false }; // saisie du nom dans le salon (touches captées par le clavier global)
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const min = Math.min;
const max = Math.max;

let SCREEN_WIDTH;
let SCREEN_HEIGHT;
let DPR = 1;

function resizeCanvas() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    SCREEN_WIDTH = window.innerWidth;
    SCREEN_HEIGHT = window.innerHeight;
    canvas.width = Math.round(SCREEN_WIDTH * DPR);
    canvas.height = Math.round(SCREEN_HEIGHT * DPR);
    canvas.style.width = SCREEN_WIDTH + "px";
    canvas.style.height = SCREEN_HEIGHT + "px";
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();

// Clavier : `keys` = touche tenue, `pressed` = touches enfoncées pendant cette image
const keys = {};
const pressed = new Set();
let spacePressedAt = -1e9; // pour « verrouiller » un tir très bref jusqu'au prochain envoi

document.addEventListener("keydown", (e) => {
    Sound.unlock(); // le navigateur n'autorise le son qu'après un geste de l'utilisateur
    if (overlayOpen || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (nameEdit.on) { // saisie du nom : tout est capté, rien n'arrive au jeu
        if (e.key === "Backspace") G.name = G.name.slice(0, -1);
        else if (e.key === "Enter" || e.key === "Escape") nameEdit.on = false;
        else if (e.key.length === 1 && G.name.length < 14 && /[\p{L}\p{N} _.\-]/u.test(e.key)) G.name += e.key;
        e.preventDefault(); return;
    }
    keys[e.key] = keys[e.key.toLowerCase()] = keys[e.code] = true;
    if (!e.repeat) {
        pressed.add(e.key);
        pressed.add(e.key.toLowerCase());
        pressed.add(e.code); // « Digit1 », « KeyX »... indépendant de la disposition du clavier
        if (e.key === " ") spacePressedAt = performance.now();
    }
    if (e.key.startsWith("Arrow") || e.key === " ") e.preventDefault();
});

document.addEventListener("keyup", (e) => {
    keys[e.key] = keys[e.key.toLowerCase()] = keys[e.code] = false;
});

window.addEventListener("blur", () => {
    for (const k in keys) keys[k] = false;
    mouseDown = false;
});

// Souris
let mouseX = -1; // hors écran tant que la souris n'a pas bougé (sinon elle survole une option du menu)
let mouseY = -1;
let click = null;        // { x, y } si clic gauche pendant cette image (consommé par button())
let mouseDown = false;   // bouton gauche maintenu (tir continu)
let mouseDownAt = -1e9;  // instant du dernier appui (tir bref)
let wheelSteps = 0;      // molette cumulée pendant cette image (zoom de la caméra)

document.addEventListener("mousemove", (m) => { mouseX = m.clientX; mouseY = m.clientY; });
canvas.addEventListener("mousedown", (e) => {
    Sound.unlock();
    if (e.button !== 0) return;
    click = { x: e.clientX, y: e.clientY };
    mouseDown = true;
    mouseDownAt = performance.now();
});
document.addEventListener("mouseup", (e) => { if (e.button === 0) mouseDown = false; });
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("wheel", (e) => { e.preventDefault(); wheelSteps += Math.sign(e.deltaY); }, { passive: false });

// Écran tactile : un appui = un clic (le pilotage au doigt n'est pas géré)
canvas.addEventListener("touchstart", (e) => {
    Sound.unlock();
    e.preventDefault();
    const t = e.touches[0];
    mouseX = t.clientX; mouseY = t.clientY;
    click = { x: t.clientX, y: t.clientY };
}, { passive: false });

const ThemeColors = {
    font: [15, 17, 23],
    title: [255, 255, 255],
    text: [200, 200, 200],
    sel_text: [200, 220, 200],
};

// Boucle
let running = true;
let state = "Menu";
let deltaTime = 0; // durée réelle de l'image précédente (s)
let radarAngle = 0; // petit balayage décoratif du menu

// Menu
let selectedOption = 0;
const options = ["Jouer (solo contre 5 bots)", "Héberger (en ligne, avec un code)", "Rejoindre avec un code", "Comment jouer", "Crédits"];
