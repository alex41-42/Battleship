# Naval Combat — combat naval 2D en temps réel (Canvas)

Ouvre `index.html`. Solo contre 3 bots, ou 2–4 joueurs en ligne : l'hôte choisit « Héberger », un **code de 5 caractères** s'affiche dans le salon ; les autres choisissent « Rejoindre avec un code » et le tapent. Fini le QR / copier-coller.

## Commandes
| | |
|---|---|
| Z/W ou ↑ / S ou ↓ | manette des gaz (progressive, marche arrière limitée) |
| Q/A ou ← / D ou → | barre (progressive, se recentre) |
| Souris | oriente les tourelles |
| Clic gauche (maintenu) ou Espace | tirer |
| Molette | zoom (la caméra se décale vers la souris) |

## Ce qui a changé par rapport à Battleship 60×60
Grille, tours, flottes et placement sont supprimés. Carte continue de 5000×5000 u, 10 îles (graine partagée),
4 départs dans les coins. L'étoile hôte/invités est conservée ; la connexion par QR manuel est remplacée par des codes de salle (voir Réseau).

## Architecture (moteur sans DOM, testable sous Node)
- `util.js`, `config.js` — maths, tous les réglages (5 classes).
- `ship.js` — physique (vitesse 2D, dérapage, rotation progressive), tourelles, collisions. **Partagé** hôte/clients.
- `world.js` — obus (temps de vol, dispersion, touche si la coque contient l'impact à l'arrivée), dégâts, radar, visibilité, instantanés filtrés par joueur.
- `bot.js` — IA : cherche, rejoint, tourne autour à 0,72× la portée, tire en anticipant, évite îles/bords, se débloque, fuit si presque coulé. Elle n'utilise que `perceive()` (vue + radar), comme un joueur.
- `host.js` — boucle à pas fixe 30 Hz, instantanés 20 Hz, entrées validées, bot de relève si un joueur part.

Interface (variables globales, comme ta base) : `globals`, `camera`, `sea` (vagues sans couture, îles), `sprites` (navires dessinés en code), `fx` (sillages, gerbes, explosions, fumée, épaves), `netview` (interpolation 100 ms des autres navires, prédiction du mien + recalage doux), `hud` (radar circulaire, jauges, viseur, scores), `setup`, `battle`, `menu`, `main`.

## Réseau
`network.js` utilise **PeerJS** (seule dépendance, chargée depuis cdnjs) : son serveur public ne sert qu'à mettre les navigateurs en relation, ensuite les messages passent en direct (WebRTC, fonctionne via Internet). `pairing.js` gère salle, invités et **signaux de vie** (ping toutes les 2 s ; sans nouvelle pendant 7 s, l'invité est remplacé par un bot — un onglet fermé n'est pas toujours signalé par WebRTC).
Serveur perso : définir `window.PEER_OPTIONS = { host, port, path, secure }` avant le chargement (`npx peerjs --port 9000`).
Salle pleine ou partie déjà lancée : l'invité reçoit un refus explicite. `qr.js` est supprimé.

## Radar
Balayage de 3,5 s/tour, nord en haut. Une cible n'est « pingée » que quand le faisceau la croise : écho `?` (1) → classe + vitesse (2) → position fiable (3), puis l'écho s'estompe (9 s). Vue directe 900 u. Tirer te trahit à 1800 u pendant 3,5 s. Le Furtif est vu 2× plus tard.

## Écarts et justifications
- **Nouvelles classes** (Destroyer, Croiseur, Cuirassé, Éclaireur, Furtif) : les anciennes (formes de tir en cases, brouilleur) n'ont plus de sens en temps réel.
- **Vitesse d'obus 600 u/s** : à 900, un tir non anticipé touchait presque toujours ; à 600 il faut mener la cible (le viseur affiche le temps de vol).
- **Fin par le temps** (12 min, plus de coque restante gagne) : sans cases ni zone qui rétrécit, deux navires pourraient s'éviter indéfiniment.
- **Hôte autoritaire** : seul l'hôte simule ; un invité n'envoie que ses touches et son point visé, et ne reçoit que ce qu'il voit ou a détecté.
- **Prédiction + recalage doux** plutôt qu'un rejeu d'entrées numérotées : suffisant à ces vitesses (écart de quelques unités à 50 ms) et bien plus simple.
- Pas de son. Pas de pilotage tactile (le tactile ne sert qu'aux menus).

## Limites connues
- L'onglet de l'hôte doit rester visible : un onglet en arrière-plan ralentit son minuteur et la partie.
- Équilibrage mesuré avec des bots (160 parties) : victoires entre ~10 % (Éclaireur) et ~33 % (Cuirassé) ; un humain tirera mieux parti de l'Éclaireur (radar 3300 u). Parties de ~3 min.
- Testé sous Chromium (solo, 4 pages WebRTC via un serveur PeerJS local, salle pleine, mauvais code, départ d'un invité, nouvelle partie, départ de l'hôte). **Le serveur public PeerJS n'a pas pu être testé depuis mon environnement** : s'il est indisponible, le salon affiche « Serveur de mise en relation injoignable ». Pas testé sur Safari/Firefox.

## Tests
`node tests/t_phys.js`, `t_world.js`, `t_host.js` ; `node tests/sim_naval.js . <graine> <parties>` (bots contre bots).
(les scripts attendent le dossier du jeu : adapte le chemin en tête de fichier si besoin.)
