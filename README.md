# Naval Combat 6 — combat naval 2D en temps réel (Canvas), 6 joueurs

Version 6 joueurs : carte 6000×6000, 14 îles, 6 départs (4 coins + milieu des bords haut et bas), modes équipes 3v3 et 2v2v2, et deathmatch. Réglages dans `config.js` (`PLAYERS`, `TEAM_SIZE`, `SPAWNS`, `WORLD`, `ISLANDS`).

Ouvre `index.html`. Solo contre 5 bots, ou 2–6 joueurs en ligne : l'hôte choisit « Héberger », un **code de 5 caractères** s'affiche dans le salon ; les autres choisissent « Rejoindre avec un code » et le tapent. Fini le QR / copier-coller.

## Commandes
| | |
|---|---|
| Z/W ou ↑ / S ou ↓ | manette des gaz (progressive, marche arrière limitée) |
| Q/A ou ← / D ou → | barre (progressive, se recentre) |
| Souris | oriente les tourelles |
| Clic gauche (maintenu) ou Espace | tirer |
| 1 / 2 / 3 (ou E) | arme : canons / missiles / torpilles (touches physiques, valables en AZERTY) |
| X | plonger / remonter (sous-marin) |
| Molette | zoom 0,4× à 2,2× (la caméra se décale vers la souris) ; réglable dans `camera.js` (`minZoom`, `maxZoom`) |
| M | couper / rétablir le son (mémorisé) |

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

## Missiles, torpilles, sous-marin
- **Munitions limitées** (sans réapprovisionnement) : canons illimités ; missiles et salves de torpilles par classe (voir `ARMS` dans `config.js`). Chaque arme a son rechargement.
- **Missile** (portée 2400 u, 340 u/s) : guidé sur un navire en surface proche du point visé *si* le tireur le voit ou l'a identifié au radar (écho ≥ 2) ; sinon il explose au point visé. Le panache trahit le tireur.
- **Torpille** : salve de 3 en éventail, 80 u/s, trajectoire droite, 1800 u, touche aussi les navires plongés, s'arrête sur les îles. Elle est visible (sillage) à moins de 1400 u.
- **Zone de dégâts élargie** : explosion de zone (missile 140 u, torpille 170 u de rayon ; la coque fait ~15 u de large). Dégâts pleins dans le noyau (35 % du rayon), puis décroissance linéaire jusqu'à 40 % au bord. Le viseur affiche le cercle touché ; l'explosion aussi. Elle blesse aussi le tireur (pas de camps).
- **Sous-marin** : plongée progressive (5 s). Plongé : invisible au radar, intouchable par obus et missiles, vu à l'œil à 220 u seulement, mais radar coupé (il ne garde que son **sonar**), plus lent, torpilles seulement. Les autres navires ont un sonar plus ou moins long pour le détecter de près.
- Bots : torpilles/missiles comptés et espacés ; le sous-marin plonge quand l'ennemi est proche et remonte s'il n'a plus de torpilles.

## Îles, réparation, mode 3v3
- **Îles = abris** : elles arrêtent la vue, le radar, le sonar et les obus (un obus tiré à travers une île s'y écrase). Les missiles et torpilles s'y détruisent déjà. Il suffit de se placer de l'autre côté.
- **Réparation** : après 6 s sans dégâts la coque se répare (0,8 % des PV max/s) ; **à l'abri** (à moins de 350 u d'une île et aucun ennemi à moins de 2400 u n'a de ligne de vue) c'est 3 %/s. Le HUD affiche « réparation » ou « À L'ABRI ». Les munitions, elles, ne se régénèrent pas.
- **3v3** : choisi par l'hôte dans le salon (bouton « Mode »). Sièges 0-2 (bord du haut) contre 3-5 (bord du bas), couleurs bleues contre rouges. **Vision et échos radar partagés**, alliés toujours visibles (flèches au bord de l'écran, points cyan sur le radar), **pas de tir ami** (obus, missiles, torpilles et explosions de zone traversent/épargnent les alliés ; le tireur reste exposé à sa propre zone). Victoire quand une seule équipe reste ; au temps, l'équipe avec le plus de coque.
- Bots : très touchés (< 35 % PV), ils filent derrière l'île la plus proche et y restent jusqu'à 75 % ; en 3v3 ils ne visent jamais un allié.

## Modes de jeu (bouton « Mode » de l'hôte dans le salon)
- **Chacun pour soi** : dernier navire à flot.
- **3v3** : sièges 0-2 (bord du haut) contre 3-5 (bord du bas).
- **2v2v2** : trois équipes de deux (bleue, rouge, verte) : sièges 0-1, 2-3, 4-5. Vision et radar partagés, pas de tir ami.
- **Deathmatch** : chacun pour soi, sans élimination. Coulé, on choisit un autre navire (6 boutons) et on réapparaît après `DM_RESPAWN` = 8 s au départ le plus éloigné des ennemis, protégé `SPAWN_SHIELD` = 3 s (bulle bleue, aucun dégât). Les bots réapparaissent avec une classe au hasard. Fin : `DM_KILLS` = 8 victimes, ou le plus de victimes (puis le moins de morts) après `DM_TIME` = 600 s. Munitions et PV sont ceux du nouveau navire. Moteur : `world.dm`, `setRespawnClass`, `spawn` (événement) ; message client → hôte `{ type:"respawn", cls }`.

## Porte-avions
Classe `porteavions` : 1800 PV, 18 nœuds max, canons faibles. Il **voit toute la carte** (tous les navires, positions exactes, sauf les sous-marins plongés ; les îles ne bloquent pas ; la vision est partagée avec ses alliés en équipe). Touche **2** = **frappe aérienne** (8 munitions, rechargement 8 s) : zone de 150 u visée n'importe où, impact **5 s** après (cercle d'alerte rouge et sirène pour ceux qui sont à moins de 2000 u, avions visibles), 190 dégâts dégressifs, seulement sur les navires en surface (un sous-marin plongé est épargné). Pas de missiles ni de torpilles. Il peut dézoomer jusqu'à voir toute la carte ; la mini-carte en bas à droite permet de **cliquer pour frapper**. Les bots esquivent les frappes avec retard (ils ne réagissent qu'aux 3 dernières secondes) ; un porte-avions bot fuit les ennemis proches, se met à l'abri et frappe l'ennemi le plus lent. Réglages : `CLASSES.porteavions` et `STRIKE` dans `config.js`.

## Missile téléguidé et réapprovisionnement
- **Porte-avions : missile téléguidé** (`GUIDED`, 6 munitions, touche **3**) : 900 u/s, portée 3600 u, 140 dégâts, zone 110 u, rechargement 5 s. Épargne les navires plongés, comme les missiles.
- **Sous-marin : torpille téléguidée** (`GUIDED_TORP`, 3 munitions, touche **4**) : 700 u/s, portée 3000 u, 150 dégâts, zone 120 u, rechargement 9 s. Elle est sous l'eau : **tirable en plongée**, touche tout navire **même plongé**, et s'écrase sur les îles (comme une torpille).
- Dans les deux cas elle tourne en vol (2,6 / 2,2 rad/s) vers le **curseur** du pilote et la caméra la suit tant qu'elle vole. Si le pilote est coulé, elle file droit. Les bots les utilisent et les dirigent sur leur cible.
- **Réapprovisionnement** : quand la coque repasse à 100 % PV après avoir été touchée, les munitions spéciales (missiles, torpilles, frappes, téléguidés) sont remplies (message « munitions réapprovisionnées »). Un navire jamais touché n'est pas réapprovisionné.

## Sons
`audio.js` (objet global `Sound`) synthétise tous les effets avec Web Audio : aucun fichier audio. Tirs, impacts, plouf, explosions, lancements missile/torpille, naufrage, bip radar (plus aigu selon le verrouillage), plongée, moteur continu lié à la vitesse, clics d'interface, jingle de fin. Volume et panoramique dépendent de la distance au navire du joueur (`Sound.setListener`), 28 voix max. Le navigateur exige un premier clic ou une touche avant de jouer du son. `M` coupe le son.

## Réglages utiles
- **Précision des bots** : `BOT` dans `config.js` (`skillMin/Max`, `aimErr`, `leadErr`). Plus bas = bots plus approximatifs ; toute baisse favorise les navires rapides, rééquilibre les classes avec la simulation (`tests/sim_naval.js`).
- **Zoom** : `minZoom` à 0,4 (au lieu de 0,22) pour que les navires restent lisibles ; zoom initial 1,0.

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
- Équilibrage mesuré avec des bots (160 parties) : victoires entre ~25 % et ~32 % pour les navires de surface, ~10 % pour le sous-marin (les bots l'exploitent mal ; un humain fait mieux) ; un humain tirera mieux parti de l'Éclaireur (radar 3300 u). Parties de ~3 min.
- Testé sous Chromium (solo, 4 pages WebRTC via un serveur PeerJS local, salle pleine, mauvais code, départ d'un invité, nouvelle partie, départ de l'hôte). **Le serveur public PeerJS n'a pas pu être testé depuis mon environnement** : s'il est indisponible, le salon affiche « Serveur de mise en relation injoignable ». Pas testé sur Safari/Firefox.

## Tests
`node tests/t_phys.js`, `t_world.js`, `t_host.js`, `t_arms.js`, `t_teams.js`, `t_dm.js`, `t_carrier.js`, `t_guided.js` ; `DM=1 node tests/sim_naval.js . 1 20` pour le deathmatch ; `TEAMS=3 node tests/sim_naval.js . 1 60` pour simuler le 3v3 ; `node tests/sim_naval.js . <graine> <parties>` (bots contre bots).
(les scripts attendent le dossier du jeu : adapte le chemin en tête de fichier si besoin.)
