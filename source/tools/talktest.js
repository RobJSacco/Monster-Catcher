#!/usr/bin/env node
// Overworld talk test: the field version of shoptest. Loads the real game in headless Chromium and, in every area,
// faces every NPC (trainers beaten), sign, building door, item sack, hidden item, PC, region map and sim terminal and
// presses A (across the counter for Inn staff). Each must answer (text, menu, screen or warp) with no page error,
// and the player must get control back: once reading the text with A and backing out of menus with B, once with B
// only (UI rule: B always backs out). It also checks that what answers is the thing on that tile: signs, locked
// buildings, NPCs and beaten trainers must show their own first line, pickups must add their item, and the PC, wall
// map and terminal must open their screens. Then every quest in quests.json is played through by talking: start it, check it pays
// nothing early, meet its goal (show / give / deliver), finish it, and check the reward arrives exactly once and the
// quest log shows it done. (Quest state across save + reload is covered by savetest.js.)
// The game loop runs on a test-driven clock (requestAnimationFrame stepped by the test), so every key press lands on a
// known frame and nothing waits on wall time. Usage: node tools/talktest.js [webDir]   -> exit 1 on any failure.
'use strict';
const path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }
const WEB = path.resolve(process.argv[2] || path.join(__dirname, '..', 'web'));

// runs in the page before the game: test-driven frames, key presses, and a name for whatever screen has the input
function harness() {
  let q = [], now = 0; window.requestAnimationFrame = f => q.push(f); performance.now = () => now;
  window.__errs = [];
  window.__frames = n => { for (let i = 0; i < n; i++) { now += 1000 / 60; const c = q; q = []; for (const f of c) try { f(now); } catch (e) { __errs.push(e.message); q.push(loop); } } };
  window.__press = (k, n = 1) => { for (let i = 0; i < n; i++) { keys[k] = 1; __frames(1); keys[k] = 0; __frames(1); for (let j = 0; j < 60 && (fadeTo || encFlash); j++) __frames(1); } };
  window.__where = () => fadeTo ? 'fading' : scene === 'title' ? 'title' : dialog ? 'dialog' : card ? 'summary'
    : indexView ? 'index' : scopeView ? 'scope' : tcView ? (tcView.map ? 'region map' : tcView.quests ? 'quests' : 'trainer card')
    : menu ? 'menu:' + menu.items[0].label.trim().split(' ')[0] : pcView ? 'pc' : teamView ? 'team' : scene === 'battle' || encFlash ? 'battle' : 'field';
}

// in the page: a fresh world (all badges, every trainer beaten, no wild monsters), and a way to stand next to a tile
function world() {
  window.spawnWanderer = () => { }; window.tryEncounter = () => false; window.scopeStep = () => false; // nothing interrupts
  window.__fresh = () => { if (!window.__spy) { const S1 = simStep1; simStep1 = function () { const r = S1.apply(this, arguments); window.__sim = !!menu; return r; }; window.__spy = 1; } // the terminal's practice menu opened
    resetWorld(null); scene = 'world'; dialog = menu = fadeTo = card = indexView = scopeView = pcView = teamView = tcView = null; fade = 0;
    badges = Object.keys(BADGES); beaten = Object.keys(DATA.trainers); beatenAt = Object.fromEntries(beaten.map(k => [k, Date.now()])); story = Object.keys(DATA.story); };
  window.__enter = a => { picked = []; setArea(a); wanderers = []; for (const n of npcs) n.wait = 1e9; }; // NPCs stay home
  const D4 = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const open = (x, y) => x >= 0 && y >= 0 && x < MW && y < MH && !SOLID[map[y][x]] && !inBuilding(x, y) && !npcAt(x, y);
  // where to stand to face (x, y): across a counter first for counter staff (how the Inn is used), else any free side
  window.__standFor = (x, y, side) => { const n = npcAt(x, y);
    if (n && n.act) for (const [d, [dx, dy]] of Object.entries(D4)) if (tileAt(x - dx, y - dy) === 'C' && open(x - 2 * dx, y - 2 * dy)) return [x - 2 * dx, y - 2 * dy, d];
    for (const [d, [dx, dy]] of Object.entries(D4)) if ((!side || d === side) && open(x - dx, y - dy)) return [x - dx, y - dy, d];
    return null;
  };
  // a wanderer standing on an item walks off it: try the tiles it can really reach (the game's rules: within its range of
  // home, no tall grass, nothing in the way), nearest first, until the player has somewhere to stand and face the item
  // (another wanderer in the way may take one legal step first)
  const wanders = n => n && n.r && !n.act && !n.trainer, legal = (n, a, b) => open(a, b) && tileAt(a, b) !== ',' && Math.abs(a - n.home[0]) + Math.abs(b - n.home[1]) <= n.r;
  const walkOff = (n, x, y) => { const seen = new Set([x + ',' + y]), q = [[x, y]];
    while (q.length) { const [cx, cy] = q.shift();
      for (const [dx, dy] of Object.values(D4)) { const a = cx + dx, b = cy + dy;
        if (seen.has(a + ',' + b) || !legal(n, a, b)) continue;
        seen.add(a + ',' + b); q.push([a, b]); [n.x, n.y] = [a, b]; if (__standFor(x, y)) return true; } }
    [n.x, n.y] = [x, y]; return false; };
  window.__stepAside = (x, y) => { const n = npcAt(x, y); if (!wanders(n) || walkOff(n, x, y)) return;
    for (const o of npcs) if (o !== n && wanders(o)) { const at = [o.x, o.y];
      for (const [dx, dy] of Object.values(D4)) { const a = at[0] + dx, b = at[1] + dy; if (!legal(o, a, b)) continue;
        [o.x, o.y] = [a, b]; if (walkOff(n, x, y)) return; [o.x, o.y] = at; } } };
  window.__place = (x, y, d) => { for (const k in keys) keys[k] = 0; player = ent(x, y, SPR.player, d); buddy = ent(x, y, buddyArt(), d); chain = false; turnT = 0; };
  // what interact() would answer for the tile in front of (x, y, d): mirrors its order
  window.__answerer = (x, y, d) => { const [dx, dy] = D4[d], fx = x + dx, fy = y + dy, n = npcAt(fx, fy);
    if (n) return n; const s = signs.find(s => s.x === fx && s.y === fy); if (s) return s; const b = buildings.find(b => b.door[0] === fx && b.door[1] === fy); if (b) return b;
    const m = tileAt(fx, fy) === 'C' && npcAt(fx + dx, fy + dy); return m && m.act ? m : 'tile'; }; // only counter staff talk across
  // every interactable in the current area: [kind, label, x, y, object or null, pickup key / tile, item]
  window.__targets = () => {
    const out = [], name = n => n.trainer ? `trainer ${n.trainer}` : n.act ? `NPC (${n.act})` : `NPC "${String(n.text[0] && n.text[0][0]).slice(0, 30)}"`;
    for (const n of npcs) out.push(['npc', name(n), n.x, n.y, n]);
    for (const s of signs) out.push(['sign', `sign "${String(s.text && s.text[0]).slice(0, 30)}"`, s.x, s.y, s]);
    for (const b of buildings) if (b.door) out.push(['door', `door of ${b.art}`, b.door[0], b.door[1], b]);
    for (const [k, id] of Object.entries(DATA.pickups)) { const [a, xy] = k.split(':'); if (a === areaName) { const [x, y] = xy.split(',').map(Number); out.push(['item', `item sack (${id})`, x, y, null, k, id]); } }
    for (const [k, id] of Object.entries(DATA.hiddenPickups)) { const [a, xy] = k.split(':'); if (a === areaName) { const [x, y] = xy.split(',').map(Number); out.push(['hidden', `hidden item (${id})`, x, y, null, k, id]); } }
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { const t = map[y][x]; if (t === 'Q' || t === 'G' || t === 'V') out.push(['tile', { Q: 'PC', G: 'region map', V: 'sim terminal' }[t], x, y, null, t]); }
    return out;
  };
  // A, then get back to the field: mode 'read' = A through text and B out of menus, 'b' = B only
  window.__talk = (x, y, d, mode) => {
    __place(x, y, d); const a0 = areaName, e0 = __errs.length; __press('a');
    const line = dialog ? dialog.pages[0][0] : null, first = __where(), moved = areaName !== a0 || player.x !== x || player.y !== y, seen = [first];
    let k = 0; for (; k < 80 && __where() !== 'field'; k++) { __press(mode === 'read' && __where() === 'dialog' ? 'a' : 'b'); seen.push(__where()); }
    return { line, first, moved, stuck: __where() !== 'field', at: __where(), errs: __errs.slice(e0), trail: [...new Set(seen)].join(' > ') };
  };
}

(async () => {
  const b = await chromium.launch(), fails = [], t0 = Date.now();
  const p = await b.newPage({ viewport: { width: 480, height: 432 } }), perr = []; p.on('pageerror', e => perr.push(e.message));
  await p.addInitScript(harness); await p.addInitScript(world);
  await p.goto('file://' + path.join(WEB, 'index.html'));
  await p.waitForFunction(() => typeof __frames === 'function' && typeof SPR !== 'undefined' && SPR.player && (__frames(2), scene === 'title' && !!menu), null, { timeout: 15000, polling: 20 });

  // 1. every interactable answers A and gives control back
  const areas = await p.evaluate(() => Object.keys(AREAS)); let n = 0;
  for (const a of areas) {
    const r = await p.evaluate(a => {
      __fresh(); __enter(a); const bad = [], T = __targets();
      T.forEach(([kind, label, x, y], i) => {
        for (const mode of ['read', 'b']) {
          __fresh(); __enter(a); const t = __targets()[i], at = `${a}: ${label} at (${x},${y})`;
          if (kind === 'item' || kind === 'hidden') __stepAside(x, y); // someone who wanders may be standing on it: they walk off, as they do in play
          const st = kind === 'door' ? __standFor(x, y, 'up') : __standFor(x, y);
          if (!st) { if (mode === 'read') bad.push(`${at}: no free tile to stand on and face it`); return; }
          const who = __answerer(...st);
          if (t[4] && who !== t[4]) { if (mode === 'read') bad.push(`${at}: A here is answered by ${who.trainer ? 'trainer ' + who.trainer : npcs.includes(who) ? 'an NPC on the same tile' : signs.includes(who) ? 'a sign on the same tile' : 'something else'}`); return; }
          const [, , , , obj, key, id] = t, had = bag[id] || 0; window.__sim = false;
          const lines = obj && (obj.trainer ? [`${DATA.trainers[obj.trainer].name}: "${DATA.trainers[obj.trainer].after[0]}"`] // what it should say first
            : kind === 'npc' ? !obj.act && obj.text[0] : kind === 'sign' || !(obj.enter || obj.home || obj.healer || obj.shop) ? obj.text : null);
          const says = Array.isArray(lines) && typeof lines[0] === 'string' ? wrap(lines[0], 144)[0] : null;
          const r = __talk(...st, mode), how = mode === 'read' ? 'reading with A' : 'B only';
          if (r.errs.length) bad.push(`${at}: page error (${how}): ${r.errs[0]}`);
          else if (r.first === 'field' && !r.moved) bad.push(`${at}: A does nothing`);
          else if (r.stuck) bad.push(`${at}: stuck on '${r.at}' (${how}): ${r.trail}`);
          else if (says && r.line !== says) bad.push(`${at}: A shows ${JSON.stringify(r.line)}, not its own line ${JSON.stringify(says)}`);
          // pickups and terminals: the right thing answered
          else if ((kind === 'item' || kind === 'hidden') && !(picked.includes(key) && bag[id] === had + 1)) bad.push(`${at}: A did not pick it up (${how}): ${r.trail}`);
          else if (key === 'Q' && !/\bpc\b/.test(r.trail) || key === 'G' && !r.trail.includes('region map') || key === 'V' && mode === 'read' && !window.__sim) bad.push(`${at}: A did not open it (${how}): ${r.trail}`);
        }
      });
      return { bad, n: T.length };
    }, a);
    fails.push(...r.bad); n += r.n;
  }

  // 2. every quest, played by talking: start, nothing early, goal, finish, paid exactly once, log says done
  const quests = await p.evaluate(() => Object.keys(DATA.quests));
  for (const id of quests) {
    const bad = await p.evaluate(id => {
      const q = DATA.quests[id], bad = [], F = m => bad.push(`quest ${id}: ${m}`);
      __fresh(); money = 0; bag = {}; quests = {};
      if (q.type === 'show') { team = team.filter(m => m.id !== q.species); if (!team.length) team.push(newMon(q.species === 1 ? 3 : 1, 5)); } // not the one it asks to see
      const purse = () => JSON.stringify([money, bag]), p0 = purse();
      const talk = (who, act) => { __enter(who.area); const n = npcs.find(n => n.act && n.act.split('|').includes(act));
        if (!n) { F(`nobody in ${who.area} plays '${act}'`); return false; }
        const st = __standFor(n.x, n.y); if (!st) { F(`no free tile next to ${who.name} (${n.x},${n.y})`); return false; }
        if (__answerer(...st) !== n) { F(`${who.name} at (${n.x},${n.y}) shares a tile; A gets someone else`); return false; }
        const r = __talk(...st, 'read'); if (r.errs.length) F(`page error talking to ${who.name}: ${r.errs[0]}`); else if (r.stuck) F(`stuck on '${r.at}' after talking to ${who.name}`);
        return !r.errs.length && !r.stuck; };
      if (q.to) { talk(q.to, 'qto:' + id); if (purse() !== p0 || quests[id]) return F(`${q.to.name} changed something before the quest started`), bad; }
      if (!talk(q.npc, 'quest:' + id)) return bad;
      if (quests[id] !== 'active') return F(`talking to ${q.npc.name} did not start it (state ${quests[id]})`), bad;
      if (purse() !== p0) return F(`starting it paid ${purse()} up front`), bad;
      talk(q.npc, 'quest:' + id);
      if (quests[id] !== 'active' || purse() !== p0) return F('talking again before the goal changed something'), bad;
      const r = q.reward, want = (m0, b0) => { const b = Object.assign({}, b0); if (r.item) b[r.item] = (b[r.item] || 0) + (r.n || 1); return JSON.stringify([m0 + (r.money || 0), b]); };
      let expect;
      if (q.type === 'deliver') {
        talk(q.to, 'qto:' + id);
        if (quests[id] !== 'delivered') return F(`handing the parcel to ${q.to.name} did not count (state ${quests[id]})`), bad;
        if (purse() !== want(0, {})) F(`delivery paid ${purse()} instead of the reward`);
        expect = purse(); talk(q.to, 'qto:' + id); if (purse() !== expect) F(`${q.to.name} paid again`);
      } else {
        if (q.type === 'show') team.push(newMon(q.species, 30)); else giveItem(q.item, 1); // the given item is handed over again
        expect = want(0, {});
      }
      talk(q.npc, 'quest:' + id);
      if (quests[id] !== 'done') return F(`finishing with ${q.npc.name} did not complete it (state ${quests[id]})`), bad;
      if (purse() !== expect) F(`reward wrong: have ${purse()}, expected ${expect}`);
      talk(q.npc, 'quest:' + id); talk(q.npc, 'quest:' + id); if (q.to) talk(q.to, 'qto:' + id);
      if (purse() !== expect || quests[id] !== 'done') F(`talking to ${q.npc.name}${q.to ? ' or ' + q.to.name : ''} after it was done paid again or changed it`);
      const row = questRows().find(x => x.title === q.title); if (!row || !row.done) F('quest log does not show it as done');
      const e0 = __errs.length; tcView = { quests: true }; __frames(2); tcView = null; if (__errs.length > e0) F(`quest log threw: ${__errs[e0]}`);
      return bad;
    }, id);
    fails.push(...bad);
  }
  // Both parcels go to the same sailor at the original south-wall tile.
  fails.push(...await p.evaluate(() => {
    __fresh(); money = 0; bag = {}; quests = { parcel_beacon: 'active', ice_bigwater: 'active' };
    __enter('beacon');
    const st = __standFor(8, 22);
    if (!st) return ['cannot reach Rook at (8,22)'];
    const bad = [];
    for (let i = 1; i <= 3; i++) {
      const r = __talk(...st, 'read');
      if (r.errs.length || r.stuck) return ['stuck talking to Rook with both parcels'];
      const delivered = ['parcel_beacon', 'ice_bigwater'].filter(id => quests[id] === 'delivered');
      if (delivered.length !== Math.min(i, 2)) bad.push(`Rook: ${delivered.length} parcels delivered after ${i} talks`);
    }
    if (money !== 2300 || bag.tide_pearl !== 1 || bag.herb_elixir !== 1) bad.push('Rook did not pay each reward exactly once');
    return bad;
  }));
  await b.close();
  const u = [...new Set(fails.concat(perr.map(e => 'page error: ' + e)))];
  console.log(u.length ? `TALKTEST FAILED (${u.length})\n` + u.slice(0, 60).join('\n') + (u.length > 60 ? `\n... and ${u.length - 60} more` : '')
    : `TALKTEST PASSED (${n} things to talk to in ${areas.length} areas, ${quests.length} quests, ${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  process.exit(u.length ? 1 : 0);
})().catch(e => { console.error('TALKTEST ERROR:', e); process.exit(2); });
