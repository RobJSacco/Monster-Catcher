'use strict';
// ===== Monsters: master data (data.js), team, Monster Index, clock, encounters, battles =====
const SPECIES = {}; for (const s of DATA.species) SPECIES[s.id] = s;
const MOVES = DATA.moves, ABIL = DATA.abilities, TYPECHART = DATA.types.chart, TYPECOL = DATA.types.colors;
const MSPR = {};
function hflip(c) { const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const x = o.getContext('2d'); x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(c, 0, 0); return o; }
function monSprites() {
  for (const s of DATA.species) {
    const ai = IMG['mon' + s.id + 'F'];
    if (ai) { const old = s.sprite === 'mossling' ? mk(MOSS_FRONT, MOSS_PAL) : mk(s.mirror ? mir(s.sprite) : s.sprite, s.palette);
      MSPR[s.id] = { front: ai, back: IMG['mon' + s.id + 'B'] || hflip(ai), icon: IMG['mon' + s.id + 'I'] || old }; continue; } // v0.32: front-only AI art gets a mirrored back
    if (s.sprite === 'mossling') MSPR[s.id] = { front: mk(MOSS_FRONT, MOSS_PAL), back: mk(MOSS_BACK, MOSS_PAL) };
    else { const rows = s.mirror ? mir(s.sprite) : s.sprite; MSPR[s.id] = { front: mk(rows, s.palette), back: mk(flip(rows), s.palette) }; }
  }
  evoSizes(); // v0.38.1 (Rob: Marshjaw drew smaller than Snapling)
  const v = MSPR[2].icon || MSPR[2].front; SPR.vine = { down: [v, v, v], up: [v, v, v], left: [v, v, v], right: [v, v, v] };
}

// v0.38.1: an evolved form never looks smaller than its earlier stage. Size = sqrt(bbox area) of the front art;
// walking each chain from the final back, an earlier stage bigger than (next / 1.12) is scaled down (bottom-centred).
function sprSize(c) { const x = document.createElement('canvas'); x.width = c.width; x.height = c.height; const q = x.getContext('2d'); q.drawImage(c, 0, 0);
  const d = q.getImageData(0, 0, c.width, c.height).data; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let i = 0; i < c.width; i++) if (d[(y * c.width + i) * 4 + 3] > 40) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? 0 : Math.sqrt((x1 - x0 + 1) * (y1 - y0 + 1)) / c.width; }
function sprShrink(c, f) { const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const q = o.getContext('2d'); q.imageSmoothingEnabled = true;
  q.drawImage(c, (c.width - c.width * f) / 2, c.height - c.height * f, c.width * f, c.height * f); return o; }
function evoSizes() {
  const pre = {}; for (const s of DATA.species) if (s.evolve) pre[s.evolve.to] = s.id;
  for (const s of DATA.species) { if (s.evolve) continue; // start at each final
    let id = s.id, size = sprSize(MSPR[id].front);
    while (pre[id] != null) { const p = pre[id], sp = MSPR[p], ps = sprSize(sp.front), cap = size / 1.12;
      if (ps > cap && ps > 0) { const f = cap / ps; sp.front = sprShrink(sp.front, f); sp.back = sprShrink(sp.back, f); size = cap; } else size = ps;
      id = p; } }
}

// ---------- monster instances ----------
const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const rawStat = (m, k) => Math.floor((2 * SPECIES[m.id].base[k] + m.iv[k] + Math.floor(m.ev[k] / 4)) * m.lv / 100);
const maxHp = m => rawStat(m, 'hp') + m.lv + 10;
const NATURES = DATA.natures, NATURE_IDS = Object.keys(NATURES);
const natMult = (m, k) => { const n = NATURES[m.nature]; return n.up === k ? 1.1 : n.down === k ? .9 : 1; };
const statOf = (m, k) => Math.floor((rawStat(m, k) + 5) * natMult(m, k));
// nature effect label, e.g. '(+ATK -DEF)' or '(neutral)' (Rob: always show with the name)
const NAT_SN = { atk: 'ATK', def: 'DEF', spa: 'S. ATK', spd: 'S. DEF', spe: 'SPD' };
const natFx = id => { const n = NATURES[id]; return n && n.up && n.up !== n.down ? `(+${NAT_SN[n.up]} -${NAT_SN[n.down]})` : '(neutral)'; };
const natFull = id => `${NATURES[id].name} ${natFx(id)}`;
const rollNature = () => NATURE_IDS[Math.floor(Math.random() * NATURE_IDS.length)];
const rollIVs = () => Object.fromEntries(STATS.map(k => [k, Math.floor(Math.random() * 32)]));
const zeroEVs = () => Object.fromEntries(STATS.map(k => [k, 0]));
const evTotal = m => STATS.reduce((a, k) => a + m.ev[k], 0);
function addEVs(m, y) { // cap 252 per stat, 510 total; HP rises with max HP
  const old = maxHp(m);
  for (const k in y) { const room = Math.min(252 - m.ev[k], 510 - evTotal(m)); m.ev[k] += Math.max(0, Math.min(y[k], room)); }
  if (m.hp > 0) m.hp += maxHp(m) - old;
}
const xpFor = lv => lv ** 3;
const XP_MULT = 2; // v0.34.1 (Rob 12-14: 3x felt too high; was 3 since v0.26.12)
const nameOf = m => SPECIES[m.id].name;
function learnset(id, lv) { const ms = []; for (const [l, mv] of SPECIES[id].moves) if (l <= lv && !ms.includes(mv)) ms.push(mv); return ms.slice(-MAX_MOVES); }
const MAX_MOVES = 6;
// v0.26 (Rob): genders. Species `female` = chance to be female; null = genderless. Abilities are not rolled (all active).
const rollGender = id => { const f = SPECIES[id].female; return f == null ? null : Math.random() < f ? 'F' : 'M'; };
function newMon(id, lv, gender) {
  const m = { id, lv, xp: xpFor(lv), moves: learnset(id, lv).map(mv => ({ id: mv, pp: MOVES[mv].pp })), status: null, hp: 0, iv: rollIVs(), ev: zeroEVs(), nature: rollNature(), gender: gender !== undefined ? gender : rollGender(id) };
  m.abils = rollAbils(id);
  m.known = m.moves.map(x => x.id); // every move this monster has ever known (for the relearner)
  m.hp = maxHp(m); return m;
}
let badges = [], team = [], storage = [], seen = [], caught = [], bag = {}, money = 0, picked = [], scope = null, scopeChain = { id: null, n: 0 }, beaten = [], beatenAt = {}, movesSeen = [], quests = {}, story = [], champion = false, legendDone = false;
const TRAINER_RESET = 24 * 3600e3; // v0.18: beaten trainers battle again 24 real hours after their defeat
const GYM_RESET = 3600e3; // v0.26.5 (Rob): gym trainers and leaders heal and battle again 1 real hour after defeat (badge/gift still once)
const defeated = id => beatenAt[id] != null && Date.now() - beatenAt[id] < (DATA.trainers[id] && DATA.trainers[id].gym ? GYM_RESET : TRAINER_RESET);
const ITEMS = DATA.items;
function loadMonsters(save) {
  if (save && save.team) {
    ({ team, storage = [] } = save); seen = save.seen || [...new Set(team.concat(storage).map(m => m.id))]; caught = save.caught || seen.slice(); // never missing in a real save
    picked = (save.picked || []).map(k => DATA.legacyPickups[k] || k); scope = save.scope || null; scopeChain = save.scopeChain || { id: null, n: 0 }; beaten = save.beaten || []; beatenAt = save.beatenAt || {}; quests = save.quests || {}; for (const id of beaten) if (beatenAt[id] == null) beatenAt[id] = save.ts || Date.now(); movesSeen = save.movesSeen || []; badges = save.badges || []; story = save.story || []; champion = !!save.champion; legendDone = !!save.legendDone;
    if (scope) { scope = scope.f ? { f: Object.assign({ nature: null, gd: null }, scope.f) } : null; if (scope && scope.f.ab && !SPECIES[scope.f.id].abilities.includes(scope.f.ab)) scope.f.ab = null; } // v0.23: steps/rustle model -> registered target
    bag = save.bag || { seed_pod: save.pods != null ? save.pods : 10 }; money = save.money != null ? save.money : 300; // pre-v0.5 saves
    for (const old in DATA.legacyItems) if (bag[old]) { giveItem(DATA.legacyItems[old], bag[old]); delete bag[old]; } // retired items (v0.7)
    for (const m of team.concat(storage)) for (const k of ['ev', 'iv']) if (m[k] && (typeof m[k] !== 'object' || Array.isArray(m[k]))) { if (k === 'iv' && m.ev) m.iv = {}; else delete m[k]; } // an unusable record counts as missing; unusable IVs beside usable EVs are refilled key by key, so the EVs stay
    const rebuilt = new Set(); // monsters whose max-HP inputs or HP were rebuilt here: only these are capped at max HP
    for (const m of team.concat(storage)) if (!m.iv) { rebuilt.add(m); // pre-v0.4 save: roll IVs, keep the same HP fraction
      const f = m.hp / (Math.floor(SPECIES[m.id].base.hp * 2 * m.lv / 100) + m.lv + 10);
      m.iv = rollIVs(); m.ev = zeroEVs(); m.hp = m.hp > 0 ? Math.max(1, Math.round(maxHp(m) * f)) : 0;
    }
    for (const m of team.concat(storage)) { if (!NATURES[m.nature]) m.nature = rollNature(); if (!m.ev) { m.ev = zeroEVs(); rebuilt.add(m); }
      for (const k of STATS) { for (const r of [m.iv, m.ev]) if (typeof r[k] === 'string' && r[k].trim() && Number.isFinite(+r[k])) r[k] = +r[k]; // numeric text is its number
        if (!Number.isFinite(m.iv[k])) { m.iv[k] = Math.floor(Math.random() * 32); if (k === 'hp') rebuilt.add(m); } if (!Number.isFinite(m.ev[k])) { m.ev[k] = 0; if (k === 'hp') rebuilt.add(m); } } // fill a missing stat, keep the rest
      if (typeof m.hp !== 'number' || !Number.isFinite(m.hp)) { m.hp = typeof m.hp === 'string' && Number.isFinite(+m.hp) ? +m.hp : maxHp(m); rebuilt.add(m); } // never coerce an object
      if (rebuilt.has(m)) m.hp = Math.min(m.hp, maxHp(m)); if ('hpAcc' in m && !(typeof m.hpAcc === 'number' && Number.isFinite(m.hpAcc) && m.hpAcc >= 0)) m.hpAcc = 0; } // an intact old record keeps its HP, even above today's max; an accumulator that isn't a number, or is negative, would lose HP
    for (const m of team.concat(storage)) { if (m.status === 'frz') m.status = 'frb'; fixAbility(m); } // v0.12: freeze -> frostbite; ability lists changed
    if ((save.v || 0) < 5) for (const m of team.concat(storage)) { // v0.17: 6 move slots - refill with the most recent level-up moves it doesn't know
      const lv = SPECIES[m.id].moves.filter(([l]) => l <= m.lv).map(([, mv]) => mv).reverse();
      for (const mv of lv) if (m.moves.length < MAX_MOVES && !m.moves.some(x => x.id === mv)) { m.moves.push({ id: mv, pp: MOVES[mv].pp }); learnedMove(m, mv); }
    }
    for (const m of storage) healMon(m); // after the migrations: healing needs IVs (pre-v0.4 boxes crashed here)
    if (!team.length && storage.length) { const m = storage.shift(); delete m.box; team.push(m); } // a party emptied by hand: the first boxed monster joins
  }
  else { const m = newMon(1, 5); m.comp = true; team = [m]; storage = []; seen = [1]; caught = [1]; bag = { seed_pod: 10, herb_salve: 2 }; money = 300; picked = []; scope = null; scopeChain = { id: null, n: 0 }; beaten = []; beatenAt = {}; quests = {}; movesSeen = []; badges = []; story = []; champion = false; legendDone = false; }
  lastHealAt = Date.now();
  if (save && save.ts) applyRegen(Math.max(0, Math.min(3600000, Date.now() - save.ts)) || 0); // healing while the app was closed (none if ts isn't a time)
  buddy.spr = buddyArt();
  storage.forEach((m, i) => { if (m.box == null || m.box > 7) m.box = Math.min(7, Math.floor(i / 30)); }); // pre-v0.11: fill boxes in order
  for (const m of team.concat(storage)) { m.known = m.known || []; for (const mv of m.moves) { discoverMove(mv.id); if (!m.known.includes(mv.id)) m.known.push(mv.id); } } // backfill (pre-v0.11 saves)
}
// v0.12: species have 1-3 abilities. A saved ability the species no longer has keeps its slot (index) or falls back to the first.
function abilityList(id) { return SPECIES[id].abilities; }
// v0.26: abilities come from the species (all active), so the old rolled m.ability is dropped. Also fixes gender:
// old saves roll one; an evolution keeps it (genderless <-> gendered lines re-roll).
function fixAbility(m) {
  delete m.ability; m.abils = rollAbils(m.id, Array.isArray(m.abils) ? m.abils : []); // old saves roll; evolution keeps rolled ones and fills from the new pool
  const f = SPECIES[m.id].female;
  if (f == null) m.gender = null; else if (m.gender !== 'M' && m.gender !== 'F') m.gender = rollGender(m.id);
}
function monsterSave() { return { team, storage, seen, caught, bag, money, picked, scope, scopeChain, beaten, beatenAt, quests, movesSeen, badges, story, champion, legendDone, ts: Date.now() }; }
const companion = () => team.find(m => m.comp); // v0.26.11 (Rob): follower picked from party (FOLLOW / UNFOLLOW), or none
const companionName = () => { const c = companion(); return c ? nameOf(c) : 'MOSSLING'; };
const FOLLOW_SPR = {}, NO_FOLLOW = { none: true };
function buddyArt() {
  const c = companion(); if (!c) return NO_FOLLOW;
  if (c.id === 1) return SPR.moss; if (c.id === 2) return SPR.vine;
  if (!FOLLOW_SPR[c.id]) { const src = MSPR[c.id].icon || MSPR[c.id].front, cv = document.createElement('canvas'); cv.width = cv.height = 16; const x = cv.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(src, 0, 0, src.width, src.height, 0, 0, 16, 16); FOLLOW_SPR[c.id] = { down: [cv, cv, cv], up: [cv, cv, cv], left: [cv, cv, cv], right: [cv, cv, cv] }; }
  return FOLLOW_SPR[c.id];
}
function setFollower(m) { for (const x of team.concat(storage)) delete x.comp; if (m) m.comp = true; buddy.spr = buddyArt(); }
function healMon(m) { m.hp = maxHp(m); m.status = null; for (const mv of m.moves) mv.pp = MOVES[mv.id].pp; }
function healAll() { for (const m of team) healMon(m); }
function homeRest() {
  healAll(); sfx.save();
  say(['Mom: "Welcome home! You all look tired."', 'Your team was fully healed!']);
}

// ---------- real-world clock ----------
function clockNow() { const d = new Date(); if (window.MC_HOUR != null) d.setHours(window.MC_HOUR, 0); return d; }
function isNight(d = clockNow()) { const h = d.getHours(); return h >= 19 || h < 6; }
function clockText() { const d = clockNow(), h = d.getHours(), mm = String(d.getMinutes()).padStart(2, '0'); return `${(h + 11) % 12 + 1}:${mm} ${h < 12 ? 'AM' : 'PM'}`; }
function nightAmt() { // 0 = full day, 1 = full night; 2-hour dusk (18-20) and dawn (5-7) ramps
  const d = clockNow(), h = d.getHours() + d.getMinutes() / 60;
  if (h >= 7 && h < 18) return 0; if (h >= 20 || h < 5) return 1;
  return h >= 18 ? (h - 18) / 2 : 1 - (h - 5) / 2;
}
function drawTint() {
  const n = nightAmt(); if (n <= 0) return;
  const dusk = Math.sin(n * Math.PI) * .35; // warm glow mid-ramp
  g.save(); g.globalCompositeOperation = 'multiply';
  g.fillStyle = `rgb(${Math.round(255 - n * 145 + dusk * 60)},${Math.round(255 - n * 130 - dusk * 20)},${Math.round(255 - n * 60 - dusk * 90)})`;
  g.fillRect(0, 0, VW, VH); g.restore();
}

// ---------- v0.43 overworld weather (Rob 12-14): outdoor areas roll weather per real-world hour, Florida-style ----------
// Wet season (Jun-Sep) brings afternoon storms; midday sun turns harsh in spring/summer; sandy areas get sandstorms.
// Battles that start outdoors begin with that weather (it lasts the whole battle unless a move changes it).
const AREA_SAND = { bone: 25, beachline: 6, beach: 6, launch: 10 };
function areaWeather(name, d = clockNow()) {
  const A = typeof AREAS !== 'undefined' && AREAS[name]; if (!A || A.indoor) return null;
  if (window.MC_WEATHER !== undefined) return window.MC_WEATHER; // test / debug override
  const mo = d.getMonth() + 1, h = d.getHours(), key = `${d.getFullYear()}-${mo}-${d.getDate()}-${h}-${name}`;
  let x = 0; for (let i = 0; i < key.length; i++) x = (x * 31 + key.charCodeAt(i)) >>> 0;
  const r = (x % 1000) / 10, r2 = ((x >>> 10) % 1000) / 10; // two independent 0-100 rolls
  const wet = mo >= 6 && mo <= 9, shoulder = mo === 5 || mo === 10, aft = h >= 13 && h <= 19;
  const rain = wet ? (aft ? 45 : 12) : shoulder ? (aft ? 25 : 8) : 8;
  if (r < rain) return 'rain';
  if ((AREA_SAND[name] || 0) > r2) return 'sand';
  if (mo >= 4 && mo <= 9 && h >= 10 && h <= 16 && r2 > 70) return 'sun';
  return null;
}
const curWeather = () => typeof areaName !== 'undefined' && scene !== 'battle' ? areaWeather(areaName) : null;
function drawWeather(kind) {
  if (!kind) return;
  const t = performance.now() / 1000;
  g.save();
  if (kind === 'rain') {
    g.fillStyle = 'rgba(30,45,95,.3)'; g.fillRect(0, 0, VW, VH);
    g.strokeStyle = 'rgba(215,228,255,.85)'; g.lineWidth = 1; g.beginPath();
    for (let i = 0; i < 90; i++) { const x = ((i * 53.7 + t * 50) % (VW + 20)) - 10, y = ((i * 37.3 + t * 230) % (VH + 20)) - 10; g.moveTo(x, y); g.lineTo(x - 3, y + 9); }
    g.stroke();
  } else if (kind === 'sun') {
    g.globalCompositeOperation = 'overlay'; g.fillStyle = 'rgba(255,185,70,.45)'; g.fillRect(0, 0, VW, VH);
    g.globalCompositeOperation = 'screen'; g.fillStyle = `rgba(255,240,190,${.14 + Math.sin(t * 1.5) * .03})`; g.fillRect(0, 0, VW, VH);
  } else if (kind === 'sand') {
    g.fillStyle = 'rgba(185,140,80,.4)'; g.fillRect(0, 0, VW, VH);
    g.fillStyle = 'rgba(235,205,150,.9)';
    for (let i = 0; i < 110; i++) { const x = ((i * 61.3 + t * 140) % (VW + 10)) - 5, y = (i * 29.7 + Math.sin(t * 2 + i) * 5) % VH; g.fillRect(x, y, 3, 1); }
  } else if (kind === 'snow') {
    g.fillStyle = 'rgba(220,230,255,.2)'; g.fillRect(0, 0, VW, VH); g.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 45; i++) { const x = (i * 47.1 + Math.sin(t + i) * 6 + t * 10) % VW, y = (i * 33.9 + t * 30) % VH; g.fillRect(x, y, 1.5, 1.5); }
  }
  g.restore();
}

// ---------- Monster Index (discovery-ordered, per save) ----------
function lineOrder() { const o = []; for (const id of seen) { const l = SPECIES[id].line; if (!o.includes(l)) o.push(l); } return o; }
function indexCode(id, list = seen) {
  const s = SPECIES[id], o = []; for (const x of list) { const l = SPECIES[x].line; if (!o.includes(l)) o.push(l); }
  const mem = list.filter(x => SPECIES[x].line === s.line).sort((a, b) => SPECIES[a].stage - SPECIES[b].stage);
  return (o.indexOf(s.line) + 1) + 'abcdefgh'[mem.indexOf(id)];
}
function discover(id) {
  if (seen.includes(id)) return [];
  const line = SPECIES[id].line, before = {};
  for (const x of seen) if (SPECIES[x].line === line) before[x] = indexCode(x);
  seen.push(id);
  const msgs = [`New Index entry! ${indexCode(id)} ${SPECIES[id].name}`];
  for (const x in before) { const now = indexCode(+x); if (now !== before[x]) msgs.push(`Index updated: ${SPECIES[x].name} ${before[x]} → ${now}`); }
  return msgs;
}
let indexView = null;
function indexList() { return seen.slice().sort((a, b) => { const A = indexCode(a), B = indexCode(b); return parseInt(A) - parseInt(B) || A.slice(-1).localeCompare(B.slice(-1)); }); }
function openIndex() { indexView = { sel: 0, top: 0 }; }
function updateIndex(dt) {
  if (indexView.detail) return updateIndexDetail(dt);
  if (!indexView.inBattle && (jp('left') || jp('right'))) { indexView.tab = indexView.tab ? 0 : 1; sfx.move(); return; }
  if (indexView.tab) return updateMoveLog(dt);
  const L = indexList(), v = indexView;
  if (navPressed('down', dt) && v.sel < L.length - 1) { v.sel++; sfx.move(); }
  else if (navPressed('up', dt) && v.sel > 0) { v.sel--; sfx.move(); }
  v.top = Math.max(0, Math.min(v.sel - 3, L.length - 8));
  if (jp('b') || jp('start')) { sfx.back(); indexView = null; pauseMenu(); }
  else if (jp('a') && L.length) { sfx.ok(); v.detail = { id: L[v.sel], top: 0 }; }
}
// Index entry (v0.14): abilities and every learnable move are selectable; UP/DOWN highlights, details show live.
// Nothing selected (top) = species description.
function indexLines(id) {
  const s = SPECIES[id], out = [{ t: 'ABOUT', kind: 'about' }, { t: 'ABILITIES', h: 1 }];
  for (const ab of s.abilities) out.push({ t: ABIL[ab].name, kind: 'ability', ab });
  out.push({ t: 'LEVEL-UP MOVES', h: 1 });
  for (const [l, mv] of s.moves) out.push({ t: `Lv${String(l).padStart(3)}  ${MOVES[mv].name}`, kind: 'move', mv, type: MOVES[mv].type });
  if (s.tutor.length) out.push({ t: 'TUTOR (also Skill Seed)', h: 1 });
  for (const mv of s.tutor) out.push({ t: `      ${MOVES[mv].name}`, kind: 'move', mv, type: MOVES[mv].type });
  if (s.seed.length) out.push({ t: 'SKILL SEED ONLY', h: 1 });
  for (const mv of s.seed) out.push({ t: `      ${MOVES[mv].name}`, kind: 'move', mv, type: MOVES[mv].type });
  return out;
}
const IDX_ROWS = 5;
// base-stat radar (v0.14): fixed 0-120 scale so species compare; evolved form's outline overlaid once discovered
const RADAR_KEYS = [['hp', 'HP'], ['atk', 'ATK'], ['def', 'DEF'], ['spe', 'SPD'], ['spd', 'S. DEF'], ['spa', 'S. ATK']];
function drawRadar(s) {
  const cx = 34, cy = 114, R = 21, pt = (i, v) => { const a = -Math.PI / 2 + i * Math.PI / 3, k = Math.min(120, v) / 120 * R; return [cx + Math.cos(a) * k, cy + Math.sin(a) * k]; };
  const poly = (vals, fill, stroke) => { g.beginPath(); vals.forEach((v, i) => { const [x, y] = pt(i, v); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); } };
  g.save();
  for (const lvl of [40, 80, 120]) poly([0, 1, 2, 3, 4, 5].map(() => lvl), lvl === 120 ? '#eef0e6' : null, '#c8ccd8');
  g.strokeStyle = '#d8dce6'; for (let i = 0; i < 6; i++) { const [x, y] = pt(i, 120); g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); }
  const ev = s.evolve && seen.includes(s.evolve.to) ? SPECIES[s.evolve.to] : null;
  if (ev) poly(RADAR_KEYS.map(([k]) => ev.base[k]), null, '#e09030');
  poly(RADAR_KEYS.map(([k]) => s.base[k]), 'rgba(72,176,96,.55)', '#287038');
  g.restore();
  RADAR_KEYS.forEach(([k, l], i) => { const [x, y] = pt(i, 146); text(l, x, y + 2, '#7a84a0', 3.6, { center: true }); });
  const tot = RADAR_KEYS.reduce((a, [k]) => a + s.base[k], 0), X = 70;
  text('BASE STATS', X, 94, '#7a84a0', 4.6); text('0-120 scale', 154, 94, '#a0a6b8', 4, { right: true });
  [['hp', 'HP'], ['atk', 'ATTACK'], ['def', 'DEFENSE'], ['spa', 'S. ATK'], ['spd', 'S. DEF'], ['spe', 'SPEED']].forEach(([k, l], i) => {
    const x = X + (i % 2) * 44, y = 103 + (i >> 1) * 8; text(l, x, y, '#5a6070', 4.4); text(String(s.base[k]), x + 40, y, C.uiB, 4.6, { right: true });
  });
  text('TOTAL', X, 129, '#5a6070', 4.6); text(String(tot), X + 40, 129, C.uiB, 5, { right: true });
  if (ev) { g.fillStyle = '#e09030'; g.fillRect(X + 46, 126, 6, 2); text(ev.name, X + 54, 129, '#c07018', 4, {}); }
  text('UP/DOWN: about, abilities, moves', 154, 140, '#a0a6b8', 4, { right: true });
}
function updateIndexDetail(dt) {
  const d = indexView.detail, rows = indexLines(d.id), L = indexList();
  const sel = rows.map((r, i) => r.kind ? i : -1).filter(i => i >= 0);
  if (d.pick == null) d.pick = -1;
  if (navPressed('down', dt)) { const nx = sel.find(i => i > d.pick); if (nx != null) { d.pick = nx; sfx.move(); } }
  else if (navPressed('up', dt)) { const pv = sel.filter(i => i < d.pick).pop(); d.pick = pv != null ? pv : -1; sfx.move(); }
  else if (jp('right') || jp('left')) { const i = (L.indexOf(d.id) + (jp('right') ? 1 : L.length - 1)) % L.length; indexView.sel = i; indexView.detail = { id: L[i], top: 0, pick: -1 }; sfx.move(); return; }
  else if (jp('b')) { sfx.back(); if (indexView.inBattle) indexView = null; else indexView.detail = null; return; }
  if (d.pick < 0) d.top = 0;
  else { if (d.pick < d.top + 1) d.top = Math.max(0, d.pick - 1); if (d.pick > d.top + IDX_ROWS - 1) d.top = d.pick - IDX_ROWS + 1; }
}
function drawIndexDetail() {
  const d = indexView.detail, s = SPECIES[d.id], rows = indexLines(d.id), dark = '#5a6070', pick = d.pick == null ? -1 : d.pick;
  box(0, 0, VW, VH);
  g.fillStyle = '#d8f0e0'; g.fillRect(6, 6, 34, 34); g.drawImage(MSPR[s.id].front, 7, 7, 32, 32);
  text(`${indexCode(s.id)}  ${s.name}`, 46, 15, C.uiB, 7.5);
  s.types.forEach((t, i) => typeTag(t, 46 + i * 42, 20, 40));
  text('< > entries', 154, 38, '#a0a6b8', 4.5, { right: true });
  if (s.evolve) text(seen.includes(s.evolve.to) ? `Evolves: ${SPECIES[s.evolve.to].name} Lv${s.evolve.level}` : `Evolves at Lv${s.evolve.level}`, 46, 38, '#3a8a4a', 4.5);
  rows.slice(d.top, d.top + IDX_ROWS).forEach((ln, k) => {
    const i = d.top + k, y = 50 + k * 7.5;
    if (i === pick) { g.fillStyle = '#d8f0e0'; g.fillRect(4, y - 6, 152, 7.5); g.fillStyle = C.uiB; g.fillRect(4, y - 6, 2, 7.5); }
    if (ln.type) { g.fillStyle = TYPECOL[ln.type]; g.fillRect(118, y - 5.5, 34, 6.5); text(ln.type.toUpperCase().slice(0, 8), 135, y, '#fff', 4.4, { center: true, outline: '#283048' }); }
    text(ln.t, ln.h ? 8 : 10, y, ln.h ? '#7a84a0' : ln.c || C.uiB, ln.h ? 4.6 : 5.2);
  });
  if (d.top > 0) { g.fillStyle = C.uiB; g.fillRect(150, 43, 5, 1); g.fillRect(151, 42, 3, 1); }
  if (d.top + IDX_ROWS < rows.length) { g.fillStyle = C.uiB; g.fillRect(150, 82, 5, 1); g.fillRect(151, 83, 3, 1); }
  g.fillStyle = '#9aa4c0'; g.fillRect(6, 85, 148, 1);
  const r = rows[pick];
  if (!r) { drawRadar(s); return; }
  if (r.kind === 'about') { let yy = 95; for (const l of wrap(s.desc, 146, 5.2).slice(0, 3)) { text(l, 8, yy, dark, 5.2); yy += 7.5; }
    yy += 2; text('GENDER', 8, yy, '#7a84a0', 4.6); text(s.female == null ? 'Genderless' : `${Math.round((1 - s.female) * 100)}% male, ${Math.round(s.female * 100)}% female`, 44, yy, C.uiB, 5); yy += 8;
    text('EGG GROUP', 8, yy, '#7a84a0', 4.6); text(s.eggGroups.join(' / '), 44, yy, C.uiB, 5); return; }
  const mon = { id: s.id, moves: [], lv: 1 };
  drawDetailBody(r.kind === 'ability' ? { kind: 'ability', mon, ab: r.ab } : { kind: 'move', mon, mv: { id: r.mv, pp: MOVES[r.mv].pp } }, 8, 84, 144);
}
function drawIndex() {
  if (indexView.detail) return drawIndexDetail();
  if (indexView.tab) return drawMoveLog();
  const L = indexList(), v = indexView;
  box(0, 0, VW, VH);
  text('MONSTER INDEX', 8, 14, C.uiB, 8); text('< > MOVES', 152, 13, '#a0a6b8', 5, { right: true });
  text(`ENTRIES ${seen.length}`, 8, 138, '#7a84a0', 6);
  for (let i = v.top; i < Math.min(L.length, v.top + 8); i++) {
    const id = L[i], y = 30 + (i - v.top) * 13;
    if (i === v.sel) { g.fillStyle = '#d8f0e0'; g.fillRect(4, y - 9, 82, 12); }
    text(indexCode(id).padEnd(4) + SPECIES[id].name, 8, y, C.uiB, 7);
  }
  if (!L.length) return;
  const s = SPECIES[L[v.sel]];
  g.fillStyle = '#d8f0e0'; g.fillRect(92, 20, 60, 56);
  g.drawImage(MSPR[s.id].front, 98, 24 + (Math.floor(time * 2) % 2), 48, 48);
  text(indexCode(s.id), 122, 88, C.uiB, 8, { center: true });
  s.types.forEach((t, i) => typeTag(t, 92 + i * 31, 94, s.types.length === 1 ? 60 : 29));
}
function typeTag(t, x, y, w = 40) { g.fillStyle = TYPECOL[t]; g.fillRect(x, y, w, 10); text(t.toUpperCase(), x + w / 2, y + 8, '#fff', 6, { center: true, outline: '#283048' }); }

// ---------- team screen + summary ----------
let teamView = null; // {sel, inBattle}
const STATUS_NAME = { psn: 'BAD POISON', brn: 'BURNED', par: 'PARALYZED', slp: 'ASLEEP', frb: 'FROSTBITE' };
function teamMenu(inBattle) { menu = null; teamView = { sel: 0, inBattle: !!inBattle }; }
function closeTeam() { const ib = teamView.inBattle; teamView = null; if (!ib) pauseMenu(); }
function updateTeam(dt) {
  const v = teamView, n = team.length;
  if (navPressed('down', dt)) { v.sel = (v.sel + 1) % n; sfx.move(); }
  else if (navPressed('up', dt)) { v.sel = (v.sel + n - 1) % n; sfx.move(); }
  if (jp('b')) { if (v.onCancel) { const f = v.onCancel; teamView = null; menu = null; sfx.back(); return f(); } if (v.forced) { sfx.bump(); return; } sfx.back(); if (v.moving != null) { v.moving = null; return; } closeTeam(); return; }
  if (!jp('a')) return;
  sfx.ok();
  if (v.moving != null) { const a = v.moving, b = v.sel; [team[a], team[b]] = [team[b], team[a]]; v.moving = null; return; } // swap two slots
  const i = v.sel, m = team[i], sum = { label: 'SUMMARY', fn: () => { menu = null; card = { i, page: 0 }; } };
  const items = v.inBattle
    ? [{ label: 'SWITCH IN', disabled: i === 0 || m.hp <= 0, fn: () => { teamView = null; menu = null; if (v.onPick) v.onPick(i); else battleSwitch(i); } }, sum]
    : [sum, { label: 'ITEM', fn: () => heldMenu(m) }, { label: 'SWITCH', disabled: n < 2, fn: () => { menu = null; v.moving = i; } },
      m.comp ? { label: 'UNFOLLOW', fn: () => { menu = null; setFollower(null); sfx.ok(); say([`${nameOf(m)} will wait in its POD.`]); } }
        : { label: 'FOLLOW', fn: () => { menu = null; setFollower(m); sfx.happy(); say([`${nameOf(m)} will follow you!`]); } }];
  openMenu({ x: 84, y: 60, w: 72, onBack: () => { menu = null; }, items });
}
// give / take / swap held items (team menu and Bag)
const holdables = () => Object.keys(bag).filter(k => bag[k] > 0 && ITEMS[k].effect.kind === 'hold');
function giveHeld(m, id, then) {
  const old = m.item; takeItem(id); m.item = id; if (old) giveItem(old, 1); sfx.ok();
  say([old ? `${nameOf(m)} swapped its ${ITEMS[old].name} for the ${ITEMS[id].name}.` : `${nameOf(m)} is now holding the ${ITEMS[id].name}.`], then);
}
function heldMenu(m) {
  const back = () => { menu = null; };
  openMenu({ x: 64, y: 50, w: 92, onBack: back, items: [
    { label: 'GIVE', fn: () => { const ids = holdables(); if (!ids.length) { say(['You have no items to hold.']); return; }
      openMenu({ x: 4, y: 4, w: 152, bag: true, info: itemInfo, onBack: () => heldMenu(m), items: ids.map(id => ({ label: `${itemLabel(id).padEnd(17)}x${bag[id]}`, id, fn: () => { menu = null; giveHeld(m, id); } })) }); } },
    { label: 'TAKE', disabled: !m.item, fn: () => { const it = m.item; giveItem(it, 1); m.item = null; menu = null; sfx.ok(); say([`You took the ${ITEMS[it].name} from ${nameOf(m)}.`]); } }] });
}
function drawTeam() {
  box(0, 0, VW, VH);
  text(teamView.title || (teamView.inBattle ? 'Choose a monster' : 'TEAM'), 6, 11, C.uiB, 7);
  team.forEach((m, i) => {
    const y = 15 + i * 21, sel = i === teamView.sel;
    g.fillStyle = sel ? '#d8f0e0' : '#eef0e6'; g.fillRect(4, y, 152, 19);
    if (sel) { g.fillStyle = C.uiB; g.fillRect(4, y, 2, 19); }
    if (teamView.moving === i) { g.strokeStyle = '#e09030'; g.lineWidth = 1; g.strokeRect(4.5, y + .5, 151, 18); }
    g.drawImage(MSPR[m.id].icon || MSPR[m.id].front, 8, y + 2 - (sel && Math.floor(time * 4) % 2 ? 1 : 0));
    text(nameOf(m), 28, y + 8, m.hp > 0 ? C.uiB : '#a0a6b8', 7);
    if (m.item) { g.fillStyle = '#e0a020'; g.fillRect(21, y + 13, 4, 4); g.fillStyle = '#fff'; g.fillRect(22, y + 14, 1, 1); }
    text(`L${m.lv}`, 96, y + 8, C.uiB, 6);
    SPECIES[m.id].types.forEach((t, k) => { g.fillStyle = TYPECOL[t]; g.fillRect(28 + k * 8, y + 12, 6, 4); });
    hpBar(46, y + 12, 50, m.hp, maxHp(m));
    text(`${m.hp}/${maxHp(m)}`, 152, y + 17, C.uiB, 6, { right: true });
    if (m.hp <= 0) text('FNT', 152, y + 8, '#c03028', 6, { right: true });
    else if (m.status) text(m.status.toUpperCase(), 152, y + 8, '#a040a0', 6, { right: true });
  });
  text(teamView.onCancel ? 'A: swap   B: stay in' : teamView.forced ? 'A: choose' : teamView.moving != null ? `Swap ${nameOf(team[teamView.moving])} with?  B: cancel` : 'A: options   B: back', 80, 140, teamView.moving != null ? '#c07018' : '#7a84a0', 6, { center: true });
}
function updateCard(dt) {
  // LEFT/RIGHT: page. UP/DOWN: move/ability cursor on MOVES (details show live). L/R: previous/next monster.
  const L = card.list || team, n = L.length, m = L[card.i];
  if (jp('right')) { card.page = (card.page + 1) % 4; card.pick = 0; sfx.move(); }
  else if (jp('left')) { card.page = (card.page + 3) % 4; card.pick = 0; sfx.move(); }
  else if (jp('r') || jp('l')) { card.i = (card.i + (jp('r') ? 1 : n - 1)) % n; card.pick = 0; sfx.move(); }
  else if (card.page >= 2 && (navPressed('down', dt) || navPressed('up', dt))) { const k = card.page === 2 ? m.moves.length : abilsOf(m).length; card.pick = ((card.pick || 0) + (keys.down ? 1 : k - 1)) % k; sfx.move(); }
  else if (jp('b') || jp('start')) { sfx.back(); if (teamView && !card.list) teamView.sel = card.i; card = null; }
}
function drawCard(c) {
  const m = (c.list || team)[c.i], s = SPECIES[m.id], mx = maxHp(m);
  box(0, 0, VW, VH);
  text(['INFO', 'STATS', 'MOVES', 'ABILITIES'][c.page], 6, 11, C.uiB, 7); text(`${c.page + 1}/4 <>   L/R ${c.i + 1}/${(c.list || team).length}`, 154, 11, '#7a84a0', 5.5, { right: true });
  if (c.page === 0) {
    g.fillStyle = '#d8f0e0'; g.fillRect(6, 15, 44, 44);
    g.drawImage(MSPR[m.id].front, 6, 13 + (Math.floor(time * 2) % 2), 44, 44);
    text(s.name, 56, 22, C.uiB, 8); drawGender(Math.round(58 + measure(s.name, 8)), 15, m.gender); text(`Lv ${m.lv}   No. ${indexCode(m.id)}`, 56, 30.5, C.uiB, 6);
    s.types.forEach((t, i) => typeTag(t, 56 + i * 44, 33, 42));
    text(`ITEM  ${heldName(m)}`, 56, 50, m.item ? C.uiB : '#a0a6b8', 5.5);
    { const n = NATURES[m.nature]; text(`${n.name} ${natFx(m.nature)}`, 56, 58, C.uiB, 4.2); }
    text(m.hp <= 0 ? 'FAINTED' : m.status ? STATUS_NAME[m.status] : 'STATUS OK', 154, 58, m.hp <= 0 ? '#c03028' : m.status ? '#a040a0' : '#3a8a4a', m.status ? 5 : 6, { right: true });
    text('HP', 6, 70, C.uiB, 6); hpBar(20, 66, 90, m.hp, mx); text(`${m.hp}/${mx}`, 154, 70, C.uiB, 6, { right: true });
    const base = xpFor(m.lv), nxt = xpFor(m.lv + 1), f = Math.min(1, (m.xp - base) / (nxt - base));
    text('EXP', 6, 80, C.uiB, 6); g.fillStyle = C.uiB; g.fillRect(20, 76, 92, 5); g.fillStyle = '#f8f8f0'; g.fillRect(21, 77, 90, 3); g.fillStyle = '#4890e8'; g.fillRect(21, 77, Math.floor(90 * f), 3);
    text(`${Math.max(0, nxt - m.xp)} to Lv${m.lv + 1}`, 154, 80, C.uiB, 6, { right: true });
    const st = [['HP', mx], ['ATTACK', statOf(m, 'atk')], ['DEFENSE', statOf(m, 'def')], ['S. ATK', statOf(m, 'spa')], ['S. DEF', statOf(m, 'spd')], ['SPEED', statOf(m, 'spe')]];
    g.fillStyle = '#eef0e6'; g.fillRect(4, 84, 152, 32);
    st.forEach(([k, v], i) => { const x = 8 + (i % 2) * 76, y = 93 + (i >> 1) * 10; text(k, x, y, '#5a6070', 6); text(String(v), x + 66, y, C.uiB, 6, { right: true }); });
    text('ABILITIES', 6, 126, '#7a84a0', 4.6); abilsOf(m).forEach((ab, i) => text(ABIL[ab].name, 42 + (i % 2) * 58, 126 + (i >> 1) * 9, C.uiB, 5));
  } else if (c.page === 1) {
    { const n = NATURES[m.nature], L = { atk: 'ATK', def: 'DEF', spa: 'S. ATK', spd: 'S. DEF', spe: 'SPEED' };
      text(s.name + `  Lv ${m.lv}`, 6, 24, C.uiB, 7); text(natFull(m.nature), 154, 24, '#5a6070', 4.4, { right: true }); }
    const cols = [['STAT', 8, 0], ['VALUE', 74, 1], ['BASE', 100, 1], ['IV', 124, 1], ['EV', 152, 1]];
    cols.forEach(([h, x, r]) => text(h, x, 36, '#7a84a0', 6, r ? { right: true } : {}));
    ['HP', 'ATTACK', 'DEFENSE', 'S. ATK', 'S. DEF', 'SPEED'].forEach((lab, i) => {
      const k = STATS[i], y = 48 + i * 12;
      g.fillStyle = i % 2 ? '#f8f8f0' : '#eef0e6'; g.fillRect(4, y - 8, 152, 11);
      const nm = k === 'hp' ? 1 : natMult(m, k);
      text(lab + (nm > 1 ? ' +' : nm < 1 ? ' -' : ''), 8, y, nm > 1 ? '#c03028' : nm < 1 ? '#3060c0' : C.uiB, 6); text(String(k === 'hp' ? mx : statOf(m, k)), 74, y, C.uiB, 6, { right: true });
      text(String(s.base[k]), 100, y, '#5a6070', 6, { right: true });
      text(String(m.iv[k]), 124, y, m.iv[k] >= 28 ? '#3a8a4a' : C.uiB, 6, { right: true });
      text(String(m.ev[k]), 152, y, C.uiB, 6, { right: true });
    });
    text(`EV TOTAL ${evTotal(m)}/510`, 8, 128, C.uiB, 6);
    text('IV 0-31, fixed. EV from KOs, max 252.', 8, 138, '#7a84a0', 5);
  } else { // MOVES: list on top, live details of the highlighted entry below
    const rows = c.page === 2 ? m.moves.map(mv => ({ mv })) : abilsOf(m).map(ab => ({ ab })), pick = Math.min(c.pick || 0, rows.length - 1);
    rows.forEach((r, i) => {
      const P = Math.min(13, 65 / rows.length), h = P - 0.8, y = 15 + i * P, on = i === pick, ty = y + h * 0.72, fs = Math.min(6, h * 0.62);
      g.fillStyle = on ? '#d8f0e0' : '#eef0e6'; g.fillRect(4, y, 152, h); if (on) (h < 10 ? cursorS(1, y + (h - 6) / 2) : cursor(1, y + 2));
      if (r.ab) { text(ABIL[r.ab].name, 8, ty, C.uiB, fs); text('ABILITY', 152, ty, '#7a84a0', fs - 0.8, { right: true }); }
      else { const M = MOVES[r.mv.id]; text(M.name, 8, ty, C.uiB, fs); g.fillStyle = TYPECOL[M.type]; g.fillRect(84, y + 1, 34, h - 2); text(M.type.toUpperCase(), 101, y + h / 2 + 1.6, '#fff', Math.min(4.4, h * 0.5), { center: true, outline: '#283048' }); text(`${r.mv.pp}/${M.pp}`, 152, ty, r.mv.pp ? C.uiB : '#c03028', fs - 0.5, { right: true }); }
    });
    box(2, 81, 156, 62);
    drawDetailBody(rows[pick].ab ? { kind: 'ability', mon: m, ab: rows[pick].ab } : { kind: 'move', mon: m, mv: m.moves[pick] }, 8, 81, 144);
  }
}

function hpBar(x, y, w, hp, max) {
  const f = Math.max(0, hp / max);
  g.fillStyle = C.uiB; g.fillRect(x, y, w + 2, 5); g.fillStyle = '#f8f8f0'; g.fillRect(x + 1, y + 1, w, 3);
  g.fillStyle = f > .5 ? '#48c058' : f > .2 ? '#f0b830' : '#e04838'; g.fillRect(x + 1, y + 1, Math.ceil(w * f), 3);
}

// ---------- encounters ----------
// Rule (v0.14): an evolved form never appears below its evolution level.
function minLv(id) { let lv = 1; for (const s of Object.values(SPECIES)) if (s.evolve && s.evolve.to === id) lv = Math.max(lv, s.evolve.level, minLv(s.id)); return lv; }
const preEvo = id => { const s = Object.values(SPECIES).find(x => x.evolve && x.evolve.to === id); return s ? s.id : null; };
function fitSpecies(id, lv) { while (lv < minLv(id) && preEvo(id)) id = preEvo(id); return id; } // fall back to the earlier stage
// v0.26.2 level scaling (Rob): foe level target = average of your top 3 monsters (fewer if the team is smaller),
// clamped to the area's band [min, max] (route `band`). Each wild species keeps its spread around the route's
// `levels` midpoint; route trainers keep their team spread under their top level. Gyms scale by badges only.
// Evolution-level rule still applies.
const topAvg = () => { const l = team.map(m => m.lv).sort((a, b) => b - a).slice(0, 3); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : 5; };
const inBand = (lv, band) => Math.max(band[0], Math.min(band[1], Math.round(lv)));
const bandTarget = band => inBand(topAvg(), band);
const clampLv = lv => Math.max(2, Math.min(100, Math.round(lv)));
function evolveFit(id, lv) { let s = SPECIES[id]; while (s.evolve && lv >= s.evolve.level) { id = s.evolve.to; s = SPECIES[id]; } return fitSpecies(id, lv); }
function rollRouteLv(R) { const [a, b] = R.levels, band = R.band || [a, b], off = a + Math.floor(Math.random() * (b - a + 1)) - (a + b) / 2; return clampLv(inBand(bandTarget(band) + off, band)); }
const trainerBand = t => { const A = typeof AREAS !== 'undefined' && AREAS[t.area], R = A && A.route && DATA.routes[A.route]; return R && R.band; };
// Gyms can be taken in any order: gym trainers scale with how many badges you hold (same gym works as badge 1 or 8).
// A trainer's monster: strategy move set (only moves it could legally know at that level), then held items.
function trainerMon(id, [sid, lv], i, n) {
  const t = DATA.trainers[id], m = newMon(sid, lv), set = t.sets && t.sets[sid];
  if (set) { const s = SPECIES[sid], legal = new Set(s.moves.filter(([l]) => l <= lv).map(x => x[1]).concat(s.tutor || [], s.seed || []));
    const ids = set.filter(x => legal.has(x)); for (const x of learnset(sid, lv).reverse()) if (ids.length < MAX_MOVES && !ids.includes(x)) ids.push(x);
    m.moves = ids.slice(0, MAX_MOVES).map(x => ({ id: x, pp: MOVES[x].pp })); m.known = m.moves.map(x => x.id); }
  const fixed = t.abil && t.abil[sid]; // chosen abilities first, padded from the pool to the normal count
  if (fixed) { m.abils = rollAbils(sid, fixed); m.abils = fixed.concat(m.abils.filter(a => !fixed.includes(a))).slice(0, Math.max(fixed.length, abilN(sid))); m.hp = maxHp(m); }
  if (t.aceItem && i === n - 1) m.item = t.aceItem;
  else if (t.teamItem && badges.length >= t.teamItem[0]) m.item = t.teamItem[1];
  return m;
}
function trainerTeam(id) {
  const t = DATA.trainers[id], b = badges.length; let list = t.team;
  if (t.gym) { const ace = (t.leader ? 14 : 11) + 10 * b, n = t.leader ? Math.min(6, 3 + Math.floor((b + 1) / 2)) : Math.min(4, 2 + Math.floor(b / 3)), pool = t.poolTiers ? t.poolTiers[Math.max(...Object.keys(t.poolTiers).map(Number).filter(k => k <= b))] : t.pool || t.team.map(x => x[0]);
    list = Array.from({ length: n }, (_, i) => [pool[i % pool.length], ace - (n - 1 - i)]); }
  if (t.scale) { const ace = t.scale[0] + t.scale[1] * b, n = Math.min(6, 2 + Math.floor(b / 2)), pool = t.poolTiers[Math.max(...Object.keys(t.poolTiers).map(Number).filter(k => k <= b))].slice(-n);
    list = pool.map((sid, i) => [sid, ace - (pool.length - 1 - i)]); } // rival: levels follow badges, not the area
  const band = !t.gym && !t.scale && trainerBand(t), top = Math.max(...list.map(x => x[1])), sh = band ? bandTarget(band) - top : 0;
  return list.map(([sid, lv]) => { const L = clampLv(band ? inBand(lv + sh, band) : lv); return [t.underLevelOk ? sid : evolveFit(sid, L), L]; });
}
function wildHeld(m) { let x = Math.random() * 100; for (const [id, pct] of DATA.wildHeld || []) if ((x -= pct) < 0) { m.item = id; return; } }
let encFlash = 0, encFoe = null;
function tryEncounter() {
  if (!AREA.route || Math.random() >= .12) return false;
  const R = DATA.routes[AREA.route], tbl = routeTbl(R);
  let x = Math.random() * 100, id = tbl[0][0];
  for (const [sid, w] of tbl) { if ((x -= w) < 0) { id = sid; break; } }
  const lv = rollRouteLv(R);
  encFoe = newMon(fitSpecies(id, lv), lv); wildHeld(encFoe); encFlash = .9; sfx.encounter(); return true;
}
function updateFlash(dt) { if (encFlash > 0) { encFlash -= dt; if (encFlash <= 0) { encFlash = 0; if (encFoe && encFoe.__then) encFoe.__then(); else startBattle(encFoe); } } }
function drawFlash() {
  if (encFlash <= 0) return;
  const k = .9 - encFlash;
  if (k < .5) { if (Math.floor(k * 12) % 2 === 0) { g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(0, 0, VW, VH); } }
  else { g.fillStyle = '#000'; const w = (k - .5) / .4 * VW / 2; g.fillRect(0, 0, w, VH); g.fillRect(VW - w, 0, w, VH); }
}

// ---------- battle ----------
let B = null;
// stat stages -6..+6 (atk def spa spd spe acc eva) and crit 0..3; reset on switch-out
const STAGE_NAME = { atk: 'ATTACK', def: 'DEFENSE', spa: 'S. ATK', spd: 'S. DEF', spe: 'SPEED', acc: 'ACCURACY', eva: 'EVASION' };
const freshStages = () => ({ atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0, crit: 0, tox: 0 }); // tox = bad-poison counter (resets on switch-out)
const ACC_STAGE = s => s >= 0 ? (3 + s) / 3 : 3 / (3 - s);
const CRIT_RATE = [1 / 24, 1 / 8, 1 / 2, 1];
const STAGE = s => s >= 0 ? (2 + s) / 2 : 2 / (2 - s);
const lead = () => team[0];
const foeTag = () => B && B.trainer ? 'Foe ' : 'Wild ';
const trName = t => `${t.class} ${t.name}`;
function startBattle(foe, trainerId, practice) {
  // #29: nobody on the team can fight (a save from before the fix can hold such a team): go home and heal, no battle
  if (!practice && !team.some(m => m.hp > 0)) return say(['Your monsters are in no shape to fight!', 'You hurried home in a panic...'], whiteout);
  scene = 'battle';
  B = { foe, mode: 'msg', sel: 0, msel: 0, dispFoe: foe.hp, dispMe: lead().hp, st: { me: freshStages(), foe: freshStages() }, field: [], sides: { me: [], foe: [] }, shake: null, pod: null, part: new Set(), evo: [], t: 0, bar: { me: {}, foe: {} }, gone: { me: false, foe: false }, faint: null, waitBars: null };
  // team order is the player's (v0.15): battles reorder a working copy only; endBattle/whiteout restore it.
  B.order = team.slice();
  { const w = !practice && typeof areaName !== 'undefined' ? areaWeather(areaName) : null; if (w) { B.wx = { kind: w, turns: 999, area: true }; } } // v0.43: outdoor weather carries into battle
  // a fainted lead can't start: bring out the first able monster
  const i = team.findIndex(m => m.hp > 0); if (i > 0) { const m = team.splice(i, 1)[0]; team.unshift(m); B.dispMe = m.hp; }
  for (const m of team) for (const mv of m.moves) mv.pp = MOVES[mv.id].pp; // PP is per battle
  B.part.add(lead());
  if (practice) {
    const t = practice.def; B.practice = practice;
    B.trainer = { id: null, def: t, team: practice.foes, i: 0 };
    say([`BATTLE SIM: ${trName(t)} wants to practice!`, `${trName(t)} sent out ${nameOf(foe)}!`, `Go, ${nameOf(lead())}!`], () => entryBoth(() => B.mode = 'menu'));
  } else if (trainerId) {
    const t = DATA.trainers[trainerId];
    B.trainer = { id: trainerId, def: t, team: [foe].concat((tt => tt.slice(1).map((e, j) => trainerMon(trainerId, e, j + 1, tt.length)))(trainerTeam(trainerId))), i: 0 };
    say([`${trName(t)} wants to battle!`, `${trName(t)} sent out ${nameOf(foe)}!`].concat(discover(foe.id), [`Go, ${nameOf(lead())}!`]), () => entryBoth(() => B.mode = 'menu'));
  } else say([`A wild ${nameOf(foe)} appeared!`].concat(discover(foe.id), [`Go, ${nameOf(lead())}!`]), () => entryBoth(() => B.mode = 'menu'));
}
// ---- HP bar animation: bars drain/fill Game Boy style before the battle moves on ----
// Duration = 0.5s + 1.0s x (change / max HP); the HP number ticks with the bar.
function animateBars(dt) {
  if (!B) return;
  for (const [side, m, key] of [['me', lead(), 'dispMe'], ['foe', B.foe, 'dispFoe']]) {
    const st = B.bar[side], d = B[key], to = m.hp;
    if (d === to) { st.to = to; continue; }
    if (st.to !== to) { const dist = Math.abs(to - d); st.to = to; st.rate = dist / (.5 + Math.min(1, dist / maxHp(m))); }
    B[key] = d < to ? Math.min(to, d + st.rate * dt) : Math.max(to, d - st.rate * dt);
  }
  if (B.xpAnim && B.xpShow) { const a = B.xpAnim; B.xpShow.f = Math.min(a.to, B.xpShow.f + dt * .9); if (B.xpShow.f >= a.to) { B.xpAnim = null; a.done(); } }
  if (B.lvFlash) B.lvFlash = Math.max(0, B.lvFlash - dt);
  if (B.faint) { B.faint.t += dt; if (B.faint.t >= .5) { const f = B.faint; B.gone[f.side] = true; B.faint = null; f.done(); } }
  if (B.waitBars && barsSettled()) { const n = B.waitBars; B.waitBars = null; n(); }
}
const barsSettled = () => B.dispMe === lead().hp && B.dispFoe === B.foe.hp;
function waitBars(next) { if (barsSettled()) next(); else B.waitBars = next; }
// step that changes HP, waits for the bar, then shows messages
// ---- move FX (v0.39): AI frames fx_<type>_<hit|shot|aura|blast><0-3>, 32x32, from the atlas ----
// physical = hit on target; special = shot flies user->target, then blast; status = aura on user (self moves) or target
const FX_C = { me: [42, 76], foe: [118, 30] };
const FX_HEAD = { normal: 1, dark: 0, fairy: 0, fighting: 0, ice: 0, steel: 0 }; // shot frame heading: -1 left (default), 1 right, 0 round
function fxFrames(type, kind) { const a = []; for (let i = 0; i < 4; i++) { const im = IMG['fx_' + type.toLowerCase() + '_' + kind + i]; if (im) a.push(im); } return a; }
function playFx(parts, next) { // parts: [{kind, from, to, dur}]; headless sandboxes replace this with (p, n) => n()
  const ok = parts.filter(p => p.frames.length); if (!B || !ok.length) return next();
  B.fx = { parts: ok, i: 0, t: 0, done: next };
}
function moveFx(mv, aSide, dSide) {
  const t = mv.type, self = mv.effect && ['raise_self', 'heal', 'baton', 'protect', 'weather', 'screen', 'mist', 'haze', 'defog', 'spin', 'charge'].includes(mv.effect.kind); // v0.44 (Rob): own-side moves animate on the user
  if (mv.category === 'physical') return n => playFx([{ frames: fxFrames(t, 'hit'), at: dSide, dur: .36 }], n);
  if (mv.category === 'special') return n => playFx([{ frames: fxFrames(t, 'shot'), from: aSide, at: dSide, dur: .34, type: t.toLowerCase() }, { frames: fxFrames(t, 'blast'), at: dSide, dur: .36 }], n);
  return n => playFx([{ frames: fxFrames(t, 'aura'), at: self ? aSide : dSide, dur: .5 }], n);
}
function updateFx(dt) {
  const f = B.fx; if (!f) return; f.t += dt;
  if (f.t >= f.parts[f.i].dur) { f.t = 0; f.i++; if (f.i >= f.parts.length) { const d = f.done; B.fx = null; d(); } }
}
function drawFx() {
  const f = B.fx; if (!f) return; const p = f.parts[f.i], k = Math.min(1, f.t / p.dur);
  const im = p.frames[Math.min(p.frames.length - 1, Math.floor(k * p.frames.length * (p.from ? 2 : 1)) % p.frames.length)];
  let [x, y] = FX_C[p.at]; if (!p.from) return g.drawImage(im, Math.round(x - 16), Math.round(y - 16));
  // v0.42 (Rob): projectiles point at their target. Shot frames are drawn heading left (most types), right (Normal)
  // or are round (no turn); flip to the travel side, then tilt along the line from user to target.
  const [x0, y0] = FX_C[p.from], dx = x - x0, dy = y - y0, nat = FX_HEAD[p.type] ?? -1;
  x = x0 + dx * k; y = y0 + dy * k;
  g.save(); g.translate(Math.round(x), Math.round(y));
  if (nat) { const sx = Math.sign(dx) || 1; g.rotate(Math.atan2(dy * sx, Math.abs(dx))); if (nat * dx < 0) g.scale(-1, 1); } /* v0.44: tilt AFTER the flip (rotate first in call order); flipped shots pointed down */
  g.drawImage(im, -16, -16); g.restore();
}
const hpStep = (fn, msgs) => n => { fn(); waitBars(() => msgs ? say(msgs, n) : n()); };
const faintAnim = side => n => { sfx.faint(); B.faint = { side, t: 0, done: n }; };
function drawMonFaint(img, x, y, side) { // sprite sinks out of view while fainting
  if (B.faint && B.faint.side === side) { const k = Math.min(1, B.faint.t / .45), h = Math.round(48 * (1 - k)); if (h > 0) g.drawImage(img, 0, 0, img.width, img.height * (1 - k), x, y + 48 - h, 48, h); }
  else g.drawImage(img, x, y, 48, 48);
}
function seq(steps, done) { const run = i => i >= steps.length ? done && done() : steps[i](() => run(i + 1)); run(0); }
const msg = (...m) => next => say(m, next);
// v0.26 (Rob): every ability a species has is active at once (base forms 2, evolutions add more, finals 4).
// v0.26.12 (Rob): species ability list = POOL; each monster rolls abilN(id) of it (2 if it can still evolve, else 4), all active
const abilN = id => !SPECIES[id].evolve ? 4 : DATA.species.some(s => s.evolve && s.evolve.to === id) ? 3 : 2; // v0.38.1 (Rob): every evolution adds one: 2 -> 3 -> 4 (2-stage: 2 -> 4)
function rollAbils(id, keep, wish) {
  const sw = SPECIES[id].abilSwap || {}; keep = keep && keep.map(a => sw[a] || a); // v0.47: abilities pulled from a pool become their planned replacement
  const pool = SPECIES[id].abilities, n = Math.min(4, Math.max(abilN(id), (keep || []).filter(a => pool.includes(a)).length)), out = []; // v0.37: never drop abilities a saved monster already has (a final that gained an evolution)
  for (const a of [wish].concat(SPECIES[id].sig || [], keep || [])) if (a && pool.includes(a) && !out.includes(a) && out.length < n) out.push(a);
  const rest = pool.filter(a => !out.includes(a));
  while (out.length < n && rest.length) out.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
  return out;
}
const abilsOf = m => m.abils && m.abils.length ? m.abils : SPECIES[m.id].abilities.slice(0, abilN(m.id));
function abHook(m, hook, pred) { for (const id of abilsOf(m)) { const a = ABIL[id]; if (a.hook === hook && (!pred || pred(a.params))) return Object.assign({ _n: a.name }, a.params); } return null; }
const abName = (m, hook) => { const p = abHook(m, hook); return p ? p._n : ''; };
const abStat = (m, k) => { let x = 1; for (const id of abilsOf(m)) { const a = ABIL[id], q = a.params;
    if (a.hook === 'weather_speed' && k === 'spe' && typeof B !== 'undefined' && B && wxNow() === q.weather) x *= 2; // v0.47 SWIFT CURRENT / SUN DASH
    if (a.hook === 'slow_start' && (k === 'atk' || k === 'spe') && typeof B !== 'undefined' && B && B.st) { const s = monSide(m); if (sideMon(s) === m) x *= (B.st[s].age || 0) < 3 ? .5 : 1.3; } // v0.47 SLOW BURN
    if (q.stat !== k) continue; if (a.hook === 'stat_mult' || (a.hook === 'pinch_stat' && m.hp <= maxHp(m) / 3) || (a.hook === 'guts' && m.status)) x *= q.mult; } return x; };
// v0.26.12 abilities: absorb_type (immune + heal), entry_lower (on entry), stage changes
const absorbs = (m, type) => abHook(m, 'absorb_type', q => q.type === type);
// v0.47: every stat-stage change goes through here (moves, abilities, hazards), so CONTRARY / AMPLIFY / SPITE /
// COPY STANCE / STEADY HANDS work everywhere. o.fromFoe = caused by the other side (MIST and UNSHAKEN block those);
// o.quiet = a blocked secondary effect says nothing; o.copied = a COPY STANCE copy (never copied back).
const tagName = (m, side) => cap((side === 'foe' ? foeTag() : '') + nameOf(m));
function stageStep(m, side, stat, d, why, o = {}) { return n => {
  if (!B || B.over || !m || m.hp <= 0) return n();
  const st = B.st[side], nm = (side === 'foe' ? foeTag() : '') + nameOf(m), N = cap(nm); let q;
  if ((q = abHook(m, 'contrary'))) d = -d;
  if ((q = abHook(m, 'amplify'))) d *= 2;
  if (d < 0 && o.fromFoe && B.sc && B.sc[side] && B.sc[side].mist) return o.quiet ? n() : say([`${N} is protected by the MIST!`], n);
  if (d < 0 && o.fromFoe && abHook(m, 'no_stat_drop')) return say([`${N}'s ${abName(m, 'no_stat_drop')} keeps its stats steady!`], n);
  if (d < 0 && stat === 'acc' && abHook(m, 'steady')) return say([`${N}'s ${abName(m, 'steady')} keeps its aim true!`], n);
  if (d > 0 ? st[stat] >= 6 : st[stat] <= -6) return say([`${N}'s ${STAGE_NAME[stat]} can't go any ${d > 0 ? 'higher' : 'lower'}!`], n);
  const was = st[stat]; st[stat] = Math.max(-6, Math.min(6, st[stat] + d)); const got = st[stat] - was, a = Math.abs(got);
  const line = why ? `${why} ${got > 0 ? 'raised' : 'lowered'} ${why.startsWith(nm) ? 'its' : nm + "'s"} ${STAGE_NAME[stat]}!`
    : `${N}'s ${STAGE_NAME[stat]} ${got > 0 ? (a >= 3 ? 'rose drastically' : a === 2 ? 'sharply rose' : 'rose') : (a >= 3 ? 'severely fell' : a === 2 ? 'harshly fell' : 'fell')}!`;
  const after = [];
  if (got < 0 && o.fromFoe && (q = abHook(m, 'drop_spite'))) after.push(stageStep(m, side, 'atk', 2, `${N}'s ${q._n}`));
  if (got > 0 && !o.copied) { const os = otherSide(side), om = sideMon(os); if (om && om.hp > 0 && (q = abHook(om, 'copy_rises'))) after.push(stageStep(om, os, stat, got, `${tagName(om, os)}'s ${q._n}`, { copied: true })); }
  say([line], () => seq(after, n)); }; }
function entryStep(side, next) { if (!B || B.over) return next(); hazardStep(side)(() => entryAbil(side, next)); }
function entryAbil(side, next) {
  if (!B || B.over) return next(); const m = sideMon(side); if (!m || m.hp <= 0) return next();
  const o = otherSide(side), N = tagName(m, side), steps = []; let q;
  if ((q = abHook(m, 'entry_lower'))) { const p = q; steps.push(n => stageStep(sideMon(o), o, p.stat, -1, `${side === 'foe' ? foeTag() : ''}${nameOf(m)}'s ${p._n}`, { fromFoe: true })(n)); }
  if ((q = abHook(m, 'entry_weather'))) { const p = q; steps.push(n => { if (B.over || (B.wx && B.wx.kind === p.weather)) return n(); B.wx = { kind: p.weather, turns: WX_TURNS }; say([`${N}'s ${p._n}!`, WEATHER[p.weather].start], n); }); } // v0.47 RAINMAKER etc.
  if ((q = abHook(m, 'entry_screen'))) { const p = q; steps.push(n => { const used = B.wardened || (B.wardened = new Set()), sc = scOf(side); if (used.has(m) || sc[p.screen]) return n(); used.add(m); sc[p.screen] = p.turns; say([`${N}'s ${p._n} put up a ${p.screen === 'phys' ? 'GUARD' : 'MIRROR'} WALL!`], n); }); } // v0.47 WARDEN (first time only)
  if ((q = abHook(m, 'entry_scout'))) { const p = q; steps.push(n => { const f = sideMon(o); if (!f || f.hp <= 0 || !f.moves.length) return n(); const best = f.moves.map(x => MOVES[x.id]).reduce((a, b) => (b.power || 0) > (a.power || 0) ? b : a); say([`${N}'s ${p._n} sized up ${tagName(f, o)}!`, `Strongest move: ${best.name}. Held item: ${f.item ? ITEMS[f.item].name : 'none'}.`], n); }); } // v0.47 SCOUT
  seq(steps, next);
}
function entryBoth(next) { entryStep('me', () => entryStep('foe', next)); }
function switchHeal(m) { const q = abHook(m, 'switch_heal'); if (q && m.hp > 0) m.hp = Math.min(maxHp(m), m.hp + Math.floor(maxHp(m) * q.fraction)); }
// types incl. ability-granted extra types (e.g. PALE PHANTOM adds Ghost): count for STAB and for matchups
const monTypes = m => { const t = SPECIES[m.id].types.slice(); for (const id of abilsOf(m)) { const a = ABIL[id]; if (a.hook === 'extra_type' && !t.includes(a.params.type)) t.push(a.params.type); } return t; };
const statusImmune = (m, st) => (st === 'psn' && monTypes(m).some(t => t === 'Poison' || t === 'Steel')) || (st === 'frb' && monTypes(m).includes('Ice')) || (st === 'brn' && monTypes(m).includes('Fire')) || (st === 'par' && monTypes(m).includes('Electric')) || !!abHook(m, 'status_immune', q => q.status.includes(st));
// ---------- held items (v0.13): one per monster in m.item; effect.kind 'hold', params in effect.hold ----------
function heldHook(m, hook) { const it = m && m.item && ITEMS[m.item]; return it && it.effect.kind === 'hold' && it.effect.hold.hook === hook ? it.effect.hold : null; }
const heldName = m => m.item ? ITEMS[m.item].name : 'None';
function consumeHeld(m) { m.item = null; }
// berries: checked after every hit, after status, and at end of turn
function berryStep(m, side) {
  return n => {
    if (!B || B.over || m.hp <= 0) return n();
    const nm = (side === 'foe' ? foeTag() : '') + nameOf(m);
    let q = heldHook(m, 'cure_berry');
    if (q && m.status && q.status.includes(m.status)) { const st = m.status, it = ITEMS[m.item].name; m.status = null; consumeHeld(m); sfx.heal(); return say([`${nm} ate its ${it}!`, `It was cured of ${STATUS_LONG[st]}!`], n); }
    q = heldHook(m, 'heal_berry');
    if (q && m.hp <= maxHp(m) * q.at) { const it = ITEMS[m.item].name; consumeHeld(m); return hpStep(() => { m.hp = Math.min(maxHp(m), m.hp + Math.max(1, Math.floor(maxHp(m) * q.pct / 100))); sfx.heal(); }, [`${nm} ate its ${it} and restored HP!`])(n); }
    n();
  };
}
// choice-style lock: the move a choice-item holder is locked into (or null)
const lockedMove = (m, side) => heldHook(m, 'choice') && B.st[side].lock && m.moves.some(x => x.id === B.st[side].lock) ? B.st[side].lock : null;
function effMult(type, def) { if (type === 'Ground' && abHook(def, 'levitate')) return 0; let x = 1; for (const t of monTypes(def)) { const v = TYPECHART[type][t]; if (v !== undefined) x *= v; } return x; }
// The attacker must still be in when its turn comes; the target is whoever is in on the other side then
// (a monster that switched in at the top of the turn, or after a pivot move, takes the hit).
const sideMon = side => side === 'me' ? lead() : B.foe;
// ===== v0.43 battle mechanics (Rob 12-14): weather, side conditions (screens, hazards, mist), burn / paralysis / sleep /
// confusion, protect, multi-hit, two-turn and recharge moves, trapping and binding, forced switch, stat reset.
// State: B.wx = {kind, turns} (weather); B.sc = {me:{}, foe:{}} side conditions; volatile per-monster flags live in B.st[side]
// (reset on switch-out): conf, prot, protN, charge, recharge, trapped, bind. Sleep turns live on the monster (m.slp).
const WEATHER = {
  rain: { name: 'RAIN', desc: 'Water moves x1.5, Fire moves x0.5.', start: 'It started to rain!', up: 'Rain continues to fall.', end: 'The rain stopped.' },
  sun: { name: 'HARSH SUN', desc: 'Fire moves x1.5, Water moves x0.5. No frostbite.', start: 'The sunlight turned harsh!', up: 'The sunlight is strong.', end: 'The harsh sunlight faded.' },
  sand: { name: 'SANDSTORM', desc: 'Rock types S. DEF x1.5. Non Rock/Ground/Steel lose 1/16 HP a turn.', start: 'A sandstorm kicked up!', up: 'The sandstorm rages.', end: 'The sandstorm subsided.', chip: t => !t.some(x => ['Rock', 'Ground', 'Steel'].includes(x)) },
  snow: { name: 'SNOWSTORM', desc: 'Ice types DEF x1.5. Non-Ice lose 1/16 HP a turn.', start: 'A snowstorm blew in!', up: 'The snowstorm rages.', end: 'The snowstorm stopped.', chip: t => !t.includes('Ice') },
};
const WX_TURNS = 5, SCREEN_TURNS = 5, MIST_TURNS = 5;
const wxNow = () => B && B.wx && B.wx.kind || null;
const scOf = side => { if (!B.sc) B.sc = { me: {}, foe: {} }; return B.sc[side]; };
const otherSide = s => s === 'me' ? 'foe' : 'me';
const sideOfMon = m => m === B.foe ? 'foe' : 'me';
const HAZ = { spikes: { name: 'SPIKES', max: 3, set: 'Spikes were scattered around', ground: true }, rocks: { name: 'SHARP ROCKS', max: 1, set: 'Sharp rocks float around' }, toxic: { name: 'TOXIC BARBS', max: 1, set: 'Toxic barbs were scattered around', ground: true }, web: { name: 'STICKY WEB', max: 1, set: 'A sticky web spreads out around', ground: true } };
const grounded = m => !monTypes(m).includes('Flying') && !abHook(m, 'levitate');
const sideTxt = side => side === 'me' ? 'your team' : 'the foe\'s team';
// status (major): brn par slp + existing psn frb. Immunities by type: Fire can't burn, Electric can't be paralyzed.
const STATUS_MSG = { brn: 'was burned!', par: 'is paralyzed! It may be unable to move!', slp: 'fell asleep!', psn: 'was badly poisoned!', frb: 'got frostbite!' };
const KIND_STATUS = { burn: 'brn', paralyze: 'par', sleep: 'slp', poison: 'psn', frostbite: 'frb' };
const canStatus = (m, st) => m.hp > 0 && !m.status && !statusImmune(m, st) && !(st === 'frb' && wxNow() === 'sun');
function setStatus(m, side, st, noMirror) { m.status = st; if (st === 'psn') B.st[side].tox = 0; if (st === 'slp') m.slp = 1 + Math.floor(Math.random() * 3);
  const q = !noMirror && abHook(m, 'status_mirror'), os = otherSide(side), o = q && sideMon(os); // v0.47 MIRROR CURSE: returns extra battle lines
  if (o && canStatus(o, st)) { setStatus(o, os, st, true); return [`${tagName(m, side)}'s ${q._n} passed it on!`, `${tagName(o, os)} ${STATUS_MSG[st]}`]; }
  return []; }
function statusStep(m, side, st, chance, loud) { // inflict st with chance%; loud = report failure (status moves)
  return n => {
    const N = cap((side === 'foe' ? foeTag() : '') + nameOf(m));
    if (Math.random() * 100 >= chance) return n();
    if (!canStatus(m, st)) return loud ? say([m.status === st ? `${N} is already ${STATUS_NAME[st].toLowerCase()}!` : `It doesn't affect ${N}...`], n) : n();
    const x = setStatus(m, side, st); say([`${N} ${STATUS_MSG[st]}`].concat(x), n);
  };
}
function confuseStep(m, side, chance, loud) {
  return n => { const N = cap((side === 'foe' ? foeTag() : '') + nameOf(m)), st = B.st[side];
    if (m.hp <= 0 || Math.random() * 100 >= chance) return n();
    if (st.conf || abHook(m, 'no_confuse')) return loud ? say([st.conf ? `${N} is already confused!` : `It doesn't affect ${N}...`], n) : n();
    st.conf = 2 + Math.floor(Math.random() * 4); say([`${N} became confused!`], n); };
}
const cap = s => s[0].toUpperCase() + s.slice(1);
// before acting: recharge, sleep, paralysis, confusion. Returns a step that calls go() if the monster may act, else n().
function canActStep(m, side, go, n) {
  const st = B.st[side], N = cap((side === 'foe' ? foeTag() : '') + nameOf(m));
  if (st.recharge) { st.recharge = false; return say([`${N} must recharge!`], n); }
  const conf = () => {
    if (!st.conf) return go();
    if (--st.conf <= 0) { st.conf = 0; return say([`${N} snapped out of its confusion!`], go); }
    say([`${N} is confused!`], () => {
      if (Math.random() >= 1 / 3) return go();
      const d = Math.max(1, Math.floor(Math.floor(Math.floor(2 * m.lv / 5 + 2) * 40 * statOf(m, 'atk') * STAGE(st.atk) / (statOf(m, 'def') * STAGE(st.def))) / 50) + 2);
      st.charge = null; hpStep(() => { m.hp = Math.max(0, m.hp - d); B.shake = { side, t: .3 }; }, ['It hurt itself in its confusion!'])(n);
    });
  };
  if (m.status === 'slp') {
    if ((m.slp || 0) > 0) { m.slp--; st.charge = null; return say([`${N} is fast asleep.`], n); }
    m.status = null; return say([`${N} woke up!`], conf);
  }
  if (m.status === 'par' && Math.random() < .25) { st.charge = null; return say([`${N} is paralyzed! It can't move!`], n); }
  conf();
}
const isTrapped = side => { const st = B.st[side], m = sideMon(side); if (!m || monTypes(m).includes('Ghost') || abHook(m, 'free_switch')) return false; const o = sideMon(otherSide(side)); if (o && o.hp > 0 && abHook(o, 'shadow_trap')) return true; return !!(st.trapped || st.bind); };
// ---- hazards on entry ----
function hazardStep(side) {
  return n => {
    if (!B || B.over) return n();
    const m = sideMon(side), sc = scOf(side), N = cap((side === 'foe' ? foeTag() : '') + nameOf(m)), steps = [];
    if (!m || m.hp <= 0) return n();
    if (sc.guard) { delete sc.guard; if (Object.keys(HAZ).some(k => sc[k])) return say([`${N} is shielded from the hazards by its fallen teammate!`], n); return n(); } // v0.47 REARGUARD
    const sure = abHook(m, 'sure_footing');
    if (sc.rocks && !sure) steps.push(k => { const d = Math.max(1, Math.floor(maxHp(m) / 8 * effMult('Rock', m))); hpStep(() => { m.hp = Math.max(0, m.hp - d); B.shake = { side, t: .3 }; }, [`Sharp rocks dug into ${N}!`])(k); });
    if (grounded(m)) {
      if (sc.spikes && !sure) steps.push(k => { if (m.hp <= 0) return k(); const d = Math.max(1, Math.floor(maxHp(m) * [0, 1 / 8, 1 / 6, 1 / 4][sc.spikes])); hpStep(() => { m.hp = Math.max(0, m.hp - d); B.shake = { side, t: .3 }; }, [`${N} is hurt by the spikes!`])(k); });
      if (sc.toxic) steps.push(k => { if (m.hp <= 0) return k(); if (monTypes(m).includes('Poison')) { sc.toxic = 0; return say([`${N} absorbed the toxic barbs!`], k); } if (canStatus(m, 'psn')) { const x = setStatus(m, side, 'psn'); return say([`${N} was badly poisoned by the toxic barbs!`].concat(x), k); } k(); });
      if (sc.web) steps.push(k => m.hp > 0 ? stageStep(m, side, 'spe', -1, 'The sticky web')(k) : k());
    }
    seq(steps, n);
  };
}
// ---- end-of-turn field upkeep: weather chip + countdown, screens / mist countdown, binding damage ----
function fieldUpkeep(next) {
  if (!B || B.over) return next();
  const steps = [], w = B.wx;
  if (w) {
    const W = WEATHER[w.kind];
    steps.push(n => { if (w.area) return n(); if (--w.turns <= 0) { B.wx = null; return say([W.end], n); } say([W.up], n); });
    if (W.chip) for (const side of ['me', 'foe']) steps.push(n => { const m = sideMon(side); if (!B.wx || !m || m.hp <= 0 || !W.chip(monTypes(m)) || abHook(m, 'sure_footing')) return n(); hpStep(() => { m.hp = Math.max(0, m.hp - Math.max(1, Math.floor(maxHp(m) / 16))); B.shake = { side, t: .3 }; }, [`${cap((side === 'foe' ? foeTag() : '') + nameOf(m))} is buffeted by the ${W.name.toLowerCase()}!`])(n); });
  }
  for (const side of ['me', 'foe']) {
    const sc = scOf(side), st = B.st[side];
    for (const [k, nm] of [['phys', 'GUARD WALL'], ['spec', 'MIRROR WALL'], ['mist', 'MIST']]) if (sc[k]) steps.push(n => { if (sc[k] && --sc[k] <= 0) { delete sc[k]; return say([`${cap(sideTxt(side))}'s ${nm} wore off!`], n); } n(); });
    steps.push(n => { const m = sideMon(side), b = st.bind; if (!b || !m || m.hp <= 0) return n(); if (--b.turns <= 0) { st.bind = null; return say([`${cap((side === 'foe' ? foeTag() : '') + nameOf(m))} was freed!`], n); } hpStep(() => { m.hp = Math.max(0, m.hp - Math.max(1, Math.floor(maxHp(m) / 8))); B.shake = { side, t: .3 }; }, [`${cap((side === 'foe' ? foeTag() : '') + nameOf(m))} is hurt by the bind!`])(n); });
  }
  seq(steps, next);
}
// ---- status-move effects (non-damaging) ----
function fieldMoveStep(ef, att, aSide, def, dSide) {
  const aN = cap((aSide === 'foe' ? foeTag() : '') + nameOf(att)), dN = cap((dSide === 'foe' ? foeTag() : '') + nameOf(def)), fail = msg('But it failed!');
  switch (ef.kind) {
    case 'weather': return n => { if (wxNow() === ef.weather) return fail(n); B.wx = { kind: ef.weather, turns: WX_TURNS }; say([WEATHER[ef.weather].start], n); };
    case 'screen': return n => { const sc = scOf(aSide), k = ef.screen; if (sc[k]) return fail(n); sc[k] = SCREEN_TURNS; say([k === 'phys' ? `A GUARD WALL shields ${sideTxt(aSide)} from physical moves!` : `A MIRROR WALL shields ${sideTxt(aSide)} from special moves!`], n); };
    case 'mist': return n => { const sc = scOf(aSide); if (sc.mist) return fail(n); sc.mist = MIST_TURNS; say([`${cap(sideTxt(aSide))} is shrouded in MIST!`], n); };
    case 'hazard': return n => { const sc = scOf(dSide), H = HAZ[ef.hazard]; if ((sc[ef.hazard] || 0) >= H.max) return fail(n); sc[ef.hazard] = (sc[ef.hazard] || 0) + 1; say([`${H.set} ${sideTxt(dSide)}!`], n); };
    case 'defog': return n => { for (const s of ['me', 'foe']) for (const k of Object.keys(HAZ)) delete scOf(s)[k]; delete scOf(dSide).phys; delete scOf(dSide).spec; delete scOf(dSide).mist; say(['The wind blew away hazards and barriers!'], () => stageStep(def, dSide, 'eva', -1, aN + "'s gust")(n)); };
    case 'haze': return n => { for (const s of ['me', 'foe']) for (const k of ['atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva', 'crit']) B.st[s][k] = 0; say(['All stat changes were wiped away!'], n); };
    case 'protect': return n => { const st = B.st[aSide], ok = Math.random() < 1 / Math.pow(3, st.protN || 0); st.protN = ok ? (st.protN || 0) + 1 : 0; if (!ok) return fail(n); st.prot = true; say([`${aN} braced itself!`], n); };
    case 'trap': return n => { const st = B.st[dSide]; if (st.trapped || monTypes(def).includes('Ghost')) return fail(n); st.trapped = true; say([`${dN} can't escape now!`], n); };
    case 'phaze': return n => phazeStep(def, dSide, aN)(n);
    case 'burn': case 'paralyze': case 'sleep': return statusStep(def, dSide, KIND_STATUS[ef.kind], 100, true);
    case 'confuse': return confuseStep(def, dSide, 100, true);
    case 'frostbite': return statusStep(def, dSide, 'frb', 100, true);
  }
  return null;
}
// forced switch: trainer/sim battles drag in a random benched monster; in a wild battle the target flees (or your monster is swapped)
function phazeStep(def, dSide, aN) {
  return n => {
    if (!B || B.over || def.hp <= 0) return n();
    const ids = bench(dSide), N = cap((dSide === 'foe' ? foeTag() : '') + nameOf(def));
    if (dSide === 'foe' && !B.trainer) { B.over = true; return say([`${N} fled in fear!`], () => endBattle(true)); }
    if (!ids.length) return say(['But it failed!'], n);
    const i = ids[Math.floor(Math.random() * ids.length)];
    say([`${N} was blown away!`], () => dSide === 'me' ? switchMe(i, n) : switchFoe(i, n, false));
  };
}
// expected value (0-100, same scale as the sim AI's damage scores) of a non-damaging move for AI pickers
function utilScore(att, def, aSide, id) {
  const ef = MOVES[id].effect || {}, dSide = otherSide(aSide), sc = scOf(aSide), osc = scOf(dSide), hpf = att.hp / maxHp(att);
  const stSum = s => ['atk', 'def', 'spa', 'spd', 'spe'].reduce((a, k) => a + Math.max(0, B.st[s][k]), 0);
  const benchN = s => typeof bench === 'function' && B.trainer ? bench(s).length : 0;
  switch (ef.kind) {
    case 'burn': return canStatus(def, 'brn') ? (statOf(def, 'atk') > statOf(def, 'spa') ? 35 : 18) : -30;
    case 'paralyze': return canStatus(def, 'par') ? (effSpe(def, dSide) > effSpe(att, aSide) ? 35 : 20) : -30;
    case 'sleep': return canStatus(def, 'slp') ? 40 : -30;
    case 'poison': case 'frostbite': return canStatus(def, KIND_STATUS[ef.kind]) ? 26 : -30;
    case 'confuse': return B.st[dSide].conf ? -30 : 16;
    case 'weather': return wxNow() === ef.weather ? -40 : 22;
    case 'screen': return sc[ef.screen] ? -40 : hpf > .5 ? 24 : 8;
    case 'mist': return sc.mist ? -40 : 6;
    case 'hazard': return (osc[ef.hazard] || 0) >= HAZ[ef.hazard].max ? -40 : 14 + benchN(dSide) * 5 - (osc[ef.hazard] || 0) * 6;
    case 'defog': return Object.keys(HAZ).some(k => sc[k]) || osc.phys || osc.spec ? 30 : -20;
    case 'haze': return stSum(dSide) - stSum(aSide) >= 2 ? 45 : -30;
    case 'phaze': return stSum(dSide) >= 2 && benchN(dSide) ? 40 : (!B.trainer && aSide === 'foe') ? -60 : 4;
    case 'protect': return (B.st[aSide].protN || 0) ? -40 : 6 + (def.status === 'psn' || def.status === 'brn' || def.status === 'frb' || B.st[dSide].bind ? 12 : 0);
    case 'trap': return B.st[dSide].trapped ? -40 : 8;
  }
  return 2;
}
const chOf = (att, c) => Math.min(100, (c == null ? 100 : c) * (att && abHook(att, 'double_effect') ? 2 : 1)); // v0.47 LUCKY STAR
const multiHits = (ef, att) => ef.hits ? ef.hits : att && abHook(att, 'max_hits') ? 5 : [2, 2, 3, 3, 3, 4, 5][Math.floor(Math.random() * 7)] ; // 2-5: 2/7 two, 3/7 three, 1/7 four, 1/7 five
const avgHits = ef => ef && ef.kind === 'multi' ? (ef.hits || 22 / 7) : 1;
function useMove(att, def0, aSide, mvId0) {
  const dSide = aSide === 'me' ? 'foe' : 'me';
  return next => {
    if (!B || B.over || att.hp <= 0 || sideMon(aSide) !== att) return next();
    const S = B.st[aSide], aName = (aSide === 'foe' ? foeTag() : '') + nameOf(att);
    if (!B.acted) B.acted = {}; B.acted[aSide] = true;
    if (S.flinch) { S.flinch = false; S.charge = null; S.recharge = false; return say([`${aName[0].toUpperCase() + aName.slice(1)} flinched and couldn't move!`], next); } // v0.26.13
    // v0.43: recharge / sleep / paralysis / confusion may stop the move; a charged two-turn move fires whatever was picked
    canActStep(att, aSide, () => { const rel = S.charge && MOVES[S.charge] ? S.charge : null; S.charge = null; S.vanish = false; const id = rel || mvId0; if (!id || !MOVES[id]) return next(); useMoveNow(att, aSide, dSide, id, !!rel, next); }, next);
  };
}
function useMoveNow(att, aSide, dSide, mvId, released, next) {
  const mv = MOVES[mvId], S = B.st[aSide];
  {
    const def = sideMon(dSide), aName = (aSide === 'foe' ? foeTag() : '') + nameOf(att), dName = (dSide === 'foe' ? foeTag().toLowerCase() : '') + nameOf(def);
    discoverMove(mvId); S.moved = true;
    if (!mv.effect || mv.effect.kind !== 'protect') S.protN = 0;
    if (heldHook(att, 'choice') && !B.st[aSide].lock) B.st[aSide].lock = mvId;
    const steps = [msg(`${aName} used ${mv.name}!`)];
    if (mv.effect && mv.effect.kind === 'charge' && !released && !(mv.effect.sun && wxNow() === 'sun')) { S.charge = mvId; S.vanish = !!mv.effect.vanish; steps.push(msg(`${aName[0].toUpperCase() + aName.slice(1)} ${S.vanish ? 'slipped beyond the veil!' : 'is gathering power!'}`)); return seq(steps, next); }
    const selfMv = mv.effect && ['raise_self', 'heal', 'baton', 'protect', 'weather', 'screen', 'mist', 'haze', 'hazard'].includes(mv.effect.kind);
    if (def.hp <= 0 && !(selfMv && mv.category === 'status')) { steps.push(msg('But it failed!')); return seq(steps, next); } // the target already fainted this turn (recoil, confusion, hazards); only own-side status moves still work
    if (!selfMv && B.st[dSide].vanish && B.st[dSide].charge) { steps.push(msg(`${dName[0].toUpperCase() + dName.slice(1)} is out of reach!`)); return seq(steps, next); } // v0.45: two-turn vanish (CROSSING OVER)
    if (!selfMv && B.st[dSide].prot) { steps.push(msg(`${dName[0].toUpperCase() + dName.slice(1)} protected itself!`)); return seq(steps, next); }
    if (!selfMv && !abHook(att, 'sure_hit') && Math.random() * 100 >= mv.accuracy * (mv.category === 'physical' && abHook(att, 'hustle') ? .8 : 1) * ACC_STAGE(Math.max(-6, Math.min(6, (abHook(def, 'unaware') ? 0 : B.st[aSide].acc) - (abHook(att, 'unaware') ? 0 : B.st[dSide].eva))))) { steps.push(msg('But it missed!')); return seq(steps, next); }
    const ef = mv.effect;
    if (!selfMv && !abHook(att, 'sure_hit') && Math.random() < evadeChance(def, dSide, att, aSide)) { steps.push(msg(`${dName[0].toUpperCase() + dName.slice(1)} dodged the attack!`)); return seq(steps, next); }
    if (mv.category === 'status') {
      steps.push(moveFx(mv, aSide, dSide));
      if (ef.kind === 'lower_foe') {
        const mh = abHook(def, 'bounce_drops'); // v0.47 MIRROR HIDE
        if (mh && !scOf(dSide).mist) steps.push(msg(`${cap(dName)}'s ${mh._n} bounced it back!`), stageStep(att, aSide, ef.stat, -ef.stages, null, { fromFoe: true }));
        else steps.push(stageStep(def, dSide, ef.stat, -ef.stages, null, { fromFoe: true }));
      } else if (ef.kind === 'raise_self') {
        steps.push(stageStep(att, aSide, ef.stat, ef.stages));
      } else if (ef.kind === 'baton') {
        steps.push(batonStep(att, aSide));
      } else if (ef.kind === 'poison') {
        if (def.status || statusImmune(def, 'psn')) steps.push(msg(`It doesn't affect ${dName}...`));
        else { const x = setStatus(def, dSide, 'psn'); steps.push(msg(`${dName[0].toUpperCase() + dName.slice(1)} was badly poisoned!`, ...x)); }
      } else if (ef.kind === 'frostbite') { // v0.41 status frostbite moves (DEEP CHILL)
        if (!canStatus(def, 'frb')) steps.push(msg(`It doesn't affect ${dName}...`));
        else { const x = setStatus(def, dSide, 'frb'); steps.push(msg(`${dName[0].toUpperCase() + dName.slice(1)} got frostbite!`, ...x)); }
      } else if (ef.kind === 'heal') {
        const mx = maxHp(att); if (att.hp >= mx) steps.push(msg('Its HP is already full!'));
        else steps.push(hpStep(() => { att.hp = Math.min(mx, att.hp + Math.ceil(mx * ef.fraction)); sfx.heal(); }, [`${aName} restored HP!`]));
      } else { const f = fieldMoveStep(ef, att, aSide, def, dSide); if (f) steps.push(f); }
      return seq(steps, next);
    }
    // damage
    { const q = absorbs(def, mv.type); if (q) { const mx = maxHp(def), D = dName[0].toUpperCase() + dName.slice(1); steps.push(def.hp < mx ? hpStep(() => { def.hp = Math.min(mx, def.hp + Math.floor(mx / 4)); sfx.heal(); }, [`${D}'s ${q._n} soaked it up and restored HP!`]) : msg(`${D}'s ${q._n} made it immune!`)); return seq(steps, next); } }
    const dc = calcDamage(att, def, aSide, mvId), eff = dc.eff;
    const crit = eff !== 0 && Math.random() < CRIT_RATE[Math.min(3, B.st[aSide].crit + (ef && ef.kind === 'high_crit' ? 1 : 0) + ((abHook(att, 'crit_up') || {}).stages || 0))];
    let dmg = eff === 0 ? 0 : Math.floor(dc.roll(85 + Math.floor(Math.random() * 16)) * (crit ? 1.5 : 1)); // one of 16 rolls, 85%..100%; crit x1.5
    const veil = dmg > 0 && !B.st[dSide].veilUsed && abHook(def, 'veil_entry'); if (veil) { B.st[dSide].veilUsed = true; dmg = Math.max(1, Math.floor(dmg / 2)); } // v0.45: first hit after coming in is halved
    const fg = dmg > 0 && def.hp >= maxHp(def) && abHook(def, 'full_guard'); if (fg) dmg = Math.max(1, Math.floor(dmg / 2)); // v0.47 FULL GUARD
    const dq = dmg > 0 && abHook(def, 'decoy'), decoy = dq && !(B.decoyed || (B.decoyed = new Set())).has(def); if (decoy) { B.decoyed.add(def); dmg = 0; } // v0.47 DECOY: first hit each battle
    if (crit && dmg && screenUp(dSide, mv.category)) dmg = Math.floor(dmg * 2); // crits ignore GUARD / MIRROR WALL
    const endure = dmg >= def.hp && def.hp >= maxHp(def) && def.hp > 1 ? (abHook(def, 'endure_full') ? abName(def, 'endure_full') : heldHook(def, 'survive') ? ITEMS[def.item].name : null) : null;
    const sash = endure; if (sash) { dmg = def.hp - 1; if (!abHook(def, 'endure_full')) consumeHeld(def); }
    const extra = []; if (ef && ef.kind === 'multi' && eff !== 0 && !decoy) { const h = multiHits(ef, att); for (let i = 1; i < h; i++) extra.push(Math.floor(dc.roll(85 + Math.floor(Math.random() * 16)) * (Math.random() < CRIT_RATE[Math.min(3, B.st[aSide].crit)] ? 1.5 : 1))); }
    let hitsDone = 1;
    if (veil) steps.push(msg(`${dName[0].toUpperCase() + dName.slice(1)}'s ${abName(def, 'veil_entry')} softened the blow!`));
    if (fg) steps.push(msg(`${cap(dName)}'s ${fg._n} softened the blow!`));
    if (decoy) steps.push(msg(`${cap(dName)}'s ${dq._n} took the hit instead!`));
    if (eff !== 0) steps.push(moveFx(mv, aSide, dSide));
    steps.push(hpStep(() => { def.hp = Math.max(0, def.hp - dmg); if (dmg) { B.shake = { side: dSide, t: .4 }; sfx.hit(); } }));
    for (const x of extra) steps.push(n => def.hp > 0 && att.hp > 0 ? hpStep(() => { const d = Math.min(def.hp, x); def.hp -= d; dmg += d; hitsDone++; B.shake = { side: dSide, t: .4 }; sfx.hit(); })(n) : n());
    if (extra.length) steps.push(n => say([`Hit ${hitsDone} time${hitsDone > 1 ? 's' : ''}!`], n));
    if (crit) steps.push(msg('A critical hit!'));
    if (sash) steps.push(msg(`${dName[0].toUpperCase() + dName.slice(1)} hung on using its ${sash}!`));
    if (eff === 0) steps.push(msg(`It doesn't affect ${dName}...`));
    else if (eff > 1) steps.push(msg("It's super effective!"));
    else if (eff < 1) steps.push(msg("It's not very effective..."));
    if (ef && ef.kind === 'flinch' && dmg > 0) steps.push(n => { if (def.hp > 0 && !(B.acted || {})[dSide] && !abHook(def, 'no_confuse') && Math.random() * 100 < chOf(att, ef.chance)) B.st[dSide].flinch = true; n(); }); // only if the user moved first
    if (ef && KIND_STATUS[ef.kind] && eff !== 0) steps.push(n => def.hp > 0 ? statusStep(def, dSide, KIND_STATUS[ef.kind], chOf(att, ef.chance), false)(n) : n());
    if (ef && ef.kind === 'confuse' && eff !== 0) steps.push(n => def.hp > 0 ? confuseStep(def, dSide, chOf(att, ef.chance), false)(n) : n());
    if (ef && ef.kind === 'bind' && dmg > 0) steps.push(n => { const st = B.st[dSide]; if (def.hp > 0 && !st.bind && !monTypes(def).includes('Ghost')) { st.bind = { turns: 4 + (Math.random() < .5 ? 1 : 0) }; say([`${dName[0].toUpperCase() + dName.slice(1)} was caught in a bind!`], n); } else n(); });
    if (ef && ef.kind === 'recharge' && eff !== 0 && !abHook(att, 'steady')) steps.push(n => { S.recharge = true; n(); }); // v0.47 STEADY HANDS: no rest
    if (ef && ef.kind === 'spin' && dmg > 0) steps.push(n => { const sc = scOf(aSide); let had = false; for (const k of Object.keys(HAZ)) if (sc[k]) { delete sc[k]; had = true; } if (S.bind || S.trapped) { S.bind = null; S.trapped = false; had = true; } if (att.hp > 0 && had) say([`${aName} cleared the way!`], n); else n(); });
    // secondary effects of damaging moves (v0.18)
    if (ef && dmg > 0 && ef.kind === 'drain') steps.push(n => { const h = Math.min(maxHp(att) - att.hp, Math.max(1, Math.floor(dmg * ef.fraction))); if (att.hp > 0 && h > 0) hpStep(() => { att.hp += h; sfx.heal(); }, [`${aName} drained some HP!`])(n); else n(); });
    if (ef && dmg > 0 && ef.kind === 'recoil') steps.push(n => { if (att.hp > 0) hpStep(() => { att.hp = Math.max(0, att.hp - Math.max(1, Math.floor(dmg * ef.fraction))); B.shake = { side: aSide, t: .3 }; }, [`${aName} is hit with recoil!`])(n); else n(); });
    if (ef && eff !== 0 && ef.kind === 'lower_foe') steps.push(n => def.hp > 0 && Math.random() * 100 < chOf(att, ef.chance) ? stageStep(def, dSide, ef.stat, -ef.stages, null, { fromFoe: true, quiet: true })(n) : n());
    if (ef && eff !== 0 && (ef.kind === 'raise_self' || ef.kind === 'lower_self')) steps.push(n => att.hp > 0 && Math.random() * 100 < (ef.kind === 'raise_self' ? chOf(att, ef.chance) : (ef.chance == null ? 100 : ef.chance)) ? stageStep(att, aSide, ef.stat, ef.kind === 'raise_self' ? ef.stages : -ef.stages)(n) : n());
    { const q = abHook(def, 'hit_raise', q => !q.category || q.category === mv.category); if (q && dmg > 0) steps.push(n => def.hp > 0 ? stageStep(def, dSide, q.stat, 1, `${dName[0].toUpperCase() + dName.slice(1)}'s ${q._n}`)(n) : n()); }
    if (mv.category === 'physical') {
      steps.push(n => { const q = abHook(def, 'contact_lower'); if (q && att.hp > 0 && def.hp >= 0 && Math.random() * 100 < q.chance) stageStep(att, aSide, q.stat, -1, `${dName[0].toUpperCase() + dName.slice(1)}'s ${q._n}`, { fromFoe: true })(n); else n(); });
      steps.push(n => { const q = abHook(def, 'contact_status'); if (q && dmg > 0 && att.hp > 0 && canStatus(att, q.status) && Math.random() * 100 < q.chance) { const x = setStatus(att, aSide, q.status); say([`${cap(dName)}'s ${q._n}!`, `${cap(aName)} ${STATUS_MSG[q.status]}`].concat(x), n); } else n(); }); // v0.47 STATIC / EMBER SKIN, DROWSY SPORES
      steps.push(n => { const q = abHook(def, 'contact_spikes'), sc = scOf(aSide); if (q && dmg > 0 && (sc.spikes || 0) < 3) { sc.spikes = (sc.spikes || 0) + 1; say([`${cap(dName)}'s ${q._n} scattered spikes around ${sideTxt(aSide)}!`], n); } else n(); }); // v0.47 SCATTERSHOT
      steps.push(n => { const q = abHook(def, 'contact_recoil'); if (q && att.hp > 0) hpStep(() => { att.hp = Math.max(0, att.hp - Math.max(1, Math.floor(maxHp(att) * q.fraction))); B.shake = { side: aSide, t: .3 }; }, [`${aName} was hurt by ${dName}'s ${q._n}!`])(n); else n(); });
      steps.push(n => { const q = abHook(def, 'contact_poison'); if (q && att.hp > 0 && !att.status && !statusImmune(att, 'psn') && Math.random() * 100 < q.chance) { const x = setStatus(att, aSide, 'psn'); say([`${dName}'s ${q._n} badly poisoned ${aName}!`].concat(x), n); } else n(); });
    }
    steps.push(n => { const q = abHook(att, 'ko_heal'); if (q && dmg > 0 && def.hp <= 0 && att.hp > 0 && att.hp < maxHp(att)) hpStep(() => { att.hp = Math.min(maxHp(att), att.hp + Math.max(1, Math.floor(maxHp(att) * q.fraction))); sfx.heal(); }, [`${aName}'s ${q._n} restored its HP!`])(n); else n(); });
    steps.push(n => { const q = abHook(att, 'ko_raise'); if (q && dmg > 0 && def.hp <= 0 && att.hp > 0) stageStep(att, aSide, q.stat, 1, `${aName}'s ${q._n}`)(n); else n(); });
    steps.push(n => { const q = abHook(def, 'faint_strike'); if (q && dmg > 0 && def.hp <= 0 && att.hp > 0) hpStep(() => { att.hp = Math.max(0, att.hp - Math.max(1, Math.floor(maxHp(att) / 4))); B.shake = { side: aSide, t: .3 }; }, [`${cap(dName)}'s ${q._n} struck back at ${aName}!`])(n); else n(); }); // v0.47 LAST WORD
    steps.push(berryStep(def, dSide), berryStep(att, aSide));
    if (ef && (ef.kind === 'pivot' || (ef.kind === 'charge' && ef.pivot))) steps.push(pivotStep(att, aSide));
    else if (mv.category === 'physical' && dmg > 0 && abHook(att, 'contact_pivot')) steps.push(hitRunStep(att, aSide)); // v0.47 HIT AND RUN
    seq(steps, next);
  }
}
// Damage formula, shared by attacks and the move info panel.
// base = floor(floor(floor(2L/5+2) * Pow * A/D) / 50) + 2, then STAB, type, ability multipliers;
// final = max(1, floor(base * r/100)) for a random r in 85..100 (16 rolls). Immune = 0.
function calcDamage(att, def, aSide, mvId) {
  const dSide = aSide === 'me' ? 'foe' : 'me', mv = MOVES[mvId];
  if (mv.category === 'status') return null;
  const [ak, dk] = mv.category === 'physical' ? ['atk', 'def'] : ['spa', 'spd'];
  const w = wxNow(), wxDef = (w === 'sand' && dk === 'spd' && monTypes(def).includes('Rock')) || (w === 'snow' && dk === 'def' && monTypes(def).includes('Ice')) ? 1.5 : 1;
  const A = statOf(att, ak) * abStat(att, ak) * STAGE(abHook(def, 'unaware') ? 0 : B.st[aSide][ak]), D = statOf(def, dk) * abStat(def, dk) * STAGE(abHook(att, 'unaware') ? 0 : B.st[dSide][dk]) * wxDef; // v0.47 BLIND EYE ignores the other side's stages
  const mods = powerMods(att, def, mvId), eff = absorbs(def, mv.type) ? 0 : effMult(mv.type, def);
  let base = Math.floor(Math.floor(Math.floor(2 * att.lv / 5 + 2) * mv.power * A / D) / 50) + 2;
  base *= mods.mult * eff; const se = eff > 1 && abHook(def, 'se_reduce'); if (se) { base *= se.mult; mods.list.push('foe ' + se._n); }
  const roll = r => eff === 0 ? 0 : Math.max(1, Math.floor(base * r / 100));
  return { eff, roll, min: roll(85), max: roll(100), mods };
}
// multipliers other than type: STAB and abilities (attacker's and defender's)
function powerMods(att, def, mvId) {
  const mv = MOVES[mvId], list = []; let mult = 1, p;
  const add = (m, why) => { mult *= m; list.push(why); };
  if (monTypes(att).includes(mv.type)) { const q = abHook(att, 'stab_boost'); add(q ? q.mult : 1.5, q ? `STAB (${q._n})` : 'STAB'); }
  for (const id of abilsOf(att)) { const a = ABIL[id], q = a.params || {};
    if (a.hook === 'low_hp_boost' && q.type === mv.type && att.hp <= maxHp(att) / 3) add(q.mult, a.name);
    else if (a.hook === 'type_boost' && q.type === mv.type) add(q.mult, a.name);
    else if (a.hook === 'night_boost' && isNight()) add(q.mult, a.name);
    else if (a.hook === 'day_boost' && !isNight()) add(q.mult, a.name);
    else if (a.hook === 'status_hit_boost' && def.status) add(q.mult, a.name);
    else if (a.hook === 'full_hp_boost' && def.hp >= maxHp(def)) add(q.mult, a.name);
    else if (a.hook === 'nve_boost' && effMult(mv.type, def) < 1 && effMult(mv.type, def) > 0) add(q.mult, a.name)
    else if (a.hook === 'hustle' && mv.category === 'physical') add(q.mult, a.name); }
  if (att.status === 'frb' && mv.category === 'special') add(.5, 'FROSTBITE');
  if (att.status === 'brn' && mv.category === 'physical' && !abHook(att, 'guts')) add(.5, 'BURN');
  { const w = wxNow(); if (w === 'rain' || w === 'sun') { const up = w === 'rain' ? 'Water' : 'Fire', dn = w === 'rain' ? 'Fire' : 'Water'; if (mv.type === up) add(1.5, WEATHER[w].name); else if (mv.type === dn) add(.5, WEATHER[w].name); } }
  if ((p = heldHook(att, 'type_boost')) && p.type === mv.type) add(p.mult, ITEMS[att.item].name);
  if ((p = heldHook(att, 'choice')) && p.category === mv.category) add(p.mult, ITEMS[att.item].name);
  const atkMult = mult;
  if (B && mv.category !== 'status' && screenUp(monSide(def), mv.category)) { mult *= .5; list.push(mv.category === 'physical' ? 'foe GUARD WALL' : 'foe MIRROR WALL'); }
  for (const id of abilsOf(def)) { const a = ABIL[id], q = a.params || {};
    if ((a.hook === 'damage_taken_mult' && (q.category || 'physical') === mv.category) || (a.hook === 'resist_type' && q.types.includes(mv.type))) { mult *= q.mult; list.push('foe ' + a.name); } }
  return { mult, atkMult, list };
}
// Speed: turn order and evasion. Evasion = 10% x (defender Spe / attacker Spe - 1), capped at 10%:
// 0% at equal speed, 5% at 1.5x, 10% at 2x or faster.
const effSpe = (m, side) => statOf(m, 'spe') * abStat(m, 'spe') * STAGE(B.st[side].spe) * (m.status === 'par' && !abHook(m, 'guts') ? .5 : 1);
const screenUp = (side, cat) => !!(B && B.sc && B.sc[side] && B.sc[side][cat === 'physical' ? 'phys' : 'spec']);
const monSide = m => B && (m === B.foe || (B.trainer && B.trainer.team.includes(m))) ? 'foe' : 'me';
function evadeChance(def, dSide, att, aSide) { return Math.max(0, Math.min(.1, (effSpe(def, dSide) / effSpe(att, aSide) - 1) * .1)); }
function foeMove() {
  if (B.st.foe.charge) return B.st.foe.charge; if (B.st.foe.recharge) return B.foe.moves[0].id;
  const lk = lockedMove(B.foe, 'foe'); if (lk) return lk;
  const ms = B.foe.moves;
  const strat = B.trainer && B.trainer.def.strategy;
  if (!B.trainer || Math.random() < (strat ? .1 : .25)) return ms[Math.floor(Math.random() * ms.length)].id;
  if (strat) { const sm = strategyMove(strat); if (sm) return sm; }
  // trainer AI: usually picks the move with the best expected damage (avg roll x accuracy); takes a KO when it sees one
  let best = null, bestV = -1; const me = lead();
  for (const mv of ms) {
    const dc = calcDamage(B.foe, me, 'foe', mv.id), M = MOVES[mv.id];
    let v = dc ? (dc.min + dc.max) / 2 * M.accuracy / 100 * avgHits(M.effect) * (M.effect && M.effect.kind === 'recharge' ? .6 : M.effect && M.effect.kind === 'charge' ? .5 : 1) : (M.effect && M.effect.kind === 'heal' ? (B.foe.hp < maxHp(B.foe) / 2 ? 15 : 2) : Math.max(0, utilScore(B.foe, me, 'foe', mv.id)) / 100 * me.hp);
    if (dc && koChance(dc, me.hp, me) >= 1) v += 100;
    if (v > bestV) { bestV = v; best = mv.id; }
  }
  return best;
}
// Gym leader strategies (v0.21): a plan beyond type. Takes a sure KO first; else heals when low,
// sets up target stat stages while healthy, then falls back to the best hit (the grind).
function strategyMove(st) {
  const f = B.foe, me = lead(), ms = f.moves.map(x => x.id), hpf = f.hp / maxHp(f), S = B.st.foe, ef = id => MOVES[id].effect || {};
  if (st.priority && effSpe(me, 'me') > effSpe(f, 'foe')) for (const id of ms) { const dc = ef(id).kind === 'priority' && calcDamage(f, me, 'foe', id); if (dc && koChance(dc, me.hp, me) >= 1) return id; }
  for (const id of ms) { const dc = calcDamage(f, me, 'foe', id); if (dc && koChance(dc, me.hp, me) >= 1) return null; }
  if (st.heal && hpf < st.heal && (S.heals || 0) < 3) { const h = ms.find(id => MOVES[id].category === 'status' && ef(id).kind === 'heal'); if (h) { S.heals = (S.heals || 0) + 1; return h; } }
  if (st.debuff && hpf >= .5) for (const [stat, goal] of Object.entries(st.debuff)) if (B.st.me[stat] > goal) { const u = ms.find(id => MOVES[id].category === 'status' && ef(id).kind === 'lower_foe' && ef(id).stat === stat); if (u) return u; } // v0.46 trickster
  if (st.setup && hpf >= .5 && !heldHook(f, 'choice')) for (const [stat, goal] of Object.entries(st.setup)) if (S[stat] < goal) { const u = ms.find(id => MOVES[id].category === 'status' && ef(id).kind === 'raise_self' && ef(id).stat === stat) || ms.find(id => ef(id).kind === 'raise_self' && ef(id).stat === stat && (ef(id).chance || 100) >= 100 && calcDamage(f, me, 'foe', id)); if (u) return u; }
  if (st.relay && st.setup && !f.relayed && Object.entries(st.setup).every(([k, v]) => S[k] >= v) && bench('foe').length) { const h = ms.find(id => ef(id).kind === 'baton'); if (h) { f.relayed = true; return h; } }
  if (st.status && !me.status) for (const kind of [].concat(st.status)) { const p = ms.find(id => MOVES[id].category === 'status' && ef(id).kind === kind); if (p) return p; }
  const mine = scOf('me'), own = scOf('foe');
  if (st.hazard && hpf >= .5) { const h = ms.find(id => ef(id).kind === 'hazard' && (mine[ef(id).hazard] || 0) < (ef(id).hazard === 'spikes' ? 2 : 1)); if (h) return h; }
  if (st.phaze && bench('me').length && B.phazedAt !== B.turn - 1) { const up = ['atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva'].reduce((a, k) => a + B.st.me[k], 0);
    if (up >= 2 || (Object.keys(HAZ).filter(k => mine[k]).length >= 2 && Math.random() < .4)) { const p = ms.find(id => ef(id).kind === 'phaze'); if (p) { B.phazedAt = B.turn; return p; } } }
  if (st.weather && wxNow() !== st.weather) { const w = ms.find(id => ef(id).kind === 'weather' && ef(id).weather === st.weather); if (w) return w; }
  if (st.screen) { const s = ms.find(id => ef(id).kind === 'screen' && !own[ef(id).screen]); if (s) return s; }
  return null;
}
// Turn order (v0.13): voluntary switches, items and run attempts resolve first, before any move,
// whatever the speed or priority. Then moves go by priority, then speed. A pivot move switches mid-turn.
function battleTurn(action) {
  B.mode = 'msg'; B.turn = (B.turn || 0) + 1;
  const me = lead(), foe = B.foe, top = [], moves = [];
  const fsw = foeSwitchChoice();
  let foeAct = null, fmId = null;
  if (fsw < 0) { fmId = foeMove(); foeAct = useMove(foe, me, 'foe', fmId); }
  if (action.pre) top.push(n => action.pre(n));
  if (fsw >= 0) top.push(n => { if (B.over) return; switchFoe(fsw, n, true); });
  if (action.move || action.forced) {
    const mm = action.forced ? null : me.moves[action.move - 1]; if (mm) { mm.pp--; if (mm.pp > 0 && abHook(foe, 'pressure')) mm.pp--; } // v0.47 PRESSURE
    const myId = mm ? mm.id : B.st.me.charge || null, mine = useMove(me, foe, 'me', myId);
    if (!foeAct) moves.push(mine);
    else {
      const ps = prioOf(myId, me, 'me') - prioOf(fmId, foe, 'foe'), sa = effSpe(me, 'me'), sb = effSpe(foe, 'foe');
      const meFirst = ps ? ps > 0 : sa !== sb ? sa > sb : Math.random() < .5;
      moves.push(...(meFirst ? [mine, foeAct] : [foeAct, mine]));
    }
  } else if (foeAct) moves.push(n => { if (B.over) return; foeAct(n); });
  seq([...top, ...moves, n => { if (B.over) return; endOfTurn(n); }], () => { if (B && !B.over) checkFaint(); });
}
// ---------- switching ----------
const bench = side => side === 'me' ? team.map((m, i) => i).filter(i => i > 0 && team[i].hp > 0) : B.trainer ? B.trainer.team.map((m, i) => i).filter(i => i !== B.trainer.i && B.trainer.team[i].hp > 0) : [];
function passMend(old, m) { // v0.45 SAFE PASSAGE: the incoming teammate is cured, or else heals 1/8
  const q = abHook(old, 'pass_mend'); if (!q || !m || m.hp <= 0) return [];
  if (m.status) { m.status = null; m.slp = 0; return [`${nameOf(old)}'s ${q._n} cured ${nameOf(m)}!`]; }
  if (m.hp < maxHp(m)) { m.hp = Math.min(maxHp(m), m.hp + Math.max(1, Math.floor(maxHp(m) * q.fraction))); return [`${nameOf(old)}'s ${q._n} restored ${nameOf(m)}'s HP!`]; }
  return [];
}
function switchMe(i, then, outMsg) {
  const old = team[0]; switchHeal(team[0]); B.st.foe.trapped = false; B.st.foe.bind = null; const m = team.splice(i, 1)[0]; team.unshift(m); B.part.add(m); B.st.me = freshStages(); B.dispMe = m.hp; B.gone.me = false; B.bar.me = {};
  say((outMsg ? [outMsg] : []).concat([`Go, ${nameOf(m)}!`], passMend(old, m)), () => { B.dispMe = m.hp; entryStep('me', then); });
}
function switchFoe(i, then, withdraw) {
  const tr = B.trainer, old = B.foe, nx = tr.team[i]; tr.i = i;
  switchHeal(old); B.st.me.trapped = false; B.st.me.bind = null; B.foe = nx; B.st.foe = freshStages(); B.st.foe.since = B.turn || 0; B.gone.foe = false; B.dispFoe = nx.hp; B.bar.foe = {}; B.part = new Set([lead()]);
  say((withdraw && old.hp > 0 ? [`${trName(tr.def)} withdrew ${nameOf(old)}!`] : []).concat([`${trName(tr.def)} sent out ${nameOf(nx)}!`], B.practice ? [] : discover(nx.id), passMend(old, nx)), () => { B.dispFoe = nx.hp; entryStep('foe', then); });
}
// forced pick from the team screen (after a faint or a pivot move); can't be cancelled
function pickSwitch(title, onPick, onCancel) { menu = null; teamView = { sel: Math.max(1, team.findIndex((m, i) => i > 0 && m.hp > 0)), inBattle: true, forced: !onCancel, title, onPick, onCancel }; }
// HAND OFF (baton, v0.21): switch out; the incoming teammate keeps every stat stage (not the poison counter)
function batonStep(att, side) {
  return n => {
    if (!B || B.over || att.hp <= 0 || sideMon(side) !== att) return n();
    if (!bench(side).length) return say(['But there was no one to tag in!'], n);
    const keep = {}; for (const k of ['atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva', 'crit']) keep[k] = B.st[side][k];
    const after = () => { Object.assign(B.st[side], keep); say([`${nameOf(sideMon(side))} took over the stat changes!`], n); };
    if (side === 'me') return pickSwitch(`Tag ${nameOf(att)} out for?`, i => switchMe(i, after, `${nameOf(att)} tagged out!`));
    switchFoe(aiPick(), after, true);
  };
}
// v0.47 HIT AND RUN: after a contact hit the user may swap out. You choose (B stays in); trainers swap when the matchup is bad.
function hitRunStep(att, side) {
  return n => {
    if (!B || B.over || att.hp <= 0 || sideMon(side) !== att || !bench(side).length) return n();
    const q = abHook(att, 'contact_pivot');
    if (side === 'me') return pickSwitch(`${q._n}: swap ${nameOf(att)} out?`, i => switchMe(i, n, `${nameOf(att)} hit and ran!`), n);
    if (!B.trainer || matchup(att) >= 0) return n();
    switchFoe(aiPick(), n, true);
  };
}
function pivotStep(att, side) {
  return n => {
    if (!B || B.over || att.hp <= 0 || sideMon(side) !== att || !bench(side).length) return n();
    if (side === 'me') return pickSwitch(`Swap ${nameOf(att)} for?`, i => switchMe(i, n, `${nameOf(att)} came back!`));
    switchFoe(aiPick(), n, true);
  };
}
// trainer AI: how well a trainer monster m matches up against your lead (expected damage dealt minus taken, as HP fractions)
function bestHit(att, def, aSide) { let b = 0; for (const mv of att.moves) { const dc = calcDamage(att, def, aSide, mv.id); if (dc) b = Math.max(b, (dc.min + dc.max) / 2 * MOVES[mv.id].accuracy / 100); } return b; }
function matchup(m) { const me = lead(); return bestHit(m, me, 'foe') / Math.max(1, me.hp) - bestHit(me, m, 'me') / Math.max(1, m.hp); }
function aiPick() { const ids = bench('foe'); if (Math.random() < .25) return ids[0]; return ids.reduce((a, b) => matchup(B.trainer.team[b]) > matchup(B.trainer.team[a]) ? b : a); }
// voluntary trainer switch: only smart picks, not two turns running, and only for a much better matchup
function foeSwitchChoice() {
  if (!B.trainer || (B.trainer.def.strategy || {}).noSwitch || Math.random() < .25 || isTrapped('foe') || B.st.foe.charge || B.st.foe.recharge) return -1;
  const ids = bench('foe'); if (!ids.length || (B.st.foe.since != null && (B.turn || 0) - B.st.foe.since < 2)) return -1;
  const cur = matchup(B.foe), best = aiPick();
  return matchup(B.trainer.team[best]) > cur + .5 && cur < 0 ? best : -1;
}
// End-of-turn status damage. Bad poison: n/16 max HP, n = 1, 2, 3... (cap 15), reset on switch-out.
// Frostbite: 1/16 max HP. tick=true advances the poison counter (the real tick); otherwise it is a preview.
function residual(m, side, tick) {
  if (m.status === 'frb' || m.status === 'brn') return Math.max(1, Math.floor(maxHp(m) / 16));
  if (m.status !== 'psn') return 0;
  const st = B.st[side], n = Math.min(15, (st.tox || 0) + 1); if (tick) st.tox = n;
  return Math.max(1, Math.floor(maxHp(m) * n / 16));
}
function endOfTurn(next) {
  if (B.over) return;
  B.acted = {}; B.st.me.flinch = B.st.foe.flinch = false; B.st.me.prot = B.st.foe.prot = false;
  const steps = [];
  for (const [m, side] of [[lead(), 'me'], [B.foe, 'foe']]) {
    const nm = (side === 'foe' ? foeTag() : '') + nameOf(m);
    steps.push(n => { const q = abHook(m, 'poison_heal'); if (!q || m.hp <= 0 || m.status !== 'psn') return n(); if (m.hp >= maxHp(m)) return n(); hpStep(() => { m.hp = Math.min(maxHp(m), m.hp + Math.max(1, Math.floor(maxHp(m) / 8))); }, [`${nm}'s ${q._n} turned the poison into HP!`])(n); }); // v0.47 TOXIC FEAST
    steps.push(n => { if (m.hp > 0 && m.status === 'psn' && !abHook(m, 'poison_heal')) hpStep(() => { m.hp = Math.max(0, m.hp - residual(m, side, true)); B.shake = { side, t: .3 }; }, [`${nm} is hurt by poison!`])(n); else n(); });
    steps.push(n => { if (m.hp > 0 && m.status === 'brn') hpStep(() => { m.hp = Math.max(0, m.hp - residual(m, side)); B.shake = { side, t: .3 }; }, [`${nm} is hurt by its burn!`])(n); else n(); });
    steps.push(n => { if (m.hp > 0 && m.status === 'frb') hpStep(() => { m.hp = Math.max(0, m.hp - residual(m, side)); B.shake = { side, t: .3 }; }, [`${nm} is hurt by frostbite!`])(n); else n(); });
    steps.push(n => { const q = abHook(m, 'regen'); if (q && m.hp > 0 && m.hp < maxHp(m)) hpStep(() => { m.hp = Math.min(maxHp(m), m.hp + Math.max(1, Math.floor(maxHp(m) * q.fraction))); }, [`${nm}'s ${q._n} restored a little HP.`])(n); else n(); });
    steps.push(n => { const q = heldHook(m, 'regen'); if (q && m.hp > 0 && m.hp < maxHp(m)) hpStep(() => { m.hp = Math.min(maxHp(m), m.hp + Math.max(1, Math.floor(maxHp(m) * q.fraction))); }, [`${nm} restored a little HP using its ${ITEMS[m.item].name}.`])(n); else n(); });
    steps.push(n => { const q = abHook(m, 'status_cure'); if (q && m.hp > 0 && m.status && Math.random() * 100 < q.chance) { m.status = null; B.st[side].tox = 0; say([`${nm}'s ${q._n} cured its status!`], n); } else n(); });
    steps.push(n => { const q = abHook(m, 'weather_heal'); if (q && m.hp > 0 && m.hp < maxHp(m) && wxNow() === q.weather) hpStep(() => { m.hp = Math.min(maxHp(m), m.hp + Math.max(1, Math.floor(maxHp(m) / 16))); }, [`${nm}'s ${q._n} restored a little HP.`])(n); else n(); }); // v0.47 RAIN DISH
    steps.push(n => { const q = abHook(m, 'speed_boost'); if (q && m.hp > 0) stageStep(m, side, 'spe', 1, `${nm}'s ${q._n}`)(n); else n(); }); // v0.47 MOMENTUM
    steps.push(n => { const st = B.st[side]; st.age = (st.age || 0) + 1; const q = abHook(m, 'slow_start'); if (q && m.hp > 0 && st.age === 3) say([`${nm}'s ${q._n} kicked in! It's at full power!`], n); else n(); }); // v0.47 SLOW BURN
    steps.push(berryStep(m, side));
  }
  seq(steps, () => fieldUpkeep(next));
}
function checkFaint() {
  if (B.over) return;
  const foe = B.foe, me = lead();
  if (foe.hp <= 0) {
    if (abHook(foe, 'faint_guard')) scOf('foe').guard = true; // v0.47 REARGUARD
    const steps = [waitBars, faintAnim('foe'), msg(`${foeTag()}${nameOf(foe)} fainted!`)];
    const gain = Math.floor(SPECIES[foe.id].xp * foe.lv / 7 * (B.trainer ? 1.5 : 1) * XP_MULT); // trainer monsters give 1.5x XP
    // v0.26.12 (Rob): EXP x3, split across non-fainted participants; the bench never gains EXP (no EXP share item yet)
    const earners = [...B.part].filter(m => team.includes(m) && m.hp > 0);
    if (!B.practice) for (const m of earners) { addEVs(m, SPECIES[foe.id].evYield); steps.push(...gainXp(m, Math.ceil(gain / earners.length))); }
    else if (B.practice.copy) for (const m of earners) { // v0.41 (Rob): the BATTLE SIM trains EVs. They go to the real monster (the team copy is thrown away)
      const orig = B.practice.saved[B.practice.copy.indexOf(m)]; if (!orig) continue;
      const before = evTotal(orig); addEVs(orig, SPECIES[foe.id].evYield);
      if (evTotal(orig) > before) steps.push(msg(`${nameOf(orig)} gained effort! (EVs ${evTotal(orig)}/510)`)); }
    const tr = B.trainer;
    if (tr && bench('foe').length) { // trainer picks its next monster
      return seq(steps, () => switchFoe(aiPick(), () => checkFaint()));
    }
    if (B.practice) { steps.push(msg('BATTLE SIM: You won the practice battle!', 'No XP or money in practice, but EVs earned are kept.', 'Your team is back to how it was.')); return seq(steps, () => endBattle()); }
    if (tr) {
      const t = tr.def, pay = t.pay * Math.max(...tr.team.map(m => m.lv));
      steps.push(n => { money += pay; if (!beaten.includes(tr.id)) beaten.push(tr.id); beatenAt[tr.id] = Date.now(); sfx.save(); say([`You defeated ${trName(t)}!`, ...t.lose.map(l => `${t.name}: "${l}"`), `You got $${pay} for winning!`], n); });
      for (const [bid, bt] of Object.entries(DATA.story)) if (bt.battle === tr.id && !story.includes(bid)) steps.push(n => { const got = finishBeat(bid); if (got.length) say(got, n); else n(); });
      if (t.badge && !badges.includes(t.badge)) steps.push(n => { badges.push(t.badge); placePeople(true); sfx.levelUp(); const b = BADGES[t.badge];
        if (t.gift) giveItem(t.gift, 1);
        say([`You received the ${b.name} BADGE!`].concat(t.gift ? [`${t.name} also gave you a ${itemLabel(t.gift)}.`] : []), n); });
    }
    return seq(steps, () => endBattle());
  }
  if (me.hp <= 0) {
    if (abHook(me, 'faint_guard')) scOf('me').guard = true;
    const nxt = team.findIndex(m => m.hp > 0);
    if (nxt < 0 && B.practice) return seq([waitBars, faintAnim('me'), msg(`${nameOf(me)} fainted!`, 'BATTLE SIM: You lost the practice battle.', 'No harm done. Your team is back to how it was.')], () => endBattle());
    if (nxt < 0) return seq([waitBars, faintAnim('me'), msg(`${nameOf(me)} fainted!`, 'You have no monsters left to fight!', 'You hurried home in a panic...')], whiteout);
    return seq([waitBars, faintAnim('me'), msg(`${nameOf(me)} fainted!`)], () => pickSwitch('Choose your next monster', i => switchMe(i, () => checkFaint())));
  }
  B.mode = 'menu';
}
// XP (v0.14): the lead's EXP bar fills; on reaching the next level it levels up (jingle, flash, "grew to Lv N!",
// stat-gain popup), the bar rolls over, and any further levels repeat. Move learning and evolution follow.
const xpFrac = m => m.lv >= 100 ? 1 : Math.max(0, Math.min(1, (m.xp - xpFor(m.lv)) / (xpFor(m.lv + 1) - xpFor(m.lv))));
function xpFill(m, to, done) {
  if (m !== lead() || !B) return done();
  if (!B.xpShow || B.xpShow.m !== m) B.xpShow = { m, f: xpFrac(m) };
  B.xpAnim = { to, done }; sfx.xp && sfx.xp();
}
// v0.19 level caps (Rob): 10 levels per gym, 100 per region. Cap 20 with no badges, +10 per badge (8 badges = 100).
// At the cap a monster gains no XP (EVs still count); XP fills only up to the cap level.
const levelCap = () => Math.min(100, 20 + 10 * badges.length);
function gainXp(m, amt) {
  const cap = levelCap();
  if (m.lv >= cap) return [msg(`${nameOf(m)} is at the level cap (Lv${cap}).`, 'Earn badges to raise it.')];
  return [msg(`${nameOf(m)} gained ${amt} XP!`), n => {
    const target = Math.min(m.xp + amt, xpFor(cap));
    B.xpShow = { m, f: xpFrac(m) };
    const loop = () => {
      const nextXp = m.lv < 100 ? xpFor(m.lv + 1) : Infinity;
      if (target >= nextXp) xpFill(m, 1, () => { m.xp = nextXp; levelUp(m, () => { if (B.xpShow) B.xpShow.f = 0; loop(); }); });
      else { m.xp = target; xpFill(m, xpFrac(m), () => { B.xpShow = null; n(); }); }
    };
    loop();
  }];
}
// v0.41 (Rob 12-14): a full move list no longer drops the oldest move. The player picks one to forget, or
// DON'T LEARN (B also skips). The move stays known either way, so the relearner can teach it later.
function offerMove(m, mv, done) {
  const M = MOVES[mv], N = nameOf(m); learnedMove(m, mv);
  if (m.moves.some(x => x.id === mv)) return done();
  if (m.moves.length < MAX_MOVES) { m.moves.push({ id: mv, pp: M.pp }); sfx.happy(); return say([`${N} learned ${M.name}!`], done); }
  const skip = () => { menu = null; say([`${N} did not learn ${M.name}.`], done); };
  const pick = () => openMenu({ x: 4, y: 4, w: 152, onBack: skip,
    items: m.moves.map(o => ({ label: `${MOVES[o.id].name}  ${MOVES[o.id].type.toUpperCase()}`, fn: () => { menu = null; const i = m.moves.indexOf(o); m.moves[i] = { id: mv, pp: M.pp }; sfx.happy(); say([`${N} forgot ${MOVES[o.id].name}, and learned ${M.name}!`], done); } }))
      .concat([{ label: "DON'T LEARN", fn: skip }]) });
  say([`${N} wants to learn ${M.name} (${M.type.toUpperCase()}, ${M.category === 'status' ? 'STATUS' : 'POWER ' + M.power}).`, `But ${N} already knows ${MAX_MOVES} moves. Forget one?`], pick);
}
function levelUp(m, then) {
  const before = STATS.map(k => k === 'hp' ? maxHp(m) : statOf(m, k)), oldMax = maxHp(m);
  m.lv++; m.hp += maxHp(m) - oldMax;
  const after = STATS.map(k => k === 'hp' ? maxHp(m) : statOf(m, k));
  sfx.levelUp(); if (m === lead()) { B.lvFlash = .7; B.dispMe = m.hp; }
  const later = [];
  for (const [l, mv] of SPECIES[m.id].moves) if (l === m.lv && !m.moves.some(x => x.id === mv)) later.push(n => offerMove(m, mv, n));
  const ev = SPECIES[m.id].evolve; if (ev && m.lv >= ev.level && !B.evo.includes(m)) B.evo.push(m);
  say([`${nameOf(m)} grew to Lv ${m.lv}!`], () => {
    B.lvPop = { m, rows: ['HP', 'ATTACK', 'DEFENSE', 'S. ATK', 'S. DEF', 'SPEED'].map((l, i) => [l, before[i], after[i]]), done: () => seq(later, then) };
  });
}
function battleSwitch(i) {
  menu = null;
  battleTurn({ pre: n => switchMe(i, n, `Come back, ${nameOf(lead())}!`) });
}
// v0.25 (Rob): pod variants are market specialties (SPROUT/KELP/ZEST). POD opens a picker when you carry more than one kind.
const podIds = () => Object.keys(bag).filter(id => bag[id] > 0 && ITEMS[id] && ITEMS[id].effect.kind === 'catch');
const podCount = () => podIds().reduce((a, id) => a + bag[id], 0);
function podBonus(id, f) { const e = ITEMS[id].effect, c = e.cond; if (!c) return e.mult || 1;
  const ok = (!c.types || SPECIES[f.id].types.some(t => c.types.includes(t))) && (!c.maxLv || f.lv <= c.maxLv) && (!c.minLv || f.lv >= c.minLv) && (!c.night || isNight()); return (e.mult || 1) * (ok ? e.bonus : 1); }
function drawPod(px, py, col) { // seed-pod husk: pointed top with a stem and leaf, colored cap over a pale base, zigzag split seam
  const rows = ['....kk......', '...kgk......', '...kgkkk....', '....kkGGk...', '....kAAk.k..', '...kAaAAk...', '..kAaAAAAk..', '..kAAAAAAk..', '.kAAAAAAAAk.', '.kAkAAkAAkk.', '.kBkBBkBBkBk', '.kBBkkBkkBk.', '..kBBBBBBk..', '..kBbBBBBk..', '...kBBBBk...', '....kkkk....'];
  const P = { k: '#1b1b2a', g: '#5a8a2a', G: '#8ac850', A: col[0], a: '#ffffff', B: col[1], b: '#ffffff' };
  for (let y = 0; y < rows.length; y++) for (let x = 0; x < 12; x++) { const c = rows[y][x]; if (c !== '.') { g.fillStyle = P[c]; g.fillRect(px + x, py - 2 + y, 1, 1); } }
  g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(px + 7, py + 6, 2, 8);
}
// v0.26.1 (Rob): capture chance shown in the POD picker, battle menu and foe INFO > STATS. One throw = one roll at p.
// v0.40 (Rob 12-14): catches felt too hard. Every species with catch rate 45+ gets +20 (rate-45 evolved forms: ~22% at 20% HP
// with a basic pod, was ~15%); order kept; the legend (rate 5) is unchanged.
const catchBase = id => { const r = SPECIES[id].catchRate; return r >= 45 ? r + 20 : r; };
function catchChance(podId, f) { const M = maxHp(f), rate = catchBase(f.id) * (f.status ? 1.5 : 1) * podBonus(podId, f); return Math.max(0, Math.min(1, (3 * M - 2 * f.hp) * rate / (3 * M) / 255)); }
const pctTxt = p => p >= 1 ? '100%' : p > 0 && p < .01 ? '<1%' : Math.round(p * 100) + '%';
function battleCatch(podId) {
  if (B.trainer) { say([`${B.trainer.def.name} blocked the SEED POD!`, `You can't catch another trainer's monster!`], () => B.mode = 'menu'); return; }
  const ps = podIds();
  if (!ps.length) { say(['You have no SEED PODS left!'], () => B.mode = 'menu'); return; }
  if (!podId && ps.length > 1) { B.mode = 'msg';
    openMenu({ x: 52, y: 4, w: 108, info: itemInfo, onBack: () => { menu = null; B.mode = 'menu'; }, items: ps.map(id => ({ label: `${ITEMS[id].name} x${bag[id]} ${pctTxt(catchChance(id, B.foe))}`, id, fn: () => { menu = null; battleCatch(id); } })) });
    return; }
  podId = podId || ps[0];
  takeItem(podId);
  battleTurn({ pre: n => {
    const f = B.foe, p = catchChance(podId, f);
    const shakes = Math.random() < p ? 3 : Math.floor(Math.random() * 3);
    B.pod = { t: 0, shakes: 0, col: ITEMS[podId].effect.col || ['#d83828', '#f4f0e6'] }; sfx.ok();
    const steps = [msg(`You threw a ${ITEMS[podId].name}!`)];
    for (let s = 0; s < Math.min(3, shakes + (shakes < 3 ? 1 : 0)); s++) steps.push(nn => { B.pod.shakes = s + 1; B.pod.t = 0; sfx.move(); say(['. . .'], nn); });
    if (shakes === 3) {
      steps.push(nn => {
        B.over = true; sfx.save();
        if (!caught.includes(f.id)) caught.push(f.id);
        const where = team.length < 6 ? (team.push(f), `${nameOf(f)} joined your team!`) : (healMon(f), storeMon(f), `Your team is full. ${nameOf(f)} was sent to BOX ${f.box + 1} in the PC, where it will be cared for.`);
        say([`Gotcha! ${nameOf(f)} was caught!`, where], () => endBattle());
      });
    } else steps.push(nn => { B.pod = null; sfx.bump(); say(['Oh no! It broke free!'], nn); });
    seq(steps, n);
  } });
}
// losing (all fainted, or a forfeit): home to Mom, team healed, order restored. No money lost.
function whiteout() { if (B) B.over = true; restoreOrder(); healAll(); goScene('world', () => { setArea('town'); player = ent(7, 21, SPR.player, 'down'); buddy = ent(7, 22, buddyArt(), 'up'); B = null; say(['Mom: "Oh my! Let me patch everyone up."', 'Your team was fully healed!']); }); }
// v0.21.1 (Rob): trainer battles have FORFEIT instead of RUN; it counts as a loss (same as a whiteout). A confirms, B backs out.
function battleForfeit() {
  openMenu({ x: 94, y: 100, w: 66, onBack: () => { menu = null; B.mode = 'menu'; }, items: [{ label: 'FORFEIT', fn: () => { menu = null; B.mode = 'msg';
    if (B.practice) return say(['You ended the practice battle.'], () => endBattle());
    say([`You forfeited to ${trName(B.trainer.def)}.`, 'You hurried home...'], whiteout); } }] });
  say(['Forfeit this battle? It counts as a loss.']);
}
function battleRun() {
  if (B.trainer || B.practice) return battleForfeit();
  if (isTrapped('me')) return say([`${nameOf(lead())} can't escape!`], () => B.mode = 'menu');
  const me = lead(), ok = abHook(me, 'escape') || Math.random() < .5 + statOf(me, 'spe') / (2 * statOf(B.foe, 'spe')) * .5;
  if (ok) { B.mode = 'msg'; const sc = B.foe.scoped && scopeChain.n; if (B.foe.scoped) scopeChain = { id: scopeChain.id, n: 0 }; say([abHook(me, 'escape') ? `${nameOf(me)}'s SKITTISH got you away!` : 'Got away safely!'].concat(sc ? ['The TRAILSCOPE chain was broken.'] : []), () => endBattle(true)); }
  else battleTurn({ pre: n => say(["Couldn't get away!"], n) });
}
// put the team back in the player's saved order; a monster caught this battle goes at the end
function restoreOrder() { if (!B || !B.order) return; const now = team; team = B.order.filter(m => now.includes(m)).concat(now.filter(m => !B.order.includes(m))); }
function endBattle() {
  if (!B.practice) restoreOrder();
  if (B.practice) { const pr = B.practice; B.over = true; goScene('world', () => { team = pr.saved; B = null; }); return; }
  // #29: the last foe and your last monster went down in the same turn. The win stands, but nobody is left to walk on with.
  if (!team.some(m => m.hp > 0)) return say(['You have no monsters left to fight!', 'You hurried home in a panic...'], whiteout);
  B.over = true; const evo = B.evo.filter(m => team.includes(m) || storage.includes(m));
  goScene('world', () => { B = null; runEvos(evo); });
}
// v0.27.2 (Rob): classic rule. A monster at/over its evolution level (e.g. caught above it) evolves on its NEXT level-up (gainLevel queues B.evo).
function runEvos(evo) {
  {
    const steps = [];
    for (const m of evo) steps.push(n => {
      const to = SPECIES[m.id].evolve.to, from = nameOf(m); sfx.happy();
      say([`What? ${from} is evolving!`, '. . . . . .', '(Press B to stop it.)'], () => { const oldMax = maxHp(m); const was = m.id, oldAb = abilsOf(m).slice(); m.id = to; fixAbility(m); m.hp = Math.max(m.hp > 0 ? 1 : 0, m.hp + maxHp(m) - oldMax); buddy.spr = buddyArt(); const learned = [], newAb = abilsOf(m).filter(x => !oldAb.includes(x)); if (newAb.length) learned.push(`${nameOf(m)} gained the abilit${newAb.length > 1 ? 'ies' : 'y'} ${newAb.map(x => ABIL[x].name).join(' and ')}!`); const offers = []; for (const [l, mv] of SPECIES[to].moves) if (l === m.lv && !m.moves.some(x => x.id === mv)) offers.push(nn => offerMove(m, mv, nn));
        say([`${from} evolved into ${nameOf(m)}!`].concat(discover(to), learned), () => seq(offers, n)); }, () => say([`Huh? ${from} stopped evolving!`], n));
    });
    seq(steps);
  }
}
function updateBattle(dt) {
  B.t += dt;
  if (B.lvPop) { if (jp('a') || jp('b')) { const d = B.lvPop.done; B.lvPop = null; sfx.ok(); d(); } return; }
  if (B.shake) { B.shake.t -= dt; if (B.shake.t <= 0) B.shake = null; }
  updateFx(dt);
  if (B.pod) B.pod.t += dt;
  if (B.mode === 'menu') {
    if (B.st.me.charge || B.st.me.recharge) { battleTurn({ forced: true }); return; } // v0.43 two-turn / recharge moves play out on their own
    const s = B.sel;
    // v0.21.1 (Rob): no items in battle. Grid: FIGHT INFO / TEAM POD / RUN
    const fix = i => i === 5 ? 4 : i;
    if (jp('left') || jp('right')) { B.sel = fix(B.sel ^ 1); sfx.move(); }
    if (jp('up')) { B.sel = fix((B.sel + 4) % 6); sfx.move(); } if (jp('down')) { B.sel = fix((B.sel + 2) % 6); sfx.move(); }
    if (jp('a')) { sfx.ok(); [() => { B.mode = 'moves'; B.msel = Math.min(B.msel, lead().moves.length - 1); }, () => openBattleInfo(), () => isTrapped('me') ? say([`${nameOf(lead())} can't escape!`], () => B.mode = 'menu') : team.some((m, i) => i > 0 && m.hp > 0) ? teamMenu(true) : say(['No other monsters can fight!'], () => B.mode = 'menu'), () => battleCatch(), () => battleRun()][B.sel](); }
  } else if (B.mode === 'info') { updateBattleInfo(dt);
  } else if (B.mode === 'moves') {
    const n = lead().moves.length;
    if (jp('up')) { B.msel = (B.msel + n - 1) % n; sfx.move(); }
    if (jp('down')) { B.msel = (B.msel + 1) % n; sfx.move(); }
    if (jp('left')) { infoPage = (infoPage + INFO_PAGES.length - 1) % INFO_PAGES.length; sfx.move(); }
    if (jp('right')) { infoPage = (infoPage + 1) % INFO_PAGES.length; sfx.move(); }
    if (jp('b')) { sfx.back(); B.mode = 'menu'; }
    else if (jp('a')) {
      const mv = lead().moves[B.msel];
      if (mv.pp <= 0) { sfx.bump(); say(['No PP left for this move!'], () => B.mode = 'moves'); }
      else if (lockedMove(lead(), 'me') && lockedMove(lead(), 'me') !== mv.id) { sfx.bump(); say([`${nameOf(lead())} is locked into ${MOVES[lockedMove(lead(), 'me')].name} by its ${ITEMS[lead().item].name}!`], () => B.mode = 'moves'); }
      else { sfx.ok(); battleTurn({ move: B.msel + 1 }); }
    }
  }
}
function drawBattle() {
  if (B.mode === 'info') return drawBattleInfo();
  const night = isNight();
  // backdrop from the CC0 tileset: sky, tree line, meadow
  g.fillStyle = '#9ad4f0'; g.fillRect(0, 0, VW, 40);
  for (let i = 0; i < 7; i++) g.drawImage(IMG.treeT, i * 26 - 8, 10 + (i % 2) * 3);
  for (let y = 38; y < VH; y += 16) for (let x = 0; x < VW; x += 16) g.drawImage(T.grass, x, y);
  const plat = (cx, cy, rx) => { g.fillStyle = '#2f8a3a'; g.beginPath(); g.ellipse(cx, cy, rx, 8, 0, 0, 7); g.fill(); g.fillStyle = '#6fd060'; g.beginPath(); g.ellipse(cx, cy - 1, rx - 3, 6, 0, 0, 7); g.fill(); };
  plat(118, 52, 30); plat(42, 98, 32);
  if (night) drawTint(); // tint the scenery, keep monsters readable
  const sh = side => B.shake && B.shake.side === side ? (Math.floor(B.shake.t * 30) % 2 ? 2 : -2) : 0;
  const foeVis = !(B.shake && B.shake.side === 'foe' && Math.floor(B.shake.t * 20) % 2);
  if (B.pod) {
    const wob = B.pod.t < .35 ? Math.round(Math.sin(B.pod.t * 30) * 2) : 0, px = 112 + wob, py = 38;
    drawPod(px, py, B.pod.col);
  } else if (foeVis && !B.gone.foe) drawMonFaint(MSPR[B.foe.id].front, 94 + sh('foe'), 6, 'foe');
  if (!B.gone.me) drawMonFaint(MSPR[lead().id].back, 18 + sh('me'), 52, 'me');
  drawFx(); drawWeather(B.wx && B.wx.kind);
  // status boxes
  const f = B.foe, me = lead();
  box(4, 4, 80, 28); text(nameOf(f), 9, 15, C.uiB, 7); drawGender(Math.round(10 + measure(nameOf(f), 7)), 9, f.gender); text(`L${f.lv}`, 79, 15, C.uiB, 7, { right: true });
  text('HP', 9, 26, C.uiB, 6); hpBar(20, 22, 58, B.dispFoe, maxHp(f)); if (f.status) text(f.status.toUpperCase(), 60, 15, '#a040a0', 6, { right: true });
  box(78, 61, 80, 39); text(nameOf(me), 83, 72, C.uiB, 7); drawGender(Math.round(84 + measure(nameOf(me), 7)), 66, me.gender); text(`L${me.lv}`, 153, 72, C.uiB, 7, { right: true });
  text('HP', 83, 82, C.uiB, 6); hpBar(94, 78, 58, B.dispMe, maxHp(me)); text(`${Math.round(B.dispMe)}/${maxHp(me)}`, 153, 89.5, C.uiB, 6, { right: true }); if (me.status) text(me.status.toUpperCase(), 83, 89.5, '#a040a0', 6);
  { const xf = B.xpAnim && B.xpShow && B.xpShow.m === me ? B.xpShow.f : B.xpShow && B.xpShow.m === me ? B.xpShow.f : xpFrac(me);
    text('EXP', 83, 95, '#4870c0', 4); g.fillStyle = C.uiB; g.fillRect(94, 92, 58, 4); g.fillStyle = '#f8f8f0'; g.fillRect(95, 93, 56, 2); g.fillStyle = '#4890e8'; g.fillRect(95, 93, Math.floor(56 * xf), 2); }
  if (B.lvFlash > 0 && Math.floor(B.lvFlash * 12) % 2 === 0) { g.fillStyle = 'rgba(255,255,220,.55)'; g.fillRect(18, 52, 48, 48); g.fillRect(78, 61, 80, 39); }
  if (B.lvPop) { flushLayer(); drawLvPop(B.lvPop); }
  if (dialog) return;
  if (B.mode === 'menu') {
    box(0, 100, 160, 44); text('What will', 8, 116, C.uiB, 7); text(nameOf(me) + ' do?', 8, 128, C.uiB, 7); text(`PODS x${podCount()}` + (!B.trainer && !B.practice && podIds().length ? `  CATCH ${pctTxt(catchChance(podIds()[0], B.foe))}` : ''), 8, 139, '#7a84a0', 6);
    box(78, 100, 82, 44);
    ['FIGHT', 'INFO', 'TEAM', 'POD', B.trainer || B.practice ? 'FORFEIT' : 'RUN'].forEach((l, i) => { const x = 91 + (i % 2) * 36, y = 113 + (i >> 1) * 12; text(l, x, y, C.uiB, 6.5); if (i === B.sel) cursor(x - 8, y - 7); });
  } else if (B.mode === 'moves') {
    box(0, 100, 70, 44);
    const tight = me.moves.length > 4, pitch = tight ? 6.1 : 9, y0 = tight ? 108.5 : 111;
    me.moves.forEach((mv, i) => { const y = y0 + i * pitch, c = mv.pp ? C.uiB : '#a0a6b8'; const nm = MOVES[mv.id].name; text(nm, 8, y, c, tight ? (nm.length > 11 ? 3.9 : 4.4) : (nm.length > 11 ? 4.4 : 5)); text(`${mv.pp}/${MOVES[mv.id].pp}`, 67, y, c, tight ? 3.8 : 4.4, { right: true }); if (i === B.msel) (tight ? cursorS(3, y - 4.5) : cursor(3, y - 6)); });
    drawInfoPanel(me, B.foe, me.moves[B.msel].id);
  }
}
// ---------- move info panel (move select screen; LEFT/RIGHT pages) ----------
const INFO_PAGES = ['DAMAGE', 'FOE MOVES', 'MOVE INFO', 'DETAILS', 'SPEED'];
let infoPage = 0;
const pct = (d, hp) => hp > 0 ? Math.min(100, Math.round(d / hp * 100)) : 0;
const koChance = (dc, hp, tgt) => { if (!dc) return 0; if (tgt && hp >= maxHp(tgt) && hp > 1 && (heldHook(tgt, 'survive') || abHook(tgt, 'endure_full'))) return 0; let k = 0; for (let r = 85; r <= 100; r++) if (dc.roll(r) >= hp) k++; return k / 16; };
const effMark = e => e === 0 ? 'x' : e > 1 ? '+' : e < 1 ? '-' : '';
const effCol = e => e === 0 ? '#808080' : e > 1 ? '#1f8a3a' : e < 1 ? '#c03028' : C.uiB; // Rob: green = super, red = not very, grey = none
const prioOf = (id, m, side) => { const mv = id && MOVES[id], e = mv && mv.effect; let p = !e ? 0 : e.kind === 'priority' ? 1 : e.kind === 'protect' ? 4 : e.kind === 'phaze' ? -6 : 0;
  if (m && mv && mv.category === 'status' && abHook(m, 'status_priority')) p++; // v0.47 QUICK TRICK
  if (m && mv && side && B && B.st && !B.st[side].moved && abHook(m, 'first_priority')) p++; // v0.47 OPENING MOVE
  return p; };
const prioTxt = id => { const p = prioOf(id); return p > 0 ? '+' + p : '' + p; };
function catIcon(cat, x, y) { // 9x7 category badge: physical burst, special rings, status dot
  g.fillStyle = cat === 'physical' ? '#c84030' : cat === 'special' ? '#4060c0' : '#808898'; g.fillRect(x, y, 9, 7);
  g.fillStyle = '#fff';
  if (cat === 'physical') { g.fillRect(x + 4, y + 1, 1, 5); g.fillRect(x + 2, y + 3, 5, 1); g.fillRect(x + 3, y + 2, 1, 1); g.fillRect(x + 5, y + 2, 1, 1); g.fillRect(x + 3, y + 4, 1, 1); g.fillRect(x + 5, y + 4, 1, 1); }
  else if (cat === 'special') { g.fillRect(x + 3, y + 1, 3, 1); g.fillRect(x + 3, y + 5, 3, 1); g.fillRect(x + 2, y + 2, 1, 3); g.fillRect(x + 6, y + 2, 1, 3); g.fillRect(x + 4, y + 3, 1, 1); }
  else { g.fillRect(x + 3, y + 2, 3, 3); }
}
function moveNotes(mvId, att, def) {
  const mv = MOVES[mvId], ef = mv.effect, n = [];
  if (ef) {
    if (ef.kind === 'priority') n.push('Goes first (+1)');
    if (ef.kind === 'flinch') n.push(`${ef.chance}% flinch if you go first`);
    if (ef.kind === 'pivot') n.push('Hits, then you swap out');
    if (ef.kind === 'baton') n.push('Swap out; teammate keeps stat changes');
    if (ef.kind === 'poison') n.push(`${ef.chance}% bad poison`);
    if (ef.kind === 'frostbite') n.push(`${ef.chance}% frostbite`);
    if (ef.kind === 'heal') n.push(`Heals ${Math.round(ef.fraction * 100)}% HP`);
    const pc = ef.chance != null && ef.chance < 100 ? `${ef.chance}% ` : '';
    if (ef.kind === 'raise_self') n.push(`${pc}Own ${ef.stat.toUpperCase()} +${ef.stages}`);
    if (ef.kind === 'lower_self') n.push(`${pc}Own ${ef.stat.toUpperCase()} -${ef.stages}`);
    if (ef.kind === 'lower_foe') n.push(`${pc}Foe ${ef.stat.toUpperCase()} -${ef.stages}`);
    if (ef.kind === 'drain') n.push(`Heals ${Math.round(ef.fraction * 100)}% of damage`);
    if (ef.kind === 'recoil') n.push(`${Math.round(ef.fraction * 100)}% recoil`);
    if (ef.kind === 'high_crit') n.push('High crit rate');
    if (ef.kind === 'burn') n.push(`${pc || (mv.category === 'status' ? '' : '')}burn`);
    if (ef.kind === 'paralyze') n.push(`${pc}paralysis`);
    if (ef.kind === 'sleep') n.push(`${pc}sleep (1-3 turns)`);
    if (ef.kind === 'confuse') n.push(`${pc}confusion`);
    if (ef.kind === 'multi') n.push(ef.hits ? `Hits ${ef.hits} times` : 'Hits 2-5 times');
    if (ef.kind === 'charge') n.push(ef.vanish ? 'Vanishes 1 turn (out of reach), then hits' + (ef.pivot ? ' and swaps out' : '') : 'Charges 1 turn, then hits');
    if (ef.kind === 'recharge') n.push('Must rest next turn');
    if (ef.kind === 'bind') n.push('Binds 4-5 turns: 1/8 HP each, no escape');
    if (ef.kind === 'trap') n.push('Foe cannot switch or run');
    if (ef.kind === 'spin') n.push('Clears hazards + binds on your side');
    if (ef.kind === 'protect') n.push('Blocks moves this turn (+4); repeats may fail');
    if (ef.kind === 'phaze') n.push('Forces the foe out (-6)');
    if (ef.kind === 'haze') n.push('Resets all stat changes');
    if (ef.kind === 'defog') n.push('Clears all hazards + foe walls; foe EVA -1');
    if (ef.kind === 'weather') n.push(`${WEATHER[ef.weather].name} for ${WX_TURNS} turns`);
    if (ef.kind === 'screen') n.push(`${ef.screen === 'phys' ? 'Physical' : 'Special'} damage halved ${SCREEN_TURNS} turns`);
    if (ef.kind === 'mist') n.push(`No stat drops from foes ${MIST_TURNS} turns`);
    if (ef.kind === 'hazard') n.push(`Sets ${HAZ[ef.hazard].name} on the foe's side`);
  }
  if (att && B && heldHook(att, 'choice')) { const lk = lockedMove(att, att === B.foe ? 'foe' : 'me'); n.push(lk ? `Locked into ${MOVES[lk].name}` : `${ITEMS[att.item].name} locks this move`); }
  if (def && def.hp >= maxHp(def) && heldHook(def, 'survive') && mv.category !== 'status') n.push(`Foe ${ITEMS[def.item].name} survives at 1 HP`);
  if (def && (heldHook(def, 'heal_berry') || heldHook(def, 'cure_berry'))) n.push(`Foe holds ${ITEMS[def.item].name}`);
  if (def && mv.category === 'physical') {
    if (abHook(def, 'contact_recoil')) n.push(`Foe ${abName(def, 'contact_recoil')} hurts you`);
    if (abHook(def, 'contact_poison')) n.push(`Foe ${abName(def, 'contact_poison')} may poison`);
  }
  if (def && ef && ef.kind === 'lower_foe' && abHook(def, 'no_stat_drop')) n.push(`Blocked by ${abName(def, 'no_stat_drop')}`);
  return n.length ? n.join(', ') : 'None';
}
function drawInfoPanel(me, foe, mvId) {
  const X = 68, W = 92, L = X + 9, R = X + W - 8, mv = MOVES[mvId], dark = '#5a6070';
  box(X, 100, W, 44);
  // title tab on the top border
  const title = INFO_PAGES[infoPage], tw = measure(title, 4) + 6;
  g.fillStyle = C.uiB; g.fillRect(X + 6, 97, tw, 7); text(title, X + 9, 102.5, '#fff', 4);
  // page arrows
  g.fillStyle = C.uiB;
  for (let r = 0; r < 4; r++) { g.fillRect(X + 3 + r, 122 - r, 1, 1 + r * 2); g.fillRect(X + W - 4 - r, 122 - r, 1, 1 + r * 2); }
  const y = i => 113 + i * 8.5;
  if (infoPage === 0) { // damage range as % of the foe's current HP
    const dc = calcDamage(me, foe, 'me', mvId);
    if (!dc) { text('Status move:', L, y(0), C.uiB, 5); wrap(moveNotes(mvId, me, foe), R - L, 5).slice(0, 3).forEach((l, i) => text(l, L, y(i + 1), dark, 5)); return; }
    if (dc.eff === 0) { text(`No effect on`, L, y(0), C.uiB, 5); text(nameOf(foe), L, y(1), C.uiB, 5); return; }
    text('Damage range', L, y(0), C.uiB, 5);
    text(`${pct(dc.min, foe.hp)}% - ${pct(dc.max, foe.hp)}%`, L, y(1), C.uiB, 6);
    const rs = foe.status ? residual(foe, 'foe') : 0;
    text(rs ? `of foe HP; +${pct(rs, foe.hp)}% ${({ psn: 'poison', frb: 'frostbite', brn: 'burn' })[foe.status] || ''} at end` : `of foe's current HP`, L, y(2), dark, rs ? 4 : 5);
    const k = koChance(dc, foe.hp, foe), hit = mv.accuracy >= 100 && evadeChance(foe, 'foe', me, 'me') === 0;
    const sashed = dc.max >= foe.hp && foe.hp >= maxHp(foe) && (abHook(foe, 'endure_full') || heldHook(foe, 'survive'));
    const ko = sashed ? `Foe ${abHook(foe, 'endure_full') ? abName(foe, 'endure_full') : ITEMS[foe.item].name}: lives at 1` : k >= 1 ? (hit ? 'Guaranteed KO' : 'KO if it hits') : k > 0 ? `KO chance ${Math.round(k * 100)}%` : (a => `${a}${Math.ceil(foe.hp / dc.min) > a ? '-' + Math.ceil(foe.hp / dc.min) : ''} hits to KO`)(Math.ceil(foe.hp / dc.max));
    text(ko, L, y(3), k >= 1 ? '#c03028' : k > 0 ? '#c07018' : dark, 5);
  } else if (infoPage === 1) { // all of the foe's moves: priority and KO vs your monster
    text('PRI', R - 18, 108.5, dark, 4, { right: true }); text('KO', R, 108.5, dark, 4, { right: true });
    foe.moves.forEach((m, i) => {
      const t6 = foe.moves.length > 4, fs = t6 ? 4 : 5, yy = (t6 ? 114 : 115) + i * (t6 ? 5 : 7.5), dc = calcDamage(foe, me, 'foe', m.id), k = koChance(dc, me.hp, me);
      text(MOVES[m.id].name, L, yy, C.uiB, fs); text(prioTxt(m.id), R - 18, yy, C.uiB, fs, { right: true });
      text(k >= 1 ? 'YES' : k > 0 ? `${Math.round(k * 100)}%` : '-', R, yy, k >= 1 ? '#c03028' : k > 0 ? '#c07018' : dark, fs, { right: true });
    });
  } else if (infoPage === 2) { // move info
    const e = effMult(mv.type, foe);
    text('Power', L, y(0), C.uiB, 5); catIcon(mv.category, R - 28, y(0) - 6); text(mv.category === 'status' ? '-' : `${mv.power}`, R, y(0), C.uiB, 5, { right: true });
    text('Accuracy', L, y(1), C.uiB, 5); text(`${mv.accuracy}`, R, y(1), C.uiB, 5, { right: true });
    text('Priority', L, y(2), C.uiB, 5); text(prioTxt(mvId), R, y(2), C.uiB, 5, { right: true });
    text('Type', L, y(3), C.uiB, 5); text(`${mv.category === 'status' ? '' : effMark(e) + ' '}${mv.type.toUpperCase()}`, R, y(3), mv.category === 'status' ? C.uiB : effCol(e), 5, { right: true });
  } else if (infoPage === 3) { // details
    const pm = powerMods(me, foe, mvId), tp = mv.category === 'status' ? '-' : `${Math.round(mv.power * pm.atkMult)}`;
    const boosts = pm.list.filter(x => !x.startsWith('foe ')).join('+') || 'None';
    text('True power', L, y(0), C.uiB, 5); text(tp, R, y(0), C.uiB, 5, { right: true });
    text('Boost', L, y(1), C.uiB, 5); text(mv.category === 'status' ? '-' : boosts, R, y(1), C.uiB, 5, { right: true });
    text('Contact', L, y(2), C.uiB, 5); text(mv.category === 'physical' ? 'Yes' : 'No', R, y(2), C.uiB, 5, { right: true });
    const nt = wrap('Notes: ' + moveNotes(mvId, me, foe), R - L, 4);
    nt.slice(0, 2).forEach((l, i) => text(l, L, y(3) - 1 + i * 5, dark, 4));
  } else { // speed order
    const sa = Math.floor(effSpe(me, 'me')), sb = Math.floor(effSpe(foe, 'foe'));
    const rows = sa >= sb ? [[nameOf(me), sa], [nameOf(foe), sb]] : [[nameOf(foe), sb], [nameOf(me), sa]];
    rows.forEach(([n, v], i) => { text(n, L, y(i), C.uiB, 5); text(`${v}`, R, y(i), C.uiB, 5, { right: true }); });
    const order = prioOf(mvId) > 0 ? 'You go first (priority)' : prioOf(mvId) < 0 ? 'You go last (priority)' : sa > sb ? 'You move first' : sa < sb ? 'Foe moves first' : 'Speed tie: 50/50';
    text(order, L, y(2), prioOf(mvId) > 0 || (!prioOf(mvId) && sa >= sb) ? '#287038' : '#c03028', 5);
    if (foe.moves.some(m => prioOf(m.id) > 0)) text('Foe has a priority move', L, y(3), dark, 4);
    else text(`Dodge: you ${Math.round(evadeChance(me, 'me', foe, 'foe') * 100)}% / foe ${Math.round(evadeChance(foe, 'foe', me, 'me') * 100)}%`, L, y(3), dark, 4);
  }
}
function drawLvPop(p) {
  box(70, 2, 88, 60); text(`${nameOf(p.m)} Lv${p.m.lv}`, 76, 12, C.uiB, 5.5); text('A', 152, 12, '#a0a6b8', 4.5, { right: true });
  p.rows.forEach(([l, a, b], i) => { const y = 20.5 + i * 7; text(l, 76, y, '#5a6070', 4.8); text(`${a}`, 118, y, C.uiB, 4.8, { right: true }); text('>', 124, y, '#7a84a0', 4.8, { center: true }); text(`${b}`, 140, y, C.uiB, 4.8, { right: true }); text(`+${b - a}`, 154, y, b > a ? '#3a8a4a' : '#a0a6b8', 4.4, { right: true }); });
}
function cursorS(x, y) { g.fillStyle = C.uiB; for (let r = 0; r < 3; r++) g.fillRect(Math.round(x + r), Math.round(y + r), 1, 6 - r * 2); }
function cursor(x, y) { g.fillStyle = C.uiB; for (let r = 0; r < 4; r++) g.fillRect(x + r, y + r, 1, 8 - r * 2); }

Object.assign(sfx, {
  encounter: () => { [392, 523, 392, 523, 659, 784].forEach((f, i) => tone(f, .08, 'square', .05, i * .07)); },
  hit: () => tone(180, .12, 'sawtooth', .07, 0, 60),
  faint: () => tone(440, .4, 'square', .05, 0, 80),
  heal: () => { tone(660, .08, 'triangle', .08); tone(990, .12, 'triangle', .08, .08); },
});

// ---------- bag, items ----------
function takeItem(id) { if (--bag[id] <= 0) delete bag[id]; }
function giveItem(id, n) { bag[id] = (bag[id] || 0) + n; }
const STATUS_LONG = { psn: 'poison', brn: 'its burn', par: 'paralysis', slp: 'sleep', frb: 'frostbite' };
function itemEffect(id, m) { // returns message, or null if it would have no effect
  const ef = ITEMS[id].effect, mx = maxHp(m);
  if (ef.kind === 'heal') { if (m.hp <= 0 || m.hp >= mx) return null; const h = Math.min(Math.ceil(mx * ef.pct / 100), mx - m.hp); m.hp += h; sfx.heal(); return `${nameOf(m)} recovered ${h} HP!`; }
  if (ef.kind === 'revive') { if (m.hp > 0) return null; m.hp = Math.max(1, Math.floor(mx * ef.pct / 100)); m.status = null; sfx.heal(); return `${nameOf(m)} was revived!`; }
  if (ef.kind === 'cure') { if (m.hp <= 0 || !m.status || (ef.status !== 'all' && m.status !== ef.status)) return null; const st = m.status; m.status = null; sfx.heal(); return `${nameOf(m)} was cured of ${STATUS_LONG[st]}!`; }
  if (ef.kind === 'restore') { if (m.hp <= 0 || (m.hp >= mx && !m.status)) return null; m.hp = mx; m.status = null; sfx.heal(); return `${nameOf(m)} is fully restored!`; }
  return null;
}
// live item details under item lists (Bag, Market): description; Skill Seeds show the move and who can learn it
const ITEM_KIND = { catch: 'CATCHING', heal: 'MEDICINE', revive: 'REVIVE', cure: 'STATUS CURE', restore: 'MEDICINE', teach: 'SKILL SEED', hold: 'HELD ITEM', abil_reroll: 'ABILITY ITEM', abil_pick: 'ABILITY ITEM' };
// v0.47 (Rob): RESHUFFLE SEED swaps one rolled ability for a random unrolled one from the species pool; KEYSTONE lets you pick it.
// Signature abilities (species sig) can't be swapped out. Never reaches outside the species pool.
function abilInfo(row, x, y, w) { const a = row && ABIL[row.ab]; if (!a) return; text(a.name, x, y + 10, C.uiB, 6.5); let yy = y + 21; for (const l of wrap(a.desc, w, 5).slice(0, 6)) { text(l, x, yy, C.uiB, 5); yy += 7.5; } }
function abilItem(id, m, back) {
  const it = ITEMS[id], pick = it.effect.kind === 'abil_pick', cur = abilsOf(m).slice(), sig = SPECIES[m.id].sig || [];
  const spare = SPECIES[m.id].abilities.filter(a => !cur.includes(a));
  if (!spare.length) return say([`${nameOf(m)} already has every ability it can have.`], back);
  const swap = (i, nu) => { const old = cur[i]; cur[i] = nu; m.abils = cur; takeItem(id); sfx.levelUp(); menu = null;
    say([`${nameOf(m)} lost ${ABIL[old].name}...`, `...and gained ${ABIL[nu].name}!`], back); };
  openMenu({ x: 4, y: 4, w: 152, info: abilInfo, onBack: back, items: cur.map((a, i) => ({ label: `REPLACE ${ABIL[a].name}`, ab: a, disabled: sig.includes(a),
    fn: () => pick ? openMenu({ x: 4, y: 4, w: 152, info: abilInfo, onBack: () => abilItem(id, m, back), items: spare.map(nu => ({ label: ABIL[nu].name, ab: nu, fn: () => swap(i, nu) })) })
      : swap(i, spare[Math.floor(Math.random() * spare.length)]) })) });
}
// v0.26.6 (Rob): a Skill Seed also teaches any move in the species' own level-up learnset early (any level).
const seedable = (id, mv) => SPECIES[id].teach.includes(mv) || SPECIES[id].moves.some(x => x[1] === mv);
function canLearn(m, mv) { return m.moves.some(x => x.id === mv) ? 'LEARNED' : seedable(m.id, mv) ? 'ABLE' : 'UNABLE'; }
function itemInfo(row, x, y, w) {
  const id = row && row.id; if (!id || !ITEMS[id]) return;
  const it = ITEMS[id], ef = it.effect, dark = '#5a6070';
  if (ef.kind === 'teach') {
    const mon = { id: team[0].id, moves: [], lv: 1 };
    drawDetailBody({ kind: 'move', mon, mv: { id: ef.move, pp: MOVES[ef.move].pp } }, x, y - 1, w);
    team.forEach((m, i) => { const cx = x + i * (w / 6), st = canLearn(m, ef.move);
      g.drawImage(MSPR[m.id].front, cx, y + 60, 10, 10); text(st === 'ABLE' ? 'ABLE' : st === 'LEARNED' ? 'HAS' : 'NO', cx + 11, y + 68, st === 'ABLE' ? '#3a8a4a' : st === 'LEARNED' ? '#4870c0' : '#c03028', 3.8); });
    return;
  }
  text(it.name, x, y + 10, C.uiB, 6.5); text(ITEM_KIND[ef.kind] || '', x + w, y + 10, ef.kind === 'hold' ? '#c07018' : dark, 4.4, { right: true });
  let yy = y + 21; for (const l of wrap(it.desc, w, 5).slice(0, 5)) { text(l, x, yy, C.uiB, 5); yy += 7.5; }
  const own = bag[id] || 0, held = team.filter(m => m.item === id).length;
  text(`In bag: ${own}${held ? `   Held: ${held}` : ''}`, x, y + 68, dark, 4.4);
}
function pickMon(title, onPick, onBack) {
  openMenu({ x: 4, y: 4, w: 152, onBack, items: team.map(m => ({ label: `${nameOf(m).padEnd(11)}${String(m.hp).padStart(3)}/${maxHp(m)}${m.hp <= 0 ? ' FNT' : m.status ? ' ' + m.status.toUpperCase() : ''}`, fn: () => onPick(m) })) });
}
function bagMenu(inBattle) {
  const ids = Object.keys(bag).filter(k => bag[k] > 0);
  const back = inBattle ? () => { menu = null; } : () => pauseMenu();
  if (inBattle && B && B.practice) { menu = null; say(['Items are off in the BATTLE SIM.']); return; }
  if (!ids.length) { menu = null; say(['Your bag is empty.'], inBattle ? null : pauseMenu); return; }
  openMenu({
    x: 4, y: 4, w: 152, bag: true, info: itemInfo, onBack: back, items: ids.map(id => ({
      label: `${itemLabel(id).padEnd(17)}x${bag[id]}`, id,
      fn: () => {
        const it = ITEMS[id];
        if (inBattle) {
          if (it.use === 'field') { say(["That can't be used now."]); return; }
          if (it.effect.kind === 'catch') { menu = null; battleCatch(id); return; }
          pickMon('Use on which monster?', m => {
            const r = itemEffect(id, JSON.parse(JSON.stringify(m)));
            if (!r) { say(['It won\'t have any effect.']); return; }
            menu = null; takeItem(id);
            battleTurn({ pre: n => say([`You used a ${it.name}.`], () => { const r = itemEffect(id, m); waitBars(() => say([r], n)); }) });
          }, () => bagMenu(true));
        } else {
          if (it.use === 'battle') { say([it.desc, 'It can only be used in battle.']); return; }
          if (it.effect.kind === 'hold') { say([it.desc], () => pickMon('Give to which monster?', m => giveHeld(m, id, () => bagMenu(false)), () => bagMenu(false))); return; }
          if (it.effect.kind === 'teach') { say([it.desc], () => pickMon('Teach which monster?', m => teachItem(id, m, () => bagMenu(false)), () => bagMenu(false))); return; }
          if (it.effect.kind === 'abil_reroll' || it.effect.kind === 'abil_pick') { say([it.desc], () => pickMon('Change which monster?', m => abilItem(id, m, () => bagMenu(false)), () => bagMenu(false))); return; }
          pickMon('Use on which monster?', m => {
            const r = itemEffect(id, m);
            if (!r) { say(['It won\'t have any effect.']); return; }
            takeItem(id); say([`You used a ${it.name}.`, r], () => bagMenu(false));
          }, () => bagMenu(false));
        }
      },
    }))
  });
}

// ---------- ACORN MARKET (shop) ----------
const SHOP_NAME = { acorn_market: 'ACORN MARKET', beacon_market: 'BEACON MARKET', grove_market: 'GROVE MARKET', cape_market: 'ORBIT MARKET',
  bigwater_market: 'LAKE MARKET', prairieton_market: 'CAMPUS STORE', prairieton_cafe: 'CAMPUS CAFE', sugarsand_market: 'DUNE MARKET', sugarsand_treats: 'SQUEAKY SCOOPS', silverrun_market: 'SPRING MARKET', starlight_market: 'SPOTLIGHT MARKET', starlight_dept: 'LUMA DEPT. STORE', starlight_cafe: 'CORNER CAFE', starlight_seeds: 'SKILL SEED SHOP', starlight_gifts: 'CITY GIFTS' }; // v0.46
function shopTalk(shop) {
  say([`Clerk: "Welcome to the ${SHOP_NAME[shop] || 'MARKET'}! What can I get you?"`], () => shopRoot(shop));
}
const shopBye = () => { menu = null; say(['Clerk: "Come again!"']); };
function shopRoot(shop) {
  const bye = shopBye;
  if (!DATA.shops[shop + '_seeds']) return shopMenu(shop); // v0.46: single-counter shops (cafe, gifts, seed shop)
  openMenu({ x: 64, y: 30, w: 92, money: true, onBack: bye, items: [
    { label: 'SUPPLIES', fn: () => shopMenu(shop) },
    { label: 'SKILL SEEDS', fn: () => shopMenu(shop + '_seeds') }] });
}
function shopMenu(shop) {
  openMenu({
    x: 4, y: 4, w: 152, money: true, info: itemInfo, onBack: () => { const base = shop.replace(/_seeds$/, ''); if (base !== shop && DATA.shops[base]) shopRoot(base); else if (DATA.shops[shop + '_seeds']) shopRoot(shop); else shopBye(); }, items: DATA.shops[shop].map(id => ({
      label: `${itemLabel(id).padEnd(18)}${String(ITEMS[id].price).padStart(4)}`, id,
      fn: () => {
        const it = ITEMS[id];
        if (money < it.price) { menu = null; sfx.bump(); return say([`Not enough money! You have $${money}.`], () => shopMenu(shop)); } // v0.26.5
        (f => f())(() => openMenu({
          x: 64, y: 40, w: 92, money: true, onBack: () => shopMenu(shop), items: [1, 5, 10].map(n => ({
            label: `BUY ${n}`.padEnd(7) + String(n * it.price).padStart(5), disabled: money < n * it.price,
            fn: () => { money -= n * it.price; giveItem(id, n); sfx.save(); say([`You bought ${n} x ${itemLabel(id)}. You have ${bag[id]}.`], () => shopMenu(shop)); },
          })),
        }));
      },
    }))
  });
}

// ---------- INN (healing center + move relearner) ----------
function teachDone() { menu = null; }
function healerTalk() { say(['Nurse: "Heal your team?"'], healerMenu); }
function healerMenu() {
  openMenu({
    x: 84, y: 40, w: 72, onBack: () => { menu = null; }, items: [
      { label: 'HEAL', fn: () => { menu = null; healAll(); sfx.save(); say(['Your team is fully healed!']); } },
    ]
  });
}
function centerAct(act) {
  if (act === 'heal') return healerTalk();
  if (act.includes('|')) { const [p, o] = act.split('|'); return quests[p.slice(4)] === 'active' ? questDeliver(p.slice(4)) : centerAct(o); } // v0.59: parcel to someone with a quest of their own
  if (act.startsWith('beat:')) return beatTalk(act.slice(5));
  if (act.startsWith('quest:')) return questTalk(act.slice(6));
  if (act.startsWith('qto:')) return questDeliver(act.slice(4));
  if (act === 'relearn') return say(['Relearner: "Remember a move? Free."'], () => pickMon('Which monster?', relearnFor, teachDone));
  if (act === 'tutor') return say(['Tutor: "Learn a move you\'ve seen?"'], () => pickMon('Teach which monster?', tutorFor, teachDone));
}
// ---------- move tutor (INN) ----------
// Tutor: teaches the species' `tutor` moves, only once discovered, at half the Skill Seed price ($300 if none).
// Relearner (free): any move this monster has ever known, plus level-up moves at or below its level.
function learnedMove(m, id) { discoverMove(id); m.known = m.known || []; if (!m.known.includes(id)) m.known.push(id); }
function relearnFor(m) {
  const known = m.moves.map(x => x.id), opts = [];
  for (const mv of m.known || []) if (!known.includes(mv) && !opts.includes(mv)) opts.push(mv);
  for (const [l, mv] of SPECIES[m.id].moves) if (l <= m.lv && !known.includes(mv) && !opts.includes(mv)) opts.push(mv);
  if (!opts.length) { say([`${nameOf(m)} has no moves to remember.`], teachDone); return; }
  openMenu({
    x: 4, y: 4, w: 152, onBack: () => pickMon('Which monster?', relearnFor, teachDone), items: opts.map(mv => ({
      label: `${MOVES[mv].name.padEnd(14)}${MOVES[mv].type.toUpperCase().slice(0, 7)}`,
      fn: () => {
        const learn = old => { if (old) m.moves.splice(m.moves.indexOf(old), 1); m.moves.push({ id: mv, pp: MOVES[mv].pp }); learnedMove(m, mv); sfx.happy(); say([old ? `${nameOf(m)} forgot ${MOVES[old.id].name} and remembered ${MOVES[mv].name}!` : `${nameOf(m)} remembered ${MOVES[mv].name}!`], teachDone); };
        if (m.moves.length < MAX_MOVES) { menu = null; learn(null); return; }
        say([`${nameOf(m)} knows ${MAX_MOVES} moves. Forget which one?`], () => openMenu({ x: 4, y: 4, w: 152, onBack: () => relearnFor(m), items: m.moves.map(o => ({ label: MOVES[o.id].name, fn: () => { menu = null; learn(o); } })) }));
      },
    }))
  });
}
function discoverMove(id) { if (MOVES[id] && !movesSeen.includes(id)) movesSeen.push(id); }
function tutorPrice(mv) { const seed = ITEMS['skill_' + mv]; return seed && seed.price ? Math.round(seed.price / 2 / 10) * 10 : 300; }
function tutorOptions(m) {
  const s = SPECIES[m.id], known = m.moves.map(x => x.id), out = [];
  for (const mv of s.tutor) if (!known.includes(mv) && !out.some(o => o.mv === mv)) out.push({ mv, cost: tutorPrice(mv) });
  return out;
}
function tutorFor(m) {
  const opts = tutorOptions(m);
  if (!opts.length) { say([SPECIES[m.id].tutor.length ? `${nameOf(m)} already knows every move I can tutor it.` : `I don't have any moves to tutor ${nameOf(m)}.`], teachDone); return; }
  if (!opts.some(o => movesSeen.includes(o.mv))) { say([`Tutor Ivy: "${nameOf(m)} could learn ${opts.length} more move${opts.length > 1 ? 's' : ''}, but you haven't seen ${opts.length > 1 ? 'any of them' : 'it'} yet."`, 'Moves you see in battle, learn, or teach with a Skill Seed get logged in your INDEX.'], teachDone); return; }
  openMenu({
    x: 4, y: 4, w: 152, money: true, onBack: () => pickMon('Teach which monster?', tutorFor, teachDone), items: opts.map(({ mv, cost }) => {
      const known = movesSeen.includes(mv);
      return {
        label: known ? `${MOVES[mv].name.padEnd(14)}$${cost}` : `???${' '.repeat(11)}$${cost}`, disabled: !known,
        fn: () => {
          if (cost > money) { say([`Tutor Ivy: "That one costs $${cost}. Come back when you have enough."`]); return; }
          const learn = old => { if (old) m.moves.splice(m.moves.indexOf(old), 1); m.moves.push({ id: mv, pp: MOVES[mv].pp }); learnedMove(m, mv); money -= cost; sfx.happy(); say([old ? `${nameOf(m)} forgot ${MOVES[old.id].name} and learned ${MOVES[mv].name}!` : `${nameOf(m)} learned ${MOVES[mv].name}!`].concat(cost ? [`You paid $${cost}.`] : []), teachDone); };
          if (m.moves.length < MAX_MOVES) { menu = null; learn(null); return; }
          say([`${nameOf(m)} knows ${MAX_MOVES} moves. Forget which one?`], () => openMenu({ x: 4, y: 4, w: 152, onBack: () => tutorFor(m), items: m.moves.map(o => ({ label: MOVES[o.id].name, fn: () => { menu = null; learn(o); } })) }));
        },
      };
    })
  });
}

// ---------- passive healing (real clock) ----------
// Non-fainted team monsters regain HP linearly: empty to full in 60 real minutes, also while the app is closed
// (from the save's timestamp). Fainted monsters stay at 0 HP. Status stays until cured. Paused during battles.
// PP refills at the start of every battle. Monsters in storage are always fully healed.
const REGEN_MS = 3600000;
let lastHealAt = Date.now();
function applyRegen(ms) {
  for (const m of team) {
    if (m.hp <= 0) continue;
    const mx = maxHp(m);
    if (m.hp < mx) { m.hpAcc = (m.hpAcc || 0) + mx * ms / REGEN_MS; const add = Math.floor(m.hpAcc); m.hpAcc -= add; m.hp = Math.min(mx, m.hp + add); } else m.hpAcc = 0;
  }
}
function healTick() { const now = Date.now(), d = now - lastHealAt; if (d < 1000) return; lastHealAt = now; applyRegen(Math.min(d, REGEN_MS)); }

// ---------- route pickups ----------
function pickUp(x, y) {
  const key = `${areaName}:${x},${y}`, id = DATA.pickups[key];
  if (!id || picked.includes(key)) return;
  picked.push(key); map[y][x] = (AREA.under && AREA.under[key]) || '.'; giveItem(id, 1); sfx.happy();
  const it = ITEMS[id];
  say([`You found a ${it.name}!`].concat(it.effect.kind === 'teach' ? [`It teaches ${MOVES[it.effect.move].name}.`] : []));
}

// ---------- SKILL SEEDS (single-use move teaching) ----------
const itemLabel = id => { const it = ITEMS[id]; return it.effect.kind === 'teach' ? 'SEED: ' + MOVES[it.effect.move].name : it.name; };
function teachItem(id, m, done) {
  const mv = ITEMS[id].effect.move, M = MOVES[mv];
  if (!seedable(m.id, mv)) return say([`${nameOf(m)} can't learn ${M.name}.`], done);
  if (m.moves.some(x => x.id === mv)) return say([`${nameOf(m)} already knows ${M.name}.`], done);
  const learn = old => { if (old) m.moves.splice(m.moves.indexOf(old), 1); m.moves.push({ id: mv, pp: M.pp }); learnedMove(m, mv); takeItem(id); sfx.happy(); say([old ? `${nameOf(m)} forgot ${MOVES[old.id].name}...` : '', `${nameOf(m)} learned ${M.name}! The SKILL SEED was used up.`].filter(Boolean), done); };
  if (m.moves.length < MAX_MOVES) { menu = null; return learn(null); }
  say([`${nameOf(m)} knows ${MAX_MOVES} moves. Forget one for ${M.name}?`], () => openMenu({ x: 4, y: 4, w: 152, onBack: done, items: m.moves.map(o => ({ label: MOVES[o.id].name, fn: () => { menu = null; learn(o); } })).concat([{ label: "DON'T LEARN", fn: () => { menu = null; say([`${nameOf(m)} did not learn ${M.name}.`], done); } }]) }));
}

// ---------- battle info screen (battle menu INFO) ----------
// Targets: your active monster, the field, the foe. Each target has its own pages (LEFT/RIGHT).
const INFO_TARGETS = [['STATS', 'MOVES', 'ABILITIES', 'SPEED ORDER', 'PARTY'], ['FIELD', 'YOUR SIDE', 'FOE SIDE', 'SPEED ORDER', 'PARTY'], ['STATS', 'MOVES', 'ABILITIES', 'SPEED ORDER', 'PARTY']];
function openBattleInfo() { B.mode = 'info'; B.info = B.info || { tgt: 2, page: 0 }; }
// Data hooks for future weather / terrain / side conditions: push {name, desc} into B.field or B.sides[side].
function fieldEffects() { const o = B.field.slice(); if (B.wx) { const W = WEATHER[B.wx.kind]; o.push({ name: B.wx.area ? `${W.name} (outdoor)` : `${W.name} (${B.wx.turns} turns)`, desc: W.desc }); } return o; }
function sideEffects(side) {
  const o = B.sides[side].slice(), sc = scOf(side), st = B.st[side];
  if (sc.phys) o.push({ name: `GUARD WALL (${sc.phys} turns)`, desc: 'Physical damage to this side is halved. Critical hits ignore it.' });
  if (sc.spec) o.push({ name: `MIRROR WALL (${sc.spec} turns)`, desc: 'Special damage to this side is halved. Critical hits ignore it.' });
  if (sc.mist) o.push({ name: `MIST (${sc.mist} turns)`, desc: 'Foes cannot lower this side\'s stats.' });
  if (sc.rocks) o.push({ name: 'SHARP ROCKS', desc: 'Monsters switching in lose 1/8 HP, scaled by Rock effectiveness.' });
  if (sc.spikes) o.push({ name: `SPIKES x${sc.spikes}`, desc: `Grounded monsters switching in lose ${['', '1/8', '1/6', '1/4'][sc.spikes]} HP.` });
  if (sc.toxic) o.push({ name: 'TOXIC BARBS', desc: 'Grounded monsters switching in are badly poisoned. A grounded Poison type clears them.' });
  if (sc.web) o.push({ name: 'STICKY WEB', desc: 'Grounded monsters switching in lose 1 SPEED stage.' });
  if (st.trapped || st.bind) o.push({ name: st.bind ? `BOUND (${st.bind.turns} turns)` : 'TRAPPED', desc: st.bind ? 'Loses 1/8 HP each turn and cannot switch out.' : 'Cannot switch out or run while the trapper stays in.' });
  if (st.conf) o.push({ name: 'CONFUSED', desc: 'May hurt itself instead of moving (1 in 3). Wears off in a few turns.' });
  if (st.charge) o.push({ name: 'CHARGING', desc: `Will unleash ${MOVES[st.charge].name} this turn.` });
  if (st.recharge) o.push({ name: 'RECHARGING', desc: 'Must rest this turn.' });
  return o;
}
function updateBattleInfo(dt) {
  // LEFT/RIGHT: page. L/R (or UP/DOWN off the MOVES page): target. MOVES page UP/DOWN: cursor, details live.
  const v = B.info, pages = INFO_TARGETS[v.tgt], page = pages[v.page];
  const setTgt = n => { const want = v.want || pages[v.page]; v.tgt = n; v.page = Math.max(0, INFO_TARGETS[n].indexOf(want)); v.pick = 0; sfx.move(); };
  if (jp('r') || jp('l')) setTgt((v.tgt + (jp('r') ? 1 : 2)) % 3);
  else if ((page === 'MOVES' || page === 'ABILITIES') && (navPressed('down', dt) || navPressed('up', dt))) { const m = v.tgt ? B.foe : lead(), k = page === 'ABILITIES' ? abilsOf(m).length : m.moves.length; v.pick = ((v.pick || 0) + (keys.down ? 1 : k - 1)) % k; sfx.move(); }
  else if (page !== 'MOVES' && (jp('up') || jp('down'))) setTgt((v.tgt + (jp('down') ? 1 : 2)) % 3);
  else if (jp('left') || jp('right')) { v.page = (v.page + (jp('right') ? 1 : pages.length - 1)) % pages.length; v.want = pages[v.page]; sfx.move(); }
  else if (jp('b')) { sfx.back(); B.mode = 'menu'; }
  else if (jp('a') && v.tgt === 2 && seen.includes(B.foe.id)) { sfx.ok(); indexView = { sel: 0, top: 0, inBattle: true, detail: { id: B.foe.id, top: 0 } }; }
}
function stagePips(x, y, s, lo = -6, hi = 6) {
  for (let i = lo; i <= hi; i++) {
    const cx = x + (i - lo) * 4;
    g.fillStyle = i === 0 ? '#9aa4c0' : (s < 0 && i < 0 && i >= s) ? '#d04838' : (s > 0 && i > 0 && i <= s) ? '#38a050' : '#d8dce8';
    g.fillRect(cx, y - 4, 3, i === 0 ? 4 : 3);
  }
}
function drawBattleInfo() {
  const v = B.info, me = lead(), foe = B.foe, pages = INFO_TARGETS[v.tgt], page = pages[v.page], dark = '#5a6070';
  g.fillStyle = '#c8ccd8'; g.fillRect(0, 0, VW, VH);
  // header
  g.fillStyle = C.uiB; g.fillRect(0, 0, VW, 12);
  text(page, 4, 9, '#fff', 6); text(page === 'MOVES' ? '^v MOVE  <> PAGE  L/R TARGET' : (v.tgt === 2 ? 'A INDEX  ' : '') + '<> PAGE  L/R TARGET', 156, 8.5, '#c8ccd8', 4, { right: true });
  // target column
  const slots = [16, 58, 100];
  slots.forEach((y, i) => {
    g.fillStyle = i === 1 ? '#6fd060' : '#f0c070'; g.fillRect(2, y, 32, 32);
    if (i === 1) { g.drawImage(T.grass, 2, y, 16, 16); g.drawImage(T.grass, 18, y, 16, 16); g.drawImage(T.tall, 2, y + 16, 16, 16); g.drawImage(T.tall, 18, y + 16, 16, 16); }
    else g.drawImage(MSPR[(i ? foe : me).id].front, 4, y + 2, 28, 28);
    if (i === v.tgt) { g.fillStyle = '#d04020'; for (const [cx, cy, sx, sy] of [[2, y, 1, 1], [33, y, -1, 1], [2, y + 31, 1, -1], [33, y + 31, -1, -1]]) { g.fillRect(Math.min(cx, cx + sx * 5), cy, 6, 1); g.fillRect(cx, Math.min(cy, cy + sy * 5), 1, 6); g.fillRect(Math.min(cx, cx + sx * 5), cy + sy, 6, 1); g.fillRect(cx + sx, Math.min(cy, cy + sy * 5), 1, 6); } }
  });
  g.fillStyle = C.uiB; for (let r = 0; r < 4; r++) { g.fillRect(18 - r, 11 + r, 1 + r * 2, 1); g.fillRect(18 - r, 140 - r, 1 + r * 2, 1); }
  // panel
  box(37, 14, 121, 129);
  const X = 42, RX = 153;
  if (page === 'STATS') {
    const m = v.tgt ? foe : me, side = v.tgt ? 'foe' : 'me', st = B.st[side], n = NATURES[m.nature];
    text(nameOf(m), X, 24, C.uiB, 6.5); text(`Lv${m.lv}`, RX, 24, C.uiB, 6, { right: true });
    SPECIES[m.id].types.forEach((t, k) => typeTag(t, X + k * 42, 27, 40));
    { const ls = wrap(abilsOf(m).map(a => ABIL[a].name).join(', '), RX - X, 4.2); ls.slice(0, 2).forEach((l, i) => text(l, X, 43 + i * 5, C.uiB, 4.2)); }
    text(`Held item: ${heldName(m)}`, X, 54, C.uiB, 4.6);
    if (m.status) text(STATUS_NAME[m.status], RX, 53.5, '#a040a0', 5, { right: true });
    g.fillStyle = '#9aa4c0'; g.fillRect(X, 57, RX - X, 1);
    [['ATK', 'atk'], ['DEF', 'def'], ['S. ATK', 'spa'], ['S. DEF', 'spd'], ['SPD', 'spe'], ['ACC', 'acc'], ['EVA', 'eva'], ['CRT', 'crit']].forEach(([l, k], i) => {
      const y = 66 + i * 8; text(l, X, y, C.uiB, 4.2);
      if (k === 'crit') stagePips(X + 16, y, st.crit, 0, 3); else stagePips(X + 16, y, st[k]);
      text(st[k] ? (st[k] > 0 ? '+' : '') + st[k] : '', X + 70, y, st[k] > 0 ? '#38a050' : '#d04838', 4.4);
    });
    const sx = 123;
    text('HP', sx, 66, C.uiB, 4.6); text(`${m.hp}/${maxHp(m)}`, RX, 66, C.uiB, 4.6, { right: true });
    [['ATK', 'atk'], ['DEF', 'def'], ['S. ATK', 'spa'], ['S. DEF', 'spd'], ['SPD', 'spe']].forEach(([l, k], i) => {
      const y = 74 + i * 8, nm = natMult(m, k), c = nm > 1 ? '#c03028' : nm < 1 ? '#3060b0' : C.uiB;
      text(l, sx, y, c, 4.6); text(`${statOf(m, k)}`, RX, y, c, 4.6, { right: true });
    });
    g.fillStyle = '#9aa4c0'; g.fillRect(X, 128, RX - X, 1);
    const SN = { atk: 'ATK', def: 'DEF', spa: 'S. ATK', spd: 'S. DEF', spe: 'SPD' };
    const wildFoe = v.tgt && !B.trainer && !B.practice, pods = wildFoe ? podIds() : [];
    text(`Nature: ${natFull(m.nature)}`, X, pods.length ? 134 : 137, C.uiB, 4.6);
    if (pods.length) { const best = pods.reduce((a, id) => catchChance(id, m) > catchChance(a, m) ? id : a, pods[0]);
      text(`Catch: ${ITEMS[pods[0]].name} ${pctTxt(catchChance(pods[0], m))}` + (best !== pods[0] ? `  ${ITEMS[best].name} ${pctTxt(catchChance(best, m))}` : ''), X, 140.5, '#1f8a3a', 4.2); }
  } else if (page === 'MOVES' || page === 'ABILITIES') { // list on top, live details of the highlighted entry below
    const m0 = v.tgt ? foe : me, opp = v.tgt ? me : foe, s2 = SPECIES[m0.id], AB = page === 'ABILITIES' ? abilsOf(m0) : [], m = { id: m0.id, lv: m0.lv, moves: page === 'MOVES' ? m0.moves : [] }, pick = Math.min(v.pick || 0, AB.length + m.moves.length - 1);
    text(`${v.tgt ? foeTag() : ''}${nameOf(m)}`, X, 23, C.uiB, 5.5); text(`Lv${m.lv}`, RX, 23, C.uiB, 5, { right: true });
    const P = Math.min(11, 57 / (AB.length + m.moves.length)), H = P - 0.7, T = H * 0.74, rowY = i => 26 + i * P, hl = i => { g.fillStyle = pick === i ? '#d8f0e0' : '#f0f2f8'; g.fillRect(X - 2, rowY(i), RX - X + 4, H); if (pick === i) (H < 9 ? cursorS(X - 1, rowY(i) + (H - 6) / 2) : cursor(X - 1, rowY(i) + 1)); };
    AB.forEach((ab, i) => { hl(i); text(ABIL[ab].name, X + 5, rowY(i) + T, C.uiB, Math.min(5, H * 0.65)); text('ABILITY', RX, rowY(i) + T, dark, Math.min(4.2, H * 0.55), { right: true }); });
    m.moves.forEach((mv, i) => {
      const M = MOVES[mv.id], y = rowY(i + AB.length), e = effMult(M.type, opp); hl(i + AB.length);
      text(M.name, X + 5, y + T, C.uiB, Math.min(5, H * 0.65));
      g.fillStyle = TYPECOL[M.type]; g.fillRect(RX - 40, y + 1, 30, H - 2); text(M.type.toUpperCase(), RX - 25, y + H / 2 + 1.4, '#fff', Math.min(4, H * 0.5), { center: true, outline: '#283048' });
      if (M.category !== 'status' && effMark(e)) text(effMark(e), RX, y + T + 0.5, effCol(e), Math.min(6, H * 0.8), { right: true });
    });
    g.fillStyle = '#9aa4c0'; g.fillRect(X - 2, 83, RX - X + 4, 1);
    drawDetailBody(pick < AB.length ? { kind: 'ability', mon: m0, ab: AB[pick] } : { kind: 'move', mon: m0, mv: m.moves[pick - AB.length], opp }, X, 84, RX - X);
  } else if (page === 'SPEED ORDER') {
    const sa = Math.floor(effSpe(me, 'me')), sb = Math.floor(effSpe(foe, 'foe'));
    const rows = sa >= sb ? [[me, 'me', sa, foe], [foe, 'foe', sb, me]] : [[foe, 'foe', sb, me], [me, 'me', sa, foe]];
    rows.forEach(([m, side, spe, other], b) => {
      const y0 = 18 + b * 62;
      g.fillStyle = '#f0f2f8'; g.fillRect(X - 1, y0, RX - X + 2, 58);
      g.drawImage(MSPR[m.id].front, X, y0 + 4, 24, 24);
      text('SPEED', X + 12, y0 + 38, dark, 4, { center: true }); text(`${spe}`, X + 12, y0 + 47, C.uiB, 6, { center: true });
      const mx = X + 30;
      text(`${side === 'foe' ? foeTag() : ''}${nameOf(m)}`, mx, y0 + 9, C.uiB, 5.2); text(`Lv${m.lv}`, RX - 2, y0 + 9, C.uiB, 5, { right: true });
      text('MOVE', mx, y0 + 17, dark, 4); text('PRI', RX - 22, y0 + 17, dark, 4, { right: true }); text('KO', RX - 2, y0 + 17, dark, 4, { right: true });
      m.moves.forEach((mv, i) => {
        const fs = m.moves.length > 4 ? 4 : 4.6, yy = y0 + 25 + i * (m.moves.length > 4 ? 5.6 : 8), dc = calcDamage(m, other, side, mv.id), k = koChance(dc, other.hp, other);
        text(MOVES[mv.id].name, mx, yy, C.uiB, fs); text(prioTxt(mv.id), RX - 22, yy, C.uiB, fs, { right: true });
        text(k >= 1 ? 'YES' : k > 0 ? `${Math.round(k * 100)}%` : '-', RX - 2, yy, k >= 1 ? '#c03028' : k > 0 ? '#c07018' : dark, fs, { right: true });
      });
    });
    if (sa === sb) text('Speed tie: 50/50', (X + RX) / 2, 140, '#c07018', 4.4, { center: true });
  } else if (page === 'PARTY') {
    const grid = (list, y0, cap) => {
      g.fillStyle = '#f0f2f8'; g.fillRect(X - 1, y0, RX - X + 2, 52);
      for (let i = 0; i < cap; i++) {
        const cx = X + 2 + (i % 3) * 37, cy = y0 + 3 + Math.floor(i / 3) * 25, m = list[i];
        g.fillStyle = '#c8ccd8'; g.beginPath(); g.ellipse(cx + 15, cy + 17, 9, 2.5, 0, 0, 7); g.fill();
        if (!m) continue;
        g.globalAlpha = m.hp > 0 ? 1 : .35; g.drawImage(MSPR[m.id].front, cx + 6, cy, 18, 18); g.globalAlpha = 1;
        hpBar(cx + 1, cy + 19, 28, m.hp, maxHp(m));
        if (m.hp <= 0) text('FNT', cx + 30, cy + 6, '#d04838', 4, { right: true });
        else if (m.status) text(m.status.toUpperCase(), cx + 30, cy + 6, '#a040a0', 4, { right: true });
      }
    };
    text('YOUR TEAM', X, 22, dark, 4.4); grid(team, 24, 6);
    text('VS', (X + RX) / 2, 86, C.uiB, 9, { center: true, outline: '#fff' });
    text(B.trainer ? B.trainer.def.name.toUpperCase() : 'WILD', X, 92, dark, 4.4); grid(B.trainer ? B.trainer.team : [foe], 94, 6);
  } else { // FIELD / YOUR SIDE / FOE SIDE
    const list = page === 'FIELD' ? fieldEffects() : sideEffects(page === 'YOUR SIDE' ? 'me' : 'foe');
    const items = list.length ? list : [{ name: 'No effect', desc: page === 'FIELD' ? 'The field has no special effect.' : 'This side has no special effect.' }];
    let y = 26;
    for (const e of items.slice(0, 4)) {
      g.fillStyle = '#f0f2f8'; g.fillRect(X - 1, y - 8, RX - X + 2, 26);
      text(e.name, X + 2, y, C.uiB, 5.5);
      wrap(e.desc, RX - X - 4, 4.6).slice(0, 2).forEach((l, i) => text(l, X + 2, y + 8 + i * 6, dark, 4.6));
      y += 30;
    }
    if (page === 'FIELD') text(`Weather: ${B.wx ? WEATHER[B.wx.kind].name : 'none'}   ${isNight() ? 'Night' : 'Day'}`, (X + RX) / 2, 138, dark, 4, { center: true });
  }
}

// ---------- TRAILSCOPE (v0.23 redesign, Rob) ----------
// REGISTER a discovered species from this route with a wish list: gender (v0.26, was ability), nature, and per-stat IVs (min or exact).
// In the field press R (shoulder button) to scan: if the target lives here (this time of day), one tall-grass tile
// 2-6 tiles away starts shaking. Walk into it to meet the target. No step costs.
// CHAIN = consecutive scope encounters with the target. Each wish is forced true with chance min(100%, 4% x chain)
// (otherwise rolled normally), so a chain of 25+ guarantees the full wish list.
// Getting close (3 tiles) to the patch reveals the waiting monster: Lv always; gender at chain 5+; nature at 10+;
// IVs (how many wishes it meets) at 20+.
// The chain breaks if you flee from the scoped monster, let the patch go (walk 9+ tiles away), or leave the area.
// Scan cooldown 3 s. While a patch is out, random encounters are paused. "Not nearby": 15% miss chance per scan.
const IV_KEYS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'], IV_LABEL = { hp: 'HP', atk: 'ATK', def: 'DEF', spa: 'S. ATK', spd: 'S. DEF', spe: 'SPD' };
let scopeView = null, scopePatch = null, scopeCool = 0; // patch: {x, y, area, m}
// v0.25: a route may swap its night table by real-world month (Glowwater Lagoon: summer plankton, winter comb jellies)
function routeTbl(R) { const mo = clockNow().getMonth() + 1, n = isNight(), s = ((n ? R.nightSeason : R.daySeason) || []).find(x => x.months.includes(mo)); return s ? s.table : n ? R.night : R.day; } // v0.30: daySeason too (Beachline lovebug swarms)
function routeTable() { const R = AREA.route && DATA.routes[AREA.route]; return R ? routeTbl(R) : null; }
const chainOf = id => scopeChain.id === id ? scopeChain.n : 0;
const wishOdds = n => Math.min(1, n * .04);
function openScope() {
  const tbl = routeTable();
  if (!tbl) { say(['TRAILSCOPE: No wild monsters live here.'], pauseMenu); return; }
  scopeView = { sel: 0 };
}
function scopeGenders(id) { return SPECIES[id].female == null ? [null] : [null, 'M', 'F']; }
const GENDER_WORD = { M: 'MALE', F: 'FEMALE' };
const genderWord = m => m.gender ? GENDER_WORD[m.gender] : 'GENDERLESS';
// v0.26 gender symbols, drawn as pixels (no font dependency): blue male, red female
function drawGender(x, y, gd) {
  if (!gd) return; const rows = gd === 'M' ? ['..###', '...##', '.##.#', '#..#.', '#..#.', '.##..'] : ['.###.', '#...#', '#...#', '.###.', '..#..', '.###.', '..#..'];
  g.fillStyle = gd === 'M' ? '#3070d0' : '#d04060'; rows.forEach((r, j) => [...r].forEach((c, i) => { if (c === '#') g.fillRect(x + i, y + j, 1, 1); }));
}
function updateScope(dt) {
  const v = scopeView, tbl = routeTable();
  if (!tbl) { scopeView = null; return; }
  if (v.sel >= tbl.length) v.sel = tbl.length - 1; // the table can shrink under the cursor (day <-> night, new month)
  if (v.setup) return updateScopeSetup(dt);
  if (navPressed('down', dt)) { v.sel = (v.sel + 1) % tbl.length; sfx.move(); }
  else if (navPressed('up', dt)) { v.sel = (v.sel + tbl.length - 1) % tbl.length; sfx.move(); }
  else if (jp('b') || jp('start')) { sfx.back(); scopeView = null; pauseMenu(); }
  else if (jp('a')) {
    const id = tbl[v.sel][0];
    if (!seen.includes(id)) { sfx.bump(); return; }
    sfx.ok(); const iv = {}; for (const k of IV_KEYS) iv[k] = ['>=', 0];
    const prev = scope && scope.f.id === id ? scope.f : null;
    v.setup = prev ? { row: 0, f: Object.assign({ nature: null, gd: null }, JSON.parse(JSON.stringify(prev))) } : { row: 0, f: { id, gd: null, nature: null, iv } };
  }
}
function updateScopeSetup(dt) {
  const st = scopeView.setup, f = st.f, rows = 10;
  if (navPressed('down', dt)) { st.row = (st.row + 1) % rows; sfx.move(); }
  else if (navPressed('up', dt)) { st.row = (st.row + rows - 1) % rows; sfx.move(); }
  else if (jp('b')) { sfx.back(); scopeView.setup = null; }
  else {
    const L = navPressed('left', dt), Rt = !L && navPressed('right', dt);
    if (st.row === 0 && (L || Rt)) { const gs = scopeGenders(f.id), i = Math.max(0, gs.indexOf(f.gd || null)); f.gd = gs[(i + (Rt ? 1 : gs.length - 1)) % gs.length]; sfx.move(); }
    else if (st.row === 1 && (L || Rt)) { const ns = [null, ...NATURE_IDS], i = ns.indexOf(f.nature); f.nature = ns[(i + (Rt ? 1 : ns.length - 1)) % ns.length]; sfx.move(); }
    else if (st.row === 2 && (L || Rt)) { const as = [null, ...SPECIES[f.id].abilities], i = Math.max(0, as.indexOf(f.ab || null)); f.ab = as[(i + (Rt ? 1 : as.length - 1)) % as.length]; sfx.move(); }
    else if (st.row >= 3 && st.row <= 8 && (L || Rt)) { const e = f.iv[IV_KEYS[st.row - 3]]; e[1] = Math.max(0, Math.min(31, e[1] + (Rt ? 1 : -1))); sfx.move(); }
    else if (jp('a')) {
      if (st.row >= 3 && st.row <= 8) { const e = f.iv[IV_KEYS[st.row - 3]]; e[0] = e[0] === '=' ? '>=' : '='; sfx.ok(); }
      else if (st.row === 9) {
        if (scopeChain.id !== f.id) scopeChain = { id: f.id, n: 0 };
        scope = { f: JSON.parse(JSON.stringify(f)) }; scopePatch = null;
        scopeView = null; sfx.save();
        say([`TRAILSCOPE registered ${SPECIES[f.id].name}.`, 'Press R in a route to scan the grass.']);
      } else sfx.move();
    }
  }
}
// roll the waiting monster: each wish is forced with chance wishOdds(chain), else rolled normally
function scopeMon(f) {
  const R = DATA.routes[AREA.route], lv = rollRouteLv(R), p = wishOdds(chainOf(f.id));
  const m = newMon(f.id, Math.min(100, Math.max(lv, minLv(f.id))), f.gd && SPECIES[f.id].female != null && Math.random() < p ? f.gd : undefined); wildHeld(m);
  if (f.nature && Math.random() < p) m.nature = f.nature;
  if (f.ab && Math.random() < p) m.abils = rollAbils(m.id, [], f.ab);
  for (const k of IV_KEYS) { const [mode, v] = f.iv[k]; if ((mode === '=' || v > 0) && Math.random() < p) m.iv[k] = mode === '=' ? v : v + Math.floor(Math.random() * (32 - v)); }
  m.hp = maxHp(m); return m;
}
function wishesMet(m, f) { let n = 0, of = 0;
  for (const k of IV_KEYS) { const [mode, v] = f.iv[k]; if (mode === '=' || v > 0) { of++; if (mode === '=' ? m.iv[k] === v : m.iv[k] >= v) n++; } } return [n, of]; }
function breakChain(why) { if (scopeChain.n) { scopeChain = { id: scopeChain.id, n: 0 }; if (why) say([why]); } }
// R in the field
function scopeScan() {
  if (scopeCool > 0) return;
  scopeCool = 3;
  if (!scope) return say(['TRAILSCOPE: No target registered.', 'Register one from the START menu (SCOPE).']);
  const tbl = routeTable(), nm = SPECIES[scope.f.id].name;
  if (!tbl) return say(['TRAILSCOPE: No wild monsters live here.']);
  if (scopePatch && scopePatch.area === areaName) return say([`The grass is already shaking! Find the ${nm}.`]);
  if (!tbl.some(([id]) => id === scope.f.id)) return say([`TRAILSCOPE: No ${nm} around here${tbl ? (isNight() ? ' tonight' : ' today') : ''}.`]);
  const opts = [];
  for (let y = player.y - 6; y <= player.y + 6; y++) for (let x = player.x - 6; x <= player.x + 6; x++) {
    const d = Math.max(Math.abs(x - player.x), Math.abs(y - player.y));
    if (d >= 2 && tileAt(x, y) === ',' && !npcs.some(n => n.x === x && n.y === y)) opts.push([x, y]);
  }
  sfx.ok();
  if (!opts.length) return say(['TRAILSCOPE: No tall grass close enough.']);
  if (Math.random() < .15) return say([`TRAILSCOPE: No ${nm} nearby. Try again.`]);
  const [x, y] = opts[Math.floor(Math.random() * opts.length)];
  scopePatch = { x, y, area: areaName, m: scopeMon(scope.f) };
  sfx.grass(); setTimeout(() => sfx.grass(), 120);
}
// after each step: patch encounters, patch timeout; returns true if a scope encounter started or random ones are paused
function scopeStep() {
  const P = scopePatch; if (!P) return false;
  if (P.area !== areaName) { scopePatch = null; breakChain('The TRAILSCOPE chain was broken.'); return false; }
  if (player.x === P.x && player.y === P.y) {
    const m = P.m; scopePatch = null; m.scoped = true;
    scopeChain = { id: scope.f.id, n: chainOf(scope.f.id) + 1 };
    encFoe = m; encFlash = .9; sfx.encounter(); return true;
  }
  if (Math.max(Math.abs(player.x - P.x), Math.abs(player.y - P.y)) > 8) { scopePatch = null; breakChain('The grass went still. The TRAILSCOPE chain was broken.'); return false; }
  return tileAt(player.x, player.y) === ',';
}

// ===== v0.26.4 (Rob): visible wild monsters wandering the tall grass =====
// Up to WANDER_MAX per route area, rolled from the current day/night/season table and level band like a grass
// encounter. They roam tall grass only (one step every ~1-2 s), live 60-90 s, then rustle away so tables stay current;
// a new one appears every ~8 s while below the cap. SKITTISH ones flee when you come within 3 tiles; the rest
// ignore you. Touching one (you step on it or it steps into you) starts that battle. Random grass encounters stay.
const WANDER_MAX = 3;
let wanderers = [], wanderArea = null, wanderSpawnT = 0;
function wanderOk(x, y) { return tileAt(x, y) === ',' && !(player.x === x && player.y === y) && !(buddy && buddy.x === x && buddy.y === y)
  && !wanderers.some(w => w.x === x && w.y === y) && !(scopePatch && scopePatch.area === areaName && scopePatch.x === x && scopePatch.y === y); }
function spawnWanderer() {
  const R = DATA.routes[AREA.route], opts = [];
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { const d = Math.max(Math.abs(x - player.x), Math.abs(y - player.y)); if (d >= 4 && d <= 12 && wanderOk(x, y)) opts.push([x, y]); }
  if (!opts.length) return;
  const [x, y] = opts[Math.floor(Math.random() * opts.length)], tbl = routeTbl(R);
  let r = Math.random() * 100, id = tbl[0][0]; for (const [sid, w] of tbl) { if ((r -= w) < 0) { id = sid; break; } }
  const lv = rollRouteLv(R), m = newMon(fitSpecies(id, lv), lv); wildHeld(m);
  wanderers.push({ x, y, px: x * TS, py: y * TS, fx: x, fy: y, m, t: .6 + Math.random(), mv: 0, life: 60 + Math.random() * 30, born: 0, dir: 1 });
}
function updateWanderers(dt) {
  if (!AREA.route) { wanderers = []; wanderArea = null; return; }
  if (wanderArea !== areaName) { wanderers = []; wanderArea = areaName; wanderSpawnT = 0; for (let i = 0; i < WANDER_MAX; i++) spawnWanderer(); }
  if (dialog || menu) return;
  wanderSpawnT -= dt; if (wanderers.length < WANDER_MAX && wanderSpawnT <= 0) { wanderSpawnT = 8; spawnWanderer(); }
  for (const w of wanderers) {
    w.born = Math.min(1, w.born + dt * 3); w.life -= dt;
    if (w.mv > 0) { w.mv = Math.max(0, w.mv - dt / .35); const k = 1 - w.mv; w.px = (w.fx + (w.x - w.fx) * k) * TS; w.py = (w.fy + (w.y - w.fy) * k) * TS; if (!w.mv && w.x === player.x && w.y === player.y && !player.moving) { touchWanderer(w); return; } continue; }
    if ((w.t -= dt) > 0) continue;
    w.t = .8 + Math.random() * 1.2;
    const near = Math.max(Math.abs(w.x - player.x), Math.abs(w.y - player.y)) <= 3, flee = near && abHook(w.m, 'escape');
    let steps = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => wanderOk(w.x + a, w.y + b) || (!flee && w.x + a === player.x && w.y + b === player.y && !player.moving && tileAt(w.x + a, w.y + b) === ','));
    if (flee) steps.sort((p, q) => (Math.abs(w.x + q[0] - player.x) + Math.abs(w.y + q[1] - player.y)) - (Math.abs(w.x + p[0] - player.x) + Math.abs(w.y + p[1] - player.y)));
    else if (Math.random() < .3) steps = []; // sometimes just pause
    if (!steps.length) continue;
    const [a, b] = flee ? steps[0] : steps[Math.floor(Math.random() * steps.length)];
    w.fx = w.x; w.fy = w.y; w.x += a; w.y += b; w.mv = 1; if (a) w.dir = a;
  }
  wanderers = wanderers.filter(w => w.life > 0 || w.mv > 0);
}
// after each player step: stepped onto a wanderer?
function wanderStep() { const w = wanderers.find(v => v.x === player.x && v.y === player.y); if (!w) return false; touchWanderer(w); return true; }
function touchWanderer(w) { wanderers = wanderers.filter(v => v !== w); encFoe = w.m; encFlash = .9; sfx.encounter(); }
function drawWanderers(ox, oy) {
  if (wanderArea !== areaName) return;
  for (const w of wanderers) {
    const sp = MSPR[w.m.id], img = sp.icon || sp.front, dx = Math.round(w.px - ox), dy = Math.round(w.py - oy);
    if (dx < -16 || dy < -16 || dx > VW || dy > VH) continue;
    const bob = w.mv > 0 ? -Math.abs(Math.sin(w.mv * Math.PI)) * 2 : 0, fade = Math.min(w.born, Math.max(0, w.life) / 1.5, 1);
    g.save(); g.globalAlpha = fade;
    if (w.dir < 0) { g.translate(dx + 16, 0); g.scale(-1, 1); g.drawImage(img, 0, dy + bob - 2, 16, 16); } else g.drawImage(img, dx, dy + bob - 2, 16, 16);
    g.restore();
    g.drawImage(T.tall, 0, 9, 16, 7, dx, dy + 9, 16, 7); // grass in front of its feet
  }
}
function drawScopeRustle(ox, oy) {
  const P = scopePatch; if (!P || P.area !== areaName) return;
  const dx = P.x * TS - ox, dy = P.y * TS - oy, ph = time * 16, w = Math.round(Math.sin(ph) * 2);
  g.drawImage(T.grass, dx, dy); g.drawImage(T.tall, dx + w, dy - Math.abs(w) / 2);
  g.fillStyle = 'rgba(255,255,200,.25)'; g.fillRect(dx, dy, 16, 16);
  for (let i = 0; i < 4; i++) { // flying leaves
    const t = (time * 1.6 + i / 4) % 1, lx = dx + 8 + Math.sin(i * 2.1 + t * 6) * (4 + t * 6), ly = dy + 8 - t * 14;
    g.fillStyle = i % 2 ? '#e8ffa0' : '#8ad848'; g.fillRect(Math.round(lx), Math.round(ly), 3, 2);
  }
  // close by: show what's waiting (more with a longer chain)
  if (Math.max(Math.abs(player.x - P.x), Math.abs(player.y - P.y)) <= 3 && !dialog && !menu) {
    const m = P.m, c = chainOf(m.id), parts = [`${SPECIES[m.id].name} Lv${m.lv}`];
    if (c >= 5) parts.push(genderWord(m)); if (c >= 10) parts.push(natFull(m.nature));
    if (c >= 20) { const [n, of] = wishesMet(m, scope.f); if (of) parts.push(`IV ${n}/${of}`); }
    box(2, 2, VW - 4, 14); text(parts.join(' · '), VW / 2, 11.5, C.uiB, 4.8, { center: true });
  }
}
const SIL = {};
function silhouette(id) {
  if (SIL[id]) return SIL[id];
  const src = MSPR[id].front, c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const x = c.getContext('2d'); x.drawImage(src, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#283048'; x.fillRect(0, 0, c.width, c.height);
  return SIL[id] = c;
}
function drawScope() {
  const v = scopeView, tbl = routeTable(), R = DATA.routes[AREA.route];
  box(0, 0, VW, VH);
  if (v.setup) return drawScopeSetup();
  text('TRAILSCOPE', 8, 13, C.uiB, 7); text(`${R.name} - ${isNight() ? 'NIGHT' : 'DAY'}`, 152, 13, '#7a84a0', 4.6, { right: true });
  tbl.forEach(([id, w], i) => {
    const y = 18 + i * 17, known = seen.includes(id);
    if (i === v.sel) { g.fillStyle = '#d8f0e0'; g.fillRect(4, y, 152, 16); }
    g.drawImage(known ? MSPR[id].front : silhouette(id), 8, y, 16, 16);
    text(known ? SPECIES[id].name : '?????', 30, y + 11, known ? C.uiB : '#7a84a0', 6);
    if (known && chainOf(id)) text(`CHAIN ${chainOf(id)}`, 104, y + 11, '#c07018', 4.6, { right: true });
    if (scope && scope.f.id === id) text('REG', 120, y + 11, '#287038', 4.6, { right: true });
    text(`${w}%`, 150, y + 11, C.uiB, 6, { right: true });
  });
  const fy = 124;
  g.fillStyle = '#9aa4c0'; g.fillRect(6, fy - 6, 148, 1);
  if (scope) text(`Target: ${SPECIES[scope.f.id].name}. Press R on a route to scan.`, 8, fy + 3, '#287038', 4.8);
  else text('No target registered.', 8, fy + 3, '#7a84a0', 5);
  text('A: set wishes + register   B: back', 8, fy + 13, '#7a84a0', 4.6);
}
function drawScopeSetup() {
  const st = scopeView.setup, f = st.f, s = SPECIES[f.id];
  g.fillStyle = '#d8f0e0'; g.fillRect(6, 6, 28, 28); g.drawImage(MSPR[f.id].front, 6, 6, 28, 28);
  text(`TARGET: ${s.name}`, 40, 16, C.uiB, 6.5); text('Longer chains make wishes come true.', 40, 27, '#7a84a0', 4.6);
  const rowY = r => 42 + r * 9.6, sel = r => { if (r === st.row) { g.fillStyle = '#d8f0e0'; g.fillRect(4, rowY(r) - 7.5, 152, 10); } };
  sel(0); text('GENDER', 10, rowY(0), C.uiB, 5.5);
  text(SPECIES[f.id].female == null ? 'GENDERLESS' : `< ${f.gd ? GENDER_WORD[f.gd] : 'ANY'} >`, 150, rowY(0), f.gd ? '#287038' : C.uiB, 5.5, { right: true });
  sel(2); text('ABILITY', 10, rowY(2), C.uiB, 5.5);
  text(`< ${f.ab ? ABIL[f.ab].name : 'ANY'} >`, 150, rowY(2), f.ab ? '#287038' : C.uiB, 5.5, { right: true });
  sel(1); text('NATURE', 10, rowY(1), C.uiB, 5.5);
  text(`< ${f.nature ? natFull(f.nature) : 'ANY'} >`, 150, rowY(1), f.nature ? '#287038' : C.uiB, 5.5, { right: true });
  IV_KEYS.forEach((k, i) => {
    const r = i + 3, [mode, val] = f.iv[k]; sel(r);
    text(`${IV_LABEL[k]} IV`, 10, rowY(r), C.uiB, 5.5);
    const desc = mode === '=' ? `exactly ${val}` : val ? `${val} or more` : 'any';
    text(desc, 96, rowY(r), mode === '=' || val ? '#287038' : '#7a84a0', 5.5, { right: true });
    g.fillStyle = '#d8dce8'; g.fillRect(102, rowY(r) - 4, 48, 3); g.fillStyle = mode === '=' ? '#c07018' : '#48c058'; g.fillRect(102 + (mode === '=' ? Math.round(val / 31 * 46) : 0), rowY(r) - 4, mode === '=' ? 2 : Math.round(val / 31 * 48), 3);
  });
  sel(9); text('REGISTER', 10, rowY(9), C.uiB, 6);
  const c = chainOf(f.id);
  text(`chain ${c}: ${Math.round(wishOdds(c) * 100)}% per wish`, 150, rowY(9), '#c07018', 5, { right: true });
  text('<>: change   A: min/exact', 80, 140, '#7a84a0', 4.4, { center: true });
}

// ---------- move / ability detail popup (battle INFO and team summary) ----------
function abilityMechanic(id) {
  const a = ABIL[id], p = a.params || {};
  switch (a.hook) {
    case 'low_hp_boost': return `${p.type} moves x${p.mult} power while HP is 1/3 or less.`;
    case 'type_boost': return `${p.type} moves x${p.mult} power.`;
    case 'night_boost': return `All damage x${p.mult} at night (19:00-5:59, real clock).`;
    case 'regen': return `Restores 1/${Math.round(1 / p.fraction)} of max HP at the end of each turn.`;
    case 'escape': return 'Running from wild battles always works.';
    case 'veil_entry': return 'Takes half damage from the first hit after it comes in.';
    case 'free_switch': return 'Can always switch out or run, even when trapped or bound.';
    case 'pass_mend': return `When it switches out, the teammate coming in is cured of status, or else heals 1/${Math.round(1 / p.fraction)} of its max HP.`;
    case 'contact_recoil': return `Attackers using contact moves lose 1/${Math.round(1 / p.fraction)} of their max HP.`;
    case 'contact_poison': return `${p.chance}% chance to poison attackers using contact moves.`;
    case 'damage_taken_mult': return `Takes x${p.mult} damage from ${p.category || 'physical'} moves.`;
    case 'day_boost': return `All damage x${p.mult} in daytime (6:00-18:59, real clock).`;
    case 'stat_mult': return `${STAGE_NAME[p.stat]} x${p.mult} in battle.`;
    case 'crit_up': return `Critical-hit stage +${p.stages} on every attack.`;
    case 'status_immune': return `Immune to ${p.status.map(x => STATUS_NAME[x]).join(' and ')}.`;
    case 'resist_type': return `Takes x${p.mult} damage from ${p.types.join(' and ')} moves.`;
    case 'extra_type': return `Also counts as ${p.type} type: ${p.type} moves get STAB, and type matchups use it too.`;
    case 'ko_heal': return `Knocking out a foe restores 1/${Math.round(1 / p.fraction)} of its max HP.`;
    case 'status_hit_boost': return `Damage x${p.mult} against a foe that has a status problem.`;
    case 'se_reduce': return `Takes x${p.mult} damage from super-effective moves.`;
    case 'no_stat_drop': return "Opponents' moves can't lower its stats.";
    case 'endure_full': return 'At full HP, a hit that would knock it out leaves it at 1 HP instead. Works every time it is at full HP.';
    case 'entry_weather': return `On entry: ${WEATHER[p.weather].name} for ${WX_TURNS} turns (unless it is already active).`;
    case 'entry_screen': return `First time it comes in each battle: ${p.screen === 'phys' ? 'GUARD WALL' : 'MIRROR WALL'} on its side for ${p.turns} turns.`;
    case 'contact_spikes': return 'Hit by a contact move: adds a layer of SPIKES on the attacker\'s side (max 3).';
    case 'entry_scout': return "On entry: shows the foe's strongest move (by power) and its held item.";
    case 'contact_pivot': return 'After landing a contact move it may swap out. You choose; press B to stay in.';
    case 'faint_guard': return 'If it faints, the next teammate to come in skips hazard effects.';
    case 'speed_boost': return 'SPEED +1 stage at the end of every turn.';
    case 'status_priority': return 'Status moves get +1 priority.';
    case 'first_priority': return 'Its first move after coming in gets +1 priority.';
    case 'slow_start': return 'ATTACK and SPEED x0.5 for its first 3 turns in battle, then x1.3.';
    case 'faint_strike': return 'Knocked out by an attack: the attacker loses 1/4 of its max HP.';
    case 'contrary': return 'Every stat change on it is reversed: rises become drops, drops become rises.';
    case 'amplify': return 'Every stat change on it is doubled.';
    case 'drop_spite': return 'When an opponent lowers any of its stats, its ATTACK rises 2 stages.';
    case 'unaware': return "Ignores the other side's stat stages: the foe's DEF/S. DEF and evasion when it attacks, the foe's ATK/S. ATK and accuracy when it is hit.";
    case 'bounce_drops': return 'Status moves that lower its stats are bounced back at the user.';
    case 'copy_rises': return "Whenever the foe's stats rise, its own rise by the same amount.";
    case 'contact_status': return `Contact moves: ${p.chance}% chance to inflict ${STATUS_NAME[p.status]} on the attacker.`;
    case 'status_mirror': return 'When it gets a status problem, the foe gets the same one (if it can).';
    case 'status_cure': return `${p.chance}% chance each turn to cure its own status.`;
    case 'poison_heal': return 'While poisoned it heals 1/8 of its max HP each turn instead of taking damage.';
    case 'no_confuse': return "Can't flinch or be confused.";
    case 'max_hits': return 'Multi-hit moves always hit 5 times.';
    case 'double_effect': return 'Added effects of its moves (status, flinch, stat changes) happen twice as often.';
    case 'hustle': return `Physical moves x${p.mult} power but x0.8 accuracy.`;
    case 'pressure': return 'Moves used against it cost 2 PP.';
    case 'steady': return "Its accuracy can't be lowered, and moves that need a turn of rest don't.";
    case 'decoy': return 'The first hit it takes each battle does no damage.';
    case 'full_guard': return 'Takes half damage while at full HP.';
    case 'levitate': return 'Ground moves, SPIKES, TOXIC BARBS and STICKY WEB miss it.';
    case 'sure_footing': return 'No damage from SPIKES, SHARP ROCKS, sandstorm or snowstorm.';
    case 'shadow_trap': return "Foes that aren't Ghost type can't switch out or run.";
    case 'weather_speed': return `SPEED x2 in ${WEATHER[p.weather].name}.`;
    case 'weather_heal': return `Restores 1/16 of max HP each turn in ${WEATHER[p.weather].name}.`;
    case 'full_hp_boost': return `Damage x${p.mult} against a foe at full HP.`;
    default: return '';
  }
}
function drawDetailBody(d, x, y, w) { // fits in ~58px of height
  const L = x, R = x + w, dark = '#5a6070';
  if (d.kind === 'ability') {
    const abId = d.ab || abilsOf(d.mon)[0], a = ABIL[abId];
    text(a.name, L, y + 9, C.uiB, 6.5); text('ABILITY', R, y + 9, dark, 4.4, { right: true });
    let yy = y + 19; for (const l of wrap(a.desc, w, 5).slice(0, 2)) { text(l, L, yy, C.uiB, 5); yy += 7; }
    yy += 2; text('EFFECT', L, yy, dark, 4.2); yy += 7;
    for (const l of wrap(abilityMechanic(abId) || '-', w, 4.8).slice(0, 3)) { text(l, L, yy, C.uiB, 4.8); yy += 6.5; }
    return;
  }
  const M = MOVES[d.mv.id];
  text(M.name, L, y + 9, C.uiB, 6.5); catIcon(M.category, R - 52, y + 3); text(M.category.toUpperCase(), R, y + 9, dark, 4.4, { right: true });
  const half = w / 2, rows = [['Power', M.category === 'status' ? '-' : M.power], ['Accuracy', M.accuracy], ['PP', `${d.mv.pp}/${M.pp}`], ['Priority', prioTxt(d.mv.id)], ['Contact', M.category === 'physical' ? 'Yes' : 'No'], ['Type', M.type.toUpperCase()]];
  rows.forEach(([k, v2], i) => { const cx = L + (i % 2) * (half + 3), cy = y + 18 + (i >> 1) * 7; text(k, cx, cy, dark, 4.6); text(String(v2), cx + half - 5, cy, k === 'Type' ? TYPECOL[M.type] : C.uiB, 4.6, { right: true }); });
  let yy = y + 41;
  if (d.opp && M.category !== 'status') {
    const e = effMult(M.type, d.opp), word = e === 0 ? 'No effect' : e > 1 ? 'Super effective' : e < 1 ? 'Not very effective' : 'Normal damage';
    text(`vs ${nameOf(d.opp)}: ${effMark(e)} ${word} x${e}`, L, yy, effCol(e), 4.6); yy += 6.5;
  }
  const notes = moveNotes(d.mv.id, d.mon, d.opp || null);
  for (const l of wrap(M.desc + (notes !== 'None' ? ' ' + notes + '.' : ''), w, 4.6).slice(0, d.opp ? 2 : 3)) { text(l, L, yy, dark, 4.6); yy += 6.5; }
}

// ---------- trainer card + badges (v0.16) ----------
const BADGES = { coquina: { name: 'COQUINA', town: 'Beacon Inlet', leader: 'Bea', col: '#f2b48a', col2: '#c8705a' }, blossom: { name: 'BLOSSOM', town: 'Grovepoint', leader: 'Clem', col: '#f8f4e8', col2: '#f09030' }, liftoff: { name: 'LIFTOFF', town: 'Cape Halcyon', leader: 'Vega', col: '#f4f4f8', col2: '#e04028' }, encore: { name: 'ENCORE', town: 'Starlight City', leader: 'Sable', col: '#f0c040', col2: '#6a3aa0' },
  lunker: { name: 'LUNKER', town: 'Bigwater', leader: 'Lou', col: '#7ab0d8', col2: '#2a5a88' }, sinkhole: { name: 'SINKHOLE', town: 'Prairieton', leader: 'Dr. Hale', col: '#d8b888', col2: '#7a5230' },
  fang: { name: 'FANG', town: 'Sawgrass Landing', leader: 'Gus', col: '#b890d8', col2: '#4a7a3a' }, sunset: { name: 'SUNSET', town: 'Farthest Key', leader: 'Nell', col: '#f8a060', col2: '#c04868' } };
const BADGE_ORDER = ['coquina', 'blossom', 'liftoff', 'encore', 'lunker', 'sinkhole', 'fang', 'sunset'];
let tcView = null;
// ---------- quests (v0.20): data/quests.json; state per save in `quests` {id: 'active' | 'delivered' | 'done'} ----------
function questReward(q) {
  const r = q.reward, out = []; sfx.levelUp();
  if (r.money) { money += r.money; out.push(`You received $${r.money}!`); }
  if (r.item) { giveItem(r.item, r.n || 1); out.push(`You received ${(r.n || 1) > 1 ? r.n + 'x ' : ''}${itemLabel(r.item)}!`); }
  return out;
}
function questTalk(id) {
  const q = DATA.quests[id], st = quests[id], L = ls => ls.map(l => `${q.npc.name}: "${l}"`);
  if (st === 'done') return say(L(q.after));
  if (!st) { quests[id] = 'active'; sfx.ok(); return say(L(q.ask).concat([`New quest: ${q.title}!`], q.type === 'deliver' ? ['You got the PARCEL.'] : [])); }
  const done = q.type === 'show' ? team.some(m => m.id === q.species) : q.type === 'give' ? (bag[q.item] || 0) > 0 : st === 'delivered';
  if (!done) return say(L(q.remind));
  if (q.type === 'give') { bag[q.item]--; if (!bag[q.item]) delete bag[q.item]; }
  const pre = q.type === 'show' ? [`You showed ${q.npc.name} your ${SPECIES[q.species].name}.`] : q.type === 'give' ? [`You handed over the ${itemLabel(q.item)}.`] : [];
  quests[id] = 'done';
  say(pre.concat(L(q.thanks), q.type === 'deliver' ? [] : questReward(q), [`Quest complete: ${q.title}!`]));
}
const parcelFor = beat => Object.keys(DATA.quests).find(q => (DATA.quests[q].to || {}).beat === beat); // v0.56: a story person who also takes a parcel
function questDeliver(id) {
  const q = DATA.quests[id], st = quests[id], L = ls => ls.map(l => `${q.to.name}: "${l}"`);
  if (q.to.beat && st !== 'active' && beatShown(q.to.beat)) return beatTalk(q.to.beat);
  if (st === 'active') { quests[id] = 'delivered'; return say([`You handed ${q.to.name} the PARCEL.`].concat(L(q.deliverLines), questReward(q), [`Tell ${q.npc.name} it arrived.`])); }
  if (st === 'delivered' || st === 'done') return say(L(['Thanks again for the parcel.']));
  say(L(['Nice day for fishing.']));
}
function questRows() { return Object.entries(DATA.quests).filter(([id]) => quests[id]).map(([id, q]) => {
  const st = quests[id], who = st === 'active' && q.type === 'deliver' ? q.to : q.npc;
  const goal = st === 'done' ? 'Complete' : q.type === 'show' ? `Show a ${SPECIES[q.species].name}` : q.type === 'give' ? `Bring ${itemLabel(q.item)}` : st === 'delivered' ? `Tell ${q.npc.name} it arrived` : `Take the PARCEL to ${q.to.name}`;
  return { title: q.title, goal, where: `${who.name}, ${AREAS[who.area].name}`, done: st === 'done' }; }); }
function drawQuestLog() {
  box(4, 4, 152, 136); text('QUESTS', 10, 16, C.uiB, 7);
  const rows = questRows().sort((a, b) => a.done - b.done), top = tcView.top || 0;
  if (!rows.length) { text('No quests yet. Talk to people in town!', 10, 32, '#7a84a0', 5); return; }
  rows.slice(top, top + 5).forEach((r, i) => { const y = 22 + i * 23;
    g.fillStyle = r.done ? '#eef0e6' : '#d8f0e0'; g.fillRect(8, y, 144, 21);
    text(r.title, 12, y + 7, r.done ? '#7a84a0' : C.uiB, 5.5); text(r.done ? 'DONE' : 'ACTIVE', 148, y + 7, r.done ? '#7a84a0' : '#287038', 4.4, { right: true });
    text(r.goal, 12, y + 13.5, r.done ? '#9aa0b0' : C.uiB, 4.4); text(r.where, 12, y + 19, '#7a84a0', 4); });
  if (rows.length > 5) text(`${top + 1}-${Math.min(rows.length, top + 5)} of ${rows.length}`, 148, 16, '#7a84a0', 4.4, { right: true });
}
function updateTC() { if (tcView.map && !(jp('b') || jp('start'))) return updateRegionMap(); if (tcView.quests && (jp('up') || jp('down'))) { const n = questRows().length; tcView.top = Math.max(0, Math.min(Math.max(0, n - 5), (tcView.top || 0) + (jp('down') ? 1 : -1))); } if (jp('b') || jp('start')) { sfx.back(); const wasMap = tcView.map; tcView = null; if (!wasMap) pauseMenu(); } }
// ---------- region map (v0.18): wall map in every Inn. Sabalia draft layout (design/sabalia-map.png), source px -> screen.
// Only built places are named; the rest of the region is a faint outline of roads still to come.
const RMAP = {
  coast: [[60, 90], [1290, 90], [1305, 200], [1320, 450], [1380, 650], [1430, 850], [1445, 1050], [1430, 1200], [1380, 1300], [1300, 1370], [1230, 1380], [1100, 1350], [980, 1260], [880, 1060], [800, 800], [700, 550], [600, 430], [500, 395], [300, 370], [60, 360]],
  keys: [[1180, 1385], [1100, 1420], [1000, 1450], [900, 1465], [800, 1462], [720, 1440], [665, 1420]],
  towns: { su: [210, 262], pr: [840, 382], sr: [915, 517], sc: [1050, 705], ch: [1290, 667], gp: [1328, 847], bi: [1357, 975], ph: [1372, 1103], bw: [960, 997], sl: [1072, 1275], nb: [1342, 1305], fk: [705, 1478] },
  roads: [['ph', 'bi'], ['ph', 'bw'], ['bi', 'bw'], ['bi', 'gp'], ['bw', 'sc'], ['gp', 'ch'], ['bw', 'gp'], ['sc', 'ch'], ['sc', 'sr'], ['sr', 'pr'], ['pr', 'ch'], ['su', 'pr'], ['bw', 'sl'], ['ph', 'nb'], ['sl', 'nb'], ['nb', 'fk']],
  gyms: ['bi', 'bw', 'gp', 'ch', 'sc', 'pr', 'sl', 'fk'],
  built: { ph: 'PALM HAVEN', bi: 'BEACON INLET', gp: 'GROVEPOINT', ch: 'CAPE HALCYON', sc: 'STARLIGHT CITY', bw: 'BIGWATER', sr: 'SILVERRUN', pr: 'PRAIRIETON', su: 'SUGARSAND' },
  // where each area sits: a town, or a fraction along a road
  areas: { town: ['ph'], center: ['ph'], center2: ['ph'], beacon: ['bi'], center_b: ['bi'], center2_b: ['bi'], gym1: ['bi'], grove: ['gp'], center_g: ['gp'], center2_g: ['gp'], gym2: ['gp'], gym3: ['ch'], starlight: ['sc'], gym4: ['sc'], center_sc: ['sc'], center2_sc: ['sc'], bigwater: ['bw'], gym5: ['bw'], center_bw: ['bw'], center2_bw: ['bw'], beachline: ['ch', 'sc', .35, 'BEACHLINE'], launch: ['ch'], river: ['pr', 'ch', .75, 'RIVER ROAD SOUTH'], river_n: ['pr', 'ch', .25, 'RIVER ROAD NORTH'], reef: ['gp', 'ch', .08, 'SHIPWRECK REEF'], bone: ['gp', 'bw', .45, 'BONE VALLEY PITS'], spirit: ['pr', 'ch', .5, 'SPIRIT CAMP'], center_s: ['pr', 'ch', .5], center2_s: ['pr', 'ch', .5], fort: ['pr', 'ch', .92, 'OLD FORT'], beach: ['bi', 'gp', .5, 'TURTLE BEACH'], lagoon: ['gp', 'ch', .3, 'GLOWWATER LAGOON'], trail: ['ph', 'bi', .3, 'THORNWILD TRAIL'], gate: ['ph', 'bi', .75, 'BEACON INLET ROAD'], cane: ['ph', 'bw', .5, 'CANEFIELD ROAD'], lox: ['bi', 'bw', .4, 'CYPRESS RIVER'], ridge: ['gp', 'bw', .3, 'CITRUS RIDGE'], prairie: ['bw', 'sc', .5, 'COWPEN PRAIRIE'], scrub: ['sc', 'sr', .5, 'SANDPINE SCRUB'], springrun: ['sr', 'pr', .5, 'SPRING RUN'], silverrun: ['sr'], suwannee: ['pr', 'su', .5, 'LONGLEAF TRAIL'], falls: ['pr', 'su', .5], sugarsand: ['su'], center_ss: ['su'], center2_ss: ['su'], prairieton: ['pr'], lab_p: ['pr'], gym6: ['pr'], center_pr: ['pr'], center2_pr: ['pr'], center_sr: ['sr'], center2_sr: ['sr'], cape: ['ch'], center_c: ['ch'], center2_c: ['ch'] },
};
const rmXY = ([x, y]) => [16 + x * .085, 13 + (y - 90) * .085];
// v0.35 (Rob 12-14): interactive region map. No labels on the map: D-pad moves a cursor that snaps between places,
// the bottom bar names the selected place. L/R zooms (fit / 2x on the cursor). Dead ends sit on a short spur.
const RM_SPURS = { // dead end: [name, at (town key or [a,b,frac]), offset in map units, line]
  launch: ['LAUNCH RANGE', 'ch', [90, -40], 'Dead end off Cape Halcyon'], reef: ['SHIPWRECK REEF', 'gp', [120, 0], 'Dead end off Grovepoint'],
  bone: ['BONE VALLEY PITS', ['gp', 'bw', .3], [-28, 148], 'Dead end off Route 6'],
  falls: ['FALLING WATERS', ['pr', 'su', .5], [0, -80], 'Dead end off Route 14'],
  fort: ['OLD FORT', ['pr', 'ch', .88], [-10, 80], 'Dead end off Route 12'] };
const RM_BUILT_ROADS = [['ph', 'bi', 1], ['bi', 'gp', 1], ['gp', 'ch', 1], ['gp', 'bw', 1], ['ph', 'bw', 1], ['bi', 'bw', 1], ['ch', 'sc', 1], ['bw', 'sc', 1], ['ch', 'pr', 1], ['sc', 'sr', 1], ['sr', 'pr', 1], ['pr', 'su', 1]];
const RM_STOPS = { spirit: ['SPIRIT CAMP', 'Rest stop with an INN'] }, RM_STOP_OF = { spirit: 'spirit', center_s: 'spirit', center2_s: 'spirit' }; // v0.44: hamlet on a road
const RM_ROUTES = { trail: 1, gate: 2, cane: 3, lox: 4, beach: 5, ridge: 6, lagoon: 7, beachline: 8, prairie: 9, scrub: 10, springrun: 11, river: 12, river_n: 13, suwannee: 14 };
const RM_GYM = { bi: 'coquina', gp: 'blossom', ch: 'liftoff', sc: 'encore', bw: 'lunker', pr: 'sinkhole', sl: 'fang', fk: 'sunset' };
const rmLerp = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f), rmAt = s => typeof s === 'string' ? RMAP.towns[s] : rmLerp(RMAP.towns[s[0]], RMAP.towns[s[1]], s[2]);
function rmPlaces() { // every selectable place: {key, kind, p (map units), name, line}
  const out = [];
  for (const [k, p] of Object.entries(RMAP.towns)) { const nm = RMAP.built[k], b = RM_GYM[k];
    out.push({ key: k, kind: 'town', p, name: nm || '???', line: !nm ? 'Not yet explored' : k === 'ph' ? 'Your hometown' : b ? `Gym: ${BADGES[b].name} BADGE${badges.includes(b) ? ' (earned)' : ''}` : 'Town' }); }
  for (const [k, n] of Object.entries(RM_ROUTES)) { const a = RMAP.areas[k]; out.push({ key: k, kind: 'route', p: rmLerp(RMAP.towns[a[0]], RMAP.towns[a[1]], a[2]), name: a[3], line: `Route ${n}` }); }
  for (const [k, [nm, line]] of Object.entries(RM_STOPS)) { const a = RMAP.areas[k]; out.push({ key: k, kind: 'stop', p: rmLerp(RMAP.towns[a[0]], RMAP.towns[a[1]], a[2]), name: nm, line }); }
  for (const [k, [nm, from, off, line]] of Object.entries(RM_SPURS)) { const p = rmAt(from); out.push({ key: k, kind: 'dead', from: p, p: [p[0] + off[0], p[1] + off[1]], name: nm, line }); }
  return out;
}
function rmHereKey() { if (RM_SPURS[areaName] || RM_ROUTES[areaName]) return areaName; if (RM_STOP_OF[areaName]) return RM_STOP_OF[areaName]; const a = RMAP.areas[areaName] || RMAP.areas.town; return a[0]; }
function rmView(places) { // map units -> screen: fit (z1) or 2x centered on the cursor (z2)
  const z2 = tcView.zoom, c = z2 ? rmXY(places[tcView.cur].p) : [80, 73], s = z2 ? 2 : .93, o = [80, 69];
  return p => { const [x, y] = rmXY(p); return [o[0] + (x - c[0]) * s, o[1] + (y - c[1]) * s]; };
}
function updateRegionMap() {
  const P = rmPlaces();
  if (tcView.cur == null) { const h = rmHereKey(); tcView.cur = Math.max(0, P.findIndex(q => q.key === h)); }
  if (jp('l') || jp('r')) { tcView.zoom = !tcView.zoom; sfx.ok(); }
  const dirs = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  for (const [d, [ux, uy]] of Object.entries(dirs)) { if (!jp(d)) continue;
    const [cx, cy] = rmXY(P[tcView.cur].p); let best = -1, bs = 1e9;
    P.forEach((q, i) => { if (i === tcView.cur) return; const [x, y] = rmXY(q.p), dx = x - cx, dy = y - cy, along = dx * ux + dy * uy, side = Math.abs(dx * uy - dy * ux);
      if (along <= .5) return; const sc = along + side * (side > along * 1.5 ? 6 : 2); if (sc < bs) { bs = sc; best = i; } });
    if (best >= 0) { tcView.cur = best; sfx.move ? sfx.move() : 0; } }
}
function drawRegionMap() {
  const P = rmPlaces(); if (tcView.cur == null) { const h = rmHereKey(); tcView.cur = Math.max(0, P.findIndex(q => q.key === h)); }
  const V = rmView(P), T = RMAP.towns, sc = tcView.zoom ? 2 : .93;
  g.fillStyle = '#5a9ccc'; g.fillRect(0, 0, VW, VH);
  g.fillStyle = '#8fc070'; g.beginPath(); RMAP.coast.forEach((p, i) => { const [x, y] = V(p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fill();
  g.fillStyle = '#4a8ac0'; g.beginPath(); g.ellipse(...V([1075, 925]), 8 * sc, 5 * sc, 0, 0, 7); g.fill(); // big lake
  g.fillStyle = '#8fc070'; for (const p of RMAP.keys) { const [x, y] = V(p); g.fillRect(x - 1.5 * sc, y - 1 * sc, 3 * sc, 2 * sc); }
  const line = (a, b, col, w) => { g.strokeStyle = col; g.lineWidth = w * sc; g.beginPath(); g.moveTo(...V(a)); g.lineTo(...V(b)); g.stroke(); };
  for (const [a, b] of RMAP.roads) line(T[a], T[b], 'rgba(90,70,40,.35)', 1);
  for (const [a, b, f] of RM_BUILT_ROADS) line(T[a], rmLerp(T[a], T[b], f), '#7a4a20', 2);
  const k = tcView.zoom ? 1.6 : 1;
  for (const q of P) { const [x, y] = V(q.p);
    if (q.kind === 'dead') { line(q.from, q.p, '#7a4a20', 1.2); const r = 3 * k; g.fillStyle = '#283048'; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.fill();
      g.fillStyle = '#f0e0b0'; g.fillRect(x - k, y - k, 2 * k, 2 * k); }
    else if (q.kind === 'stop') { g.fillStyle = '#283048'; g.fillRect(x - 2 * k, y - 2 * k, 4 * k, 4 * k); g.fillStyle = '#e8d8a8'; g.fillRect(x - k, y - k, 2 * k, 2 * k); }
    else if (q.kind === 'route') { g.fillStyle = '#7a4a20'; g.fillRect(x - 1.5 * k, y - 1.5 * k, 3 * k, 3 * k); g.fillStyle = '#e8d8a8'; g.fillRect(x - .5 * k, y - .5 * k, k, k); }
    else { const b = RMAP.built[q.key]; g.fillStyle = b ? '#283048' : 'rgba(40,48,72,.35)'; g.fillRect(x - 2.5 * k, y - 2.5 * k, 5 * k, 5 * k);
      g.fillStyle = b ? (RMAP.gyms.includes(q.key) ? '#d04030' : '#fff') : 'rgba(255,255,255,.5)'; g.fillRect(x - 1.5 * k, y - 1.5 * k, 3 * k, 3 * k); } }
  const t = performance.now(), here = P.find(q => q.key === rmHereKey()), sel = P[tcView.cur];
  if (here && Math.floor(t / 300) % 2) { const [hx, hy] = V(here.p); g.fillStyle = '#f0c030'; g.fillRect(hx - 2 * k, hy - 2 * k, 4 * k, 4 * k); g.fillStyle = '#283048'; g.fillRect(hx - k, hy - k, 2 * k, 2 * k); }
  { const [x, y] = V(sel.p), r = 5 * k + (Math.floor(t / 400) % 2), L = 2.5; g.fillStyle = '#fff'; // cursor: four corner brackets
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const cx = x + sx * r, cy = y + sy * r; g.fillRect(Math.min(cx, cx - sx * L), cy - (sy > 0 ? 1 : 0), L, 1); g.fillRect(cx - (sx > 0 ? 1 : 0), Math.min(cy, cy - sy * L), 1, L); } }
  box(0, 0, VW, 12); text('SABALIA', 5, 9, C.uiB, 6); text(`L/R ${tcView.zoom ? 'ZOOM OUT' : 'ZOOM IN'}  B CLOSE`, VW - 5, 9, '#7a84a0', 4.4, { right: true });
  box(0, VH - 19, VW, 19); text(sel.name, 6, VH - 11, C.uiB, 5.5); text(sel.line, 6, VH - 4, '#7a84a0', 4.4);
  if (here && sel === here) text('YOU ARE HERE', VW - 6, VH - 11, '#c08a10', 4.4, { right: true });
}
function drawBadge(id, x, y) { // coquina: fan shell; blossom: five-petal orange blossom; encore: gold star on a violet curtain
  const b = BADGES[id];
  if (['lunker', 'sinkhole', 'fang', 'sunset'].includes(id)) { g.fillStyle = '#283048'; g.fillRect(x + 4, y + 1, 6, 12); g.fillRect(x + 1, y + 4, 12, 6); g.fillRect(x + 2, y + 2, 10, 10);
    g.fillStyle = b.col; g.fillRect(x + 4, y + 3, 6, 8); g.fillRect(x + 3, y + 4, 8, 6); g.fillStyle = b.col2; g.fillRect(x + 5, y + 5, 4, 4); g.fillStyle = '#fff'; g.fillRect(x + 4, y + 3, 2, 1); return; }
  if (id === 'encore') { g.fillStyle = '#283048'; g.fillRect(x + 1, y + 1, 12, 12); g.fillStyle = b.col2; g.fillRect(x + 2, y + 2, 10, 10);
    g.fillStyle = b.col; g.fillRect(x + 6, y + 3, 2, 2); g.fillRect(x + 3, y + 5, 8, 2); g.fillRect(x + 4, y + 7, 6, 2); g.fillRect(x + 4, y + 9, 2, 2); g.fillRect(x + 8, y + 9, 2, 2);
    g.fillStyle = '#fff8d0'; g.fillRect(x + 6, y + 5, 1, 1); return; }
  if (id === 'blossom') { g.fillStyle = '#283048'; g.fillRect(x + 1, y + 1, 12, 12);
    for (const [a, c] of [[6, 1], [2, 4], [10, 4], [3, 9], [9, 9]]) { g.fillStyle = b.col; g.fillRect(x + a, y + c + 1, 3, 3); }
    g.fillStyle = b.col2; g.fillRect(x + 5, y + 5, 4, 4); g.fillStyle = '#ffe890'; g.fillRect(x + 6, y + 6, 1, 1); return; } g.fillStyle = '#283048'; g.fillRect(x + 1, y + 1, 12, 10); g.fillRect(x + 5, y + 11, 4, 2);
  g.fillStyle = b.col; g.fillRect(x + 2, y + 2, 10, 8); g.fillRect(x + 6, y + 10, 2, 2);
  g.fillStyle = b.col2; for (let i = 0; i < 4; i++) g.fillRect(x + 3 + i * 2.5, y + 3, 1, 7 - Math.abs(i - 1.5));
  g.fillStyle = '#fff'; g.fillRect(x + 3, y + 2, 2, 1);
}
function drawTC() {
  if (tcView.map) return drawRegionMap();
  if (tcView.quests) return drawQuestLog();
  box(4, 8, 152, 128); text('TRAINER CARD', 10, 21, C.uiB, 7);
  g.fillStyle = '#d8f0e0'; g.fillRect(110, 14, 40, 44); g.drawImage(SPR.player.down[0], 118, 22, 24, 36);
  const rows = [['MONEY', `$${money}`], ['INDEX', `${seen.length}`], ['TEAM', `${team.length}`], ['BADGES', `${badges.length}`]];
  rows.forEach(([k, v], i) => { text(k, 12, 36 + i * 10, '#5a6070', 5.5); text(v, 100, 36 + i * 10, C.uiB, 6, { right: true }); });
  g.fillStyle = '#eef0e6'; g.fillRect(8, 82, 144, 48); text('BADGES', 12, 91, '#7a84a0', 5);
  BADGE_ORDER.forEach((id, i) => { const x = 14 + (i % 4) * 35, y = 95 + Math.floor(i / 4) * 17;
    g.fillStyle = '#d6dae4'; g.fillRect(x, y, 16, 15);
    if (id && badges.includes(id)) drawBadge(id, x + 1, y + 1); else { g.fillStyle = '#c0c4d0'; g.fillRect(x + 5, y + 5, 6, 5); }
  });
  const last = badges[badges.length - 1]; if (last) text(`${BADGES[last].name} BADGE - ${BADGES[last].leader}, ${BADGES[last].town}`, 80, 133, '#5a6070', 4.2, { center: true });
}
// ---------- story beats (data/story.json): a person who appears once `need` is met; ids of finished beats in `story` ----------
const beatMet = n => !n || (badges.length >= (n.badges || 0) && (n.beats || []).every(i => story.includes(i)) && (!n.champion || champion) && (!n.legendDone || legendDone));
const beatShown = id => { const b = DATA.story[id]; return story.includes(id) ? !b.hide : beatMet(b.need); };
// move: after a load or a gain, step the player back to the area start if someone would appear on them or their follower
function placePeople(move) {
  npcs = npcs.filter(n => !n.beat);
  for (const [id, b] of Object.entries(DATA.story)) if (b.area === areaName && beatShown(id))
    npcs.push(Object.assign(ent(b.x, b.y, SPR[b.sprite], b.dir || 'down'), { home: [b.x, b.y], r: 0, text: [''], act: parcelFor(id) ? 'qto:' + parcelFor(id) : 'beat:' + id, beat: id, wait: 1e9 }));
  const under = e => npcs.some(n => n.beat && n.x === e.x && n.y === e.y);
  if (move && player && (under(player) || (!buddy.spr.none && under(buddy)))) {
    const [x, y] = AREA.start; player = ent(x, y, SPR.player, player.dir);
    buddy = ent(x, blocked(x, y + 1, player) ? y : y + 1, buddy.spr, player.dir);
  }
}
// marks a beat done; returns the lines to say
function finishBeat(id) {
  const b = DATA.story[id], out = []; story.push(id);
  if (b.give) { giveItem(b.give.item, b.give.n || 1); out.push(`You received ${(b.give.n || 1) > 1 ? b.give.n + 'x ' : ''}${itemLabel(b.give.item)}!`); }
  placePeople(true); return out;
}
function beatTalk(id) {
  const b = DATA.story[id], L = ls => ls.map(l => `${b.name}: "${l}"`);
  if (story.includes(id)) return say(L(b.after));
  say(L(b.lines), () => {
    if (!b.battle) { const got = finishBeat(id); if (got.length) say(got); return; }
    const tt = trainerTeam(b.battle); encFoe = null; sfx.encounter(); flashThen(() => startBattle(trainerMon(b.battle, tt[0], 0, tt.length), b.battle));
  });
}
// ---------- trainers (data/trainers.json) ----------
// A trainer who hasn't been beaten spots you when you stop in their line of sight (facing direction,
// up to `sight` tiles, blocked by solid tiles): "!", they walk up, talk, then battle.
let trainerEv = null; // {n, phase: 'alert'|'walk'|'talk', t}
function trainerSees(n) {
  const t = DATA.trainers[n.trainer], [dx, dy] = DIRS[n.dir];
  for (let k = 1; k <= t.sight; k++) {
    const x = n.x + dx * k, y = n.y + dy * k;
    if (player.x === x && player.y === y) return true;
    if (SOLID[tileAt(x, y)] || npcAt(x, y)) return false;
  }
  return false;
}
function checkTrainers() {
  for (const n of npcs) if (n.trainer && !defeated(n.trainer) && !n.moving && trainerSees(n)) {
    trainerEv = { n, phase: 'alert', t: 0 }; sfx.alert(); return true;
  }
  return false;
}
function updateTrainerEv(dt) {
  const ev = trainerEv, n = ev.n; ev.t += dt;
  if (n.moving) { n.t += dt; if (n.t >= n.dur) n.moving = false; return; }
  if (ev.phase === 'alert') { if (ev.t > .8) ev.phase = 'walk'; return; }
  if (ev.phase === 'walk') {
    const dist = Math.abs(n.x - player.x) + Math.abs(n.y - player.y);
    if (dist > 1) { startMove(n, n.dir, .25); return; }
    ev.phase = 'talk'; player.dir = OPP[n.dir]; trainerTalk(n);
  }
}
function trainerTalk(n) {
  const id = n.trainer, t = DATA.trainers[id];
  if (defeated(id)) { trainerEv = null; say(t.after.map(l => `${t.name}: "${l}"`)); return; }
  trainerEv = trainerEv || { n, phase: 'talk', t: 0 };
  say([`${trName(t)}:`].concat(t.before.map(l => `"${l}"`)), () => {
    const tt = trainerTeam(id); trainerEv = null;
    encFoe = null; sfx.encounter(); flashThen(() => startBattle(trainerMon(id, tt[0], 0, tt.length), id));
  });
}
function flashThen(fn) { encFlash = .9; encFoe = { __then: fn }; }
function hiddenAt(x, y) { const k = `${areaName}:${x},${y}`; return DATA.hiddenPickups[k] && !picked.includes(k); }
function findHidden(x, y) {
  const k = `${areaName}:${x},${y}`, id = DATA.hiddenPickups[k]; picked.push(k); giveItem(id, 1); sfx.happy();
  say([`You searched the ground...`, `You found a hidden ${ITEMS[id].name}!`]);
}

// ---------- Index: move log (discovered moves; others show ???) ----------
const MOVE_IDS = Object.keys(MOVES);
function updateMoveLog(dt) {
  const v = indexView, n = MOVE_IDS.length; v.msel = v.msel || 0;
  if (navPressed('down', dt) && v.msel < n - 1) { v.msel++; sfx.move(); }
  else if (navPressed('up', dt) && v.msel > 0) { v.msel--; sfx.move(); }
  if (jp('b') || jp('start')) { sfx.back(); indexView = null; pauseMenu(); }
}
function drawMoveLog() {
  const v = indexView, sel = v.msel || 0, top = Math.max(0, Math.min(sel - 3, MOVE_IDS.length - 6));
  box(0, 0, VW, VH);
  text('MOVE LOG', 8, 14, C.uiB, 8); text(`${movesSeen.length}/${MOVE_IDS.length}  < > MONSTERS`, 152, 13, '#a0a6b8', 5, { right: true });
  for (let i = top; i < Math.min(MOVE_IDS.length, top + 6); i++) {
    const id = MOVE_IDS[i], y = 20 + (i - top) * 10.5, known = movesSeen.includes(id);
    if (i === sel) { g.fillStyle = '#d8f0e0'; g.fillRect(4, y, 152, 10); }
    text(String(i + 1).padStart(2, '0'), 8, y + 7.5, '#7a84a0', 5);
    text(known ? MOVES[id].name : '???', 22, y + 7.5, known ? C.uiB : '#a0a6b8', 6);
    if (known) { g.fillStyle = TYPECOL[MOVES[id].type]; g.fillRect(114, y + 1.5, 38, 7); text(MOVES[id].type.toUpperCase(), 133, y + 7, '#fff', 4.4, { center: true, outline: '#283048' }); }
  }
  box(2, 84, 156, 58);
  const id = MOVE_IDS[sel];
  if (movesSeen.includes(id)) drawDetailBody({ kind: 'move', mon: null, mv: { id, pp: MOVES[id].pp } }, 8, 86, 144);
  else { text('Not discovered yet.', 8, 100, '#7a84a0', 6); text('See it used in battle, learn it, or', 8, 114, '#a0a6b8', 5); text('teach it with a Skill Seed.', 8, 122, '#a0a6b8', 5); }
}

// ---------- storage PC: 8 boxes x 30 (monsters in storage carry m.box) ----------
const BOXES = 8, BOX_CAP = 30;
let pcView = null; // {mode:'withdraw'|'move', box, sel, held}
const boxMons = b => storage.filter(m => m.box === b);
function storeMon(m) {
  healMon(m);
  let b = [...Array(BOXES).keys()].find(i => boxMons(i).length < BOX_CAP);
  if (b === undefined) b = BOXES - 1; m.box = b; storage.push(m); return b;
}
function pcOpen() { say(['You booted up the PC.', 'MONSTER STORAGE: 8 boxes, 30 monsters each.'], () => { pcView = { box: 0, side: 'team', ti: 0, sel: 0, held: null }; }); }
// v0.34 (Rob 12-14): one screen for TEAM (left column) and BOX (right grid). A on a monster: DEPOSIT/WITHDRAW, MOVE, SUMMARY.
// While holding (MOVE), A on any slot places it there; on an occupied slot the two monsters trade places (team <-> box in one press).
// L/R change box (also while holding). B drops what you hold, then closes the PC.
function pcMenu() { pcView = { box: 0, side: 'team', ti: 0, sel: 0, held: null }; }
const freeBox = pref => [pref, ...Array(BOXES).keys()].find(i => boxMons(i).length < BOX_CAP);
function pcToBox(m, b) { team.splice(team.indexOf(m), 1); m.box = b; healMon(m); storage.push(m); if (m.comp) setFollower(null); }
function pcToTeam(m) { storage.splice(storage.indexOf(m), 1); delete m.box; team.push(m); }
// #29: the team has to keep a monster that can fight, or the next battle opens on a fainted lead
const pcLastAble = m => m.hp > 0 && !team.some(x => x !== m && x.hp > 0);
const pcNoLastAble = m => { sfx.bump(); say([`${nameOf(m)} is your last monster that can fight!`]); };
function pcAt(v) { return v.side === 'team' ? team[v.ti] : boxMons(v.box)[v.sel]; }
function pcPlace(v) {
  const h = v.held, occ = pcAt(v), inTeam = team.includes(h);
  if (occ === h) { v.held = null; sfx.back(); return; }
  if (occ) { // trade places
    const oTeam = team.includes(occ);
    if (inTeam && oTeam) { const i = team.indexOf(h), j = team.indexOf(occ); team[i] = occ; team[j] = h; }
    else if (!inTeam && !oTeam) { const i = storage.indexOf(h), j = storage.indexOf(occ); storage[i] = occ; storage[j] = h; [h.box, occ.box] = [occ.box, h.box]; }
    else { const tm = inTeam ? h : occ, bx = inTeam ? occ : h, ti = team.indexOf(tm), si = storage.indexOf(bx);
      if (pcLastAble(tm) && !(bx.hp > 0)) return pcNoLastAble(tm);
      team[ti] = bx; storage[si] = tm; tm.box = bx.box; delete bx.box; healMon(tm); if (tm.comp) setFollower(null); }
  } else if (v.side === 'team') {
    if (inTeam) { team.splice(team.indexOf(h), 1); team.push(h); }
    else { if (team.length >= 6) { sfx.bump(); say(['Your team is full! Place it on a team member to trade places.']); return; } pcToTeam(h); }
  } else {
    if (inTeam && team.length <= 1) { sfx.bump(); say(["You can't store your last monster!"]); return; }
    if (inTeam && pcLastAble(h)) return pcNoLastAble(h);
    if (h.box !== v.box && boxMons(v.box).length >= BOX_CAP) { sfx.bump(); say([`BOX ${v.box + 1} is full!`]); return; }
    if (inTeam) pcToBox(h, v.box); else { storage.splice(storage.indexOf(h), 1); h.box = v.box; storage.push(h); }
  }
  v.held = null; sfx.save();
}
function pcActions(v, m) {
  const inTeam = team.includes(m), L = inTeam ? team : boxMons(v.box), back = () => { menu = null; };
  const items = [
    inTeam ? { label: 'DEPOSIT', fn: () => { menu = null;
        if (team.length <= 1) { sfx.bump(); say(["You can't deposit your last monster!"]); return; }
        if (pcLastAble(m)) return pcNoLastAble(m);
        const b = freeBox(v.box); if (b === undefined) { sfx.bump(); say(['Every box is full!']); return; }
        pcToBox(m, b); v.ti = Math.min(v.ti, Math.max(0, team.length - 1)); sfx.save(); say([`${nameOf(m)} was stored in BOX ${b + 1} and fully healed.`]); } }
      : { label: 'WITHDRAW', fn: () => { menu = null;
        if (team.length >= 6) { sfx.bump(); say(['Your team is full! Use MOVE and place it on a team member to trade places.']); return; }
        pcToTeam(m); sfx.save(); say([`${nameOf(m)} joined your team.`]); } },
    { label: 'MOVE', fn: () => { menu = null; v.held = m; sfx.ok(); } },
    { label: 'SUMMARY', fn: () => { menu = null; card = { i: L.indexOf(m), page: 0, list: L.slice() }; } },
  ];
  openMenu({ x: 84, y: 40, w: 72, onBack: back, items });
}
function updatePC(dt) {
  const v = pcView;
  if (jp('l') || jp('r')) { v.box = (v.box + (jp('r') ? 1 : BOXES - 1)) % BOXES; sfx.move(); return; }
  if (v.side === 'team') {
    if (navPressed('down', dt)) { v.ti = (v.ti + 1) % 6; sfx.move(); }
    else if (navPressed('up', dt)) { v.ti = (v.ti + 5) % 6; sfx.move(); }
    else if (navPressed('right', dt)) { v.side = 'box'; v.sel = Math.min(4, Math.floor(v.ti * 5 / 6)) * 6; sfx.move(); }
  } else {
    const c = v.sel % 6;
    if (navPressed('right', dt)) { if (c < 5) { v.sel++; sfx.move(); } }
    else if (navPressed('left', dt)) { if (c > 0) v.sel--; else { v.side = 'team'; v.ti = Math.min(5, Math.round(Math.floor(v.sel / 6) * 6 / 5)); } sfx.move(); }
    else if (navPressed('down', dt)) { v.sel = (v.sel + 6) % BOX_CAP; sfx.move(); }
    else if (navPressed('up', dt)) { v.sel = (v.sel + BOX_CAP - 6) % BOX_CAP; sfx.move(); }
  }
  if (jp('b')) { sfx.back(); if (v.held) { v.held = null; return; } pcView = null; return; }
  if (jp('a')) {
    if (v.held) { pcPlace(v); return; }
    const m = pcAt(v); if (!m) { sfx.bump(); return; }
    sfx.ok(); pcActions(v, m);
  }
}
function drawPC() {
  const v = pcView, list = boxMons(v.box), bob = Math.floor(time * 4) % 2;
  box(0, 0, VW, VH);
  text('TEAM', 6, 11, C.uiB, 6); text(`< BOX ${v.box + 1} >`, 46, 11, C.uiB, 7); text(`${list.length}/${BOX_CAP}`, 154, 11, '#7a84a0', 5, { right: true });
  const cell = (cx, cy, w, h, m, sel, lv) => {
    g.fillStyle = sel ? '#d8f0e0' : '#eef0e6'; g.fillRect(cx, cy, w, h);
    if (m) { g.globalAlpha = m === v.held ? .35 : 1; g.drawImage(MSPR[m.id].icon || MSPR[m.id].front, cx + 1, cy + (h - 16) / 2 - (sel && !v.held && bob ? 1 : 0), 16, 16); g.globalAlpha = 1;
      if (lv) text(`${m.lv}`, cx + w - 1, cy + h - 3, m.hp > 0 ? C.uiB : '#c03028', 5, { right: true }); }
    if (sel) { g.fillStyle = v.held ? '#e09030' : C.uiB; g.fillRect(cx, cy, w, 1); g.fillRect(cx, cy + h - 1, w, 1); g.fillRect(cx, cy, 1, h); g.fillRect(cx + w - 1, cy, 1, h); }
  };
  for (let i = 0; i < 6; i++) cell(4, 15 + i * 17, 36, 16, team[i], v.side === 'team' && v.ti === i, true);
  for (let i = 0; i < BOX_CAP; i++) cell(45 + (i % 6) * 19, 15 + Math.floor(i / 6) * 17, 18, 16, list[i], v.side === 'box' && v.sel === i, false);
  if (v.held) { const hx = v.side === 'team' ? 26 : 45 + (v.sel % 6) * 19 + 6, hy = v.side === 'team' ? 15 + v.ti * 17 - 8 : 15 + Math.floor(v.sel / 6) * 17 - 8; g.drawImage(MSPR[v.held.id].icon || MSPR[v.held.id].front, hx, hy - bob, 16, 16); }
  const m = pcAt(v);
  text(m ? `${nameOf(m)}  Lv${m.lv}  HP ${m.hp}/${maxHp(m)}` : '(empty)', 6, 122, C.uiB, 5.5);
  if (m) SPECIES[m.id].types.forEach((t, k) => { g.fillStyle = TYPECOL[t]; g.fillRect(140 + k * 8, 118, 6, 4); });
  text(v.held ? `MOVING ${nameOf(v.held)}: A place/trade  B cancel` : 'A: options  L/R: box  B: close', 6, 136, v.held ? '#c07018' : '#a0a6b8', 5);
}

// ---------- BATTLE SIM terminal: practice battles (no XP, money or catching; team restored after) ----------
const SIM_LEVELS = [5, 10, 20, 30, 50];
function simOpen() { say(['BATTLE SIM TERMINAL', 'Practice battles: no XP, no money, no catching. Your team is restored afterward.', 'EVs your monsters earn here are kept, so you can train them.'], simStep1); }
function simStep1() {
  openMenu({ x: 4, y: 4, w: 152, onBack: () => { menu = null; }, items: [
    { label: 'MY TEAM, AS IS', fn: () => simStep2({ copyLv: null }) },
    ...SIM_LEVELS.map(l => ({ label: `TEAM COPY AT Lv${l} (healed)`, fn: () => simStep2({ copyLv: l }) })),
  ] });
}
function simStep2(o) {
  const presets = Object.entries(DATA.trainers).filter(([id]) => beaten.includes(id));
  openMenu({ x: 4, y: 4, w: 152, onBack: simStep1, items: [
    { label: 'RANDOM TEAM', fn: () => simStep3(Object.assign(o, { foe: 'random' })) },
    ...presets.map(([id, t]) => ({ label: `REMATCH ${t.class} ${t.name}`.slice(0, 26), fn: () => simStep3(Object.assign(o, { foe: id })) })),
  ] });
}
function simStep3(o) {
  openMenu({ x: 4, y: 4, w: 152, onBack: () => simStep2(o), items: [
    { label: 'FOE LEVEL: MATCH MY TEAM', fn: () => simStart(Object.assign(o, { lv: null })) },
    ...SIM_LEVELS.map(l => ({ label: `FOE LEVEL: ${l}`, fn: () => simStart(Object.assign(o, { lv: l })) })),
  ] });
}
function simStart(o) {
  menu = null;
  const saved = team, copy = JSON.parse(JSON.stringify(team));
  if (o.copyLv) for (const m of copy) { m.lv = o.copyLv; m.xp = xpFor(m.lv); m.hp = maxHp(m); m.status = null; }
  const able = copy.filter(m => m.hp > 0);
  if (!able.length) { say(['Your team has no monsters able to battle. Heal first, or pick a TEAM COPY.'], simStep1); return; }
  const lv = o.lv || Math.max(...copy.map(m => m.lv)), size = Math.min(6, Math.max(1, copy.length));
  let def, foes;
  if (o.foe === 'random') {
    const ids = DATA.species.map(s => s.id);
    foes = Array.from({ length: size }, () => newMon(fitSpecies(ids[Math.floor(Math.random() * ids.length)], lv), lv));
    def = { class: 'SIM', name: 'Rival', lose: ['Good practice!'] };
  } else {
    const t = DATA.trainers[o.foe]; def = { class: t.class, name: t.name, lose: t.lose };
    foes = t.team.map(([sid, l]) => newMon(sid, o.lv || Math.max(l, lv)));
  }
  team = copy; sfx.encounter();
  flashThen(() => startBattle(foes[0], null, { saved, def, foes, copy: copy.slice() }));
}
