/**
 * netview.js — Ce que le client sait du combat, reconstruit à partir des instantanés.
 *
 *  • Mon navire : PRÉDIT localement avec les mêmes stepShip/stepTurrets que l'hôte, pour
 *    qu'il réagisse sans attendre le réseau. À chaque instantané, on le recale en douceur
 *    (15 %) vers la position de l'hôte, ou d'un coup si l'écart dépasse 150 u.
 *  • Les autres navires : INTERPOLÉS entre deux instantanés, avec 100 ms de retard, pour un
 *    mouvement fluide malgré 20 Hz. Au-delà du dernier échantillon : extrapolation ≤ 0,25 s.
 *  • Radar, tableau, événements : copiés du dernier instantané.
 */
const V = {
    init: null, seat: -1, me: null, world: null,
    others: new Map(),   // id → { samples[], cls, seenAt }
    radar: { a: 0, contacts: [] }, board: [], over: false, winner: null, timeLeft: 0,
    snapT: 0, offset: null, lastEvent: 0, acc: 0, feed: [], got: false,
    pings: new Map(),            // id d'écho → date du dernier ping entendu
    proj: { list: [], at: 0 },   // missiles et torpilles du dernier instantané (extrapolés à l'affichage)
};
const INTERP_DELAY = 0.1;
const nowSec = () => performance.now() / 1000;

function viewReset() {
    Object.assign(V, { init: null, me: null, world: null, radar: { a: 0, contacts: [] }, board: [], over: false, winner: null,
        timeLeft: 0, snapT: 0, offset: null, lastEvent: 0, acc: 0, feed: [], got: false, ctf: null, objs: [], proj: { list: [], at: 0 } });
    V.others.clear(); V.pings.clear(); V.endPlayed = false;
    FX.reset();
}

function viewInit(msg) {
    viewReset();
    V.init = msg;
    V.world = { size: msg.size, islands: msg.islands };
    const p = msg.players[V.seat], sp = { x: p.x, y: p.y, h: p.h };
    V.me = BN.Ship.createShip(V.seat, { name: p.name, cls: p.cls }, sp);
    V.me.id = V.seat;
}

/** Classe actuelle d'un siège (elle change à chaque réapparition en deathmatch). */
const clsOf = (seat) => V.board[seat]?.cls ?? V.init?.players[seat]?.cls;

/** Position courante d'un navire pour les effets (moi : prédite ; autre : dernier échantillon). */
function shipInfo(seat) {
    if (seat === V.seat && V.me) return { x: V.me.x, y: V.me.y, h: V.me.h, tur: V.me.tur, cls: clsOf(seat) };
    const o = V.others.get(seat);
    const s = o && o.samples[o.samples.length - 1];
    return s ? { x: s.x, y: s.y, h: s.h, tur: s.tur, cls: clsOf(seat) } : null;
}

function viewOnSnap(m) {
    if (!V.init) return;
    V.got = true;
    const local = nowSec();
    const off = local - m.t;
    V.offset = V.offset == null || Math.abs(off - V.offset) > 0.5 ? off : V.offset + (off - V.offset) * 0.1;
    V.snapT = m.t;

    // --- moi : recalage doux
    V.board = m.board; // d'abord : clsOf() s'y appuie
    const s = m.self;
    if (s.cls && s.cls !== V.me.clsId) { // réapparition avec un autre navire : on repart d'un navire neuf à la position de l'hôte
        V.me = BN.Ship.createShip(V.seat, { name: V.me.name, cls: s.cls }, { x: s.x, y: s.y, h: s.h });
        V.me.id = V.seat; V.me.depth = s.depth;
    }
    const me = V.me;
    const err = Math.hypot(s.x - me.x, s.y - me.y);
    if (err > 150 || !s.alive || !me.alive) { me.x = s.x; me.y = s.y; me.h = s.h; me.vx = s.vx; me.vy = s.vy; me.w = s.w; me.thr = s.thr; me.rud = s.rud; }
    else {
        const k = 0.15;
        me.x += (s.x - me.x) * k; me.y += (s.y - me.y) * k;
        me.h = U.wrap(me.h + U.wrap(s.h - me.h) * k);
        me.vx += (s.vx - me.vx) * k; me.vy += (s.vy - me.vy) * k; me.w += (s.w - me.w) * k;
        me.thr += (s.thr - me.thr) * k; me.rud += (s.rud - me.rud) * k;
    }
    me.flag = s.flag ?? null; me.dep = s.dep || [0, 0, 0, 0]; me.drel = s.drel || 0;
    me.hp = s.hp; me.alive = s.alive; me.shield = s.sh; me.respawn = s.respawn ?? 0; me.next = s.next;
    me.rel = s.rel.slice();
    me.ammo = s.ammo; me.wrel = s.wrel; me.regen = s.regen;                       // munitions : l'hôte fait foi
    me.depth += (s.depth - me.depth) * 0.15;                  // la plongée est aussi prédite localement
    if (Math.abs(s.depth - me.depth) > 0.3) me.depth = s.depth;
    s.tur.forEach((a, i) => { if (Math.abs(U.wrap(a - me.tur[i])) > 0.3) me.tur[i] = a; });

    // --- autres : on empile des échantillons
    const seen = new Set();
    for (const sh of m.ships) {
        if (sh.id === V.seat) continue;
        seen.add(sh.id);
        let o = V.others.get(sh.id);
        if (!o) V.others.set(sh.id, o = { samples: [], cls: clsOf(sh.id), seenAt: 0, visible: true });
        o.cls = clsOf(sh.id) ?? o.cls;
        o.samples.push({ t: m.t, sh: sh.sh, x: sh.x, y: sh.y, h: sh.h, vx: sh.vx, vy: sh.vy, w: sh.w, hp: sh.hp, alive: sh.alive, tur: sh.tur, depth: sh.depth });
        if (o.samples.length > 12) o.samples.shift();
        o.seenAt = local; o.visible = true;
    }
    for (const [id, o] of V.others) if (!seen.has(id)) o.visible = false;

    V.proj = { list: m.proj, at: local };
    // bip de radar : un écho dont le dernier ping est plus récent que celui déjà connu
    for (const c of m.radar.contacts) {
        const at = m.t - c.age, prev = V.pings.get(c.id);
        if (prev === undefined || at > prev + 0.5) { V.pings.set(c.id, at); Sound.ping(c.lock); }
    }
    V.weather = m.weather || []; V.simT = m.t;
    V.ctf = m.ctf || null; V.objs = m.objs || [];
    V.radar = m.radar; V.over = m.over; V.winner = m.winner; V.timeLeft = m.timeLeft;

    // --- événements (dédoublonnés par identifiant)
    const info = { me: V.seat, shipInfo, cls: clsOf, me_x: V.me.x, me_y: V.me.y };
    for (const e of m.events) {
        if (e.id <= V.lastEvent) continue;
        V.lastEvent = e.id;
        FX.event(e, info);
        if (e.type === "flag") V.feed.push({ text: flagText(e), at: local, seat: e.by });
        if (e.type === "sink") V.feed.push({ text: `${V.board[e.by]?.name ?? "?"} a coulé ${V.board[e.seat]?.name ?? "?"}`, at: local, seat: e.by });
    }
    V.feed = V.feed.filter((f) => local - f.at < 8).slice(-5);
}

/** Prédiction de mon navire (pas fixes) avec mes ordres courants. */
function viewPredict(dt, input) {
    const me = V.me;
    if (!me || !me.alive) return;
    V.acc += Math.min(dt, 0.1);
    const step = 1 / Cfg.TICK;
    while (V.acc >= step) {
        V.simT = (V.simT || 0) + step;
        BN.Ship.stepShip(me, input, step, V.world, { list: V.weather, t: V.simT });
        BN.Ship.stepTurrets(me, input.aim, step);
        V.acc -= step;
    }
}

/** Liste des navires à dessiner maintenant (avec position interpolée). */
function viewShips() {
    const out = [];
    if (V.me) out.push({ id: V.seat, self: true, cls: clsOf(V.seat), alpha: 1, hp: V.me.hp, alive: V.me.alive, s: V.me });
    const rt = nowSec() - (V.offset ?? 0) - INTERP_DELAY, local = nowSec();
    for (const [id, o] of V.others) {
        const a = o.samples;
        if (!a.length) continue;
        let s;
        if (rt <= a[0].t) s = a[0];
        else if (rt >= a[a.length - 1].t) { // extrapolation courte
            const l = a[a.length - 1], d = Math.min(rt - l.t, 0.25);
            s = { ...l, x: l.x + l.vx * d, y: l.y + l.vy * d, h: l.h + l.w * d };
        } else {
            let i = a.length - 2;
            while (i > 0 && a[i].t > rt) i--;
            const p = a[i], q = a[i + 1], k = (rt - p.t) / (q.t - p.t || 1);
            s = { x: U.lerp(p.x, q.x, k), y: U.lerp(p.y, q.y, k), h: U.lerpAngle(p.h, q.h, k), hp: q.hp, alive: q.alive, sh: q.sh, depth: U.lerp(p.depth, q.depth, k), tur: q.tur.map((t, j) => U.lerpAngle(p.tur[j], t, k)) };
        }
        const alpha = o.visible ? 1 : Math.max(0, 1 - (local - o.seenAt - 0.2) / 0.5); // fondu quand perdu de vue
        const last = a[a.length - 1];
        if (alpha > 0 && last.alive) out.push({ id, self: false, cls: o.cls, alpha, hp: last.hp, alive: last.alive, s });
    }
    return out;
}

/** Missiles et torpilles à dessiner : dernier instantané + extrapolation (vitesse × temps écoulé, ≤ 0,2 s). */
function viewProjectiles() {
    const dt = Math.min(nowSec() - V.proj.at, 0.2);
    return V.proj.list.map((p) => ({ ...p, x: p.x + p.vx * dt, y: p.y + p.vy * dt }));
}

// ----- équipes : choisies dans le salon (4v4, drapeau, 3v3, 2v2v2) -----
const TEAM_COLORS = [[[90, 160, 255], [110, 225, 255], [150, 130, 255], [190, 205, 255]], [[240, 100, 100], [255, 165, 80], [255, 120, 180], [255, 205, 120]], [[90, 215, 140], [225, 235, 90], [150, 235, 90], [120, 225, 200]]]; // bleus, rouges, verts
const TEAM_NAMES = ["bleue", "rouge", "verte"], TEAM_TEXT = [[110, 190, 255], [255, 130, 110], [120, 230, 150]];
/** Taille d'équipe en cours (0 = chacun pour soi, 2 = 2v2v2, 3 = 3v3, 4 = 4v4 / drapeau). */
const teamSize = () => Number(V.init ? V.init.teams : G.teams) || 0;
/** Deathmatch / capture du drapeau en cours (ou choisis dans le salon). */
const dmOn = () => Boolean(V.init ? V.init.dm : G.dm);
const ctfOn = () => Boolean(V.init ? V.init.ctf : G.ctf);
/** Les morts réapparaissent (deathmatch, drapeau). */
const respawnOn = () => dmOn() || ctfOn();
const modeLabel = (n = teamSize(), dm = dmOn(), ctf = ctfOn()) => (dm ? "deathmatch" : ctf ? "capture du drapeau" : n === 4 ? "4v4" : n === 3 ? "3v3" : n === 2 ? "2v2v2" : "chacun pour soi");
const teamsOn = () => teamSize() > 0;
const teamCountOf = (n = teamSize()) => (n === 2 ? 3 : 2);
/**
 * Équipes prévues par le salon (même règle que l'hôte au lancement) : choix explicites d'abord, puis les
 * humains indécis et les bots comblent, en préférant leur équipe d'origine (siège / taille d'équipe).
 */
function lobbyPlan(lobby, n, cap) {
    const team = [], slot = [];
    if (n > 0) {
        const nt = teamCountOf(n), count = Array(nt).fill(0);
        for (let i = 0; i < cap; i++) { const t = lobby[i]?.team; team[i] = Number.isInteger(t) ? t : null; if (team[i] != null) count[team[i]]++; }
        const order = [...Array(cap).keys()].sort((a, b) => Number(!lobby[a]) - Number(!lobby[b]));
        for (const k of order) if (team[k] == null) { const pref = Math.min(nt - 1, Math.floor(k / n)), t = count[pref] < n ? pref : count.indexOf(Math.min(...count)); team[k] = t; count[t]++; }
        for (let i = 0; i < cap; i++) slot[i] = team.slice(0, i).filter((x) => x === team[i]).length;
    }
    return { team, slot };
}
const teamOf = (seat) => (!teamsOn() ? seat : V.board[seat]?.team ?? V.init?.players?.[seat]?.team ?? G.plan.team[seat] ?? Math.floor(seat / teamSize()));
const slotOf = (seat) => V.init?.players?.[seat]?.slot ?? G.plan.slot[seat] ?? seat % (teamSize() || 1);
const isAlly = (seat) => seat !== V.seat && teamsOn() && teamOf(seat) === teamOf(V.seat);
/** Couleur d'un siège : couleur de coin en chacun pour soi, nuance d'équipe en équipes. */
const seatColor = (seat) => (teamsOn() ? TEAM_COLORS[teamOf(seat)][slotOf(seat) % 4] : PLAYER_COLORS[seat]);

/** Texte du fil d'actualité pour un événement de drapeau. */
function flagText(e) {
    const who = e.by != null ? V.board[e.by]?.name ?? "?" : "", flag = "le drapeau " + TEAM_NAMES[e.team];
    return e.what === "pickup" ? `${who} a pris ${flag}` : e.what === "drop" ? `${flag} est tombé` : e.what === "capture" ? `${who} a capturé ${"le drapeau " + TEAM_NAMES[1 - e.team]} !` : e.by != null ? `${who} a ramené ${flag}` : `${flag} est revenu à sa base`;
}
