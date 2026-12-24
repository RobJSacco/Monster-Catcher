#!/usr/bin/env node
// v0.43 battle-mechanics QA. Loads the real game headless and plays scripted battles through the real engine
// (useMove, battleTurn, endOfTurn, switching) to check every new mechanic: burn, paralysis, sleep, confusion,
// multi-hit, protect, screens, mist, hazards, hazard removal, stat reset, forced switch, trapping, binding,
// two-turn, recharge, weather. Then runs sim-style rollouts (odds.js if present) with the new moves for crashes/stalls.
// Usage: node tools/mechtest.js [webDir] [oddsJs]   -> exit 1 on any failure.
'use strict';
const path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }
const webDir = path.resolve(process.argv[2] || path.join(__dirname, '..', 'web'));
const oddsJs = process.argv[3] ? path.resolve(process.argv[3]) : null;
(async () => {
  const browser = await chromium.launch(), page = await browser.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto('file://' + path.join(webDir, 'index.html'));
  await page.waitForFunction(() => typeof startBattle === 'function' && typeof DATA !== 'undefined', null, { timeout: 15000 });
  if (oddsJs) await page.addScriptTag({ path: oddsJs });
  const out = await page.evaluate(() => {
    const res = [], log = [];
    const ok = (name, cond, info) => res.push({ name, pass: !!cond, info: cond ? '' : String(info || '') + ' | log: ' + log.slice(-8).join(' / ') });
    say = (m, d) => { log.push(...m); if (d) d(); }; waitBars = n => n(); playFx = (p, n) => n(); soundOn = false;
    const sp = (pred) => DATA.species.find(pred).id;
    const NORMAL = sp(s => s.types.length === 1 && s.types[0] === 'Normal' && !s.evolve) || sp(s => s.types.includes('Normal'));
    const WATER = sp(s => s.types.length === 1 && s.types[0] === 'Water'), ROCK = sp(s => s.types.includes('Rock') && !s.types.includes('Flying'));
    const mk = (id, lv, moves) => { const m = newMon(id, lv); m.moves = moves.map(x => ({ id: x, pp: MOVES[x].pp })); m.item = null; m.abils = [NOAB]; m.hp = maxHp(m); m.status = null; return m; };
    const DUMMY = 'harden', NOAB = Object.keys(ABIL).find(k => ABIL[k].hook === 'escape');
    function fight(meMoves, foeMoves, opt = {}) {
      log.length = 0; B = null;
      team = [Object.assign(mk(opt.meId || NORMAL, opt.meLv || 60, meMoves), opt.meAb ? { abils: opt.meAb } : {})].concat((opt.meBench || []).map(x => mk(NORMAL, 60, [DUMMY])));
      const foes = [Object.assign(mk(opt.foeId || NORMAL, opt.foeLv || 60, foeMoves), opt.foeAb ? { abils: opt.foeAb } : {})].concat((opt.foeBench || []).map(id => mk(id, 60, [DUMMY])));
      if (opt.wild) startBattle(foes[0]); else startBattle(foes[0], null, { def: { class: 'TEST', name: 'BOT' }, foes, saved: team.slice() });
      B.st.me.acc = 6; B.st.foe.spe = -6; // sure hits, no speed-evasion: the mechanics are what's under test
      return { me: team[0], foe: B.foe, foes };
    }
    const turn = i => battleTurn({ move: i + 1 });
    const has = s => log.some(l => l.includes(s));
    const T = (name, fn) => { try { fn(); } catch (e) { ok(name, false, 'threw ' + e.message + ' ' + (e.stack || '').split('\n')[1]); } };
    T('burn', () => { const { foe } = fight(['sear_mark'], [DUMMY]); turn(0); ok('burn applied', foe.status === 'brn', foe.status); ok('burn chip', foe.hp < maxHp(foe) && has('hurt by its burn'), foe.hp);
      ok('burn halves physical', powerMods(foe, team[0], 'bump').list.includes('BURN')); });
    T('fire immune burn', () => { const F = DATA.species.find(s => s.types.includes('Fire')); if (!F) return; const { foe } = fight(['sear_mark'], [DUMMY], { foeId: F.id }); turn(0); ok('fire immune to burn', foe.status !== 'brn', foe.status); });
    T('paralysis', () => { const { foe } = fight(['jolt_wave'], [DUMMY]); const s0 = effSpe(foe, 'foe'); turn(0); ok('para applied', foe.status === 'par', foe.status); ok('para halves speed', Math.abs(effSpe(foe, 'foe') - s0 / 2) < 1e-6, [s0, effSpe(foe, 'foe')]); });
    T('sleep', () => { const { foe } = fight(['spore_drift', 'bump'], [DUMMY], { foeLv: 100 }); turn(0); ok('sleep applied', foe.status === 'slp' && foe.slp >= 0 && foe.slp <= 2, [foe.status, foe.slp]);
      let k = 0; while (foe.status === 'slp' && k < 6) { turn(1); k++; } ok('sleep wears off in 1-3 turns + wake', foe.status === null && k >= 1 && k <= 4 && has('fast asleep') && has('woke up'), k); });
    T('confusion', () => { const { foe } = fight(['muddle_eye'], [DUMMY]); turn(0); ok('confused', B.st.foe.conf >= 1, B.st.foe.conf); let k = 0; while (B.st.foe.conf && k < 8) { turn(0); k++; } ok('confusion ends', !B.st.foe.conf && has('snapped out'), k); });
    T('multi-hit', () => { fight(['pelt_barrage'], [DUMMY]); const ns = []; for (let i = 0; i < 12; i++) { turn(0); const l = log.filter(x => /^Hit \d times?!$/.test(x)).pop(); ns.push(l && +l.match(/\d/)[0]); team[0].moves[0].pp = 20; B.foe.hp = maxHp(B.foe); }
      ok('multi-hit 2-5', ns.every(n => n >= 2 && n <= 5), ns.join(',')); });
    T('double hit fixed', () => { fight(['double_step'], [DUMMY]); turn(0); ok('double step = 2', has('Hit 2 times!')); });
    T('protect', () => { const { foe } = fight(['bump'], ['ward_off']); const h = foe.hp; turn(0); ok('protect blocks', foe.hp === h && has('protected itself'), foe.hp); ok('protect prio 4', prioOf('ward_off') === 4); });
    T('screens', () => { const { me, foe } = fight(['guard_wall', 'mirror_wall'], ['bump']); const d0 = calcDamage(foe, me, 'foe', 'bump').max; foe.moves = [{ id: DUMMY, pp: 30 }]; turn(0); const d1 = calcDamage(foe, me, 'foe', 'bump').max;
      ok('guard wall halves physical', d1 <= Math.ceil(d0 / 2) + 1 && d1 < d0, [d0, d1]); for (let i = 0; i < 5; i++) turn(1); ok('walls expire', !scOf('me').phys && has('GUARD WALL wore off'), JSON.stringify(scOf('me'))); });
    T('mist', () => { fight(['mist_veil'], ['stare_down']); turn(0); B.st.foe.spe = 6; B.st.me.spe = -6; turn(0); ok('mist blocks drops', B.st.me.def === 0 && has('protected by the MIST'), B.st.me.def); });
    T('hazards + phaze', () => { const { foes } = fight(['shard_field', 'tack_strip', 'bellow'], [DUMMY], { foeBench: [ROCK] }); turn(0); turn(1); ok('hazards set', scOf('foe').rocks === 1 && scOf('foe').spikes === 1, JSON.stringify(scOf('foe')));
      const f0 = B.foe; turn(2); ok('phaze swaps foe', B.foe !== f0 && has('was blown away'), log.slice(-3)); ok('hazards hit on entry', B.foe.hp < maxHp(B.foe) && has('Sharp rocks dug into'), B.foe.hp); });
    T('toxic barbs + web', () => { const { foes } = fight(['toxic_barbs', 'snare_web', 'bellow'], [DUMMY], { foeBench: [NORMAL] }); turn(0); turn(1); turn(2); ok('toxic barbs poison on entry', B.foe.status === 'psn', B.foe.status); ok('web lowers speed', B.st.foe.spe === -1, B.st.foe.spe); });
    T('defog + spin', () => { fight(['shard_field', 'clear_wind'], ['tack_strip']); turn(0); B.foe.moves = [{ id: DUMMY, pp: 30 }]; turn(1); ok('defog clears both sides', !scOf('foe').rocks && !scOf('me').spikes, JSON.stringify(B.sc));
      fight(['spin_out'], ['tack_strip']); turn(0); B.foe.moves = [{ id: DUMMY, pp: 30 }]; turn(0); ok('spin clears own side', !scOf('me').spikes, JSON.stringify(B.sc)); });
    T('haze', () => { fight(['war_cry', 'clear_slate'], ['harden']); turn(0); turn(0); ok('stages up', B.st.me.atk === 2 && B.st.foe.def >= 2); turn(1); ok('haze resets', B.st.me.atk === 0 && B.st.foe.def <= 1, [B.st.me.atk, B.st.foe.def]); });
    T('trap', () => { fight(['pin_down'], [DUMMY], { foeBench: [NORMAL] }); turn(0); ok('foe trapped', isTrapped('foe')); ok('trapped foe will not switch', [...Array(30)].every(() => foeSwitchChoice() < 0)); });
    T('bind', () => { const { foe } = fight(['wrap_up'], [DUMMY]); turn(0); ok('bound', !!B.st.foe.bind && isTrapped('foe') && has('caught in a bind'), JSON.stringify(B.st.foe)); const h = foe.hp; turn(0); ok('bind chip', foe.hp < h && has('hurt by the bind')); });
    T('player trapped cannot run (wild)', () => { fight(['bump'], ['pin_down'], { wild: true }); team[0].abils = [Object.keys(ABIL).find(k => ABIL[k].hook === 'no_stat_drop')]; B.st.foe.acc = 6; B.st.foe.spe = 6; B.st.me.spe = -6; /* v0.43: NOAB is the escape ability; the foe's trap move could be dodged */ turn(0); ok('player trapped', isTrapped('me')); const n = log.length; battleRun(); ok('run blocked', log.slice(n).some(l => l.includes("can't escape")) && B && !B.over, log.slice(n)); });
    T('charge', () => { const { foe } = fight(['deep_dig'], [DUMMY]); const h = foe.hp; turn(0); ok('charging turn', B.st.me.charge === 'deep_dig' && foe.hp === h && has('gathering power'), B.st.me.charge); B.mode = 'menu'; updateBattle(0.016); ok('auto second turn hits', foe.hp < h && !B.st.me.charge, foe.hp); });
    T('sun lance skips charge in sun', () => { const { foe } = fight(['call_sun', 'sun_lance'], [DUMMY]); turn(0); const h = foe.hp; turn(1); ok('no charge in sun', foe.hp < h && !B.st.me.charge, B.st.me.charge); });
    T('no frostbite in sun (status move)', () => { const { foe } = fight(['call_sun', 'deep_chill'], [DUMMY]); turn(0); turn(1); ok('deep chill fails in harsh sun', foe.status !== 'frb' && has("It doesn't affect"), foe.status); });
    T('recharge', () => { const { foe } = fight(['overdrive'], [DUMMY], { foeLv: 100 }); turn(0); ok('recharge flag', B.st.me.recharge === true); B.mode = 'menu'; updateBattle(0.016); ok('recharge turn', has('must recharge') && !B.st.me.recharge); });
    T('flinch on the rest turn', () => { fight(['overdrive'], [DUMMY], { foeLv: 100 }); turn(0); B.st.me.flinch = true; battleTurn({ forced: true }); ok('a flinch uses up the rest turn', has('flinched') && !B.st.me.recharge, B.st.me.recharge); });
    T('weather', () => { const { me, foe } = fight(['call_rain', 'call_sand'], [DUMMY], { meId: WATER }); turn(0); ok('rain up', B.wx && B.wx.kind === 'rain' && B.wx.turns === 4, JSON.stringify(B.wx));
      const wmv = Object.keys(MOVES).find(k => MOVES[k].type === 'Water' && MOVES[k].power > 0); ok('rain boosts water', powerMods(me, foe, wmv).list.includes('RAIN'));
      for (let i = 0; i < 5; i++) { me.moves[0].pp = 5; turn(0); } turn(1); const h = foe.hp; turn(1); ok('sand chips non-rock', B.wx.kind === 'sand' && foe.hp < h, [B.wx && B.wx.kind, h, foe.hp]);
      for (let i = 0; i < 6; i++) { me.moves[0].pp = 5; foe.hp = maxHp(foe); team[0].hp = maxHp(team[0]); turn(0); B.wx = B.wx && B.wx.kind === 'rain' ? B.wx : B.wx; } ok('weather expires', has('The rain stopped.') || has('The sandstorm subsided.')); });
    T('outdoor weather carries into battle', () => { window.MC_WEATHER = 'rain'; setArea('trail'); const foe = mk(NORMAL, 10, [DUMMY]); team = [mk(NORMAL, 60, ['bump'])]; B = null; log.length = 0; startBattle(foe);
      ok('battle starts in rain', B.wx && B.wx.kind === 'rain' && B.wx.area); battleTurn({ move: 1 }); ok('outdoor rain never runs out', B.wx && B.wx.kind === 'rain'); window.MC_WEATHER = undefined;
      setArea('center'); ok('no weather indoors', areaWeather('center') === null); });
    T('weather rolls look sane', () => { const c = {}; for (let d = 0; d < 365; d++) for (const hr of [8, 15, 22]) { const w = areaWeather('trail', new Date(2026, 0, 1 + d, hr)) || 'clear'; c[w] = (c[w] || 0) + 1; } ok('mostly clear, some rain/sun ' + JSON.stringify(c), c.clear > 600 && c.rain > 60 && c.sun > 20, JSON.stringify(c)); });
    T('wild phaze ends battle', () => { fight(['bellow'], [DUMMY], { wild: true }); turn(0); ok('wild fled', B && B.over && has('fled in fear'), log.slice(-3)); });
    T('foe AI uses utility moves', () => { fight([DUMMY], ['bump', 'call_rain', 'shard_field'], { foeBench: [NORMAL] }); B.trainer.def = { class: 'T', name: 'X' }; const picks = {}; for (let i = 0; i < 200; i++) { const id = foeMove(); picks[id] = (picks[id] || 0) + 1; } ok('AI picks setup moves sometimes', (picks.call_rain || 0) + (picks.shard_field || 0) > 0, JSON.stringify(picks)); });

    // ---- v0.47 ability catalog: one scripted check per ability (Rob: every hook gets a battle test) ----
    const R0 = Math.random, lucky = f => { Math.random = () => 0; try { f(); } finally { Math.random = R0; } };
    for (const [ab, w] of [['rainmaker', 'rain'], ['suncaller', 'sun'], ['dust_devil', 'sand'], ['cold_front', 'snow']]) T(ab, () => { fight([DUMMY], [DUMMY], { foeAb: [ab] }); ok(ab + ' sets ' + w, B.wx && B.wx.kind === w && B.wx.turns === 5 && has(ABIL[ab].name), JSON.stringify(B.wx)); });
    T('warden', () => { fight([DUMMY], [DUMMY], { meAb: ['warden'] }); ok('warden guard wall 3 turns', scOf('me').phys === 3, JSON.stringify(scOf('me'))); });
    T('scattershot', () => { fight(['bump'], [DUMMY], { foeAb: ['scattershot'] }); turn(0); ok('scattershot spikes on attacker side', scOf('me').spikes === 1, JSON.stringify(scOf('me'))); });
    T('scout', () => { fight([DUMMY], ['bump', DUMMY], { meAb: ['scout'] }); ok('scout reveals move', has('Strongest move: BUMP')); });
    T('hit_and_run', () => { fight(['bump'], [DUMMY], { meAb: ['hit_and_run'], meBench: [1] }); const first = team[0]; turn(0); ok('hit and run offers a swap (B stays)', teamView && teamView.onCancel && !teamView.forced, JSON.stringify(teamView && Object.keys(teamView)));
      if (teamView) { const v = teamView; teamView = null; v.onPick(1); } ok('hit and run swapped out', team[0] !== first, nameOf(team[0])); teamView = null; });
    T('rearguard', () => { const { me } = fight([DUMMY], [DUMMY], { meAb: ['rearguard'], meBench: [1] }); me.hp = 0; checkFaint(); ok('rearguard flag on faint', scOf('me').guard === true); teamView = null;
      scOf('me').spikes = 2; const nx = team[1]; team.splice(0, 2, nx, me); hazardStep('me')(() => {}); ok('rearguard skips hazards', nx.hp === maxHp(nx) && !scOf('me').guard, nx.hp); });
    T('momentum', () => { fight([DUMMY], [DUMMY], { meAb: ['momentum'] }); turn(0); ok('momentum +1 speed', B.st.me.spe === 1, B.st.me.spe); });
    T('quick_trick', () => { const { me } = fight([DUMMY], [DUMMY], { meAb: ['quick_trick'] }); ok('status move +1', prioOf(DUMMY, me, 'me') === 1 && prioOf('bump', me, 'me') === 0); });
    T('opening_move', () => { const { me } = fight(['bump'], [DUMMY], { meAb: ['opening_move'] }); ok('first move +1', prioOf('bump', me, 'me') === 1); turn(0); ok('then normal', prioOf('bump', me, 'me') === 0); });
    T('slow_burn', () => { const { me } = fight([DUMMY], [DUMMY], { meAb: ['slow_burn'] }); ok('slow at first', abStat(me, 'atk') === .5 && abStat(me, 'spe') === .5); for (let i = 0; i < 3; i++) turn(0); ok('full power after 3 turns', abStat(me, 'atk') === 1.3 && has('kicked in'), abStat(me, 'atk')); });
    T('last_word', () => { const { me, foe } = fight(['bump'], [DUMMY], { foeAb: ['last_word'] }); foe.hp = 1; turn(0); ok('last word hits attacker', me.hp === maxHp(me) - Math.floor(maxHp(me) / 4), [me.hp, maxHp(me)]); });
    T('no hitting a fainted foe', () => { const { me, foe } = fight(['bump'], ['headlong'], { meAb: ['scavenger'], foeAb: ['last_word'], foeLv: 20 }); B.st.foe.spe = 6; B.st.me.spe = -6; B.st.foe.acc = 6; foe.hp = 2; me.hp = Math.floor(maxHp(me) / 2); turn(0);
      ok('move on a foe that fainted to recoil fails', has('is hit with recoil') && has('But it failed!') && !has('LAST WORD') && !has('SCAVENGER'), me.hp); });
    T('no hitting a fainted foe (own-side moves)', () => { for (const mv of ['roll_up', 'harden']) { const { me, foe } = fight([mv], ['headlong'], { meAb: ['scavenger'], foeAb: ['last_word'], foeLv: 20 }); B.st.foe.spe = 6; B.st.me.spe = -6; B.st.foe.acc = 6; foe.hp = 2; me.hp = Math.floor(maxHp(me) / 2); turn(0);
      if (mv === 'roll_up') ok('damaging ROLL UP on a fainted foe fails', foe.hp <= 0 && has('But it failed!') && !has('LAST WORD') && !has('SCAVENGER') && B.st.me.def === 0, B.st.me.def);
      else ok('status HARDEN still works after the foe fainted', foe.hp <= 0 && !has('But it failed!') && B.st.me.def === 1, B.st.me.def); } });
    T('contrary', () => { fight([DUMMY], [DUMMY], { meAb: ['contrary'] }); turn(0); ok('contrary reverses', B.st.me.def === -1 && has('DEFENSE fell'), B.st.me.def); });
    T('amplify', () => { fight([DUMMY], [DUMMY], { meAb: ['amplify'] }); turn(0); ok('amplify doubles', B.st.me.def === 2, B.st.me.def); });
    T('spite', () => { fight([DUMMY], ['stare_down'], { meAb: ['spite'] }); B.st.me.spe = -6; B.st.foe.spe = 0; B.st.foe.acc = 6; turn(0); ok('spite +2 atk on drop', B.st.me.def === 0 && B.st.me.atk === 2, [B.st.me.def, B.st.me.atk]); });
    T('blind_eye', () => { const { me, foe } = fight(['bump'], [DUMMY], { meAb: ['blind_eye'] }); const d0 = calcDamage(me, foe, 'me', 'bump').max; B.st.foe.def = 6; ok('ignores foe defense stages', calcDamage(me, foe, 'me', 'bump').max === d0); me.abils = [NOAB]; ok('(control) stages count without it', calcDamage(me, foe, 'me', 'bump').max < d0); });
    T('mirror_hide', () => { fight(['stare_down'], [DUMMY], { foeAb: ['mirror_hide'] }); turn(0); ok('drop bounced', B.st.foe.def >= 0 && B.st.me.def === -1, [B.st.foe.def, B.st.me.def]); });
    T('copy_stance', () => { fight([DUMMY], [DUMMY], { foeAb: ['copy_stance'] }); turn(0); ok('copies rises', B.st.foe.def >= 2 && B.st.me.def === 1, [B.st.foe.def, B.st.me.def]); });
    for (const [ab, st] of [['static_skin', 'par'], ['ember_skin', 'brn'], ['drowsy_spores', 'slp']]) T(ab, () => { const { me } = fight(['bump'], [DUMMY], { foeAb: [ab] }); lucky(() => turn(0)); ok(ab + ' gives ' + st, me.status === st, me.status); });
    T('mirror_curse', () => { const { me, foe } = fight(['sear_mark'], [DUMMY], { foeAb: ['mirror_curse'] }); turn(0); ok('status passed back', foe.status === 'brn' && me.status === 'brn', [foe.status, me.status]); });
    T('shed', () => { const { me } = fight([DUMMY], [DUMMY], { meAb: ['shed'] }); me.status = 'psn'; lucky(() => turn(0)); ok('shed cures', me.status === null, me.status); });
    T('toxic_feast', () => { const { me } = fight([DUMMY], [DUMMY], { meAb: ['toxic_feast'] }); me.status = 'psn'; me.hp -= 40; const h = me.hp; turn(0); ok('poison heals', me.hp > h && !has('hurt by poison'), [h, me.hp]); });
    T('calm_focus', () => { const { me } = fight([DUMMY], [DUMMY], { meAb: ['calm_focus'] }); confuseStep(me, 'me', 100, true)(() => {}); ok('no confusion', !B.st.me.conf); });
    T('full_volley', () => { fight(['pelt_barrage'], [DUMMY], { meAb: ['full_volley'], foeLv: 100 }); turn(0); ok('5 hits', has('Hit 5 times!'), log.filter(l => l.startsWith('Hit')).join()); });
    T('lucky_star', () => { const { me } = fight([DUMMY], [DUMMY], { meAb: ['lucky_star'] }); ok('double chance', chOf(me, 30) === 60 && chOf(me, 70) === 100); });
    T('wild_swing', () => { const { me, foe } = fight(['bump'], [DUMMY], { meAb: ['wild_swing'] }); ok('x1.5 physical', powerMods(me, foe, 'bump').list.includes('WILD SWING')); });
    T('pressure', () => { const { me } = fight(['bump'], [DUMMY], { foeAb: ['pressure'] }); const pp = me.moves[0].pp; turn(0); ok('2 PP used', me.moves[0].pp === pp - 2, [pp, me.moves[0].pp]); });
    T('steady_hands', () => { fight(['overdrive'], ['blind_spot'], { meAb: ['steady_hands'], foeLv: 100 }); turn(0); ok('no recharge', !B.st.me.recharge); ok('accuracy kept', B.st.me.acc === 6, B.st.me.acc); });
    T('decoy', () => { const { foe } = fight(['bump'], [DUMMY], { foeAb: ['decoy'] }); turn(0); ok('first hit blocked', foe.hp === maxHp(foe) && has('took the hit'), foe.hp); turn(0); ok('second hit lands', foe.hp < maxHp(foe)); });
    T('full_guard', () => { const { foe } = fight(['bump'], [DUMMY], { foeAb: ['full_guard'] }); turn(0); ok('halved at full HP', has('FULL GUARD softened')); });
    T('survive vs crit through a wall', () => { const NEUT = Object.keys(NATURES).find(k => !NATURES[k].up || NATURES[k].up === NATURES[k].down);
      for (const [it, ab] of [['last_leaf', null], [null, 'bedrock'], [null, null]]) { const { me, foe } = fight(['bump'], [DUMMY], { meLv: 18, foeLv: 8, foeAb: ab && [ab] }); // 0 IV, neutral: 32 HP; hit behind the wall 14-16, crit behind it 21-24, crit ignoring it 42-48
        for (const m of [me, foe]) { for (const k of STATS) m.iv[k] = 0; m.nature = NEUT; } foe.hp = maxHp(foe); foe.item = it; scOf('foe').phys = 5; B.st.me.crit = 3; turn(0);
        if (it || ab) ok((it || ab) + ' holds vs crit through GUARD WALL', has('A critical hit!') && has('hung on using its') && foe.hp === 1, foe.hp);
        else ok('(control) that crit through GUARD WALL knocks out an unprotected foe', has('A critical hit!') && foe.hp === 0, foe.hp); } });
    T('levitate', () => { const { foe } = fight([DUMMY], [DUMMY], { foeAb: ['levitate'] }); ok('ground immune + not grounded', effMult('Ground', foe) === 0 && !grounded(foe)); });
    T('sure_footing', () => { const { me } = fight([DUMMY], [DUMMY], { meAb: ['sure_footing'] }); scOf('me').spikes = 3; scOf('me').rocks = 1; hazardStep('me')(() => {}); ok('no hazard damage', me.hp === maxHp(me), me.hp); });
    T('shadow_trap', () => { fight([DUMMY], [DUMMY], { foeAb: ['shadow_trap'], meBench: [1] }); ok('player trapped', isTrapped('me')); });
    for (const [ab, w] of [['swift_current', 'rain'], ['sun_dash', 'sun']]) T(ab, () => { const { me } = fight([DUMMY], [DUMMY], { meAb: [ab] }); const s0 = effSpe(me, 'me'); B.wx = { kind: w, turns: 5 }; ok(ab + ' doubles speed', Math.abs(effSpe(me, 'me') - 2 * s0) < 1e-6); });
    T('rain_dish', () => { const { me } = fight([DUMMY], [DUMMY], { meAb: ['rain_dish'] }); B.wx = { kind: 'rain', turns: 5 }; me.hp -= 30; const h = me.hp; turn(0); ok('heals in rain', me.hp > h, [h, me.hp]); });
    for (const [ab, w] of [['solar_mend', 'sun'], ['dust_bath', 'sand'], ['frost_mend', 'snow']]) T(ab, () => { const { me } = fight([DUMMY], [DUMMY], { meAb: [ab, 'sure_footing'] }); B.wx = { kind: w, turns: 5 }; me.hp -= 30; const h = me.hp; turn(0); ok(ab + ' heals in ' + w, me.hp > h, [h, me.hp]); });
    T('ambusher', () => { const { me, foe } = fight(['bump'], [DUMMY], { meAb: ['log_float'] }); ok('ambusher at full HP', powerMods(me, foe, 'bump').list.includes('AMBUSHER')); foe.hp--; ok('not below full', !powerMods(me, foe, 'bump').list.includes('AMBUSHER')); });
    T('evolving keeps HP valid', () => { const G = DATA.species.find(s => s.evolve && SPECIES[s.evolve.to].base.hp < s.base.hp); if (!G) return; buddy = buddy || ent(0, 0, SPR.moss);
      for (const hp of [0, 1]) { const m = mk(G.id, 50, ['bump']); m.hp = hp; team = [m]; runEvos([m]); ok(`evolving at ${hp} HP keeps it at ${hp} (max HP drops)`, m.id === G.evolve.to && m.hp === hp, m.hp); } });
    T('evolving at 0 HP when max HP rises', () => { const U = DATA.species.find(s => s.evolve && SPECIES[s.evolve.to].base.hp >= s.base.hp + 2); if (!U) return; buddy = buddy || ent(0, 0, SPR.moss); // behaviour kept from before: it gains the rise
      const m = mk(U.id, 50, ['bump']); m.hp = 0; team = [m]; const old = maxHp(m); runEvos([m]); ok('a fainted monster still gains the max HP rise when it evolves', m.id === U.evolve.to && m.hp === maxHp(m) - old && m.hp > 0, [m.hp, old, maxHp(m)]); });
    T('every catalog ability tested', () => { const cat = Object.keys(ABIL).filter(k => ABIL[k].added_in === '0.47'); ok(cat.length + ' catalog abilities', cat.length === 43, cat.length); });
    T('keystone + reshuffle', () => { const s = DATA.species.find(x => x.abilities.length > abilN(x.id) + 1 && !x.sig); const m = newMon(s.id, 30); team = [m]; B = null; const before = m.abils.slice();
      bag.keystone = 1; abilItem('keystone', m, () => {}); const pick = menu.items[0]; pick.fn(); const want = menu.items[0].ab; menu.items[0].fn(); ok('keystone picks', m.abils[0] === want && !before.includes(want) && !bag.keystone, [before, m.abils]);
      bag.reshuffle_seed = 1; const b2 = m.abils.slice(); abilItem('reshuffle_seed', m, () => {}); menu.items[1].fn(); ok('reshuffle rerolls one', m.abils[1] !== b2[1] && s.abilities.includes(m.abils[1]) && m.abils[0] === b2[0], [b2, m.abils]); menu = null; });
    T('strategy keys', () => { const run = (st, moves, setup) => { fight(['bump'], moves, { meBench: [1] }); if (setup) setup(); B.turn = 5; return strategyMove(st); };
      ok('status list', run({ status: ['sleep', 'paralyze'] }, ['jolt_wave']) === 'jolt_wave');
      ok('hazard', run({ hazard: true }, ['tack_strip']) === 'tack_strip');
      ok('spikes stop at 2', run({ hazard: true }, ['tack_strip'], () => { scOf('me').spikes = 2; }) === null);
      ok('phaze on boosts', run({ phaze: true }, ['bellow'], () => { B.st.me.atk = 2; }) === 'bellow');
      ok('phaze not twice', run({ phaze: true }, ['bellow'], () => { B.st.me.atk = 2; B.phazedAt = 4; }) === null);
      ok('weather', run({ weather: 'rain' }, ['call_rain']) === 'call_rain');
      ok('screen', run({ screen: true }, ['guard_wall']) === 'guard_wall' && run({ screen: true }, ['guard_wall'], () => { scOf('foe').phys = 3; }) === null);
      fight(['bump'], ['bump'], { foeBench: [NORMAL] }); B.trainer.def.strategy = { noSwitch: true }; ok('noSwitch', [...Array(40)].every(() => foeSwitchChoice() === -1)); });
    T('trainer abil + rival scale', () => { const s = DATA.species.find(x => x.id === 5), a = s.abilities[s.abilities.length - 1];
      DATA.trainers._t = { team: [[5, 10]], abil: { 5: [a] } }; const m = trainerMon('_t', [5, 10], 0, 1); ok('abil set + padded', m.abils[0] === a && m.abils.length === abilN(5), m.abils); delete DATA.trainers._t;
      for (let b = 0; b <= 8; b++) { badges = Object.keys(BADGES).slice(0, b); const t = trainerTeam('tully1'); ok('rival at ' + b, t.length === Math.min(6, 2 + Math.floor(b / 2)) && t[t.length - 1][1] === 11 + 10 * b, JSON.stringify(t)); } badges = []; });
    T('pod conditions', () => { ITEMS._p = { effect: { kind: 'catch', cond: { night: true, minLv: 20 }, bonus: 3 } }; const f = mk(NORMAL, 30, ['bump']);
      window.MC_HOUR = 23; const n = podBonus('_p', f); window.MC_HOUR = 12; const d = podBonus('_p', f); window.MC_HOUR = 23; f.lv = 10; ok('night + minLv', n === 3 && d === 1 && podBonus('_p', f) === 1, [n, d]); delete ITEMS._p; delete window.MC_HOUR; });
    T('story beat', () => { resetWorld(null); const tully = () => npcs.find(n => n.beat === 'b1_lab');
      ok('hidden at 0 badges', !tully()); badges = ['coquina']; placePeople(true); ok('there at 1 badge', !!tully());
      player = ent(3, 15, SPR.player); placePeople(true); ok('player moved off', player.x === AREAS.town.start[0] && player.y === AREAS.town.start[1], [player.x, player.y]);
      const old = [say, flashThen]; let foe = null; flashThen = f => f(); const sb = startBattle; startBattle = (m, id) => { foe = id; };
      beatTalk('b1_lab'); ok('battle starts, not done yet', foe === 'tully1' && !story.length, foe); startBattle = sb; flashThen = old[1];
      finishBeat('b1_lab'); ok('done + stays', story.includes('b1_lab') && !!tully() && monsterSave().story.length === 1); resetWorld(null); });
    // #29: the player must never be left with nobody conscious. A double knockout on the last foe, the PC, and a team already in that state.
    const pump = () => { for (let i = 0; i < 50 && B && B.faint; i++) animateBars(1); }; // play the faint animation; the battle carries on when it ends
    const arrive = () => { const f = fadeTo; fadeTo = null; if (f) { scene = f.s; f.fn && f.fn(); } return f; }; // finish the scene fade
    T('double knockout on the last foe (#29)', () => { const { me } = fight(['bump'], [DUMMY], { wild: true, foeAb: ['last_word'] }); B.foe.hp = 1; me.hp = 1; turn(0); pump();
      ok('double KO: both went down, the foe counted first', has('LAST WORD') && has('fainted!'), me.hp);
      ok('double KO: you hurry home', has('no monsters left to fight') && has('hurried home'), log.slice(-4));
      ok('double KO: team healed, none left at 0 HP', team.every(m => m.hp === maxHp(m)), team.map(m => m.hp));
      const f = arrive(); ok('double KO: back home, battle closed', !!f && f.s === 'world' && B === null && areaName === 'town', [f && f.s, !!B, areaName]); });
    T('a win with a monster standing ends as before (#29)', () => { fight(['bump'], [DUMMY], { wild: true }); endBattle(); ok('normal win: no trip home', !has('hurried home') && !!fadeTo && fadeTo.s === 'world', log.slice(-2)); arrive(); ok('normal win: battle closed', B === null); });
    T('no battle for a team with nobody conscious (#29)', () => { B = null; fadeTo = null; log.length = 0; scene = 'world'; const a = mk(NORMAL, 20, [DUMMY]); a.hp = 0; team = [a]; startBattle(mk(NORMAL, 5, [DUMMY]));
      ok('all fainted: the battle does not open', B === null && scene === 'world' && has('no shape to fight'), [scene, !!B]); ok('all fainted: team healed', a.hp === maxHp(a), a.hp);
      const f = arrive(); ok('all fainted: taken home', !!f && f.s === 'world' && areaName === 'town', [f && f.s, areaName]); });
    T('PC keeps a monster that can fight (#29)', () => { B = null; log.length = 0; const a = mk(NORMAL, 20, [DUMMY]), b = mk(NORMAL, 20, [DUMMY]), c = mk(NORMAL, 20, [DUMMY]); b.hp = 0; team = [a, b]; storage = [];
      const refused = () => team.includes(a) && !storage.includes(a) && has('last monster that can fight');
      pcView = { box: 0, side: 'team', ti: 0, sel: 0, held: null }; pcActions(pcView, a); menu.items[0].fn(); ok('PC: DEPOSIT refuses the last able monster', refused(), team.length);
      log.length = 0; pcView = { box: 0, side: 'box', ti: 0, sel: 0, held: a }; pcPlace(pcView); ok('PC: MOVE to an empty box slot refuses it', refused() && pcView.held === a, team.length);
      log.length = 0; c.hp = 0; c.box = 0; storage = [c]; pcPlace(pcView); ok('PC: trading it for a fainted box monster is refused', refused() && storage.includes(c), team.length);
      c.hp = maxHp(c); pcPlace(pcView); ok('PC: trading it for a healthy box monster is allowed', team.includes(c) && storage.includes(a) && !team.includes(a), team.length);
      delete a.box; delete c.box; team = [a, b]; storage = []; pcView = { box: 0, side: 'team', ti: 1, sel: 0, held: null }; pcActions(pcView, b); menu.items[0].fn(); ok('PC: a fainted monster can still be deposited', !team.includes(b) && storage.includes(b), team.length);
      delete b.box; team = [a, b, c]; storage = []; b.hp = 0; pcActions(pcView, a); menu.items[0].fn(); ok('PC: an able monster can be deposited while another can fight', !team.includes(a) && storage.includes(a), team.length);
      storage = []; menu = null; pcView = null; });
    // rollouts through the sim's sandbox, every new mechanic in play
    if (typeof ODDS !== 'undefined') T('odds rollouts', () => {
      const ids = Object.keys(MOVES).filter(k => ['burn','paralyze','sleep','confuse','multi','protect','screen','mist','haze','hazard','defog','spin','phaze','trap','bind','charge','recharge','weather'].includes((MOVES[k].effect || {}).kind));
      let n = 0, bad = 0; const t0 = Date.now();
      for (let r = 0; r < 60; r++) {
        const pick = () => [0, 1, 2, 3, 4, 5].map(() => ids[Math.floor(Math.random() * ids.length)]).concat(['bump']);
        const me = [0, 1, 2].map(() => mk(NORMAL, 50, pick().slice(0, 6))), foe = [0, 1, 2].map(() => mk(ROCK, 50, pick().slice(0, 6)));
        try { ODDS.sandbox(() => { const x = ODDS.rollout({ me, foe, meLead: 0, foeLead: 0 }, 150); n++; if (x.draw) bad++; }); } catch (e) { ok('rollout threw', false, e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')); return; }
      }
      ok('rollouts finish (' + n + ' runs, ' + bad + ' draws, ' + (Date.now() - t0) + 'ms)', n === 60 && bad < 30, bad);
    });
    B = null; fadeTo = null; dialog = menu = card = indexView = scopeView = pcView = teamView = tcView = null; scene = 'title'; // back to the idle title screen so later frames don't draw a cleared battle
    return res;
  });
  let fail = 0; for (const r of out) { if (!r.pass) fail++; console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.pass ? '' : '  ' + r.info)); }
  for (const e of errs) { fail++; console.log('PAGE ERROR ' + e); }
  console.log(fail ? `MECHTEST: ${fail} failed` : `MECHTEST OK (${out.length} checks)`);
  await browser.close(); process.exit(fail ? 1 : 0);
})();
