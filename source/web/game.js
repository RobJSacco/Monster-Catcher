'use strict';
// ===== Monster Catcher — prototype v0.3 (town, Thornwild Trail, monsters, battles) =====
const TS = 16, VW = 160, VH = 144;
const buf = document.createElement('canvas'); buf.width = VW; buf.height = VH;
const g = buf.getContext('2d'); g.imageSmoothingEnabled = false;
const scr = document.getElementById('screen');
const sc = scr.getContext('2d');
let S = 3; // display scale (device px per game px)

// ---------- sprite helpers ----------
function mk(rows, pal) {
  const h = rows.length, w = rows[0].length;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  for (let j = 0; j < h; j++) {
    if (rows[j].length !== w) console.warn('bad row', j, rows[j]);
    for (let i = 0; i < w; i++) {
      const ch = rows[j][i];
      if (ch !== '.' && pal[ch]) { x.fillStyle = pal[ch]; x.fillRect(i, j, 1, 1); }
    }
  }
  return c;
}
const rev = s => [...s].reverse().join('');
const mir = rows => rows.map(r => r + rev(r));
const flip = rows => rows.map(rev);
const swapRows = (rows, from, rep) => rows.map((r, i) => (i >= from && i - from < rep.length) ? rep[i - from] : r);

// Original companion creature: MOSSLING (leaf sprout critter)
const SPROUT = ['........kkk.....', '.......kgggk....', '......kgggGk....', '......kGGGk.....', '.....kkkGkkk....'];
const MOSS_FRONT = SPROUT.concat(mir([
  '...kkfff',
  '..kfffff', '.kffffff', '.kfkkfff', '.kfkwfff', '.kcffffk', '.kffffff',
  '..kFffff', '...kFFFF', '..kFFkkk', '..kkk...']));
const MOSS_BACK = SPROUT.concat(mir([
  '...kkfff',
  '..kfffff', '.kffffff', '.kffffff', '.kffffff', '.kffffff', '.kFfffff',
  '..kFFfff', '...kFFFF', '..kFFkkk', '..kkk...']));
const MOSS_SIDE = [
  '................', '......kkk.......', '.....kgggk......', '......kgGGk.....',
  '........kkk.....', '.....kkffffkk...', '....kfffffffk...', '...kfffffffffk..',
  '...kfffffkkffk..', '...kfffffkwffk..', '...kfffffffcfk..', '...kFfffffffffk.',
  '....kFFfffffk...', '.....kFFFFFFk...', '.....kFkkkFkk...', '.....kk...kk....'];
const MOSS_PAL = { k: '#1b1b2a', w: '#ffffff', g: '#9be35a', G: '#4f9e2f', f: '#7fd0a0', F: '#4c9a78', c: '#ff94ad' };
function makeMoss() {
  const P = MOSS_PAL;
  const f = mk(MOSS_FRONT, P), b = mk(MOSS_BACK, P), s = mk(MOSS_SIDE, P), l = mk(flip(MOSS_SIDE), P);
  return { down: [f, f, f], up: [b, b, b], right: [s, s, s], left: [l, l, l] };
}

// ---------- palettes / colors ----------
const C = {
  grass: '#8cd062', grassD: '#5fae46', path: '#ead9a4', pathD: '#cfbb84',
  water: '#4b9be0', waterL: '#8fd0f6', waterD: '#2e6aaa',
  k: '#1b1b2a', ui: '#f8f8f0', uiB: '#283048'
};

// ---------- CC0 art atlas (web/assets.js, built by tools/build_atlas.py; see CREDITS.txt) ----------
const IMG = {}, T = {};
const atlasImg = new Image();
function tint(c, deg) { // trainer outfits: rotate the hue of clothing pixels, keep skin and hair (hues 12-50 deg)
  if (!deg) return c;
  const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const x = o.getContext('2d'); x.drawImage(c, 0, 0);
  const d = x.getImageData(0, 0, o.width, o.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    if (!p[i + 3]) continue;
    const r = p[i] / 255, g2 = p[i + 1] / 255, b = p[i + 2] / 255, mx = Math.max(r, g2, b), mn = Math.min(r, g2, b), l = (mx + mn) / 2, dd = mx - mn;
    if (dd < .08) continue;
    const sat = dd / (1 - Math.abs(2 * l - 1));
    let h = mx === r ? ((g2 - b) / dd) % 6 : mx === g2 ? (b - r) / dd + 2 : (r - g2) / dd + 4; h = (h * 60 + 360) % 360;
    if (sat < .25 || (h >= 12 && h <= 50)) continue;
    h = (h + deg) % 360;
    const C2 = (1 - Math.abs(2 * l - 1)) * sat, X2 = C2 * (1 - Math.abs((h / 60) % 2 - 1)), m0 = l - C2 / 2;
    const [r1, g1, b1] = h < 60 ? [C2, X2, 0] : h < 120 ? [X2, C2, 0] : h < 180 ? [0, C2, X2] : h < 240 ? [0, X2, C2] : h < 300 ? [X2, 0, C2] : [C2, 0, X2];
    p[i] = (r1 + m0) * 255; p[i + 1] = (g1 + m0) * 255; p[i + 2] = (b1 + m0) * 255;
  }
  x.putImageData(d, 0, 0); return o;
}
function canvasTile(fn) { const c = document.createElement('canvas'); c.width = c.height = 16; fn(c.getContext('2d')); return c; }
function makeScrubTiles() {
  // sand: pale speckled ground
  T.sand = canvasTile(x => { x.fillStyle = '#ecdca4'; x.fillRect(0, 0, 16, 16); const sp = [[2, 3], [9, 1], [13, 6], [5, 9], [11, 12], [1, 13], [7, 14], [14, 15]]; x.fillStyle = '#d4bf80'; for (const [a, b] of sp) x.fillRect(a, b, 1, 1); x.fillStyle = '#fff6d8'; for (const [a, b] of sp) x.fillRect((a + 4) % 16, (b + 3) % 16, 1, 1); });
  // saw palmetto: dark fan of fronds on grass (solid)
  T.palm = canvasTile(x => {
    x.drawImage(T.grass, 0, 0); x.fillStyle = 'rgba(0,0,0,.22)'; x.beginPath(); x.ellipse(8, 14, 7, 2, 0, 0, 7); x.fill();
    const fan = (len, w, col) => { x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'round'; for (let i = 0; i <= 8; i++) { const an = Math.PI * (.06 + i * .11); x.beginPath(); x.moveTo(8, 13); x.lineTo(8 + Math.cos(an) * len, 13 - Math.sin(an) * len * .95); x.stroke(); } };
    fan(8.5, 3.2, '#16391c'); fan(7.8, 2, '#2f7a34'); fan(5.5, 1, '#6cc25a');
    x.fillStyle = '#6b4a22'; x.fillRect(7, 12, 2, 3);
  });
  // ledge: raised grassy ridge with a shaded face; you can only hop down it
  T.ledge = canvasTile(x => { x.drawImage(T.grass, 0, 0); x.fillStyle = '#c4ec8c'; x.fillRect(0, 7, 16, 2); x.fillStyle = '#4f9a36'; x.fillRect(0, 9, 16, 4); x.fillStyle = '#2b5c20'; x.fillRect(0, 13, 16, 2); x.fillStyle = 'rgba(0,0,0,.15)'; x.fillRect(0, 15, 16, 1); x.fillStyle = '#3a7a2a'; for (let i = 2; i < 16; i += 5) { x.fillRect(i, 10, 1, 3); x.fillRect(i + 1, 11, 1, 2); } });
}
// v0.16 coast art: boulders (R), lighthouse and rock-gym buildings, all drawn in code
function drawBoulder(x, base) { base(x); x.fillStyle = 'rgba(0,0,0,.2)'; x.beginPath(); x.ellipse(8, 13.5, 7, 2.2, 0, 0, 7); x.fill(); x.fillStyle = '#5c5850'; x.beginPath(); x.ellipse(8, 9, 7, 5.5, 0, 0, 7); x.fill(); x.fillStyle = '#9a958a'; x.beginPath(); x.ellipse(7.5, 8.3, 6, 4.5, 0, 0, 7); x.fill(); x.fillStyle = '#c8c3b6'; x.fillRect(4, 6, 4, 2); x.fillRect(5, 5, 2, 1); x.fillStyle = '#6e6a60'; x.fillRect(9, 10, 3, 1); x.fillRect(11, 8, 1, 2); }
function makeCoastArt() {
  T.rock = canvasTile(x => drawBoulder(x, y => y.drawImage(T.sand, 0, 0)));
  const lh = document.createElement('canvas'); lh.width = 48; lh.height = 80; const x = lh.getContext('2d');
  x.fillStyle = 'rgba(0,0,0,.2)'; x.beginPath(); x.ellipse(24, 76, 18, 4, 0, 0, 7); x.fill();
  x.fillStyle = '#283048'; x.fillRect(9, 44, 30, 32); x.fillRect(12, 18, 24, 28); // outline
  for (let i = 0; i < 7; i++) { x.fillStyle = i % 2 ? '#f4f0e6' : '#c8302c'; const y = 20 + i * 8, w = 20 + Math.floor(i * 1.3) * 2; x.fillRect(24 - w / 2, y, w, 8); }
  x.fillStyle = '#7a1a18'; x.fillRect(30, 20, 3, 54); // shade side
  x.fillStyle = '#283048'; x.fillRect(10, 14, 28, 5); x.fillStyle = '#3a3e4c'; x.fillRect(11, 15, 26, 3); // gallery
  x.fillStyle = '#283048'; x.fillRect(15, 3, 18, 12); x.fillStyle = '#ffe860'; x.fillRect(17, 5, 14, 8); x.fillStyle = '#fff8c0'; x.fillRect(20, 6, 6, 5); // lantern
  x.fillStyle = '#c8302c'; x.fillRect(16, 0, 16, 4); x.fillRect(22, -1, 4, 2);
  x.fillStyle = '#4a2c18'; x.fillRect(20, 64, 8, 12); x.fillStyle = '#7a5030'; x.fillRect(21, 65, 6, 11); // door
  IMG.lighthouse = lh;
  const gym = document.createElement('canvas'); gym.width = 80; gym.height = 80; const y = gym.getContext('2d');
  y.drawImage(IMG.houseGreen || IMG.lab, 0, 0);
  const d = y.getImageData(0, 0, 80, 80), q = d.data;
  for (let i = 0; i < q.length; i += 4) { if (!q[i + 3]) continue; const py = Math.floor(i / 4 / 80); if (py < 41) { const l = (q[i] + q[i + 1] + q[i + 2]) / 3; q[i] = l * .95 + 20; q[i + 1] = l * .9 + 14; q[i + 2] = l * .8 + 8; } }
  y.putImageData(d, 0, 0);
  y.fillStyle = '#283048'; y.fillRect(27, 31, 26, 12); y.fillStyle = '#f2b48a'; y.fillRect(28, 32, 24, 10); y.fillStyle = '#c8705a';
  for (let i = 0; i < 5; i++) y.fillRect(31 + i * 4, 34, 2, 7 - Math.abs(i - 2)); y.fillStyle = '#fff'; y.fillRect(29, 33, 4, 1); // coquina-shell gym crest"
  IMG.gymRock = gym;
  // INN exterior (v0.18): same shape in every town, but a teal roof, cream plaster walls, a gold INN sign with a moon, and door lanterns
  const inn = document.createElement('canvas'); inn.width = 80; inn.height = 80; const z = inn.getContext('2d');
  z.drawImage(IMG.healHall, 0, 0);
  const di = z.getImageData(0, 0, 80, 80), w = di.data;
  for (let i = 0; i < w.length; i += 4) { if (!w[i + 3]) continue; const py = Math.floor(i / 4 / 80), l = (w[i] + w[i + 1] + w[i + 2]) / 3;
    if (py < 41) { w[i] = l * .35 + 10; w[i + 1] = l * 1.05 + 40; w[i + 2] = l * .95 + 40; } // teal roof
    else if (l > 60) { w[i] = Math.min(255, l * .55 + 140); w[i + 1] = Math.min(255, l * .5 + 125); w[i + 2] = Math.min(255, l * .4 + 95); } } // cream plaster
  z.putImageData(di, 0, 0);
  z.fillStyle = '#283048'; z.fillRect(19, 25, 42, 15); z.fillStyle = '#f0c030'; z.fillRect(20, 26, 40, 13); z.fillStyle = '#ffe890'; z.fillRect(20, 26, 40, 2);
  z.fillStyle = '#283048'; z.fillRect(27, 22, 1, 4); z.fillRect(52, 22, 1, 4); // hanging chains
  z.fillStyle = '#4a3aa0'; z.beginPath(); z.arc(28, 32.5, 4.5, 0, 7); z.fill(); z.fillStyle = '#f0c030'; z.beginPath(); z.arc(30, 31.5, 4, 0, 7); z.fill(); // crescent moon
  const L = { I: ['111', '010', '010', '010', '111'], N: ['1001', '1101', '1011', '1001', '1001'] }; let lx = 36;
  z.fillStyle = '#283048'; for (const ch of 'INN') { L[ch].forEach((r, ry) => [...r].forEach((c, rx) => { if (c === '1') z.fillRect(lx + rx * 1.5, 29 + ry * 1.5, 1.5, 1.5); })); lx += L[ch][0].length * 1.5 + 2; }
  for (const lx2 of [22, 54]) { z.fillStyle = '#283048'; z.fillRect(lx2, 58, 5, 8); z.fillStyle = '#ffd860'; z.fillRect(lx2 + 1, 59, 3, 6); z.fillStyle = '#fff4c0'; z.fillRect(lx2 + 1, 59, 1, 2); } // lanterns
  IMG.healHall = inn;
}
// v0.25 tiles: orange tree (O), mangrove on water (M), boardwalk planks (B); Grovepoint gym art; lagoon night glow
function drawOrangeTree(x, base) {
  base(x); x.fillStyle = 'rgba(0,0,0,.22)'; x.beginPath(); x.ellipse(8, 14, 6, 2, 0, 0, 7); x.fill();
  x.fillStyle = '#6b4a22'; x.fillRect(7, 10, 2, 5);
  x.fillStyle = '#1f5a26'; x.beginPath(); x.arc(8, 7, 6.5, 0, 7); x.fill(); x.fillStyle = '#3a8a34'; x.beginPath(); x.arc(7.5, 6.5, 5.5, 0, 7); x.fill();
  x.fillStyle = '#5fb048'; x.fillRect(4, 3, 3, 2); x.fillRect(9, 4, 2, 2);
  for (const [a, b] of [[4, 7], [10, 6], [7, 9], [11, 9], [6, 4]]) { x.fillStyle = '#f08a20'; x.fillRect(a, b, 2, 2); x.fillStyle = '#ffc060'; x.fillRect(a, b, 1, 1); }
}
function makeGroveArt() {
  T.orange = canvasTile(x => drawOrangeTree(x, y => y.drawImage(T.grass, 0, 0)));
  T.in.O = canvasTile(x => drawOrangeTree(x, y => y.drawImage(T.in['.'], 0, 0)));
  T.dwater = [0, 1].map(f => canvasTile(x => { x.fillStyle = '#3b3a2c'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#4f4a34'; for (const [a, b] of [[2, 3], [10, 8], [5, 13]]) x.fillRect((a + f * 2) % 14, b, 3, 1); x.fillStyle = '#6a8a3a'; if (f) x.fillRect(12, 2, 2, 1); else x.fillRect(13, 2, 2, 1); }));
  T.cypress = [0, 1].map(v => canvasTile(x => {
    x.fillStyle = '#6a4a34'; x.fillRect(6, 7, 4, 7); x.fillRect(5, 12, 6, 2); x.fillRect(3, 14, 10, 1); x.fillStyle = '#8a6a48'; x.fillRect(7, 7, 1, 7);
    const blob = (a, b, rx, ry, c) => { x.fillStyle = c; x.beginPath(); x.ellipse(a, b, rx, ry, 0, 0, 7); x.fill(); };
    blob(8, v ? 6 : 5, 8, v ? 4.5 : 5, '#24402c'); blob(v ? 9 : 7, v ? 4 : 3, 5.5, 3, '#3c5e38'); blob(v ? 6 : 9, v ? 3 : 2, 2.5, 1.5, '#5c7c48');
    x.fillStyle = '#9aa88a'; for (const [a, b] of v ? [[2, 9], [13, 8]] : [[3, 8], [12, 9], [14, 7]]) x.fillRect(a, b, 1, 3); // hanging moss
  }));
  T.knees = canvasTile(x => { for (const [a, b, h] of [[2, 13, 6], [7, 15, 9], [11, 11, 5], [13, 15, 4]]) { x.fillStyle = '#7a5638'; x.fillRect(a - 1, b - 2, 3, 2); x.fillRect(a, b - h, 1, h); x.fillStyle = '#a8805a'; x.fillRect(a, b - h, 1, 2); x.fillStyle = '#c8c8a0'; x.fillRect(a - 1, b, 3, 1); } });
  T.mangrove = canvasTile(x => {
    x.strokeStyle = '#5a3a20'; x.lineWidth = 1.2; for (const [a, b] of [[3, 15], [6, 13], [10, 13], [13, 15], [8, 15]]) { x.beginPath(); x.moveTo(8, 8); x.quadraticCurveTo((a + 8) / 2, 9, a, b); x.stroke(); }
    x.fillStyle = '#1f4a2a'; x.beginPath(); x.ellipse(8, 6, 7.5, 5.5, 0, 0, 7); x.fill(); x.fillStyle = '#3a7a3a'; x.beginPath(); x.ellipse(7, 5, 6, 4, 0, 0, 7); x.fill();
    x.fillStyle = '#6aa84a'; x.fillRect(4, 3, 2, 1); x.fillRect(9, 2, 3, 1); x.fillRect(6, 6, 2, 1);
  });
  T.wall = canvasTile(x => { // v0.34: coquina block wall (K), Old Fort
    x.fillStyle = '#cbb48a'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#8a7350'; x.fillRect(0, 7, 16, 1); x.fillRect(0, 15, 16, 1); x.fillRect(7, 0, 1, 7); x.fillRect(3, 8, 1, 7); x.fillRect(12, 8, 1, 7);
    x.fillStyle = '#e8d6ae'; x.fillRect(0, 0, 16, 1); x.fillRect(0, 8, 16, 1);
    x.fillStyle = '#a08a62'; for (const [a, b] of [[2, 2], [10, 3], [5, 5], [13, 1], [1, 11], [8, 10], [14, 12], [6, 13], [10, 5]]) x.fillRect(a, b, 1, 1);
  });
  // v0.46: city ground (areas with paved:true draw '.' as pavement and ':' as asphalt road)
  T.pave = canvasTile(x => { x.fillStyle = '#d6d2c8'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#c2bdb2'; x.fillRect(0, 7, 16, 1); x.fillRect(0, 15, 16, 1); x.fillRect(7, 0, 1, 7); x.fillRect(15, 8, 1, 7); x.fillStyle = '#e6e2da'; x.fillRect(0, 0, 7, 1); x.fillRect(8, 8, 7, 1); x.fillStyle = '#b8b2a6'; for (const [a, b] of [[3, 3], [11, 4], [5, 12], [12, 11]]) x.fillRect(a, b, 1, 1); });
  T.road = canvasTile(x => { x.fillStyle = '#6e7280'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#62666f'; for (const [a, b] of [[2, 3], [9, 1], [13, 7], [5, 10], [11, 13], [1, 14], [7, 6]]) x.fillRect(a, b, 2, 1); x.fillStyle = '#7c808c'; for (const [a, b] of [[4, 6], [12, 3], [8, 12], [14, 15]]) x.fillRect(a, b, 1, 1); });
  T.board = canvasTile(x => { x.fillStyle = '#3a6a9a'; x.fillRect(0, 0, 16, 16); for (let i = 0; i < 4; i++) { x.fillStyle = i % 2 ? '#a87a4a' : '#b8885a'; x.fillRect(0, i * 4, 16, 4); x.fillStyle = '#6a4828'; x.fillRect(0, i * 4 + 3, 16, 1); } x.fillStyle = '#5a3a20'; x.fillRect(2, 0, 1, 16); x.fillRect(13, 0, 1, 16); });
  const gym = document.createElement('canvas'); gym.width = 80; gym.height = 80; const y = gym.getContext('2d');
  y.drawImage(IMG.houseGreen || IMG.lab, 0, 0);
  const d = y.getImageData(0, 0, 80, 80), q = d.data;
  for (let i = 0; i < q.length; i += 4) { if (!q[i + 3]) continue; const py = Math.floor(i / 4 / 80); if (py < 41) { const l = (q[i] + q[i + 1] + q[i + 2]) / 3; q[i] = Math.min(255, l * 1.1 + 70); q[i + 1] = l * .6 + 30; q[i + 2] = l * .2; } }
  y.putImageData(d, 0, 0);
  y.fillStyle = '#283048'; y.fillRect(27, 31, 26, 12); y.fillStyle = '#f8f4e8'; y.fillRect(28, 32, 24, 10); // blossom crest
  for (const [a, b] of [[40, 34], [36, 37], [44, 37], [38, 40], [42, 40]]) { y.fillStyle = '#ffffff'; y.fillRect(a - 1, b - 1, 3, 3); y.fillStyle = '#f8c8d8'; y.fillRect(a, b, 1, 1); }
  y.fillStyle = '#f0c030'; y.fillRect(39, 37, 3, 3); y.fillStyle = '#3a8a34'; y.fillRect(30, 34, 3, 2); y.fillRect(48, 38, 3, 2);
  IMG.gymGrove = gym;
  // v0.29: Cape Halcyon gym: white walls, navy roof, rocket crest
  const gl = document.createElement('canvas'); gl.width = 80; gl.height = 80; const z = gl.getContext('2d');
  z.drawImage(IMG.houseGreen || IMG.lab, 0, 0);
  const dl = z.getImageData(0, 0, 80, 80), ql = dl.data;
  for (let i = 0; i < ql.length; i += 4) { if (!ql[i + 3]) continue; const py = Math.floor(i / 4 / 80), l = (ql[i] + ql[i + 1] + ql[i + 2]) / 3; if (py < 41) { ql[i] = l * .35 + 10; ql[i + 1] = l * .45 + 20; ql[i + 2] = l * .8 + 60; } else { ql[i] = Math.min(255, l * .5 + 130); ql[i + 1] = Math.min(255, l * .5 + 130); ql[i + 2] = Math.min(255, l * .5 + 140); } }
  z.putImageData(dl, 0, 0);
  z.fillStyle = '#283048'; z.fillRect(27, 31, 26, 12); z.fillStyle = '#1a2040'; z.fillRect(28, 32, 24, 10); // night-sky crest
  z.fillStyle = '#f4f4f8'; z.fillRect(39, 33, 3, 6); z.fillRect(40, 32, 1, 1); z.fillStyle = '#e04028'; z.fillRect(38, 37, 1, 2); z.fillRect(42, 37, 1, 2);
  z.fillStyle = '#f8c040'; z.fillRect(39, 39, 3, 2); z.fillStyle = '#fff'; for (const [a, b] of [[31, 34], [47, 33], [33, 39], [49, 39]]) z.fillRect(a, b, 1, 1); // rocket + stars
  IMG.gymLaunch = gl;
  // v0.46: Starlight City gym: violet stage hall, gold marquee lights, star crest
  const gs = document.createElement('canvas'); gs.width = 80; gs.height = 80; const s5 = gs.getContext('2d');
  s5.drawImage(IMG.houseGreen || IMG.lab, 0, 0);
  const ds = s5.getImageData(0, 0, 80, 80), qs = ds.data;
  for (let i = 0; i < qs.length; i += 4) { if (!qs[i + 3]) continue; const py = Math.floor(i / 4 / 80), l = (qs[i] + qs[i + 1] + qs[i + 2]) / 3; if (py < 41) { qs[i] = l * .55 + 50; qs[i + 1] = l * .25 + 12; qs[i + 2] = l * .7 + 70; } else { qs[i] = Math.min(255, l * .9 + 30); qs[i + 1] = l * .8 + 18; qs[i + 2] = l * .9 + 40; } }
  s5.putImageData(ds, 0, 0);
  s5.fillStyle = '#283048'; s5.fillRect(24, 30, 32, 14); s5.fillStyle = '#2a1040'; s5.fillRect(25, 31, 30, 12); // marquee board
  for (let k = 0; k < 8; k++) { s5.fillStyle = k % 2 ? '#f8e070' : '#fff8d0'; s5.fillRect(26 + k * 4, 31, 2, 1); s5.fillRect(26 + k * 4, 42, 2, 1); }
  s5.fillStyle = '#f0d070'; s5.fillRect(39, 33, 2, 8); s5.fillRect(36, 36, 8, 2); s5.fillRect(37, 34, 1, 1); s5.fillRect(42, 34, 1, 1); s5.fillRect(37, 39, 1, 1); s5.fillRect(42, 39, 1, 1); // star
  s5.fillStyle = '#fff'; s5.fillRect(39, 36, 2, 2);
  IMG.gymStage = gs;
  // v0.46 WONDERWORLD park art (Starlight City): castle (7x7 tiles), sky wheel (5x5), recoloured fair stalls
  const cs = document.createElement('canvas'); cs.width = 112; cs.height = 112; const c6 = cs.getContext('2d');
  const tri = (x0, y0, x1, y1, x2, y2, col) => { c6.fillStyle = col; c6.beginPath(); c6.moveTo(x0, y0); c6.lineTo(x1, y1); c6.lineTo(x2, y2); c6.fill(); };
  const wall = (x, y, w, h) => { c6.fillStyle = '#283048'; c6.fillRect(x - 1, y - 1, w + 2, h + 2); c6.fillStyle = '#f4ecdc'; c6.fillRect(x, y, w, h); c6.fillStyle = '#d8ccb4'; for (let yy = y + 6; yy < y + h; yy += 7) c6.fillRect(x, yy, w, 1); c6.fillStyle = '#fffaf0'; c6.fillRect(x, y, w, 2); };
  wall(4, 56, 104, 54);                                       // curtain wall
  for (let x = 4; x < 108; x += 8) { c6.fillStyle = '#283048'; c6.fillRect(x - 1, 49, 6, 8); c6.fillStyle = '#f4ecdc'; c6.fillRect(x, 50, 4, 7); } // battlements
  wall(6, 34, 20, 76); wall(86, 34, 20, 76); wall(38, 22, 36, 88); // towers + keep
  tri(3, 36, 16, 6, 29, 36, '#283048'); tri(5, 35, 16, 9, 27, 35, '#c860a8'); tri(16, 9, 27, 35, 18, 35, '#8a3a90');
  tri(83, 36, 96, 6, 109, 36, '#283048'); tri(85, 35, 96, 9, 107, 35, '#c860a8'); tri(96, 9, 107, 35, 98, 35, '#8a3a90');
  tri(34, 24, 56, -4, 78, 24, '#283048'); tri(36, 23, 56, 0, 76, 23, '#7a5ac0'); tri(56, 0, 76, 23, 60, 23, '#4a3a90');
  for (const [x, y] of [[16, 4], [96, 4], [56, -2]]) { c6.fillStyle = '#5a4030'; c6.fillRect(x, y - 0, 1, 6); c6.fillStyle = '#f0d070'; c6.fillRect(x + 1, y + 1, 5, 3); }
  c6.fillStyle = '#2a3a70'; for (const [x, y] of [[13, 46], [13, 64], [93, 46], [93, 64], [47, 34], [61, 34], [47, 52], [61, 52]]) { c6.fillRect(x, y, 5, 8); c6.fillStyle = '#f8e070'; c6.fillRect(x + 1, y + 1, 3, 2); c6.fillStyle = '#2a3a70'; }
  c6.fillStyle = '#283048'; c6.fillRect(44, 76, 24, 36); c6.fillStyle = '#3a2a50'; c6.fillRect(46, 80, 20, 32); c6.beginPath(); c6.arc(56, 80, 10, Math.PI, 0); c6.fill(); // gate
  c6.fillStyle = '#c8a040'; for (let x = 48; x < 66; x += 4) c6.fillRect(x, 78, 1, 34); for (let y = 84; y < 112; y += 5) c6.fillRect(46, y, 20, 1);
  c6.fillStyle = '#f0d070'; c6.fillRect(55, 64, 2, 8); c6.fillRect(52, 67, 8, 2); // star crest
  IMG.castle = cs;
  const wh = document.createElement('canvas'); wh.width = 80; wh.height = 80; const w6 = wh.getContext('2d');
  w6.strokeStyle = '#6a6a7a'; w6.lineWidth = 3; w6.beginPath(); w6.moveTo(40, 36); w6.lineTo(22, 79); w6.moveTo(40, 36); w6.lineTo(58, 79); w6.stroke();
  w6.strokeStyle = '#283048'; w6.lineWidth = 4; w6.beginPath(); w6.arc(40, 36, 31, 0, 7); w6.stroke(); w6.strokeStyle = '#e8e8f4'; w6.lineWidth = 2; w6.beginPath(); w6.arc(40, 36, 31, 0, 7); w6.stroke();
  w6.lineWidth = 1; w6.strokeStyle = '#b8b8cc'; for (let k = 0; k < 8; k++) { const t = k * Math.PI / 4; w6.beginPath(); w6.moveTo(40, 36); w6.lineTo(40 + Math.cos(t) * 31, 36 + Math.sin(t) * 31); w6.stroke(); }
  const cab = ['#e8445a', '#f0a030', '#f0d040', '#4ab860', '#3a8ed0', '#7a5ac0', '#e070b0', '#40c0c0'];
  for (let k = 0; k < 8; k++) { const t = k * Math.PI / 4 + .2, x = Math.round(40 + Math.cos(t) * 31), y = Math.round(36 + Math.sin(t) * 31); w6.fillStyle = '#283048'; w6.fillRect(x - 4, y - 2, 8, 7); w6.fillStyle = cab[k]; w6.fillRect(x - 3, y - 1, 6, 5); w6.fillStyle = '#fff'; w6.fillRect(x - 2, y, 2, 1); }
  w6.fillStyle = '#283048'; w6.fillRect(37, 33, 7, 7); w6.fillStyle = '#f0d070'; w6.fillRect(38, 34, 5, 5);
  w6.fillStyle = '#283048'; w6.fillRect(16, 74, 48, 6); w6.fillStyle = '#a87a4a'; w6.fillRect(17, 75, 46, 4); // base deck
  IMG.wheel = wh;
  const restall = (sw) => { const c = document.createElement('canvas'); c.width = IMG.stall.width; c.height = IMG.stall.height; const x = c.getContext('2d'); x.drawImage(IMG.stall, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height), q = d.data; for (let i = 0; i < q.length; i += 4) { if (!q[i + 3] || Math.floor(i / 4 / c.width) > 48) continue; const [r, g2, b] = [q[i], q[i + 1], q[i + 2]]; if (r > b + 50 && r > g2 + 20) { const o = sw(r, g2, b); q[i] = o[0]; q[i + 1] = o[1]; q[i + 2] = o[2]; } }
    x.putImageData(d, 0, 0); return c; };
  IMG.stallPink = restall((r, g2, b) => [r, Math.round(b * .7 + 30), Math.round(g2 * 1.1 + 40)]);
  IMG.stallBlue = restall((r, g2, b) => [Math.round(b * .8 + 30), Math.round(g2 * .9 + 20), r]);
  // v0.46 Starlight City buildings (code-drawn): flat-roof city blocks with window grids, awnings and sign bands
  const city = (wT, hT, o) => { const W = wT * 16, H = hT * 16, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const top = o.top || 6; x.fillStyle = '#283048'; x.fillRect(1, top, W - 2, H - top);
    x.fillStyle = o.wall; x.fillRect(2, top + 1, W - 4, H - top - 2); x.fillStyle = o.wall2; x.fillRect(2, H - 20, W - 4, 19); // ground floor band
    x.fillStyle = o.roof; x.fillRect(0, top - 3, W, 5); x.fillStyle = '#283048'; x.fillRect(0, top + 2, W, 1);  // parapet
    for (let yy = top + 7; yy < H - 26; yy += 12) for (let xx = 6; xx < W - 10; xx += 10) { x.fillStyle = '#283048'; x.fillRect(xx, yy, 7, 8); x.fillStyle = o.glass || '#9fd0f0'; x.fillRect(xx + 1, yy + 1, 5, 6); x.fillStyle = '#e8f6ff'; x.fillRect(xx + 1, yy + 1, 2, 2); }
    if (o.sign) { x.fillStyle = '#283048'; x.fillRect(W / 2 - o.sign.length * 2.5 - 3, H - 30, o.sign.length * 5 + 6, 9); x.fillStyle = o.signBg || '#f8e070'; x.fillRect(W / 2 - o.sign.length * 2.5 - 2, H - 29, o.sign.length * 5 + 4, 7); x.fillStyle = '#283048'; x.font = 'bold 6px monospace'; x.textAlign = 'center'; x.fillText(o.sign, W / 2, H - 23.5); }
    if (o.awn) for (let k = 0; k < W - 4; k += 6) { x.fillStyle = (k / 6) % 2 ? '#ffffff' : o.awn; x.fillRect(2 + k, H - 21, 6, 4); }
    x.fillStyle = '#283048'; x.fillRect(W / 2 - 6, H - 16, 12, 16); x.fillStyle = o.door || '#5a3a28'; x.fillRect(W / 2 - 5, H - 15, 10, 15); x.fillStyle = '#9fd0f0'; x.fillRect(W / 2 - 3, H - 13, 6, 5);
    if (o.shopWin) { x.fillStyle = '#283048'; x.fillRect(5, H - 15, W / 2 - 14, 10); x.fillRect(W / 2 + 9, H - 15, W / 2 - 14, 10); x.fillStyle = '#bfe4f8'; x.fillRect(6, H - 14, W / 2 - 16, 8); x.fillRect(W / 2 + 10, H - 14, W / 2 - 16, 8); }
    return c; };
  IMG.aptPeach = city(5, 6, { wall: '#f0c8a0', wall2: '#d8a880', roof: '#a86a48' });
  IMG.aptBlue = city(5, 6, { wall: '#a8c8e8', wall2: '#88a8c8', roof: '#4a6a98' });
  IMG.aptMint = city(5, 5, { wall: '#b8e0c8', wall2: '#98c0a8', roof: '#4a8a68', top: 10 });
  IMG.deptStore = city(8, 7, { wall: '#f4ecdc', wall2: '#e0d0b0', roof: '#7a5ac0', sign: 'DEPT STORE', awn: '#7a5ac0', shopWin: true, glass: '#c8b8f0' });
  IMG.cafe = city(5, 5, { wall: '#f8e0d0', wall2: '#e8c0b0', roof: '#c85a48', sign: 'CAFE', awn: '#e8445a', shopWin: true, top: 14 });
  IMG.seedShop = city(5, 5, { wall: '#e0ecc8', wall2: '#c0d4a0', roof: '#4a8a3a', sign: 'SEEDS', awn: '#4ab860', shopWin: true, top: 14 });
  // v0.59 Sugarsand: pastel cottages, sea oats, sandcastle
  const cot = (wall, roof) => { const c = document.createElement('canvas'); c.width = 80; c.height = 80; const x = c.getContext('2d'); x.drawImage(IMG.houseRed, 0, 0);
    const d = x.getImageData(0, 0, 80, 80), q = d.data; for (let i = 0; i < q.length; i += 4) { if (!q[i + 3]) continue; const l = (q[i] + q[i + 1] + q[i + 2]) / 3; if (l < 70) continue; const col = Math.floor(i / 4 / 80) < 41 ? roof : wall, k = .55 + l / 400; q[i] = Math.min(255, col[0] * k); q[i + 1] = Math.min(255, col[1] * k); q[i + 2] = Math.min(255, col[2] * k); }
    x.putImageData(d, 0, 0); return c; };
  IMG.cotPink = cot([255, 210, 220], [96, 190, 196]); IMG.cotBlue = cot([194, 226, 250], [240, 240, 244]);
  IMG.cotMint = cot([206, 244, 218], [246, 140, 130]); IMG.cotLemon = cot([255, 242, 178], [120, 150, 214]);
  IMG.boutique = city(5, 5, { wall: '#f0d8f0', wall2: '#d8b8d8', roof: '#a85aa0', sign: 'GIFTS', awn: '#c860a8', shopWin: true, top: 14 });
  // v0.56 Prairieton: brick campus, bat tower, sunken round-barn gym, bison
  IMG.library = city(6, 6, { wall: '#c87860', wall2: '#a85c48', roof: '#5a4a68', sign: 'LIBRARY', glass: '#f4e4a0', top: 12 });
  IMG.labHall = city(6, 5, { wall: '#c87860', wall2: '#a85c48', roof: '#3a7a7a', sign: 'LAB', glass: '#9ae8d8', top: 10 });
  IMG.lectureHall = city(7, 5, { wall: '#c87860', wall2: '#a85c48', roof: '#8a5a3a', sign: 'HALL', top: 12 });
  const bt = document.createElement('canvas'); bt.width = 48; bt.height = 96; const bx = bt.getContext('2d');
  bx.fillStyle = 'rgba(0,0,0,.2)'; bx.fillRect(4, 92, 42, 4); bx.fillStyle = '#283048'; bx.fillRect(8, 26, 32, 68); bx.fillStyle = '#c87860'; bx.fillRect(9, 27, 30, 66);
  bx.fillStyle = '#a85c48'; for (let y = 32; y < 92; y += 6) bx.fillRect(9, y, 30, 1);
  bx.fillStyle = '#283048'; bx.fillRect(6, 12, 36, 16); bx.fillStyle = '#e8dcc0'; bx.fillRect(7, 13, 34, 14); bx.fillStyle = '#201a28'; for (let a = 11; a < 38; a += 10) bx.fillRect(a, 16, 6, 11);
  bx.fillStyle = '#283048'; bx.beginPath(); bx.moveTo(3, 14); bx.lineTo(24, 0); bx.lineTo(45, 14); bx.fill(); bx.fillStyle = '#5a4a68'; bx.beginPath(); bx.moveTo(8, 12); bx.lineTo(24, 2); bx.lineTo(40, 12); bx.fill();
  bx.fillStyle = '#201a28'; bx.fillRect(18, 76, 12, 18);
  IMG.batTower = bt;
  const gk = document.createElement('canvas'); gk.width = 80; gk.height = 64; const k = gk.getContext('2d');
  k.fillStyle = 'rgba(0,0,0,.25)'; k.beginPath(); k.ellipse(40, 58, 40, 7, 0, 0, 7); k.fill();
  k.fillStyle = '#283048'; k.fillRect(5, 24, 70, 36); k.fillStyle = '#b0503c'; k.fillRect(6, 25, 68, 34); k.fillStyle = '#8a3828'; for (let a = 12; a < 74; a += 8) k.fillRect(a, 25, 1, 34);
  k.fillStyle = '#283048'; k.beginPath(); k.ellipse(40, 26, 40, 24, 0, Math.PI, 0); k.fill(); k.fillStyle = '#7a5230'; k.beginPath(); k.ellipse(40, 25, 38, 22, 0, Math.PI, 0); k.fill(); k.fillStyle = '#d8b888'; k.fillRect(3, 24, 74, 3);
  k.fillStyle = '#283048'; k.fillRect(36, 0, 8, 7); k.fillStyle = '#d8b888'; k.fillRect(38, 2, 4, 3);
  k.fillStyle = '#283048'; k.fillRect(31, 38, 18, 22); k.fillStyle = '#e8d8b0'; k.fillRect(32, 39, 16, 20); k.fillStyle = '#7a5230'; k.fillRect(39, 39, 2, 20);
  k.fillStyle = '#283048'; k.fillRect(31, 29, 18, 7); k.fillStyle = '#d8b888'; k.fillRect(32, 30, 16, 5); k.fillStyle = '#7a5230'; k.fillRect(38, 31, 4, 3);
  IMG.gymSink = gk;
  T.bison = [0, 1].map(v => canvasTile(x => { const fx = (a, w) => v ? 16 - a - w : a; const r = (a, b, w, h, c) => { x.fillStyle = c; x.fillRect(fx(a, w), b, w, h); };
    r(3, 13, 11, 2, 'rgba(0,0,0,.2)'); r(3, 6, 8, 7, '#3a2418'); r(8, 4, 6, 8, '#2a1a12'); r(12, 7, 4, 6, '#3a2418'); r(13, 6, 1, 2, '#e8dcc0'); r(4, 7, 5, 2, '#6a4428'); r(4, 12, 2, 3, '#2a1a12'); r(10, 12, 2, 3, '#2a1a12'); r(14, 9, 1, 1, '#000'); }));
  // v0.51 Bigwater: dike slopes, sugar cane, reeds, tackle barn, gauge hut
  T.dike = [0, 1, 2].map(v => canvasTile(x => {
    const col = v === 0 ? ['#2f6424', '#3f7a2c', '#54903a', '#6cab48'] : v === 1 ? ['#8fc85c', '#74b04a', '#589a3a', '#3c7229'] : ['#5a9a3a', '#5a9a3a', '#4f8c34', '#4f8c34'];
    for (let i = 0; i < 4; i++) { x.fillStyle = col[i]; x.fillRect(i * 4, 0, 4, 16); }
    x.fillStyle = 'rgba(0,0,0,.16)'; for (const [a, b] of [[2, 3], [9, 6], [5, 11], [13, 13], [11, 1]]) x.fillRect(a, b, 1, 3);
    x.fillStyle = 'rgba(255,255,200,.28)'; for (const [a, b] of [[3, 3], [10, 6], [6, 11], [14, 13]]) x.fillRect(a, b, 1, 2);
  }));
  T.cane = [0, 1].map(v => canvasTile(x => {
    x.fillStyle = '#7a6a30'; x.fillRect(0, 0, 16, 16);
    for (let i = 0; i < 5; i++) { const a = i * 3 + 1 + v, top = (i * 5 + v * 3) % 4; x.fillStyle = '#4a7a24'; x.fillRect(a, top, 2, 16 - top); x.fillStyle = '#a8c848'; x.fillRect(a, top, 1, 12 - top); x.fillStyle = '#d8d870'; x.fillRect(a, 7 + (i % 2) * 3, 2, 1); x.fillStyle = '#86b838'; x.fillRect(a - 1, top + 1, 1, 3); x.fillRect(a + 2, top + 3, 1, 3); }
  }));
  T.reeds = [0, 1].map(v => canvasTile(x => {
    for (const [a, h] of v ? [[2, 9], [5, 12], [9, 8], [13, 11]] : [[3, 11], [7, 8], [11, 13], [14, 7]]) { x.fillStyle = '#4f7a2a'; x.fillRect(a, 16 - h, 1, h); x.fillStyle = '#8ab04a'; x.fillRect(a + 1, 18 - h, 1, h - 3); x.fillStyle = '#7a4a24'; x.fillRect(a, 16 - h, 1, 3); }
  }));
  const barn = document.createElement('canvas'); barn.width = 80; barn.height = 80; const bn = barn.getContext('2d');
  bn.drawImage(IMG.houseGreen || IMG.lab, 0, 0);
  const db = bn.getImageData(0, 0, 80, 80), qb = db.data;
  for (let i = 0; i < qb.length; i += 4) { if (!qb[i + 3]) continue; const py = Math.floor(i / 4 / 80), l = (qb[i] + qb[i + 1] + qb[i + 2]) / 3; if (py < 41) { qb[i] = l * .5 + 60; qb[i + 1] = l * .8 + 50; qb[i + 2] = l * .8 + 70; } else { qb[i] = Math.min(255, l * .8 + 70); qb[i + 1] = l * .35 + 12; qb[i + 2] = l * .25 + 10; } }
  bn.putImageData(db, 0, 0);
  bn.fillStyle = '#283048'; bn.fillRect(24, 29, 32, 15); bn.fillStyle = '#f4ecd0'; bn.fillRect(25, 30, 30, 13); // bass sign
  bn.fillStyle = '#2f7a5a'; bn.beginPath(); bn.ellipse(38, 37, 10, 4.5, 0, 0, 7); bn.fill(); bn.beginPath(); bn.moveTo(46, 37); bn.lineTo(52, 32); bn.lineTo(52, 42); bn.fill(); bn.fillStyle = '#e8f4c8'; bn.fillRect(31, 39, 12, 1); bn.fillStyle = '#283048'; bn.fillRect(31, 35, 2, 2);
  IMG.gymBarn = barn;
  const gh = document.createElement('canvas'); gh.width = 48; gh.height = 48; const h = gh.getContext('2d');
  h.fillStyle = 'rgba(0,0,0,.2)'; h.fillRect(3, 45, 44, 3); h.fillStyle = '#283048'; h.fillRect(4, 14, 40, 32); h.fillStyle = '#d8d4c4'; h.fillRect(5, 15, 38, 30);
  h.fillStyle = '#283048'; h.fillRect(1, 8, 46, 10); h.fillStyle = '#6a7a8a'; h.fillRect(2, 9, 44, 8); h.fillStyle = '#8a9aaa'; h.fillRect(2, 9, 44, 2);
  h.fillStyle = '#283048'; h.fillRect(19, 29, 11, 17); h.fillStyle = '#6a4828'; h.fillRect(20, 30, 9, 16); h.fillStyle = '#283048'; h.fillRect(8, 24, 8, 9); h.fillRect(33, 24, 8, 9); h.fillStyle = '#9fd0f0'; h.fillRect(9, 25, 6, 7); h.fillRect(34, 25, 6, 7);
  h.fillStyle = '#283048'; h.fillRect(35, 0, 2, 9); h.fillStyle = '#e04838'; h.fillRect(37, 1, 6, 4); // wind flag
  IMG.gauge = gh;
  // v0.52 Cowpen Prairie: dry grass, burned ground, saw palmetto, cattle, lightning-split pine
  const spots = (x, col, list, w = 1, h = 1) => { x.fillStyle = col; for (const [a, b] of list) x.fillRect(a, b, w, h); };
  const ground = (base, lo, hi) => canvasTile(x => { x.fillStyle = base; x.fillRect(0, 0, 16, 16); spots(x, lo, [[2, 3], [10, 5], [6, 11], [13, 13]], 1, 2); spots(x, hi, [[3, 3], [11, 5], [7, 11], [14, 13]]); });
  T.dry = ground('#b9b866', '#94974a', '#d8d28a'); T.ash = ground('#6a5e50', '#4a4038', '#8c8070');
  const blades = (base, dark, mid, tip, from) => canvasTile(x => { if (base) { x.fillStyle = base; x.fillRect(0, 0, 16, 16); }
    for (let i = 0; i < 8; i++) { const a = i * 2 + (i % 3 ? 0 : 1), top = from + (i * 5) % 4; x.fillStyle = dark; x.fillRect(a, top + 2, 2, 14 - top); x.fillStyle = mid; x.fillRect(a, top, 1, 13 - top); x.fillStyle = tip; x.fillRect(a, top, 1, 2); } });
  T.wire = blades('#b9b866', '#7a7430', '#a89c44', '#ecdc94', 3); T.wireTop = blades(null, '#7a7430', '#a89c44', '#ecdc94', 10);
  T.stubble = blades('#6a5e50', '#201a16', '#38302a', '#74a040', 4); T.stubbleTop = blades(null, '#201a16', '#38302a', '#74a040', 10);
  T.palmetto = [0, 1].map(v => canvasTile(x => { x.fillStyle = '#8c8c48'; x.fillRect(0, 0, 16, 16);
    for (const [cx, cy] of v ? [[5, 6], [11, 11], [12, 3]] : [[10, 7], [4, 12], [3, 3]]) for (let k = 0; k < 7; k++) { const t = Math.PI * (1 + k / 6); x.strokeStyle = k % 2 ? '#3f6e2c' : '#6c9a3e'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(cx, cy + 3); x.lineTo(cx + Math.cos(t) * 6, cy + 3 + Math.sin(t) * 7); x.stroke(); } }));
  T.dirt = ground('#c9a268', '#a8824e', '#e4c48c');
  T.dryLedge = canvasTile(x => { x.fillStyle = '#b9b866'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#8a6a38'; x.fillRect(0, 6, 16, 7); x.fillStyle = '#e4d490'; x.fillRect(0, 4, 16, 3); x.fillStyle = '#5c4220'; x.fillRect(0, 12, 16, 2); spots(x, '#5c4220', [[3, 8], [8, 9], [13, 8]], 1, 3); });
  T.cow = [['#8a4a26', '#b86c38'], ['#e8dcc4', '#fff6e4'], ['#3a2c28', '#5c4840']].map(([c, hi], v) => canvasTile(x => {
    x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(2, 13, 12, 2); x.fillStyle = '#283048'; x.fillRect(2, 5, 12, 8); x.fillRect(3, 12, 2, 3); x.fillRect(11, 12, 2, 3);
    x.fillStyle = c; x.fillRect(3, 6, 10, 6); x.fillStyle = hi; x.fillRect(3, 6, 10, 2);
    const hx = v === 1 ? 9 : 1; x.fillStyle = '#283048'; x.fillRect(hx, 3, 6, 7); x.fillStyle = c; x.fillRect(hx + 1, 4, 4, 5); x.fillStyle = '#e8a890'; x.fillRect(hx + 1, 8, 4, 1);
    x.fillStyle = '#fff'; x.fillRect(hx - 1, 2, 2, 2); x.fillRect(hx + 5, 2, 2, 2); x.fillRect(hx - 1, 1, 1, 1); x.fillRect(hx + 6, 1, 1, 1); spots(x, '#1a1410', [[hx + 2, 5], [hx + 4, 5]]); }));
  const lp = document.createElement('canvas'); lp.width = 32; lp.height = 48; const lq = lp.getContext('2d');
  lq.fillStyle = 'rgba(0,0,0,.22)'; lq.fillRect(6, 44, 22, 3);
  lq.fillStyle = '#3a2418'; lq.fillRect(11, 14, 10, 32); lq.fillStyle = '#8a5a34'; lq.fillRect(12, 15, 8, 30); lq.fillStyle = '#b07c4c'; lq.fillRect(12, 15, 2, 30);
  lq.fillStyle = '#e8c890'; lq.fillRect(15, 8, 2, 30); lq.fillStyle = '#1a100a'; lq.fillRect(16, 6, 1, 28); // the split
  for (const [a, b, rx, ry] of [[7, 14, 7, 5], [25, 11, 7, 5], [6, 25, 5, 4], [23, 4, 6, 4], [9, 6, 5, 3]]) { lq.fillStyle = '#20422a'; lq.beginPath(); lq.ellipse(a, b, rx, ry, 0, 0, 7); lq.fill(); lq.fillStyle = '#44703a'; lq.beginPath(); lq.ellipse(a - 1, b - 1, rx - 2, ry - 2, 0, 0, 7); lq.fill(); }
  IMG.lonePine = lp;
  // v0.53 Sandpine Scrub: white dune sand, twisted sand pines, low scrub oak, ant-lion pits, side ledges, fire tower
  T.wsand = ground('#e8dfc4', '#cfc3a0', '#fbf6e4');
  T.wiregrass = blades('#e8dfc4', '#6e7c52', '#98a474', '#e0e4b8', 4); T.wiregrassTop = blades(null, '#6e7c52', '#98a474', '#e0e4b8', 10);
  const oats = (x, ground) => { if (ground) x.drawImage(T.wsand, 0, 0); for (let [a, b, h] of [[3, 15, 9], [6, 14, 11], [9, 15, 8], [12, 13, 9], [14, 15, 6]]) { if (!ground) h = Math.min(h, 5); x.strokeStyle = '#9aa858'; x.lineWidth = 1; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a, b - h / 2, a + 2, b - h); x.stroke(); x.fillStyle = '#c89c48'; x.fillRect(a + 1, b - h - 1, 2, ground ? 3 : 1); } };
  T.seaoats = canvasTile(x => oats(x, true)); T.seaoatsTop = canvasTile(x => oats(x, false));
  T.sea = [0, 1].map(v => canvasTile(x => { x.fillStyle = '#48b8a0'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#7ad4bc'; x.fillRect(2 + v * 3, 4, 5, 1); x.fillRect(9 - v * 3, 11, 4, 1); x.fillStyle = '#35a08c'; x.fillRect(8 + v * 2, 7, 4, 1); })); // v0.59 green Gulf water
  T.sandcastle = canvasTile(x => { x.drawImage(T.wsand, 0, 0); const b = (a, c, w, h) => { x.fillStyle = '#8a7048'; x.fillRect(a - 1, c - 1, w + 2, h + 2); x.fillStyle = '#e8d098'; x.fillRect(a, c, w, h); }; b(2, 9, 12, 5); b(2, 5, 3, 4); b(11, 5, 3, 4); b(6, 3, 4, 6); x.fillStyle = '#6a5030'; x.fillRect(7, 11, 2, 3); x.fillStyle = '#e8445a'; x.fillRect(8, 0, 3, 2); });
  T.sandpine = [0, 1, 2].map(v => canvasTile(x => { x.fillStyle = 'rgba(80,60,30,.25)'; x.fillRect(3, 13, 11, 2);
    x.strokeStyle = '#6a4a2c'; x.lineWidth = 2; x.beginPath(); x.moveTo(8, 15); x.quadraticCurveTo(v === 1 ? 4 : 12, 10, v === 2 ? 6 : 9, 4); x.stroke();
    for (const [a, b, r] of [[[5, 4, 4], [11, 7, 4], [9, 2, 3]], [[10, 4, 4], [4, 7, 4], [7, 2, 3]], [[5, 5, 4], [11, 4, 4], [8, 9, 3]]][v]) {
      x.fillStyle = '#24442c'; x.beginPath(); x.ellipse(a, b, r + 1, r * .8, 0, 0, 7); x.fill(); x.fillStyle = '#4e7a46'; x.beginPath(); x.ellipse(a - 1, b - 1, r - 1, r * .5, 0, 0, 7); x.fill(); } }));
  T.scrubBush = [0, 1].map(v => canvasTile(x => { for (const [a, b, r] of v ? [[5, 11, 4], [11, 7, 4], [4, 4, 3]] : [[10, 11, 4], [5, 7, 4], [12, 4, 3]]) {
    x.fillStyle = '#4a5a30'; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); x.fillStyle = '#8a9a52'; x.beginPath(); x.arc(a - 1, b - 1, r - 2, 0, 7); x.fill(); } }));
  T.oak = [0, 1].map(v => canvasTile(x => { x.fillStyle = 'rgba(80,60,30,.3)'; x.fillRect(2, 13, 13, 3); x.fillStyle = '#1c3a24'; x.beginPath(); x.arc(8, 8, 8, 0, 7); x.fill();
    for (const [a, b, r] of v ? [[5, 5, 4], [11, 8, 3], [6, 11, 3]] : [[10, 5, 4], [5, 8, 3], [9, 11, 3]]) { x.fillStyle = '#356a38'; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); x.fillStyle = '#5c9448'; x.beginPath(); x.arc(a - 1, b - 1, r - 2, 0, 7); x.fill(); } }));
  const funnel = (rings) => canvasTile(x => { for (const [r, c] of rings) { x.fillStyle = c; x.beginPath(); x.arc(8, 8, r, 0, 7); x.fill(); } });
  T.pit = funnel([[8, '#d4c49a'], [6, '#bda878'], [4, '#9c855a'], [2, '#4a3a22']]);
  T.pitRim = funnel([[6, '#d8c9a0'], [3, '#c2ad7e']]);
  T.sideLedge = canvasTile(x => { x.fillStyle = '#fbf6e4'; x.fillRect(8, 0, 4, 16); x.fillStyle = '#b08c54'; x.fillRect(3, 0, 6, 16); x.fillStyle = '#6a4e26'; x.fillRect(3, 0, 2, 16); spots(x, '#6a4e26', [[6, 2], [6, 7], [6, 12]], 2, 2); });
  const ft = document.createElement('canvas'); ft.width = 48; ft.height = 80; const f = ft.getContext('2d');
  f.fillStyle = 'rgba(80,60,30,.25)'; f.fillRect(6, 75, 38, 4);
  f.strokeStyle = '#3c3830'; f.lineWidth = 3; f.beginPath(); f.moveTo(8, 78); f.lineTo(16, 26); f.moveTo(40, 78); f.lineTo(32, 26); f.stroke();
  f.lineWidth = 1.5; f.beginPath(); for (let y = 30; y < 70; y += 13) { const i = (y - 26) * .15; f.moveTo(15 - i, y); f.lineTo(33 + i + 2, y + 13); f.moveTo(33 + i, y); f.lineTo(15 - i - 2, y + 13); } f.stroke();
  f.fillStyle = '#283048'; f.fillRect(9, 8, 30, 20); f.fillStyle = '#c8c0a8'; f.fillRect(11, 14, 26, 12); f.fillStyle = '#9fd0f0'; for (let a = 13; a < 36; a += 8) f.fillRect(a, 16, 6, 7);
  f.fillStyle = '#a8442c'; f.beginPath(); f.moveTo(5, 14); f.lineTo(24, 2); f.lineTo(43, 14); f.fill();
  f.fillStyle = '#283048'; f.fillRect(19, 66, 11, 14); f.fillStyle = '#6a4828'; f.fillRect(20, 67, 9, 13);
  IMG.fireTower = ft;
  // v0.54 Silverrun: clear spring water, paddock horses, boat kiosk, glass-bottom boat, costume tail on a line
  T.spring = [0, 1, 2].map(v => canvasTile(x => { x.fillStyle = '#6fd6d0'; x.fillRect(0, 0, 16, 16);
    x.fillStyle = '#9ae8d8'; for (const [a, b, w] of [[[2, 3, 5], [9, 12, 4]], [[8, 5, 6], [1, 11, 4]], [[4, 8, 4], [10, 2, 3]]][v]) x.fillRect(a, b, w, 2);
    if (v === 1) { x.fillStyle = '#3c9c78'; for (const [a, h] of [[3, 5], [5, 7], [7, 4]]) x.fillRect(a, 16 - h, 1, h); }
    if (v === 2) { x.fillStyle = '#2a6c84'; x.fillRect(8, 9, 5, 2); x.fillRect(13, 8, 1, 4); x.fillStyle = 'rgba(20,80,90,.25)'; x.fillRect(9, 13, 5, 1); } }));
  T.horse = [['#8a4a26', '#3a2418'], ['#d8b878', '#f4ecd0'], ['#4a3a34', '#1a120e']].map(([c, mane], v) => canvasTile(x => {
    x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(2, 14, 12, 2); if (v === 1) { x.translate(16, 0); x.scale(-1, 1); }
    x.fillStyle = '#283048'; x.fillRect(4, 6, 11, 6); x.fillRect(4, 11, 3, 4); x.fillRect(11, 11, 3, 4); x.fillRect(2, 1, 5, 9); x.fillRect(1, 2, 4, 4);
    x.fillStyle = c; x.fillRect(5, 7, 9, 4); x.fillRect(5, 11, 1, 3); x.fillRect(12, 11, 1, 3); x.fillRect(3, 2, 3, 7); x.fillRect(2, 3, 2, 2);
    x.fillStyle = mane; x.fillRect(6, 2, 2, 6); x.fillRect(14, 7, 2, 6); x.fillStyle = '#1a1410'; x.fillRect(3, 3, 1, 1); }));
  const art = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); return c; };
  IMG.kiosk = art(48, 48, x => { x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(5, 44, 40, 4); x.fillStyle = '#283048'; x.fillRect(6, 18, 36, 28);
    x.fillStyle = '#e8dcc0'; x.fillRect(8, 20, 32, 24); x.fillStyle = '#283048'; x.fillRect(13, 24, 22, 11); x.fillStyle = '#9fd0f0'; x.fillRect(15, 26, 18, 7); x.fillStyle = '#8a5a2e'; x.fillRect(11, 35, 26, 3);
    for (let i = 0; i < 6; i++) { x.fillStyle = i % 2 ? '#f4f0e6' : '#2a9ab0'; x.fillRect(3 + i * 7, 8, 7, 12); x.fillRect(4 + i * 7, 20, 5, 2); } x.fillStyle = '#283048'; x.fillRect(3, 6, 42, 3); });
  IMG.glassBoat = art(48, 32, x => { x.fillStyle = 'rgba(10,60,80,.28)'; x.beginPath(); x.ellipse(27, 27, 18, 4, 0, 0, 7); x.fill(); // shadow far below the hull
    x.fillStyle = '#283048'; x.beginPath(); x.moveTo(1, 10); x.lineTo(47, 10); x.lineTo(40, 22); x.lineTo(8, 22); x.fill();
    x.fillStyle = '#f4f0e6'; x.beginPath(); x.moveTo(4, 12); x.lineTo(44, 12); x.lineTo(39, 20); x.lineTo(9, 20); x.fill(); x.fillStyle = '#c8302c'; x.fillRect(5, 14, 38, 2);
    x.fillStyle = '#283048'; x.fillRect(10, 2, 2, 9); x.fillRect(36, 2, 2, 9); x.fillStyle = '#2a9ab0'; x.fillRect(7, 0, 34, 4);
    x.fillStyle = '#9fe8e0'; x.fillRect(18, 7, 12, 4); });
  IMG.tailLine = art(32, 32, x => { x.fillStyle = '#6a4a2c'; x.fillRect(2, 6, 2, 25); x.fillRect(28, 6, 2, 25); x.fillStyle = '#283048'; x.fillRect(2, 8, 28, 1);
    x.fillStyle = '#283048'; x.fillRect(11, 8, 10, 15); x.fillRect(8, 21, 16, 7); x.fillStyle = '#38b09a'; x.fillRect(12, 9, 8, 13); x.fillRect(9, 22, 6, 5); x.fillRect(17, 22, 6, 5);
    x.fillStyle = '#c0f0d8'; for (const [a, b] of [[13, 11], [16, 13], [14, 16], [17, 18], [13, 20]]) x.fillRect(a, b, 2, 1); });
  // v0.58 Falling Waters: limestone cliff, stone steps, green sink water
  T.cliff = [0, 1].map(v => canvasTile(x => { x.fillStyle = '#a89878'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#c4b494'; for (const y of [1, 6, 11]) x.fillRect(0, y, 16, 2); x.fillStyle = '#6c5c48'; for (const y of [4, 9, 15]) x.fillRect(0, y, 16, 1); for (const [a, b] of v ? [[3, 1], [11, 6], [6, 11]] : [[9, 1], [4, 6], [13, 11]]) x.fillRect(a, b, 1, 4); x.fillStyle = '#5a7a3c'; x.fillRect(v ? 2 : 10, 5, 3, 1); }));
  T.steps = canvasTile(x => { x.fillStyle = '#b8ac90'; x.fillRect(0, 0, 16, 16); for (let i = 0; i < 16; i += 4) { x.fillStyle = '#e0d6bc'; x.fillRect(i, 0, 2, 16); x.fillStyle = '#6c604c'; x.fillRect(i + 3, 0, 1, 16); } });
  T.grock = canvasTile(x => drawBoulder(x, () => {}));
  T.gwater = [0, 1].map(v => canvasTile(x => { x.fillStyle = '#2f7a5c'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#4a9a70'; x.fillRect(2 + v * 3, 4, 5, 1); x.fillRect(9 - v * 3, 11, 4, 1); x.fillStyle = '#226048'; x.fillRect(8 + v * 2, 7, 4, 1); }));
  // v0.57 Longleaf Trail: tall straight pines (some tapped for turpentine), pitcher plants
  T.longleaf = [0, 1, 2].map(v => art(16, 28, x => { x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(4, 25, 11, 3);
    x.fillStyle = '#2a1810'; x.fillRect(5, 7, 6, 20); x.fillStyle = '#8a5030'; x.fillRect(6, 8, 4, 18); x.fillStyle = '#b06c40'; x.fillRect(6, 8, 1, 18); x.fillStyle = '#5a3020'; for (let y = 11; y < 26; y += 4) x.fillRect(6, y + (v & 1), 4, 1);
    if (v === 2) { x.fillStyle = '#e8d8a8'; for (let k = 0; k < 3; k++) { x.fillRect(6, 17 + k * 2, 1, 1); x.fillRect(7, 18 + k * 2, 2, 1); x.fillRect(9, 17 + k * 2, 1, 1); } }
    for (const [a, b, r] of [[5, 7 + v, 5], [11, 6, 5], [8, 4, 4 + (v & 1)]]) { x.fillStyle = '#173c24'; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); x.fillStyle = '#2f6a34'; x.beginPath(); x.arc(a - 1, b - 1, r - 2, 0, 7); x.fill(); x.fillStyle = '#6ca04a'; x.fillRect(a - 2, b - 3, 1, 2); x.fillRect(a, b - 2, 1, 2); x.fillRect(a + 2, b - 1, 1, 2); } }));
  T.pitcher = [0, 1].map(v => canvasTile(x => { x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(2, 13, 12, 2);
    for (const [a, top] of v ? [[2, 5], [6, 2], [11, 6]] : [[3, 3], [8, 6], [11, 2]]) { x.fillStyle = '#283a20'; x.fillRect(a - 1, top + 2, 5, 13 - top); x.fillStyle = '#8ab848'; x.fillRect(a, top + 2, 3, 12 - top); x.fillStyle = '#a8303c'; x.fillRect(a + 1, top + 4, 1, 9 - top); x.fillRect(a - 1, top, 5, 2); x.fillStyle = '#e8d858'; x.fillRect(a, top + 2, 3, 1); } }));
  // v0.55 Spring Run: ferns (tall grass), rope swing on a leaning cypress
  const fern = (bg, n) => canvasTile(x => { if (bg) { x.fillStyle = bg; x.fillRect(0, 0, 16, 16); }
    for (const [a, b] of n) { x.strokeStyle = '#2c6a34'; x.lineWidth = 1; x.beginPath(); x.moveTo(a, b + 7); x.lineTo(a, b); x.stroke();
      for (let k = 0; k < 3; k++) { const w = 2 + k; x.fillStyle = k ? '#3f8a40' : '#8ccc58'; x.fillRect(a - w, b + k * 2 + 1, w, 1); x.fillRect(a + 1, b + k * 2 + 1, w, 1); x.fillRect(a - w - 1, b + k * 2 + 2, 1, 1); x.fillRect(a + w + 1, b + k * 2 + 2, 1, 1); } } });
  T.fern = fern('#6cac48', [[4, 1], [12, 3], [8, 8]]); T.fernTop = fern(null, [[4, 9], [12, 9]]);
  IMG.ropeSwing = art(32, 48, x => { x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(2, 44, 14, 3);
    x.fillStyle = '#3a2418'; x.fillRect(4, 8, 7, 38); x.fillStyle = '#7a5030'; x.fillRect(5, 9, 5, 36); x.fillStyle = '#3a2418'; x.fillRect(9, 10, 20, 4); x.fillStyle = '#7a5030'; x.fillRect(9, 11, 19, 2);
    x.fillStyle = '#e8d8a8'; x.fillRect(25, 14, 1, 20); x.fillStyle = '#c8302c'; x.fillRect(22, 34, 7, 3);
    for (const [a, b, r] of [[7, 7, 7], [16, 5, 5]]) { x.fillStyle = '#20422a'; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); x.fillStyle = '#4e7a46'; x.beginPath(); x.arc(a - 1, b - 1, r - 3, 0, 7); x.fill(); } });
}
// night at the lagoon: the water sparkles blue-green (strongest near you, as if your steps stir it)
let lastCam = [0, 0, 0, 0];
function drawLagoonGlow(ox, oy, x0, y0) {
  const tt = time; g.save(); g.globalCompositeOperation = 'lighter';
  for (let y = y0; y <= y0 + 10; y++) for (let x = x0; x <= x0 + 11; x++) {
    const t = tileAt(x, y); if (t !== '~' && t !== 'M') continue;
    const d = Math.hypot(x - player.x, y - player.y), near = Math.max(0, 1 - d / 3.5);
    if (near > 0) for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) { // soft glow ring where your steps stir the water
      const px = (player.px + 8) / TS, py = (player.py + 8) / TS, dd = Math.hypot(x + (sx + .5) / 4 - px, y + (sy + .5) / 4 - py), n2 = Math.max(0, 1 - dd / 3);
      if (n2 > 0) { g.fillStyle = `rgba(20,130,150,${(n2 * n2 * .6 * (.85 + .15 * Math.sin(tt * 3 + sx + sy))).toFixed(2)})`; g.fillRect(x * TS - ox + sx * 4, y * TS - oy + sy * 4, 4, 4); } }
    for (let k = 0; k < 5; k++) {
      const h = Math.sin(x * 12.9898 + y * 78.233 + k * 37.7) * 43758.5453, f = h - Math.floor(h), f2 = (f * 97.13) % 1;
      const tw = Math.sin(tt * (1.2 + f * 2.5) + f * 40) * .5 + .5, a = tw * (.35 + near);
      if (a < .3) continue;
      const sz = near > .45 ? 2 : 1;
      g.fillStyle = `rgba(${near > .3 ? '120,255,240' : '60,200,255'},${Math.min(1, a).toFixed(2)})`;
      g.fillRect(x * TS - ox + Math.floor(f * 15), y * TS - oy + Math.floor(f2 * 15), sz, sz);
    }
  }
  g.restore();
}
function makeIndoorTiles() {
  const floor = x => { x.fillStyle = '#e8dcc0'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#d6c8a6'; x.fillRect(0, 0, 8, 8); x.fillRect(8, 8, 8, 8); x.fillStyle = '#c4b28c'; x.fillRect(0, 15, 16, 1); x.fillRect(15, 0, 1, 16); };
  T.in = {
    '.': canvasTile(floor),
    W: canvasTile(x => { x.fillStyle = '#b8a6d8'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#9a86c0'; x.fillRect(0, 12, 16, 4); x.fillStyle = '#d6cbec'; x.fillRect(0, 0, 16, 2); x.fillStyle = '#7c68a4'; x.fillRect(0, 15, 16, 1); }),
    C: canvasTile(x => { floor(x); x.fillStyle = '#8a5a2e'; x.fillRect(0, 4, 16, 12); x.fillStyle = '#c08a50'; x.fillRect(0, 2, 16, 4); x.fillStyle = '#5c3a1c'; x.fillRect(0, 15, 16, 1); }),
    Q: canvasTile(x => { floor(x); x.fillStyle = '#5a6070'; x.fillRect(2, 2, 12, 13); x.fillStyle = '#9ad4f0'; x.fillRect(4, 4, 8, 6); x.fillStyle = '#d0f0ff'; x.fillRect(5, 5, 3, 2); x.fillStyle = '#3a3e4c'; x.fillRect(4, 12, 8, 2); x.fillStyle = '#48c058'; x.fillRect(11, 12, 1, 1); }),
    V: canvasTile(x => { floor(x); x.fillStyle = '#283048'; x.fillRect(1, 1, 14, 14); x.fillStyle = '#e04838'; x.fillRect(3, 3, 10, 5); x.fillStyle = '#4890e8'; x.fillRect(3, 8, 10, 3); x.fillStyle = '#fff'; x.fillRect(7, 4, 2, 6); x.fillStyle = '#f0b830'; x.fillRect(4, 12, 2, 2); x.fillRect(10, 12, 2, 2); }),
    U: canvasTile(x => { for (let i = 0; i < 4; i++) { x.fillStyle = i % 2 ? '#a08060' : '#c4a47c'; x.fillRect(0, i * 4, 16, 4); } x.fillStyle = '#6c5038'; x.fillRect(0, 0, 1, 16); x.fillRect(15, 0, 1, 16); }),
    p: canvasTile(x => { floor(x); x.fillStyle = '#a0603a'; x.fillRect(4, 10, 8, 5); x.fillStyle = '#2f7a34'; x.beginPath(); x.arc(8, 7, 5, 0, 7); x.fill(); x.fillStyle = '#5fbf4a'; x.fillRect(6, 4, 2, 2); x.fillRect(9, 6, 2, 2); }),
    t: canvasTile(x => { floor(x); x.fillStyle = '#a06a38'; x.fillRect(0, 3, 16, 9); x.fillStyle = '#c88c50'; x.fillRect(0, 3, 16, 2); x.fillStyle = '#6c4420'; x.fillRect(1, 12, 2, 3); x.fillRect(13, 12, 2, 3); }),
    m: canvasTile(x => { floor(x); x.fillStyle = '#c04848'; x.fillRect(1, 3, 14, 10); x.fillStyle = '#e07070'; x.fillRect(2, 4, 12, 1); x.fillRect(2, 11, 12, 1); }),
    R: canvasTile(x => drawBoulder(x, floor)),
    '~': canvasTile(x => { x.fillStyle = '#5a3a20'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#2a78b0'; x.fillRect(1, 2, 14, 12); x.fillStyle = '#78b8e0'; x.fillRect(3, 5, 4, 1); x.fillRect(9, 10, 4, 1); }), // v0.51 live well
    G: canvasTile(x => { x.fillStyle = '#b8a6d8'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#9a86c0'; x.fillRect(0, 12, 16, 4); x.fillStyle = '#7c68a4'; x.fillRect(0, 15, 16, 1); // framed wall map
      x.fillStyle = '#6c4420'; x.fillRect(1, 1, 14, 12); x.fillStyle = '#6fb0d8'; x.fillRect(2, 2, 12, 10); x.fillStyle = '#9ccc7a'; x.fillRect(3, 2, 8, 3); x.fillRect(8, 4, 4, 7); x.fillStyle = '#c03028'; x.fillRect(10, 8, 1, 1); x.fillStyle = '#f0c030'; x.fillRect(10, 10, 1, 1); }),
  };
}
function cut(r, x = 0, y = 0, w = r[2], h = r[3]) { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(atlasImg, r[0] + x, r[1] + y, w, h, 0, 0, w, h); return c; }
// character sheets: 4 frames x 4 rows (down, right, up, left), 16x32 each; game frames 0=stand, 1/2=steps
function makeHuman(name, filter) {
  const r = ATLAS[name], o = {};
  ['down', 'right', 'up', 'left'].forEach((d, row) => { o[d] = [0, 1, 3].map(f => tint(cut(r, f * 16, row * 32, 16, 32), filter)); });
  o.tall = true; return o;
}
function initArt() {
  for (const k in ATLAS) IMG[k] = cut(ATLAS[k]);
  T.grass = IMG.grass; T.tall = IMG.tall; T.tallTop = IMG.tallTop; T.sign = IMG.sign; T.bush = IMG.bush;
  T.flower = [IMG.flower0, IMG.flower1]; T.water = [IMG.water0, IMG.water1];
  Object.assign(SPR, { player: makeHuman('player'), elder: makeHuman('elder'), girl: makeHuman('girl'), boy: makeHuman('boy'),
    birder: makeHuman('boy', 100), beach: makeHuman('girl', 170), bugkid: makeHuman('boy', 220), ranger: makeHuman('player', 115) });
  makeScrubTiles(); makeIndoorTiles(); makeCoastArt(); makeGroveArt(); SPR.nurse = makeHuman('nurse');
  Object.assign(SPR, { sailor: makeHuman('boy', 190), hiker: makeHuman('elder', 75), keeper: makeHuman('girl', 300), keeper2: makeHuman('girl', 240), grower: makeHuman('girl', 60), picker: makeHuman('boy', 40) });
  monSprites();
}
// Edge "lips": in this tileset the 3x3 ring pieces belong on the grass tiles around water/paths,
// with a 2x2 inner block for concave corners. Draw per 8x8 quarter. A = 3x3 ring, I = 2x2 inner block.
function lipTile(A, I, isK, x, y, dx, dy) {
  for (let qy = 0; qy < 2; qy++) for (let qx = 0; qx < 2; qx++) {
    const ex = qx ? 1 : -1, ey = qy ? 1 : -1;
    const h = isK(x + ex, y), v = isK(x, y + ey), d = isK(x + ex, y + ey);
    if (!h && !v && !d) continue;
    let img = A, tx, ty;
    if (h && v) { img = I; tx = qx; ty = qy; }
    else if (h) { tx = qx ? 0 : 2; ty = 1; }
    else if (v) { tx = 1; ty = qy ? 0 : 2; }
    else { tx = qx ? 0 : 2; ty = qy ? 0 : 2; }
    g.drawImage(img, tx * 16 + qx * 8, ty * 16 + qy * 8, 8, 8, dx + qx * 8, dy + qy * 8, 8, 8);
  }
}

// ---------- areas (maps) ----------
let MW, MH, map, signs, buildings, treeQ, AREA, areaName;
let fillMap = null;
function fill(x, y, w, h, ch) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (fillMap[j] && i >= 0 && i < fillMap[0].length) fillMap[j][i] = ch; }
function newArea(w, h) { const m = []; for (let y = 0; y < h; y++) m.push(new Array(w).fill('.')); fillMap = m; return m; }
function buildTown() {
  const W = 32, H = 28, m = newArea(W, H);
  fill(0, 0, W, 2, 'T'); fill(0, H - 2, W, 2, 'T'); fill(0, 0, 2, H, 'T'); fill(W - 2, 0, 2, H, 'T');
  fill(15, 0, 2, 2, ','); // route north gap
  fill(13, 2, 6, 1, ',');
  fill(15, 2, 2, 23, ':');            // main N-S path
  fill(12, 10, 8, 6, ':');            // plaza
  fill(0, 15, 5, 2, ':'); fill(5, 15, 7, 1, ':'); // v0.49: west road to Canefield Road (Route 3)
  fill(14, 12, 4, 2, '*');            // plaza flower bed
  fill(7, 8, 1, 2, ':'); fill(7, 9, 8, 1, ':');     // lab walkway
  fill(7, 21, 1, 2, ':'); fill(7, 22, 8, 1, ':');   // home walkway
  fill(24, 18, 1, 1, ':'); fill(17, 18, 8, 1, ':'); // green house walkway
  fill(17, 24, 8, 1, ':');            // INN walkway
  fill(21, 3, 7, 4, '~'); fill(22, 7, 5, 1, '~');   // pond
  fill(3, 23, 4, 1, 'F'); fill(8, 23, 3, 1, 'F'); fill(20, 13, 1, 4, 'F'); fill(27, 13, 2, 1, 'F');
  fill(11, 3, 2, 2, 'T'); fill(19, 22, 2, 2, 'T'); fill(2, 2, 1, 3, 'T'); fill(28, 9, 2, 2, 'T');
  for (const [a, b] of [[3, 8], [4, 9], [11, 13], [11, 14], [20, 10], [21, 11], [9, 15], [10, 16], [26, 19], [27, 18], [4, 16], [3, 24], [12, 20], [13, 19], [18, 6], [19, 7], [27, 11]]) m[b][a] = '*';
  return {
    name: 'PALM HAVEN', MW: W, MH: H, map: m, route: null, start: [7, 22], // save recovery = the new-game spawn
    signs: [
      { x: 11, y: 10, text: ['PALM HAVEN', 'A quiet town where little things grow.'] },
      { x: 17, y: 3, text: ['NORTH: Thornwild Trail', 'Wild monsters roam the tall grass. Bring a partner!'] },
      { x: 9, y: 8, text: ['SPROUT LAB', 'Research on creature growth and habitats.'] },
      { x: 20, y: 7, text: ['PALM HAVEN POND', 'Please do not feed the Driplets.'] },
      { x: 27, y: 23, text: ['INN', 'Free healing for every monster. Ask about forgotten moves!'] },
      { x: 7, y: 13, text: ['ACORN MARKET', 'Seed Pods, medicine and Skill Seeds.'] },
    ],
    buildings: [
      { x: 5, y: 16, w: 5, h: 5, art: 'houseRed', door: [7, 20], home: true },
      { x: 22, y: 13, w: 5, h: 5, art: 'houseGreen', door: [24, 17], text: ['It\'s locked. A note: "Gone fishing at the pond."'] },
      { x: 22, y: 19, w: 5, h: 5, art: 'healHall', door: [24, 23], enter: ['center', 5, 7] },
      { x: 2, y: 9, w: 5, h: 6, art: 'stall', door: [4, 14], shop: 'acorn_market' },
      { x: 5, y: 3, w: 5, h: 5, art: 'lab', door: [7, 7], text: ['The doors won\'t open.', 'A sign reads: "Closed today. Out collecting samples!"'] },
    ],
    npcs: [
      ['elder', 21, 9, ['Driplets splash around this pond every spring.', 'Your MOSSLING looks healthy. Good care!']],
      ['girl', 13, 15, ['Oh! A MOSSLING!', 'It follows you everywhere. So cute!']],
      ['boy', 18, 4, ['The tall grass up north is full of wild monsters.', 'Some only come out at night!']],
    ],
    exit(nx, ny) {
      if (ny < 0 && nx >= 15 && nx <= 16) return ['trail', nx + 4, AREAS.trail.MH - 1];
      if (nx < 0 && ny >= 15 && ny <= 16) return ['cane', AREAS.cane.MW - 1, ny];
    },
  };
}
// Thornwild Trail (v0.10): saw-palmetto scrub maze, 40x60. Legend: T tree/bush, Y saw palmetto, . grass,
// , tall grass, : dirt path, ; sand, ~ water, F fence, L ledge (hop down only), * flowers.
// Two ways north from the entrance: a tall-grass maze (west) or Ranger's Walk with trainers (east);
// ledges on the far east are a one-way shortcut back south. Trainers come from data/trainers.json.
function buildTrail() {
  const ROWS = [
    'TTTTTTTTTTTTTTTTTTT::TTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTT::TTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTT:::::::::TTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTT:::::::::TTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTT::.......TTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTT::.,,,,..TTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTT::.,,,,..TTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTT::.......TTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTT::TTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTT::....;;;;;~~~~~~~~~~~~TTTTT',
    'TTT,,,TTTTTT::....;;;;;~~~~~~~~~~~~TTTTT',
    'TTT,,,TTTTTT::....;;;;;~~~~~~~~~~~~TTTTT',
    'TTT,,,TTTTTT::::::;;;;;~~~~~~~~~~~~TTTTT',
    'TTT,,,TTTTTT::....;;;;;~~~~~~~~~~~~TTTTT',
    'TTT.........::,,,.;;;;;~~~~~~~~~~~~TTTTT',
    'TTT.**......::,,,.;;;;;~~~~~~~~~~~;;;TTT',
    'TTTTTTTTTTTT::,,,.;;;;;~~~~~~~~~~~;;;TTT',
    'TTTTTTTTTTTT::,,,.;;;;;;;;;;;;;;;;;;;TTT',
    'TTTTTTTTTTT.::TTTTTTTTT;;;;;;;;;;;;;;TTT',
    'TTTTTTTTTTTT::TTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TT..........::,,,,,,....,,,,,.........TT',
    'TT...*......::,,,,,,.*..,,,,,..*......TT',
    'TT....*.....::,,,,,,.............*....TT',
    'TT.::::::::::::::::::::::::::::::::::.TT',
    'TT.::::::::::::::::::::::::::::::::::.TT',
    'TTT.....,,............................TT',
    'TTT,,,,,,,,,,TTTTTTTTTTTTTT.::.F.....TTT',
    'TTT,,,,,,,,,,TTTTTTTTTTTTTT.::.F....YTTT',
    'TTT,,,,,,,,YYTTTTTTTTTTTTTTY::.F.....TTT',
    'TT.T,,TT,,,YYTTTTTTTTTTTTTTY::.F.....TTT',
    'TT.T,,TT,,,,,TTTTTTTTTTTTTT.::.FLLLLLTTT',
    'TT.T,,TT,,,,,TT;;;;;;;;;;;;.::.F.....TTT',
    'TT.T,,,,,,,,,TT;;;;;;;;;;;;.::.F.....TTT',
    'TT.T,,,,,,TT,TT;~~~~~~~~~;T.::.F,,...TTT',
    'TT.T,,,,,,TT,TT;~~~~~~~~~;T.::.F,,...TTT',
    'TT.T,,,Y,,TT,TT;~~~~~~~~~;T.::YF,,...TTT',
    'TT.,,,,Y,,TT,TT;~~~~~~~~~TT.::YF.....TTT',
    'TTT,,,,,,,,,,TT;~~~~~~~~~TT.::.F.....TTT',
    'TTT,TTT,,,,,,TT;~~~~~~~~~TT.::.FLLLLLTTT',
    'TTT,TTT,,,,,,TT;~~~~~~~~~TT.::.F.....TTT',
    'TTT,,,,,,,,,,TT;~~~~~~~~~TT.::.F...,,TTT',
    'TTT,,,,,,YYY,TTTT~~~~~~~TTT.::.F...,,TTT',
    'TTT,,,,,,YYY,TTTTTTTTTTTTTTY::.FY..,,TTT',
    'TTT,,,,,,,,,,TTTTTTTTTTTTTT.::.F.....TTT',
    'TTTTT,,,,,,,,TTTTTTTTTTTTTT.::.F.....TTT',
    'TTTTT,,,,,,,,TTTTTTTTTTTTTT.::.FLLLLLTTT',
    'TTT,,,,,,,,,,TTTTTTTTTTTTTT.::.F.....TTT',
    'TT......,,..................::.......TTT',
    'TT......::::::::::::::::::::::::......TT',
    'TT......::::::::::::::::::::::::......TT',
    'TT.................::.......YY........TT',
    'TT.................::.......YY........TT',
    'TT.,,,,,...........::..*..,,,,,,,,....TT',
    'TT.,,,,,....*......::.....,,,,,,,,....TT',
    'TT.,,,,,.....*.....::.....,,,,,,,,....TT',
    'TT.,,,,,..TT.......::.....,,,,,,,,....TT',
    'TTTTTT....TT....*..::...*.........TTTTTT',
    'TTTTTT.............::.............TTTTTT',
    'TTTTTTTTTTTTTTTTTTT::TTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTT::TTTTTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = m.length;
  return {
    name: 'THORNWILD TRAIL', MW: W, MH: H, map: m, route: 'thornwild', start: [19, 56],
    signs: [
      { x: 21, y: 56, text: ['THORNWILD TRAIL', 'NORTH: Beacon Inlet Road.  SOUTH: Palm Haven.'] },
      { x: 17, y: 47, text: ['WEST: Tall grass. Wild monsters everywhere!', "EAST: Ranger's Walk. Local trainers love a battle."] },
      { x: 33, y: 26, text: ['LEDGES AHEAD', 'Hop down for a quick way back south. No climbing up!'] },
      { x: 17, y: 11, text: ['SANDBAR COVE', 'Beachcombers welcome. Please leave the shells for others.'] },
      { x: 20, y: 5, text: ['NORTH: Beacon Inlet Road', 'Ranger station ahead.'] },
    ],
    buildings: [],
    npcs: [
      ['girl', 15, 52, ['Weaken a wild monster before you throw a SEED POD.', "It's much easier to catch!"]],
      ['boy', 24, 50, ['Trainers battle anyone who walks into their line of sight.', 'Sneak past them through the tall grass if you want!']],
      ['elder', 5, 22, ['Wild monsters change with the hour.', 'Fluffy birds by day, glowing moths by night.']],
    ],
    exit(nx, ny) {
      if (ny >= H && nx >= 19 && nx <= 20) return ['town', nx - 4, 0];
      if (ny < 0 && nx >= 19 && nx <= 20) return ['gate', nx - 10, AREAS.gate.MH - 1];
    },
  };
}
// v0.49 CANEFIELD ROAD (Route 3): Palm Haven west toward Bigwater. A farm road washed out by a side canal and a
// raised bridge force a detour through the cane field, the burned field and the pump yard. Draft: design/maps/cane.py.
function buildCane() {
  const ROWS = [
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTT~~TTTTTTTTTTTTTTTT~~....,,,,..,,,T..,,,,,TT',
    'TT,,.........~~;;;;;;;;;;;;;;;;~~....,,,T..,,,T..,,,,,TT',
    'TT,,.........~~;,,,,,,;;;;;;;;;BB.......T.....T.......TT',
    'TT~~~~.......~~;,,,,,,;;;;;;;;;BB.......T.............TT',
    'TT~~~~.......~~;,,,,,,;;;;;;;;;~~.,T,,,,,,,,,,.,,,,,,.TT',
    'TT...........~~;;;;;;;;;;;;;;;;~~.,T,,,,,,,,,,T,,,,,,.TT',
    'TT...........~~;;;;;;;;;;;;;;;;~~~~~~~~BB~~~~~~~~~~~..TT',
    'TT...........~~TTTTTTT;;;;TTTTT~~~~~~~~BB~~~~~~~~~~~..TT',
    'TT...........~~;;;;;;;;;;;;;;;;~~.....................TT',
    'TT...........~~;;;;;;;;;;,,,,,;~~.....................TT',
    'TT...........~~;;;;;;;;;;,,,,,;~~TTTTTTTTTLLLLLLLTTT..TT',
    'TT......FFFFF~~;;;;;;;;;;;;;;;~~~~~RR.............,,,,TT',
    'TT...........~~;;;;;;;;;;;;;;;;~~~~~..............,,,,TT',
    'TT:::::::::::~~:::::::::::::::;~~~~.::::::::::::::::::::',
    'TT:::::::::::~~:::::::::::::::;~~~~.::::::::::::::::::::',
    '::::::...::..~~;;;;;;;;;;;;;;;;~~~~~..................TT',
    '::::::...::..~~;;;;;;;;;;;;;;;~~~~~...................TT',
    'TT.......::..~~;;;;;;;;;;;;;;R;~~~~R..................TT',
    'TT.......::..~~;;;;;;;;;;;;;;;;~~TTTTTTTTTTT...TTTTTTTTT',
    'TT.......::..~~,,,,,,,,,,,,,,,,~~.....................TT',
    'TT.......::..~~,,,,,,,,,,,,,,,,~~,,,,,.........,,,,,,,TT',
    'TT.,,,,,.::..~~,,,,,,,,,,,,,,,,~~,,,,,.........,,,,,,,TT',
    'TT.,,,,,.::..~~;;;;;;;;;;;;;;;;~~,,,,,~~~~~~~~~,,,,,,,TT',
    'TT.,,,,,.::..~~;;;;;;;;;,,,,;;;~~,,,,,~~~~~~~~~,,,,,,,TT',
    'TT.,,,,,.::..~~;;;;;;;;;,,,,;;;~~,,,,,~~~~~~~~~,,,,,,,TT',
    'TT.,,,,,.::::BB;;,,,;;;;;;;;;;;~~,,,,,~~~~~~~~~,,,,,,,TT',
    'TT.,,,,,..:::BB;;,,,;;;;;;;;;;;~~,,,,,.........,,,,,,,TT',
    'TT.,,,,,.....~~;;;;;;;;;;;;;;;;~~,,,,,,,,,,,,,,,,,,,,,TT',
    'TT...........~~;;;;;;;;;;;;;;;;~~,,,,,,,,,,,,,,,,,,,,,TT',
    'TT...........~~;;;;;;;;;;;;;;;;~~,,,,,,,,,,,,,,,,,,,,,TT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'CANEFIELD ROAD', MW: W, MH: H, map: m, route: 'cane', start: [52, 15], noBypass: [[55, 15], [0, 17]],
    signs: [
      { x: 38, y: 14, text: ['ROAD WASHED OUT', 'To BIGWATER: cross at the farm bridge, north of the field.'] },
      { x: 11, y: 11, text: ['PUMP STATION 3', 'Painted marks show the water level, year by year.'] },
      { x: 27, y: 14, text: ['BRIDGE RAISED', 'Cross at the sluice gate, south. Burn season: October to March.'] },
    ],
    buildings: [{ x: 6, y: 7, w: 5, h: 5, art: 'houseGreen', door: [8, 11], text: ['The pump house is locked.', 'Through the window, a gauge needle sits far below its red line.'] }],
    npcs: [
      ['grower', 20, 18, ['Burning clears the dry leaves off.', 'The cane does not mind.']],
      ['boy', 50, 4, ['A stalk just blinked at me!', 'I am not making it up!']],
    ],
    exit(nx, ny) {
      if (nx >= W && ny >= 15 && ny <= 16) return ['town', 0, ny];
      if (nx < 0 && ny >= 17 && ny <= 18) return ['bigwater', AREAS.bigwater.MW - 1, ny + 13];
    },
  };
}
// v0.50 CYPRESS RIVER (Route 4): Beacon Inlet west toward Bigwater. Side creeks cut both banks, so the park boardwalk
// crosses the river three times. Z cypress in water, k cypress knees. Draft: design/maps/lox.py.
function buildLox() {
  const ROWS = [
    'ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZkZZZ~~~ZZZZZZZZZZZZZZZ',
    'ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ~~~ZZZZZZZZZZZZZZZZZ',
    'ZZZZZZZZZZZZZ.ZZZZZZZZZZZZZZZ~~~ZZZZZZZZZZZZZZZZZZZZ',
    'ZZZZZZZZZZ.Z...ZZk,ZZZZZZZZ.~~~ZZZZZ.kkZZZZZZZZ..kZZ',
    'ZZZZZZZZZ......ZZk,.ZZ......~~~ZkZZk::,,,::.......ZZ',
    'ZZZZZZZZ..::::::,,,:::::::::ZZ~~~ZZk:ZZZZZ:.ZZZ...ZZ',
    'ZZZZZZZZkk:....Zk,ZZZ......:ZZZ~~~k.:ZZZZk:..Zkk.ZZZ',
    'ZZZZZZZZ..:ZZZZZZ.ZZkLLLLLL:ZZZk~~~.:.Zkkk:..ZZZZZZZ',
    'ZZZZZZZZ..:kZZZZk.kZk......:ZZZZZ~~~:kZkkZ:..ZZZZZZZ',
    'ZZZZZZZZ..:kZZZkk.ZZk......:.ZkZkZ~~:ZZkkZ:ZZkZZ...Z',
    'ZZZZZZZZk,,ZZZZ...ZZk......:.ZkZZZ~~:.ZkkZ,,ZZ.....Z',
    'ZZZZZZZZk,,ZZZZ...ZZkk.:::::.ZZZZ...:.Zkkk,,k......Z',
    'ZZZZZZZZZ,,,ZZZ...ZZk..:....kZZ~~~~.:.Zkkk,,,:::::::',
    'ZZkZZZZZk.:kZZkZZZZZkk.:.kkZk~~~~Zkk:.kkkkZk,.Zk.k..',
    'ZZZkZZZZ~BB~k~ZkZZZZkZ~BB~ZkZ~~~~Zk~BB~kkZZZk.kZkZZk',
    '~kkZZZZZ~BB~~~~~~~~~~k~BB~ZZkk~~~~~~BB~~~kkkZZZZkkk~',
    '~~~kkkkk~BB~~~~~~~~~~~~BB~kk~~~~~~~~BB~~~~~~kkkk~~~~',
    '~~~~~~~~~BB~~kkkkk~~~~~BB~~~~~~~~kk~BB~~~~~~~~~~~~~~',
    'k~~~~~~~~BB~kZZZZZ~~~~~BB~~~~~~~~ZZ~BB~kk~~~~~~~~~~k',
    '~~~~~kZZZ:.ZZk~~~~~~~~Z:.ZZkZZ~~~k~Z:.ZZZZ~~k~~ZZZZZ',
    ':.kkkkkkk:..ZZkkkZ~~~~k:..ZZkkkkkZ,k:.ZZZZZZZkZZZZZZ',
    ':::::.kkZ:....Zkk~~~ZZZ:.ZZkkkkZ,,,::.ZZZZk...ZZZZZZ',
    'ZZZ.:.kkZ:::...ZZk~~~~k:::ZZkkk,,,ZZ....ZZ.......kZZ',
    'ZZZZ:.kk...:....ZZZk~~~~,,ZZkkkk,kkkZZ,..........ZZZ',
    'ZZZZ,ZkkkZ.:kk...ZZZZ~~,,,ZkkkkZ,kkkk,,ZZ.......ZZZZ',
    'ZZZ.:kkk...:kk...ZZZkk~,~kkkkkkZ,ZZkk,ZZZkLLLLLLkkZZ',
    'ZZ..:ZkkZ..:kk...ZkZ~~~,Z,ZZkkkZ,ZZ,,,,Z~~;;;;;kkkZZ',
    'ZZ,,,,ZZk..:kk...ZZ~~~Z,,,,Zk.kkkk,,,,,;;;;;;;;;kkZZ',
    'ZZ,,,,kZ,,,,ZkZk,~~~~ZZZk,,,,,,,,ZZ,ZZkkk;;;;;;kkkZZ',
    'ZZkk,,,,,,,,,Z,,,~~ZZZkkk,,,,,,,,,,,kkkZZ~~~Z~ZkkkZZ',
    'ZZkk,,,,,,ZkZZ~,~~ZZkkZ,,,kZ,,,ZZkZ,kZ,Z~kZ~~k~kkkZZ',
    'ZZZkZZZkZ,ZkZk~~~ZkZZZZ,ZZZZ,,,ZkZZ,,,,ZZZZZZZZZZZZZ',
    'ZZZZZZZZZZZZZZZZ~~~~ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ',
    'ZZZZZZZZZZZZZZZZZZZ~~~~ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ',
    'ZZZZZZZZZZZZZZZZZZZZ~~~~ZZZZZZZZZZZZZZZZZZZZZZZZZZZZ',
    'ZZZZZZZZZZZZZZZZZZZZkZ~~~ZZZZZZZZZZZZZZZZZZZZZZZZZZZ',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'CYPRESS RIVER', MW: W, MH: H, map: m, route: 'lox', dark: true, start: [49, 12], noBypass: [[51, 12], [0, 20]],
    signs: [
      { x: 47, y: 11, text: ['CYPRESS RIVER  (Route 4)', 'Follow the boardwalk. WEST: Bigwater.'] },
      { x: 26, y: 11, text: ['CANOE LANDING', 'Do not feed anything that looks like a log.'] },
      { x: 5, y: 22, text: ['CYPRESS KNEES', 'Nobody knows what they are for.'] },
    ],
    buildings: [],
    npcs: [
      ['ranger', 22, 9, ['The water is brown like tea, from the leaves.', 'And it is perfectly clean.']],
      ['elder', 25, 9, ['Some of these cypress were old', 'when the lighthouse was new.']],
    ],
    exit(nx, ny) {
      if (nx >= W && ny >= 12 && ny <= 13) return ['beacon', 0, ny];
      if (nx < 0 && ny >= 20 && ny <= 21) return ['bigwater', AREAS.bigwater.MW - 1, ny];
    },
  };
}
// Stub of the next area: the road toward Beacon Inlet, closed for now.
// Beacon Inlet Road (v0.16): short coastal route, Thornwild Trail <-> Beacon Inlet. Legend as Thornwild, plus R boulder.
function buildGate() {
  // v0.26.7 (Rob: every route to Route 1's standard): west hammock grass maze vs east inlet shore with one-way
  // ledges; center blocked mid-route and by a pond, fenced west pocket (Dive Peck seed), hidden sandbar item.
  const ROWS = [
    'TTTTTTTTT::TTTTTTTTTTTTTTTTTTTTT',
    'TTTTTT...::....TTTTT;;;;~~~~~~~T',
    'TTYY.....::..*.TTTT;;;;;;~~~~~~T',
    'TT,,,,...::.......;;;;R;;;~~~~~T',
    'TT,,,,...::::::::::::;;;;;;~~~~T',
    'TT,,,,...TTTTTTTTT..:;;R;;;;~~~T',
    'TT.......TT,,,,,,T..:;;;;;;;;~~T',
    'TTFFFF...TT,,,,,,T..:;;;;R;;;~~T',
    'TT.......TT,,TT,,T..:LLLLLLL;;~T',
    'TT..*....TT,,TT,,T..:;;;;;;;;~~T',
    'TTTTT,,,,,,,,TT,,TTT:;;~~~;;;~~T',
    'TTTTT,,,,,,,,,,,,TTT:;;~~~;;R~~T',
    'TT...,,,,TTTTTTTTTTT:;;;;;;;;~~T',
    'TT..TTTT.TTTTTTTTT..:LLLLLL;;;~T',
    'TT..TTTT.,,,,,,,,T..:;;;;;;;;;~T',
    'TT.......,,,,,,,,T..:;;R;;;~~~~T',
    'TT.Y.....,,TT,,,,T..:;;;;;;~~~~T',
    'TT..,,,..,,TT,,,,...:;;;;;;;;;~T',
    'TT..,,,..,,,,,,,,TTT:LLLLLLL;;~T',
    'TTTTTTT..TTTTTT,,TTT:;;;;;;;;~~T',
    'TT,,,,,..::::::::::::;;;;R;;;~~T',
    'TT,,,,,..::TTTTTTTTT;;;;;;;;;~~T',
    'TT,,YY,..::T,,,,,,,T;;~~~~;;;~~T',
    'TT.......::T,,,,,,,T;;~~~~;;R~~T',
    'TT..*....::T,,TT,,,TT;;;;;;;;~~T',
    'TTTTT....::,,,TT,,,TT;;;;;;;;~~T',
    'TT.......::,,,,,,,,TTTTTT;;;;~~T',
    'TT.,,,,..::TTTTT,,,TTTTTT;;;;~~T',
    'TT.,,,,..::....T,,,......;;;;~~T',
    'TT.,,,,..::....T,,,.Y..;;;;;;~~T',
    'TT......~~~~~~~T....*..;;;R;;~~T',
    'TTTTT,,,~~~~~~~TTTTTTTT;;;;;;~~T',
    'TT,,,,,,,::...........;;;;;;;~~T',
    'TT,,,,,,,::::::::::::::;;;;;;~~T',
    'TT,,,,,..::...........;;;;;;;~~T',
    'TT.......::..*....YY..;;;;;;;~~T',
    'TT.Y.....::...........;;;;;;;~~T',
    'TT.......::...........;;;;;;;~~T',
    'TT.......::...........;;;;;;;~~T',
    'TTTTTTTTT::TTTTTTTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length; fillMap = m;
  return {
    name: 'BEACON INLET ROAD', MW: W, MH: H, map: m, route: 'inlet_road', start: [9, 38],
    signs: [{ x: 11, y: 38, text: ['BEACON INLET ROAD', 'NORTH: Beacon Inlet   SOUTH: Thornwild Trail'] }, { x: 8, y: 2, text: ['BEACON INLET', 'Home of the red lighthouse and the COQUINA BADGE.'] }],
    buildings: [],
    npcs: [['boy', 12, 3, ['Crews just cleared the storm trees.', 'Coquill love the rocks by the water.']]],
    exit(nx, ny) {
      if (ny >= H && nx >= 9 && nx <= 10) return ['trail', nx + 10, 0];
      if (ny < 0 && nx >= 9 && nx <= 10) return ['beacon', nx + 6, AREAS.beacon.MH - 1];
    },
  };
}
// Beacon Inlet (v0.16): lighthouse town on the inlet; Gym 1 (Rock, Leader Bea).
function buildBeacon() {
  const W = 32, H = 26, m = newArea(W, H);
  fill(0, 0, W, 2, 'T'); fill(0, H - 2, W, 2, 'T'); fill(0, 0, 2, H, 'T'); fill(W - 2, 0, 2, H, 'T');
  fill(15, 7, 2, 19, ':');                 // main N-S path to the south gate
  fill(3, 10, 20, 2, ':');                 // Harbor Street
  fill(0, 12, 3, 2, ':'); fill(3, 12, 1, 1, ':'); // west road to Cypress River
  fill(7, 9, 1, 1, ':'); fill(22, 9, 1, 1, ':'); fill(16, 7, 1, 3, ':');
  fill(6, 19, 1, 1, ':'); fill(11, 19, 1, 1, ':'); fill(6, 20, 9, 1, ':');
  fill(23, 2, 7, 7, ';');                  // lighthouse mound
  fill(22, 9, 5, 15, ';'); fill(27, 9, 3, 15, '~'); fill(25, 22, 2, 2, '~'); // beach + inlet
  for (const [a, b] of [[28, 8], [29, 3], [23, 7], [29, 7], [24, 14], [26, 17], [23, 21], [26, 11], [29, 5]]) m[b][a] = 'R';
  fill(2, 2, 2, 6, 'T'); fill(12, 0, 2, 10, ':'); // v0.25: north road to Turtle Beach fill(19, 15, 2, 2, 'T'); fill(2, 22, 4, 2, 'T');
  fill(3, 17, 1, 1, 'Y'); fill(13, 14, 1, 1, 'Y'); fill(20, 2, 1, 1, 'Y'); fill(18, 22, 1, 1, 'Y');
  for (const [a, b] of [[9, 9], [13, 12], [18, 12], [4, 21], [12, 22], [20, 19], [8, 13]]) m[b][a] = '*';
  return {
    name: 'BEACON INLET', MW: W, MH: H, map: m, route: null, start: [15, 22],
    signs: [
      { x: 14, y: 12, text: ['BEACON INLET', 'Where the light never goes out.'] },
      { x: 18, y: 7, text: ['BEACON INLET GYM', 'Leader: BEA, the lighthouse keeper. Type: ROCK'] },
      { x: 9, y: 8, text: ['INN', 'Free healing for every monster.'] },
      { x: 24, y: 10, text: ['TIDE MARKET', 'Coastal goods, medicine and Skill Seeds.'] },
      { x: 4, y: 12, text: ['WEST: CYPRESS RIVER  (Route 4)', 'Boardwalk open. Stay on the planks.'] },
      { x: 11, y: 3, text: ['NORTH: TURTLE BEACH', 'Dunes, nesting turtles, and the road to GROVEPOINT.'] },
      { x: 21, y: 3, text: ['BEACON LIGHT', 'Built to guide boats through the inlet rocks.'] },
    ],
    buildings: [
      { x: 5, y: 4, w: 5, h: 5, art: 'healHall', door: [7, 8], enter: ['center_b', 5, 7] },
      { x: 14, y: 2, w: 5, h: 5, art: 'gymRock', door: [16, 6], enter: ['gym1', 5, 12] },
      { x: 19, y: 4, w: 5, h: 6, art: 'stall', door: [21, 9], shop: 'beacon_market' },
      { x: 25, y: 2, w: 3, h: 5, art: 'lighthouse', door: [26, 6], text: ['The lighthouse door is locked.', 'A note: "Lamp maintenance. Ask Bea at the gym."'] },
      { x: 4, y: 14, w: 5, h: 5, art: 'houseRed', door: [6, 18], text: ['Nobody answers. You hear gulls on the roof.'] },
      { x: 9, y: 14, w: 5, h: 5, art: 'houseGreen', door: [11, 18], text: ['It\'s locked. A note: "Out on the boat. Back at sunset."'] },
    ],
    npcs: [
      ['elder', 20, 13, ['When waves hit the rocks just right, PUFFSTONE spray goes up like geysers.']],
      ['girl', 9, 11, ['Gym Leader BEA has kept the light for thirty years.', 'Her monsters are as tough as the inlet rocks!']],
      ['boy', 24, 18, ['At night the water glows. LAMPKRILL!', 'Don\'t mistake them for the lighthouse.']],
      ['beach', 13, 21, ['Rock types shrug off normal hits.', 'Grass and Water moves crack them, though.']],
    ],
    exit(nx, ny) {
      if (nx < 0 && ny >= 12 && ny <= 13) return ['lox', AREAS.lox.MW - 1, ny];
      if (ny >= H && nx >= 15 && nx <= 16) return ['gate', nx - 6, 0];
      if (ny < 0 && nx >= 12 && nx <= 13) return ['beach', nx - 3, AREAS.beach.MH - 1];
    },
  };
}
// Gym 1 (Beacon Inlet, Rock): rock-lane climb. Lanes zigzag up; each gym trainer watches the lane you must cross.
function buildGym1() {
  const m = ['WWWWWWWWWWWW', 'WRR......RRW', 'W..........W', 'WRRRR..RRRRW', 'W..........W', 'W...RRRRRRRW', 'W..........W', 'WRRRRRRR...W', 'W..........W', 'W...RRRRRRRW', 'W..........W', 'WRRRRRRR...W', 'W..........W', 'W....mm....W'].map(r => r.split(''));
  return {
    name: 'BEACON INLET GYM', indoor: true, quiet: true, MW: 12, MH: 14, map: m, route: null, start: [5, 12],
    signs: [], buildings: [],
    npcs: [['boy', 2, 12, ['Gym guide here! Bea uses ROCK types, and she plays a long game.', 'Talk to her gym team for tips. Then climb the lanes to reach her!']]],
    exit(nx, ny) { if (ny >= 14 && nx >= 5 && nx <= 6) return ['beacon', 16, 7]; },
  };
}
// ---------- v0.25: Turtle Beach (Route 5), Grovepoint (Gym 2: Bug/Grass, Leader Clem), Glowwater Lagoon (Route 7) ----------
function buildBeach() {
  // v0.26.7: winding dune path; west sea-oat dunes with a tide-pool pocket, east open beach with dune-drop ledges.
  const ROWS = [
    'TTTTTTTTT::TTTTTTTTTTTTTTTTT~~~~',
    'TTT;;;;;;::;;;;;;YTTTT;;;;;~~~~~',
    'TT;;,,,,;::;;*;;;;TTT;;;R;;;~~~~',
    'TT;;,,,,;::::::::::::;;;;;;;~~~~',
    'TT;;,,,,;;;;;;;YY;;;:;;;;;;;;~~~',
    'TT;;;;;;;TTTTT;;;;;;:;;;~~;;;~~~',
    'TTTT,,,,;TTTTT,,,,;;:;;;~~~;;~~~',
    'TT;;,,,,;,,,,,,,,,;;:;;;;~;;;;~~',
    'TT;;;;,,;,,,,,,TT;;;:LLLLLLLL;~~',
    'TT;~~;;,;,,,YY,TT;;;:;;;;;;;;;~~',
    'TT;~~~;;;,,,,,,,,;;;:;;;R;;;;;~~',
    'TT;;~;;;;;;TTTTT;;;;:;;;;;;;;~~~',
    'TTTT;;;;;;;TTTTT,,,,:;;;;;;;;~~~',
    'TT,,,,,,;;;;;;;;;;;,:;;;~~~;;~~~',
    'TT,,,,,,;;,,,,,,,;;,:;;;~~~;;~~~',
    'TT,,YY,,;;,,TT,,,;;,:LLLLLLL;;~~',
    'TT,,,,,,;;,,TT,,,;;;:;;;;;;;;;~~',
    'TT;;;;;;,,,,,,,,,;;;:;;R;;;;;;~~',
    'TTTTTT;;TTTTTTTTTTTT:;;;;;;;;~~~',
    'TT;;;;;;:::::::::::::;;;;;;;;~~~',
    'TT;,,,,;:;;;Y;;;;;;;;;;;;;;;;~~~',
    'TT;,,,,;:;;,,,,,,;;;;;;;;;R;;~~~',
    'TT;,,,,;:;;,,TT,,;;;;;;;;;;;;~~~',
    'TT;;;;;;:;;,,TT,,;;;;LLLLLL;;;~~',
    'TTTTT;;;:;;,,,,,,;;;;;;;;;;;;;~~',
    'TT,,,,,;:;;;;;;;;;;;;~~~~;;;;;~~',
    'TT,,,,,;:::::::;;;;;;~~~~;;;;;~~',
    'TT,,YY,;;;;;;:TTT;;;;;;~;;;R;;~~',
    'TT,,,,,;;;;;;:TTT;;;;;;;;;;;;;~~',
    'TTTT;;;;;;;;;:,,,,,;;;;;;;;;;;~~',
    'TT;;;;;;;;;;;:,,,,,;;;;;;;;;;;~~',
    'TT;,,,,,,;;;;:,,YY,;;;;LLLLL;;~~',
    'TT;,,,,,,;;;;:,,,,,;;;;;;;;;;~~~',
    'TT;,,TT,,;;;;:;;;;;;;;;;;;R;;~~~',
    'TT;,,TT,,;;;;:;;;;;;;;;;;;;;;~~~',
    'TT;,,,,,,TTTT:TTTTT;;;;;;;;;;~~~',
    'TT;;;;;;;TTTT:TTTTT;;;~~;;;;;~~~',
    'TTTTTT;;;;;;;:;;;;;;;;~~~;;;;~~~',
    'TT,,,,,;;;;;;:;;;;;;;;;;;;;;;~~~',
    'TT,,,,,;;:::::;;;;;;;;;;;;;;;~~~',
    'TT,,YY,;;:;;;;;;;;;;;;;;R;;;;~~~',
    'TT;;;;;;;:;;TTT;;;;;;;;;;;;;;~~~',
    'TT;;*;;;;:;;TTT;;;;;;;;;;;;;;~~~',
    'TT;;;;;;;:;;;;;;;;;;;;;;;;;;;~~~',
    'TT;Y;;;;;::;;;;;;;;;;;;;;;;;;~~~',
    'TT;;;;;;;::;;;;;;;;;;;;;;;;;;~~~',
    'TT;;;;;;;::;;;;;;;;;;;;;;;;;;~~~',
    'TTTTTTTTT::TTTTTTTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length; fillMap = m;
  return {
    name: 'TURTLE BEACH', MW: W, MH: H, map: m, route: 'turtle_beach', start: [9, 46],
    signs: [
      { x: 11, y: 41, text: ['TURTLE BEACH', 'NORTH: Grovepoint   SOUTH: Beacon Inlet'] },
      { x: 19, y: 20, text: ['NESTING BEACH', 'Lights out after dark! SHELLHATCH dig out of the dunes at night.'] },
      { x: 11, y: 2, text: ['GROVEPOINT', 'Citrus capital of the coast. Home of the BLOSSOM BADGE.'] },
    ],
    buildings: [],
    npcs: [
      ['elder', 8, 16, ['I mark every turtle nest with a little stake.', 'The hatchlings come out at night and head for the brightest horizon: the sea.']],
      ['girl', 20, 40, ['Careful in the surf! SAILSTING wash up after a storm.', 'Even stranded ones can still sting.']],
    ],
    exit(nx, ny) {
      if (ny >= H && nx >= 9 && nx <= 10) return ['beacon', nx + 3, 0];
      if (ny < 0 && nx >= 9 && nx <= 10) return ['grove', nx + 7, AREAS.grove.MH - 1];
    },
  };
}
function buildGrove() {
  const W = 34, H = 28, m = newArea(W, H);
  fill(0, 0, W, 2, 'T'); fill(0, H - 2, W, 2, 'T'); fill(0, 0, 2, H, 'T'); fill(W - 2, 0, 2, H, 'T');
  fill(29, 2, 3, 24, '~'); fill(28, 2, 1, 24, ';'); fill(28, 9, 1, 3, '~');          // lagoon shore on the east
  fill(16, 0, 2, H, ':');                                                            // main N-S street
  fill(0, 13, 28, 2, ':');                                                           // Grove Street (west road closed)
  fill(24, 13, 10, 2, 'B');                                                          // boat dock to Shipwreck Reef
  fill(21, 9, 1, 4, ':'); fill(26, 9, 1, 4, ':'); fill(11, 8, 1, 5, ':'); fill(21, 21, 1, 2, ':'); fill(26, 21, 1, 2, ':'); fill(18, 22, 9, 1, ':');
  for (let y = 17; y <= 23; y += 2) for (let x = 3; x <= 13; x += 2) m[y][x] = 'O';  // orange grove
  for (let y = 3; y <= 9; y += 2) for (let x = 3; x <= 7; x += 2) m[y][x] = 'O';
  fill(19, 2, 2, 1, 'T'); fill(2, 24, 2, 2, 'T');
  for (const [a, b] of [[14, 4], [19, 11], [13, 16], [24, 24], [10, 25], [3, 12]]) m[b][a] = '*';
  for (const [a, b] of [[15, 9], [23, 10], [28, 20]]) m[b][a] = 'Y';
  return {
    name: 'GROVEPOINT', MW: W, MH: H, map: m, route: null, start: [16, 25],
    signs: [
      { x: 15, y: 12, text: ['GROVEPOINT', 'Sweet as the orange blossoms in spring.'] },
      { x: 14, y: 8, text: ['GROVEPOINT GYM', 'Leader: CLEM, the grove keeper. Type: BUG'] },
      { x: 20, y: 10, text: ['INN', 'Free healing for every monster.'] },
      { x: 27, y: 10, text: ['GROVE MARKET', 'Fresh citrus, fine medicine and Skill Seeds.'] },
      { x: 2, y: 15, text: ['WEST: CITRUS RIDGE', 'Route 6. Orange groves on the old sand ridge.'] },
      { x: 23, y: 15, text: ['BOAT DOCK', 'Trips to SHIPWRECK REEF. BLOSSOM BADGE holders only.'] },
      { x: 18, y: 2, text: ['NORTH: GLOWWATER LAGOON', 'Come back after dark. Stir the water and see!'] },
    ],
    buildings: [
      { x: 9, y: 3, w: 5, h: 5, art: 'gymGrove', door: [11, 7], enter: ['gym2', 5, 12] },
      { x: 19, y: 4, w: 5, h: 5, art: 'healHall', door: [21, 8], enter: ['center_g', 5, 7] },
      { x: 24, y: 3, w: 5, h: 6, art: 'stall', door: [26, 8], shop: 'grove_market' },
      { x: 19, y: 17, w: 5, h: 5, art: 'houseRed', door: [21, 21], text: ['Nobody\'s home. A basket of oranges sits by the door.'] },
      { x: 24, y: 17, w: 5, h: 5, art: 'houseGreen', door: [26, 21], text: ['It\'s locked. A note: "Picking in the grove. Back by noon."'] },
    ],
    npcs: [
      ['elder', 9, 15, ['These groves have fed the coast for a hundred years.', 'BLOSSBEE pollinate them, RINDLET roll out of them.']],
      ['girl', 22, 12, ['Gym Leader CLEM never lets a fight slow down.', 'Her team keeps getting faster and faster!']],
      ['boy', 12, 22, ['The oranges here are sour until winter. Then they\'re perfect.']],
    ],
    exit(nx, ny) {
      if (ny >= H && nx >= 16 && nx <= 17) return ['beach', nx - 7, 0];
      if (ny < 0 && nx >= 16 && nx <= 17) return ['lagoon', nx - 6, AREAS.lagoon.MH - 1];
      if (nx < 0 && ny >= 13 && ny <= 14) return ['ridge', AREAS.ridge.MW - 1, ny];
      if (nx >= W && ny >= 13 && ny <= 14) return badges.includes('blossom') ? ['reef', 0, ny] : 'The captain only takes BLOSSOM BADGE holders out to SHIPWRECK REEF.';
      if (nx >= W) return 'No boats from here.';
    },
  };
}
// Gym 2 (Grovepoint, Bug/Grass): an indoor orange orchard. Rows of trees with gaps; gym team stands at the row ends.
function buildGym2() {
  const m = ['WWWWWWWWWWWW', 'W....OO....W', 'W..........W', 'WOOOO..OOOOW', 'W..........W', 'WOOOOOOO...W', 'W..........W', 'W...OOOOOOOW', 'W..........W', 'WOOOOOOO...W', 'W..........W', 'Wp........pW', 'W..........W', 'W....mm....W'].map(r => r.split(''));
  return {
    name: 'GROVEPOINT GYM', indoor: true, quiet: true, MW: 12, MH: 14, map: m, route: null, start: [5, 12],
    signs: [], buildings: [],
    npcs: [['boy', 2, 12, ['Gym guide here! CLEM uses BUG and GRASS types, and her team is FAST.', 'Talk to her pickers for tips. Then weave through the rows to reach her!']]],
    exit(nx, ny) { if (ny >= 14 && nx >= 5 && nx <= 6) return ['grove', 11, 8]; },
  };
}
// v0.29: Gym 3 (Cape Halcyon, Electric/Flying): a launch control room. Rows of consoles; crew stand at the row ends.
function buildGym3() {
  const m = ['WWWWWWWWWWWW', 'W....RR....W', 'W..........W', 'WCCCC..CCCCW', 'W..........W', 'WR..CCCCCCCW', 'W..........W', 'WCCCCCCC..RW', 'W..........W', 'W..CCCCCCCCW', 'W..........W', 'Wp........pW', 'W..........W', 'W....mm....W'].map(r => r.split(''));
  return {
    name: 'CAPE HALCYON GYM', indoor: true, quiet: true, MW: 12, MH: 14, map: m, route: null, start: [5, 12],
    signs: [], buildings: [],
    npcs: [['boy', 2, 12, ['Gym guide here! VEGA uses ELECTRIC and FLYING types.', 'Her team hits hard and fast. Talk to the launch crew for tips, then weave through the consoles to reach her!']]],
    exit(nx, ny) { if (ny >= 14 && nx >= 5 && nx <= 6) return ['cape', 21, 7]; },
  };
}
function buildLagoon() {
  // v0.26.7: two tidal creeks cut the shore road; cross by the mangrove boardwalk loops or the west hammock
  // (one-way ledge south). Boardwalk piers end in dead ends.
  const ROWS = [
    'TTTTTTTTTT::TTTTTTTTTTTTTTTTTTTT',
    'TT........::..;~~~~~~~~~~~~~~~~T',
    'TT.,,,,,..::..;~MM~~~~~~MM~~~~~T',
    'TT.,,,,,..::..;~M~~~~~~~~M~~~~~T',
    'TT.,,YY,..::..;BBBBBBBBB~~~~~~~T',
    'TT.,,,,,..::..;B~~~~~~~B~~MM~~~T',
    'TT........::..;B~MM~~~~B~~~M~~~T',
    'TTTTTT....::..;B~M~~~~~BBBBB~~~T',
    'TT,,,,,...::..;B~~~~~~~~~~~B~~~T',
    'TT,,~~,...::..;B~~~MM~~~~~~B~~~T',
    'TT,~~~,...:::::B~~~M~~~BBBBBBB~T',
    'TT,,~,,...::..;B~~~~~~~B~~~~~B~T',
    'TT,,,,,...::..;BBBBBBBBB~MM~~B~T',
    'TT........::..;~~~~~~~~B~M~~~B~T',
    'TTTTT..~~~~~~~~~~MM~~~~B~~~~BB~T',
    'TT,,,,.~~~~~~~~~~M~~~~~B~~~~B~~T',
    'TT,,,,....::..;~~~~~~~~BBBBBB~~T',
    'TT,,YY....::..;~~~~~~~~B~~~~~~~T',
    'TT,,,,,,..::..;;;~~~~MMB~~~~~~~T',
    'TT,,,,,,..::....;~~~~M~B~~~~~~~T',
    'TTTTTT,,..::....;~~~~~~B~MM~~~~T',
    'TT........::....;BBBBBBB~~M~~~~T',
    'TT.,,,,...::::::BB~~~~~B~~~~~~~T',
    'TT.,,,,...::....;B~MM~~BBBBBB~~T',
    'TT.,,,,...::....;B~M~~~B~~~~B~~T',
    'TT........::....;B~~~~~B~MM~B~~T',
    'TT..TTTTT.::....;BBBBBBB~M~~B~~T',
    'TT..TTTTT.::....;~~~~~~~~~~~B~~T',
    'TT,,,,,,..::....;~~~MM~~BBBBB~~T',
    'TT,,,,,,..::....;~~~M~~~B~~~~~~T',
    'TT,,YY,,..::....;~~~~~~~B~~MM~~T',
    'TT,,,,,,..::....;BBBBBBBB~~M~~~T',
    'TT,,,,,,..::....;;~~~~~~B~~~~~~T',
    'TTLLLLL~~~~~~~~~~;~~MM~~B~~MM~~T',
    'TT.....~~~~~~~~~~;~~M~~~B~~~M~~T',
    'TT.,,,,...::.....;~~~~~~B~~~~~~T',
    'TT.,,,,...::::::::BBBBBBBBB~~~~T',
    'TT.,,YY...::.....;~~~~~~~~B~~~~T',
    'TT.,,,,...::.....;~MM~~~~~B~MM~T',
    'TT........::.....;~M~~~~~~B~M~~T',
    'TTTT..TTTT::.....;~~~~BBBBB~~~~T',
    'TT,,,,....::.....;~~~~B~~~~~~~~T',
    'TT,,,,....::.....;~~~~B~~MM~~~~T',
    'TT,,YY....::.....;~~~~B~~M~~~~~T',
    'TT........::.....;;~~~BBBBB~~~~T',
    'TT.*......::.....;;~~~~~~~~~~~~T',
    'TT........::.....;;;~~~~~~~~~~~T',
    'TTTTTTTTTT::TTTTTTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length; fillMap = m;
  return {
    name: 'GLOWWATER LAGOON', MW: W, MH: H, map: m, route: 'lagoon', start: [10, 46], glow: true,
    signs: [
      { x: 12, y: 43, text: ['GLOWWATER LAGOON', 'NORTH: Cape Halcyon   SOUTH: Grovepoint'] },
      { x: 12, y: 2, text: ['NORTH: CAPE HALCYON', 'Cross the bridge to the Space Coast.'] },
      { x: 13, y: 9, text: ['LAGOON BOARDWALK', 'Mangroves, seagrass and over 2,000 kinds of animals.'] },
    ],
    buildings: [],
    npcs: [
      ['elder', 13, 8, ['On summer nights tiny GLOWMOTE make every ripple flash blue.', 'In the cool months COMBGLIM drift in and shimmer like rainbows.']],
      ['boy', 16, 25, ['MANAWEE graze the seagrass right under this boardwalk.', 'Slow down when you see one!']],
    ],
    exit(nx, ny) {
      if (ny >= H && nx >= 10 && nx <= 11) return ['grove', nx + 6, 0];
      if (ny < 0 && nx >= 10 && nx <= 11) return ['cape', nx + 5, AREAS.cape.MH - 1];
    },
  };
}
// v0.27 Route 6, CITRUS RIDGE (Lake Wales Ridge orange groves). Built to the Thornwild standard: no through road.
// East-west you either weave the orchard rows, or drop off the ledges into the south scrub and loop round.
// The north strip is cut by a thicket; the west dunes ledge down onto the Bigwater road (closed for now).
function buildRidge() {
  const ROWS = [
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TT.,,,,,,,,,......TT....,,,,,,,,,,............TT',
    'TT..........RR....TT..............RRR.........TT',
    'TT.,,,,,,,,,,,....TT.................,,,,,,,..TT',
    'TT,,,,,,,,,,,,OOOOOOOOOOOOOOOO..OO...,,,~~,,..TT',
    'TT,,RR,,,,,,,,O.........,,,,,....O...,,~~~~,..TT',
    'TT,,RR,,,,,,,,O.........,,,,,....O...,,~~~~,..TT',
    'TT,,,,,,,,,,,,OO..OOOOOOOOOOOOOOOO...,,~~~~,..TT',
    'TT,,,,,,,RR,,,.,,,,,,............O...,,,,,,,..TT',
    'TT,,,,,,,,,,,,.,,,,,,............O............TT',
    'TT,,,,,,,,,,,,OOOOOOOOOOOOO..OOOOO............TT',
    'TTLLLL..LLLLLLO.*........O...,,,.O............TT',
    ':::::::::::::.O....,,,O..O...,,,.O..::::::::::::',
    ':::::::::::::.O....,,,O......,,,.O..::::::::::::',
    'TT;;;;;;;;;;;;O.............*....O............TT',
    'TT;;;;;;;RR;;;OOOO..OOOOOOOOOOOOOO.,,,,,,,,,TTTT',
    'TT;;;,,,;;;;;;O.....,,,,,,,........,,,,,,,,,TTTT',
    'TT;;;,,,;;;;;;O.....,,,,,,,........,,,,,,,,,TTTT',
    'TT;;;;;;;;;;;;OOOOOOOOOOOOOOOO..OO.,,,,,,,,,TTTT',
    'TT;;;;;;;;;;;;..........T..........,,,,,,,,,TTTT',
    'TTLLLLLLLLL..LLLLLLLLLLLLLLLLLLLLL..........TTTT',
    'TT,,,,,,,,,,,,T;;;;;;;;;;;;;;;;;;;LLLLLLLLLLTTTT',
    'TT.,,,,,,,,,,,T;;;;;;;;;;;;;;;;;;;;;;;;;;;;;..TT',
    'TT,,,,,,,,,,,,T,,,,,,,,,,,RR,,,,;;;;;;;;;;;;..TT',
    'TT,,,,,,,,,,,,T,,,TT,,,,,,RR,,,,;;;;;;;;;;;;..TT',
    'TT,,,,,,,,,,,,,,,,TT,,,,,,,,,,,,;;;;;;;;;;;;..TT',
    'TT,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,;;;;;;;;;;;;..TT',
    'TTTTTT::TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTT::TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'CITRUS RIDGE', MW: W, MH: H, map: m, route: 'ridge', start: [44, 13],
    signs: [
      { x: 44, y: 12, text: ['ROUTE 6: CITRUS RIDGE', 'WEST: Bigwater   EAST: Grovepoint'] },
      { x: 3, y: 15, text: ['WEST: BIGWATER', 'The washed-out road is mended. Mind the trucks.'] },
      { x: 29, y: 4, text: ['RIDGE GROVE', 'Pickers only between the rows. Mind the bees!'] },
      { x: 5, y: 27, text: ['SOUTH: BONE VALLEY PITS', 'Old phosphate diggings and fossil beds.'] },
    ],
    buildings: [],
    npcs: [
      ['elder', 36, 10, ['This ridge was an island once, when the sea was higher.', 'The sand underfoot is old beach. That is why the oranges love it.']],
      ['bugkid', 8, 26, ['RINDLET roll off the trees when they are ripe.', 'If one bumps you, it means it likes you!']],
    ],
    exit(nx, ny) {
      if (nx >= W && ny >= 13 && ny <= 14) return ['grove', 0, ny];
      if (nx < 0 && ny >= 13 && ny <= 14) return ['bigwater', AREAS.bigwater.MW - 1, ny - 5];
      if (ny >= H && nx >= 6 && nx <= 7) return ['bone', nx, 0];
    },
  };
}
// v0.30 BEACHLINE (Route 8, real anchor: SR 528 scrub and pastures west of the Space Coast). South: Cape Halcyon.
// North (Starlight City) closed for now. Two fenced pastures, a power-line scrub with a one-way ledge onto the
// tortoise sandhill, a palmetto maze with a hidden pocket, and a pond loop with a ledge back to the road.
function buildBeachline() {
  const ROWS = [
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    '::..............::.,,,,,,,,,,,,,TT',
    '::FFFFFFFFFFFF..::.,,,,,,,,,,Y,,TT',
    'TTF,,,,,,,,,,F..::.,,,,,,,,,,,,,TT',
    'TTF,R,,,,,,,,F..::.,R,,,R,,,R,,RTT',
    'TTF,,,,,,~~~,F..::....,,,,,,,,,,TT',
    'TTF,,,,,,~~~,...::.,,,,,,,,,,,..TT',
    'TTF,,,,,,,,,,...::.,,,YY,,,,,,..TT',
    'TTF,,,,,,,,,,F..::.,,,,,,,Y,,,,,TT',
    'TTF,,,,,,,,,,F..::.,,,,,,,,,,,,,TT',
    'TTFFFFFFFFFFFF..::..............TT',
    'TT...:::::::::::::......,,......TT',
    'TT...:::::::::::::......,,...YY.TT',
    'TT,,,::,,,,,,,,YYYLLLLLLLLLLLLLLTT',
    'TT,,,::,,,,,,,,YYY;;;;;;;;;;;;;;TT',
    'TT,,,::YYYYYYYYYYY;;;;;;;;;;;R;;TT',
    'TTYYY::,,,,,,,,YYY;;R;;;;;;;;;;;TT',
    'TT,,,::,,,,,,,,YYY;;;;;;;R;;;;;;TT',
    'TT,,,::YYY,,YYYYYY;;;,,,;;;;;;;;TT',
    'TT,,,::,,,,,,,,...;;;,,,;;,,,;;;TT',
    'TT,,,::,,,,,,,,...;;;;;;;;,,,;R;TT',
    'TT,,,::YYYYYYYYYYY;;;;R;;;,,,;;;TT',
    'TTY,Y::,,,,,,,,YYY;;;;;;;;;;;;;;TT',
    'TT,,,::,,,,,,,,YYY;;;;;;;;;R;;;;TT',
    'TT,,,::YYYYY,YYYYY;,,;;;;;;;;;;;TT',
    'TT.,,::,,,,,,,,YYY;,,;;;;;;;;;;;TT',
    'TT,,,::,,,,,,,,YYY;;;;;;;;;;;;;;TT',
    'TT...:::::::::::::..............TT',
    'TT...:::::::::::::TTTT..TTTTTTTTTT',
    'TT..............::..............TT',
    'TTFFFFFFFFFFF.YY::.,,,,,,,,,,,,,TT',
    'TTF,,,,,,,,,F.YY::.,,,~~~~~~~,,,TT',
    'TTF,,,,,,,,,F.YY::.,,,~~~~~~~,,,TT',
    'TTF,,,RR,,,,F.YY::.,,,~~~~~~~,,,TT',
    'TTF,,,RR,,,,....::.,,,~~~~~~~,,,TT',
    'TTF,,,,,,,,,....::.,,,~~~~~~~,,,TT',
    'TTF,,,,,,,,,F...::.,,,,,,,,,,,,,TT',
    'TTF,,,,,,,,,F...::.,,,,,,,,,,,,,TT',
    'TTFFFFFFFFFFF...::.,,,,,,,,,,,,,TT',
    'TT,,,,,,,,,,,,,,::LLLLLLLLLLLLLLTT',
    'TT,,,,,,,,,,,,,,::::::::::::::::::',
    'TTTTTTTTTTTTTTTT::::::::::::::::::',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'BEACHLINE', MW: W, MH: H, map: m, route: 'beachline', start: [32, 41],
    signs: [
      { x: 30, y: 40, text: ['ROUTE 8: BEACHLINE', 'WEST: Starlight City   EAST: Cape Halcyon'] },
      { x: 18, y: 2, text: ['WEST: STARLIGHT CITY', 'The highway is open. Drive safe!'] },
      { x: 14, y: 6, text: ['PALMETTO RANCH', 'Please close the gate behind you. The cattle wander.'] },
      { x: 18, y: 28, text: ['GOPHER TORTOISE SANDHILL', 'Protected burrows. Look, but do not dig!'] },
    ],
    buildings: [],
    npcs: [
      ['ranger', 15, 4, ['The highway crews finally packed up.', 'STARLIGHT CITY is just west of here. Enjoy the lights!']],
      ['elder', 8, 29, ['One tortoise burrow can house hundreds of other creatures.', 'Snakes, frogs, owls... the tortoise lets them all in.']],
      ['girl', 24, 41, ['No beach out here, huh? Everyone asks.', 'It\'s called BEACHLINE because it\'s the line from STARLIGHT CITY out to the beaches.', 'Folks drive it every weekend. The scrub is just what you pass on the way!']],
      ['boy', 31, 12, ['The ospreys here nest on top of the power poles!', 'When a storm rolls in, their feathers stand straight up.']],
    ],
    exit(nx, ny) {
      if (nx >= W && ny >= 41 && ny <= 42) return ['cape', 0, ny - 29];   // v0.42 (Rob): Cape's WEST road (Starlight is due west)
      if (nx < 0 && ny >= 2 && ny <= 3) return ['starlight', AREAS.starlight.MW - 1, ny + 18];   // v0.46: Starlight City open
    },
  };
}
// v0.31 LAUNCH RANGE (dead end east of Cape Halcyon; real anchor: Cape Canaveral pads + Mosquito Lagoon). Opens with the
// LIFTOFF BADGE (so gym 3's far-away species stay uncatchable until you beat Vega). Two fenced pads, crawlerway,
// scrub fields with ledges, lagoon beach with a sandbar pocket; the lagoon glows at night.
function buildLaunch() {
  const ROWS = [
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TT..FFFFFFFFFFFF,,,.~~~~~~~~~~~~~~TT',
    'TT..F::::::::::F,,,.~~~~~~~~~~~~~~TT',
    'TT..F::::RR::R:F,,,.~~~~~~~~~~~~~~TT',
    'TT..F::::RR::::F,,,;;;;;;;;;~~~~~~TT',
    'TT..F::::::::::F,,,,,,,,,;;;~~~~~~TT',
    'TT..F::::::::::F,,,,,,,,,;;;~~~~~~TT',
    'TT..F::::::::::FLL,,YY,,,;~~~~~~~~TT',
    'TT..FFFFF::FFFFF..,,,,,,,;~~~~~~~~TT',
    'TT,,,,,,.::.......,,,,,,,;~~~~~~~~TT',
    'TT,,,,,,.::.......LLLL,,,;;;~~~~~~TT',
    '::::::::::::::::::....,,,;;;;;;~~~TT',
    '::::::::::::::::::....,,,;;;~;;~~~TT',
    'TT..............::....,,,;;;~~~~~~TT',
    'TT,,,,,,,,,,....::.......;;;~~~~~~TT',
    'TT,,,,,,,,,,...FFFFFFFFFF;;;~~~~~~TT',
    'TT,,RR,,,,,,...F::::::::F;;;~~~~~~TT',
    'TT,,RR,,,,,,...F:::RR:::F;;;~~~~~~TT',
    'TT,,,,,,,,,,:::::::RR:::F;;;~~~~~~TT',
    'TT,,,,,,,,,,::::::::::::F;;;~~~~~~TT',
    'TT,,,,,,YY,,...F::::::::F;;;~~~~~~TT',
    'TT,,,,,,,,,,...F::::::::F;;;~~~~~~TT',
    'TT,,,,,,,,,,...FFFFFFFFFF;;;~~~~~~TT',
    'TT,,,,,,,,,,.,,,,,,,,,,,,;;;~~~~~~TT',
    'TT,,,,,,,,,,.,,,,,,,,,,,,;;;~~~~~~TT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'LAUNCH RANGE', MW: W, MH: H, map: m, route: 'launch_range', start: [1, 12], glow: true,
    signs: [
      { x: 3, y: 11, text: ['LAUNCH RANGE', 'Authorized crews only. Watch for falling debris!'] },
      { x: 11, y: 10, text: ['PAD A', 'Gantry live. Keep clear of the tower.'] },
      { x: 14, y: 21, text: ['PAD B', 'Scrubbed launch. The tower hums at night.'] },
    ],
    buildings: [],
    npcs: [
      ['elder', 24, 14, ['The lagoon here glows at night, just like Glowwater.', 'Rockets go up, and the water lights up green below them.']],
      ['ranger', 6, 13, ['Badge checked. Welcome to the range, crew!', 'Some of the gear out here wanders off on its own...']],
    ],
    exit(nx, ny) { if (nx < 0 && ny >= 12 && ny <= 13) return ['cape', AREAS.cape.MW - 1, ny]; },
  };
}
// v0.44 (Rob 12-14): Route 12 split in two around SPIRIT CAMP. RIVER ROAD SOUTH (Route 12, real anchor: the north-flowing
// St. Johns). South: Cape Halcyon (x20-21). North: Spirit Camp (x12-13). South x34-35: Old Fort, across the bridge.
// West bank: road bends round a tall-grass maze with ledge drops; east bank walk is reached by the bridge and loops back
// over the sandbar ford (ledge strip = one-way drop south). Draft: design/maps/river_s.py.
function buildRiver() {
  const ROWS = [
    'TTTTTTTTTTTT::TTTTTTTTTTTT~~~~~~TTTTTTTT',
    'TTTTTTTTTTTT::TTTTTTTTTTTT~~~~~~TTTTTTTT',
    'TT,,,,,,,,,.::...........;~~~~~~;,,,,,TT',
    'TT,TTT,,,,,.::..,,,,.....;~~~~~~;,,,,,TT',
    'TT,TTT,,,,,.::..,,,,.....;~~~~~~;,,,,,TT',
    'TT,,,,,,,,,.::..,,,,..YY.;~~~~~~;,,,,,TT',
    'TT,,,,,,,,,.::...........;~~~~~~;.....TT',
    'TT,,,,,,,,,.::...........;~~~~~~;.....TT',
    'TT,,,,,~~,,.::...........;~~~~~~;..RR.TT',
    'TT,,,,,~~,,.::...........;~MM~~~;..RR.TT',
    'TT,,,,,,,,,.::,,,,,,,,...;~MM~~~;.....TT',
    'TTTTT,,,,,,.::,,,,,,,,...;~MM~~~;.....TT',
    'TTTTT,,,,,,.::::::::::...;~~~~~~;,,,,,TT',
    'TTTT.,,,,,,.::::::::::...;~~~~~~;,,,,,TT',
    'TT..................::,,,;~~~~~~;,,,,,TT',
    'TTLLLLLLL..LLLLLLLL.::,,,;~~~~~~;,,,,,TT',
    'TT,,,,,,,,,,,,,,,,,.::,,,;~~~~~~;,,,,,TT',
    'TT,,,,,,,,,,,,,,,,,.::,,,;~~~~~~;,,,,,TT',
    'TT,,,TTT,,,,,,,,,,,.::,,,;~~~~~~;,,,,,TT',
    'TT,,,TTT,,,,,,,,,,,.::,,,;~~~~~~;,,,,,TT',
    'TT,,,TTT,,,,~~~~,,,.::,,,;~~~~~~;.....TT',
    'TT,,,,,,,,,,~~~~,,,.::...;;;;~~~;.....TT',
    'TT,,,,,,,,,,~~~~,,,.::...;~~;;;;;.....TT',
    'TT,,,,,,,,,,,,,YY,,.::...;~~~~~~;.....TT',
    'TT,,,,,,,,,,,,,,,,,.::...;~~~~~~;,,,,,TT',
    'TT,,,,,,,,,,,,,,,,,.::...;~~~~~~;,,,,,TT',
    'TT....::::::::::::::::...;~~~~~~;,,,,,TT',
    'TT....::::::::::::::::...;~~~~~~;,,,,,TT',
    'TT....::.................;~~~~~~;,,,,,TT',
    'TT....::.................;~~~~~~;,,,,,TT',
    'TT,,,,::.,,,,,,,,,,,..,,,;~~~~~~;LLLLLTT',
    'TT,,,,::.,,,,,,,,,,,..,,,;~~~~~~;.....TT',
    'TT,,,,::.,,,TT,,,,,,..,,,;~~~~~~;.....TT',
    'TT,,,,::.,,,TT,,,,,,..,,,;~~~~~~;.....TT',
    'TT,,,,::.,,,,,,,~~,,..,,,;~~~~~~;.....TT',
    'TT,,,,::.,,,,,,,~~,,..,,,;~~~~~~;,,,,,TT',
    'TT,,,,::.,TTT,,,,,,,..,,,;~~~~~~;,,,,,TT',
    'TT,,,,::.,,,,,,,,,,,..,,,;~~~~~~;,,,,,TT',
    'TT....::..............,,,;~~~~~~;,,,,,TT',
    'TT....::::::::::::::::...;~~~~~~;,,,,,TT',
    'TT....::::::::::::::::...;~~~MM~;,,,,,TT',
    'TT,,,,,,,,,,,,,,,,,,::...;~~~MM~;,,,,,TT',
    'TT,,,,,,,,,,,,~~~,,,::...;~~~MM~;,,,,,TT',
    'TT,,TT,,,,,,,,~~~,,,::...;~~~~~~;.....TT',
    'TT,,TT,,,,,,,,,,,,,,::...;~~~~~~;...YYTT',
    'TT,,,,,,,,,,,,,,,,,,::...;~~~~~~;...YYTT',
    'TTLLLLLLLL..LLLLLLLL::...;~~~~~~;...YYTT',
    'TT..................::...;~~~~~~;.....TT',
    'TT..................:::::BBBBBBBB:::..TT',
    'TT..................:::::BBBBBBBB:::..TT',
    'TT.,,,,,,,,,,,,,,,..::...;~~~~~~;.::..TT',
    'TT.,,,,,,,,,,,,,,,..::,,,;~~~~~~;.::..TT',
    'TT.,,,~~~,,,,,,,,,..::,,,;~~~~~~;,::,,TT',
    'TT.,,,~~~,,,,,,,,,..::,,,;~~~~~~;,::,,TT',
    'TT.,,,,,,,,,,YY,,,..::,,,;~~~~~~;,::,,TT',
    'TT.,,,,,,,,,,,,,,,..::,,,;~~~~~~;,::,,TT',
    'TT.,,,,,,,,,,,,,,,..::,,,;~~~~~~;,::,,TT',
    'TT..................::...;~~~~~~;.::TTTT',
    'TTTTTTTTTTTTTTTTTTTT::TTTT~~~~~~TT::TTTT',
    'TTTTTTTTTTTTTTTTTTTT::TTTT~~~~~~TT::TTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'RIVER ROAD SOUTH', MW: W, MH: H, map: m, route: 'river_road', start: [20, 57],
    signs: [
      { x: 19, y: 57, text: ['ROUTE 12: RIVER ROAD SOUTH', 'NORTH: Spirit Camp   SOUTH: Cape Halcyon'] },
      { x: 14, y: 2, text: ['NORTH: SPIRIT CAMP', 'A quiet camp with an INN. Readings daily.'] },
      { x: 33, y: 50, text: ['SOUTH: OLD FORT', 'The coquina fort. Open dawn to dusk, they say.'] },
    ],
    buildings: [],
    npcs: [
      ['elder', 24, 8, ['This river flows NORTH. One of the few that does.', 'Old-timers say that is why the river spirits are so restless.']],
      ['girl', 23, 24, ['At low water you can cross on the sandbar.', 'Watch your step, the gators like it too!']],
      ['ranger', 35, 46, ['The old fort is just south of the bridge.', 'The east bank path loops back north over the sandbar.']],
    ],
    exit(nx, ny) {
      if (ny >= H && nx >= 20 && nx <= 21) return ['cape', nx - 5, 0];   // Cape's NORTH road
      if (ny < 0 && nx >= 12 && nx <= 13) return ['spirit', nx, AREAS.spirit.MH - 1];
      if (ny >= H && nx >= 34 && nx <= 35) return ['fort', nx, 0];
    },
  };
}
// v0.44 RIVER ROAD NORTH (Route 13): Spirit Camp (east rows 36-37) to Prairieton (north x6-7, closed for now).
// A creek cuts the route (two bridges); the sink marsh has a boardwalk cross as a shortcut, or go round by the
// east loop / west sandhill road. North woods ledge down onto the Prairieton road. Draft: design/maps/river_n.py.
function buildRiverN() {
  const ROWS = [
    'TTTTTT::TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTT::TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TT,,,,::............YYY.........RR....,,,,,,,,..TT',
    'TT,,,,::.,,,,,,,,...YYY.........RR....,,,,,,,,..TT',
    'TT,,,,::.,,,,,,,,.......,,,,,,........,,,TTT,,,,TT',
    'TT,,,,::.,,,,,,,,.......,,,,,,........,,,TTT,,,,TT',
    'TT~~,,::................,,,,,,........,,,,,,,,,,TT',
    'TT~~,,::..............................,,,,,,,,,,TT',
    'TT,,,,::LLLLLLLLLLLLLL..LLLLLLLLLLLLLL,,,,,,,,,,TT',
    'TT,,,,::..............................,,,,,,,,,,TT',
    'TT....::::::::::::::::::::::::::::::::..........TT',
    'TT....::::::::::::::::::::::::::::::::LLLLLL.LLLTT',
    'TT,,,,,,,,::,,,,,,,,,,,,,BB,,,,,,,,,::,,,,,,,,,,TT',
    'TT,,,,,,,,::,,,R,,,,,,,,,BB,,,,,,,,,::,,,,,,,,,,TT',
    'TT,,YY,,,,::,,,,~~~~~~~~~BB~~~~~~~~~::,,,,,,,,,,TT',
    'TT,,YY,,,,::,,,,~~MMM~~~~BB~~~~~~~~~::,,,,TTT,,,TT',
    'TT,,,,,,,,::,,,,~~MMM~~~~BB~~~~~~~~~::,,,,TTT,,,TT',
    'TT,,,,,,,,::,,,,~~~~~~~~~BB~~~~~~~~~::,,,,TTT,,,TT',
    'TT,,,,,,,,::,,,,~~~~~~~~~BB~~~~~~~~~::,,,,,,,,,,TT',
    'TT,,,,,,,,::,,,,BBBBBBBBBBBBBBBBBBBB::,,,,,,,,,,TT',
    'TT,,,,,RR,::,,,,BBBBBBBBBBBBBBBBBBBB::,,,,,,,,,,TT',
    'TT,,,,,RR,::,,,,~~~~~~~~~BB~~~~~~~~~::,,,,,,,,,,TT',
    'TT,,,,,,,,::,,,,~~~~~~~~~BB~~~~MMM~~::,,YY,,,,,,TT',
    'TT,,,,,,,,::,,,,~~~~~~~~~BB~~~~MMM~~::,,YY,,,,,,TT',
    'TT,YYY,,,,::,,,,~~~~~~~~~BB~~~~~~~~~::,,,,,,,,,,TT',
    'TT,YYY,,,,::,,,,~~~~~~~~~BB~~~~~~~~~::,,,,,,~~,,TT',
    'TT,,,,,,,,::,,,,,,,,,,,,,BB,,,,,,,,,::,,,,,,~~,,TT',
    'TT,,,,,,,,::,,,,,,,,,,,,,BB,,,,,,,,,::,,,,,,,,,,TT',
    'TT........::.............BB.........::,,,,,,,,,,TT',
    'TT;;;;;;;;BB;;;;;;;;;;;;;BB;;;;;;;;;BB;;;;;;;;;;TT',
    'TT~~~~~~~~BB~~~~~~~~~~~~~~~~~~~~~~~~BB~~~~~~~~~~TT',
    'TT~~~~~~~~BB~~~~~~~~~~~~~~~~~~~~~~~~BB~~~~~~~~~~TT',
    'TT~~~~~~~~BB~~~~~~~~~~~~~~~~~~~~~~~~BB~~~~~~~~~~TT',
    'TT;;;;;;;;BB;;;;;;;;;;;;;;;;;;;;;;;;BB;;;;;;;;;;TT',
    'TT,,,,,,,,::,,......................::,,,,,,,,,,TT',
    'TT,,,,,,,,::,,......................::,,,,,,,,,,TT',
    'TT,,~~,,,,::::::::::::::::::::::::::::::::::::::::',
    'TT,,~~,,,,::::::::::::::::::::::::::::::::::::::::',
    'TT,,,,,,,,,,,,..,,,,,,,,,,,,,,~~,,,,,,,,,,,,,,..TT',
    'TTTTT,,,,,,,,,..,,,,TTT,,,,,,,~~,,,,,,,,,,YY,,..TT',
    'TTTTT,,,,,,,,,..,,,,,,,,,,,,,,,,,,,,,,,,,,YY,,..TT',
    'TT..............................................TT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'RIVER ROAD NORTH', MW: W, MH: H, map: m, route: 'river_north', start: [47, 36],
    signs: [
      { x: 47, y: 38, text: ['ROUTE 13: RIVER ROAD NORTH', 'NORTH: Prairieton   EAST: Spirit Camp'] },
      { x: 8, y: 2, text: ['NORTH: PRAIRIETON', 'College town at the edge of the prairie.'] },
      { x: 24, y: 12, text: ['SINK MARSH BOARDWALK', 'Stay on the boards. The marsh floor is deeper than it looks.'] },
    ],
    buildings: [],
    npcs: [
      ['elder', 27, 28, ['This boardwalk was built for birders.', 'Now the KEENLING use it more than people do.']],
      ['ranger', 34, 10, ['PRAIRIETON is just up the road.', 'Mind the students. They battle anyone awake.']],
    ],
    exit(nx, ny) {
      if (nx >= W && ny >= 36 && ny <= 37) return ['spirit', 0, ny - 17];
      if (ny < 0 && nx >= 6 && nx <= 7) return ['prairieton', nx + 32, AREAS.prairieton.MH - 1];   // v0.56: Prairieton open
    },
  };
}
// v0.34 dead ends (Rob 12-14 "do the first 5"; Launch Range was already built).
// SHIPWRECK REEF (real anchor: 1715 treasure fleet wrecks off the Treasure Coast). Boat from Grovepoint's dock (BLOSSOM BADGE).
// Sand cays joined by wreck timbers: landing cay -> north bar -> NE cay (ledge down) -> the wreck -> south reef bar, SW spit pocket.
function buildReef() {
  const ROWS = [
    '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    '~~~~R;;;;;;;;;,,,,,,;R~~~~~~;;;;;Y~~',
    '~~~~;,,,,,,,,R,,,,,,;;BBBBBB;,,,,;~~',
    '~~~~;,,,,,,,,;,,,,,,;;~~~~~~;,,,,;~~',
    '~~~~;;;;;;;;;;;;;;;;;;~~~~~~;,,,,;~~',
    '~~~~~~~~~BB~~~~~~~~~~~~~~~~~;,,,,;~~',
    '~~~~~~~~~BB~~~~~~~~~~~~~~~~~Y;;;;;~~',
    '~~~~~~~~~BB~~~~~~~~~~~~~~~~~;;;;;;~~',
    '~~~~~~~~~BB~~~~~~~~~~~~~~~~~;;;;;;~~',
    '~~~~~~;;;;;;Y;~~~~~~~~~~~~~~LLLLLL~~',
    '~~~~~~;,,,,,;;~~~~~;;;;;;;;;;;;;;;~~',
    '~~~~~~;,,,,,;;~~~~~;,,,;;;;;;;;;;;~~',
    '~~~~~~;,,,,,;;~~~~~;,,,RRR;;;;;;;;~~',
    'BBBBBB;;;;;;;;BBBBB;,,,;;;;;~~~~~~~~',
    'BBBBBB;;;;;;;;BBBBB;;;;;;;;;~~~~~~~~',
    '~~~~~~;;;;;;;Y~~~~~;;;;;,,,;~~~~~~~~',
    '~~~~~~;;,,,,,;~~~~~;;;R;,,,;~~~~~~~~',
    '~~~~~~;;,,,,,;~~~~~;;R;;,,,;~~~~~~~~',
    '~~~~~~;;,,,,,;~~~~~;;;;;;;;;~~~~~~~~',
    '~~~~~~Y;;;;;;;~~~~~~~~~~BB~~~~~~~~~~',
    '~~~~~~~~~~~~~~~~~~~~~~~~BB~~~~~~~~~~',
    '~~~~~~~~~~~~~~~~~~~~~~~~BB~~~~~~~~~~',
    '~~~~~~~~;;;;;;;;;Y;;;;;;;;;,,,,;~~;~',
    '~~;;;~~~;;,,,,,,;;;;;;;;;;;,,,,;~~;~',
    '~~,,;;;;;;,,,,,,RR;,,,,,,;;,,,,BBB;~',
    '~~,,;~~~;;,,,,,,;;;,,,,,,;;,,,,;~~;~',
    '~~;;;~~~;;;;;;;;;;;,,,,,,;Y;;;;;~~;~',
    '~~~~~~~~;Y;;;;;;;;;;;;;;;;;;;;;;~~~~',
    '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'SHIPWRECK REEF', MW: W, MH: H, map: m, route: 'shipwreck_reef', start: [1, 13],
    signs: [
      { x: 6, y: 12, text: ['SHIPWRECK REEF', 'A treasure fleet sank here in a hurricane, three hundred years ago.'] },
      { x: 19, y: 10, text: ['THE WRECK', 'Divers: mind the coin crabs. They do not share.'] },
    ],
    buildings: [],
    npcs: [
      ['sailor', 7, 15, ['Boat back to GROVEPOINT leaves whenever you like.', 'Just walk back down the dock.']],
      ['elder', 9, 22, ['On foggy nights you can hear singing from the wreck.', 'BILGEWISP rise out of the old timbers and hum along.']],
    ],
    exit(nx, ny) { if (nx < 0 && ny >= 13 && ny <= 14) return ['grove', AREAS.grove.MW - 1, ny]; },
  };
}
// BONE VALLEY PITS (real anchor: Polk County phosphate mines and fossil beds). South of Citrus Ridge.
// Haul-road loop around flooded pit lakes and spoil mounds; NE spoil bench drops by ledge; SW ledge into a fossil pocket.
function buildBone() {
  const ROWS = [
    'TTTTTT::TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTT::TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TT,,,,::;,,,,,,,,,,;~~~~~~~;,,,,,,,,,,TT',
    'TT,,,,::;,,,,,,RR,,;~~~~~~~;,,,,,,,,,,TT',
    'TT,,,,::;,~~~,,,,,,;~~~~~~~;,,,,,,,,,,TT',
    'TT,,,,::;,~~~,,,,,,;~~~~~~~;,,,,,,,,,,TT',
    'TT,,,,::;,,,,,,,,,,;~~~~~~~;,,,,,,,,,,TT',
    'TT,,,,::;RRRRR;RRR;;~~~~~~~;,,,,,,,,,,TT',
    'TT,,,,::;,,,,,,,,,;;~~~~~~~;LLLLL;;LLLTT',
    'TT,,,,::;,,RR,,,,,;;~~~~~~~;;;;;;;;;;;TT',
    'TT,,,,::;,,RR,,,,,;;~~~~~~~;;;;;;;RRR;TT',
    'TT,,,,::;,,,,,,,,,;;;;;;;;;;;;;;;;;;;;TT',
    'TT;;;;::;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;TT',
    'TT;;;;::::::::::::::::::::::::::;;;;;;TT',
    'TT;;;;::::::::::::::::::::::::::;;;;;;TT',
    'TT,,,,,,,,,,,;;;;;;;;;;;;;;;;;::;,,,,,TT',
    'TT,,,,,,,,,,,;~~~~~~~~~~~~~~;;::;,,,,,TT',
    'TT,,~~~,,,,,,;~~~~~~~~~~~~~~;;::;,,,,,TT',
    'TT,,~~~,,,,,,;BB,,,~~~~~~~~~;;::;,,RR,TT',
    'TT,,~~~,,,,,,;~~,,,~~~~~~~~~;;::;,,RR,TT',
    'TT,,,,,,,,,,,;~~~~~~~~~~~~~~;;::;,,,,,TT',
    'TT,,,,,,,,,,,;~~~~~~~~~~~~~~;;::;,,,,,TT',
    'TTLLLL;RRRRR;;;;;;;;;;;;;;;;;;::;,,,,,TT',
    'TT;;;;RR;;;;::::::::::::::::::::;,,,,,TT',
    'TT;,,,;R;;;;::::::::::::::::::::;,,,,,TT',
    'TT;,,,;R;;;;,,,,,,,,,,,,,,,,,,;;;,,,,,TT',
    'TT;,,,;;;;;;,,,,,,,,RR,,,,,,,,;;RRRRRRTT',
    'TTR;;;;R;;;;,,,,,,,,,,,,,,,,,,;;;;;;;;TT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'BONE VALLEY PITS', MW: W, MH: H, map: m, route: 'bone_valley', start: [6, 1],
    signs: [
      { x: 8, y: 2, text: ['BONE VALLEY PITS', 'Old phosphate diggings. Fossil hunters welcome. Keep out of the pit lakes!'] },
      { x: 12, y: 12, text: ['FOSSIL BED', 'Shark teeth older than Sabalia itself. Some of them still bite.'] },
    ],
    buildings: [],
    npcs: [
      ['elder', 9, 12, ['The pits dug up teeth the size of your hand.', 'TOOTHSHARD float right out of the spoil piles at night.']],
      ['ranger', 31, 12, ['That white stack drips something nasty.', 'GYPSOOZE ooze out of it. Grass never grows back where they crawl.']],
    ],
    exit(nx, ny) { if (ny < 0 && nx >= 6 && nx <= 7) return ['ridge', nx, AREAS.ridge.MH - 1]; },
  };
}
// SPIRIT CAMP (real anchor: Cassadaga spiritualist camp). North of River Road.
// A lane loop round Spirit Pond; seance circle in the west hammock; ledges off the north woods; SE pocket behind trees.
function buildSpirit() {
  const ROWS = [
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TT,,,,,,,,,.***...................TT',
    'TT,TT,,,,,,.***...................TT',
    'TT,TT,,,,,,.......................TT',
    'TT,,,,,,,,,.......................TT',
    'TTLLL..........................LLLTT',
    'TT,,,::::::::::::::::::::::::::,,,TT',
    'TT,,,::::::::::::::::::::::::::,,,TT',
    'TT,,,::........;~~~~~~~~;....::,,,TT',
    'TT,,,::.,,,,,,.;~~~~~~~~;,,,,::,,,TT',
    'TT,,,::.,,,,,,.;~~~~~~~~;,,,,::,,,TT',
    'TT,,,::.,,**,,.;~~MMMM~~;,,,,::,,,TT',
    'TT,,,::.,,**,,.;~~MMMM~~;,Y,,::,,,TT',
    'TT,,,::.,,,,,,.;~~MMMM~~;,,,,::,,,TT',
    'TT,,,::.,,,,,,.;~~~~~~~~;,,Y,::,,,TT',
    'TT,,,::.,,,,,,.;~~~~~~~~;,,,,::,,,TT',
    'TT,,,::.,,,,,,.;~~~~~~~~;,,,,::,,,TT',
    'TT,,,::......................::,,,TT',
    ':::::::::::::::::::::::::::::::,,,TT',
    ':::::::::::::::::::::::::::::::...TT',
    'TT.,,,,,,,,.::................T...TT',
    'TT,,,,,,,,,.::.,,,,,,,,,,,,,,,TTTTTT',
    'TT,~~,,,,,,.::.,,,,,TTT,,,,,,,T...TT',
    'TT,~~,,,,,,.::.,,,,,TTT,,,,,,,..,,TT',
    'TT,,,,,,,,,.::.,,,,,,,,,,,,,,,T.,,TT',
    'TTTT,,,,,,,.::.,,,,,,,,,,,,,,,T.,,TT',
    'TT..........::....................TT',
    'TTTTTTTTTTTT::TTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTT::TTTTTTTTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'SPIRIT CAMP', MW: W, MH: H, map: m, route: 'spirit_camp', start: [12, 28], glow: true,
    signs: [
      { x: 11, y: 21, text: ['SPIRIT CAMP', 'Readings daily. Please keep your voice down near the pond.'] },
      { x: 14, y: 18, text: ['SPIRIT POND', 'Lights are often seen over the water. Do not follow them.'] },
      { x: 24, y: 6, text: ['SPIRIT CAMP INN', 'Rest for travelers and their monsters.'] },
      { x: 3, y: 18, text: ['WEST: RIVER ROAD NORTH', 'Route 13 to Prairieton.   SOUTH: Route 12'] },
    ],
    buildings: [
      { x: 12, y: 2, w: 5, h: 5, art: 'houseRed', door: [14, 6], text: ['A sign on the door: "READINGS BY APPOINTMENT."', 'Somewhere inside, a cat is purring.'] },
      { x: 19, y: 2, w: 5, h: 5, art: 'houseGreen', door: [21, 6], text: ['The porch light flickers on as you knock...', '...and off again. Nobody answers.'] },
      { x: 25, y: 2, w: 5, h: 5, art: 'healHall', door: [27, 6], enter: ['center_s', 5, 7] },
    ],
    npcs: [
      ['girl', 10, 9, ['A WISPLET bobbed over the pond last night.', 'I followed it, and somehow I ended up right back here.']],
      ['elder', 27, 18, ['SEANKIT stare at empty corners.', 'When they grow up, they stare back at whatever is there.']],
      ['ranger', 4, 21, ['Halfway between the Cape and PRAIRIETON, this camp is where river folk rest.', 'The INN keeps a light on all night.']],
    ],
    exit(nx, ny) {
      if (ny >= H && nx >= 12 && nx <= 13) return ['river', nx, 0];
      if (nx < 0 && ny >= 19 && ny <= 20) return ['river_n', AREAS.river_n.MW - 1, ny + 17];   // v0.44: west = Route 13
    },
  };
}
// OLD FORT (real anchor: St. Augustine's coquina fort). South of River Road.
// A moated coquina fort: north drawbridge and south sally port make a loop; east dune shore with a ledge.
function buildFort() {
  const ROWS = [
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT::TTTT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT::TTTT',
    'TT,,,,,,,,,,,,,,,,,,..............::YYTT',
    'TT,,,YY,,,,,,,,,,,,,..............::YYTT',
    'TT,,,YY,,,,,,,R:::::::::::::::::::::..TT',
    'TT,,,,,,,,,,,,,:::::::::::::::::::::..TT',
    'TT,,,,,,,,,,,,,::,,,......,,,,,,,,,,,,TT',
    'TT.............::.........,,,,,,,,,,,,TT',
    'TT,,~~~~~~~~~~~BB~~~~~~~~~~~;;;;;;;;;;TT',
    'TT,,~KK~~~~~~~~BB~~~~~~~~KK~;;;;;;;;;;TT',
    'TT,,~KKKKKKKKKK..KKKKKKKKKK~;;;,,,,,,;TT',
    'TT,,~~KKKKKKKKK..KKKKKKKKK~~;;;,,,,,,;TT',
    'TT,,~~KK................KK~~;;;,,,,,,;TT',
    'TT,,~~KK.,,,,,,.....R...KK~~;;;,,,,,,;TT',
    'TT,,~~KK.,,,,,,.........KK~~;;;,,,,,,;TT',
    'TT,,~~KK.,,,,,,.........KK~~LLLLL;;LLLTT',
    'TT,,~~KK.........,,,,,..KK~~;;;;;RR;;;TT',
    'TT,,~~KK.........,,,,,..KK~~;;;;;;;;;;TT',
    'TT,,~~KK....R....,,,,,..KK~~;;;,,,,,,;TT',
    'TT,,~~KK.........,,,,,..KK~~;;;,,,,,,;TT',
    'TT,,~~KK................KK~~;;;,,,,,,;TT',
    'TT,,~~KKKKKKKKKKKKKKKK..KK~~;;;,,,,,,;TT',
    'TT,,~KKKKKKKKKKKKKKKKKBBKKK~;;;,,,,,,;TT',
    'TT,,~KK~~~~~~~~~~~~~~~BB~KK~;;;;;;;;;;TT',
    'TT,,~~~~~~~~~~~~~~~~~~BB~~~~;;;;;;;;;;TT',
    'TT,,;;;;;;;;;;;;;;;;;;;;;;;;.;;;;;;;;;TT',
    'TT,,,,,,,,YY,,,,,,,,,,RR,,,,..........TT',
    'TT,,,,,,,,,,,,,,,,,,,,,,,,,,..........TT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'OLD FORT', MW: W, MH: H, map: m, route: 'old_fort', start: [34, 1],
    signs: [
      { x: 33, y: 2, text: ['OLD FORT', 'Built of coquina shell stone. Cannonballs sank into the walls instead of breaking them.'] },
      { x: 14, y: 7, text: ['NORTH GATE', 'Drawbridge open dawn to dusk. The garrison left long ago. Mostly.'] },
    ],
    buildings: [],
    npcs: [
      ['ranger', 18, 13, ['I lock up at dusk, but the night watch never leaves.', 'DRILLSHADE still march the walls, calling the old drills.']],
      ['boy', 30, 24, ['The coquina here is the same shell stone COQUILL are made of!', 'They love these walls.']],
    ],
    exit(nx, ny) { if (ny < 0 && nx >= 34 && nx <= 35) return ['river', nx, AREAS.river.MH - 1]; },
  };
}
// v0.27 CAPE HALCYON (Space Coast town, real anchor: Titusville/Cape Canaveral). South: Glowwater Lagoon bridge.
// North Beachline, west River Road and east Launch Range are closed for now; the gym is still being built.
function buildCape() {
  const W = 32, H = 26, m = newArea(W, H);
  fill(0, 0, W, 2, 'T'); fill(0, H - 2, W, 2, 'T'); fill(0, 0, 2, H, 'T'); fill(W - 2, 0, 2, H, 'T');
  fill(15, 10, 2, 16, ':');                                 // bridge road from the lagoon
  fill(2, 12, 28, 2, ':'); fill(0, 12, 2, 2, ':'); fill(30, 12, 2, 2, ':'); // Launch Avenue (west/east closed)
  fill(15, 0, 2, 12, ':');                                  // north road (River Road; v0.42 swap with the west road)
  fill(7, 9, 1, 3, ':'); fill(12, 9, 1, 3, ':'); fill(22, 8, 1, 4, ':');
  fill(20, 15, 9, 8, ';'); fill(26, 2, 4, 10, '~'); fill(24, 15, 6, 9, '~'); // river shore + Banana River
  fill(21, 7, 2, 1, ':');                                   // v0.29: gym path
  fill(20, 16, 3, 1, 'F'); fill(20, 20, 3, 1, 'F');         // launch viewing park rails
  for (const [a, b] of [[4, 21], [14, 22], [3, 10], [18, 18], [21, 18], [9, 15]]) m[b][a] = '*';
  for (const [a, b] of [[3, 20], [13, 15], [18, 22]]) m[b][a] = 'Y';
  fill(2, 22, 3, 2, 'T');
  return {
    name: 'CAPE HALCYON', MW: W, MH: H, map: m, route: null, start: [15, 23],
    signs: [
      { x: 14, y: 14, text: ['CAPE HALCYON', 'Gateway to the stars.'] },
      { x: 18, y: 7, text: ['CAPE HALCYON GYM', 'Leader: VEGA, the flight director. Type: ELECTRIC and FLYING'] },
      { x: 6, y: 9, text: ['INN', 'Free healing for every monster.'] },
      { x: 11, y: 9, text: ['ORBIT MARKET', 'Launch-day supplies, medicine and Skill Seeds.'] },
      { x: 19, y: 17, text: ['LAUNCH VIEW PARK', 'On launch days the whole town stops to watch.'] },
      { x: 3, y: 11, text: ['WEST: BEACHLINE', 'Route 8 to Starlight City.'] },
      { x: 29, y: 11, text: ['EAST: LAUNCH RANGE', 'Restricted area. Crews with the LIFTOFF BADGE only.'] },
      { x: 17, y: 2, text: ['NORTH: RIVER ROAD', 'Route 12 to Prairieton.'] },
    ],
    buildings: [
      { x: 5, y: 4, w: 5, h: 5, art: 'healHall', door: [7, 8], enter: ['center_c', 5, 7] },
      { x: 10, y: 3, w: 5, h: 6, art: 'stall', door: [12, 8], shop: 'cape_market' },
      { x: 19, y: 2, w: 5, h: 5, art: 'gymLaunch', door: [21, 6], enter: ['gym3', 5, 12] },
      { x: 4, y: 15, w: 5, h: 5, art: 'lab', door: [6, 19], text: ['LAUNCH CONTROL ANNEX. The door is badge-locked.', 'Through the glass: screens full of countdown clocks.'] },
      { x: 9, y: 17, w: 5, h: 5, art: 'houseGreen', door: [11, 21], text: ['It\'s locked. A note: "At the causeway for the launch!"'] },
    ],
    npcs: [
      ['elder', 9, 13, ['I watched the first rockets go up from this very street.', 'Monsters still gather on the shore every launch night.']],
      ['girl', 18, 12, ['The gym leader here trains ELECTRIC and FLYING types.', 'VEGA is back from launch season. Good luck!']],
      ['boy', 22, 19, ['Sometimes a glowing rock falls near the launch range.', 'Grown-ups say it\'s just space junk. I don\'t think so.']],
      ['ranger', 28, 13, ['LAUNCH RANGE is restricted.', 'Win the LIFTOFF BADGE from VEGA and you count as crew.']],
    ],
    exit(nx, ny) {
      if (ny >= H && nx >= 15 && nx <= 16) return ['lagoon', nx - 5, 0];
      if (ny < 0 && nx >= 15 && nx <= 16) return ['river', nx + 5, AREAS.river.MH - 1];   // v0.42: north = River Road (Prairieton); v0.44 split map
      if (nx < 0 && ny >= 12 && ny <= 13) return ['beachline', AREAS.beachline.MW - 1, ny + 29]; // west = Beachline (Starlight)
      if (nx >= W && ny >= 12 && ny <= 13) return badges.includes('liftoff') ? ['launch', 0, ny] : 'LAUNCH RANGE is restricted. Crews only: show a LIFTOFF BADGE.';
    },
  };
}
// v0.46 STARLIGHT CITY (gym 4; real anchor: downtown Orlando, Lake Eola fountain, citrus heritage; the theme parks are
// out of town). Rob 12-14: "more of a city feel. More stuff to buy, people, houses" + paved ground (AREA.paved).
// Street grid: Boulevard rows 20-21 (east exit: Beachline), North Rd x10-11 (Route 10, closed), South Rd x14-15
// (Route 9, closed), Center Ave x30-31, Upper St rows 10-11, Lower St rows 30-31. Draft: design/maps/starlight.py.
function buildStarlight() {
  const ROWS = [
    'TTTTTTTTTT::TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTT::TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TT........::.*...........*....................TT',
    'TT........::.*.~~~~~~~~..*....::..............TT',
    'TT........::.*.~~~RR~~~..*....::..............TT',
    'TT........::.*.~~~RR~~~..*....::..............TT',
    'TT........::.*.~~~~~~~~..*....::..............TT',
    'TT........::.*.~~~~~~~~..*....::..............TT',
    'TT........::.*...........*....::..............TT',
    'TT........::.*...........*....::..............TT',
    'TT::::::::::::::::::::::::::::::::::::::::::::TT',
    'TT::::::::::::::::::::::::::::::::::::::::::::TT',
    'TT........::..................::..............TT',
    'TT........::Y...............Y.::..............TT',
    'TT........::..................::..............TT',
    'TT........::..................::..............TT',
    'TT........::..................::..............TT',
    'TT........::Y...............Y.::..............TT',
    'TT........::..................::..............TT',
    'TT..Y...Y.::.....Y......Y.....::.....Y....Y...TT',
    'TT::::::::::::::::::::::::::::::::::::::::::::::',
    'TT::::::::::::::::::::::::::::::::::::::::::::::',
    'TT..Y...Y.....::.Y......Y.....::...Y......Y...TT',
    'TT............::..............::..............TT',
    'TT............::..............::.Y..........Y.TT',
    'TT............::..............::..............TT',
    'TT............::..............::..............TT',
    'TT............::..............::..............TT',
    'TT............::..............::..............TT',
    'TT............::..............::..............TT',
    'TT::::::::::::::::::::::::::::::::::::::::::::TT',
    'TT::::::::::::::::::::::::::::::::::::::::::::TT',
    'TT............::..............::..............TT',
    'TTOOOOOOOO....::..............::.************.TT',
    'TTO......O....::..............::.***......***.TT',
    'TTO......O....::..............::.***......***.TT',
    'TTOOO..OOO....::..............::.************.TT',
    'TT............::..............................TT',
    'TTTTTTTTTTTTTT::TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTT::TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  const B = (art, x, y, w, h, o) => Object.assign({ x, y, w, h, art, door: [x + (w >> 1), y + h - 1] }, o);
  const home = (...t) => ({ text: t });
  return {
    name: 'STARLIGHT CITY', MW: W, MH: H, map: m, route: null, start: [46, 20], paved: true,
    signs: [
      { x: 45, y: 22, text: ['STARLIGHT CITY', 'The city that never dims.'] },
      { x: 6, y: 9, text: ['STARLIGHT STAGE (GYM)', 'Leader: SABLE, the illusionist. Type: NORMAL and DARK'] },
      { x: 36, y: 18, text: ['INN', 'Free healing for every monster.'] },
      { x: 38, y: 18, text: ['SPOTLIGHT MARKET', 'Show-night supplies, medicine and Skill Seeds.'] },
      { x: 12, y: 2, text: ['NORTH: ROUTE 10', 'Sandpine Scrub, then Silverrun.'] },
      { x: 16, y: 37, text: ['SOUTH: ROUTE 9', 'Cowpen Prairie, then Bigwater.'] },
      { x: 16, y: 9, text: ['LAKE LUMA', 'At night the fountain lights up in every color.'] },
      { x: 29, y: 19, text: ['LUMA DEPT. STORE', 'Five floors of everything. Medicine, gear and Skill Seeds.'] },
      { x: 16, y: 28, text: ['CORNER CAFE', 'Berries, snacks and a cold drink for the road.'] },
      { x: 29, y: 28, text: ['SKILL SEED SHOP  |  CITY GIFTS', 'Rare Skill Seeds next door to held items for your team.'] },
    ],
    buildings: [
      B('gymStage', 3, 4, 5, 5, { enter: ['gym4', 5, 12] }),
      B('aptBlue', 33, 3, 5, 6, home('BLUE HERON APARTMENTS. The buzzer list is long.', 'Someone upstairs is practicing a trumpet.')),
      B('aptPeach', 39, 3, 5, 6, home('A note on the door: "Rehearsal tonight. Don\'t wait up!"')),
      B('houseRed', 3, 13, 5, 5, home('An old citrus-grove house, the last one downtown.', 'A sign says: "Not for sale. Ever."')),
      B('deptStore', 17, 12, 8, 7, { shop: 'starlight_dept' }),
      B('healHall', 33, 13, 5, 5, { enter: ['center_sc', 5, 7] }),
      B('stall', 39, 12, 5, 6, { shop: 'starlight_market' }),
      B('houseGreen', 3, 23, 5, 5, home('Nobody answers. Through the window, a SKILL SEED sits on the shelf like a trophy.')),
      B('aptMint', 8, 23, 5, 5, home('MINT STREET FLATS. Laundry hangs from every balcony.')),
      B('cafe', 17, 23, 5, 5, { shop: 'starlight_cafe' }),
      B('seedShop', 23, 23, 5, 5, { shop: 'starlight_seeds' }),
      B('boutique', 33, 23, 5, 5, { shop: 'starlight_gifts' }),
      B('aptPeach', 39, 23, 5, 6, home('LAKEVIEW TOWER. The doorman nods but won\'t let you in.')),
      B('houseRed', 17, 32, 5, 5, home('It\'s locked. A note: "Gone to the theme parks. Back Monday!"')),
      B('houseGreen', 23, 32, 5, 5, home('You hear a monster snoring inside. Loudly.')),
    ],
    npcs: [
      ['ranger', 45, 19, ['Welcome to STARLIGHT CITY!', 'BEACHLINE runs east from here, out to CAPE HALCYON and the beaches.']],
      ['girl', 20, 9, ['When the fountain lights up at night, monsters come to the lake to watch.']],
      ['boy', 27, 6, ['The theme parks are way out of town.', 'Mom says we\'ll go when the highway opens.']],
      ['elder', 12, 15, ['All of this was orange groves when I was a boy.', 'That red house on the corner is the last of them.']],
      ['girl', 7, 19, ['SABLE\'s gym is a real theater!', 'I swear her monsters vanish right off the stage.']],
      ['boy', 26, 19, ['The DEPT. STORE has everything. Medicine, Skill Seeds, the works.']],
      ['keeper', 36, 19, ['The INN never closes. Neither does the city!']],
      ['grower', 22, 29, ['The CAFE\'s berries come from the groves out west.', 'Give one to your monster to hold. It eats it when it needs to.']],
      ['sailor', 29, 24, ['The SKILL SEED SHOP stocks seeds you can\'t find anywhere else.']],
      ['hiker', 6, 32, ['They kept one orange grove in the middle of the city.', 'The trees still fruit every winter.']],
      ['picker', 38, 34, ['This park is the quietest spot downtown.']],
      ['elder', 44, 15, ['Dark monsters hide in the alleys after sundown.', 'A SPOTLIGHT POD helps you catch them. And ghosts, too.']],
      ['girl', 28, 37, ['Lower Street is where the locals live.', 'Tourists never make it this far south.']],
      ['birder', 16, 26, ['SABLE\'s monsters make you miss, then hit you where it hurts.', 'Bring something that can take a lucky hit.']],
      ['boy', 44, 28, ['Ever wonder why it\'s called STARLIGHT? The city lights glow all night.', 'You can\'t see a single real star!']],
    ],
    exit(nx, ny) {
      if (nx >= W && ny >= 20 && ny <= 21) return ['beachline', 0, ny - 18];
      if (ny < 0 && nx >= 10 && nx <= 11) return ['scrub', nx, AREAS.scrub.MH - 1];   // v0.53: Route 10 open
      if (ny >= H && nx >= 14 && nx <= 15) return ['prairie', nx, 0];   // v0.52: Route 9 open
    },
  };
}
// v0.52 COWPEN PRAIRIE (Route 9): Bigwater north to Starlight City. The herd stands penned across the old drive road,
// so the way round is west over burned ground or east past the crane pond. a palmetto, H cattle. Draft: design/maps/prairie.py.
function buildPrairie() {
  const ROWS = [
    'TTTTTaaaaaaaaa::aaTTTTTaaaaaaaaaTTTTTaaa',
    'TTTTTTaaaaaaaa::aaaTTTaaaaaaaaaaTTTTTaaa',
    'TTTTTTaaaaaa..::....aaaaaaaaaaaaTTTTTTTa',
    'TTTTTTaaaaa...::::::::::::.aaaaaTTTTTTTT',
    'TTTTTTaaa.....::.......,::.,..aaaTTTTTTT',
    'TTTTTTaa.,,,,,,,.,....,.::,a,..aaTTTTTTT',
    'TTTTTaaaa,,,,,,.,.....,,::.,,,..aTTTTTTT',
    'aaaaaaaaFFFFFFFFFFFFFFF.::.....aaTTTTTTT',
    'aaaaaaaaaa...,::,,,,,,,a::...aaaaaTTTTTa',
    'aaaaaaaaaaa...::::::::::::aaaaaaaaaaaTaa',
    'aaFFFFFFFFFFF.::.FFFFFFFFFFFFFFFFaaaaaaa',
    'aaaaaaaaaaaa..::.aaaaaaaaaaaaaaaaaaaaTaa',
    'aaaTTTTTaaaaa.::.aaaaaaaaaaaaaaaaaaTTTTT',
    'aaTTTTTTTaaaaa::...............aaaTTTTTT',
    'aTTTTTTTTaa...::................aaTTTTTT',
    'aTTTTTTTTaa...::...a.............aTTTTTT',
    'aaTTTTTTT......:::.............a.aTTTTTT',
    'aaTTTTTTTa.,,,.:::..............aaTTTTTT',
    'aaaTTT.....,,,..::................aTTTTT',
    'aaaa.......,a,..::...........a......aTTa',
    'aaa...aa..,,....::a..................aaa',
    'aaa.............::.................a..aa',
    'aa,.,,.,,,,,aa..::..........,,.,,,,,,,aa',
    'aa,..,,.a.,,..a.::.........aa.,,..,,,,,a',
    'aaa..,,,,aa,.aaa::aaaaaaaaaa.,aa.,,,,,aa',
    'aaa.,,,,,,,,aFFFFFFFFFFFFFF,,,,.,,,,,aaa',
    'TT.,,,,.,,,,aF.H*H..H..HHHF,,.,,,,,,.,aa',
    'TT,.a,,.,,.,aF.H.HHH..HHH.Fa.......a..aa',
    'TTT..........F.HHHH.H..HHHFaa.j~~.....aT',
    'TTaa.........F*HH.H...H.HHFajj~~~j...aTT',
    'aaa.........aF.HH.HH..H...Fjj~~~~j..aaTT',
    'aaa....LLLLaaF*.HHHHH.*..HFjj~~~~....aTT',
    'aa.,..,.,,.aaF.H.H...H..*HFa~~~~~....aTa',
    'aaa,,,,aaaaaaFHHH.H.H.H...Faaj~~~,,,.aaa',
    'aa..,,,aaaaaaF..HHHH..HH..Faaa~~j,,,aaaa',
    'aaa,,,,,,aaaaF.H*.H...H.H.Faaaj~.....aaa',
    'aa.,.,,,,,...FHHHH...H..HHFaa.........aa',
    'aa.....LLLL...............Fa.,,,,.,.,,aa',
    'aaa,,,,,,,,,aFHHHH....HH..Fa,,,,,,a,,aaa',
    'aaaa,aa,,.,,,FHH.H.HHHH...Faa,,,,,,.aaaa',
    'aaaa,,,.,,,.aFHHHHHH.HH..HFa,,,aa,.,.aaa',
    'aaaaa.....a..FFFFFFFFFFFFFF.........aaaa',
    'aaaaa...........::..................aaaa',
    'aaaa....a...aa..::............aa..a..aaa',
    'aaaaa...........::....a..............TTa',
    'aTaaaaaaa.......::..............aaaTTTTa',
    'TTTTaaaaaaaa....::...........aaaaaaTTTTT',
    'TTTTTTaaaaaaa...::......TTTaaaaaaaTTTTTT',
    'TTTTTTaaaaaaaa..::...aaaTTTaaaTaaaaTTTTT',
    'TTTTTTTaaaaaaaa.::.aaaaaaaaTTTTTTaaTTTTT',
    'TTTTTTTaaaaaaaa,,,,aaaaaaaTTTTTTTTaaaaTa',
    'TTTTTTTTTTTaaaa,,,,aaaaaaTTTTTTTTTaaaaaa',
    'TTTTTTTTTTTTaa..::..aaaaaTTTTTTTTTaaaaaa',
    'TTTTTTTTTTTTaaa.::..aaaaTTTTTTTTTTaaaaaa',
    'TTTTaTTTTTTTaaa.::.aaaaaTTTTTTTTTTaaaaaa',
    'aaaaaTTTTTTTaaa.::.aaaaaaTTTTTTTTTaaaaaa',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'COWPEN PRAIRIE', MW: W, MH: H, map: m, route: 'prairie', start: [16, 54], noBypass: [[16, 55], [14, 0]],
    dry: true, burnt: [0, 18, 12, 41], // dry grass; burned ground inside this box
    signs: [
      { x: 19, y: 53, text: ['ROUTE 9', 'COWPEN PRAIRIE. NORTH: Starlight City.'] },
      { x: 13, y: 2, text: ['ROUTE 9', 'SOUTH: Bigwater, by the drive road.'] },
      { x: 19, y: 42, text: ['HERD CROSSING', 'They do not move for you.'] },
      { x: 12, y: 42, text: ['PRESCRIBED BURN', 'This fire was on purpose.'] },
    ],
    buildings: [
      { x: 21, y: 13, w: 5, h: 5, art: 'houseRed', door: [23, 17], text: ['Boots sit on the porch. The coffee is still warm.'] },
      { x: 19, y: 3, w: 2, h: 3, art: 'lonePine', door: [19, 5], text: ['A tall old pine, split down the middle by lightning.'] },
    ],
    npcs: [
      ['grower', 27, 16, ['Cow hands here crack long whips.', 'That is why folks call them crackers.']],
      ['ranger', 13, 23, ['Fire keeps the prairie a prairie.', 'Without it, the woods would march right in.']],
    ],
    exit(nx, ny) {
      if (ny >= H && nx >= 16 && nx <= 17) return ['bigwater', nx + 6, 0];
      if (ny < 0 && nx >= 14 && nx <= 15) return ['starlight', nx, AREAS.starlight.MH - 1];
    },
  };
}
// v0.51 BIGWATER (lake town behind a dike; gym 5th slot). D dike slope, c sugar cane, j reeds, B pier.
// Draft: design/maps/bigwater.py.
// v0.53 SANDPINE SCRUB (Route 10): Starlight City north to Silverrun. Old beach dunes run north-south, so the way up
// zigzags trough by trough. q sand pine, a scrub, n ant-lion pit, < one-way side ledge. Draft: design/maps/scrub.py.
function buildScrub() {
  const ROWS = [
    'qqqqaqaaqqaqqaqqTqqTTqqq::qqqaqqqqqqqqqq',
    'qqqqqqqqaqaaaaTTTTTTTTTa::qqTTTTTTTTqaqq',
    'qaqaaaqaaqqqaTTTTTTTTTTq::aTTTTTTTTTTqaa',
    'aaqqqaqqqqqaqTTTTTTTTT..::qqTTTTTTTTTqqq',
    'qqqqqaqqaqqqqTTTTTT.....::...q.TTTTTTaaq',
    'qqqqaqqqaqaqaqTT........::,a,,..TTTaaqaq',
    'qqqaaqqqqqqqqqqq..~~....::.,.,,,.aqqqqaq',
    'aqqaaqaaqqqqqaaq.~~~~~..::,.,..,,qqqaqqq',
    'aaqqqqqaqaqqaqTT~~~~~a..::,.,,,,.Tqqqqaq',
    'aqaaqqqqaqaaaTTT..~~~~.......a...TTqqaqq',
    'qaqqaqqqqqqaaTTTTaq~.....aa....TTTTTqaaq',
    'aaqqaqqqqaqaqqaqqaqaq.qa.,,,.,,TTTTqaqqq',
    'qqqqaaqaqqaaaqaqqqaqaqqqq,,qq,,q......qq',
    'qaaqaqqaqqqqqaqaaaqqqqaqq.............aq',
    'qqaqqqaqqaqqqaqaaaaqqqaaq..............a',
    'qaqaqaqqqqaaaqaqqaaaqaqq..qq...qqq.....q',
    'qqqaqqqaqqqqaqqaqaaqaaqq.......qqq.aa..q',
    'aaqaqaaqqaqq.........aqqq.....qqaq.a...q',
    'qqaqqaaqqaqq.........aqaaa...aqqqa.....a',
    'qqaaaqqqaaaq...aaaaa.aqa,,,,,,aqq.....aa',
    'aqqaqqaqqaqa.aaaaaaaaqa,,,,,,,qqqq...aaq',
    'qqaqqaqqqqqq..aaaaaaqqa,,RnR,,qaqa...qaa',
    'aaqa.....qqaq,...,,,,aq..nnn.aqqaq...qqq',
    'aqaq...a..qqaqaa,qq,,qq...n..qaaa....aqq',
    'qqqa.....q..qa.....,.qq......qqa..,,,aqq',
    'qqqq..............qq.aq......aqq.qq,,.qq',
    'qqqa...........aa.q...<..qq...qq.,.,,,qq',
    'qaq...aa.aqq.q.a......<......qaq.,a.,qqq',
    'qaq......aqqaq........<.qq..aqqq.,,..qaq',
    'qqq,,,aaaqqqaa........<........<.,,,,qqq',
    'qaaq,.,,aqaqqa........<...aa...<.qq..aqq',
    'qaqa.qq,,,.<........aaqaa......<.....qaa',
    'qqqq.......<.qq.....aqqq..Rn...<.....qqq',
    'qqqq.RnR...<.......qqaqqa.nnn..<.....aaq',
    'qaaq.nnn...<,qq,,,,qaqaqq,RnR,qq......qa',
    'qqaq.Rn....<,,,,,,,qqqaqa,,,,,,q..qq.qqa',
    'qqaq,,,,,qqq,,RnR,,aqqaa,,,,qq,q.....qqa',
    'aqqa,qq,,qaa..nnn...qaaq.......qqaqaqaqa',
    'qqq,,,,,,aqqa.Rn......q..aa...aaqqqqqqqq',
    'aqq.aa..qaqa......aa.........aaqaqqaqqaq',
    'qq.......qqqq................qaqaqqaaaqq',
    'qq........qa..a.aa.qq..aa....aqaqqqqqaaq',
    'qqa..qq...aqq......qqqqaa...aqqaqqqaqqaq',
    'qqa.......qqqa......aqqaq....qqqaqqqaaqq',
    'aaqa......qaqqqaaaaqqqqqq....qaqqaqqqaqq',
    'aaaqa...aqaaqqqqqqqqqqqaq....qqaaqqaqqqq',
    'aaqaa....aaqaqaqqqqqaqaqaaqqqqqqaqqaqqaq',
    'qqqq.....aaaqqaaqqqqqqqqqqqqqqaqaqaqaaqq',
    'qqaaq,,,.......qqqqqqqqqqaaaqaaqaaqqaqqq',
    'qa,,,,,,,,...aqaqqaaqqqaaaaqqqqqqaaqqaaq',
    'q,,,,,,,a.::...qqqqqaqaaqaqaqqaqqaqqaaaq',
    'a,,,,,,...::...qaqaqqqqqqaqaqaqqqqaqaaaa',
    'a,.,,,....::....aaqqqaqaqqaqqqqaaqaaqaqa',
    'aa,,,,qqqa::qaaqqqqaqaaqqaqqqqqaaqqqaqqq',
    'qq,,,qqqqa::qaqqaqaqaaqqqqqaqaaqaaqqaaqa',
    'aaqqqqaaqa::qaaqaqqaaqqaaqaaaaaqqqqqaaqq',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'SANDPINE SCRUB', MW: W, MH: H, map: m, route: 'scrub', start: [10, 54], noBypass: [[10, 55], [24, 0]],
    sandy: true, // white sand floor
    signs: [
      { x: 12, y: 51, text: ['ROUTE 10', 'SANDPINE SCRUB. SOUTH: Starlight City.'] },
      { x: 23, y: 3, text: ['ROUTE 10', 'NORTH: Silverrun.'] },
      { x: 16, y: 33, text: ['FIRE TOWER 6', 'One match can burn all summer.'] },
      { x: 6, y: 24, text: ['BEAR COUNTRY', 'Keep your lunch closed.'] },
    ],
    buildings: [
      { x: 17, y: 28, w: 3, h: 5, art: 'fireTower', door: [18, 32], text: ['Locked. A radio murmurs weather upstairs.'] },
    ],
    npcs: [
      ['ranger', 9, 51, ['Half the things here', 'live nowhere else.']],
      ['girl', 22, 7, ['I heard water under the sand last night.', 'There is no river here.']],
    ],
    exit(nx, ny) {
      if (ny >= H && nx >= 10 && nx <= 11) return ['starlight', nx, 0];
      if (ny < 0 && nx >= 24 && nx <= 25) return ['silverrun', nx - 8, AREAS.silverrun.MH - 1];   // v0.54: Silverrun open
    },
  };
}
// v0.54 SILVERRUN (spring town): the basin boils up in the east, its run heads north beside the road, oaks shade the
// street, horses graze out west. ~ clear spring water, ; white sand, h horse. Draft: design/maps/silverrun.py.
function buildSilverrun() {
  const ROWS = [
    'TTTTTTTTTTTTTT::TTT;~~;TTTTTTTTTTTTT',
    'TTTTTTTTTTTTTT::TTT;~~;TTTTTTTTTTTTT',
    'TTT.TT...TT.T.::.TTT;~~;........T.TT',
    'TT............::..*.;~~~;........TTT',
    'TT.FFFFFFFFF..::...;~~;..........TTT',
    'TT.F.h....,F..::..;~~;...;.;;;;..TTT',
    'TTTF...,.h.F..::..;~~~;;.;;;;;;;.TTT',
    'TT.Fh......F..::..*;~~~;;~~~~~;;;;TT',
    'TT.F..h.,..F..::....;~~~~~~~~~~~~;;T',
    'TTTF.,...h.F..::.....;~~~~~~~.*~~;;T',
    'TT.FFFFF.FFF..::.....;~~~~~~...~~;;T',
    'TTT...........::.....BBBBBBB...~~~;;',
    'TT.******.....::.....;~~B~~~~~~~~~;;',
    'TTT...........::.....;;~B~~~~~~~~;;;',
    'TT............::.....;;~~~~~~~~~~;TT',
    'TT............::......;;~~~~~~~~;;TT',
    'TT......T.....::...TT..;;~~~~~~;;.TT',
    'TT*.....T.....::...TT...;;;;;;;;;.TT',
    'TT..::::::::::::::::::::::::::::.TTT',
    'TTT.::::::::::::::::::::::::::::..TT',
    'TT..............::.**........*....TT',
    'TT............T.::..............*TTT',
    'TTT...........T.::.........*.....TTT',
    'TT..............::...............TTT',
    'TT..............::................TT',
    'TTT.............::.TT.........TT..TT',
    'TT..............::.TT.......*.TT.TTT',
    'TTT....TT.TTTT..::TTTT...TTT.T.T..TT',
    'TTTTTTTTTTTTTTTT::TTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTT::TTTTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  const B = (art, x, y, w, h, o) => Object.assign({ x, y, w, h, art, door: [x + (w >> 1), y + h - 1] }, o);
  const home = (...t) => ({ text: t });
  return {
    name: 'SILVERRUN', MW: W, MH: H, map: m, route: null, start: [16, 26], spring: true,
    decor: [{ art: 'glassBoat', x: 25, y: 12 }], // afloat: scenery, no door
    signs: [
      { x: 18, y: 22, text: ['SILVERRUN', 'Look down.'] },
      { x: 8, y: 17, text: ['INN', 'Free healing for every monster.'] },
      { x: 13, y: 16, text: ['SPRING MARKET', 'Crystals, medicine and Skill Seeds.'] },
      { x: 20, y: 11, text: ['GLASS-BOTTOM BOATS', 'See forty feet down, or your money back.'] },
      { x: 18, y: 25, text: ['SOUTH: ROUTE 10', 'Sandpine Scrub, then Starlight City.'] },
      { x: 13, y: 3, text: ['NORTH: ROUTE 11', 'Watch for boils in the road.'] },
    ],
    buildings: [
      B('healHall', 3, 13, 5, 5, { enter: ['center_sr', 5, 7] }),
      B('stall', 9, 12, 5, 6, { shop: 'silverrun_market' }),
      B('kiosk', 18, 12, 3, 3, home('TOURS: the next one leaves when the skipper feels like it.')),
      B('houseRed', 3, 21, 5, 5, home('Locked. A saddle hangs over the porch rail.')),
      B('houseGreen', 9, 21, 5, 5, home('A note: "Out on the water. Back when it gets dark."')),
      B('houseRed', 21, 21, 5, 5, home('Nobody home. Something sequined is dripping on the line.')),
      B('tailLine', 26, 23, 2, 2, home('A costume mermaid tail, hung out to dry.')),
    ],
    npcs: [
      ['elder', 12, 20, ['Same temperature all year.', 'Cold in summer, warm in winter.']],
      ['girl', 22, 17, ['You can count coins', 'forty feet down.']],
      ['boy', 22, 26, ['The little fighters in the trees', 'steal hats.']],
      ['ranger', 9, 11, ['Horses from here', 'win everywhere.']],
      ['bugkid', 29, 10, ['I held my breath', 'for a whole minute. Ask anyone!']],
      ['keeper', 7, 20, ['Springs do not stop.', 'That is the point of a spring.']],
    ],
    exit(nx, ny) {
      if (ny >= H && nx >= 16 && nx <= 17) return ['scrub', nx + 8, 0];
      if (ny < 0 && nx >= 14 && nx <= 15) return ['springrun', nx + 6, AREAS.springrun.MH - 1];   // v0.55: Route 11 open
    },
  };
}
// v0.55 SPRING RUN (Route 11): the clear run snakes north-south; a bluff closes the west bank and a cypress thicket the
// east, so the way north crosses both footbridges through the fern woods. Tube docks (warps) float you downstream.
// ~ run, B boardwalk, , ferns, R limestone. Draft: design/maps/springrun.py.
function buildSpringrun() {
  const ROWS = [
    'TTTTTTTTTTTTTTTTTTTTTT::TTTTT~~~~TTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTTTT::TTTTT~~~~~TTTTTTTTTT',
    'TTTT.TTTTTTTTTTTTTTTT.::.TTTT~~~~TTTTTTTTTTT',
    'T....TTTTTTTTTTTTTT...::.TT..~~~~TTTTTTTTTTT',
    'T....TTTTTTTTTTTTTTT..::....~~~~~TTTTTTTTTTT',
    'T..........TTTTTTT....::....~~~~~TTTTTTTTTTT',
    'T..,,,,,,,,,,,,,,,,,,,::,,,,~~~~~TTTTTTTTTTT',
    'T..,,,,,,,,,,,,,,,,,,,,,,,,,~~~~TTTTTTTTTTTT',
    'T..,,,,,,T,,,,,,,,,,,,,,,,,~~~~TTTTTTTTTTTTT',
    'T......TTTT......:....;~~~~~~~TTTTTTTTTTTTTT',
    'T......TTTTT.....:..;;BBB~~~TTTTTTTTTTTTTTTT',
    'TT.....TTTT.....::;;;;~~~~TTTTTTTTTTTTTTTTTT',
    'TT............:;;;;~~~~~~TTTTTTTTTTTTTTTTTTT',
    'TTT..........;;;;~~~~~~~TTTTTTTTTTTTTTTTTTTT',
    'TTTT..........:;;;~~~~~~TTTTTTTTTTTTTTTTTTTT',
    'TTT...........;;;~~~~~~~TTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTT.:.TTT~~~~~~TTTTTTTT...TTTT..TT',
    'TTTTTTTT...TT.::TTT..~~~~~..,TT,,,,,,T.,,TTT',
    'TT..TTTTT......:::::::.BBB,:,,,.,,,,,,,,,,TT',
    'TT..TTTTTTTTT...TT.....BBB,,,,,,,,,,.,,.,TTT',
    'T...TTTTTTTTT...TTT....~~~~~,,,,,.,,,,,,,,TT',
    'T....TTTTTTT...TTTTT......~~~,,..,,,,,,,.,TT',
    'TT.,,,,,,,,,.,..TTT.......~~~~,.,,,,,,,,,,,T',
    'TTT.,,,,.,,,.,,..TT.......~~~TTTT,,,,,,,,,TT',
    'TT...,,,.,..,,.....;;;...~~~~TTTTTTT.,,TTTTT',
    'TT.,,,,.TT,,,,,....;;;~~~~~~TT,,.TTT,,,TTTTT',
    'TT......TTT.........~~~~~~~~~,,,,,,,.,,..,TT',
    'TT.....TTTTT.......BBB~~.,~~,,,,,,,,,.,,.,TT',
    'TTT.....TTT.......~~~~~,,,,,.,,,,,...,,,,.TT',
    'TT......TTTTT....~~~~~,,.TT,,,TTT,,,TTT.,TTT',
    'TT.......TTTTT...~~~~~,,.TTTTTTTTTTTTTTTTTTT',
    'TT....RRRTTTT..RR~~~~~,,,,,TTT,,,TTT,,,TTTTT',
    'T...TRRRTRTTTRRRT~~~~~~,,,,,,,,,,,,,,,,.,,,T',
    'RRRTRRRT.RRTRRRTR~~~~~~~.,,,,,,,,,,,.,,,,,TT',
    'TRTRRR,..TTRR....~~~~~~,,,,,,,,,,,,,,,,,,TTT',
    'TT.,,.,TTTTT,,..~~~~~,,,TTT,,,TTT.,,TT,,.TTT',
    'TT.,,,.,.,,,,,..~~~~TTTTTTTTTTTTTTTTTT,.,TTT',
    'TTT,,.,,,,,.....~~~~~TTT,,.TTT,..TTT,,,,,TTT',
    'TTTTTTTT........~~~~,.,.,,,,..,,..,,,.,,,TTT',
    'TTTTTTTTT........~~.,,,,,,,,,,.,,,,.,,,,,TTT',
    'TTTT.TTTTT........~~.~~~~,,.,,,,,,,,.,,,.TTT',
    'TTTT.TTTTT.........:.BBBB::::::::::::::..TTT',
    'TTTT.TTTT..........:.BBBB................TTT',
    'TTTT...............:.~~~~~~~......,,,,.,TTTT',
    'TTT........TT......:....~~~~......,,,.,.,TTT',
    'TT.,,,,,,,,,,,,,,,,,,,;;;~~~~..T..,.,,,,,TTT',
    'TT.,,,,,,,,,,,,,,,,,,,;;;~~~.....TTT,,,,TTTT',
    'TT.,,,,,,,,,,,,,,,,,,,,,,~~~~..TTTTTT...TTTT',
    'TT..TTTT.......TTT.:....~~~~TTTTTTTTTTTTTTTT',
    'T..TTTTT....TTTTTT.:::.~~~~~TTTTTTTTTTTTTTTT',
    'T.TTTTTTT..TTTTTTT..::.~~~~~TTTTTTTTTTTTTTTT',
    'T.TTTTTT...TTTTT....::~~~~~~~TTTTTTTTTTTTTTT',
    'T..TTTT.....TTT.....::.~~~~~~TTTTTTTTTTTTTTT',
    'TTTTTTTTT.T.TTT.T..T::TTTT~~~~TTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTT::TTTT~~~~TTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTT::TTTT~~~~TTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'SPRING RUN', MW: W, MH: H, map: m, route: 'springrun', start: [20, 54], noBypass: [[20, 55], [22, 0]],
    spring: true, ferns: true, pages: [2, 12], // loose book pages blow about near the north end
    warps: [{ x: 24, y: 10, to: 'springrun', tx: 20, ty: 25, dir: 'down' }, { x: 21, y: 27, to: 'springrun', tx: 23, ty: 46, dir: 'down' }],
    decor: [{ art: 'ropeSwing', x: 22, y: 6 }],
    signs: [
      { x: 18, y: 51, text: ['ROUTE 11', 'SPRING RUN. SOUTH: Silverrun.'] },
      { x: 24, y: 4, text: ['ROUTE 11', 'NORTH: Prairieton.'] },
      { x: 20, y: 9, text: ['TUBE DOCK', 'Downstream only!'] },
      { x: 17, y: 28, text: ['TUBE DOCK', 'Downstream only!'] },
      { x: 15, y: 13, text: ['ROPE SWING', 'No monsters over 200 lb.'] },
    ],
    buildings: [],
    npcs: [
      ['boy', 16, 11, ['Seventy-two degrees,', 'every day, forever.']],
      ['girl', 18, 5, ['A bug borrowed my homework.']],
    ],
    exit(nx, ny) {
      if (ny >= H && nx >= 20 && nx <= 21) return ['silverrun', nx - 6, 0];
      if (ny < 0 && nx >= 22 && nx <= 23) return ['prairieton', nx - 10, AREAS.prairieton.MH - 1];   // v0.56
    },
  };
}
// v0.56 PRAIRIETON (college town at the edge of a prairie; gym 6th slot). d bison. The gym sits in a sinkhole:
// hop in over the rim, walk out by the ramp. Draft: design/maps/prairieton.py.
function buildPrairieton() {
  const ROWS = [
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTT..T..T..TT.TTTTT.T..T......TTTTT.......T...TT',
    'TT............TTTTT..........TTTTT............TT',
    'TT.............TTT............TTT.............TT',
    'TTT...........................................TT',
    'TT...........................................TTT',
    'TT....................::......................TT',
    'TT....................::......................TT',
    'TT....................::..............::......TT',
    'TT.......::::::::::::::::::::::::::::::::.....TT',
    'TTT...T..::::::::::::::::::::::::::::::::TTT..TT',
    'TTTTTTTT..::.......::*******::........::TTTTT.TT',
    'TTTTTTTT..::..***..::*******::..****..::TTTTTTTT',
    'TTTTTTTT..::..***..:::::::::::..****..::TTTTTTTT',
    'TT...T....::.......:::::::::::........::.TTT.TTT',
    'TT........::...........::.............::.....TTT',
    'TT........::...........::.............::......TT',
    ':::::::::::::::::::::::::::::::::::::::::::::.TT',
    ':::::::::::::::::::::::::::::::::::::::::::::TTT',
    'TT............::.............::.............::TT',
    'TT............::.............::.............::TT',
    'TT............::.............::.............::TT',
    'TT............::.............::.............::TT',
    'TT............::.............::.............::TT',
    'TT............::.............::.............::TT',
    'TT............::.............::.............::TT',
    'TT:::::::::::::::::::::::::::::::::::::::::::TTT',
    'TT:::::::::::::::::::::::::::::::::::::::::::.TT',
    'TTTLLLLLLLLR::........................::...,,TTT',
    'TTR........R::.....,,.................::.,,,,,TT',
    'TTR........R::..,,,,,,,.....,,,,.,....::.,,,,,TT',
    'TTR.........::,,,,,,,,,,,.,,,,,,,,,...::,,,,,,TT',
    'TTR.........::,,,,,,,,,,,.,,,,,,,,....::.,,,,,TT',
    '::::::::::::::,,,,,,,,,,,.,,,,,,,,,...::.,,,,,TT',
    '::::::::::::::..,,,,,,,,,,,,,,,,......::..,,,.TT',
    'TT..........::.....,,,,,,,,,,,,,,,,,..::......TT',
    'TTFFFFFFFFFF::FFFFFFFFFFFFFFFFFFFFFFFF::FFFFFFTT',
    'TTTTTTTTTTTT::.....d....dd...........d::TTTTTTTT',
    'TTTTTTTTTTTT::TTTTTTTTTTTTTTTTTTTTTTTT::TTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  const B = (art, x, y, w, h, o) => Object.assign({ x, y, w, h, art, door: [x + (w >> 1), y + h - 1] }, o);
  const home = (...t) => ({ text: t });
  return {
    name: 'PRAIRIETON', MW: W, MH: H, map: m, route: null, start: [23, 18], golden: true, bowl: [3, 30, 10, 33],
    signs: [
      { x: 15, y: 30, text: ['PRAIRIETON', 'Class is always in session.'] },
      { x: 9, y: 33, text: ['THE BOWL (GYM)', 'Leader: DR. HALE. Type: GROUND'] },
      { x: 21, y: 26, text: ['INN', 'Free healing for every monster.'] },
      { x: 28, y: 26, text: ['CAMPUS STORE', 'Books, medicine and Skill Seeds.'] },
      { x: 31, y: 26, text: ['CAMPUS CAFE', 'Berries and very strong coffee.'] },
      { x: 13, y: 9, text: ['LIBRARY', 'Quiet, please. Something is listening.'] },
      { x: 19, y: 6, text: ['RESEARCH LAB', 'Water study in progress.'] },
      { x: 34, y: 8, text: ['LECTURE HALL', 'Today: MUD. All day.'] },
      { x: 26, y: 13, text: ['BAT TOWER', 'They leave at dusk. Stand clear.'] },
      { x: 3, y: 17, text: ['WEST: LONGLEAF TRAIL', 'Route 14.'] },
      { x: 4, y: 36, text: ['WEST: GREAT SINK', 'Closed. Unstable ground.'] },
      { x: 14, y: 36, text: ['SOUTH: ROUTE 11', 'Spring Run, to Silverrun.'] },
      { x: 37, y: 36, text: ['SOUTH: ROUTE 13', 'River Road North.'] },
    ],
    buildings: [
      B('library', 7, 4, 6, 6, home('Story hour is at noon. The doors are locked until then.')),
      B('labHall', 20, 2, 6, 5, { enter: ['lab_p', 5, 8] }),
      B('lectureHall', 35, 4, 7, 5, home('A sign: "A LECTURE ON MUD. SOLD OUT."')),
      B('batTower', 23, 8, 3, 6, home('Squeaks from high up. Best not knock.')),
      B('gymSink', 4, 30, 5, 4, { enter: ['gym6', 5, 12] }),
      B('houseRed', 3, 21, 5, 5, home('Locked. A stack of overdue papers blocks the window.')),
      B('houseGreen', 8, 21, 5, 5, home('A note: "Gone to the herd count. Back by lunch."')),
      B('healHall', 16, 22, 5, 5, { enter: ['center_pr', 5, 7] }),
      B('stall', 23, 21, 5, 6, { shop: 'prairieton_market' }),
      B('cafe', 32, 22, 5, 5, { shop: 'prairieton_cafe' }),
      B('houseRed', 38, 22, 5, 5, home('Someone inside is practicing a cello. Badly.')),
    ],
    npcs: [
      ['elder', 17, 17, ['The prairie was a lake once.', 'It drained in a week.']],
      ['hiker', 20, 36, ['Wild herds cross the south fence', 'whenever they like.']],
      ['boy', 17, 15, ['I have not slept since Tuesday.', 'This is fine.']],
      ['girl', 27, 16, ['The bats eat their weight', 'in bugs.']],
      ['keeper', 16, 8, ['Night walkers get odd dreams', 'near the library.']],
      ['sailor', 14, 33, ['DR. HALE\'s gym floor sinks', 'an inch a year.']],
      ['ranger', 2, 36, ['The GREAT SINK stays closed', 'until the champion says otherwise.']],
    ],
    exit(nx, ny) {
      if (ny >= H && nx >= 12 && nx <= 13) return ['springrun', nx + 10, 0];
      if (ny >= H && nx >= 38 && nx <= 39) return ['river_n', nx - 32, 0];
      if (nx < 0 && ny >= 18 && ny <= 19) return ['suwannee', AREAS.suwannee.MW - 1, ny - 4];   // v0.57
      if (nx < 0 && ny >= 34 && ny <= 35) return 'The GREAT SINK is closed. Unstable ground.';
    },
  };
}
function buildLabP() {
  const m = ['WWWWWWWWWWWW', 'Wp..~~..R.pW', 'W..........W', 'W.tt....tt.W', 'W..........W', 'W.CC....CC.W', 'W..........W', 'W.t......t.W', 'W..........W', 'W....mm....W'].map(r => r.split(''));
  return {
    name: 'RESEARCH LAB', indoor: true, quiet: true, MW: 12, MH: 10, map: m, route: null, start: [5, 8],
    signs: [], buildings: [],
    npcs: [['bugkid', 3, 6, ['Do not touch the core samples.', 'The blue ones are older than the town.']]],
    exit(nx, ny) { if (ny >= 10 && nx >= 5 && nx <= 6) return ['prairieton', 23, 7]; },
  };
}
function buildGym6() {
  const m = ['WWWWWWWWWWWW', 'W....RR....W', 'W..........W', 'WRRRRR..RRRW', 'W..........W', 'W..RRRRRRR.W', 'W..........W', 'WRRRRRRR..RW', 'W..........W', 'W.RR..RRRRRW', 'W..........W', 'Wp........pW', 'W..........W', 'W....mm....W'].map(r => r.split(''));
  return {
    name: 'THE BOWL', indoor: true, quiet: true, MW: 12, MH: 14, map: m, route: null, start: [5, 12],
    signs: [], buildings: [],
    npcs: [['boy', 2, 12, ['Gym guide here! DR. HALE uses GROUND types.', 'His team never backs out. Climb down the rock shelves to reach him!']]],
    exit(nx, ny) { if (ny >= 14 && nx >= 5 && nx <= 6) return ['prairieton', 6, 34]; },
  };
}
// v0.57 LONGLEAF TRAIL (Route 14), walked east to west: burnt longleaf flats, the black river (trestle north, rock hop
// south), pitcher-plant bog. N longleaf pine, u pitcher plants. Draft: design/maps/longleaf.py.
function buildSuwannee() {
  const ROWS = [
    'TTTTTTTTTTTTTT~~~~TTTTTTTTRRRR::RR~~~~~NNNNNNNNNNNNNNN~~NNNNNNNN',
    'TTTTTTTTTT...~~~~TTTTTTTTTRTRR::TRR~~~TN..N...NNNNNNN~~NNNNNNNNN',
    'TTTTT........~~~~T,.TTTTTTRRRT::R~~~~~........NN.NNNN~~NNNNNNNNN',
    'TTTTTTTT....T~~~~.,.,,,.TTTRRR::R~~~~~..NNN...NN..NNN~~NNNNNNNNN',
    'TTTTTTTT....T~~~~.,,,.,TTTRRTR::R~~~~...NNNN.NNN.NNN~~NNNNNNNNNN',
    'TT.TTTTT...uT~~~~..,..,TTTRRRR::~~~~~...NNN..N....NNN~~NNNNNNNNN',
    'T....T....uuu~~~~..,,,.,,,RTR.::~~~~~.,,,N,,,::::,,,,~~NNNNNNNNN',
    'T......~...u~~~~..,,,~~B,,RRRT::R~~~~.,,,,,,,....,,,,.~~NNNNNNNN',
    'T......~~~.~~~~....,~~~B.,....:.~~~~~.,,,,,,NNN..,,,,..~~NNNNNNN',
    'T.....~~~~~~~~~.....~~~~.......:BBBB.::::..:NNNN.,,,,..~~NNNNNNN',
    'TTTT..~~~~~.~~~~....~~~B.......:BBBB.......:NNNNN,,,,..~~,,,,.NN',
    'TTTTT.......~~~~....~~~BTTT....:~~~~~...::.:NNNNN,,,,..~~.,,,NNN',
    'TTTTT.......u~~~~......BTTT:::::~;;;~..:NNNNNNNNNLLL:..~~,.,,NNN',
    'TTTTT.....,,u.~~~~,,,..BTTT.....;;;;...:NNNNNNNNN..NNN.~~....NNN',
    'TTTTT.....,,..BBBBBBBBBB:TTT...~~~~~...:NNNNNNNNN.NNNN.~~.::::::',
    'TTT..~~~.BBBBBBBBBBTB:..uTTTTT~~~~.....,.NN,,NNNN,,NNN.~~.::::::',
    'TTT..~~~.Buuuu~~~~TTT:.uuTTTTTT~~~~....,,,.,,.NNN,,,,..~~.:..NNN',
    'TT...~~~.Buuuu~~~~TTTB::uTTTTT~~~~~...NNN,,,,.NN,,,NNN.~~.:..NNN',
    'T...,.,,,Bu...~~~~TTTB.:.TTTTT.~~~~...NNN,,,,.N.,,,N.N~~~.:..NNN',
    'T...,.BBBBT,..~~~~.TuBu:.TTTTT.~~~~...NNN,,,,NN......:BB.::...NN',
    '::::::B,,TTT..~~~~,,,B,::.,TT...~~~~..NNN.,,NNN.......BB.......N',
    '::::::,.,,,,..~~~~,.,B,.,,,TTT...~~~..NN.,,NNNN...NNN~~~.N.....N',
    'TT.,,,,,,,,,..~~~~,,,B~B,,TTTTT..~~~~~.N..NNNNNNNNNN~~..NNN....N',
    'TT.,uuu,..,,.~~~~,..~~~~~:,TTT...~~~~~..:NNNNNNNNNNN~~...N.....N',
    'TT.,,,,,,.,.~~~~.,.,~~~~~,,......~~~~.:::.NNNNNNNNNNN~~...,,,,NN',
    'TT.,,,~~~,,.~~~~.,,,~~~~~,::::....~~~~:....N.NNNNNNNN~~..,NN.NNN',
    'TTT..~~~~~.~~~~..,uu,.,,,,,..::..~~~~~:.LLLL.NNNNNNNNN~~.,NNNNNN',
    'TTT..~~~~~.~~~~...uuu.,.,,,,...::;R;;;........NNNNNNNN~~.NNNNNNN',
    'TTT..~~~~~..~~~~.,,u,....,,,.....;;;R;,,,.,,,.NNNNNNNN~~..NNNNNN',
    'TT....~~~...~~~~..LLLLLL.........~~~~~,NNN.,..NNNNNNNN~~..NNNNNN',
    'T............~~~~..~~~~..........~~~~~,NNNN...NNNNNNNN~~..NNNNNN',
    'T............~~~~.~~~~~..........~~~~..NNN.,,NNNNNNNNN~~NNNNNNNN',
    'T....TTTTT...~~~~..~~~~TTTT......~~~~~,,NNNNNNNNNNNNNN~~NNNNNNNN',
    'T....TTTTTT.T~~~~TTTTTTTTTT......~~~~TTNNNNNNNNNNNNNNNN~~NNNNNNN',
    'TTTT.TTTTTTTT~~~~TTTTTTTTTT..TTTT~~~~~TNNNNNNNNNNNNNNNN~~NNNNNNN',
    'TTTTTTTTTTTTTT~~~~TTTTTTTTTTTTTT~~~~~TTNNNNNNNNNNNNNNNN~~NNNNNNN',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'LONGLEAF TRAIL', MW: W, MH: H, map: m, route: 'suwannee', start: [61, 14], noBypass: [[63, 14], [0, 20]],
    black: true, dry: true, dryX: 35, burnt: [41, 5, 44, 31], // black river; dry and burned ground only east of it
    batRoost: [55, 19], // bats circle the old bridge after dark
    signs: [
      { x: 60, y: 13, text: ['ROUTE 14', 'LONGLEAF TRAIL. EAST: Prairieton.'] },
      { x: 4, y: 19, text: ['ROUTE 14', 'WEST: Sugarsand.'] },
      { x: 28, y: 25, text: ['BLACK RIVER', 'Dark as coffee. Do not drink it.'] },
      { x: 20, y: 13, text: ['PITCHER BOG', 'Stay on the boards.'] },
      { x: 29, y: 6, text: ['NORTH: FALLING WATERS', 'Follow the river bluff.'] },
    ],
    buildings: [],
    npcs: [
      ['hiker', 42, 11, ['We burned it in spring.', 'Look at it now. Greener than ever.']],
      ['boy', 9, 14, ['A flower ate my sandwich.', 'It did not even say thank you.']],
    ],
    exit(nx, ny) {
      if (nx >= W && ny >= 14 && ny <= 15) return ['prairieton', 0, ny + 4];
      if (nx < 0 && ny >= 20 && ny <= 21) return ['sugarsand', AREAS.sugarsand.MW - 1, ny - 6];   // v0.59
      if (ny < 0 && nx >= 30 && nx <= 31) return ['falls', nx - 12, AREAS.falls.MH - 1];   // v0.58
    },
  };
}
// v0.58 FALLING WATERS (dead end off Longleaf Trail): a creek drops into a round green sink and vanishes. Rim loop,
// cliff ring, stair path (ledges down west, steps up east), a wet shelf behind the fall. Draft: design/maps/falls.py.
function buildFalls() {
  const ROWS = [
    'TTTTTTTTTTTTTTTT~~~~TTTTTTTTTTTTTTTT',
    'TTTTTTTT....TTTTT~~~~..TTTTTTTTT..TT',
    'TTTT.........T.BBBBBB......TTTT...TT',
    'TT........,,,..BBBBBB...,,,.......TT',
    'TT.......,,,,,..ffff...,,,,,,.,...TT',
    'T....R,,R,,,,,..ffffxx..,,R,,,,....T',
    'T....,,,,,....xxffffxxxx...,,,,,...T',
    'T....,,,,,xxxxxxffff..xxxx.,,,,,...T',
    'TT...,,,,xx...x.wwww...,,xxx,,,,...T',
    'TTT..,,,xx,,,.xxffff...,,,xxx,,,..TT',
    'TTT...R.xx,,,.xxffff~.,,,,.xx.,R.TTT',
    'TT.,,,.xx,,,,~~~~~~~~~~,,,.xx....TTT',
    'TTT,,,xxx,,,~~~~~~~~~~~~,,.xx....TTT',
    'TTT,,,xx,,,.~~~~~~~~~~~~...==....TTT',
    'TT.,,,xx,,,~~~~~~~~~~~~~...==.,,.TTT',
    'T...,xx.,,,~~~~~~~~~~~~~...xx.,,,TTT',
    'T...,..>,,,~~~~~~~~~~~~~...xx.,,,TTT',
    'T......>,,..~~~~~~~~~~~~,,.xx.,,,.TT',
    'TT..R..xx....~~~~~~~~~~,,,,xx.,,...T',
    'TT......xx,,,,~~~~~~~~,,,,,x....R..T',
    'TT..,,,..xx,,,,.~~~~~.,,,,xx.,,,,..T',
    'TTT,,,,,..xx,.,........,,xx.,,,,,..T',
    'TTT,,,,,..xx............xx..,,,,,.TT',
    'TTT,,,,..Rxxxx.........xx...,,,,,.TT',
    'TT...,....R.xxxxxx....xx.....,,,,.TT',
    'T...............xxxxxxx....R......TT',
    'T............R....::xx..R........TTT',
    'TT.......TTTTTTT..::.......TTTT..TTT',
    'TTT.....TTTTTTTTTT::..TTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTT::TTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  return {
    name: 'FALLING WATERS', MW: W, MH: H, map: m, route: 'falls', start: [18, 28], noBypass: [[18, 29], [15, 8]],
    sink: true,
    signs: [{ x: 20, y: 27, text: ['FALLING WATERS', 'Nobody knows where the water goes.'] }],
    buildings: [],
    npcs: [['ranger', 16, 27, ['We put dye in the water once.', 'It never came out anywhere.']]],
    exit(nx, ny) { if (ny >= H && nx >= 18 && nx <= 19) return ['suwannee', nx + 12, 0]; },
  };
}
// v0.59 SUGARSAND (white-quartz beach town, end of Longleaf Trail). , sea oats, B boardwalk and pier, ~ green water,
// I sandcastle. Draft: design/maps/sugarsand.py.
function buildSugarsand() {
  const ROWS = [
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
    'TT..T.T.T....TTT.TTT....T.TT..TTTT',
    'T................................T',
    'TT..............................TT',
    'T...............................TT',
    'T...............................TT',
    'T.....................S......S..TT',
    'TT.:::::::::::::::::::::::::::::.T',
    'T.*....:.*****.:......:......:..TT',
    'T.*....:.......:......:......:...T',
    'T.*....:.......:......:......:,,TT',
    'T.*....:.......:......:......:,,TT',
    'T.*....:.......:......:S.....:,S,T',
    'T..:::::::::::::::::::::::::::::::',
    'T..:::::::::::::::::::::::::::::::',
    'T...,,,,,.::,,,...::.,,..::.,,,..T',
    'T..,,,,,,,::,,,,..::,,,,,::,,,,,TT',
    'T..,,,,,,,::..S...::,,,,,::......T',
    'T.BBBBBBBB::..BBBBBBBBBB.::BBBBB..',
    'T........BBBBBB.BB.....BBBBB......',
    'TT..............BB................',
    'T~~.....II......BB............~~~~',
    '~~~~....~~~~~~~.BB.~~~~~~~....~~~~',
    '~~~~~~~~~~~~~~~~BB~~~~~~~~~~~~~~~~',
    '~~~~~~~~~~~~~~~BBBB~~~~~~~~~~~~~~~',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  const B = (art, x, y, w, h, o) => Object.assign({ x, y, w, h, art, door: [x + (w >> 1), y + h - 1] }, o);
  const home = (...t) => ({ text: t });
  return {
    name: 'SUGARSAND', MW: W, MH: H, map: m, route: null, start: [30, 14], sandy: true, gulf: true,
    signs: [
      { x: 31, y: 13, text: ['SUGARSAND', 'Hear it squeak.'] },
      { x: 22, y: 7, text: ['INN', 'Free healing for every monster.'] },
      { x: 29, y: 7, text: ['DUNE MARKET', 'Beach gear, medicine and Skill Seeds.'] },
      { x: 23, y: 13, text: ['SQUEAKY SCOOPS', 'Ice cream, berries and tonic.'] },
      { x: 14, y: 18, text: ['QUARTZ BEACH', 'Pure white quartz. Cool, even at noon.'] },
    ],
    buildings: [
      B('cotPink', 3, 3, 5, 5, home('A card: "FOR RENT. Weekly. No sand indoors."')),
      B('cotBlue', 9, 3, 5, 5, home('Wet towels hang from every rail. Nobody answers.')),
      B('healHall', 17, 3, 5, 5, { enter: ['center_ss', 5, 7] }),
      B('stall', 24, 2, 5, 6, { shop: 'sugarsand_market' }),
      B('cotMint', 9, 9, 5, 5, home('You knock. A parrot says "WHO IS IT?"', 'You answer. It says "NOT HOME."')),
      B('cotLemon', 17, 9, 5, 5, home('A note: "Gone shelling. Back at low tide."')),
      B('stallPink', 24, 9, 5, 6, { shop: 'sugarsand_treats' }),
    ],
    npcs: [
      ['girl', 12, 16, ['The sand squeaks because', 'every grain is just alike.']],
      ['keeper', 21, 15, ['We came for a weekend.', 'That was eleven years ago.']],
      ['boy', 7, 22, ['My castle has a parking lot.', 'Castles need parking.']],
      ['sailor', 27, 21, ['Small waves today.', 'Big lunch, though.']],
      ['elder', 4, 16, ['Storms take the dunes.', 'Sea oats bring them back.']],
      ['hiker', 18, 25, ['The fish out here can see', 'my hook. The water is too clear.']],
    ],
    exit(nx, ny) { if (nx >= W && ny >= 14 && ny <= 15) return ['suwannee', 0, ny + 6]; },
  };
}
function buildBigwater() {
  const ROWS = [
    '~~~~~~~~~jjjDTTDTTTTTT::TTTTTTTTTTTTTTTTTTTT',
    '~~~~~~~jjjjjDTTDTTTTTT::TTTTTTTTTTTTTTTTTTTT',
    '~~~~~~~~jjjjD;;D...TTT::......T..TTT....TTTT',
    '~~~~~~~~jRjjD;;DDDD..T::Y.....YFccccccccc.TT',
    '~~~~~~~jRjjRD;;...D...::.......Fccccccccc.TT',
    '~~~~~~~jRjjjD;;...D...::.......Fccccccccc.TT',
    '~~~~~~~~~jRjD;;...D.Y.::.......FcccccccccTTT',
    '~~~~~~~~~jjjD;;.:.D*..::...:....FFFF..FFFTTT',
    '~~~~~~~~jjjjD;;:::::::::::::::::::::::::::::',
    '~~~~~~~~~jjjD;;DDD....::::::::::::::::::::::',
    '~~~~~~~~~~jjD;;D.....*::.Y....Y.........*.TT',
    '~~~~~~~~~~jR;;;D......::**.......ccc;;cccTTT',
    '~~~~~~~~jjjD;;;.......::......TT.ccc;;cccTTT',
    '~~~~~~~~jRRD;;D.......::.......T.ccc;;ccc.TT',
    '~~~~~~~~~jRD;;D.......::.........ccc;;ccc.TT',
    '~~BB~~~jjRjD;;D.......::.........ccc;;ccc.TT',
    '~~BB~~jjjRjD;;D...:.**::.......Y.ccc;;cccTTT',
    '~~BBBBBBBBB;;;::::::::::.........ccc;;cccTTT',
    '~~BB~~~jjRRD;;D.......::...:...*.ccc;;ccc.TT',
    '~~BB~~jjjjjD;;D....YT.::..*:.*......;;....TT',
    '~~BB~~~RRjjD;;D.....T.::::::::::::::::::::::',
    '~~~~~~~~jjjD;;D.......::::::::::::::::::::::',
    '~~~~~~~~jjjD;;D.......::.......*........TTTT',
    '~~~~~~~~RjjD;;D..Y....::........;cccccccc.TT',
    '~~~~~~~~~jRD;;;.....Y.::........;cccccccc.TT',
    '~~~~~~~~~~~j;;;.......::........;;;;;;;;;.TT',
    '~~~~~~~~~~jjD;;D.:::::::.......Y;ccccccccTTT',
    '~~~~~~~~~RRRD;;:::::::::........;cccccccc.TT',
    '~~~~~~~~~jjjD;;D....*.::........;cccccccc.TT',
    '~~~~~~~~~RRjD;;......*::*..:..*.;.*.......TT',
    '~~~~~~~~jjjjD;;.......::::::::::::::::::::::',
    '~~~~~~~jjjjjD;;.......::::::::::::::::::::::',
    '~~~~~~~~j;;;D;;.....::::..................TT',
    '~~~~~~~~j;;;;;;.....::::.ccccccc;;ccccccc*TT',
    '~~~~~~~RR;;;;;;D.:::::...ccccccc;;ccccccc.TT',
    '~~~~~~~~jjjjD;;D...T::T..ccccccc;;cccccccTTT',
    '~~~~~~~~~jjjD;TTTTTT::TTTTTTTTTTTTTTTTTTTTTT',
    '~~~~~~~~~jjjD;TTTTTT::TTTTTTTTTTTTTTTTTTTTTT',
  ];
  const m = ROWS.map(r => r.split('')), W = m[0].length, H = ROWS.length;
  const B = (art, x, y, w, h, o) => Object.assign({ x, y, w, h, art, door: [x + (w >> 1), y + h - 1] }, o);
  return {
    name: 'BIGWATER', MW: W, MH: H, map: m, route: null, start: [22, 33],
    signs: [
      { x: 24, y: 32, text: ['BIGWATER', 'The lake looks back.'] },
      { x: 20, y: 16, text: ['TACKLE BARN (GYM)', 'Leader: BIG LOU. Type: WATER'] },
      { x: 30, y: 19, text: ['INN', 'Free healing for every monster.'] },
      { x: 30, y: 29, text: ['LAKE MARKET', 'Bait, medicine and Skill Seeds.'] },
      { x: 15, y: 18, text: ['LAKE DIKE', 'Built after the great storm.'] },
      { x: 21, y: 3, text: ['NORTH: ROUTE 9', 'Cowpen Prairie, then Starlight City.'] },
      { x: 41, y: 7, text: ['EAST: ROUTE 6', 'Citrus Ridge, to Grovepoint.'] },
      { x: 41, y: 19, text: ['EAST: ROUTE 4', 'Cypress River, to Beacon Inlet.'] },
      { x: 41, y: 29, text: ['EAST: ROUTE 3', 'Canefield Road, to Palm Haven.'] },
      { x: 19, y: 35, text: ['SOUTH: ROUTE 15', 'Airboats only. Six badges to board.'] },
    ],
    buildings: [
      B('gauge', 15, 4, 3, 3, { text: ['Paper charts cover the walls.', 'One line dips straight down.'] }),
      B('gymBarn', 16, 11, 5, 5, { enter: ['gym5', 5, 12] }),
      B('healHall', 25, 13, 5, 5, { enter: ['center_bw', 5, 7] }),
      B('stall', 25, 23, 5, 6, { shop: 'bigwater_market' }),
      B('houseRed', 25, 2, 5, 5, { text: ['A note: "Gone fishing. Back when they bite."'] }),
      B('houseGreen', 15, 21, 5, 5, { text: ['Locked. A stuffed bass watches from the window.'] }),
      B('houseRed', 15, 29, 5, 5, { text: ['Someone inside yells, "Wipe your boots!"'] }),
    ],
    npcs: [
      ['elder', 13, 23, ['The dike keeps the lake out.', 'Or it keeps the town in. Depends who you ask.']],
      ['hiker', 10, 34, ['Bass here have won trophies', 'for eating anglers\' hats.']],
      ['birder', 24, 12, ['Snail birds circle at noon.', 'Every single day.']],
      ['grower', 31, 23, ['The sugar trucks never sleep in winter.', 'Neither do I.']],
      ['sailor', 24, 35, ['The south road floods.', 'Only airboats run it.']],
      ['girl', 21, 14, ['BIG LOU once waited nine hours', 'for one bite.']],
    ],
    exit(nx, ny) {
      if (nx >= W && ny >= 8 && ny <= 9) return ['ridge', 0, ny + 5];
      if (nx >= W && ny >= 20 && ny <= 21) return ['lox', 0, ny];
      if (nx >= W && ny >= 30 && ny <= 31) return ['cane', 0, ny - 13];
      if (ny < 0 && nx >= 22 && nx <= 23) return ['prairie', nx - 6, AREAS.prairie.MH - 1];
      if (ny >= H) return 'ROUTE 15 runs by airboat only. (Coming soon!)';
    },
  };
}
function buildGym5() {
  const m = ['WWWWWWWWWWWW', 'W.t......t.W', 'W..........W', 'WCCCC.CCCCCW', 'W..........W', 'W~~~~~~~..~W', 'W..........W', 'W.~~~~~~~~~W', 'W..........W', 'W~~~~~~~..~W', 'W..........W', 'Wp........pW', 'W..........W', 'W....mm....W'].map(r => r.split(''));
  return {
    name: 'TACKLE BARN', indoor: true, quiet: true, MW: 12, MH: 14, map: m, route: null, start: [5, 12],
    signs: [], buildings: [],
    npcs: [['boy', 2, 12, ['Gym guide here! BIG LOU uses WATER types.', 'She is patient. Very patient. Zigzag between the live wells!']]],
    exit(nx, ny) { if (ny >= 14 && nx >= 5 && nx <= 6) return ['bigwater', 18, 16]; },
  };
}
function buildGym4() {
  const m = ['WWWWWWWWWWWW', 'W....RR....W', 'W..........W', 'WCCC.CCCC..W', 'W..........W', 'W..CCCC.CCCW', 'W..........W', 'WCC.CCCCC..W', 'W..........W', 'W.CCCCC.CC.W', 'W..........W', 'Wp........pW', 'W..........W', 'W....mm....W'].map(r => r.split(''));
  return {
    name: 'STARLIGHT STAGE', indoor: true, quiet: true, MW: 12, MH: 14, map: m, route: null, start: [5, 12],
    signs: [], buildings: [],
    npcs: [['boy', 2, 12, ['Gym guide here! SABLE uses NORMAL and DARK types.', 'Her team plays tricks: they make you miss and slip away. Weave through the seats to reach the stage!']]],
    exit(nx, ny) { if (ny >= 14 && nx >= 5 && nx <= 6) return ['starlight', 5, 9]; },
  };
}
// ---------- healing center interiors (one per town; Palm Haven's Inn) ----------
// Legend (indoor maps): . floor, W wall, C counter, Q storage PC, V battle-sim terminal, U stairs,
// p potted plant, t table, m door mat. Stairs are warp tiles; the mat row exits to the town door.
function buildCenter(up = 'center2', out = ['town', 24, 24]) {
  const m = ['WWWWWWWGWWWW', 'W...n....QUW', 'W.CCCCC....W', 'W..........W', 'W..........W', 'Wp...tt...pW', 'W..........W', 'W....mm....W'].map(r => r.replace('n', '.').split(''));
  return {
    name: 'INN', indoor: true, quiet: true, MW: 12, MH: 8, map: m, route: null, start: [5, 6],
    signs: [], buildings: [],
    npcs: [['nurse', 4, 1, ['Welcome to the INN!'], 'heal']],
    warps: [{ x: 10, y: 1, to: up, tx: 10, ty: 2, dir: 'down' }],
    exit(nx, ny) { if (ny >= 8 && nx >= 5 && nx <= 6) return out.slice(); },
  };
}
function buildCenter2(down = 'center') {
  const m = ['WWWWWWWWWWWW', 'W.Q..V....UW', 'W..........W', 'W..........W', 'W..........W', 'Wp...tt...pW', 'W..........W', 'WWWWWWWWWWWW'].map(r => r.split(''));
  return {
    name: 'INN 2F', indoor: true, quiet: true, MW: 12, MH: 8, map: m, route: null, start: [10, 2],
    signs: [], buildings: [],
    npcs: [
      ['elder', 3, 3, ['I help monsters remember moves.'], 'relearn'],
      ['girl', 8, 3, ['I tutor special moves.'], 'tutor'],
    ],
    warps: [{ x: 10, y: 1, to: down, tx: 10, ty: 2, dir: 'down' }],
    exit() { },
  };
}
const AREAS = { town: buildTown(), trail: buildTrail(), cane: buildCane(), lox: buildLox(), prairie: buildPrairie(), scrub: buildScrub(), silverrun: buildSilverrun(), springrun: buildSpringrun(), suwannee: buildSuwannee(), falls: buildFalls(), sugarsand: buildSugarsand(), center_ss: buildCenter('center2_ss', ['sugarsand', 19, 8]), center2_ss: buildCenter2('center_ss'), center_sr: buildCenter('center2_sr', ['silverrun', 5, 18]), center2_sr: buildCenter2('center_sr'), prairieton: buildPrairieton(), lab_p: buildLabP(), gym6: buildGym6(), center_pr: buildCenter('center2_pr', ['prairieton', 18, 27]), center2_pr: buildCenter2('center_pr'), gate: buildGate(), center: buildCenter(), center2: buildCenter2(),
  beacon: buildBeacon(), center_b: buildCenter('center2_b', ['beacon', 7, 9]), center2_b: buildCenter2('center_b'), gym1: buildGym1(),
  beach: buildBeach(), grove: buildGrove(), lagoon: buildLagoon(), gym2: buildGym2(), center_g: buildCenter('center2_g', ['grove', 21, 9]), center2_g: buildCenter2('center_g'),
  ridge: buildRidge(), cape: buildCape(), gym3: buildGym3(), beachline: buildBeachline(), launch: buildLaunch(), river: buildRiver(), river_n: buildRiverN(), reef: buildReef(), bone: buildBone(), spirit: buildSpirit(), fort: buildFort(), center_c: buildCenter('center2_c', ['cape', 7, 9]), center2_c: buildCenter2('center_c'),
  center_s: buildCenter('center2_s', ['spirit', 27, 7]), center2_s: buildCenter2('center_s'),
  bigwater: buildBigwater(), gym5: buildGym5(), center_bw: buildCenter('center2_bw', ['bigwater', 27, 18]), center2_bw: buildCenter2('center_bw'), starlight: buildStarlight(), gym4: buildGym4(), center_sc: buildCenter('center2_sc', ['starlight', 35, 18]), center2_sc: buildCenter2('center_sc') };
function setArea(name, loading) { // loading: story people wait until the save is in (resetWorld)
  areaName = name; AREA = AREAS[name];
  ({ MW, MH, map, signs, buildings } = AREA);
  for (const s of signs) map[s.y][s.x] = 'S';
  AREA.under = AREA.under || {};
  for (const k in DATA.pickups) { const [a, xy] = k.split(':'), [x, y] = xy.split(',').map(Number); if (a === name) { if (!(k in AREA.under)) AREA.under[k] = map[y][x]; map[y][x] = picked.includes(k) ? AREA.under[k] : 'P'; } }
  for (const b of buildings) b.img = IMG[b.art];
  treeQ = map.map(r => r.map(() => 0));
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    if (map[y][x] !== 'T' || treeQ[y][x]) continue;
    const ok = (a, b) => b < MH && a < MW && map[b][a] === 'T' && !treeQ[b][a];
    if (ok(x + 1, y) && ok(x, y + 1) && ok(x + 1, y + 1)) { treeQ[y][x] = 1; treeQ[y][x + 1] = 2; treeQ[y + 1][x] = 3; treeQ[y + 1][x + 1] = 4; }
    else treeQ[y][x] = 5;
  }
  npcs = AREA.npcs.map(([spr, x, y, t, act]) => Object.assign(ent(x, y, SPR[spr]), { home: [x, y], r: act ? 0 : 2, text: [t], act, wait: act ? 1e9 : 1 + Math.random() * 2 }));
  for (const [id, q] of Object.entries(DATA.quests || {})) for (const [who, act] of [[q.npc, 'quest:'], [q.to, 'qto:']]) if (who && who.area === name && !(who.beat && beatShown(who.beat))) {
    const at = npcs.find(n => n.x === who.x && n.y === who.y && n.act); // v0.59: a parcel for someone who has a quest: one person, both
    if (at) at.act = act === 'qto:' ? act + id + '|' + at.act : at.act + '|' + act + id; else npcs.push(Object.assign(ent(who.x, who.y, SPR[who.sprite], who.dir || 'down'), { home: [who.x, who.y], r: 0, text: [''], act: act + id, wait: 1e9 }));
  }
  for (const [id, t] of Object.entries(DATA.trainers)) if (t.area === name) npcs.push(Object.assign(ent(t.x, t.y, SPR[t.sprite], t.dir), { home: [t.x, t.y], r: 0, trainer: id, text: [t.after], wait: 1e9 }));
  if (!loading) placePeople();
  trainerEv = null;
}
const SOLID = { I: 1, x: 1, f: 1, N: 1, u: 1, a: 1, d: 1, h: 1, H: 1, D: 1, c: 1, j: 1, Z: 1, k: 1, K: 1, O: 1, M: 1, T: 1, '~': 1, F: 1, S: 1, P: 1, Y: 1, L: 1, W: 1, C: 1, Q: 1, V: 1, p: 1, t: 1, R: 1, G: 1, q: 1, n: 1, '<': 1, '>': 1 };

// ---------- entities ----------
const SPR = { moss: makeMoss() }; // humans are added by initArt()
function ent(x, y, spr, dir = 'down') { return { x, y, px: x * TS, py: y * TS, sx: x, sy: y, dir, spr, moving: false, t: 0, dur: .25, step: 0 }; }
let player, buddy, npcs = [];
function resetWorld(save) {
  picked = ((save && save.picked) || []).map(k => DATA.legacyPickups[k] || k);
  scopePatch = null; // a TRAILSCOPE patch from the session you left (START / CONTINUE from TITLE) is not this save's
  setArea(save && save.area && AREAS[save.area] ? save.area : 'town', true);
  let px = save ? save.x : 7, py = save ? save.y : 22, bx = save ? save.bx : 7, by = save ? save.by : 21;
  // map changed under an old save (v0.10 trail rebuild): move off any tile that is now solid
  const bad = (x, y) => !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= MW || y >= MH || SOLID[map[y][x]] || inBuilding(x, y) || npcs.some(n => n.x === x && n.y === y); // missing / text coordinates too
  if (save && (bad(px, py) || (save.v < 4 && save.area === 'trail'))) { if (bad(px, py)) [px, py] = AREA.start; bx = px; by = py + 1; }
  if (save && (bad(bx, by) || Math.abs(bx - px) + Math.abs(by - py) !== 1)) { bx = px; by = py; }
  player = ent(px, py, SPR.player, save && DIRS[save.dir] ? save.dir : 'down');
  buddy = ent(bx, by, SPR.moss, player.dir); // art set by loadMonsters -> buddyArt()
  loadMonsters(save);
  placePeople(true);
}
function warp(name, x, y, dirOverride) {
  const d = dirOverride || player.dir;
  goScene('world', () => {
    setArea(name);
    const [dx, dy] = DIRS[d];
    player = ent(x, y, SPR.player, d);
    const bx = x - dx, by = y - dy, okB = bx >= 0 && by >= 0 && bx < MW && by < MH && !SOLID[map[by][bx]];
    buddy = okB ? ent(bx, by, buddyArt(), d) : ent(x, y, buddyArt(), d); // buddy starts on your tile if behind you is off-map
    if (!AREA.quiet) areaBanner = { text: AREA.name, t0: time };
  });
}
// v0.26.8 (Rob): area name = non-blocking banner (slides in, ~2 s, fades) while you keep walking
let areaBanner = null;
function drawAreaBanner() {
  if (!areaBanner || scene !== 'world') return;
  const k = time - areaBanner.t0; if (k > 2.6) { areaBanner = null; return; }
  const slide = Math.min(1, k / .25), fade = k > 2.2 ? 1 - (k - 2.2) / .4 : 1, w = Math.min(150, areaBanner.text.length * 5 + 20), y = -16 + 20 * slide;
  g.save(); g.globalAlpha = Math.max(0, fade); box(4, Math.round(y), w, 14); g.restore();
  if (fade > .3) text(areaBanner.text, 4 + w / 2, Math.round(y) + 9.5, C.uiB, 5.5, { center: true });
}
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
function inBuilding(x, y) { return buildings.find(b => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h); }
function tileAt(x, y) { return (x < 0 || y < 0 || x >= MW || y >= MH) ? 'T' : map[y][x]; }
function npcAt(x, y) { return npcs.find(n => n.x === x && n.y === y); }
function blocked(x, y, self) {
  if (SOLID[tileAt(x, y)] || inBuilding(x, y)) return true;
  const n = npcAt(x, y); if (n && n !== self) return true;
  if (self !== player && player.x === x && player.y === y) return true;
  if (self !== player && self !== buddy && !buddy.spr.none && buddy.x === x && buddy.y === y) return true;
  return false;
}
function startMove(e, d, dur) {
  const [dx, dy] = DIRS[d];
  e.sx = e.x; e.sy = e.y; e.x += dx; e.y += dy; e.dir = d; e.moving = true; e.t = 0; e.dur = dur; e.step++;
}
function dirTo(ax, ay, bx, by) { return bx > ax ? 'right' : bx < ax ? 'left' : by > ay ? 'down' : 'up'; }

// ---------- input ----------
const keys = { up: 0, down: 0, left: 0, right: 0, a: 0, b: 0, start: 0 };
let prev = Object.assign({}, keys);
const jp = k => keys[k] && !prev[k];
const KEYMAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', KeyZ: 'a', Space: 'a', KeyJ: 'a', KeyX: 'b', KeyK: 'b', Escape: 'b', Enter: 'start', KeyQ: 'l', KeyE: 'r', KeyU: 'l', KeyO: 'r' };
addEventListener('keydown', e => { const k = KEYMAP[e.code]; if (k) { keys[k] = 1; e.preventDefault(); audioInit(); } });
addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) keys[k] = 0; });
function buzz() { try { navigator.vibrate && navigator.vibrate(8); } catch (e) { } }
// d-pad
const dpad = document.getElementById('dpad');
const dpadPtrs = new Map();
function dpadUpdate() {
  keys.up = keys.down = keys.left = keys.right = 0;
  const r = dpad.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dir = null;
  for (const [, p] of dpadPtrs) {
    const dx = p.x - cx, dy = p.y - cy;
    if (Math.hypot(dx, dy) < r.width * 0.12) continue;
    dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  }
  if (dir) keys[dir] = 1;
  for (const d of ['up', 'down', 'left', 'right']) dpad.classList.toggle('p-' + d, !!keys[d]);
}
dpad.addEventListener('pointerdown', e => { e.preventDefault(); audioInit(); dpad.setPointerCapture(e.pointerId); dpadPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); const was = keys.up + keys.down + keys.left + keys.right; dpadUpdate(); if (!was) buzz(); });
dpad.addEventListener('pointermove', e => { if (dpadPtrs.has(e.pointerId)) { dpadPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); dpadUpdate(); } });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) dpad.addEventListener(ev, e => { dpadPtrs.delete(e.pointerId); dpadUpdate(); });
for (const el of document.querySelectorAll('[data-k]')) {
  const k = el.dataset.k;
  el.addEventListener('pointerdown', e => { e.preventDefault(); audioInit(); el.setPointerCapture(e.pointerId); keys[k] = 1; el._down = performance.now(); el.classList.add('on'); buzz(); });
  // hold quick taps for at least 2 frames so the game always sees the press
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, () => { el.classList.remove('on'); const t0 = el._down || 0, wait = Math.max(0, 40 - (performance.now() - t0)); setTimeout(() => { if (!el.classList.contains('on')) keys[k] = 0; }, wait); });
}
addEventListener('contextmenu', e => e.preventDefault());

// ---------- audio (tiny synth) ----------
// the browser can refuse storage: blocked (even reading throws) or full (writing throws). Neither may stop the game.
function readStore(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function writeStore(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { console.error('storage refused', k, e); return false; } }
let AC = null, soundOn = readStore('mc_sound') !== '0';
function audioInit() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } } if (AC && AC.state === 'suspended') AC.resume(); }
function tone(f, d, type = 'square', v = .06, when = 0, f2) {
  if (!AC || !soundOn) return;
  const t = AC.currentTime + when, o = AC.createOscillator(), gn = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
  gn.gain.setValueAtTime(v, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(gn); gn.connect(AC.destination); o.start(t); o.stop(t + d + .02);
}
const sfx = {
  move: () => tone(660, .04),
  ok: () => { tone(784, .06); tone(1175, .08, 'square', .06, .06); },
  back: () => tone(392, .07),
  bump: () => tone(110, .09, 'square', .07),
  hop: () => tone(330, .14, 'square', .05, 0, 660),
  alert: () => { tone(988, .06, 'square', .06); tone(1319, .1, 'square', .06, .07); },
  talk: () => tone(1046, .015, 'square', .025),
  levelUp: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, .09, 'square', .06, i * .09)); tone(1319, .25, 'triangle', .08, .36); },
  xp: () => tone(700, .25, 'triangle', .04, 0, 1100),
  happy: () => { tone(880, .07, 'triangle', .1); tone(1319, .1, 'triangle', .1, .08); tone(1760, .12, 'triangle', .08, .16); },
  save: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, .1, 'square', .05, i * .09)); },
  grass: () => tone(2200, .03, 'triangle', .02, 0, 900),
};

// ---------- text queue (drawn at display resolution for crispness) ----------
let texts = [];
function text(str, x, y, col = '#283048', size = 8, opts = {}) { texts.push({ str, x, y, col, size, ...opts }); }
const FONT = '"Courier New", Courier, monospace';
function measure(str, size = 8) { sc.font = `bold ${size * S}px ${FONT}`; return sc.measureText(str).width / S; }
function wrap(str, maxW, size = 8) {
  const words = str.split(' '), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (measure(t, size) > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}
function box(x, y, w, h) {
  g.fillStyle = C.uiB; g.fillRect(x, y, w, h);
  g.fillStyle = C.ui; g.fillRect(x + 2, y + 2, w - 4, h - 4);
  g.fillStyle = '#9aa4c0'; g.fillRect(x + 3, y + 3, w - 6, 1);
}

// ---------- dialog ----------
let dialog = null; // {pages:[[lines]], i, shown, done}
function say(msgs, done, cancel) { // cancel (v0.27.2): B at any point closes the dialog and calls cancel instead of done
  const pages = [];
  for (const m of msgs) { const lines = wrap(m, 144); for (let i = 0; i < lines.length; i += 2) pages.push(lines.slice(i, i + 2)); }
  dialog = { pages, i: 0, shown: 0, done, cancel };
}
function updateDialog(dt) {
  if (dialog.cancel && jp('b')) { const c = dialog.cancel; dialog = null; sfx.back(); c(); return; }
  const pg = dialog.pages[dialog.i], total = pg.join('').length;
  if (dialog.shown < total) {
    const before = Math.floor(dialog.shown);
    dialog.shown = Math.min(total, dialog.shown + dt * 45);
    if (Math.floor(dialog.shown) !== before && before % 3 === 0) sfx.talk();
    if (jp('a') || jp('b')) dialog.shown = total;
  } else if (jp('a') || jp('b')) {
    sfx.move();
    if (++dialog.i >= dialog.pages.length) { const d = dialog.done; dialog = null; d && d(); }
    else dialog.shown = 0;
  }
}
let blink = 0;
function drawDialog() {
  box(0, 100, 160, 44);
  const pg = dialog.pages[dialog.i]; let left = Math.floor(dialog.shown);
  pg.forEach((ln, i) => { const s = ln.slice(0, Math.max(0, left)); left -= ln.length; text(s, 9, 116 + i * 14); });
  if (dialog.shown >= pg.join('').length && (blink % 1) < .6) { g.fillStyle = C.uiB; g.fillRect(146, 133, 6, 2); g.fillRect(147, 135, 4, 1); g.fillRect(148, 136, 2, 1); }
}

// ---------- menu ----------
let menu = null; // {items:[{label,fn,disabled}], i, x,y,w, onBack}
function openMenu(m) { menu = Object.assign({ i: 0 }, m); const n = menu.items.length; let k = 0; while (k < n && menu.items[menu.i].disabled) { menu.i = (menu.i + 1) % n; k++; } } // v0.26.5: never loops past the list (all-disabled menus froze the game)
let repeatT = 0;
function navPressed(k, dt) {
  if (jp(k)) { repeatT = .35; return true; }
  if (keys[k]) { repeatT -= dt; if (repeatT <= 0) { repeatT = .12; return true; } }
  return false;
}
function updateMenu(dt) {
  const n = menu.items.length; let d = 0;
  if (navPressed('down', dt)) d = 1; else if (navPressed('up', dt)) d = -1;
  if (d) { let j = menu.i, k = 0; do { j = (j + d + n) % n; k++; } while (menu.items[j].disabled && k < n); if (j !== menu.i && !menu.items[j].disabled) { menu.i = j; sfx.move(); } }
  if (jp('a')) { const it = menu.items[menu.i]; if (it.disabled) { sfx.bump(); if (it.why) it.why(); } else { sfx.ok(); it.fn(); } }
  else if ((jp('b') || (menu.startCloses && jp('start'))) && menu.onBack) { sfx.back(); menu.onBack(); }
}
function drawMenu(m) {
  const vis = Math.min(m.items.length, m.info ? 4 : 8), top = Math.max(0, Math.min(m.i - (m.info ? 1 : 3), m.items.length - vis));
  const h = vis * 13 + 9;
  box(m.x, m.y, m.w, h);
  if (m.info) { const py = m.y + h + 1; box(m.x, py, m.w, VH - py - 1); m.info(m.items[m.i], m.x + 6, py, m.w - 12); if (m.money) text(`$${money}`, m.x + m.w - 7, VH - 6, C.uiB, 5.5, { right: true }); }
  if (m.clock) { box(m.x, m.y + h + 2, m.w, 40); text(clockText(), m.x + m.w / 2, m.y + h + 15, C.uiB, 8, { center: true }); text(isNight() ? 'NIGHT' : 'DAY', m.x + m.w / 2, m.y + h + 26, isNight() ? '#5a4aa0' : '#c07a10', 7, { center: true }); text(`$${money}`, m.x + m.w / 2, m.y + h + 37, C.uiB, 7, { center: true }); }
  if (m.money && !m.info) { box(m.x, m.y + h + 2, m.w, 18); text(`$${money}`, m.x + m.w / 2, m.y + h + 14, C.uiB, 7, { center: true }); }
  m.items.slice(top, top + vis).forEach((it, k) => {
    const i = k + top;
    text(it.label, m.x + 16, m.y + 15 + k * 13, it.disabled ? '#a0a6b8' : C.uiB);
    if (i === m.i) { const cy = m.y + 9 + k * 13; g.fillStyle = C.uiB; for (let r = 0; r < 4; r++) g.fillRect(m.x + 8 + r, cy + r, 1, 8 - r * 2); }
  });
  g.fillStyle = C.uiB;
  if (top > 0) { g.fillRect(m.x + m.w - 9, m.y + 4, 5, 1); g.fillRect(m.x + m.w - 8, m.y + 3, 3, 1); }
  if (top + vis < m.items.length) { g.fillRect(m.x + m.w - 9, m.y + h - 5, 5, 1); g.fillRect(m.x + m.w - 8, m.y + h - 4, 3, 1); }
}

// ---------- scenes ----------
let scene = 'title', fade = 1, fadeTo = null, time = 0;
function goScene(s, fn) { fadeTo = { s, fn, t: 0 }; }
// CONTINUE is offered for any save that parses to an object with a team (or, if the team is empty, monsters in the
// boxes; the first one joins). Loading it either reaches a world
// that has drawn a frame and worked out every monster's stats (all that runs before the player can press anything),
// or throws, and the player is back on the title with CONTINUE greyed out until the next SAVE; the stored text is never
// touched. (Unreadable or broken saves used to freeze the game here.)
let saveBad = false;
function hasSave() { try { const s = JSON.parse(localStorage.getItem('mc_save')); return !saveBad && !!s && Array.isArray(s.team) && (s.team.length > 0 || Array.isArray(s.storage) && s.storage.length > 0); } catch (e) { return false; } }
function playable() { drawWorld(); for (const m of team.concat(storage)) for (const k of STATS) if (!Number.isFinite(maxHp(m) + statOf(m, k))) throw new Error(`no stats for #${m.id}`); }
function saveGame() { // false if the browser would not store it (an earlier save is then still there)
  const ok = writeStore('mc_save', JSON.stringify(Object.assign({ v: 5, area: areaName, x: player.x, y: player.y, dir: player.dir, bx: buddy.x, by: buddy.y }, monsterSave())));
  if (ok) saveBad = false;
  return ok;
}
function titleMenu() {
  openMenu({
    x: 44, y: 88, w: 72, i: hasSave() ? 1 : 0, items: [ // v0.26.11 (Rob): cursor starts on CONTINUE when a save exists
      { label: 'START', fn: () => { menu = null; goScene('world', () => { resetWorld(null); say(['Welcome to PALM HAVEN!', 'Your partner MOSSLING is right behind you.', 'Mom packed 10 SEED PODS and $300 for the ACORN MARKET. Thornwild Trail is north of town!']); }); } },
      { label: 'CONTINUE', disabled: !hasSave(), fn: () => { menu = null; goScene('world', () => { try { resetWorld(JSON.parse(localStorage.getItem('mc_save'))); playable(); } catch (e) { console.error('CONTINUE: save would not load', e); saveBad = true; scene = 'title'; } }); } },
      { label: 'ABOUT', fn: () => { say(['MONSTER CATCHER v0.11 prototype.', 'D-pad: walk. A: talk / check. B: hold to run. START: menu. Day and night follow your real clock.', 'MOSSLING, monsters and places are original. Tile and character art: CC0 by ArMM1998 (see CREDITS).'], () => { }); } },
    ]
  });
}
function pauseMenu() {
  openMenu({
    x: 92, y: 2, w: 64, startCloses: true, clock: true, onBack: () => menu = null, items: [
      { label: 'INDEX', fn: () => { menu = null; openIndex(); } },
      { label: 'TEAM', fn: () => teamMenu() },
      { label: 'BAG', fn: () => bagMenu(false) },
      { label: 'CARD', fn: () => { menu = null; tcView = {}; } },
      { label: 'QUESTS', fn: () => { menu = null; tcView = { quests: true }; } },
      { label: 'SCOPE', fn: () => { menu = null; openScope(); } },
      { label: 'SAVE', fn: () => { menu = null; if (saveGame()) { sfx.save(); say(['Game saved!']); } else { sfx.bump(); say(['The game was NOT saved.', 'Storage is full or blocked on this device. Free some space or allow storage, then SAVE again.']); } } },
      { label: 'SOUND:' + (soundOn ? 'ON' : 'OFF'), fn: () => { soundOn = !soundOn; writeStore('mc_sound', soundOn ? '1' : '0'); menu.items[menu.i].label = 'SOUND:' + (soundOn ? 'ON' : 'OFF'); } },
      { label: 'TITLE', fn: () => { menu = null; goScene('title', titleMenu); } },
    ]
  });
}
let card = null; // summary screen state {i, page}

// ---------- world update ----------
let turnT = 0, chain = false, bumpT = 0, emote = null;
const BUDDY_LINES = ['MOSSLING wiggles its leaf happily!', 'MOSSLING nuzzles your hand.', 'MOSSLING hums a little tune.', 'MOSSLING spins around in a circle!', 'MOSSLING looks at you and smiles.'];
function interact() {
  const [dx, dy] = DIRS[player.dir], fx = player.x + dx, fy = player.y + dy;
  if (!buddy.spr.none && buddy.x === fx && buddy.y === fy) {
    buddy.dir = OPP[player.dir]; emote = { t: 1.4 }; sfx.happy();
    say([BUDDY_LINES[Math.floor(Math.random() * BUDDY_LINES.length)].replace('MOSSLING', companionName())]); return;
  }
  const n = npcAt(fx, fy);
  if (n && !n.moving) { n.dir = OPP[player.dir]; if (n.trainer) { trainerTalk(n); return; } if (n.act) { centerAct(n.act); return; } n.wait = 3; say(typeof n.text[0] === 'function' ? n.text[0]() : n.text[0]); return; } // text may depend on progress
  const s = signs.find(s => s.x === fx && s.y === fy); if (s) { say(s.text); return; }
  const b = buildings.find(b => b.door[0] === fx && b.door[1] === fy); if (b) { if (b.enter) { sfx.ok(); warp(...b.enter, 'up'); } else if (b.home) homeRest(); else if (b.healer) healerTalk(); else if (b.shop) shopTalk(b.shop); else say(b.text); return; }
  const t = tileAt(fx, fy);
  if (t === 'C') { const n2 = npcAt(fx + dx, fy + dy); if (n2 && n2.act) { centerAct(n2.act); return; } } // talk across the counter
  if (t === 'Q') { sfx.ok(); pcOpen(); return; }
  if (t === 'G') { sfx.ok(); tcView = { map: true }; return; } // region map on the Inn wall
  if (t === 'V') { sfx.ok(); simOpen(); return; }
  if (t === 'P') pickUp(fx, fy);
  else if (hiddenAt(fx, fy)) findHidden(fx, fy);
  else if (t === '~') say(['The water is clear and cool. Tiny fish dart away.']);
}
function updateWorld(dt) {
  if (encFlash) return;
  if (trainerEv) { updateTrainerEv(dt); for (const e of [player, buddy]) if (e.moving) { e.t += dt; if (e.t >= e.dur) e.moving = false; } return; }
  if (emote) { emote.t -= dt; if (emote.t <= 0) emote = null; }
  bumpT -= dt;
  scopeCool = Math.max(0, scopeCool - dt);
  updateWanderers(dt); if (encFlash) return;
  if (jp('r') && !player.moving) { scopeScan(); return; } // TRAILSCOPE scan (R shoulder button)
  const run = keys.b, dur = run ? .13 : .25;
  // player
  if (player.moving) {
    player.t += dt;
    if (player.t >= player.dur) { player.moving = false; player.px = player.x * TS; player.py = player.y * TS; chain = true; const hop = player.hop; player.hop = false; const wt = AREA.warps && AREA.warps.find(w => w.x === player.x && w.y === player.y); if (wt) { chain = false; sfx.move(); warp(wt.to, wt.tx, wt.ty, wt.dir); return; } if (checkTrainers()) return; if (wanderStep()) return; if (!hop && tileAt(player.x, player.y) === ',') { sfx.grass(); if (scopeStep() || tryEncounter()) return; } }
  }
  if (!player.moving) {
    if (jp('start')) { sfx.ok(); pauseMenu(); return; }
    if (jp('a')) { interact(); return; }
    const d = ['up', 'down', 'left', 'right'].find(k => keys[k]);
    if (!d) { chain = false; turnT = 0; }
    else if (d !== player.dir && !chain) { player.dir = d; turnT = .08; }
    else if (turnT > 0) turnT -= dt;
    else {
      const [dx, dy] = DIRS[d], nx = player.x + dx, ny = player.y + dy;
      player.dir = d;
      const ex = (nx < 0 || ny < 0 || nx >= MW || ny >= MH) && AREA.exit(nx, ny);
      if (typeof ex === 'string') { chain = false; say([ex]); }
      else if (ex) { chain = false; warp(...ex); }
      else if (d === 'up' && buildings.find(b => b.enter && b.door[0] === nx && b.door[1] === ny)) { chain = false; sfx.ok(); warp(...buildings.find(b => b.door[0] === nx && b.door[1] === ny).enter, 'up'); } // walk into a doorway
      else if (tileAt(nx, ny) === 'L' && d === 'down' && !blocked(nx, ny + 1, player)) { // hop down a ledge
        const ox = player.x, oy = player.y;
        startMove(player, d, dur * 2); player.y += 1; player.hop = true; sfx.hop();
        buddy.sx = buddy.x; buddy.sy = buddy.y; buddy.x = ox; buddy.y = oy + 1; buddy.dir = 'down'; buddy.moving = true; buddy.t = 0; buddy.dur = dur * 2; buddy.hop = true;
      }
      else if (((tileAt(nx, ny) === '<' && d === 'left') || (tileAt(nx, ny) === '>' && d === 'right')) && !blocked(nx + dx, ny, player)) { // v0.53: hop a side ledge
        const ox = player.x, oy = player.y;
        startMove(player, d, dur * 2); player.x += dx; player.hop = true; sfx.hop();
        buddy.sx = buddy.x; buddy.sy = buddy.y; buddy.x = ox + dx; buddy.y = oy; buddy.dir = d; buddy.moving = true; buddy.t = 0; buddy.dur = dur * 2; buddy.hop = true;
      }
      else if (!blocked(nx, ny, player)) {
        const ox = player.x, oy = player.y;
        startMove(player, d, dur);
        if (!buddy.moving || true) { buddy.hop = false; buddy.sx = buddy.x; buddy.sy = buddy.y; buddy.x = ox; buddy.y = oy; buddy.dir = dirTo(buddy.sx, buddy.sy, ox, oy); if (buddy.sx === ox && buddy.sy === oy) buddy.dir = d; buddy.moving = true; buddy.t = 0; buddy.dur = dur; }
      } else { chain = false; if (bumpT <= 0) { sfx.bump(); bumpT = .3; } }
    }
  }
  // buddy
  if (buddy.moving) { buddy.t += dt; if (buddy.t >= buddy.dur) buddy.moving = false; }
  // npcs
  for (const n of npcs) {
    if (n.moving) { n.t += dt; if (n.t >= n.dur) n.moving = false; continue; }
    if (dialog) continue;
    n.wait -= dt;
    if (n.wait <= 0) {
      n.wait = 1.5 + Math.random() * 2.5;
      const d = ['up', 'down', 'left', 'right'][Math.floor(Math.random() * 4)];
      const [dx, dy] = DIRS[d], nx = n.x + dx, ny = n.y + dy;
      n.dir = d;
      if (!n.trainer && Math.random() < .6 && Math.abs(nx - n.home[0]) + Math.abs(ny - n.home[1]) <= n.r && !blocked(nx, ny, n) && tileAt(nx, ny) !== ',') startMove(n, d, .3);
    }
  }
}
function hopY(e) { return e.hop && e.moving ? Math.round(Math.sin(Math.min(1, e.t / e.dur) * Math.PI) * 6) : 0; }
function lerpPos(e) {
  if (!e.moving) { e.px = e.x * TS; e.py = e.y * TS; return; }
  const k = Math.min(1, e.t / e.dur);
  e.px = Math.round((e.sx + (e.x - e.sx) * k) * TS); e.py = Math.round((e.sy + (e.y - e.sy) * k) * TS);
}
function frameOf(e) {
  if (!e.moving) return 0;
  const k = e.t / e.dur; return k < .5 ? (e.step % 2 ? 1 : 2) : 0;
}

// ---------- world draw ----------
// which way a dike slope falls: away from the crest (0 west, 1 east, 2 flat bank)
// spring banks: round off any corner whose two sides are the other material, so shores never read as tile steps
function roundBank(x, y, dx, dy, other, col) {
  g.fillStyle = col;
  for (const [ax, ay] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (other(tileAt(x + ax, y)) && other(tileAt(x, y + ay)))
    for (let i = 0; i < 7; i++) { const w = 7 - Math.floor(Math.sqrt(49 - (7 - i) ** 2)); if (w) g.fillRect(dx + (ax < 0 ? 0 : 16 - w), dy + (ay < 0 ? i : 15 - i), w, 1); }
}
function drawFall(x, y, dx, dy) { // v0.58: water column with streaks running down
  g.fillStyle = '#8cc8dc'; g.fillRect(dx, dy, 16, 16);
  for (let i = 0; i < 5; i++) { const sx = (i * 7 + x * 5) % 15, sy = Math.floor(time * (44 + (i + x) % 3 * 9) + i * 13 + y * 16) % 16;
    g.fillStyle = i % 2 ? '#ffffff' : '#c8ecf4'; g.fillRect(dx + sx, dy + sy, 2, Math.min(6, 16 - sy)); if (sy > 10) g.fillRect(dx + sx, dy, 2, sy - 10); }
  if (tileAt(x - 1, y) !== 'f' && tileAt(x - 1, y) !== 'w') { g.fillStyle = '#5a96b0'; g.fillRect(dx, dy, 2, 16); }
  if (tileAt(x + 1, y) !== 'f' && tileAt(x + 1, y) !== 'w') { g.fillStyle = '#5a96b0'; g.fillRect(dx + 14, dy, 2, 16); }
}
function foam(dx, dy, x) { g.fillStyle = '#ffffff'; for (let i = 0; i < 4; i++) { const r = 2 + Math.floor((Math.sin(time * 6 + i * 2 + x) + 1) * 1.5); g.fillRect(dx + i * 4, dy, 4, r); } }
function dikeFace(x, y) { const top = (a) => tileAt(a, y) === ';' || tileAt(a, y) === 'S'; if (top(x + 1)) return 0; if (top(x - 1)) return 1; return 2; }
function duneShade(x, y, dx, dy) { // v0.53: tan slope on the sides of a dune that face open sand
  const open = (a, b) => '.,:'.includes(tileAt(a, b));
  for (const [a, b, far, near] of [[-1, 0, [0, 0, 3, 16], [3, 0, 3, 16]], [1, 0, [13, 0, 3, 16], [10, 0, 3, 16]], [0, 1, [0, 13, 16, 3], [0, 10, 16, 3]]]) if (open(x + a, y + b)) { g.fillStyle = '#c3a66c'; g.fillRect(dx + far[0], dy + far[1], far[2], far[3]); g.fillStyle = '#d7c290'; g.fillRect(dx + near[0], dy + near[1], near[2], near[3]); }
}
const dryAt = (x, y) => !!AREA.dry && (!AREA.dryX || x >= AREA.dryX + Math.round(Math.sin(y * .8) * 1.2));
function inBurn(x, y) { const b = AREA.burnt; return !!b && x >= b[0] && y >= b[1] + Math.round(Math.sin(x * 1.3)) && x <= b[2] + Math.round(1.6 * Math.sin(y * .8)) && y <= b[3] + Math.round(Math.sin(x)); }
function drawWorld() {
  for (const e of [player, buddy, ...npcs]) lerpPos(e);
  const cx = Math.max(0, Math.min(MW * TS - VW, player.px + 8 - VW / 2));
  const cy = Math.max(0, Math.min(MH * TS - VH, player.py + 8 - VH / 2 - 4));
  const ox = Math.round(cx), oy = Math.round(cy);
  const af = Math.floor(time * 2) % 2;
  const x0 = Math.floor(ox / TS), y0 = Math.floor(oy / TS);
  for (let y = y0; y <= y0 + 10; y++) for (let x = x0; x <= x0 + 11; x++) {
    const t = tileAt(x, y), dx = x * TS - ox, dy = y * TS - oy;
    if (AREA.indoor) { if (x < 0 || y < 0 || x >= MW || y >= MH) { g.fillStyle = '#000'; g.fillRect(dx, dy, TS, TS); } else g.drawImage(T.in[t] || T.in['.'], dx, dy); continue; } // v0.26.3: nothing drawn past an indoor map's edge
    if (AREA.paved && (t === '.' || t === ':')) { g.drawImage(t === ':' ? T.road : T.pave, dx, dy); continue; } // v0.46 city ground
    if (AREA.gulf && t === '~') { g.drawImage(T.sea[(af + x + y) & 1], dx, dy); roundBank(x, y, dx, dy, t => !'~B'.includes(t), '#fbf6e4'); if (!'~B'.includes(tileAt(x, y - 1))) foam(dx, dy, x); }
    else if (AREA.gulf && (t === ',' || t === 'I')) g.drawImage(t === ',' ? T.seaoats : T.sandcastle, dx, dy);
    else if (AREA.sink && 'xfw~=>R'.includes(t)) { // v0.58: cliff, waterfall, wet shelf, green sink, steps
      if (t === '~') { g.drawImage(T.gwater[(af + x + y) & 1], dx, dy); roundBank(x, y, dx, dy, t => !'~fwB'.includes(t), '#a89878'); if (tileAt(x, y - 1) === 'f') foam(dx, dy, x); }
      else if (t === 'f') drawFall(x, y, dx, dy);
      else if (t === '=') g.drawImage(T.steps, dx, dy);
      else if (t === 'R') { g.drawImage(T.grass, dx, dy); g.drawImage(T.grock, dx, dy); }
      else if (t === '>') { g.drawImage(T.cliff[(x + y) & 1], dx, dy); g.fillStyle = '#4a7a38'; g.fillRect(dx, dy, 5, 16); g.fillStyle = '#e0d6bc'; g.fillRect(dx + 5, dy, 2, 16); g.fillStyle = '#283048'; for (let i = 0; i < 4; i++) g.fillRect(dx + 9 + i, dy + 5 + i, 1, 7 - i * 2); }
      else { g.drawImage(T.cliff[(x + y) & 1], dx, dy); if (t === 'w') { g.fillStyle = 'rgba(20,40,50,.4)'; g.fillRect(dx, dy, 16, 16); }
        else if (!'xfw'.includes(tileAt(x, y - 1))) { g.fillStyle = '#4a7a38'; g.fillRect(dx, dy, 16, 3); g.fillStyle = '#e0d6bc'; g.fillRect(dx, dy + 3, 16, 1); } }
    }
    else if ((AREA.dark || AREA.black) && (t === '~' || t === 'Z' || t === 'k')) { // v0.50: tea-brown swamp water, cypress and knees
      g.drawImage(T.dwater[(af + x + y) & 1], dx, dy);
      if (AREA.black) { const s = (af + x * 3 + y * 5) % 7; if (s < 2) { g.fillStyle = s ? '#8a6a3c' : '#6c5a40'; g.fillRect(dx + 2 + (x * 5 + y) % 8, dy + 4 + (x + y * 3) % 9, 5, 1); } roundBank(x, y, dx, dy, t => !'~B;R'.includes(t), dryAt(x, y) ? '#d8cc98' : '#c8b078'); }
      if (t === 'Z') g.drawImage(T.cypress[(x * 7 + y * 3) % 3 ? 0 : 1], dx, dy); else if (t === 'k') g.drawImage(T.knees, dx, dy);
    }
    else if (AREA.spring && (t === '~' || t === ';' || t === 'h')) {
      if (t === 'h') { g.drawImage(T.grass, dx, dy); g.drawImage(T.horse[(x * 7 + y * 5) % 3], dx, dy); }
      else if (t === ';') g.drawImage(T.wsand, dx, dy);
      else { g.drawImage(T.spring[(x * 7 + y * 3) % 3], dx, dy); // clear water: sand, grass and fish show through
        const s = (af + x * 3 + y) & 1; g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(dx + 3 + s, dy + 4, 4, 1); g.fillRect(dx + 9 - s, dy + 11, 3, 1);
        roundBank(x, y, dx, dy, t => !'~B'.includes(t), '#e8dfc4'); }
      if (t === ';') roundBank(x, y, dx, dy, t => t === '~', '#6fd6d0');
    }
    else if (dryAt(x, y) && (t === '.' || t === ',')) { const b = inBurn(x, y); g.drawImage(t === ',' ? (b ? T.stubble : T.wire) : b ? T.ash : T.dry, dx, dy); }
    else if (dryAt(x, y) && t === ':') g.drawImage(T.dirt, dx, dy);
    else if (AREA.sandy && '.,:'.includes(t)) g.drawImage(t === ',' ? T.wiregrass : t === ':' ? T.dirt : T.wsand, dx, dy);
    else if (t === 'N' || t === 'u') { // v0.57: longleaf pine (tall, draws into the tile above) and pitcher plants
      g.drawImage(dryAt(x, y) ? (inBurn(x, y) ? T.ash : T.dry) : T.grass, dx, dy);
      if (t === 'N') { const h = (x * 73 + y * 151) % 17; g.drawImage(T.longleaf[h % 3], dx + h % 5 - 2, dy - 12 - h % 4); } else g.drawImage(T.pitcher[(x + y) % 2], dx, dy);
    }
    else if (t === 'q') { g.drawImage(T.wsand, dx, dy); duneShade(x, y, dx, dy); g.drawImage(T.sandpine[(x * 5 + y * 7) % 3], dx, dy); }
    else if (t === 'n') { g.drawImage(T.wsand, dx, dy); const c = tileAt(x - 1, y) === 'n' || tileAt(x + 1, y) === 'n', d = tileAt(x, y - 1) === 'n' || tileAt(x, y + 1) === 'n'; g.drawImage(c && d ? T.pit : T.pitRim, dx, dy); }
    else if (t === '<' || t === '>') { g.drawImage(T.wsand, dx, dy); g.save(); if (t === '>') { g.translate(dx + 16, dy); g.scale(-1, 1); g.drawImage(T.sideLedge, 0, 0); } else g.drawImage(T.sideLedge, dx, dy); g.restore(); }
    else if (t === 'a') { if (AREA.sandy) { g.drawImage(T.wsand, dx, dy); duneShade(x, y, dx, dy); } g.drawImage((AREA.sandy ? T.scrubBush : T.palmetto)[(x * 5 + y * 3) % 2], dx, dy); }
    else if (t === 'H') { g.drawImage(x === 16 || x === 17 ? T.dirt : T.dry, dx, dy); g.drawImage(T.cow[(x * 7 + y * 5) % 3], dx, dy); }
    else if (t === '~') g.drawImage(T.water[(af + x + y) & 1], dx, dy);
    else if (t === ':') g.drawImage(IMG.pathA, 16, 16, 16, 16, dx, dy, 16, 16);
    else if (AREA.sandy && t === 'T') { g.drawImage(T.wsand, dx, dy); g.drawImage(T.oak[(x * 3 + y) % 2], dx, dy); }
    else if (t === 'T') {
      const q = treeQ[y] && treeQ[y][x];
      if (q >= 1 && q <= 4) g.drawImage(IMG.tree, (q - 1) % 2 * 16, (q > 2) * 16, 16, 16, dx, dy, 16, 16); else g.drawImage(T.bush, dx, dy);
    } else if (t === ',') g.drawImage(AREA.golden ? T.wire : AREA.ferns ? T.fern : T.tall, dx, dy);
    else if (AREA.bowl && t === '.' && x >= AREA.bowl[0] && x <= AREA.bowl[2] && y >= AREA.bowl[1] && y <= AREA.bowl[3]) { g.drawImage(T.dirt, dx, dy); g.fillStyle = 'rgba(60,35,15,.35)'; if (y === AREA.bowl[1]) g.fillRect(dx, dy, 16, 5); if (x === AREA.bowl[0]) g.fillRect(dx, dy, 4, 16); }
    else if (t === ';') g.drawImage(T.sand, dx, dy);
    else if (t === 'Y') g.drawImage(T.palm, dx, dy);
    else if (t === 'L') g.drawImage(dryAt(x, y) ? T.dryLedge : T.ledge, dx, dy);
    else if (t === 'R') g.drawImage(T.rock, dx, dy);
    else if (t === 'B') g.drawImage(T.board, dx, dy);
    else if (t === 'M') { g.drawImage(T.water[(af + x + y) & 1], dx, dy); g.drawImage(T.mangrove, dx, dy); }
    else if (t === 'd') { g.drawImage(T.grass, dx, dy); g.drawImage(T.bison[(x * 3 + y) % 2], dx, dy); }
    else if (t === 'O') g.drawImage(T.orange, dx, dy);
    else if (t === 'K') g.drawImage(T.wall, dx, dy);
    else if (t === 'D') g.drawImage(T.dike[dikeFace(x, y)], dx, dy);
    else if (t === 'c') g.drawImage(T.cane[(x + y * 3) % 2], dx, dy);
    else if (t === 'j') { g.drawImage(T.water[(af + x + y) & 1], dx, dy); g.drawImage(T.reeds[(x * 5 + y) % 2], dx, dy); }
    else { // grass-based tiles: grass, edge lips, then any overlay (flowers, sign, fence)
      g.drawImage(AREA.sandy ? T.wsand : AREA.paved && t !== '*' ? T.pave : dryAt(x, y) ? (inBurn(x, y) ? T.ash : T.dry) : T.grass, dx, dy);
      if (AREA.sandy) { if (t === 'P' && AREA.under && AREA.under[areaName + ':' + x + ',' + y] === ',') g.drawImage(T.wiregrass, dx, dy); }
      else if (dryAt(x, y)) { if (t === 'P' && AREA.under && AREA.under[areaName + ':' + x + ',' + y] === ':') g.drawImage(T.dirt, dx, dy); }
      else if (AREA.sink) { g.fillStyle = '#c4b494'; for (const [ax, ay, rx, ry, w, h] of [[0, -1, 0, 0, 16, 3], [0, 1, 0, 13, 16, 3], [-1, 0, 0, 0, 3, 16], [1, 0, 13, 0, 3, 16]]) if (tileAt(x + ax, y + ay) === '~') g.fillRect(dx + rx, dy + ry, w, h); }
      else if (!AREA.dark && !AREA.black && !AREA.spring) lipTile(IMG.waterA, IMG.waterI, (a, b) => tileAt(a, b) === '~', x, y, dx, dy);
      else for (const [a, b, rx, ry, w, h] of [[0, -1, 0, 0, 16, 2], [0, 1, 0, 13, 16, 3], [-1, 0, 0, 0, 2, 16], [1, 0, 14, 0, 2, 16]]) if ('~Zk'.includes(tileAt(x + a, y + b))) { g.fillStyle = '#4a3a20'; g.fillRect(dx + rx, dy + ry, w, h); }
      if (!dryAt(x, y) && !AREA.sandy) lipTile(IMG.pathA, IMG.pathI, (a, b) => tileAt(a, b) === ':', x, y, dx, dy);
      if (AREA.spring) { g.fillStyle = '#e8dfc4'; for (const [a, b, rx, ry, w, h] of [[0, -1, 0, 0, 16, 3], [0, 1, 0, 13, 16, 3], [-1, 0, 0, 0, 3, 16], [1, 0, 13, 0, 3, 16]]) if (tileAt(x + a, y + b) === '~') g.fillRect(dx + rx, dy + ry, w, h);
        roundBank(x, y, dx, dy, t => t === '~', '#6fd6d0'); }
      if (t === '*') g.drawImage(T.flower[af], dx, dy);
      else if (t === 'S') g.drawImage(T.sign, dx, dy);
      else if (t === 'P') { if (AREA.under && AREA.under[areaName + ':' + x + ',' + y] === ';') g.drawImage(T.sand, dx, dy); g.drawImage(IMG.sack, dx, dy); }
      else if (t === 'F') {
        const l = tileAt(x - 1, y) === 'F', r = tileAt(x + 1, y) === 'F';
        g.drawImage(!l && !r ? (tileAt(x, y - 1) === 'F' ? IMG.fenceV2 : IMG.fenceV) : !l ? IMG.fenceL : !r ? IMG.fenceR : IMG.fenceM, dx, dy);
      }
    }
  }
  lastCam = [ox, oy, x0, y0];
  drawScopeRustle(ox, oy);
  drawWanderers(ox, oy);
  for (const b of buildings) g.drawImage(b.img, b.x * TS - ox, b.y * TS - oy);
  for (const d of AREA.decor || []) g.drawImage(IMG[d.art], d.x * TS - ox, d.y * TS - oy);
  if (AREA.batRoost && isNight()) { const [bx0, by0] = AREA.batRoost; for (let i = 0; i < 9; i++) { // v0.57: bats over the old bridge
    const a = time * (.9 + i % 3 * .35) + i * 2.1, wx = Math.round(bx0 * TS + Math.cos(a) * (14 + i * 5) - ox), wy = Math.round(by0 * TS + Math.sin(a * 1.7) * (10 + i * 2) - oy), f = Math.floor(time * 9 + i) & 1;
    g.fillStyle = '#1c1428'; g.fillRect(wx, wy, 2, 3); g.fillRect(wx - 3, wy + (f ? -1 : 1), 3, 2); g.fillRect(wx + 2, wy + (f ? -1 : 1), 3, 2); g.fillStyle = '#e8d070'; g.fillRect(wx, wy, 1, 1); } }
  if (AREA.pages) { const [p0, p1] = AREA.pages; for (let i = 0; i < 14; i++) { // v0.55: loose book pages on the breeze
    const wx = (i * 97 + time * (14 + i % 5 * 3)) % (MW * TS), wy = p0 * TS + (i * 53) % ((p1 - p0) * TS) + Math.sin(time * 2 + i) * 6, w = 2 + Math.abs(Math.sin(time * 5 + i * 2)) * 4;
    g.fillStyle = '#283048'; g.fillRect(Math.round(wx - ox), Math.round(wy - oy) + 1, Math.round(w) + 1, 5); g.fillStyle = '#f8f4e4'; g.fillRect(Math.round(wx - ox), Math.round(wy - oy), Math.round(w), 5); g.fillStyle = '#8a90a8'; g.fillRect(Math.round(wx - ox), Math.round(wy - oy) + 2, Math.round(w) - 1, 1); } }
  const ents = [...(buddy.spr.none ? [] : [buddy]), ...npcs, player].sort((a, b) => a.py - b.py);
  for (const e of ents) {
    const f = frameOf(e);
    let bob = 0;
    if (e === buddy) bob = (e.moving ? (e.t / e.dur < .5 ? -1 : 0) : (Math.floor(time * 2.5) % 2 ? 0 : 1)) + (emote ? -Math.abs(Math.round(Math.sin(time * 14) * 2)) : 0);
    if (e.spr.tall) g.drawImage(e.spr[e.dir][f], e.px - ox, e.py - oy - 12 - hopY(e)); // CC0 sheet includes its own shadow
    else { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(e.px - ox + 3, e.py - oy + 14, 10, 2); g.drawImage(e.spr[e.dir][f], e.px - ox, e.py - oy - 2 + bob - hopY(e)); }
    if (tileAt(e.x, e.y) === ',' && (!e.moving || e.t / e.dur > .5)) g.drawImage(AREA.golden ? T.wireTop : AREA.ferns ? T.fernTop : AREA.gulf ? T.seaoatsTop : AREA.sandy ? T.wiregrassTop : dryAt(e.x, e.y) ? (inBurn(e.x, e.y) ? T.stubbleTop : T.wireTop) : T.tallTop, e.x * TS - ox, e.y * TS - oy);
  }
  if (AREA.sink) for (let y = y0; y <= y0 + 10; y++) for (let x = x0; x <= x0 + 11; x++) if (tileAt(x, y) === 'w') { // v0.58: the curtain of water in front of whoever walks behind it
    g.globalAlpha = .45; drawFall(x, y, x * TS - ox, y * TS - oy); g.globalAlpha = 1; }
  if (trainerEv && trainerEv.phase === 'alert') { // "!" over a trainer who spotted you
    const n = trainerEv.n, hx = n.px - ox + 4, hy = n.py - oy - 24 + (trainerEv.t < .12 ? 3 : 0);
    g.fillStyle = C.k; g.fillRect(hx - 1, hy - 1, 10, 12); g.fillStyle = '#fff'; g.fillRect(hx, hy, 8, 10); g.fillRect(hx + 3, hy + 10, 2, 2);
    g.fillStyle = '#e8445a'; g.fillRect(hx + 3, hy + 1, 2, 5); g.fillRect(hx + 3, hy + 7, 2, 2);
  }
  if (emote && !buddy.spr.none) { // heart bubble
    const hx = buddy.px - ox + 4, hy = buddy.py - oy - 14;
    g.fillStyle = C.k; g.fillRect(hx - 1, hy - 1, 11, 10); g.fillStyle = '#fff'; g.fillRect(hx, hy, 9, 8); g.fillRect(hx + 3, hy + 8, 2, 2);
    g.fillStyle = '#e8445a'; g.fillRect(hx + 1, hy + 2, 3, 2); g.fillRect(hx + 5, hy + 2, 3, 2); g.fillRect(hx + 2, hy + 4, 5, 1); g.fillRect(hx + 3, hy + 5, 3, 1); g.fillRect(hx + 4, hy + 6, 1, 1); g.fillRect(hx + 1, hy + 1, 2, 1); g.fillRect(hx + 6, hy + 1, 2, 1);
  }
}
function drawTitle() {
  // sky
  const bands = ['#7ec8f0', '#8fd2f4', '#a2dbf6', '#b6e4f8', '#cbeefa'];
  bands.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * 14, VW, 14); });
  // clouds
  g.fillStyle = '#ffffff';
  const cl = (x, y) => { x = ((x % 200) + 200) % 200 - 30; g.fillRect(x, y, 24, 5); g.fillRect(x + 4, y - 3, 12, 3); g.fillRect(x + 12, y - 5, 8, 2); };
  cl(time * 6 + 10, 18); cl(time * 4 + 110, 34); cl(time * 5 + 60, 8);
  // hills
  for (let i = 0; i < 7; i++) g.drawImage(IMG.treeT, i * 26 - 10, 46 + (i % 2) * 4);
  for (let y = 72; y < VH; y += 16) for (let x = 0; x < VW; x += 16) g.drawImage(y === 72 ? T.tall : T.grass, x, y);
  for (let i = 0; i < 7; i++) g.drawImage(IMG.treeT, i * 26 + 3, 58 + (i % 2) * 3);
  // logo
  text('MONSTER', 80, 24, '#ffd23f', 17, { center: true, outline: '#283048' });
  text('CATCHER', 80, 44, '#ffffff', 17, { center: true, outline: '#283048' });
  // characters
  const bob = Math.floor(time * 3) % 2;
  g.drawImage(SPR.player.down[0], 0, 0, 16, 32, 22, 28, 32, 64);
  g.drawImage(SPR.moss.down[0], 0, 0, 16, 16, 104, 56 + bob * 2, 32, 32);
  text('v0.59', 156, 140, '#2f6e3a', 6, { right: true });
}

// ---------- main loop ----------
let last = performance.now();
function loop() {
  const now = performance.now();
  let dt = Math.max(0, Math.min(.05, (now - last) / 1000 || 0)); last = now; time += dt; blink += dt;
  texts = [];
  // fades
  if (fadeTo) { fadeTo.t += dt; fade = Math.min(1, fadeTo.t / .3); if (fadeTo.t >= .3) { scene = fadeTo.s; dialog = null; menu = null; card = null; indexView = null; scopeView = null; pcView = null; teamView = null; tcView = null; fadeTo.fn && fadeTo.fn(); fadeTo = null; } }
  else if (fade > 0) fade = Math.max(0, fade - dt / .3);
  // update
  if (scene === 'battle' && B) animateBars(dt); // HP bars keep moving during battle messages
  if (!fadeTo) {
    if (dialog) updateDialog(dt);
    else if (card) updateCard(dt);
    else if (indexView) updateIndex(dt);
    else if (scopeView) updateScope(dt);
    else if (tcView) updateTC(dt);
    else if (menu) updateMenu(dt);
    else if (pcView) updatePC(dt);
    else if (teamView) updateTeam(dt);
    else if (scene === 'battle') updateBattle(dt);
    else if (scene === 'world') { updateWorld(dt); updateFlash(dt); }
    else if (scene === 'title' && !menu) titleMenu();
  }
  if (scene === 'world' && !fadeTo && team.length) healTick(); else lastHealAt = Date.now();
  // draw in layers: each layer's pixels, then its crisp text, so upper boxes cover lower text
  sc.clearRect(0, 0, scr.width, scr.height);
  g.clearRect(0, 0, VW, VH);
  if (scene === 'title') { drawTitle(); flushLayer(); if (menu) drawMenu(menu); }
  else {
    if (scene === 'battle') drawBattle(); else { drawWorld(); if (!AREA.indoor) { drawTint(); drawWeather(curWeather()); } if (AREA.glow && isNight()) drawLagoonGlow(...lastCam); drawFlash(); drawAreaBanner(); }
    flushLayer();
    if (teamView && !card) { drawTeam(); flushLayer(); }
    if (pcView && !card) { drawPC(); flushLayer(); }
    if (menu) { drawMenu(menu); flushLayer(); }
    if (card) { drawCard(card); flushLayer(); }
    if (indexView) { drawIndex(); flushLayer(); }
    if (scopeView) { drawScope(); flushLayer(); }
    if (tcView) { drawTC(); flushLayer(); }
  }
  if (dialog) drawDialog();
  flushLayer();
  if (fade > 0) { sc.fillStyle = `rgba(0,0,0,${fade})`; sc.fillRect(0, 0, scr.width, scr.height); }
  prev = Object.assign({}, keys);
  requestAnimationFrame(loop);
}

function flushLayer() {
  sc.imageSmoothingEnabled = false;
  sc.drawImage(buf, 0, 0, VW * S, VH * S);
  for (const t of texts) {
    sc.font = `bold ${t.size * S}px ${FONT}`; sc.textBaseline = 'alphabetic';
    sc.textAlign = t.center ? 'center' : t.right ? 'right' : 'left';
    if (t.outline) { sc.lineWidth = S * 1.6; sc.strokeStyle = t.outline; sc.lineJoin = 'round'; sc.strokeText(t.str, t.x * S, t.y * S); }
    sc.fillStyle = t.col; sc.fillText(t.str, t.x * S, t.y * S);
  }
  texts = []; g.clearRect(0, 0, VW, VH);
}

// ---------- layout ----------
function resize() {
  const dpr = window.devicePixelRatio || 1;
  const wrapEl = document.getElementById('screenwrap');
  const r = wrapEl.getBoundingClientRect();
  S = Math.max(1, Math.floor(Math.min(r.width * dpr / VW, r.height * dpr / VH)));
  // allow non-integer scale when integer leaves lots of empty space
  const fit = Math.min(r.width * dpr / VW, r.height * dpr / VH);
  if (fit - S > .5 && fit > 2) S = fit;
  scr.width = Math.round(VW * S); scr.height = Math.round(VH * S);
  scr.style.width = (scr.width / dpr) + 'px'; scr.style.height = (scr.height / dpr) + 'px';
}
addEventListener('resize', resize);
resize();
// Android back button hook (called from native wrapper)
window.gameBack = function () {
  if (scene === 'title' && !dialog) return 'exit';
  keys.b = 1; setTimeout(() => keys.b = 0, 80); return 'ok';
};
// start once every script (monsters.js too) has run
addEventListener('DOMContentLoaded', () => { atlasImg.onload = () => { initArt(); requestAnimationFrame(loop); }; atlasImg.src = ATLAS_SRC; });
