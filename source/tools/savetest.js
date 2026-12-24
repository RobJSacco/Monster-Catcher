#!/usr/bin/env node
// Save compatibility test (CONTRIBUTING rule 4: keep saves compatible). Loads the real game in headless Chromium; for
// every save below it goes through the title screen (CONTINUE), tours every pause-menu screen (INDEX + entries + move
// log, TEAM + every summary page, ITEM/GIVE, BAG, CARD, QUESTS, SCOPE), the PC (every box, a stored monster's summary)
// and SAVE, then CONTINUEs from what it saved and saves again. B must back out one level at a time and never trap you.
//  (a) current format: load -> save keeps every field (team, boxes, bag, money, badges, quests, Index, moves seen,
//      trainers, scope, follower, position); a second load changes nothing; the SOUND setting survives a restart
//  (b) older saves: the current save with each field the loader defaults deleted (one at a time), plus two legacy
//      shapes rebuilt from the migrations in loadMonsters (pods, retired items and pickup spots, no IVs, frz, a single
//      ability, 4 moves). They must load, keep the team / money / bag / Index, and come out in the current format
//  (c) edge states: empty bag, one monster, all fainted, full PC (8 x 30), everything maxed
//  (d) moved maps: a save on a wandering NPC's home tile, on a tile that is now blocked, in an area that no longer
//      exists, or off the map lands the player on a walkable tile
//  (e) unreadable and broken saves: CONTINUE is greyed out, or a load that fails lands back on the title with it greyed
//      out; the title never freezes, the save text is untouched, and START, SAVE, TITLE bring CONTINUE back
//  (f) odd saves the loader recovers (no follower position, a pre-v4 trail save, no dir, IVs without EVs, no box list,
//      unusable HP or healing values, one missing stat, an empty party with boxed monsters): must load and play,
//      including the first passive-healing tick
//  (h) storage the browser refuses, full (writes throw) or blocked (reads throw too): the title still comes up, SOUND
//      still switches, SAVE says the game was not saved, an earlier save is untouched, and the game keeps running
// The game loop runs on a test-driven clock (requestAnimationFrame stepped by the test), so every key press lands on a
// known frame and nothing waits on wall time. Usage: node tools/savetest.js [webDir]   -> exit 1 on any failure.
'use strict';
const path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }
const WEB = path.resolve(process.argv[2] || path.join(__dirname, '..', 'web'));

// runs in the page before the game: test-driven frames, key presses, and a name for whatever screen has the input
function harness([save, sound, t0]) {
  if (save != null) localStorage.setItem('mc_save', save); else localStorage.removeItem('mc_save');
  if (sound != null) localStorage.setItem('mc_sound', sound); else localStorage.removeItem('mc_sound');
  let q = [], now = 0; window.requestAnimationFrame = f => q.push(f); performance.now = () => now;
  let later = 0; Date.now = () => t0 + later; window.__later = ms => { later += ms; }; // passive healing runs on Date.now: the test's clock, never the host's
  window.__errs = [];
  window.__frames = n => { for (let i = 0; i < n; i++) { now += 1000 / 60; const c = q; q = []; for (const f of c) try { f(now); } catch (e) { __errs.push(e.message); q.push(loop); } } };
  window.__pick = label => { const hit = () => !!menu && (typeof label === 'string' ? menu.items[menu.i].label === label : label.test(menu.items[menu.i].label));
    for (let k = 0, n = menu ? menu.items.length : 0; k < n && !hit(); k++) __press('down'); return hit(); }; // by label (exact, or a pattern), real presses
  window.__press = (k, n = 1) => { for (let i = 0; i < n; i++) { keys[k] = 1; __frames(1); keys[k] = 0; __frames(1); for (let j = 0; j < 60 && fadeTo; j++) __frames(1); } }; // down one frame, up one frame, let any fade finish
  window.__where = () => fadeTo ? 'fading' : scene === 'title' ? (menu ? 'title' : 'title (no menu)') : dialog ? 'dialog' : card ? 'summary'
    : indexView ? (indexView.detail ? 'index entry' : indexView.tab ? 'move log' : 'index') : scopeView ? (scopeView.setup ? 'scope setup' : 'scope')
    : tcView ? (tcView.map ? 'region map' : tcView.quests ? 'quests' : 'trainer card') : menu ? (menu.clock ? 'pause menu' : 'menu:' + menu.items[0].label.trim().split(' ')[0])
    : pcView ? 'pc' : teamView ? 'team' : scene === 'battle' || encFlash ? 'battle' : 'field';
}

// the v0.47.1 save format, field by field. Kept literal on purpose: a field added later is missing here, like in a real
// old save. Values (abilities, max HP, PP) come from today's data.
function fixture() {
  const mon = (id, lv, x = {}) => {
    const mv = learnset(id, lv), m = Object.assign({ id, lv, xp: lv ** 3 + 11, moves: mv.map(k => ({ id: k, pp: MOVES[k].pp })), status: null, hp: 0,
      iv: { hp: 31, atk: 7, def: 19, spa: 0, spd: 25, spe: 12 }, ev: { hp: 4, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 }, nature: NATURE_IDS[(id * 7 + lv) % 25],
      gender: SPECIES[id].female == null ? null : lv % 2 ? 'M' : 'F', abils: rollAbils(id, SPECIES[id].abilities.slice(0, abilN(id))), known: mv.slice() }, x);
    if (!('hp' in x)) m.hp = maxHp(m); return m;
  };
  const hold = Object.keys(ITEMS).find(k => ITEMS[k].effect.kind === 'hold'), seed = Object.keys(ITEMS).find(k => ITEMS[k].effect.kind === 'teach');
  const team = [mon(1, 18), mon(9, 24, { comp: true, item: hold }), mon(11, 30, { hp: 0 }), mon(3, 9, { status: 'brn' }), mon(10, 14)];
  const storage = [mon(5, 6, { box: 0 }), mon(7, 12, { box: 0 }), mon(20, 21, { box: 3 }), mon(29, 33, { box: 7 })];
  const all = team.concat(storage), pk = Object.keys(DATA.pickups), hp = Object.keys(DATA.hiddenPickups);
  setArea('trail'); const [x, y] = AREA.start, [bx, by] = [[x, y + 1], [x, y - 1], [x - 1, y], [x + 1, y]].find(([a, b]) => !SOLID[map[b][a]] && !inBuilding(a, b) && !npcAt(a, b));
  return { v: 5, area: 'trail', x, y, dir: 'left', bx, by, // on a route, so SCOPE opens its species list
    team, storage, seen: [1, 3, 5, 7, 9, 10, 11, 20, 29, 2], caught: [1, 3, 5, 7, 9, 10, 11, 20, 29], bag: { seed_pod: 12, herb_salve: 3, [hold]: 1, [seed]: 2 },
    money: 4321, picked: [pk[0], pk[1], hp[0]], scope: { f: { nature: 'brave', gd: 'M', id: 3, iv: { hp: ['>=', 20], atk: ['>=', 0], def: ['=', 31], spa: ['>=', 0], spd: ['>=', 0], spe: ['>=', 0] } } },
    scopeChain: { id: 3, n: 4 }, beaten: ['wren'], beatenAt: { wren: Date.now() - 60000 }, quests: { show_glimmoth: 'done', parcel_beacon: 'delivered', seed_frost: 'active' },
    movesSeen: [...new Set(all.flatMap(m => m.known))], badges: ['coquina', 'blossom'], ts: Date.now() };
}

// tour of every save-dependent screen from the field; returns what went wrong
function tour() {
  const bad = [], P = __press, W = __where;
  const is = (want, what) => { const w = W(), ok = typeof want === 'function' ? want(w) : w === want; if (!ok) bad.push(`${what}: expected ${want.label || want}, got ${w}`); return ok; };
  const menuWith = label => Object.assign(() => !!menu && !menu.clock && !dialog && menu.items.some(i => i.label === label), { label: `a menu with ${label}` });
  const until = (want, k, n) => { for (let i = 0; i < n && W() !== want; i++) P(k); };
  const field = what => { until('field', 'b', 40); return is('field', `${what}: B back to the field`); };
  const pick = (label, where) => __pick(label) || (bad.push(`${where} has no ${label}`), false); // by label, so a new menu entry moves nothing
  const pause = label => { P('start'); if (!is('pause menu', 'START opens the pause menu') || !pick(label, 'pause menu')) return false; P('a'); return true; };
  if (pause('INDEX') && is('index', 'INDEX')) {
    P('down', 2); P('a'); if (is('index entry', 'INDEX: A on an entry')) { P('down', 45); P('right'); P('up', 3); P('b'); is('index', 'INDEX entry: B'); }
    P('right'); if (is('move log', 'INDEX: > to the move log')) { P('down', 8); P('b'); is('pause menu', 'move log: B'); }
  }
  field('INDEX');
  if (pause('TEAM') && is('team', 'TEAM')) {
    for (let i = 0; i < team.length; i++) {
      P('a'); if (!is(menuWith('SUMMARY'), `TEAM: A on #${i + 1}`)) break;
      pick('SUMMARY', 'TEAM options'); P('a'); if (is('summary', `TEAM #${i + 1}: SUMMARY`)) { for (let p = 0; p < 4; p++) { P('down', 2); P('right'); } P('b'); is('team', `summary of #${i + 1}: B`); }
      P('down');
    }
    P('a'); if (pick('ITEM', 'TEAM options')) P('a'); if (is(menuWith('GIVE'), 'TEAM: ITEM') && pick('GIVE', 'item menu')) { // the item list (or "no items"), then back one level at a time
      P('a'); P('down', 3); P('b'); for (let k = 0; k < 3 && dialog; k++) P('b'); if (is(menuWith('GIVE'), 'GIVE: B back to the item menu')) { P('b'); is('team', 'item menu: B back to TEAM'); } }
    P('b'); is('pause menu', 'TEAM: B');
  }
  field('TEAM');
  if (pause('BAG')) {
    if (Object.keys(bag).some(k => bag[k] > 0)) { if (is(Object.assign(() => !!menu && menu.bag && !dialog, { label: 'the bag' }), 'BAG')) { P('down', menu.items.length + 1); P('b'); is('pause menu', 'BAG: B'); } }
    else { is('dialog', 'BAG (empty)'); until('pause menu', 'b', 3); is('pause menu', 'empty BAG: B'); }
  }
  field('BAG');
  if (pause('CARD') && is('trainer card', 'CARD')) { P('b'); is('pause menu', 'CARD: B'); }
  field('CARD');
  if (pause('QUESTS') && is('quests', 'QUESTS')) { P('down', 20); P('up', 2); P('b'); is('pause menu', 'QUESTS: B'); }
  field('QUESTS');
  if (pause('SCOPE')) {
    if (routeTable()) { if (is('scope', 'SCOPE')) { P('a'); P('down', 12); until('pause menu', 'b', 3); is('pause menu', 'SCOPE: B'); } }
    else { is('dialog', 'SCOPE (no wild monsters here)'); until('pause menu', 'b', 3); is('pause menu', 'SCOPE dialog: B'); }
  }
  field('SCOPE');
  pcOpen(); until('pc', 'b', 10);
  if (is('pc', 'PC')) {
    P('down', 7); P('right'); P('r', 8); // team column, then every box
    const m = storage[0];
    if (m) { // a stored monster: WITHDRAW / MOVE / SUMMARY -> summary pages -> back to the PC
      for (let k = 0; k < 8 && pcView.box !== m.box; k++) P('r');
      const i = boxMons(m.box).indexOf(m); P('left', pcView.sel % 6); P('up', Math.floor(pcView.sel / 6)); P('right', i % 6); P('down', Math.floor(i / 6));
      P('a'); if (is(menuWith('WITHDRAW'), 'PC: A on a stored monster')) { if (pick('SUMMARY', 'PC options')) P('a'); if (is('summary', 'PC: SUMMARY')) { P('right', 3); P('b'); is('pc', 'PC summary: B'); } }
    }
    P('b'); is('field', 'PC: B');
  }
  field('PC');
  if (pause('SAVE')) { is('dialog', 'SAVE'); }
  field('SAVE');
  return bad;
}

// canonical JSON: key order never matters
const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x);
const strip = s => { const o = JSON.parse(JSON.stringify(s)); delete o.ts; for (const m of (o.team || []).concat(o.storage || [])) delete m.hpAcc; return o; }; // ts / regen accumulator always move
const same = (a, b) => canon(strip(a)) === canon(strip(b));

(async () => {
  const b = await chromium.launch(), fails = [], t0 = Date.now();
  const F = (tag, m) => fails.push(`${tag}: ${m}`);
  let clock = Date.UTC(2026, 0, 1); // Date.now() in every page: a fixed origin, carried from page to page, moved only by __later
  const shut = async p => { clock = await p.evaluate(() => Date.now()); await p.close(); };
  const open = async (save, sound, refuse) => { // refuse: 'full' or 'blocked' storage, from before the game loads
    const p = await b.newPage({ viewport: { width: 480, height: 432 } }), perr = []; p.on('pageerror', e => perr.push(e.message));
    await p.addInitScript(harness, [save, sound, clock]); await p.addInitScript(`window.__tour = ${tour}`);
    if (refuse) await p.addInitScript(how => { const no = () => { throw new DOMException(`storage is ${how}`, how === 'full' ? 'QuotaExceededError' : 'SecurityError'); };
      window.__stored = localStorage.getItem.bind(localStorage); // what is really stored, for the test
      if (how === 'full') Storage.prototype.setItem = no; else Object.defineProperty(window, 'localStorage', { get: no }); }, refuse);
    await p.goto('file://' + path.join(WEB, 'index.html'));
    await p.waitForFunction(() => typeof __frames === 'function' && typeof SPR !== 'undefined' && SPR.player && (__frames(2), scene === 'title' && !!menu), null, { timeout: 15000, polling: 20 });
    return { p, perr };
  };
  // CONTINUE (or START when CONTINUE is greyed out); returns the state the game ends up in
  const boot = async (tag, save, sound, doTour, over) => { // over: HP above today's max is expected (an old save)
    const { p, perr } = await open(save, sound);
    const r = await p.evaluate(([doTour, over]) => {
      const c = menu.items.find(i => i.label === 'CONTINUE'), out = { cont: !!c && !c.disabled, errs: __errs.slice() };
      if (!out.cont) return Object.assign(out, { where: 'title, with CONTINUE greyed out' }); __pick('CONTINUE');
      __press('a'); __frames(30);
      out.where = __where(); out.errs = __errs.slice();
      if (out.where !== 'field' || out.errs.length) return out;
      out.walkable = !blocked(player.x, player.y, player) && player.x >= 0 && player.y >= 0 && player.x < MW && player.y < MH;
      out.pos = [areaName, player.x, player.y];
      __later(5000); __frames(3); if (__errs.length) { out.errs = __errs.slice(); return out; } // first passive-healing ticks
      try { out.hp = team.filter(m => typeof m.hp !== 'number' || !(m.hp >= 0 && (over || m.hp <= maxHp(m))) || 'hpAcc' in m && !Number.isFinite(m.hpAcc)).map(m => `${nameOf(m)} ${JSON.stringify(m.hp)}/${maxHp(m)}`); // HP a number in range
        out.full = team.map(m => m.hp >= maxHp(m));
        out.box = storage.filter(m => m.hp !== maxHp(m) || m.status || m.moves.some(x => x.pp !== MOVES[x.id].pp)).map(nameOf); } // boxes are fully healed
      catch (e) { out.errs = __errs.concat(`working out stats threw: ${e.message}`); return out; }
      localStorage.removeItem('mc_save'); // from here on, mc_save is only what the game itself saves
      if (doTour) out.tour = __tour();
      else { __press('start'); __pick('SAVE'); __press('a'); __press('b', 2); }
      out.errs = __errs.slice(); out.saved = localStorage.getItem('mc_save');
      return out;
    }, [doTour, !!over]);
    r.errs = [...new Set(r.errs.concat(perr))];
    await shut(p);
    if (r.errs.length) F(tag, `page error: ${r.errs.slice(0, 3).join(' | ')}`);
    else if (r.where !== 'field') F(tag, `after the title screen the game is on '${r.where}', not the field`);
    else if (!r.walkable) F(tag, `player loaded onto a blocked tile ${r.pos.join(',')}`);
    if ((r.hp || []).length) F(tag, `HP out of range after loading: ${r.hp.join(', ')}`);
    if ((r.box || []).length) F(tag, `stored monsters not fully healed on load: ${[...new Set(r.box)].join(', ')}`);
    for (const m of r.tour || []) F(tag, m);
    return r;
  };
  const { p: p0 } = await open(null);
  const FIX = await p0.evaluate(`(${fixture})()`); const D = await p0.evaluate(() => ({ ids: Object.keys(ITEMS), species: DATA.species.map(s => s.id), quests: Object.keys(DATA.quests), trainers: Object.keys(DATA.trainers), badges: Object.keys(BADGES), legacyItems: DATA.legacyItems, legacyPickups: DATA.legacyPickups, abil: Object.fromEntries(DATA.species.map(s => [s.id, s.abilities])), female: Object.fromEntries(DATA.species.map(s => [s.id, s.female])), moves: Object.fromEntries(Object.entries(DATA.moves).map(([k, v]) => [k, v.pp])), natures: Object.keys(DATA.natures), learn: Object.fromEntries(DATA.species.map(s => [s.id, s.moves])), baseHp: Object.fromEntries(DATA.species.map(s => [s.id, s.base.hp])), npcHome: AREAS.town.npcs.find(n => !n[4]).slice(1, 3) }));
  await shut(p0);
  const clone = o => JSON.parse(JSON.stringify(o)), mons = s => s.team.concat(s.storage);
  const noIVs = m => { m.hp = m.hp > 0 ? Math.floor(D.baseHp[m.id] * 2 * m.lv / 100) + m.lv + 10 : 0; delete m.iv; delete m.ev; }; // full HP as it was before IVs (the loader's pre-v0.4 formula)
  // a loaded save must come out in today's format
  const complete = (tag, s) => {
    for (const k of ['v', 'area', 'x', 'y', 'dir', 'bx', 'by', 'team', 'storage', 'seen', 'caught', 'bag', 'money', 'picked', 'scopeChain', 'beaten', 'beatenAt', 'quests', 'movesSeen', 'badges', 'ts']) if (!(k in s)) F(tag, `re-saved game has no '${k}'`);
    for (const m of mons(s)) {
      const who = `${tag}: monster #${m.id} Lv${m.lv}`;
      if (!m.moves.length || m.moves.length > 6 || m.moves.some(x => !(x.id in D.moves) || !(x.pp >= 0 && x.pp <= D.moves[x.id]))) fails.push(`${who}: bad moves ${JSON.stringify(m.moves)}`);
      for (const k of ['iv', 'ev']) if (!m[k] || ['hp', 'atk', 'def', 'spa', 'spd', 'spe'].some(x => typeof m[k][x] !== 'number')) fails.push(`${who}: bad ${k}`);
      if (!D.natures.includes(m.nature)) fails.push(`${who}: bad nature ${m.nature}`);
      if (!Array.isArray(m.abils) || !m.abils.length || m.abils.some(a => !D.abil[m.id].includes(a))) fails.push(`${who}: bad abilities ${JSON.stringify(m.abils)}`);
      if (D.female[m.id] == null ? m.gender !== null : !['M', 'F'].includes(m.gender)) fails.push(`${who}: bad gender ${m.gender}`);
      if (!Array.isArray(m.known) || m.moves.some(x => !m.known.includes(x.id))) fails.push(`${who}: known moves missing`);
      if ('ability' in m) fails.push(`${who}: still has the retired 'ability' field`);
      if (![null, 'psn', 'brn', 'par', 'slp', 'frb'].includes(m.status)) fails.push(`${who}: status ${m.status}`);
    }
    for (const m of s.storage) if (!(m.box >= 0 && m.box < 8)) F(tag, `stored #${m.id} has box ${m.box}`);
  };
  // what the player had must still be there
  const kept = (tag, before, after, skip = []) => {
    const has = k => k in before && !skip.includes(k);
    const sig = l => (l || []).map(m => `${m.id}/${m.lv}/${m.xp}`);
    if (skip.includes('team')) return; // the party was rebuilt (checked by the caller)
    if (canon(sig(before.team)) !== canon(sig(after.team))) F(tag, `team changed: ${sig(before.team)} -> ${sig(after.team)}`);
    if (canon(sig(before.storage).sort()) !== canon(sig(after.storage).sort())) F(tag, `PC boxes changed (${(before.storage || []).length} -> ${after.storage.length} monsters)`);
    const alive = h => h !== null && typeof h === 'object' || +h > 0; // an unusable HP comes back full
    before.team.forEach((m, i) => { const a = after.team[i]; if (a && alive(m.hp) !== (a.hp > 0)) F(tag, `team #${i + 1} ${m.hp > 0 ? 'fainted' : 'came back'} on load`);
      const st = m.status === 'frz' ? 'frb' : m.status || null; if (a && a.status !== st) F(tag, `team #${i + 1} status ${m.status} came back as ${a.status}`); }); // v0.12: frz -> frb
    for (const k of ['seen', 'caught', 'badges', 'quests', 'beaten', 'money', 'scopeChain']) if (has(k) && canon(before[k]) !== canon(after[k])) F(tag, `'${k}' changed: ${canon(before[k])} -> ${canon(after[k])}`);
    if (has('bag')) { const want = {}; for (const [k, n] of Object.entries(before.bag)) { const id = D.legacyItems[k] || k; want[id] = (want[id] || 0) + n; }
      if (canon(want) !== canon(after.bag)) F(tag, `bag changed: ${canon(want)} -> ${canon(after.bag)}`); }
    if (has('picked')) { const want = before.picked.map(k => D.legacyPickups[k] || k); if (canon(want) !== canon(after.picked)) F(tag, `picked-up items changed`); }
    if (has('pods') && after.bag.seed_pod !== before.pods) F(tag, `${before.pods} pods became ${after.bag.seed_pod} SEED PODS`);
    for (const k of ['area', 'x', 'y', 'dir']) if (has(k) && before[k] !== after[k]) F(tag, `position '${k}' changed: ${before[k]} -> ${after[k]}`);
    // moves: a v5 save keeps them as they were; an older one keeps its own moves first, then gets its most recent level-up
    // moves up to 6 (v0.17 note: "Old saves: monsters refilled with their most recent level-up moves up to 6")
    [[before.team, after.team], [before.storage || [], after.storage]].forEach(([B4, AF]) => B4.forEach((m, i) => { const a = AF[i]; if (!a || !m.moves) return;
      const want = m.moves.map(x => x.id); if ((before.v || 0) < 5) for (const mv of D.learn[m.id].filter(([l]) => l <= m.lv).map(x => x[1]).reverse()) if (want.length < 6 && !want.includes(mv)) want.push(mv);
      if (canon(a.moves.map(x => x.id)) !== canon(want)) F(tag, `#${m.id} moves came back as ${a.moves.map(x => x.id)}, expected ${want}`); }));
    before.team.concat(before.storage || []).forEach(m => { for (const k of ['item', 'comp', 'nature', 'gender']) if (k in m && !skip.includes(k)) {
      const a = after.team.concat(after.storage).find(x => x.id === m.id && x.lv === m.lv); if (a && a[k] !== m[k]) F(tag, `#${m.id} '${k}' changed: ${m[k]} -> ${a[k]}`); } });
  };
  // load, tour, save; load that, save again: the second load must change nothing
  const cycle = async (tag, save, opt = {}) => {
    const r1 = await boot(tag, typeof save === 'string' ? save : JSON.stringify(save), null, true, opt.over);
    if (r1.errs.length || r1.where !== 'field') return null;
    if (!r1.saved) { if (!(r1.tour || []).length) F(tag, 'SAVE wrote nothing'); return null; }
    const s1 = JSON.parse(r1.saved); complete(tag, s1); if (typeof save !== 'string') kept(tag, save, s1, opt.skip);
    // every team monster in these fixtures is at full HP or fainted, so a living one must come back full, whatever migrated
    if (typeof save !== 'string') save.team.forEach((m, i) => { if (m && (typeof m.hp === 'object' || +m.hp > 0) && !(opt.injured && i === 0) && r1.full && !r1.full[i]) F(tag, `team #${i + 1} came back below full HP`); });
    const r2 = await boot(tag + ' (reloaded)', r1.saved, null, false, opt.over);
    if (!r2.errs.length && r2.where === 'field') { if (!r2.saved) F(tag, 'saving the reloaded game wrote nothing');
      else if (!same(s1, JSON.parse(r2.saved))) F(tag, 'loading the re-saved game changed it again (save is not stable)'); }
    return s1;
  };

  // (a) current format: load -> save is exact; SOUND survives a restart
  const CUR = Object.assign(clone(FIX), { story: ['b1_lab'], champion: true, legendDone: true }); // v0.48 fields must survive; FIX stays v0.47
  const s = await cycle('current save', CUR);
  if (s && !same(CUR, s)) { const d = Object.keys(CUR).filter(k => canon(strip(CUR)[k]) !== canon(strip(s)[k])); F('current save', `load -> save changed: ${d.join(', ')}`); }
  { const { p } = await open(JSON.stringify(FIX), null);
    const snd = await p.evaluate(() => { __press('a'); __frames(30); __press('start'); __pick(/^SOUND:(ON|OFF)$/); __press('a'); return localStorage.getItem('mc_sound'); }); await shut(p);
    const { p: p2 } = await open(JSON.stringify(FIX), snd);
    const lab = await p2.evaluate(() => { __press('a'); __frames(30); __press('start'); return [soundOn, menu && (menu.items.find(i => /^SOUND:(ON|OFF)$/.test(i.label)) || {}).label]; }); await shut(p2);
    if (snd !== '0' || lab[0] !== false || lab[1] !== 'SOUND:OFF') F('settings', `SOUND:OFF did not survive a restart (stored ${snd}, came back ${lab})`); }

  // (b) older saves: every field the loader defaults, deleted one at a time
  const TOP = ['v', 'bag', 'money', 'picked', 'scope', 'scopeChain', 'beaten', 'beatenAt', 'quests', 'movesSeen', 'badges', 'ts'];
  const MON = { iv: ['iv', 'ev'], nature: ['nature'], abils: ['abils'], gender: ['gender'], known: ['known'], box: ['box'], item: ['item'], comp: ['comp'] };
  for (const k of TOP) { const sv = clone(FIX); delete sv[k]; await cycle(`save without '${k}'`, sv, { skip: [k] }); }
  for (const [name, ks] of Object.entries(MON)) { const sv = clone(FIX); for (const m of mons(sv)) if (name === 'iv') noIVs(m); else for (const k of ks) delete m[k]; await cycle(`save without monster '${name}'`, sv, { skip: ks }); }
  // legacy shapes, rebuilt from the loader's migrations: pre-v0.5 (pods, no money/IVs/natures, frz, 4 moves, old pickup
  // spots) and v0.7-v0.25 (retired items, one rolled 'ability', no boxes / known moves / quests / badges, old scope)
  { const sv = clone(FIX), old = Object.keys(D.legacyPickups);
    for (const k of TOP) delete sv[k]; sv.pods = 7; sv.picked = old.slice(0, 2);
    for (const m of mons(sv)) { noIVs(m); for (const k of ['nature', 'abils', 'gender', 'known', 'box', 'item', 'comp']) delete m[k]; m.moves = m.moves.slice(0, 4); }
    sv.team[0].status = 'frz'; Object.assign(sv.storage[0], { hp: 1, status: 'psn' }); sv.storage[1].moves.forEach(x => { x.pp = 0; });
    await cycle('legacy save (pre-v0.5)', sv, { skip: ['nature', 'gender', 'item', 'comp'] }); }
  { const sv = clone(FIX), [old, nu] = Object.entries(D.legacyItems)[0];
    for (const k of ['quests', 'badges', 'beatenAt', 'movesSeen', 'scopeChain']) delete sv[k];
    sv.scope = { f: { id: 3, ab: 'nope', iv: FIX.scope.f.iv }, steps: 40 }; sv.bag[old] = 2; sv.v = 4; // v0.23: a step search keeps its wishes (f) as the registered target
    for (const m of mons(sv)) { m.ability = m.abils[0]; for (const k of ['abils', 'gender', 'known', 'box', 'comp']) delete m[k]; }
    const s = await cycle('legacy save (v0.7-v0.25)', sv, { skip: ['gender', 'comp'] }), f = s && s.scope && s.scope.f;
    if (s && !(f && f.id === 3 && f.ab === null && f.nature === null && f.gd === null && !('steps' in s.scope))) F('legacy save (v0.7-v0.25)', `old step search did not become the registered target: ${JSON.stringify(s.scope)}`); }

  // (c) edge states
  const edge = { 'empty bag': sv => { sv.bag = {}; for (const m of sv.team) delete m.item; },
    'one monster': sv => { sv.team = sv.team.slice(0, 1); sv.storage = []; },
    'all fainted': sv => { for (const m of sv.team) { m.hp = 0; m.status = null; } },
    'hurt monsters in the PC': sv => { sv.storage.forEach((m, i) => { m.hp = i; m.status = i % 2 ? 'slp' : null; m.moves.forEach(x => { x.pp = 0; }); }); },
    'full PC': sv => { const m = sv.storage[0]; sv.storage = Array.from({ length: 240 }, (_, i) => Object.assign(clone(m), { box: Math.floor(i / 30) })); },
    'everything maxed': sv => { sv.money = 9999999; sv.seen = D.species.slice(); sv.caught = D.species.slice(); sv.movesSeen = Object.keys(D.moves);
      sv.bag = Object.fromEntries(D.ids.map(k => [k, 99])); sv.badges = D.badges.slice(); sv.beaten = D.trainers.slice(); sv.beatenAt = Object.fromEntries(D.trainers.map(k => [k, Date.now()]));
      sv.quests = Object.fromEntries(D.quests.map((k, i) => [k, ['active', 'delivered', 'done'][i % 3]])); sv.team = sv.team.concat(sv.team.slice(0, 1).map(clone)).slice(0, 6); } };
  for (const [k, f] of Object.entries(edge)) { const sv = clone(FIX); f(sv); await cycle(`edge: ${k}`, sv); }

  // (d) moved maps: the loader must put the player somewhere walkable
  // (a town NPC walks off its home tile; save there and on load the NPC is back on it)
  for (const [k, pos] of Object.entries({ "wandering NPC's home tile": ['town', ...D.npcHome], 'blocked tile in town': ['town', 0, 0], 'area that no longer exists': ['atlantis', 5, 5], 'off the map': ['beacon', 999, 999] })) {
    const sv = clone(FIX); [sv.area, sv.x, sv.y] = pos; sv.bx = pos[1]; sv.by = pos[2] + 1; await cycle(`moved map: ${k}`, sv, { skip: ['area', 'x', 'y'] }); }

  // (e) unreadable and broken saves: CONTINUE greyed out, or (if offered) a failed load lands back on the title with it
  //     greyed out. START must reach a playable field with the save text untouched, and SAVE, TITLE must offer CONTINUE
  //     again and load the new game.
  const raw = JSON.stringify(FIX), m0 = FIX.team[0], at = { x: FIX.x, y: FIX.y, bx: FIX.bx, by: FIX.by }, part = o => JSON.stringify(Object.assign({}, at, { storage: [], seen: [1], caught: [1] }, o));
  const BAD = { 'not JSON': '{', 'empty object': '{}', 'array': '[]', 'null': 'null', 'string': '"save"', 'number': '42', 'cut in half': raw.slice(0, raw.length >> 1),
    'empty team': '{"team":[]}', 'empty team, every other field': part({ team: [] }), 'unknown species': part({ team: [Object.assign({}, m0, { id: 99999 })] }),
    'a null monster': part({ team: [null] }), 'a bare monster': part({ team: [{ id: 1 }] }), 'monster with no level': part({ team: [Object.assign({}, m0, { lv: 'x' })] }) }; // stats can't be worked out: the probe refuses it
  for (const [k, txt] of Object.entries(BAD)) {
    const { p, perr } = await open(txt, null), tag = `broken save (${k})`;
    const r = await p.evaluate(() => { __frames(10); const r = { e0: __errs.length, offered: __pick('CONTINUE') };
      if (r.offered) { __press('a'); __frames(30); r.back = __where(); r.again = __pick('CONTINUE'); }
      const read = () => { for (let k = 0; k < 20 && __where() === 'dialog'; k++) __press('b'); };
      __pick('START'); __press('a'); __frames(30); read(); Object.assign(r, { where: __where(), left: localStorage.getItem('mc_save') });
      __press('start'); __pick('SAVE'); __press('a'); read(); __press('start'); __pick('TITLE'); __press('a'); __frames(30); // a fresh game, saved
      r.cont = __pick('CONTINUE'); if (r.cont) { __press('a'); __frames(30); r.loaded = __where() === 'field' && areaName === 'town' && team.length === 1 && team[0].id === 1; }
      return Object.assign(r, { errs: __errs.slice() }); });
    await shut(p); const errs = [...new Set(r.errs.concat(perr))];
    if (r.e0) F(tag, `title screen threw: ${errs[0]}`);
    else if (errs.length) F(tag, `the game froze: ${errs[0]}`);
    else if (r.offered && (r.back !== 'title' || r.again)) F(tag, `CONTINUE was offered and then left the game on '${r.back}'${r.again ? ' with CONTINUE still offered' : ''}`);
    else if (r.where !== 'field') F(tag, `START after the title left the game on '${r.where}'`);
    else if (!r.cont || !r.loaded) F(tag, `after START, SAVE, TITLE: ${r.cont ? 'CONTINUE did not load the new game' : 'CONTINUE is still greyed out'}`);
    if (r.left !== txt) F(tag, 'the save text was changed before the player saved');
  }
  // (f) odd saves the loader recovers: they must load, play (tour, healing tick) and re-save like any other
  const odd = (f, skip, want) => { const sv = clone(FIX); f(sv); return [sv, skip, want]; }; // want: what team #1's HP must come back as
  const ODD = { 'no follower position': odd(sv => { delete sv.bx; }, []), 'pre-v4 trail save, no follower position': odd(sv => { Object.assign(sv, { v: 3, area: 'trail', x: 19, y: 56 }); delete sv.bx; delete sv.by; }, ['area', 'x', 'y']),
    'dir null': odd(sv => { sv.dir = null; }, ['dir']), 'team with IVs but no EVs, no ts': odd(sv => { delete sv.ts; for (const m of sv.team) delete m.ev; }, []), // max HP drops without EVs: HP must follow
    // finding: values the first healing tick reads (an injured monster, no ts, so passive healing runs in play)
    'injured, healing accumulator unusable': odd(sv => { delete sv.ts; Object.assign(sv.team[0], { hp: 5, hpAcc: { toString: null } }); }, [], 5),
    'injured, healing accumulator as text': odd(sv => { delete sv.ts; Object.assign(sv.team[0], { hp: 5, hpAcc: '0.25' }); }, [], 5),
    'HP as text': odd(sv => { delete sv.ts; sv.team[0].hp = '5'; }, [], 5), 'HP unusable': odd(sv => { delete sv.ts; sv.team[0].hp = { toString: null }; }, [], 'full'),
    // one incomplete record must not cost the whole party
    'boxed monster missing one EV': odd(sv => { delete sv.storage[0].ev.spe; }, []), 'boxed monster missing one IV': odd(sv => { delete sv.storage[0].iv.spe; }, []),
    'team monster missing one IV': odd(sv => { delete sv.team[1].iv.atk; }, []), 'boxed monster with an unknown nature': odd(sv => { sv.storage[1].nature = 'grumpy_old'; }, ['nature']),
    'empty party, monsters in the PC': odd(sv => { sv.team = []; }, ['team']),
    // an intact old monster can be above today's max HP (its species' base HP was lowered later): it keeps its HP
    'intact monster above today\'s max HP': odd(sv => { sv.team[0].hp += 9; }, [], 'kept'),
    'stat records as arrays': odd(sv => { Object.assign(sv.team[1], { iv: [], ev: [] }); }, []), // unusable: rebuilt once, not rolled again each load
    'unusable IVs beside intact EVs': odd(sv => { sv.storage[0].iv = []; }, [], 'evs'), // the IVs are refilled; the EVs stay
    'numeric text in IV and EV': odd(sv => { sv.team[0].iv.hp = String(sv.team[0].iv.hp); sv.team[0].ev.spe = String(sv.team[0].ev.spe); }, [], 'numbers'),
    'injured, negative healing accumulator': odd(sv => { delete sv.ts; Object.assign(sv.team[0], { hp: 5, hpAcc: -7 }); }, [], 5), // base would take 7 HP
    'injured, healing accumulator above 1': odd(sv => { delete sv.ts; Object.assign(sv.team[0], { hp: 5, hpAcc: 1.25 }); }, [], 6), // base heals 1 HP: so do we
    'injured, ts not a number': odd(sv => { sv.ts = 'bad'; sv.team[0].hp = 5; }, [], 5), 'stat records unusable': odd(sv => { Object.assign(sv.team[1], { iv: 5, ev: 5 }); }, []), // rebuilt like pre-IV saves
    'no box list': odd(sv => { delete sv.storage; }, []), 'no seen / caught': odd(sv => { delete sv.seen; delete sv.caught; }, ['seen', 'caught']),
    'a team and nothing else': odd(sv => { for (const k of Object.keys(sv)) if (k !== 'team') delete sv[k]; }, ['area', 'x', 'y', 'dir']), 'coordinates as text': odd(sv => { sv.x = String(sv.x); }, ['x']) };
  for (const [k, [sv, skip, want]] of Object.entries(ODD)) { const s = await cycle(`odd save (${k})`, sv, { skip, injured: want === 5 || want === 6, over: want === 'kept' });
    if (s && want === 'evs' && canon(s.storage.find(m => m.id === sv.storage[0].id && m.lv === sv.storage[0].lv).ev) !== canon(sv.storage[0].ev)) F(`odd save (${k})`, 'the intact EVs were lost when the unusable IVs were rebuilt');
    if (s && want === 'numbers' && !(s.team[0].iv.hp === +sv.team[0].iv.hp && s.team[0].ev.spe === +sv.team[0].ev.spe)) F(`odd save (${k})`, `numeric text was not read as numbers: iv.hp ${JSON.stringify(s.team[0].iv.hp)}, ev.spe ${JSON.stringify(s.team[0].ev.spe)}`);
    if (s && want === 'kept' && s.team[0].hp !== sv.team[0].hp) F(`odd save (${k})`, `team #1 came back with HP ${s.team[0].hp}, saved with ${sv.team[0].hp}`);
    if (s && want === 6 && s.team[0].hp !== 6) F(`odd save (${k})`, `injured team #1 came back with HP ${JSON.stringify(s.team[0].hp)}, not 6 (5 + the 1 HP the accumulator holds)`);
    if (s && want === 5 && !(s.team[0].hp === 5 || s.team[0].hp === 6)) F(`odd save (${k})`, `injured team #1 came back with HP ${JSON.stringify(s.team[0].hp)}, not 5 (plus a few seconds of healing)`);
    if (s && !sv.team.length && !(s.team.length === 1 && s.team[0].id === sv.storage[0].id && s.storage.length === sv.storage.length - 1)) F(`odd save (${k})`, `the first boxed monster did not join the empty party (${s.team.length} in party, ${s.storage.length} boxed)`); }
  // (g) Rob's real stage: v0.47 saves with 2 and 3 badges (no story / champion / legendDone) standing in every area
  const areaList = await (async () => { const { p } = await open(null); const r = await p.evaluate(() => Object.keys(AREAS).map(a => { setArea(a); return [a, ...AREAS[a].start]; })); await shut(p); return r; })();
  let extra = 0;
  for (const badges of [['coquina', 'blossom'], ['coquina', 'blossom', 'liftoff']]) for (const [a, x, y] of areaList) {
    const sv = Object.assign(clone(FIX), { badges, area: a, x, y, bx: x, by: y + 1 }), tag = `${badges.length}-badge v0.47 save in ${a}`; extra++;
    const r = await boot(tag, JSON.stringify(sv), null, false); if (!r.saved) { F(tag, 'did not save'); continue; }
    const s = JSON.parse(r.saved); kept(tag, sv, s); complete(tag, s);
    if (r.pos[0] !== a || !Array.isArray(s.story) || s.story.length || s.champion !== false || s.legendDone !== false) F(tag, `area or new fields wrong: ${r.pos[0]} ${JSON.stringify([s.story, s.champion, s.legendDone])}`);
  }
  for (const n of [2, 3]) { const { p } = await open(JSON.stringify(Object.assign(clone(FIX), { badges: ['coquina', 'blossom', 'liftoff'].slice(0, n), area: 'town', x: 7, y: 22, bx: 7, by: 21 })));
    const there = await p.evaluate(() => { __pick('CONTINUE'); __press('a'); __frames(30); return npcs.some(q => q.beat === 'b1_lab'); }); await shut(p); if (!there) F(`${n}-badge save`, 'Tully is not in Palm Haven'); }
  // (h) storage the browser refuses
  const REFUSE = ['full', 'blocked'];
  for (const how of REFUSE) {
    const tag = `${how} storage`, before = JSON.stringify(FIX), o = await open(before, null, how).catch(e => e);
    if (!o.p) { F(tag, 'the title screen never came up'); continue; }
    const r = await o.p.evaluate(() => { const r = { cont: __pick('CONTINUE') }, read = () => { let t = ''; for (let k = 0; k < 40 && dialog; k++) { t += dialog.pages[dialog.i].join(' ') + ' '; __press('b', 2); } return t; };
      if (!r.cont) __pick('START'); __press('a'); __frames(30); read(); r.start = __where();
      __press('start'); __pick(/^SOUND:/); const on = soundOn; __press('a'); r.sound = soundOn === !on && !!menu && menu.items[menu.i].label === 'SOUND:' + (soundOn ? 'ON' : 'OFF'); __press('b');
      __press('start'); __pick('SAVE'); __press('a'); r.said = read(); r.end = __where();
      const x = [player.x, player.y, player.dir].join(); for (const k of ['up', 'down', 'left', 'right']) { keys[k] = 1; __frames(20); keys[k] = 0; __frames(20); } r.moved = [player.x, player.y, player.dir].join() !== x;
      return Object.assign(r, { left: __stored('mc_save'), errs: __errs.slice() }); });
    await shut(o.p); const errs = [...new Set(r.errs.concat(o.perr))];
    if (errs.length) F(tag, `the game froze: ${errs[0]}`);
    if (r.cont !== (how === 'full')) F(tag, r.cont ? 'CONTINUE is offered with nothing to read' : 'CONTINUE is greyed out although the save can be read');
    if (r.start !== 'field') F(tag, `after the title screen the game is on '${r.start}', not the field`);
    if (!r.sound) F(tag, 'SOUND did not switch, or its label did not follow');
    if (!/not saved/i.test(r.said) || /Game saved/.test(r.said)) F(tag, `SAVE said: ${r.said || 'nothing'}`);
    if (r.end !== 'field' || !r.moved) F(tag, `after SAVE the player cannot walk (on '${r.end}')`);
    if (r.left !== before) F(tag, 'the earlier save was changed');
  }
  await b.close();
  const n = extra + REFUSE.length + 3 + TOP.length + Object.keys(MON).length + Object.keys(edge).length + 4 + Object.keys(BAD).length + Object.keys(ODD).length;
  const u = [...new Set(fails)];
  console.log(u.length ? `SAVETEST FAILED (${u.length})\n` + u.slice(0, 40).join('\n') + (u.length > 40 ? `\n... and ${u.length - 40} more` : '') : `SAVETEST PASSED (${n} saves, ${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('SAVETEST ERROR:', e); process.exit(2); });
