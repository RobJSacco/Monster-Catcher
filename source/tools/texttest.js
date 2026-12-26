#!/usr/bin/env node
// Text layout test (Rob: menus must be readable on small phone screens). Loads the real game in headless Chromium and
// draws the screens that show game text, mostly one representative state each, filled with the data's names and
// descriptions (each on the screens listed here, not on every screen that could show it): dialog pages (signs, NPCs,
// buildings, quests, trainers, items), menus built by the game, every row (title, pause, team options, shops + BUY,
// bag, held items, Inn, tutor, relearner, abilities, sim, catch), summary pages, Index list / entries / move log,
// trainer card, quest log, region map, SCOPE (every encounter table, under its own day or night clock), PC, area
// banners, and battle screens (HUD, menu, move info pages, INFO pages with every side condition and weather). It
// records what the game draws (its own text / box / wrap / measure, at the game's 160x144 resolution) and fails when
// a string
//  - runs off the screen or out of the box it is drawn in,
//  - overlaps another string in the same box, or
//  - is cut short: a wrapped text has lines that never reach the screen.
// KNOWN below lists, by name, the problems found when this test was written that need Rob's call (shorter data text
// or a roomier layout). They are reported, not failed; page errors and scenes that draw nothing always fail.
// Not seen: text the game shortens itself before drawing (sim REMATCH labels are cut to 26 characters). Widths use
// Courier New's metrics whatever fonts this machine has, so the result is the same everywhere.
// Usage: node tools/texttest.js [webDir]   -> exit 1 on any failure.
'use strict';
const path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }
const WEB = path.resolve(process.argv[2] || path.join(__dirname, '..', 'web'));
// Known layout problems that need Rob's call (shorter data text or a roomier layout): [screen, problem ('*' = each name,
// '#' = any number), names, why]. Only these exact problems are tolerated; anything else on the same screen, a page
// error, or a scene that draws nothing always fails. Take a name out when its problem is fixed.
const KNOWN = [
  ['battle HUD', '"*" overlaps "BRN"', ('BLOODWHINE BUCKETLING BURROWKEEP CANDLEPINE CHATTERJAB CINDERMOTH CRUMBLEDGE DRILLSHADE FLOATBLOOM FORTWARDEN GLADEPROWL LUNKERLING ' +
    'NIGHTCHIRP PERCHSPARK PITCHERLET QUEENCONCH RINGBANDIT SALTWRAITH SALVOGHAST SCRUBWIDOW SHELLHATCH SPRINGMAID SPRINGWYRM STILTCHICK STORMCREST STREAMTRESS ' +
    'STRIKEPINE SWAMPELDER THISTLEHARE TOOTHSHARD TUNNELBACK').split(' '), 'foe HP box: a 10-11 letter name runs into the status tag (BRN, PAR...) right-aligned at x 60'],
  ['battle: catch menu', '"* x# #%" runs off the screen', ['SPOTLIGHT POD'], "pod list: 'SPOTLIGHT POD x5 29%' is wider than the 108px menu and runs off the right edge"],
  ['battle INFO', 'cut (*)', [ // which text was cut and how many of its lines still show
    'ability blind_eye effect, 3 of 4 lines', 'ability comb_shimmer description, 2 of 3 lines',
    'ability copycat description, 2 of 3 lines', 'ability line_charge description, 2 of 3 lines',
    'ability paired_flight description, 2 of 3 lines', 'ability safe_passage description, 2 of 3 lines',
    'ability shell_pry description, 2 of 3 lines', 'ability slow_burn description, 2 of 3 lines',
    'ability spring_boil description, 2 of 3 lines', 'move anvil_drop, 2 of 3 lines',
    'move body_check, 2 of 3 lines', 'move cave_in, 2 of 3 lines', 'move chomp, 2 of 3 lines',
    'move cinder_spit, 2 of 3 lines', 'move clear_wind, 2 of 3 lines', 'move crossing_over, 2 of 4 lines',
    'move death_roll, 2 of 3 lines', 'move dune_stomp, 2 of 3 lines', 'move echo_pulse, 2 of 3 lines',
    'move ember_cage, 2 of 3 lines', 'move flit_strike, 2 of 3 lines', 'move hand_off, 2 of 3 lines',
    'move hind_kick, 2 of 4 lines', 'move leaf_flick, 2 of 3 lines', 'move marsh_lunge, 2 of 3 lines',
    'move night_nip, 2 of 3 lines', 'move pebble_shot, 2 of 3 lines', 'move rock_slam, 2 of 4 lines',
    'move sand_blast, 2 of 3 lines', 'move seed_pelt, 2 of 3 lines', 'move shard_field, 2 of 3 lines',
    'move shell_crush, 2 of 3 lines', 'move silt_surge, 2 of 3 lines', 'move snare_web, 2 of 3 lines',
    'move spark_relay, 2 of 3 lines', 'move spin_out, 2 of 3 lines', 'move static_snap, 2 of 3 lines',
    'move toxic_barbs, 2 of 3 lines', 'move vine_lash, 2 of 3 lines', 'move ward_off, 2 of 3 lines',
    'move whirl_trap, 2 of 3 lines', 'move wrap_up, 2 of 3 lines'],
    'the INFO move / ability detail is 111px wide: 2 lines of description (+ move notes), 3 of ability effect; longer ones are cut'],
  ['battle INFO', 'cut (*)', ['"Grounded monsters switching in are badly", 2 of 3 lines'], 'INFO side pages give each condition 2 lines; the TOXIC BARBS note needs 3'],
];

// runs in the page before the game: frames are stepped by the test; daytime, no weather unless a scene sets it, seeded dice
function harness() {
  let q = [], now = 0; window.requestAnimationFrame = f => q.push(f); performance.now = () => now;
  window.__errs = []; window.MC_HOUR = 12; window.MC_WEATHER = null;
  let seed = 7; Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647; // same rolls every run
  window.__frames = n => { for (let i = 0; i < n; i++) { now += 1000 / 60; const c = q; q = []; for (const f of c) try { f(now); } catch (e) { __errs.push(e.message); q.push(loop); } } };
}

// in the page: record one frame's text / boxes / wraps through the game's own drawing functions, then judge it
function recorder() {
  const T0 = text, B0 = box, W0 = wrap, F0 = flushLayer, C0 = sc.clearRect.bind(sc), host = measure('MMMMMMMMMM', 10) / 100;
  // reference metrics: every width is Courier New's (1229/2048 em, the font the game asks for; Liberation Mono and the
  // usual phone monospace fonts match it), so the result never depends on which fonts this machine has
  measure = (str, size = 8) => String(str).length * size * 1229 / 2048; window.__hostEm = host;
  let R = null;
  text = function (str, x, y, col, size = 8, opts = {}) {
    if (R && R.draw && str != null && String(str).trim()) { const s = String(str), w = measure(s, size), x0 = opts.center ? x - w / 2 : opts.right ? x - w : x;
      R.t.push({ s, x, y, x0, x1: x0 + w, top: y - size * .62, size, layer: R.layer, epoch: R.epoch, box: R.boxes.filter(b => b.layer === R.layer && x >= b.x && x <= b.x + b.w && y - size / 3 >= b.y && y - size / 3 <= b.y + b.h).pop() }); }
    return T0.apply(this, arguments);
  };
  box = function (x, y, w, h) { if (R && R.draw) { R.epoch++; R.boxes.push({ x, y, w, h, layer: R.layer }); } return B0.apply(this, arguments); };
  flushLayer = function () { if (R) { R.layer++; R.epoch++; } return F0.apply(this, arguments); };
  wrap = function (str, maxW, size = 8) { const r = W0.apply(this, arguments); if (R && R.draw) R.w.push({ s: str, lines: r }); return r; };
  sc.clearRect = function () { if (R) R.draw = true; return C0(...arguments); }; // the loop's draw phase starts here
  const bad = [], seen = new Set();
  const F = (where, m) => { const k = where.replace(/ \(.*/, '') + '|' + (m.startsWith('cut') ? m : m.replace(/\d+/g, '#')); if (!seen.has(k)) { seen.add(k); bad.push(`${where}: ${m}`); } }; // one report per screen and problem
  // draw one frame of the state `setup` leaves, and check it
  window.__shot = (where, setup) => {
    try { setup(); if (dialog) dialog.shown = 1e9; } catch (e) { F(where, `setup threw ${e.message}`); return; } // a dialog is judged fully revealed
    const e0 = __errs.length; R = { t: [], w: [], boxes: [], layer: 0, epoch: 0, draw: false }; __frames(1); const r = R; R = null;
    if (__errs.length > e0) { F(where, `page error: ${__errs[e0]}`); return; }
    if (!r.t.length) { F(where, 'drew no text (the scene never reached its screen)'); return; }
    const top = dialog ? dialog.pages[dialog.i][0] : menu ? menu.items[menu.i].label : null, at = dialog ? { x: 0, y: 100 } : menu; // what is on top must itself be drawn, in its own box
    if (top && !r.t.some(t => t.s === top && t.box && t.box.x === at.x && t.box.y === at.y)) { F(where, `the ${dialog ? 'dialog' : 'menu'} on top was not drawn (no ${JSON.stringify(top)})`); return; }
    for (const t of r.t) {
      const q = JSON.stringify(t.s.length > 40 ? t.s.slice(0, 40) + '...' : t.s);
      if (t.x0 < -.5 || t.x1 > VW + .5 || t.top < -.5 || t.y > VH + .5) F(where, `${q} runs off the screen (x ${t.x0.toFixed(0)}..${t.x1.toFixed(0)})`);
      else if (t.box && (t.x0 < t.box.x + 1.5 || t.x1 > t.box.x + t.box.w - 1.5 || t.y > t.box.y + t.box.h - 1)) F(where, `${q} spills out of its box (x ${t.x0.toFixed(1)}..${t.x1.toFixed(1)}, box ${t.box.x}..${t.box.x + t.box.w})`);
    }
    for (let i = 0; i < r.t.length; i++) for (let j = i + 1; j < r.t.length; j++) { const a = r.t[i], b = r.t[j];
      if (a.layer !== b.layer || a.epoch !== b.epoch || (a.s === b.s && a.x === b.x && a.y === b.y)) continue;
      const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y, b.y) - Math.max(a.top, b.top);
      if (ox > .8 && oy > .8) F(where, `${JSON.stringify(a.s)} overlaps ${JSON.stringify(b.s)}`); }
    const shown = new Set(r.t.map(t => t.s));
    for (const w of r.w) { const miss = w.lines.filter(l => !shown.has(l)); if (!miss.length) continue;
      const mv = Object.keys(MOVES).find(k => w.s.startsWith(MOVES[k].desc)), ab = Object.keys(ABIL).find(k => ABIL[k].desc === w.s || abilityMechanic(k) === w.s); // whose text, which part
      const own = mv ? `move ${mv}` : ab ? `ability ${ab} ${ABIL[ab].desc === w.s ? 'description' : 'effect'}` : JSON.stringify(w.s.split(' ').slice(0, 6).join(' '));
      F(where, `cut (${own}, ${w.lines.length - miss.length} of ${w.lines.length} lines): ${JSON.stringify(w.s.length > 60 ? w.s.slice(0, 60) + '...' : w.s)}`); }
  };
  window.__bad = () => bad;
}

// in the page: every screen with every piece of data it can show
function scenes() {
  const S = __shot, ids = DATA.species.map(s => s.id), MV = Object.keys(MOVES), AB = Object.keys(ABIL), IT = Object.keys(ITEMS);
  const clear = () => { dialog = menu = card = indexView = scopeView = pcView = teamView = tcView = fadeTo = null; fade = 0; areaBanner = null; B = null; };
  const longest = (list, f) => list.slice().sort((a, b) => f(b).length - f(a).length)[0];
  // monsters show the widest text they can: longest nature, longest-named abilities, a gender sign, 31 IVs; the lead of
  // the team has the longest species name and holds the longest-named item
  const NAT = longest(NATURE_IDS, natFull);
  const mon = (id, lv = 50, x = {}) => Object.assign(newMon(id, lv, SPECIES[id].female == null ? null : 'F'), { nature: NAT,
    abils: SPECIES[id].abilities.slice().sort((a, b) => ABIL[b].name.length - ABIL[a].name.length).slice(0, abilN(id)), iv: Object.fromEntries(STATS.map(k => [k, 31])) }, x),
    clone = o => JSON.parse(JSON.stringify(o));
  resetWorld(null); const big = longest(ids, i => SPECIES[i].name), hold = longest(IT.filter(k => ITEMS[k].effect.kind === 'hold'), k => ITEMS[k].name);
  const TEAM = [big, 1, 9, 11, 3, 10].map((id, i) => mon(id, 100, i === 0 ? { comp: true, item: hold } : i === 1 ? { status: 'par' } : i === 2 ? { hp: 0 } : {}));
  // indexList() re-sorts the whole Index on every frame (~7 ms with all species seen); cached on the contents of `seen`
  // here so the ~5000 Index frames stay fast.
  const IL = indexList; let il = null, ik = ''; indexList = () => { const k = seen.join(); if (k !== ik) { ik = k; il = IL(); } return il.slice(); };
  const RT = routeTbl;
  const base = () => { clear(); scene = 'world'; routeTbl = RT; MC_HOUR = 12; scope = null; scopeChain = { id: null, n: 0 }; if (areaName !== 'town') setArea('town'); player = ent(7, 22, SPR.player); buddy = ent(7, 21, buddyArt());
    seen = ids.slice(); caught = ids.slice(); movesSeen = MV.slice(); money = 999999; badges = Object.keys(BADGES); beaten = []; storage = []; quests = {};
    team = clone(TEAM); bag = Object.fromEntries(IT.map(k => [k, 99])); MC_WEATHER = null; soundOn = true; }; // 6-digit money and x99 counts: big but reachable
  // dialog: every page of every line the field and quests can say (same prefixes the game adds)
  const lines = [];
  for (const [a, A] of Object.entries(AREAS)) { for (const s of A.signs || []) lines.push([`${a} sign`, s.text]); for (const b of A.buildings || []) if (b.text) lines.push([`${a} ${b.art}`, b.text]);
    for (const n of A.npcs || []) lines.push([`${a} NPC`, typeof n[3] === 'function' ? n[3]() : n[3]]); }
  for (const [id, q] of Object.entries(DATA.quests)) { const L = (who, ls) => ls.map(l => `${who.name}: "${l}"`);
    lines.push([`quest ${id}`, L(q.npc, q.ask).concat([`New quest: ${q.title}!`], L(q.npc, q.remind), L(q.npc, q.thanks), L(q.npc, q.after), q.to ? L(q.to, q.deliverLines) : [])]); }
  for (const [id, b] of Object.entries(DATA.story)) lines.push([`beat ${id}`, b.lines.concat(b.after).map(l => `${b.name}: "${l}"`)]);
  for (const [id, t] of Object.entries(DATA.trainers)) lines.push([`trainer ${id}`, [`${trName(t)}:`].concat(t.before.map(l => `"${l}"`), t.lose.map(l => `${t.name}: "${l}"`), t.after.map(l => `${t.name}: "${l}"`), [`${trName(t)} wants to battle!`])]);
  for (const k of IT) lines.push([`item ${k}`, [ITEMS[k].desc, `You found a ${ITEMS[k].name}!`, `You bought 10 x ${itemLabel(k)}. You have 999.`]]);
  for (const k of Object.keys(SHOP_NAME)) lines.push([`shop ${k}`, [`Clerk: "Welcome to the ${SHOP_NAME[k]}! What can I get you?"`]]);
  base();
  for (const [where, msgs] of lines) { say(msgs); const n = dialog.pages.length; for (let p = 0; p < n; p++) S(`dialog (${where})`, () => { say(msgs); dialog.i = p; dialog.shown = 1e9; }); }
  // area banners (quiet interiors never show one)
  for (const a of Object.keys(AREAS).filter(a => !AREAS[a].quiet)) S(`banner ${a}`, () => { base(); setArea(a); player = ent(AREA.start ? AREA.start[0] : 7, AREA.start ? AREA.start[1] : 22, SPR.player); buddy = ent(player.x, player.y, buddyArt()); areaBanner = { text: AREA.name, t0: time - 1 }; });
  // menus
  S('title menu', () => { clear(); scene = 'title'; titleMenu(); });
  const pressA = f => { keys.a = 1; prev.a = 0; f(0); keys.a = 0; }; // one real A press into the screen's own handler
  const sure = (ok, what) => { if (!ok) throw new Error(`never reached ${what}`); };
  for (let i = 0; i < 6; i++) S('team options', () => { base(); teamMenu(); teamView.sel = i; pressA(updateTeam); sure(menu && menu.items.some(x => x.label === 'SUMMARY'), 'the options menu'); });
  S('held item menu', () => { base(); heldMenu(team[0]); });
  const menuRows = (where, open, dialogOk) => { base(); open(); const n = menu && !dialog ? menu.items.length : 0; // every row, or fail if no menu opened
    if (!n) return S(where, dialogOk && dialog ? () => { base(); open(); } : () => { throw new Error('the menu never opened'); });
    for (let i = 0; i < n; i++) S(where, () => { base(); open(); menu.i = i; }); };
  for (const snd of [true, false]) menuRows('pause menu', () => { soundOn = snd; pauseMenu(); });
  for (const shop of Object.keys(DATA.shops)) { menuRows(`shop ${shop}`, () => shopMenu(shop)); S(`shop ${shop} root`, () => { base(); shopRoot(shop.replace(/_seeds$/, '')); }); }
  for (const shop of Object.keys(DATA.shops)) DATA.shops[shop].forEach((k, i) => S(`shop ${shop} BUY (${ITEMS[k].name})`, () => { base(); shopMenu(shop); const row = menu.items.find(x => x.id === k); menu.i = menu.items.indexOf(row); row.fn(); sure(menu.items.some(x => /^BUY \d/.test(x.label)), 'the BUY menu'); }));
  menuRows('bag', () => bagMenu(false));
  menuRows('held: GIVE', () => { heldMenu(team[0]); menu.items.find(x => x.label === 'GIVE').fn(); });
  menuRows('pick a monster', () => pickMon('Which monster?', () => { }, () => { }));
  for (const id of ids) { const m = mon(id, 100); m.known = MV.filter(k => seedable(id, k)); if (m.known.length > m.moves.length) menuRows(`relearner (${SPECIES[id].name})`, () => { team[0] = m; relearnFor(m); }); } // every row of every list
  for (const id of ids) { const m = mon(id, 100); menuRows(`tutor (${SPECIES[id].name})`, () => { team[0] = m; tutorFor(m); }, true); } // or its "nothing to teach" message
  for (const id of ids) { const m = mon(id, 100); menuRows(`ability item (${SPECIES[id].name})`, () => { team[0] = m; bag.keystone = 1; abilItem('keystone', m, () => { }); const r = menu && menu.items.find(x => x.label.startsWith('REPLACE')); if (r) r.fn(); }, true); } // a monster with no spare ability gets a message instead
  for (const id of ids) { const m = mon(id, 100); menuRows(`ability item REPLACE (${SPECIES[id].name})`, () => { team[0] = m; bag.keystone = 1; abilItem('keystone', m, () => { }); }, true); } // the first menu too
  S('Inn: heal', () => { base(); healerMenu(); });
  S('sim: team', () => { base(); simStep1(); });
  menuRows('sim: rematch', () => { beaten = Object.keys(DATA.trainers); simStep2({}); });
  S('sim: foe level', () => { base(); simStep3({}); });
  S('PC actions', () => { base(); storage = [mon(1, 5, { box: 0 })]; pcView = { box: 0, side: 'box', ti: 0, sel: 0, held: null }; pcActions(pcView, storage[0]); });
  // field screens
  S('team', () => { base(); teamMenu(); }); S('team: swapping', () => { base(); teamMenu(); teamView.moving = 0; });
  for (const id of ids) for (let page = 0; page < 4; page++) S(`summary p${page + 1} (${SPECIES[id].name})`, () => { base(); team[0] = mon(id, 100, { status: 'slp', item: team[0].item }); card = { i: 0, page, pick: 0 }; });
  for (const k of MV) S(`summary moves (${MOVES[k].name})`, () => { base(); team[0].moves = MV.slice(0, 5).concat(k).map(id => ({ id, pp: 0 })); card = { i: 0, page: 2, pick: 5 }; });
  for (const k of AB) S(`summary abilities (${ABIL[k].name})`, () => { base(); team[0].abils = AB.filter(a => a !== k).slice(0, 3).concat(k); card = { i: 0, page: 3, pick: 3 }; });
  for (const sel of [...Array(Math.ceil(ids.length / 8)).keys()].map(k => k * 8 + 3).concat(ids.length - 1)) S('Index list', () => { base(); openIndex(); indexView.sel = Math.min(sel, ids.length - 1); });
  for (const id of ids) indexLines(id).map((r, i) => r.kind ? i : null).filter(i => i != null).concat(-1).forEach(pick => S(`Index entry (${SPECIES[id].name})`, () => { base(); openIndex(); indexView.detail = { id, top: Math.max(0, pick - 4), pick }; }));
  for (let i = 0; i < MV.length; i++) S('move log', () => { base(); openIndex(); indexView.tab = 1; indexView.msel = i; });
  for (const b of Object.keys(BADGES)) S('trainer card', () => { base(); badges = Object.keys(BADGES).filter(x => x !== b).concat(b); tcView = {}; });
  for (const st of ['active', 'delivered', 'done']) for (let top = 0; top <= Object.keys(DATA.quests).length; top++) S(`quest log (${st})`, () => { base(); quests = Object.fromEntries(Object.keys(DATA.quests).map(k => [k, st])); tcView = { quests: true, top }; });
  for (const zoom of [false, true]) for (let i = 0; i < rmPlaces().length; i++) S('region map', () => { base(); setArea('center'); tcView = { map: true, cur: i, zoom }; });
  for (const [r, R] of Object.entries(DATA.routes)) { const a = Object.keys(AREAS).find(k => AREAS[k].route === r); if (!a) continue; // every table, not just today's
    [[R.day, 12], [R.night, 22], ...(R.daySeason || []).map(x => [x.table, 12]), ...(R.nightSeason || []).map(x => [x.table, 22])].forEach(([T, hour], ti) => { // each table under its own clock
      const big = longest(T.map(x => x[0]), id => SPECIES[id].name), reg = () => { routeTbl = () => T; MC_HOUR = hour; scope = { f: { id: big, gd: null, nature: null, iv: Object.fromEntries(IV_KEYS.map(k => [k, ['>=', 0]])) } }; scopeChain = { id: big, n: 25 }; };
      S(`SCOPE (${a}, table ${ti + 1})`, () => { base(); setArea(a); reg(); openScope(); });
      for (const [id] of T) S(`SCOPE setup (${a}, ${SPECIES[id].name})`, () => { base(); setArea(a); reg(); openScope(); scopeView.setup = { row: 0, f: { id, gd: 'F', nature: NAT, ab: longest(SPECIES[id].abilities, k => ABIL[k].name), iv: Object.fromEntries(IV_KEYS.map(k => [k, ['=', 31]])) } }; });
    }); }
  for (const id of ids) S(`PC (${SPECIES[id].name})`, () => { base(); storage = [mon(id, 100, { box: 0 })]; pcView = { box: 0, side: 'box', ti: 0, sel: 0, held: storage[0] }; });
  // battles: HUD and menu against every species, every move's info pages, every INFO page
  const battle = (foe, setup) => { base(); MC_WEATHER = null; const t = team.slice(); startBattle(foe); team = t; dialog = null; B.mode = 'menu'; setup && setup(); };
  for (const id of ids) S(`battle HUD (${SPECIES[id].name})`, () => { battle(mon(id, 100, { status: 'brn' }), () => { team.unshift(mon(id, 100, { status: 'psn' })); }); });
  for (const k of MV) for (let p = 0; p < INFO_PAGES.length; p++) S(`battle move info p${p + 1} (${MOVES[k].name})`, () => battle(mon(ids[3], 50), () => { team[0].moves = MV.slice(0, 5).concat(k).map(id => ({ id, pp: MOVES[id].pp })); B.mode = 'moves'; B.msel = 5; infoPage = p; }));
  for (const tgt of [0, 1, 2]) for (let page = 0; page < INFO_TARGETS[tgt].length; page++) S(`battle INFO ${['me', 'field', 'foe'][tgt]} ${INFO_TARGETS[tgt][page]}`, () => battle(mon(ids[5], 50), () => { MC_WEATHER = 'rain'; B.wx = { kind: 'rain', turns: 5 }; B.mode = 'info'; B.info = { tgt, page, pick: 0 }; }));
  const charge = longest(MV.filter(k => (MOVES[k].effect || {}).kind === 'charge'), k => MOVES[k].name);
  for (const [page, side] of [[1, 'me'], [2, 'foe']]) for (const c of [{ sc: { phys: 5, spec: 5, mist: 5, rocks: 1 } }, ...[1, 2, 3].map(n => ({ sc: { spikes: n, toxic: 1, web: 1 } })), { st: { bind: { turns: 5 }, conf: 3, charge, recharge: 1 } }, { st: { trapped: 1 } }])
    S(`battle INFO ${side} side`, () => battle(mon(ids[5], 50), () => { Object.assign(scOf(side), c.sc); Object.assign(B.st[side], c.st); B.mode = 'info'; B.info = { tgt: 1, page, pick: 0 }; }));
  for (const w of Object.keys(WEATHER)) S(`battle INFO field (${w})`, () => battle(mon(ids[5], 50), () => { B.wx = { kind: w, turns: 5 }; B.mode = 'info'; B.info = { tgt: 1, page: 0, pick: 0 }; }));
  S('team options (battle)', () => battle(mon(ids[4], 50), () => { teamMenu(true); teamView.sel = 1; pressA(updateTeam); sure(menu && menu.items.some(x => x.label === 'SWITCH IN'), 'the options menu'); }));
  for (const k of MV) S(`battle INFO moves (${MOVES[k].name})`, () => battle(mon(ids[5], 50), () => { team[0].moves = MV.slice(0, 5).concat(k).map(id => ({ id, pp: MOVES[id].pp })); B.mode = 'info'; B.info = { tgt: 0, page: 1, pick: 5 }; }));
  for (const k of AB) S(`battle INFO abilities (${ABIL[k].name})`, () => battle(mon(ids[5], 50), () => { team[0].abils = AB.filter(a => a !== k).slice(0, 3).concat(k); B.mode = 'info'; B.info = { tgt: 0, page: 2, pick: 3 }; }));
  { base(); const n = podIds().length; for (let i = 0; i < n; i++) S('battle: catch menu', () => battle(mon(ids[4], 50), () => { B.mode = 'msg'; battleCatch(); menu.i = i; })); }
  S('battle: level-up', () => battle(mon(ids[4], 50), () => { B.lvPop = { m: team[0], rows: [['HP', 300, 310], ['ATTACK', 200, 205], ['DEFENSE', 180, 199], ['S. ATK', 150, 151], ['S. DEF', 140, 141], ['SPEED', 99, 100]], done: () => { } }; }));
}

(async () => {
  const b = await chromium.launch(), t0 = Date.now();
  const p = await b.newPage({ viewport: { width: 480, height: 432 } }), perr = []; p.on('pageerror', e => perr.push(e.message));
  await p.addInitScript(harness);
  await p.goto('file://' + path.join(WEB, 'index.html'));
  await p.waitForFunction(() => typeof __frames === 'function' && typeof SPR !== 'undefined' && SPR.player && (__frames(2), scene === 'title' && !!menu), null, { timeout: 15000, polling: 20 });
  await p.evaluate(recorder);
  const bad = await p.evaluate(`(${scenes})(), __bad()`), em = await p.evaluate(() => __hostEm);
  if (Math.abs(em - 1229 / 2048) > 1e-4) console.log(`note: widths use Courier New's 0.6001 em; this machine's monospace font is ${em.toFixed(4)} em, so the game may wrap differently here`);
  await b.close();
  const fails = perr.map(e => 'page error: ' + e), notes = [], seenK = KNOWN.map(() => new Set());
  const known = m => { if (/: (page error|setup threw|drew no text)/.test(m)) return false; const n = m.replace(/\d+/g, '#');
    return KNOWN.some(([pre, what, names], i) => m.startsWith(pre) && names.some(x => { const p = what.replace('*', x); return (p.includes('#') ? n : m).includes(p) && seenK[i].add(x); })); }; // '#' patterns match any number
  for (const m of bad) if (!known(m)) fails.push(m);
  KNOWN.forEach(([pre, , names, why], i) => { const gone = names.filter(x => !seenK[i].has(x));
    notes.push(`  ${pre}: ${seenK[i].size} - ${why}` + (gone.length ? `\n    no longer seen (take out of KNOWN): ${gone.join(', ')}` : '')); });
  if (notes.length) console.log('known layout issues (not failed):\n' + notes.join('\n'));
  console.log(fails.length ? `TEXTTEST FAILED (${fails.length})\n` + fails.join('\n') : `TEXTTEST PASSED (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('TEXTTEST ERROR:', e); process.exit(2); });
