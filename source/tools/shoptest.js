// Shop/menu regression test (v0.26.5, Rob: buying without enough money froze the game).
// Loads the real game in headless Chromium; for every shop and tab, with $0 and with just enough for one,
// presses A on every item and every quantity row, then checks the game still responds (no page error,
// menu/dialog recovers, B backs out). Also opens an all-disabled menu. Usage: node tools/shoptest.js web
'use strict';
const path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }
const WEB = path.resolve(process.argv[2] || 'web');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 480, height: 432 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.join(WEB, 'index.html')); await p.waitForTimeout(800);
  const press = async k => { await p.keyboard.down(k); await p.waitForTimeout(40); await p.keyboard.up(k); await p.waitForTimeout(60); };
  const ev = (f, a) => p.evaluate(f, a);
  await press('KeyZ'); await p.waitForTimeout(800);
  for (let k = 0; k < 60 && !(await ev(() => scene === 'world' && !dialog)); k++) await press('KeyZ');
  const fails = [];
  const alive = async () => { const t0 = await ev(() => time); await p.waitForTimeout(120); return (await ev(() => time)) > t0; };
  const shops = await ev(() => Object.keys(DATA.shops));
  for (const shop of shops) for (const cash of ['zero', 'one']) {
    const n = await ev(s => DATA.shops[s].length, shop);
    for (let i = 0; i < n; i++) {
      await ev(([s, i, cash]) => { dialog = null; money = cash === 'zero' ? 0 : ITEMS[DATA.shops[s][i]].price; shopMenu(s); menu.i = i; }, [shop, i, cash]);
      await press('KeyZ'); // pick item
      for (let k = 0; k < 4; k++) { await press('ArrowDown'); await press('KeyZ'); } // try every quantity row, A through any message
      if (!(await alive())) fails.push(`${shop} item ${i} ($${cash}): game loop stopped`);
      const st = await ev(() => ({ m: !!menu, d: !!dialog }));
      if (!st.m && !st.d) fails.push(`${shop} item ${i} ($${cash}): no menu or message left`);
      for (let k = 0; k < 6; k++) await press('KeyX');
    }
  }
  // v0.46.1: B from a stand-alone counter says goodbye. In a two-counter shop
  // it must return to the same pair of lists, even when we start on SKILL SEEDS.
  const stock = await ev(() => DATA.shops);
  for (const shop of shops) {
    const base = shop.replace(/_seeds$/, '');
    const seeds = base + '_seeds';
    await ev(s => { dialog = null; menu = null; shopMenu(s); }, shop); await press('KeyX');
    if (!stock[base] || !stock[seeds]) {
      if (!(await ev(() => !menu && !!dialog))) {
        fails.push(shop + ': B did not leave the counter');
        continue;
      }
      for (let k = 0; k < 6 && await ev(() => !!dialog); k++) await press('KeyX');
      if (await ev(() => !!menu || !!dialog)) fails.push(shop + ': still at the counter after goodbye');
      continue;
    }
    const tabs = await ev(() => menu && menu.items.map(row => row.label));
    if (!tabs || tabs.length !== 2 || tabs[0] !== 'SUPPLIES' || tabs[1] !== 'SKILL SEEDS') {
      fails.push(shop + ': wrong tabs after B: ' + JSON.stringify(tabs));
      continue;
    }
    for (let t = 0; t < tabs.length; t++) {
      if (t) {
        await ev(s => { dialog = null; menu = null; shopMenu(s); }, shop); await press('KeyX');
        await press('ArrowDown');
      }
      await press('KeyZ');
      if (!(await alive())) fails.push(shop + ': back-out tab ' + t + ': game loop stopped');
      const ids = await ev(() => menu && menu.items.map(row => row.id));
      const expected = stock[t === 0 ? base : seeds];
      if (!ids || ids.length !== expected.length || ids.some((id, i) => id !== expected[i])) {
        fails.push(shop + ': ' + tabs[t] + ' opened the wrong list: ' + JSON.stringify(ids));
      }
      for (let k = 0; k < 6; k++) await press('KeyX');
    }
  }
  await ev(() => { dialog = null; openMenu({ x: 4, y: 4, w: 100, onBack: () => { menu = null; }, items: [{ label: 'A', disabled: true, fn: () => { } }, { label: 'B', disabled: true, fn: () => { } }] }); });
  await press('ArrowDown'); await press('KeyZ'); await press('KeyX');
  if (!(await alive())) fails.push('all-disabled menu: game loop stopped');
  if (await ev(() => !!menu)) fails.push('all-disabled menu: B did not close it');
  await b.close();
  const all = fails.concat(errs.map(e => 'page error: ' + e));
  console.log(all.length ? 'SHOPTEST FAILED\n' + all.join('\n') : `SHOPTEST PASSED (${shops.length} shops)`);
  process.exit(all.length ? 1 : 0);
})();
