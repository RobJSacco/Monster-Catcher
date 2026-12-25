#!/usr/bin/env node
// Team test: what happens to the monsters you own, from the throw of a pod to the PC. Loads the real game in headless
// Chromium and plays it with key presses:
//  catching   the CATCH % on screen is the chance the throw gets, each specialty pod is as good as its description says,
//             the catch joins the team as it was or goes to the PC healed, a refused throw costs nothing, Index numbers
//  exp        what a win is worth and who shares it, levels and stat boxes, the level cap, EV limits
//  moves      learning a move with room for it, with six already (forget one, DON'T LEARN, B), two at one level
//  evolution  every evolution in the data, reached by winning a battle; B stops it until the next level
//  team       SWITCH, FOLLOW, and what carries over from one battle to the next
//  items      medicine, held items and SKILL SEEDS do what their descriptions say; none is lost, copied or wasted
//  shops      every item on every shelf: you pay the price shown and get what you paid for
//  pc         deposit, withdraw, move, trade, what it refuses, and 3,000 random presses that must not lose anybody
//  inn        the nurse, the tutor, the relearner, and healing by the clock
//  sim        practice battles leave everything but EVs as it was
//  trainers   prize money, badge and gift, giving up, gym teams by badge, and when each trainer battles again
// What to expect comes from the written rules (design/v*-sync.md, release notes, item descriptions) worked out by hand,
// not from the game's own formulas. After rebalancing on purpose, change the numbers here too.
// Species, moves, items, shops and trainers are found in the data by what they are, so new ones are covered as they come.
// (What moves and abilities do in battle is mechtest's job, saves are savetest's.)
// The game loop runs on a test-driven clock and every random roll is a number the test picks, so each run is the same.
// Usage: node tools/teamtest.js [webDir]   -> exit 1 on any failure.
'use strict';
const path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }
const WEB = path.resolve(process.argv[2] || path.join(__dirname, '..', 'web'));

// runs in the page before the game: frames, the clock and random rolls belong to the test
function harness() {
  localStorage.removeItem('mc_save');
  let q = [], now = 0, later = 0; const start = Date.UTC(2026, 0, 1, 12);
  window.requestAnimationFrame = f => q.push(f); performance.now = () => now;
  Date.now = () => start + later; window.__later = ms => { later += ms; }; // healing and rematches go by Date.now
  window.__roll = .5; Math.random = () => __roll; // at .5 nothing misses or crits, and no side effect of 50% or less happens
  window.MC_HOUR = 12; window.MC_WEATHER = null; // noon, no weather
  window.__errs = []; // a frame is 1/20 s, the longest step the game takes
  window.__frames = n => { for (let i = 0; i < n; i++) { now += 50; const c = q; q = []; for (const f of c) try { f(now); } catch (e) { __errs.push(e.message); q.push(loop); } } };
  window.__press = (k, n = 1) => { for (let i = 0; i < n; i++) { keys[k] = 1; __frames(1); keys[k] = 0; __frames(1); for (let j = 0; j < 60 && (fadeTo || encFlash); j++) __frames(1); } };
}

// runs in the page: the helpers, then every section
function play() {
  const P = __press, J = JSON.stringify, bad = [], notes = [], said = []; let checks = 0, section = '', drawn = null;
  const ok = (cond, what, got) => { checks++; if (!cond) bad.push(`${section}: ${what}` + (got === undefined ? '' : ` (got ${J(got)})`)); };
  const is = (what, got, want) => { checks++; if (J(got) !== J(want)) bad.push(`${section}: ${what} should be ${J(want)}, is ${J(got)}`); };
  const eq = (what, got, want) => { // field by field; only the fields that differ are reported
    checks++; const off = Object.keys(want).filter(k => J(got[k]) !== J(want[k]));
    if (off.length) bad.push(`${section}: ${what}: ` + off.map(k => `${k} should be ${J(want[k])}, is ${J(got[k])}`).join('; '));
  };

  // what the player reads: every message, and everything written on the screen in one frame
  const say0 = say, text0 = text;
  say = function (m) { said.push(...m); return say0.apply(this, arguments); };
  text = function (s) { if (drawn) drawn.push(String(s)); return text0.apply(this, arguments); };
  const heard = s => said.some(l => l.includes(s)), screen = () => { drawn = []; __frames(1); const r = drawn; drawn = null; return r; };

  // monsters with nothing up their sleeve: no IVs, EVs, nature or item, and an ability that only matters when running away
  const species = (pred, what) => { const s = DATA.species.find(pred); if (!s) throw new Error(`the data has no species ${what} any more`); return s; };
  const plainHit = s => s.types.every(t => (TYPECHART.Normal[t] ?? 1) === 1); // takes ordinary damage from BUMP
  const ME = species(s => !s.evolve && plainHit(s), 'that does not evolve'), FOE = species(s => s.evolve && plainHit(s) && !s.evYield.hp, 'that evolves');
  const PLAIN = NATURE_IDS.find(k => STATS.every(s => natMult({ nature: k }, s) === 1)), QUIET = Object.keys(ABIL).find(k => ABIL[k].hook === 'escape');
  const every = n => Object.fromEntries(STATS.map(k => [k, n]));
  const mon = (s, lv, x = {}) => {
    const m = Object.assign(newMon(s.id, lv), { iv: every(0), nature: PLAIN, abils: [QUIET], item: null }, x), mvs = x.moves || ['bump'];
    m.moves = mvs.map(k => ({ id: k, pp: MOVES[k].pp })); m.known = mvs.slice(); if (!('hp' in x)) m.hp = maxHp(m);
    return m;
  };
  const me = (lv, x) => mon(ME, lv, x), foe = (lv, x) => mon(FOE, lv, { moves: ['harden'], ...x }); // a foe does nothing but HARDEN
  const copy = o => JSON.parse(J(o)), moves = m => m.moves.map(x => x.id), levels = () => team.map(m => m.lv), sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  const strangers = (s, n) => Object.keys(MOVES).filter(k => k !== 'bump' && !seedable(s.id, k)).slice(0, n); // moves a species never learns

  // a new game in Palm Haven with this team; all eight badges unless told otherwise, so that no level cap is in the way
  const fresh = (mons, { boxes = [], items = {}, cash = 0, medals = 8 } = {}) => {
    delete DATA.trainers._t; resetWorld(null); scene = 'world'; for (const n of npcs) n.wait = 1e9;
    dialog = menu = fadeTo = card = indexView = scopeView = pcView = teamView = tcView = trainerEv = B = null; fade = encFlash = 0;
    team = mons.slice(); storage = boxes.slice(); bag = { ...items }; money = cash; badges = Object.keys(BADGES).slice(0, medals);
    seen = [...new Set(mons.concat(boxes).map(m => m.id))]; buddy.spr = buddyArt(); said.length = 0; __roll = .5;
  };

  // getting about: read on with A until something is true, or press one key until it is
  const inField = () => scene === 'world' && !B && !dialog && !menu && !pcView && !teamView && !card && !fadeTo && !encFlash && !trainerEv;
  const atMenu = () => !!B && !B.over && B.mode === 'menu' && !dialog && !menu && !teamView && !fadeTo;
  const where = () => dialog ? 'a message' : card ? 'the summary' : menu ? `the list ${J(menu.items.map(i => i.label.trim()))}`
    : pcView ? 'the PC' : teamView ? 'the team screen' : B ? `the battle (${B.mode})` : scene;
  const until = (done, what) => {
    for (let i = 0; i < 800; i++) { if (done()) return; if (dialog || B && B.lvPop) P('a'); else __frames(1); }
    throw new Error(`${what} never came; still on ${where()} after ${J(said.slice(-3))}`);
  };
  const press = (k, done, what) => { for (let i = 0; i < 300 && !done(); i++) P(k); if (!done()) throw new Error(`${k.toUpperCase()} does not lead to ${what}; on ${where()}`); };
  const field = () => until(inField, 'the field'), turn = () => until(atMenu, 'the battle menu'), list = () => until(() => menu && !dialog, 'a list');
  const out = () => press('b', inField, 'the field');
  const pick = what => { // a row of the list, by its first words or by item id
    list(); const hit = () => menu.items[menu.i].id === what || (menu.items[menu.i].label + ' ').startsWith(what + ' ');
    for (let i = 0; i < menu.items.length && !hit(); i++) P('down'); if (!hit()) throw new Error(`no ${what} on ${where()}`);
  };
  const choose = (...rows) => { for (const r of rows) { pick(r); P('a'); } };
  const answer = how => { list(); if (how === 'B') P('b'); else choose(how); };
  const pause = (...rows) => { field(); P('start'); choose(...rows); };
  const slot = i => press('down', () => teamView.sel === i, `team slot ${i + 1}`);
  const teamOption = (i, ...rows) => { pause('TEAM'); slot(i); P('a'); choose(...rows); };
  const summary = page => { teamOption(0, 'SUMMARY'); P('right', page); const r = screen(); out(); return r; };
  const rows = () => menu.items.map(i => i.label.trim().replace(/ +/g, ' ') + (i.disabled ? ' (grey)' : ''));

  // battles: against a wild monster or a trainer, whose monsters do nothing, with commands from the battle menu
  const wild = f => { startBattle(f); turn(); };
  const calm = () => { for (const f of B.trainer.team) Object.assign(f, { abils: [QUIET], item: null, moves: [{ id: 'harden', pp: 30 }] }); turn(); };
  const trainer = (...lvs) => {
    DATA.trainers._t = { class: 'TEST', name: 'Bot', area: '-', pay: 10, before: ['Hi.'], lose: ['Oh.'], after: ['Bye.'],
      team: lvs.map(lv => [FOE.id, lv]), underLevelOk: true, strategy: { noSwitch: true } };
    const tt = trainerTeam('_t'); startBattle(trainerMon('_t', tt[0], 0, tt.length), '_t'); calm();
  };
  const cmd = name => { // the menu is a grid: FIGHT INFO / TEAM POD / RUN (FORFEIT against trainers)
    turn(); const want = ['FIGHT', 'INFO', 'TEAM', 'POD', 'RUN'].indexOf(name);
    for (let i = 0; i < 6 && B.sel !== want; i++) P(B.sel >> 1 === want >> 1 ? 'right' : 'down'); P('a');
  };
  const use = i => { cmd('FIGHT'); press('down', () => B.msel === i, `move ${i + 1}`); P('a'); };
  const swap = i => { cmd('TEAM'); slot(i); P('a'); choose('SWITCH IN'); turn(); };
  const hurts = x => MOVES[x.id].power && effMult(MOVES[x.id].type, B.foe), ko = () => { turn(); B.foe.hp = B.dispFoe = 1; use(Math.max(0, lead().moves.findIndex(hurts))); };
  const win = () => { while (!inField()) { ko(); until(() => atMenu() || inField(), 'the end of the turn'); } };
  const nearly = m => { m.xp = (m.lv + 1) ** 3 - 1; }; // one EXP short of the next level: Lv n takes n x n x n

  const SECTIONS = {
    catching() {
      const hard = species(s => s.catchRate === 45, 'with catch rate 45'), legend = DATA.species.find(s => s.catchRate === 5);
      const weak = (s, hp, x) => { const f = mon(s, 30, { moves: ['harden'], ...x }); f.hp = Math.round(maxHp(f) * hp); return f; };
      const shown = () => (screen().find(t => t.includes('CATCH')) || '').split('CATCH ')[1];
      // v0.40 notes: with a basic pod a rate-45 monster is 22% at 20% HP and 24% at 10%. A status is x1.5.
      // Rates under 45 got no bonus, so the legend (rate 5) at 20% HP is 13/15 x 5/255 = 1.7%
      for (const [s, hp, status, want] of [[hard, .2, null, '22%'], [hard, .1, null, '24%'], [hard, 1, null, '8%'], [hard, .2, 'par', '33%'], [legend, .2, null, '2%']]) {
        if (!s) continue;
        fresh([me(50)], { items: { seed_pod: 1 } }); wild(weak(s, hp, { status }));
        is(`CATCH for a rate-${s.catchRate} monster at ${hp * 100}% HP${status ? ' with ' + status : ''}`, shown(), want);
      }
      // the number shown is the chance the throw gets: at 33%, a roll of .32 is a catch and .34 is not
      for (const roll of [.32, .34]) {
        const a = me(50), b = me(40), f = weak(hard, .2, { item: 'tide_pearl', status: 'par' });
        fresh([a, b], { items: { seed_pod: 3 } }); wild(f); swap(1); is('CATCH a turn later', shown(), '33%');
        const was = copy(f), xp = [a.xp, b.xp], t = B.turn; __roll = roll; cmd('POD');
        if (roll < .33) {
          field(); ok(team.length === 3 && team[0] === a && team[1] === b && team[2] === f, 'the catch should join at the end of the team, which is back in your order', levels());
          eq('a catch', { monster: f, said: heard('Gotcha!'), caught: caught.includes(f.id), xp: [a.xp, b.xp], bag }, { monster: was, said: true, caught: true, xp, bag: { seed_pod: 2 } });
        } else {
          turn(); eq('a miss', { said: heard('It broke free!'), foe: B.foe === f, team: team.length, turn: B.turn, bag }, { said: true, foe: true, team: 2, turn: t + 1, bag: { seed_pod: 2 } });
        }
      }
      // specialty pods, on a rate-45 monster of every type at full HP: SEED POD is 65/255 x 1/3 = 8.5%, the others "Works Nx better on ..."
      const pods = Object.fromEntries(Object.keys(ITEMS).filter(k => ITEMS[k].effect.kind === 'catch').map(k => [k, 1]));
      for (const type of Object.keys(TYPECOL)) for (const lv of [15, 16]) {
        const s = DATA.species.find(s => s.catchRate === 45 && s.types.includes(type)); if (!s) continue;
        const times = k => {
          const [, x, whom] = /Works ([\d.]+)x better on (.+)\.$/.exec(ITEMS[k].desc) || [, 1, ''], upTo = /Lv(\d+) or lower/.exec(whom);
          return (upTo ? lv <= +upTo[1] : s.types.some(t => whom.includes(t))) ? x : 1;
        };
        fresh([me(50)], { items: pods }); wild(mon(s, lv, { moves: ['harden'] })); cmd('POD'); list();
        is(`the pod list against a Lv${lv} ${s.types.join('/')} monster`, rows(), Object.keys(pods).map(k => `${ITEMS[k].name} x1 ${Math.round(6500 / 765 * times(k))}%`));
        P('b'); eq('B in the pod list', { back: atMenu(), bag }, { back: true, bag: pods });
      }
      // with six in the team the catch goes to the PC, healed, into the first box with room
      for (const full of [0, 1]) {
        const f = weak(hard, .1, { status: 'brn' }), six = [50, 40, 30, 20, 10, 5], boxes = Array.from({ length: 30 * full }, () => foe(3, { box: 0 }));
        fresh(six.map(lv => me(lv)), { boxes, items: { seed_pod: 1 } }); wild(f); __roll = 0; cmd('POD'); field();
        eq(`a catch with six in the team${full ? ' and BOX 1 full' : ''}`,
          { team: levels(), stored: storage.includes(f), box: f.box + 1, hp: f.hp, status: f.status, said: heard(`sent to BOX ${full + 1} `) },
          { team: six, stored: true, box: full + 1, hp: maxHp(f), status: null, said: true });
      }
      // throwing at a trainer's monster, or with no pods, costs neither pod nor turn
      fresh([me(50)], { items: { seed_pod: 1 } }); trainer(5); cmd('POD'); turn();
      eq("POD at a trainer's monster", { said: heard("can't catch another trainer's monster"), bag, turns: B.turn || 0 }, { said: true, bag: { seed_pod: 1 }, turns: 0 });
      fresh([me(50)]); wild(foe(5)); cmd('POD'); turn();
      eq('POD with none left', { said: heard('no SEED PODS left'), turns: B.turn || 0 }, { said: true, turns: 0 });
      // the Index numbers lines in the order you meet them and letters by stage, even when you meet the evolved form first
      const base = species(s => s.evolve && !s.stage && s.line !== ME.line, 'that evolves'), evo = SPECIES[base.evolve.to];
      const meet = (s, lv) => { said.length = 0; wild(mon(s, lv)); cmd('RUN'); field(); };
      fresh([me(50)]); meet(evo, 40); ok(heard(`New Index entry! 2a ${evo.name}`), 'the second line you meet should be 2a', said);
      meet(base, 5); ok(heard(`New Index entry! 2a ${base.name}`) && heard(`Index updated: ${evo.name} 2a → 2b`), 'its first form should then take 2a and make it 2b', said);
      meet(base, 5); ok(!heard('Index'), 'a species you have met should not be a new entry', said);
    },

    exp() {
      // EXP = yield x level / 7, x1.5 from trainers, all doubled (v0.34.1): at Lv7 that is 2 yields in the wild, 3 from a trainer.
      // Whoever faced the foe and still stands shares the EXP, and each gets the full EVs. The bench gets nothing (v0.26.12)
      const y = FOE.xp, e = sum(FOE.evYield), third = Math.ceil(2 * y / 3), half = Math.ceil(3 * y / 2), gains = (mons, battle) => {
        fresh(mons); const was = mons.map(m => [m.xp, evTotal(m)]); battle(); win(); return mons.map((m, i) => [m.xp - was[i][0], evTotal(m) - was[i][1]]);
      };
      is('[EXP, EVs] for a wild Lv7 monster', gains([me(50)], () => wild(foe(7))), [[2 * y, e]]); ok(heard(`gained ${2 * y} XP!`), `the message should say ${2 * y} XP`, said);
      is("[EXP, EVs] for a trainer's Lv7 monster", gains([me(50)], () => trainer(7)), [[3 * y, e]]);
      is('[EXP, EVs] each when two fought and one stayed on the bench', gains([me(50), me(50), me(50)], () => { wild(foe(7)); swap(1); }), [[y, e], [y, e], [0, 0]]);
      is('[EXP, EVs] each when three fought', gains([me(50), me(50), me(50)], () => { wild(foe(7)); swap(1); swap(2); }), [[third, e], [third, e], [third, e]]);
      is("[EXP, EVs] each when only the second faced the trainer's last monster", gains([me(50), me(50)], () => { trainer(7, 7); swap(1); ko(); }), [[half, e], [half + 3 * y, 2 * e]]);
      is('[EXP, EVs] each when the first one fainted', gains([me(50, { hp: 1, moves: ['harden'] }), me(50)], () => {
        wild(foe(7, { moves: ['bump'] })); use(0); until(() => teamView, 'the pick after a faint');
        P('b', 2); ok(teamView && teamView.forced, 'B should not leave the pick after a faint'); P('a'); choose('SWITCH IN');
      }), [[0, 0], [2 * y, e]]);
      // the summary says how much is missing to the next level: gaining exactly that is a level, one less is not
      for (const short of [0, 1]) {
        const m = me(20); m.xp = 21 ** 3 - 2 * y - short; fresh([m]);
        const page = summary(0); ok(page.includes(`${2 * y + short} to Lv21`), `the summary should say ${2 * y + short} to Lv21`, page);
        wild(foe(7)); win(); is(`the level after ${2 * y} EXP with ${2 * y + short} to go`, m.lv, 21 - short);
      }
      // several levels from one win: one stat box each, carrying on where the last one ended; missing HP stays missing
      const m = me(5), stats = []; m.hp -= 3; fresh([m]); wild(foe(60)); ko();
      until(() => { if (B && B.lvPop && !stats.includes(B.lvPop.rows)) stats.push(B.lvPop.rows); return inField(); }, 'the field');
      let lv = 5; while ((lv + 1) ** 3 <= m.xp) lv++;
      ok(lv > 7, 'the win should be worth several levels', lv); const grew = said.filter(l => l.includes('grew to Lv')).length;
      eq('one big win', { level: m.lv, statBoxes: stats.length, messages: grew, hpMissing: maxHp(m) - m.hp }, { level: lv, statBoxes: lv - 5, messages: lv - 5, hpMissing: 3 });
      ok(stats.every((rows, i) => !i || rows.every(([, from], j) => from === stats[i - 1][j][2])), 'each stat box should start from where the last one ended', stats);
      const last = stats[stats.length - 1], page = summary(1); ok(last.every(([, , to]) => page.includes(String(to))), 'the last stat box should agree with the STATS page', [last, page]);
      // level cap (v0.19): 20 without a badge, 10 more for each, 100 with all eight. No EXP at the cap, but EVs still count
      for (const [medals, cap] of [[0, 20], [1, 30], [8, 100]]) {
        const m = me(cap - 1); nearly(m); fresh([m], { medals }); wild(foe(90)); win(); eq(`a big win below the cap with ${medals} badges`, m, { lv: cap, xp: cap ** 3 });
        const evs = evTotal(m); wild(foe(90)); win();
        eq(`a win at the cap with ${medals} badges`, { lv: m.lv, xp: m.xp, newEVs: evTotal(m) - evs, said: heard(`is at the level cap (Lv${cap})`) }, { lv: cap, xp: cap ** 3, newEVs: e, said: true });
      }
      // EVs stop at 252 in one stat and 510 in all
      const giver = species(s => J(Object.values(s.evYield)) === '[2]' && plainHit(s), 'that yields 2 EVs in one stat');
      const st = Object.keys(giver.evYield)[0], [o1, o2] = STATS.filter(k => k !== st);
      for (const [had, want] of [[{}, 2], [{ [st]: 251 }, 252], [{ [st]: 252 }, 252], [{ [st]: 5, [o1]: 252, [o2]: 252 }, 6], [{ [st]: 6, [o1]: 252, [o2]: 252 }, 6]]) {
        const m = me(50, { ev: { ...every(0), ...had } }); fresh([m]); wild(mon(giver, 5, { moves: ['harden'] })); win();
        is(`the ${st} EVs after 2 more on top of ${J(had)}`, m.ev[st], want);
      }
    },

    moves() {
      // a species that does not evolve, and a level where it learns exactly n moves for the first time
      const learns = n => {
        for (const s of DATA.species) if (!s.evolve) for (let lv = 6; lv <= 60; lv++) {
          const now = s.moves.filter(x => x[0] === lv).map(x => x[1]);
          if (now.length === n && now.every(k => k !== 'bump' && s.moves.find(x => x[1] === k)[0] === lv)) return [s, lv, now];
        }
        throw new Error(`no species learns ${n} new moves at one level any more`);
      };
      const levelUp = (s, lv, mvs) => { const m = mon(s, lv - 1, { moves: mvs }); nearly(m); fresh([m], { cash: 77 }); wild(foe(5)); ko(); return m; };
      const [s, lv, [mv]] = learns(1), NEW = MOVES[mv].name, six = ['bump', ...strangers(s, 5)], SIX = six.map(k => MOVES[k].name);
      let m = levelUp(s, lv, ['bump']); field();
      eq('with room', { moves: moves(m), pp: m.moves[1].pp, said: heard(`learned ${NEW}!`) }, { moves: ['bump', mv], pp: MOVES[mv].pp, said: true });
      m = levelUp(s, lv, ['bump', mv]); field(); eq('already known', { moves: moves(m), said: heard(NEW) }, { moves: ['bump', mv], said: false });
      m = levelUp(s, lv, six); list(); is('the list with six known', menu.items.map(i => i.label.split('  ')[0]), [...SIX, "DON'T LEARN"]); choose(SIX[2]); field();
      eq('forgetting the third', { moves: moves(m), pp: m.moves[2].pp, said: heard(`forgot ${SIX[2]}, and learned ${NEW}!`) },
        { moves: six.map((k, i) => i === 2 ? mv : k), pp: MOVES[mv].pp, said: true });
      for (const how of ["DON'T LEARN", 'B']) { // both keep all six, and the Inn can still teach it later, free
        m = levelUp(s, lv, six); answer(how); field(); eq(how, { moves: moves(m), said: heard(`did not learn ${NEW}`) }, { moves: six, said: true });
        centerAct('relearn'); choose(s.name, NEW, SIX[4]); field(); eq(`the relearner after ${how}`, { moves: moves(m), money }, { moves: [...six.filter((k, i) => i !== 4), mv], money: 77 });
        centerAct('relearn'); choose(s.name); list(); ok(rows().some(l => l.startsWith(SIX[4])), `the relearner should now offer ${SIX[4]}, forgotten there`, rows());
      }
      const [s2, lv2, [first, second]] = learns(2), full = ['bump', ...strangers(s2, 5)]; m = levelUp(s2, lv2, full); list();
      ok(heard(`wants to learn ${MOVES[first].name}`) && !heard(`wants to learn ${MOVES[second].name}`), 'two moves at one level should be asked about one at a time', said.slice(-3));
      choose("DON'T LEARN", MOVES.bump.name); field(); is(`the moves after no to ${MOVES[first].name} and yes to ${MOVES[second].name}`, moves(m), [second, ...full.slice(1)]);
    },

    evolution() {
      // each one keeps what it was, has one ability more (2, 3, 4; or 2, 4 in a line of two) without losing any (v0.38.1),
      // and learns the move its new form gets at that level (v0.19)
      for (const s of DATA.species.filter(s => s.evolve)) {
        const to = SPECIES[s.evolve.to], lv = s.evolve.level, m = newMon(s.id, lv - 1);
        m.item = 'tide_pearl'; m.moves = [{ id: 'bump', pp: 35 }]; m.known = ['bump']; nearly(m); const was = copy(m); fresh([m]); wild(foe(5)); win();
        eq(`${s.name} at Lv${lv}`, {
          name: nameOf(m), lv: m.lv, iv: m.iv, nature: m.nature, item: m.item, gender: m.gender, fullHp: m.hp === maxHp(m), inIndex: seen.includes(to.id),
          abilities: new Set(m.abils).size, abilitiesLost: was.abils.filter(a => !m.abils.includes(a)), movesMissed: to.moves.filter(x => x[0] === lv && !moves(m).includes(x[1])),
        }, {
          name: to.name, lv, iv: was.iv, nature: was.nature, item: was.item, gender: to.female == null ? null : was.gender || m.gender, fullHp: true, inIndex: true,
          abilities: to.evolve ? 3 : 4, abilitiesLost: [], movesMissed: [],
        });
      }
      // B stops it. A win without a level-up does not bring it back, the next level does
      const lv = FOE.evolve.level, NEXT = SPECIES[FOE.evolve.to].name, m = foe(lv - 1, { moves: ['bump'], comp: true });
      nearly(m); m.hp -= 4; fresh([m]); wild(foe(5)); ko(); until(() => dialog && dialog.cancel, 'the evolution'); P('b'); field();
      eq('B while it evolves', { name: nameOf(m), lv: m.lv, said: heard(`${FOE.name} stopped evolving!`) }, { name: FOE.name, lv, said: true }); said.length = 0;
      wild(foe(2)); win(); eq('a win with no level-up after that', { name: nameOf(m), lv: m.lv, asked: heard('evolving') }, { name: FOE.name, lv, asked: false });
      nearly(m); wild(foe(5)); win();
      eq('the next level after that', { name: nameOf(m), lv: m.lv, hpMissing: maxHp(m) - m.hp, follows: buddy.spr === buddyArt() }, { name: NEXT, lv: lv + 1, hpMissing: 4, follows: true });
      // one caught above its evolution level waits for its next level-up (v0.27.2)
      const f = foe(lv + 2, { hp: 1, moves: ['bump'] }); fresh([me(50)], { items: { seed_pod: 1 } }); wild(f);
      __roll = 0; cmd('POD'); field(); __roll = .5; healAll(); team.reverse();
      wild(foe(2)); win(); eq(`one caught at Lv${lv + 2}, after a win with no level-up`, { name: nameOf(f), asked: heard('evolving') }, { name: FOE.name, asked: false });
      nearly(f); wild(foe(5)); win(); eq('and after its next level-up', { name: nameOf(f), lv: f.lv }, { name: NEXT, lv: lv + 3 });
    },

    team() {
      const l = [10, 20, 30].map(lv => me(lv, { moves: ['bump', 'harden'] })), [c, b, a] = l; fresh(l);
      teamOption(0, 'SWITCH'); slot(2); P('a'); out(); is('the levels after SWITCH of the first and third', levels(), [30, 20, 10]);
      teamOption(1, 'FOLLOW'); out(); teamOption(2, 'FOLLOW'); out(); is('who follows after asking the second, then the third', [a, b, c].map(m => !!m.comp), [false, false, true]);
      teamOption(2, 'UNFOLLOW'); out(); eq('UNFOLLOW', { anyone: l.some(m => m.comp), sprite: !buddy.spr.none }, { anyone: false, sprite: false });
      // a battle leaves your order, HP and status as they are; move uses are full again and stat changes gone at the next one
      const state = () => ({ team: levels(), hpMissing: maxHp(a) - a.hp, status: a.status, used: MOVES.harden.pp - a.moves[1].pp, defense: B && B.st.me.def });
      a.hp -= 7; a.status = 'par'; wild(foe(5)); use(1); turn(); eq('after HARDEN', state(), { hpMissing: 7, status: 'par', used: 1, defense: 1 });
      swap(1); win(); eq('after the battle', state(), { team: [30, 20, 10], hpMissing: 7, status: 'par', used: 1 });
      wild(foe(5)); eq('in the next battle', state(), { team: [30, 20, 10], hpMissing: 7, status: 'par', used: 0, defense: 0 });
    },

    items() {
      const kind = (...kinds) => Object.keys(ITEMS).filter(k => kinds.includes(ITEMS[k].effect.kind)), attacks = Object.keys(MOVES).filter(k => MOVES[k].category !== 'status');
      // one with exactly 100 max HP, so that percentages read as HP
      const at100 = s => { for (let lv = 10; lv <= 60; lv++) if (maxHp(mon(s, lv)) === 100) return lv; };
      const S = species(at100, 'with 100 max HP somewhere from Lv10 to 60'), LV = at100(S), hundred = x => mon(S, LV, { moves: ['harden'], ...x });
      // medicine: does what it says, is used up when it helps, and stays in the bag when it can't
      const CURES = { 'bad poison': 'psn', burn: 'brn', paralysis: 'par', sleeping: 'slp', frostbite: 'frb' }, ILLS = Object.values(CURES);
      for (const k of kind('heal', 'revive', 'cure', 'restore')) {
        const d = ITEMS[k].desc, pct = /(\d+)% of max HP/.exec(d), revives = d.startsWith('Revives'), heals = pct ? +pct[1] : /full(y restores)? HP/i.test(d) ? 100 : 0;
        const cures = d.includes('every status problem') ? ILLS : Object.keys(CURES).filter(w => d.includes(w)).map(w => CURES[w]);
        if (!heals && !cures.length) { notes.push(`${ITEMS[k].name} is not checked: this test does not understand "${d}"`); continue; }
        for (const [hp, ill] of [[0, null], ...[40, 90, 100].flatMap(hp => [null, ...ILLS].map(ill => [hp, ill]))]) {
          const after = hp ? { hp: revives ? hp : Math.min(100, hp + heals), status: cures.includes(ill) ? null : ill } : { hp: revives ? heals : 0, status: null };
          const helps = after.hp !== hp || after.status !== ill, m = hundred({ hp, status: ill });
          fresh([m], { items: { [k]: 2 } }); pause('BAG', k, S.name); out();
          eq(`${ITEMS[k].name} at ${hp} of 100 HP${ill ? ' with ' + ill : ''}`,
            { hp: m.hp, status: m.status, left: bag[k], noEffect: heard("won't have any effect") }, { ...after, left: helps ? 1 : 2, noEffect: !helps });
        }
      }
      // held items change hands without being lost or copied
      const a = hundred(), b = me(30), held = (...rows) => teamOption(0, 'ITEM', ...rows); fresh([a, b], { items: { mend_berry: 1, tide_pearl: 1 } });
      held('GIVE', 'mend_berry'); out(); eq('GIVE', { item: a.item, bag }, { item: 'mend_berry', bag: { tide_pearl: 1 } });
      held('GIVE', 'tide_pearl'); out(); eq('GIVE to one with an item', { item: a.item, bag }, { item: 'tide_pearl', bag: { mend_berry: 1 } });
      held('TAKE'); out(); eq('TAKE', { item: a.item, bag }, { item: null, bag: { mend_berry: 1, tide_pearl: 1 } });
      held(); list(); is('the choices with nothing to take', rows(), ['GIVE', 'TAKE (grey)']); out();
      pause('BAG', 'tide_pearl', nameOf(b)); out(); eq('giving one from the bag', { item: b.item, bag }, { item: 'tide_pearl', bag: { mend_berry: 1 } });
      fresh([a]); held('GIVE'); list(); ok(heard('no items to hold'), 'GIVE with an empty bag should say so', said); out();
      // held items in battle, [HP, status, item] after each of two turns of doing nothing
      const twoTurns = (item, x) => { const m = hundred({ item, ...x }); fresh([m]); wild(foe(5)); return [1, 2].map(() => { use(0); turn(); return [m.hp, m.status, m.item]; }); };
      is('MEND BERRY just over half HP', twoTurns('mend_berry', { hp: 51 }), [[51, null, 'mend_berry'], [51, null, 'mend_berry']]);
      is('MEND BERRY at half HP, 25% once', twoTurns('mend_berry', { hp: 50 }), [[75, null, null], [75, null, null]]);
      is('HONEYCOMB, 1/16 a turn', twoTurns('honeycomb', { hp: 40 }), [[46, null, 'honeycomb'], [52, null, 'honeycomb']]);
      for (const [k, cures] of [['clear_berry', ['psn', 'frb']], ['orange_peel', ILLS]]) for (const ill of ILLS) {
        const [, status, item] = twoTurns(k, { status: ill, slp: 3 })[0];
        eq(`${ITEMS[k].name} with ${ill}, after a turn`, { status, item }, cures.includes(ill) ? { status: null, item: null } : { status: ill, item: k });
      }
      // "Held: X moves deal N% more damage", X a type or a category, and no more for other moves
      for (const k of kind('hold')) {
        const [, what, n] = /^Held: (\w+) moves deal (\d+)% more damage/.exec(ITEMS[k].desc) || []; if (!what) continue;
        const fits = mv => [MOVES[mv].type, MOVES[mv].category].includes(what);
        for (const [mv, x] of [[attacks.find(fits), 1 + n / 100], [attacks.find(mv => !fits(mv)), 1]]) {
          const plain = species(s => s.types.length === 1 && (TYPECHART[MOVES[mv].type][s.types[0]] ?? 1) === 1, `that takes ordinary damage from ${mv}`);
          const m = mon(S, 100, { moves: [mv] }), f = mon(plain, 60), hits = () => calcDamage(m, f, 'me', mv).max; fresh([m]); wild(f);
          const without = hits(); m.item = k; ok(Math.abs(hits() / without - x) < .03, `${ITEMS[k].name} should make ${MOVES[mv].name} do x${x}`, hits() / without);
        }
        if (!/locked into its first move/.test(ITEMS[k].desc)) continue; // OATH BAND, STAR LENS
        const m = hundred({ item: k, moves: ['harden', 'war_cry'] }); fresh([m, me(20)]); wild(foe(5)); use(1); turn();
        const t = B.turn; use(0); until(() => B.mode === 'moves' && !dialog, 'the move list'); P('b');
        eq(`${ITEMS[k].name} and a second move`, { said: heard(`locked into ${MOVES.war_cry.name}`), turns: B.turn }, { said: true, turns: t });
        swap(1); swap(1); use(0); turn(); is(`turns with ${ITEMS[k].name} after switching out and back in`, B.turn, t + 3);
      }
      // a SKILL SEED teaches a species on its list, or one that learns the move later by itself, and is used up only then
      const seed = kind('teach')[0], mv = ITEMS[seed].effect.move, NEW = MOVES[mv].name, never = species(s => !seedable(s.id, mv), `that can't learn ${NEW}`);
      const listed = species(s => s.teach.includes(mv), `that takes ${NEW}`), later = species(s => s.moves.some(([l, k]) => k === mv && l > 5), `that learns ${NEW} after Lv5`);
      const plant = (s, mvs) => { const m = mon(s, 5, { moves: mvs }); fresh([m], { items: { [seed]: 1 } }); pause('BAG', seed, s.name); return m; };
      for (const s of [listed, later]) {
        const m = plant(s, ['bump']); out();
        eq(`${NEW} seed for a Lv5 ${s.name}`, { moves: moves(m), bag, logged: movesSeen.includes(mv) }, { moves: ['bump', mv], bag: {}, logged: true });
      }
      for (const [s, mvs, why] of [[never, ['bump'], `can't learn ${NEW}`], [listed, ['bump', mv], `already knows ${NEW}`]]) {
        const m = plant(s, mvs); out(); eq(`${NEW} seed for one that ${why}`, { moves: moves(m), bag, said: heard(why) }, { moves: mvs, bag: { [seed]: 1 }, said: true });
      }
      const six = ['bump', ...strangers(listed, 5)], fourth = MOVES[six[3]].name;
      for (const how of [fourth, "DON'T LEARN", 'B']) {
        const m = plant(listed, six); answer(how); until(() => menu && !dialog || inField(), 'the bag'); out();
        eq(`${NEW} seed with six moves, answering ${how}`, { moves: moves(m), bag },
          how === fourth ? { moves: [...six.filter((k, i) => i !== 3), mv], bag: {} } : { moves: six, bag: { [seed]: 1 } });
      }
      // names and numbers stay apart in the lists
      const labels = () => menu.items.map(i => i.label), hps = [], everyone = DATA.species.map(s => mon(s, 100));
      fresh([me(5)], { items: Object.fromEntries(Object.keys(ITEMS).map(k => [k, 1])) }); pause('BAG'); list();
      is('the rows of the bag where the name runs into the count', labels().filter(l => !/\S +x1$/.test(l)), []);
      while (everyone.length) { fresh(everyone.splice(0, 6), { items: { herb_salve: 1 } }); pause('BAG', 'herb_salve'); list(); hps.push(...labels()); }
      is('the rows of the monster list where the name runs into the HP', hps.filter(l => !/\S +\d+\/\d+/.test(l)), []);
    },

    shops() {
      // every item on every shelf: with exactly the money for ten, a dollar short of ten, and a dollar short of one
      for (const [shop, items] of Object.entries(DATA.shops)) for (const k of items) {
        const price = ITEMS[k].price, open = cash => { fresh([me(5)], { cash }); shopMenu(shop); pick(k); const shelf = menu.items[menu.i].label; P('a'); return shelf; };
        const shelf = open(price * 10); choose('BUY 10'); list(); const ten = { money, bag };
        open(price * 10 - 1); const offer = rows(); choose('BUY 5'); list(); const five = { money, bag };
        open(price - 1); list(); const none = { money, bag };
        ok(new RegExp(`\\S +${price}$`).test(shelf), `${shop}: name and price (${price}) should stand apart on the shelf`, shelf);
        eq(`${shop}: ${itemLabel(k)}`, { offer, ten, five, none }, {
          offer: [`BUY 1 ${price}`, `BUY 5 ${price * 5}`, `BUY 10 ${price * 10} (grey)`], ten: { money: 0, bag: { [k]: 10 } }, five: { money: price * 5 - 1, bag: { [k]: 5 } }, none: { money: price - 1, bag: {} },
        });
      }
    },

    pc() {
      const open = () => { pcOpen(); until(() => pcView && !dialog, 'the PC'); }, back = () => until(() => pcView && !menu && !dialog, 'the PC again');
      const act = label => { P('a'); choose(label); back(); }, row = n => Math.floor(n / 6), BOX = [0, 1, 2, 3, 4, 5, 6, 7];
      const at = (side, i, box = pcView.box) => { // move the cursor to a team slot, or to a place in a box
        press('r', () => pcView.box === box, `BOX ${box + 1}`);
        if (side === 'team') { press('left', () => pcView.side === 'team', 'the team column'); return press('down', () => pcView.ti === i, `team slot ${i + 1}`); }
        if (pcView.side === 'team') P('right');
        press('down', () => row(pcView.sel) === row(i), `box row ${row(i) + 1}`); press(pcView.sel > i ? 'left' : 'right', () => pcView.sel === i, `box place ${i + 1}`);
      };
      const move = (from, to) => { at(...from); act('MOVE'); at(...to); P('a'); back(); }, box = (n, b) => Array.from({ length: n }, () => foe(3, { box: b }));
      const well = m => m.hp === maxHp(m) && !m.status && m.moves.every(x => x.pp === MOVES[x.id].pp); // healed
      const all = () => ({ team: levels(), boxes: storage.map(m => `${m.lv} in BOX ${m.box + 1}`).sort() }); // everyone by level
      // DEPOSIT heals it and stops it following you, its item stays with it; WITHDRAW puts it at the end of the team
      const b = me(20, { hp: 1, status: 'psn', item: 'mend_berry', comp: true }); b.moves[0].pp = 0; fresh([me(10), b, me(30)]); open(); at('team', 1); act('DEPOSIT');
      eq('DEPOSIT', { ...all(), healed: well(b), item: b.item, follows: !!b.comp, said: heard('stored in BOX 1 and fully healed') },
        { team: [10, 30], boxes: ['20 in BOX 1'], healed: true, item: 'mend_berry', follows: false, said: true });
      at('box', 0); act('WITHDRAW'); eq('WITHDRAW', { ...all(), box: 'box' in b }, { team: [10, 30, 20], boxes: [], box: false });
      // MOVE puts one anywhere. On someone else the two trade places, and only the one that goes into a box is healed
      const hurt = [10, 20, 30].map(lv => me(lv, { hp: 5 })); fresh(hurt, { boxes: [[41, 0], [42, 0], [43, 3]].map(([lv, box]) => foe(lv, { box })) }); open();
      move(['team', 0], ['team', 2]); eq('MOVE onto a team member', all(), { team: [30, 20, 10], boxes: ['41 in BOX 1', '42 in BOX 1', '43 in BOX 4'] });
      move(['team', 1], ['box', 1]); eq('MOVE from the team onto one in a box', all(), { team: [30, 42, 10], boxes: ['20 in BOX 1', '41 in BOX 1', '43 in BOX 4'] });
      is('who is healed after that trade', hurt.map(well), [false, true, false]);
      move(['box', 0, 0], ['box', 0, 3]); eq('MOVE onto one in another box', all(), { team: [30, 42, 10], boxes: ['20 in BOX 1', '41 in BOX 4', '43 in BOX 1'] });
      move(['box', 0, 3], ['box', 7, 6]); eq('MOVE to an empty place in another box', all(), { team: [30, 42, 10], boxes: ['20 in BOX 1', '41 in BOX 7', '43 in BOX 1'] });
      move(['box', 0, 6], ['team', 4]); eq('MOVE from a box to an empty team slot', all(), { team: [30, 42, 10, 41], boxes: ['20 in BOX 1', '43 in BOX 1'] });
      move(['team', 3], ['box', 2, 4]); eq('MOVE from the team to an empty place in a box', all(), { team: [30, 42, 10], boxes: ['20 in BOX 1', '41 in BOX 5', '43 in BOX 1'] });
      // what it refuses changes nothing
      const six = [11, 12, 13, 14, 15, 16].map(lv => me(lv)), refuse = (why, mons, boxes, from, label, to) => {
        fresh(mons, { boxes }); const was = all(); open(); at(...from); act(label); if (to) { at(...to); P('a'); back(); } eq(`"${why}"`, { ...all(), said: heard(why) }, { ...was, said: true });
      };
      refuse('Your team is full!', six, box(1, 0), ['box', 0], 'WITHDRAW'); refuse('Every box is full!', six, BOX.flatMap(b => box(30, b)), ['team', 0], 'DEPOSIT');
      refuse("can't deposit your last monster", [me(9)], box(1, 0), ['team', 0], 'DEPOSIT'); refuse("can't store your last monster", [me(9)], box(1, 0), ['team', 0], 'MOVE', ['box', 5]);
      const a = me(9); fresh([a, me(10)], { boxes: [...box(30, 0), ...box(30, 1)] }); open(); at('team', 0, 1); act('DEPOSIT');
      eq('DEPOSIT with BOX 1 and 2 full', { box: a.box + 1, said: heard('stored in BOX 3') }, { box: 3, said: true });
      // whatever is pressed, nobody is lost, copied or left without a place
      const five = [11, 12, 13, 14, 15].map(lv => me(lv)), boxed = BOX.flatMap(b => box(b < 2 ? 30 : 5, b)), everyone = five.concat(boxed); five[2].comp = true;
      let seed = 20261225, moved = 0, wrong = ''; const dice = n => (seed = seed * 16807 % 2147483647) % n; fresh(five, { boxes: boxed });
      for (let i = 0; i < 3000 && !wrong; i++) {
        if (inField()) open(); P(['a', 'a', 'a', 'down', 'up', 'left', 'right', 'l', 'r', 'b'][dice(10)]); if (card) P('b');
        const now = team.concat(storage); moved += storage.length !== boxed.length;
        if (now.length !== everyone.length || !everyone.every(m => now.includes(m))) wrong = 'someone was lost or copied';
        else if (team.length < 1 || team.length > 6 || BOX.some(b => boxMons(b).length > 30)) wrong = 'the team or a box holds too many or too few';
        else if (team.some(m => 'box' in m) || storage.some(m => !BOX.includes(m.box))) wrong = 'someone has no place';
        else if (storage.some(m => m.comp || !well(m))) wrong = 'one in a box still follows you or is not healed';
      }
      ok(!wrong, `after random presses at the PC, ${wrong}`); ok(moved > 100, 'the random presses should have moved monsters about', moved);
    },

    inn() {
      const l = [me(10, { hp: 1, status: 'brn' }), me(20, { hp: 0 }), foe(30, { hp: 9, status: 'slp', slp: 2 })]; for (const m of l) m.moves[0].pp = 0;
      fresh(l); centerAct('heal'); choose('HEAL'); field();
      is('[HP, status, move uses] of the team after the nurse', l.map(m => [m.hp, m.status, m.moves[0].pp]), l.map(m => [maxHp(m), null, MOVES[m.moves[0].id].pp]));
      // the tutor: moves you have seen, for half the price of the seed, or $300 when no shop sells one. The species gets a tutor list
      // of two moves with a seed and one without for this, so that it does not matter who has a tutor in the data
      const own = ME.tutor, seeds = Object.values(ITEMS).filter(i => i.effect.kind === 'teach' && i.price).slice(0, 2), [mv, hidden] = seeds.map(i => i.effect.move), [half, half2] = seeds.map(i => i.price / 2);
      const unsold = Object.keys(MOVES).find(k => k !== 'bump' && !ITEMS['skill_' + k]), six = Object.keys(MOVES).filter(k => ![mv, hidden, unsold].includes(k)).slice(0, 6), NEW = MOVES[mv].name;
      const lesson = (cash, mvs = ['bump'], known = [mv, unsold]) => {
        const m = me(20, { moves: mvs }); fresh([m], { cash }); movesSeen = known.slice(); centerAct('tutor'); choose(ME.name); return m;
      };
      try {
        ME.tutor = [mv, hidden, unsold];
        let m = lesson(9999, ['bump'], []); field();
        eq('before you have seen any of its moves', { moves: moves(m), money, said: heard("you haven't seen any of them yet") }, { moves: ['bump'], money: 9999, said: true });
        m = lesson(half); list(); is("the tutor's list", rows(), [`${NEW} $${half}`, `??? $${half2} (grey)`, `${MOVES[unsold].name} $300`]);
        choose(NEW); field(); eq('a lesson for exactly the money', { moves: moves(m), money }, { moves: ['bump', mv], money: 0 });
        m = lesson(300); choose(MOVES[unsold].name); field(); eq('a lesson in a move no shop sells', { moves: moves(m), money }, { moves: ['bump', unsold], money: 0 });
        m = lesson(half - 1); choose(NEW); list();
        eq('a dollar short', { moves: moves(m), money, said: heard(`costs $${half}`) }, { moves: ['bump'], money: half - 1, said: true });
        m = lesson(half, six); choose(NEW, MOVES[six[1]].name); field();
        eq('a lesson for one with six moves', { moves: moves(m), money }, { moves: [...six.filter((k, i) => i !== 1), mv], money: 0 });
        m = lesson(half, six); choose(NEW); until(() => menu && menu.items.length === 6 && !dialog, 'which move to forget'); P('b'); list();
        eq('B instead of forgetting one', { moves: moves(m), money }, { moves: six, money: half });
      } finally { ME.tutor = own; }
      // the relearner: every move it ever knew and every level-up move up to its level
      const s = species(s => s.moves.length > 7, 'with eight level-up moves'), lv = s.moves[4][0], m = mon(s, lv), [odd] = strangers(s, 1); m.known.push(odd);
      const want = new Set([odd, ...s.moves.filter(([l, k]) => l <= lv && k !== 'bump').map(x => x[1])]); fresh([m]); centerAct('relearn'); choose(s.name); list();
      is(`the relearner's list for a Lv${lv} ${s.name} that once knew ${MOVES[odd].name}`, menu.items.map(i => i.label.slice(0, 14).trim()).sort(), [...want].map(k => MOVES[k].name).sort());
      // healing by the clock: empty to full in 60 real minutes. Not the fainted, not a status, and not during a battle
      const a = me(40, { hp: 1, status: 'par', moves: ['harden', 'bump'] }), b = me(40, { hp: 0 }), max = maxHp(a), wait = min => { __later(min * 60000); __frames(1); };
      fresh([a, b]); wait(30); ok(Math.abs(a.hp - 1 - max / 2) <= 1, `30 minutes should give back half of ${max} HP`, a.hp);
      wait(31); eq('after an hour', { hp: a.hp, status: a.status, fainted: b.hp }, { hp: max, status: 'par', fainted: 0 });
      a.hp = 1; wild(foe(5)); wait(45); use(0); turn(); is('the HP after 45 minutes in a battle', a.hp, 1);
      win(); ok(a.hp < 5, 'that time should not be made up for after the battle either', a.hp);
    },

    sim() {
      // win or lose, a practice battle changes nothing but the EVs of whoever earned them (v0.41)
      const start = (mons, level) => {
        fresh(mons, { items: { seed_pod: 1 }, cash: 50 }); simOpen(); choose(level, 'RANDOM TEAM', 'FOE LEVEL: 5'); until(() => B, 'the practice battle');
        B.trainer.team = [foe(5), foe(5)]; B.trainer.def.strategy = { noSwitch: true }; B.foe = B.trainer.team[0]; B.dispFoe = B.foe.hp; turn();
      };
      for (const level of ['MY TEAM, AS IS', 'TEAM COPY AT Lv50']) { // the first can't fight as it is, so the second one starts there
        const l = [me(10, { hp: 0 }), me(20, { item: 'mend_berry', hp: 9, status: 'brn' }), me(30)], e = sum(FOE.evYield); l[1].moves[0].pp = 3;
        const was = copy(l); start(l, level); swap(2); cmd('POD'); win();
        is(`the EVs earned with ${level}`, l.map(evTotal), level === 'MY TEAM, AS IS' ? [0, e, 2 * e] : [e, 0, 2 * e]); l.forEach((m, i) => { was[i].ev = m.ev; });
        eq(`after winning with ${level}`, { team, money, bag }, { team: was, money: 50, bag: { seed_pod: 1 } });
      }
      const l = [me(10, { hp: 1, moves: ['harden'] })], was = copy(l); start(l, 'MY TEAM, AS IS'); B.foe.moves = [{ id: 'bump', pp: 35 }]; use(0); field();
      eq('after losing', { team, areaName, said: heard('You lost the practice battle') }, { team: was, areaName: 'town', said: true });
    },

    trainers() {
      const T = DATA.trainers, gyms = Object.keys(T).filter(id => T[id].gym), others = Object.keys(T).filter(id => !T[id].gym && !T[id].beat);
      // a win pays the trainer's rate for every level of the strongest monster; losing or giving up costs nothing but the trip home
      fresh([me(50)], { cash: 5 }); trainer(6, 9, 7); win();
      eq('beating Lv6, 9 and 7 at $10 a level', { money, said: heard('You got $90 for winning!'), beaten }, { money: 95, said: true, beaten: ['_t'] });
      for (const how of ['FORFEIT', 'fainting']) {
        const l = [me(50, { hp: 3, moves: ['harden'] }), me(9, { hp: 0 })]; fresh(l, { cash: 5 }); setArea('beacon'); trainer(6);
        if (how === 'FORFEIT') { cmd('RUN'); answer('B'); ok(atMenu(), 'B should not give up the battle'); cmd('RUN'); choose('FORFEIT'); }
        else { l[0].hp = 1; B.foe.moves = [{ id: 'bump', pp: 35 }]; use(0); }
        field(); eq(`after ${how}`, { money, beaten, areaName, healed: l.every(m => m.hp === maxHp(m)) }, { money: 5, beaten: [], areaName: 'town', healed: true });
      }
      // gyms go by the badges you hold (v0.19): the leader's best is Lv14 + 10 a badge with 3 to 6 monsters, the others' Lv11 + 10 with 2 to 4,
      // each as far evolved as its level allows
      for (const id of gyms) {
        const t = T[id], teams = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(b => { badges = Object.keys(BADGES).slice(0, b); return trainerTeam(id); }), sizes = teams.map(l => l.length);
        const wrongStage = t.underLevelOk ? [] : teams.flat().filter(([s, lv]) => lv < minLv(s) || SPECIES[s].evolve && lv >= SPECIES[s].evolve.level);
        eq(`${t.name}'s team`, { best: teams.map(l => Math.max(...l.map(x => x[1]))), without: sizes[0], withAll: sizes[8], shrinks: sizes.some((n, b) => n < sizes[b - 1]), wrongStage },
          { best: teams.map((_, b) => (t.leader ? 14 : 11) + 10 * b), without: t.leader ? 3 : 2, withAll: t.leader ? 6 : 4, shrinks: false, wrongStage: [] });
      }
      // everyone in person: badge and gift once, the money every time; gyms battle again after an hour, other trainers after a day
      const talk = id => { // stand in front of them and press A; true if it comes to a battle
        const t = T[id], [dx, dy] = DIRS[t.dir]; setArea(t.area); player = ent(t.x + dx, t.y + dy, SPR.player, OPP[t.dir]); buddy = ent(player.x, player.y, buddyArt());
        said.length = 0; P('a'); until(() => B || inField(), 'an answer'); if (B) calm(); return !!B;
      };
      const paid = t => { if (!B) return false; const best = Math.max(...B.trainer.team.map(m => m.lv)), had = money; win(); return money - had === t.pay * best; };
      for (const id of [...gyms, ...others]) {
        const t = T[id], wait = (t.gym ? 1 : 24) * 3600e3, r = {}; fresh([me(100, { moves: ['bump', 'jet_squirt'] })], { medals: 0 });
        r.battles = talk(id); r.pays = paid(t); r.badges = badges.slice(); r.bag = copy(bag); r.rightAfter = talk(id); r.talks = heard(t.after[0].slice(0, 20));
        __later(wait - 1000); r.justBefore = talk(id); __later(1000); r.again = talk(id); r.paysAgain = paid(t); r.badgesAgain = badges; r.bagAgain = bag;
        const medal = t.badge ? [t.badge] : [], gift = t.gift ? { [t.gift]: 1 } : {};
        eq(`${t.name}, due again after ${wait / 3600e3} h`, r,
          { battles: true, pays: true, badges: medal, bag: gift, rightAfter: false, talks: true, justBefore: false, again: true, paysAgain: true, badgesAgain: medal, bagAgain: gift });
      }
    },
  };

  for (const [name, run] of Object.entries(SECTIONS)) {
    section = name; const e0 = __errs.length;
    try { run(); } catch (e) { bad.push(`${name}: ${e.message}`); }
    for (const e of new Set(__errs.slice(e0))) bad.push(`${name}: page error: ${e}`);
  }
  return { bad, notes, checks };
}

(async () => {
  const b = await chromium.launch(), t0 = Date.now();
  const p = await b.newPage({ viewport: { width: 480, height: 432 } }), perr = []; p.on('pageerror', e => perr.push(e.message));
  await p.addInitScript(harness);
  await p.goto('file://' + path.join(WEB, 'index.html'));
  await p.waitForFunction(() => typeof __frames === 'function' && typeof SPR !== 'undefined' && SPR.player && (__frames(2), scene === 'title' && !!menu), null, { timeout: 15000, polling: 20 });
  const { bad, notes, checks } = await p.evaluate(play), fails = bad.concat(perr.map(e => 'page error: ' + e));
  await b.close();
  for (const n of notes) console.log('note: ' + n);
  console.log(fails.length ? `TEAMTEST FAILED (${fails.length})\n` + fails.slice(0, 60).join('\n') + (fails.length > 60 ? `\n... and ${fails.length - 60} more` : '')
    : `TEAMTEST PASSED (${checks} checks, ${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('TEAMTEST ERROR:', e); process.exit(2); });
