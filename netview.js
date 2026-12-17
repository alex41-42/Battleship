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
};
const INTERP_DELAY = 0.1;
const nowSec = () => performance.now() / 1000;

function viewReset() {
    Object.assign(V, { init: null, me: null, world: null, radar: { a: 0, contacts: [] }, board: [], over: false, winner: null,
        timeLeft: 0, snapT: 0, offset: null, lastEvent: 0, acc: 0, feed: [], got: false });
    V.others.clear();
    FX.reset();
}

function viewInit(msg) {
    viewReset();
    V.init = msg;
    V.world = { size: msg.size, islands: msg.islands };
    const p = msg.players[V.seat], sp = Cfg.SPAWNS[V.seat];
    V.me = BN.Ship.createShip(V.seat, { name: p.name, cls: p.cls }, sp);
    V.me.id = V.seat;
}

const clsOf = (seat) => V.init?.players[seat]?.cls;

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
    const me = V.me, s = m.self;
    const err = Math.hypot(s.x - me.x, s.y - me.y);
    if (err > 150 || !s.alive || !me.alive) { me.x = s.x; me.y = s.y; me.h = s.h; me.vx = s.vx; me.vy = s.vy; me.w = s.w; me.thr = s.thr; me.rud = s.rud; }
    else {
        const k = 0.15;
        me.x += (s.x - me.x) * k; me.y += (s.y - me.y) * k;
        me.h = U.wrap(me.h + U.wrap(s.h - me.h) * k);
        me.vx += (s.vx - me.vx) * k; me.vy += (s.vy - me.vy) * k; me.w += (s.w - me.w) * k;
        me.thr += (s.thr - me.thr) * k; me.rud += (s.rud - me.rud) * k;
    }
    me.hp = s.hp; me.alive = s.alive;
    me.rel = s.rel.slice();
    s.tur.forEach((a, i) => { if (Math.abs(U.wrap(a - me.tur[i])) > 0.3) me.tur[i] = a; });

    // --- autres : on empile des échantillons
    const seen = new Set();
    for (const sh of m.ships) {
        if (sh.id === V.seat) continue;
        seen.add(sh.id);
        let o = V.others.get(sh.id);
        if (!o) V.others.set(sh.id, o = { samples: [], cls: clsOf(sh.id), seenAt: 0, visible: true });
        o.samples.push({ t: m.t, x: sh.x, y: sh.y, h: sh.h, vx: sh.vx, vy: sh.vy, w: sh.w, hp: sh.hp, alive: sh.alive, tur: sh.tur });
        if (o.samples.length > 12) o.samples.shift();
        o.seenAt = local; o.visible = true;
    }
    for (const [id, o] of V.others) if (!seen.has(id)) o.visible = false;

    V.radar = m.radar; V.board = m.board; V.over = m.over; V.winner = m.winner; V.timeLeft = m.timeLeft;

    // --- événements (dédoublonnés par identifiant)
    const info = { me: V.seat, shipInfo, cls: clsOf };
    for (const e of m.events) {
        if (e.id <= V.lastEvent) continue;
        V.lastEvent = e.id;
        FX.event(e, info);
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
        BN.Ship.stepShip(me, input, step, V.world);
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
            s = { x: U.lerp(p.x, q.x, k), y: U.lerp(p.y, q.y, k), h: U.lerpAngle(p.h, q.h, k), hp: q.hp, alive: q.alive, tur: q.tur.map((t, j) => U.lerpAngle(p.tur[j], t, k)) };
        }
        const alpha = o.visible ? 1 : Math.max(0, 1 - (local - o.seenAt - 0.2) / 0.5); // fondu quand perdu de vue
        const last = a[a.length - 1];
        if (alpha > 0 && last.alive) out.push({ id, self: false, cls: o.cls, alpha, hp: last.hp, alive: last.alive, s });
    }
    return out;
}
