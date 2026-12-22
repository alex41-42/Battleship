# Naval Combat 6 — combat naval 2D en temps réel (Canvas), 8 joueurs

Combat naval vu du dessus, en temps réel, sur une carte continue de 6000×6000 u (14 îles). Jusqu'à **6 navires** (humains et bots), **7 classes**, **4 modes de jeu**, multijoueur WebRTC par code de salle.

Ouvre `index.html`. Solo contre 5 bots, ou 2 à 6 joueurs en ligne : l'hôte choisit « Héberger », un **code de 5 caractères** s'affiche dans le salon ; les autres choisissent « Rejoindre avec un code » et le tapent. L'hôte choisit le mode avec le bouton « Mode » ; les sièges libres sont pris par des bots.

## Commandes
| | |
|---|---|
| Z/W ou ↑ / S ou ↓ | manette des gaz (progressive, marche arrière limitée) |
| Q/A ou ← / D ou → | barre (progressive, se recentre) |
| Souris | oriente les tourelles ; vise les armes |
| Clic gauche (maintenu) ou Espace | tirer l'arme choisie |
| 1 / 2 / 3 / 4 (ou E pour passer à la suivante) | choisir l'arme (touches physiques, valables en AZERTY), voir le tableau ci-dessous |
| X | plonger / remonter (sous-marin) |
| Molette | zoom 0,4× à 2,2× ; le porte-avions peut dézoomer jusqu'à voir toute la carte |
| M | couper / rétablir le son (mémorisé) |
| Clic sur la mini-carte | (porte-avions) frappe aérienne à cet endroit |

| Touche | Navires de surface | Sous-marin | Porte-avions |
|---|---|---|---|
| 1 | canons | canons | canons |
| 2 | missiles | missiles | **frappe aérienne** |
| 3 | torpilles | torpilles | **missile téléguidé** |
| 4 | **torpille guidée** | **torpille guidée** (tirable plongé) | — |

## Classes
Réglées dans `config.js` (`CLASSES`, munitions dans `ARMS`) : Destroyer (rapide, fragile), Croiseur (équilibré), Cuirassé (lent, résistant, gros canons), Éclaireur (radar très long), Furtif (repéré deux fois plus tard), Sous-marin, Porte-avions.

## Modes de jeu (bouton « Mode » de l'hôte dans le salon)
- **Chacun pour soi** : dernier navire à flot ; au temps (12 min), le plus de coque restante.
- **3v3** : sièges 0-2 (bord du haut) contre 3-5 (bord du bas), bleus contre rouges.
- **2v2v2** : trois équipes de deux (bleue, rouge, verte) : sièges 0-1, 2-3, 4-5.
- En équipe : **vision et échos radar partagés**, alliés toujours visibles (flèches au bord de l'écran, points sur le radar), **pas de tir ami** (obus, missiles, torpilles, frappes et zones épargnent les alliés ; le tireur reste exposé à sa propre zone). Victoire quand une seule équipe reste ; au temps, l'équipe avec le plus de coque.
- **Deathmatch** : chacun pour soi, sans élimination. Coulé, on choisit un autre navire (un bouton par classe) et on réapparaît après `DM_RESPAWN` = 8 s au départ le plus éloigné des ennemis, protégé `SPAWN_SHIELD` = 3 s (bulle bleue, aucun dégât). Les bots réapparaissent avec une classe au hasard. Fin : `DM_KILLS` = 8 victimes, ou le plus de victimes (puis le moins de morts) après `DM_TIME` = 600 s. PV et munitions sont ceux du nouveau navire. Moteur : `world.dm`, `setRespawnClass`, événement `spawn` ; message client → hôte `{ type:"respawn", cls }`.

## Armes
- **Canons** : illimités ; obus à 600 u/s (temps de vol, dispersion). Touche si la coque contient l'impact à l'arrivée ; il faut mener la cible (le viseur donne distance et temps de vol). Les îles arrêtent les obus.
- **Munitions limitées** : missiles, torpilles, frappes et téléguidés dépendent de la classe (`ARMS`). Chaque arme a son rechargement. **Réapprovisionnement** : quand la coque repasse à 100 % de PV après avoir été touchée, toutes les munitions spéciales sont remplies (message « munitions réapprovisionnées »). Un navire jamais touché n'est pas réapprovisionné.
- **Missile** (portée 2400 u, 340 u/s) : guidé sur un navire en surface proche du point visé *si* le tireur le voit ou l'a identifié au radar (écho ≥ 2) ; sinon il explose au point visé. Le panache trahit le tireur. N'atteint pas un sous-marin plongé.
- **Torpille** : salve de 3 en éventail, 80 u/s, trajectoire droite, 1800 u, touche aussi les navires plongés, s'arrête sur les îles. Visible (sillage) à moins de 1400 u.
- **Zones de dégâts** : missile 140 u, torpille 170 u de rayon. Dégâts pleins dans le noyau (35 % du rayon), puis décroissance linéaire jusqu'à 40 % au bord. Le viseur affiche le cercle touché. Elle blesse aussi le tireur (mais pas ses alliés).
- **Missile téléguidé du porte-avions** (`GUIDED`, 6 munitions, touche 3) : 900 u/s, portée 3600 u, 100 dégâts, zone 110 u, rechargement 5 s. N'atteint pas un plongé.
- **Torpille guidée** (`GUIDED_TORP`, **tous les navires sauf le porte-avions**, touche 4) : 700 u/s, portée 3000 u, 150 dégâts, zone 120 u, rechargement 9 s. Munitions : destroyer 2, croiseur 2, cuirassé 2, éclaireur 1, furtif 2, sous-marin 2. Sous l'eau : touche tout navire **même plongé**, s'écrase sur les îles ; le sous-marin peut la **tirer en plongée**.
- Les deux armes guidées tournent en vol (2,6 / 2,2 rad/s) vers le **curseur** du pilote ; la caméra les suit tant qu'elles volent. Si le pilote est coulé, elles filent droit.

## Sous-marin
Plongée progressive (5 s, touche X). Plongé : invisible au radar, intouchable par obus et missiles, vu à l'œil à 220 u seulement, mais radar coupé (il garde son **sonar**), plus lent, torpilles seulement (classique ou guidée). 1100 PV. Les autres navires ont un sonar plus ou moins long pour le détecter de près.

## Porte-avions
Classe `porteavions` : 1800 PV, 18 nœuds max, canons faibles (22 dégâts), aucun missile ni torpille classiques. Il **voit toute la carte** (tous les navires, positions exactes, sauf les sous-marins plongés ; les îles ne bloquent pas ; vision partagée avec ses alliés). Touche **2** = **frappe aérienne** (`STRIKE`) : 8 munitions, rechargement 8 s, zone de 150 u visée n'importe où, impact **5 s** après (cercle d'alerte rouge et sirène pour ceux à moins de 2000 u, avions visibles), 130 dégâts dégressifs, seulement sur les navires en surface. La mini-carte (bas droite) montre tous les navires et les frappes en cours ; un clic dessus lance une frappe. Bots : un porte-avions bot fuit les ennemis proches, se met à l'abri et frappe l'ennemi le plus lent ; les autres bots n'esquivent une frappe que pendant ses 3 dernières secondes.

## Îles, réparation
- **Îles = abris** : elles arrêtent la vue, le radar, le sonar et les obus (missiles et torpilles s'y détruisent). Il suffit de se placer de l'autre côté.
- **Réparation** : après 6 s sans dégâts la coque se répare (0,8 % des PV max/s) ; **à l'abri** (moins de 350 u d'une île et aucun ennemi à moins de 2400 u avec ligne de vue) c'est 3 %/s. Le HUD affiche « réparation » ou « À L'ABRI ».
- Bots : très touchés (< 35 % PV), ils filent derrière l'île la plus proche jusqu'à 75 %.

## Météo et collisions
- **Brouillard / tempête** : un événement apparaît toutes les ~28 s (±14 s), 4 au maximum, dérive en ligne droite 70–110 s avec fondu d'apparition (8 s). Position analytique (`BN.Ship.envAt`) : l'hôte et les clients prédisent la même chose sans synchronisation supplémentaire ; l'instantané transporte la liste.
- Brouillard : vue directe ×(1−0,65·intensité), sonar ×(1−0,5·intensité) (le pire des deux positions, observateur ou cible).
- Tempête : radar et sonar ×(1−0,55·i), vue ×(1−0,3·i), vitesse max −20 %, rotation −30 %, vent (~14 u/s), embardées, dispersion des obus ×(1+0,9·i). Vision globale du porte-avions inchangée.
- **Collision avec une île** : dégâts hôte = (vitesse d'impact − 6) × 3,5 (délai 0,8 s entre deux chocs), événement `crash` (poussière, son, secousse). Aucun dégât sous bouclier de réapparition ni contre le bord de la carte ; un navire achevé par l'île crédite son dernier agresseur (10 s).
- Réglages : `WEATHER` et `CRASH` dans `config.js` ; `weather:false` dans les options du monde désactive la météo. Tests : `tests/t_weather.js`.

## Arme anti-sous-marine (touche 5)
- Torpille autoguidée `ASW` (config.js) : vitesse 420, virage 2,0 rad/s, portée 2400, accrochage 1500 u (×sonar météo), dégâts 170, rayon 110, recharge 7 s. Tirée dans la direction du curseur, elle vise le sous-marin ennemi le plus proche (plongé ou non) ; sans cible elle file droit. Elle ne touche que les sous-marins (les navires de surface sont ignorés), jamais les alliés ni les navires sous bouclier.
- Stock : destroyer 3, autres classes 1 (`asw` dans `ARMS`) ; fait partie du réapprovisionnement à 100 % de coque. Les bots l'utilisent sur un sous-marin identifié à portée.
- Sous-marins plongés : réparation × `SUB_REGEN_MUL` (0,35).
- Tests : `tests/t_asw.js`.

## 4v4, capture du drapeau, nom et équipe
- **8 sièges** (`PLAYERS`) : chacun pour soi et deathmatch à 8, 4v4 et drapeau à 4+4, 3v3 et 2v2v2 restent à 6 (le salon n'ouvre que les sièges du mode ; changer de mode est refusé si un joueur occupe un siège absent du nouveau mode).
- **Nom** : champ dans le salon (14 caractères, lettres/chiffres/espace/`_.-`), mémorisé dans `localStorage` ; le serveur nettoie aussi le nom reçu.
- **Équipe** : « Auto » ou une équipe non complète. Au lancement l'hôte place d'abord les choix, puis les indécis et les bots comblent (équipe d'origine si de la place). L'équipe n'est plus liée au siège : `entry.team` dans `createWorld`, départ via `Config.teamSpawn(nbÉquipes, taille, équipe, rang)`, couleur par équipe + rang.
- **4v4** : `teams = 4` (rangées haut / bas de 4 navires).
- **Capture du drapeau** (`ctf: true`, 4v4, `Config.CTF`, `Config.BASES`) : bases (rayon 300) à y = 1300 / 4700, drapeau au centre ; prise à 120 u par un ennemi en surface ; capture à 230 u de sa base si son drapeau y est ; porteur −12 % de vitesse et visible de tous les joueurs sur toute la carte (drapeaux aussi sur le radar) ; drapeau lâché à la mort du porteur, retour par un allié ou auto après 20 s ; réapparition après 8 s dans son camp avec bouclier ; réparation rapide dans sa base ; fin à 3 captures ou 900 s (égalité possible). Les îles évitent les bases.
- **Bots** : le porteur rentre, 1 équipier sur 4 défend, les autres attaquent par des voies différentes (`ctfGoal` dans bot.js) ; ils tirent librement en route.
- Affichage : `ctffx.js` (bases, drapeaux, score, flèches, carte du porte-avions), événements `flag` globaux. Tests : `tests/t_ctf.js`.

## Équipements déposables (R T F G)
- Stocks (`deploy` dans `ARMS`) = mine de surface, mine anti-sous-marine, radar portatif, tourelle : **[1,1,1,1] pour toutes les classes** (sous-marin compris, qui dépose même plongé), furtif [4,3,2,2], éclaireur [3,2,3,1], porte-avions [4,4,2,3]. Réglages dans `Config.DEPLOY` (armement 3 s, rayons, dégâts, portées, durées de vie, 6 pièces max par type et par propriétaire, 1,5 s entre deux dépôts, dépôt possible en plongée).
- Moteur (`world.js`) : `w.objs`, `w.deploy(ship, k)`, `updateObjs`. Mines : déclenchées par un ennemi (hors alliés et propriétaire) sous le seuil de la coque ; mine de surface = navires en surface, mine A-SM = ships à `depth > 0.3` (via `areaDamage(..., "sub")`). Radar : ajoute les navires de surface ennemis à portée à la perception (partagée en équipe). Tourelle : tire des obus avec avance sur la cible. Explosions ennemies abîment radars et tourelles.
- Réseau : message `input` avec `dseq` (numéro d'ordre) et `dk` (type) ; l'hôte ne dépose qu'une fois par numéro. L'instantané transporte `objs` (les ennemis ne voient un objet que de près : `seen`) et `self.dep`.
- Bots : mines quand un ennemi est proche, tourelle quand blessés, radar au calme. Tests : `tests/t_deploy.js`.
- Interface : barre de vie, boutons d'armes et boutons d'équipements partagent la même largeur (`HUD.panel`), calée entre le radar et la carte du porte-avions : plus de débordement, texte réduit au besoin.

## Radar
Balayage de 3,5 s/tour, nord en haut. Une cible n'est « pingée » que quand le faisceau la croise : écho `?` (1) → classe + vitesse (2) → position fiable (3), puis l'écho s'estompe (9 s). Vue directe 900 u. Tirer te trahit à 1800 u pendant 3,5 s.

## Sons
`audio.js` (objet global `Sound`) synthétise tout avec Web Audio : aucun fichier audio.
- **Chaîne** : voix → balance → `master` → filtre « sous l'eau » → compresseur (pas de saturation quand tout explose) ; envoi vers une **réverbération** synthétique (réponse impulsionnelle générée). Plus un son est loin, plus il est faible, **sourd** (filtre) et **réverbéré**.
- **Armes** : canons en couches (claquement, souffle, coup sourd, grondement), impacts avec résonance métallique, explosions avec éclat, débris et roulement, torpilles, missiles, frappes (sirène, avions, bombes), mines, tourelles déposées, naufrage (bulles, gémissement de coque).
- **Ambiance** : houle et vent en continu (plus forts en tempête, étouffés dans le brouillard), pluie et tonnerre sous l'orage, corne de brume en entrant dans le brouillard.
- **Navire** : moteur à deux oscillateurs et battement d'hélice qui accélère avec la vitesse ; plongée (remous + bulles) et remontée (jet d'air) ; **sous l'eau tout est étouffé** ; alarme de coque sous 25 % ; ping de radar et de sonar.
- **Interface** : clics, sélection, fanfare de drapeau (cuivres), jingle de fin réverbéré. Touche `M` : son coupé. 40 voix max ; le navigateur exige un premier clic ou une touche avant de jouer du son.

## Architecture (moteur sans DOM, testable sous Node)
- `util.js`, `config.js` — maths, tous les réglages.
- `ship.js` — physique (vitesse 2D, dérapage, rotation progressive), tourelles, collisions, profondeur. **Partagé** hôte/clients.
- `world.js` — obus, missiles, torpilles, frappes, zones, radar, visibilité, réparation et réapprovisionnement, équipes, deathmatch, instantanés filtrés par joueur.
- `bot.js` — IA : patrouille, approche, orbite, tir en anticipant avec une précision imparfaite (`BOT`), armes spéciales espacées, plongée, abri, esquive des frappes, comportement du porte-avions.
- `host.js` — boucle à pas fixe 30 Hz, instantanés 20 Hz, entrées validées, mode (équipes / deathmatch), bot de relève si un joueur part.
- `network.js`, `pairing.js` — PeerJS, salle, signaux de vie (voir Réseau).
- `audio.js` — sons synthétisés.
- Interface (variables globales) : `globals`, `camera`, `sea` (vagues, îles), `sprites` (navires dessinés en code), `fx` (sillages, explosions, alertes de frappe, avions), `netview` (interpolation 100 ms des autres navires, prédiction du mien + recalage doux), `hud` (radar, jauges, armes, viseur, mini-carte, scores), `setup`, `battle`, `menu` (aide en 3 pages), `main`.
- Principe réseau : seul l'hôte simule ; un invité n'envoie que ses touches et son point visé, et ne reçoit que ce qu'il voit ou a détecté.

## Réseau
`network.js` utilise **PeerJS** (seule dépendance, chargée depuis cdnjs) : son serveur public ne sert qu'à mettre les navigateurs en relation, ensuite les messages passent en direct (WebRTC). `pairing.js` gère salle, invités et **signaux de vie** (ping toutes les 2 s ; sans nouvelle pendant 7 s, l'invité est remplacé par un bot). Serveur perso : définir `window.PEER_OPTIONS = { host, port, path, secure }` avant le chargement (`npx peerjs --port 9000`). Salle pleine ou partie déjà lancée : refus explicite.

## Réglages utiles (`config.js`)
- Carte : `WORLD`, `ISLANDS`, `SPAWNS`, `PLAYERS`, `TEAM_SIZE`.
- Bots : `BOT` (`skillMin/Max`, `aimErr`, `leadErr`) ; plus bas = plus approximatifs, ce qui favorise les navires rapides.
- Armes : `ARMS`, `MISSILE`, `TORPEDO`, `STRIKE`, `GUIDED`, `GUIDED_TORP`.
- Réparation : `REGEN_DELAY`, `REGEN`, `REGEN_COVER`.
- Deathmatch : `DM_KILLS`, `DM_TIME`, `DM_RESPAWN`, `SPAWN_SHIELD`.
- Zoom : `minZoom`, `maxZoom` dans `camera.js`.

## Écarts et justifications
- **Vitesse d'obus 600 u/s** : à 900, un tir non anticipé touchait presque toujours.
- **Fin par le temps** (12 min) : sans zone qui rétrécit, deux navires pourraient s'éviter indéfiniment. Le deathmatch a sa propre fin (victimes ou 10 min).
- **Prédiction + recalage doux** plutôt qu'un rejeu d'entrées numérotées : suffisant à ces vitesses et bien plus simple.
- **Armes guidées lisant le curseur** : la caméra suit le projectile pour que le pilote le voie ; l'entrée envoyée reste le point visé habituel.
- Pas de pilotage tactile (le tactile ne sert qu'aux menus).

## Limites connues
- L'onglet de l'hôte doit rester visible : un onglet en arrière-plan ralentit son minuteur et la partie.
- Équilibrage mesuré avec des bots (160 parties à 6) : victoires de ~12 % (porte-avions) à ~22 % (croiseur, sous-marin) selon la classe, durée moyenne ~7 min en chacun pour soi ; les bots exploitent moins bien le porte-avions et le sous-marin qu'un humain.
- Testé sous Chromium (solo, 4 pages WebRTC via un serveur PeerJS local, salle pleine, mauvais code, départ d'un invité, nouvelle partie, départ de l'hôte). Le deathmatch et les armes guidées n'ont été testés en réseau que via le moteur hôte (pas à travers un vrai lien WebRTC à 6). **Le serveur public PeerJS n'a pas pu être testé depuis mon environnement** : s'il est indisponible, le salon affiche « Serveur de mise en relation injoignable ». Pas testé sur Safari/Firefox. Les sons n'ont pas pu être écoutés (seulement rendus hors ligne : tous les effets produisent un signal, aucune erreur, pic à 0,66 sans saturation).

## Tests
`node tests/t_phys.js`, `t_world.js`, `t_host.js`, `t_arms.js`, `t_teams.js`, `t_dm.js`, `t_carrier.js`, `t_guided.js`. Simulations de bots : `node tests/sim_naval.js .. <graine> <parties>` (variables `TEAMS=3` ou `TEAMS=2` pour les équipes, `DM=1` pour le deathmatch). Les scripts attendent le dossier du jeu ; lance-les depuis la racine ou adapte le chemin.
