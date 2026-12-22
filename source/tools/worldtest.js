#!/usr/bin/env node
// Overworld regression test. Loads the real game in headless Chromium and replays player-reachable overworld situations
// that once froze the game, asserting that every step really happened:
//  1. a TRAILSCOPE patch shaking on a route, then TITLE -> START: the new game must not inherit the patch, and stepping
//     onto its tile must work (it threw: no target registered)
//  2. the TRAILSCOPE list on its last row as the clock crosses into the hour where that route's table is shorter, then A
//     (the cursor pointed past the end and threw). The route is picked from the data at run time; no shrinking table fails.
//  3. a tap on the on-screen D-pad that starts and ends between two frames (it was lost, #37), with real pointer events
// The game loop runs on a test-driven clock (requestAnimationFrame stepped by the test, as in savetest.js) and seeded
// random rolls, so every key press lands on a known frame and nothing waits on wall time.
// Usage: node tools/worldtest.js [webDir]   -> exit 1 on any failure.
'use strict';
const path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }
const WEB = path.resolve(process.argv[2] || path.join(__dirname, '..', 'web'));

// runs in the page before the game: test-driven frames, seeded rolls, key presses, a name for the screen with the input
function harness() {
  localStorage.removeItem('mc_save');
  let q = [], now = 0, seed = 20261216; window.requestAnimationFrame = f => q.push(f); performance.now = () => now;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  window.__errs = [];
  window.__frames = n => { for (let i = 0; i < n; i++) { now += 1000 / 60; const c = q; q = []; for (const f of c) try { f(now); } catch (e) { __errs.push(e.message); q.push(loop); } } };
  window.__press = (k, n = 1) => { for (let i = 0; i < n; i++) { keys[k] = 1; __frames(1); keys[k] = 0; __frames(1); for (let j = 0; j < 60 && fadeTo; j++) __frames(1); } }; // down one frame, up one frame, let any fade finish
  window.__where = () => fadeTo ? 'fading' : scene === 'title' ? (menu ? 'title' : 'title (no menu)') : dialog ? 'dialog' : card ? 'summary'
    : indexView ? 'index' : scopeView ? (scopeView.setup ? 'scope setup' : 'scope') : tcView ? 'trainer card' : menu ? (menu.clock ? 'pause menu' : 'menu:' + menu.items[0].label.trim().split(' ')[0])
    : pcView ? 'pc' : teamView ? 'team' : scene === 'battle' || encFlash ? 'battle' : 'field';
}

// shared in-page helpers: assertions and pause-menu navigation
function helpers() {
  window.__T = () => { const bad = [], P = __press, W = __where;
    const is = (want, what) => { const w = W(); if (w !== want) bad.push(`${what}: expected '${want}', got '${w}'`); return w === want; };
    const ok = (cond, what) => { if (!cond) bad.push(what); return !!cond; };
    const field = what => { for (let i = 0; i < 30 && W() === 'dialog'; i++) P('b'); return is('field', what); };
    // move the cursor to an entry by its label (exact; prefix only for labels whose text changes, e.g. SOUND:ON), with
    // real presses, at most once round the menu, so a new menu entry moves nothing
    const pick = (label, what, prefix = false) => { const hit = () => prefix ? menu.items[menu.i].label.startsWith(label) : menu.items[menu.i].label === label;
      for (let i = 0; i < menu.items.length && !hit(); i++) P('down'); return ok(hit(), `${what} has no ${label}`); };
    const pause = (label, what) => { P('start'); if (!is('pause menu', `${what}: START opens the pause menu`) || !pick(label, `${what}: pause menu`)) return false; P('a'); return true; };
    const spot = pred => { for (let y = MH - 1; y >= 0; y--) for (let x = 0; x < MW; x++) if (pred(x, y)) return [x, y]; return null; };
    const put = (x, y, d) => { player = ent(x, y, SPR.player, d); buddy = ent(x, y, buddyArt(), d); };
    return { bad, P, W, is, ok, field, pick, pause, spot, put }; };
}

(async () => {
  const b = await chromium.launch(), fails = [];
  const p = await b.newPage({ viewport: { width: 480, height: 432 } }), perr = []; p.on('pageerror', e => perr.push(e.message));
  await p.addInitScript(harness); await p.addInitScript(`(${helpers})()`);
  await p.goto('file://' + path.join(WEB, 'index.html'));
  await p.waitForFunction(() => typeof __frames === 'function' && typeof SPR !== 'undefined' && SPR.player && (__frames(2), scene === 'title' && !!menu), null, { timeout: 15000, polling: 20 });
  const run = async (tag, f) => { const r = await p.evaluate(f); for (const m of r.bad) fails.push(`${tag}: ${m}`); for (const e of [...new Set(r.errs.concat(perr.splice(0)))]) fails.push(`${tag}: page error: ${e}`); };

  // 1. old TRAILSCOPE patch after TITLE -> START
  await run('scope patch, then TITLE -> START', () => {
    const { bad, P, W, is, ok, field, pick, pause, spot, put } = __T(); const e0 = __errs.length, done = () => ({ bad, errs: __errs.slice(e0) });
    window.tryEncounter = () => false; // no random grass battles (the patch check runs before this roll)
    if (!pick('START', 'title screen')) return done(); P('a'); if (!field('START a new game')) return done();
    setArea('trail'); const id = routeTable()[0][0]; seen.push(id); // on Thornwild Trail, having met its first species
    const grass = (x, y) => tileAt(x, y) === ',', near = (x, y) => { let n = 0; for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) if (Math.max(Math.abs(i), Math.abs(j)) >= 2 && grass(x + i, y + j)) n++; return n; };
    const at = spot((x, y) => !grass(x, y) && !blocked(x, y, player) && tileAt(x, y + 1) !== 'L' && near(x, y) >= 10); // off the grass, so nothing walks into us
    if (!ok(at, 'no tile next to tall grass on the trail')) return done(); put(at[0], at[1], 'down');
    if (!pause('SCOPE', 'register') || !is('scope', 'SCOPE opens the TRAILSCOPE list')) return done();
    for (let i = 0; i < 8 && routeTable()[scopeView.sel][0] !== id; i++) P('down');
    P('a'); if (!is('scope setup', 'A on the species opens its wish list')) return done();
    P('up'); ok(scopeView.setup.row === 9, `UP from the top should reach REGISTER (row 9), got row ${scopeView.setup.row}`); P('a');
    if (!ok(scope && scope.f.id === id, 'REGISTER did not register the species') || !field('after REGISTER')) return done();
    for (let i = 0; i < 12 && !scopePatch; i++) { __frames(190); P('r'); field('after a scan'); } // R, then the 3 s cooldown
    if (!ok(scopePatch && scopePatch.area === 'trail', 'twelve scans and no patch shaking')) return done();
    const pt = { x: scopePatch.x, y: scopePatch.y };
    if (!pause('TITLE', 'quit to title') || !ok(scene === 'title' && W() === 'title', `TITLE: scene '${scene}', screen '${W()}'`)) return done();
    if (!pick('START', 'title screen')) return done();
    P('a'); ok(scene === 'world' && areaName === 'town', `START: scene '${scene}', area '${areaName}'`); if (!field('START a new game from the title')) return done();
    ok(scope === null, 'new game still has a TRAILSCOPE target');
    ok(scopePatch === null, `new game still has the old session's patch (${scopePatch && scopePatch.area} ${scopePatch && scopePatch.x},${scopePatch && scopePatch.y})`);
    beaten = Object.keys(DATA.trainers); beatenAt = Object.fromEntries(beaten.map(k => [k, Date.now()])); // no trainer walks up first
    setArea('trail'); // walked back to the trail; now next to where the grass was shaking
    const d = Object.keys(DIRS).find(d => { const [dx, dy] = DIRS[d], x = pt.x - dx, y = pt.y - dy; return !blocked(x, y, player) && tileAt(x, y) !== 'L'; });
    if (!ok(d, `no free tile next to the patch at ${pt.x},${pt.y}`)) return done();
    put(pt.x - DIRS[d][0], pt.y - DIRS[d][1], d); __frames(2);
    P(d); __frames(20);
    ok(!player.moving && player.x === pt.x && player.y === pt.y, `step into the grass at ${pt.x},${pt.y} did not complete (player at ${player.x},${player.y}${player.moving ? ', moving' : ''})`);
    is('field', 'after stepping into the grass'); return done();
  });

  // 2. TRAILSCOPE list on the last row as the hour changes and the table shrinks
  await run('scope list as the table shrinks', () => {
    const { bad, P, is, ok, field, pause } = __T(); const e0 = __errs.length, done = () => { delete window.MC_HOUR; return { bad, errs: __errs.slice(e0) }; };
    let pick = null; // [area, hour before, hour after, rows before, rows after]: the biggest shrink at dusk (7 PM) or dawn (6 AM)
    for (const a of Object.keys(AREAS).filter(a => AREAS[a].route)) for (const [h0, h1] of [[18, 19], [5, 6]]) {
      const R = DATA.routes[AREAS[a].route]; window.MC_HOUR = h0; const t0 = routeTbl(R); window.MC_HOUR = h1; const t1 = routeTbl(R);
      if (t1.length < t0.length && (!pick || t0.length - t1.length > pick[3].length - pick[4].length)) pick = [a, h0, h1, t0, t1]; }
    if (!ok(pick, 'no route has a shorter table at 7 PM or 6 AM, so this check guards nothing: pick other hours or a route')) return done();
    const [a, h0, h1, t0, t1] = pick;
    if (!field('field before the check')) return done();
    window.MC_HOUR = h0; setArea(a); const [x, y] = AREA.start; player = ent(x, y, SPR.player, 'down'); buddy = ent(x, y, buddyArt(), 'down');
    for (const [id] of t0.concat(t1)) if (!seen.includes(id)) seen.push(id); // has met everything here
    if (!pause('SCOPE', a) || !is('scope', `${a}: SCOPE opens the TRAILSCOPE list`)) return done();
    P('down', t0.length - 1);
    if (!ok(scopeView.sel === t0.length - 1 && routeTable().length === t0.length, `${a} at ${h0}:00: cursor on row ${scopeView.sel + 1} of ${routeTable().length}, expected the last of ${t0.length}`)) return done();
    window.MC_HOUR = h1; // the clock passes the hour while the list is open
    ok(routeTable().length === t1.length && t1.length < t0.length, `${a} at ${h1}:00: table has ${routeTable().length} rows, expected ${t1.length} (< ${t0.length})`);
    P('a');
    if (!is('scope setup', `${a}: A on the list after ${h1}:00`)) return done();
    ok(scopeView.setup.f.id === t1[t1.length - 1][0], `${a}: A opened ${SPECIES[scopeView.setup.f.id].name}, expected the last row now, ${SPECIES[t1[t1.length - 1][0]].name}`);
    P('b'); is('scope', 'B from the wish list'); P('b'); is('pause menu', 'B from the list'); P('b'); is('field', 'B from the pause menu');
    return done();
  });

  // 3. D-pad taps shorter than a frame (#37). No frame runs unless the test steps one, so the timing is exact.
  {
    const e0 = await p.evaluate(() => __errs.length), T3 = 'D-pad taps', ok = (cond, what) => { if (!cond) fails.push(`${T3}: ${what}`); return cond; };
    const box = await p.locator('#dpad').boundingBox(), at = { up: [.5, .15], down: [.5, .85], left: [.15, .5], right: [.85, .5], mid: [.5, .5] };
    const move = d => p.mouse.move(box.x + box.width * at[d][0], box.y + box.height * at[d][1]);
    const press = async d => { await move(d); await p.mouse.down(); }, lift = () => p.mouse.up();
    const frames = n => p.evaluate(n => { __frames(n); return menu ? menu.i : -1; }, n), held = () => p.evaluate(() => ['up', 'down', 'left', 'right'].filter(k => keys[k]).join());
    if (ok(await p.evaluate(() => { __T().P('start'); return __where() === 'pause menu' && menu.i === 0 && menu.items.slice(0, 3).every(it => !it.disabled); }), 'START did not open the pause menu on its first entry')) {
      let i;
      await press('down'); await lift(); i = await frames(5); ok(i === 1, `a tap between two frames should move the cursor once, to 1, got ${i}`); ok(await held() === '', `still held after a tap: ${await held()}`);
      await press('up'); await frames(1); await lift(); i = await frames(5); ok(i === 0, `a tap held for one frame should move the cursor once, to 0, got ${i}`);
      await press('down'); await move('mid'); await lift(); i = await frames(5); ok(i === 1, `a tap that slides to the middle should still move once, to 1, got ${i}`);
      await press('down'); await move('up'); await lift(); i = await frames(5); ok(i === 0, `a tap that slides from down to up should move up only, to 0, got ${i}`);
      await press('down'); i = await frames(26); ok(i === 2, `holding for 26 frames (first repeat after 0.35 s, next after 0.12 s) should move the cursor twice, to 2, got ${i}`);
      await lift(); ok(await held() === '', `a hold the game has seen should end at once, still held: ${await held()}`); const j = await frames(30); ok(j === i, `the cursor moved after the hold ended, ${i} to ${j}`);
      const dir = await p.evaluate(() => { const { P, field, spot, put } = __T(); P('b'); field('closing the pause menu'); window.tryEncounter = () => false; setArea('town');
        const free = (x, y) => !blocked(x, y, player) && tileAt(x, y) !== 'L' && !(AREA.warps || []).some(w => w.x === x && w.y === y), s = spot((x, y) => free(x, y) && free(x + 1, y) && free(x + 2, y));
        if (!s) return null; put(s[0], s[1], 'right'); __frames(2); return s; });
      if (ok(dir, 'no three free tiles in a row in town')) {
        await press('right'); await lift(); await frames(40);
        const [x, y, m] = await p.evaluate(() => [player.x, player.y, player.moving]); ok(x === dir[0] + 1 && y === dir[1] && !m, `a tap the way you face should walk one tile, from ${dir} to ${dir[0] + 1},${dir[1]}, got ${x},${y}`);
      }
    }
    for (const e of (await p.evaluate(n => __errs.slice(n), e0)).concat(perr.splice(0))) fails.push(`${T3}: page error: ${e}`);
  }

  await b.close();
  console.log(fails.length ? `WORLDTEST FAILED (${fails.length})\n` + fails.join('\n') : 'WORLDTEST PASSED (3 checks)');
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('WORLDTEST ERROR:', e); process.exit(2); });
