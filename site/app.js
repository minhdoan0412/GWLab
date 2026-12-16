/* Gameweek Lab front end. Plain JavaScript, no build step. */
(() => {
'use strict';
const C = window.GWL_CONFIG || {};
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f1 = v => (v == null || isNaN(v)) ? '–' : Number(v).toFixed(1);
const money = v => '£' + Number(v).toFixed(1) + 'm';
const big = v => v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'K' : String(v);
const store = {
  get(k, d) { try { const v = localStorage.getItem('gwl.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('gwl.' + k, JSON.stringify(v)); } catch {} },
};

/* ---------- data ---------- */
let D, T = new Map(), byId = new Map(), FXT = new Map(), HZ = [], NEXT = 1;
async function getJSON(name) {
  const r = await fetch('data/' + name + '.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(name + ' ' + r.status);
  return r.json();
}
async function load() {
  const [meta, teams, players, fixtures, news, prices] = await Promise.all(
    ['meta', 'teams', 'players', 'fixtures', 'news', 'prices'].map(getJSON));
  D = { meta, teams, players, fixtures, news, prices };
  teams.forEach(t => T.set(t.id, t));
  players.forEach(p => byId.set(p.id, p));
  HZ = meta.horizon; NEXT = meta.next_gw;
  teams.forEach(t => FXT.set(t.id, []));
  fixtures.filter(f => !f.fin && HZ.includes(f.gw)).forEach(f => {
    FXT.get(f.h).push({ gw: f.gw, opp: f.a, home: true, d: f.hd, fid: f.id, ko: f.ko });
    FXT.get(f.a).push({ gw: f.gw, opp: f.h, home: false, d: f.ad, fid: f.id, ko: f.ko });
  });
}
const short = id => T.get(id)?.short || '?';
/* fixtures for a team in one gameweek (blank = [], double = 2) */
const gwFx = (team, gw) => (FXT.get(team) || []).filter(x => x.gw === gw);
const fxLabel = x => `${short(x.opp)} (${x.home ? 'H' : 'A'})`;
const avgD = (team, n) => { const a = HZ.slice(0, n).flatMap(g => gwFx(team, g).map(x => x.d || 3)); return a.length ? a.reduce((s, v) => s + v, 0) / a.length : 5; };

/* ---------- kits (club colours, plain shirts) ---------- */
const KIT = {ARS:['#db0007','#fff'],AVL:['#670e36','#95bfe5'],BOU:['#da291c','#111',1],BRE:['#e30613','#fff',1],BHA:['#0057b8','#fff',1],BUR:['#6c1d45','#99d6ea'],CHE:['#034694','#034694'],COV:['#59cbe8','#fff'],CRY:['#1b458f','#c4122e',1],EVE:['#003399','#003399'],FUL:['#fff','#111'],HUL:['#f5a12d','#111',1],IPS:['#0044a9','#fff'],LEE:['#fff','#ffcd00'],LEI:['#003090','#fdbe11'],LIV:['#c8102e','#c8102e'],MCI:['#6cabdd','#6cabdd'],MUN:['#da291c','#da291c'],NEW:['#111','#fff',1],NFO:['#dd0000','#fff'],SHU:['#ee2737','#fff',1],SOU:['#d71920','#fff',1],SUN:['#eb172b','#fff',1],TOT:['#fff','#132257'],WHU:['#7a263a','#1bb1e7'],WOL:['#fdb913','#231f20']};
let kitN = 0;
function shirt(team, gk) {
  const k = gk ? ['#d4ff3a', '#1c2a10'] : (KIT[short(team)] || ['#8a9a93', '#5d6d66']);
  const id = 'k' + (kitN++), body = 'M18 4 L24 2 Q30 7 36 2 L42 4 L46 22 L46 54 L14 54 L14 22 Z';
  const st = 'stroke="rgba(0,0,0,.3)" stroke-width="1"';
  const stripes = !gk && k[2] ? `<g clip-path="url(#${id})">${[16, 24, 32, 40].map(x => `<rect x="${x}" width="4" height="56" fill="${k[1]}"/>`).join('')}</g>` : '';
  return `<svg viewBox="0 0 60 56" aria-hidden="true"><defs><clipPath id="${id}"><path d="${body}"/></clipPath></defs><path d="M18 4 L2 14 L8 26 L14 22 Z M42 4 L58 14 L52 26 L46 22 Z" fill="${k[1]}" ${st}/><path d="${body}" fill="${k[0]}" ${st}/>${stripes}<path d="M24 2 Q30 7 36 2" fill="none" stroke="${k[0] === k[1] ? '#fff' : k[1]}" stroke-width="2"/></svg>`;
}
const RATE = { buy: 'Buy', consider: 'Consider', avoid: 'Avoid' };
const rateChip = p => `<span class="chip r-${p.rate}">${RATE[p.rate]}</span>`;
const flagOf = p => p.status !== 'a' ? `<span class="flag ${p.status}" title="${esc(p.news)}">${p.status === 'd' ? '!' : '×'}</span>` : '';

/* ---------- toast & modal ---------- */
let toastT;
function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : ''); clearTimeout(toastT); toastT = setTimeout(() => t.className = 'toast', 2600); }
let lastFocus;
function openModal(html) { lastFocus = document.activeElement; $('#mBody').innerHTML = html; $('#modal').hidden = false; $('#mClose').focus(); }
function closeModal() { $('#modal').hidden = true; lastFocus?.focus?.(); }
$('#mClose').onclick = closeModal;
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });

/* ---------- team state ---------- */
const POS = ['GK', 'DEF', 'MID', 'FWD'], QUOTA = { GK: 2, DEF: 5, MID: 5, FWD: 3 };
let S, hist = [];
function validXI(xi) {
  const c = { GK: 0, DEF: 0, MID: 0, FWD: 0 }; xi.forEach(i => c[byId.get(i).pos]++);
  return xi.length === 11 && c.GK === 1 && c.DEF >= 3 && c.MID >= 2 && c.FWD >= 1;
}
function bestXI(squad, key = 'xp1') {
  const ps = squad.map(i => byId.get(i)).sort((a, b) => b[key] - a[key]);
  const xi = [], need = { GK: 1, DEF: 3, MID: 2, FWD: 1 };
  ps.forEach(p => { if (need[p.pos] > 0) { xi.push(p.id); need[p.pos]--; } });
  ps.filter(p => p.pos !== 'GK' && !xi.includes(p.id)).slice(0, 11 - xi.length).forEach(p => xi.push(p.id));
  return xi;
}
function autoSquad() {
  const budget = C.budget || 100, squad = [], club = {}, left = { ...QUOTA };
  let spent = 0;
  const starters = D.players.filter(p => p.p60 >= 0.5);
  const cheapest = pos => Math.min(...(starters.some(p => p.pos === pos) ? starters : D.players).filter(p => p.pos === pos).map(p => p.price));
  const pool = D.players.filter(p => p.status === 'a' && p.min > 0).sort((a, b) => b.xp5 - a.xp5);
  for (const p of pool) {
    if (!left[p.pos] || (club[p.team] || 0) >= 3) continue;
    const reserve = POS.reduce((s, q) => s + (left[q] - (q === p.pos ? 1 : 0)) * cheapest(q), 0);
    if (spent + p.price + reserve > budget + 1e-9) continue;
    squad.push(p.id); left[p.pos]--; club[p.team] = (club[p.team] || 0) + 1; spent += p.price;
    if (squad.length === 15) break;
  }
  for (const q of POS) while (left[q] > 0) { // fill the last places with the best player the money allows
    const reserve = POS.reduce((s, r) => s + (left[r] - (r === q ? 1 : 0)) * cheapest(r), 0);
    const ok = D.players.filter(x => x.pos === q && !squad.includes(x.id) && (club[x.team] || 0) < 3);
    const p = ok.filter(x => spent + x.price + reserve <= budget + 1e-9).sort((a, b) => b.xp5 - a.xp5)[0] || ok.sort((a, b) => a.price - b.price)[0];
    squad.push(p.id); left[q]--; club[p.team] = (club[p.team] || 0) + 1; spent += p.price;
  }
  const xi = bestXI(squad);
  const cap = [...xi].sort((a, b) => byId.get(b).xp1 - byId.get(a).xp1);
  return { squad, xi, cap: cap[0], vc: cap[1], bank: Math.round((budget - spent) * 10) / 10, ft: 1, base: [...squad], bb: false, gw: NEXT, name: '' };
}
function cleanTeam(o) {
  if (!o || !Array.isArray(o.squad) || o.squad.length !== 15 || !o.squad.every(i => byId.has(i))) return null;
  const xi = (o.xi || []).filter(i => o.squad.includes(i));
  if (!validXI(xi)) return null;
  return { squad: o.squad, xi, cap: xi.includes(o.cap) ? o.cap : xi[0], vc: xi.includes(o.vc) ? o.vc : xi[1], bank: +o.bank || 0, ft: Math.max(0, Math.min(5, +o.ft || 0)),
    base: Array.isArray(o.base) && o.base.every(i => byId.has(i)) ? o.base : o.squad, bb: !!o.bb, gw: o.gw || NEXT, name: o.name || '' };
}
const saveTeam = () => store.set('team', S);
function snap() { hist.push(JSON.stringify(S)); if (hist.length > 50) hist.shift(); }
const clubCount = (team, except) => S.squad.filter(i => i !== except && byId.get(i).team === team).length;
const benchOf = () => S.squad.filter(i => !S.xi.includes(i)).sort((a, b) => (byId.get(a).pos === 'GK' ? -1 : 0) - (byId.get(b).pos === 'GK' ? -1 : 0));
function teamPts(key) {
  const v = i => key === 'xp1' ? byId.get(i).xp1 : byId.get(i).xp5;
  let t = S.xi.reduce((s, i) => s + v(i), 0) + (S.cap ? v(S.cap) : 0);
  if (S.bb && key === 'xp1') t += benchOf().reduce((s, i) => s + v(i), 0);
  return t;
}
const transfersMade = () => S.squad.filter(i => !S.base.includes(i)).length;
const hitCost = () => Math.max(0, transfersMade() - S.ft) * 4;

/* ---------- view: team ---------- */
const V = { show: store.get('show', 'f1'), sel: null, swap: false, out: null, q: '', sort: 'xp5', club: '', afford: true };
function plCard(id) {
  const p = byId.get(id), cls = ['pl'];
  if (V.sel === id) cls.push('sel');
  if (V.swap && V.sel && id !== V.sel) cls.push(canSwap(V.sel, id) ? 'tgt' : 'dim');
  if (!S.base.includes(id)) cls.push('new');
  let foot;
  const s = V.show;
  if (s === 'price') foot = `<div class="fx pr">${money(p.price)}</div>`;
  else if (s === 'p1') foot = `<div class="fx ai">${f1(p.xp1)} pts</div>`;
  else if (s === 'p5') foot = `<div class="fx ai">${f1(p.xp5)} pts</div>`;
  else {
    const n = +s.slice(1);
    foot = HZ.slice(0, n).map(g => { const xs = gwFx(p.team, g); return xs.length ? `<div class="fx d${xs[0].d || 3}">${esc(xs.map(fxLabel).join(' + '))}</div>` : '<div class="fx d3">Blank</div>'; }).join('');
  }
  const bd = S.cap === id ? '<span class="bd">C</span>' : S.vc === id ? '<span class="bd v">V</span>' : '';
  return `<button class="${cls.join(' ')}" data-pl="${id}" aria-label="${esc(p.web)}, ${p.pos}">${bd}${flagOf(p)}${shirt(p.team, p.pos === 'GK')}<span class="nm">${esc(p.web)}</span><span class="ft">${foot}</span></button>`;
}
function canSwap(a, b) {
  if (S.xi.includes(a) === S.xi.includes(b)) return false;
  return validXI(S.xi.map(i => i === a ? b : i === b ? a : i));
}
function renderTeam() {
  const app = $('#app');
  const canImport = !!(C.proxyUrl || '').trim();
  app.innerHTML = `
  <div class="head"><div><h1>${S.name ? esc(S.name) : 'My team'}</h1><p>Click a player to see every stat, transfer him out, captain him or swap him with the bench.</p></div>
    <div class="loadbar"><input id="fplId" type="text" inputmode="numeric" placeholder="Your FPL team ID" aria-label="Your FPL team ID" ${canImport ? '' : 'disabled'}><button class="btn dark" id="importBtn" ${canImport ? '' : 'disabled title="Team import is not switched on for this site yet"'}>Load my team</button><button class="btn" id="newBtn">Start from best squad</button></div></div>
  <div class="kpis">
    <div class="kpi"><small>Bank</small><b>£<input id="bank" type="number" step="0.1" inputmode="decimal" aria-label="Bank in £m"></b></div>
    <div class="kpi"><small>Squad value</small><b id="kVal"></b></div>
    <div class="kpi" id="kTr"><small>Transfers · free <input id="ft" type="number" min="0" max="5" aria-label="Free transfers" style="width:1.8em;font-size:15px"></small><b id="kTrv"></b></div>
    <div class="kpi hot"><small>Predicted GW${NEXT}</small><b id="kP1"></b></div>
    <div class="kpi"><small>Predicted next 5 GWs</small><b id="kP5"></b></div>
  </div>
  <div class="teamgrid"><section aria-label="Pitch">
    <div class="toolbar">
      <div class="seg" id="segFx" role="group" aria-label="Show fixtures">${[['f1','Next 1'],['f3','Next 3'],['f5','Next 5'],['price','Price']].map(([k,l]) => `<button data-s="${k}" aria-pressed="${V.show===k}">${l}</button>`).join('')}</div>
      <div class="seg ai" id="segAi" role="group" aria-label="Show predicted points">${[['p1','Predict next GW'],['p5','Predict next 5']].map(([k,l]) => `<button data-s="${k}" aria-pressed="${V.show===k}">${l}</button>`).join('')}</div>
    </div>
    <div class="toolbar"><button class="btn" id="bestBtn">Pick best XI</button><button class="btn" id="bbBtn">Bench Boost</button><span class="sp"></span><button class="btn" id="undoBtn">Undo</button><button class="btn" id="resetBtn">Reset transfers</button></div>
    <div class="pitch" id="pitch"></div>
    <div class="bench"><h3>Substitutes</h3><div class="line" id="bench"></div></div>
    <div class="legend">Difficulty <i class="d1">1</i><i class="d2">2</i><i class="d3">3</i><i class="d4">4</i><i class="d5">5</i> · blue underline = new this week · <span class="flag d" style="position:static;display:inline-block">!</span> doubt · <span class="flag i" style="position:static;display:inline-block">×</span> out</div>
  </section>
  <aside class="card" aria-label="Transfers"><div id="trHead"></div>
    <div class="filters"><input id="tq" type="search" placeholder="Search player" aria-label="Search player">
      <select id="tclub" aria-label="Club"><option value="">All clubs</option>${D.teams.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select>
      <select id="tsort" aria-label="Sort"><option value="xp5">Predicted next 5</option><option value="xp1">Predicted next GW</option><option value="form">Form</option><option value="tp">Total points</option><option value="price">Price</option><option value="sel">Ownership</option><option value="fdr">Easiest fixtures</option></select>
      <label class="lbl" style="display:flex;gap:6px;align-items:center;flex:0 1 auto"><input type="checkbox" id="tafford" ${V.afford ? 'checked' : ''}> Affordable only</label></div>
    <div class="tlist" id="tlist"></div></aside></div>`;
  $('#tq').value = V.q; $('#tclub').value = V.club; $('#tsort').value = V.sort;
  bindTeam(); drawTeam();
  const pt = $('#pitch'); pt.classList.add('intro'); $('#bench').parentElement.classList.add('intro'); setTimeout(() => { pt.classList.remove('intro'); $('#bench')?.parentElement.classList.remove('intro'); }, 700);
}
function drawTeam() {
  $('#pitch').innerHTML = POS.map(pos => `<div class="line">${S.xi.filter(i => byId.get(i).pos === pos).map(plCard).join('')}</div>`).join('');
  $('#bench').innerHTML = benchOf().map(plCard).join('');
  const val = S.squad.reduce((s, i) => s + byId.get(i).price, 0) + S.bank;
  if (document.activeElement?.id !== 'bank') $('#bank').value = S.bank.toFixed(1);
  if (document.activeElement?.id !== 'ft') $('#ft').value = S.ft;
  $('#bank').style.color = S.bank < 0 ? 'var(--avoid)' : '';
  $('#kVal').textContent = money(val);
  const hit = hitCost();
  $('#kTrv').textContent = transfersMade() + (hit ? ` (−${hit})` : '');
  $('#kTr').classList.toggle('warn', hit > 0);
  $('#kP1').textContent = f1(teamPts('xp1') - hit);
  $('#kP5').textContent = f1(teamPts('xp5') - hit);
  $('#bbBtn').classList.toggle('on', S.bb); $('#bbBtn').setAttribute('aria-pressed', S.bb);
  $('#undoBtn').disabled = !hist.length;
  drawTransfers();
}
function affordable(p) { if (!V.out) return true; return S.bank + byId.get(V.out).price - p.price >= -1e-9; }
function drawTransfers() {
  const out = V.out ? byId.get(V.out) : null;
  const n = 5;
  const key = { xp5: p => -p.xp5, xp1: p => -p.xp1, form: p => -p.form, tp: p => -p.tp, price: p => -p.price, sel: p => -p.sel, fdr: p => avgD(p.team, n) }[V.sort];
  const row = (p, extra) => {
    const blocked = out && (S.squad.includes(p.id) || !affordable(p) || clubCount(p.team, out.id) >= 3);
    const mini = HZ.slice(0, n).map(g => { const x = gwFx(p.team, g)[0]; return x ? `<span class="d${x.d || 3}">${esc(short(x.opp))}${x.home ? '' : ' a'}</span>` : '<span class="d3">–</span>'; }).join('');
    return `<button class="prow${blocked ? ' no' : ''}" data-pick="${p.id}">${shirt(p.team, p.pos === 'GK')}<span><span class="n">${esc(p.web)} ${rateChip(p)}</span><span class="m">${esc(short(p.team))} · ${p.pos} · ${f1(p.sel)}% · form ${f1(p.form)}${S.squad.includes(p.id) ? ' · in your squad' : ''}${extra || ''}</span><span class="mini">${mini}</span></span><span class="r"><b>${f1(p.xp5)}</b> pts<br>${money(p.price)}</span></button>`;
  };
  if (out) {
    $('#trHead').innerHTML = `<h3 style="margin-bottom:6px">Replace ${esc(out.web)}</h3><p class="lbl" style="margin:0 0 10px">Budget for a ${out.pos}: <b>${money(S.bank + out.price)}</b> · <button class="btn" data-a="cancel" style="min-height:32px;padding:4px 12px">Cancel</button></p>`;
  } else {
    // suggested transfers: biggest predicted gain over 5 GWs for one move
    const sug = [];
    S.squad.forEach(i => {
      const o = byId.get(i);
      const best = D.players.filter(p => p.pos === o.pos && !S.squad.includes(p.id) && S.bank + o.price - p.price >= 0 && clubCount(p.team, o.id) < 3).sort((a, b) => b.xp5 - a.xp5)[0];
      if (best && best.xp5 - o.xp5 > 1) sug.push([o, best, best.xp5 - o.xp5]);
    });
    sug.sort((a, b) => b[2] - a[2]);
    $('#trHead').innerHTML = `<h3 style="margin-bottom:6px">Transfers</h3><p class="lbl" style="margin:0 0 8px">Pick a player on the pitch and press Transfer out, or try a suggestion.</p>` +
      (sug.length ? `<div style="margin-bottom:12px">${sug.slice(0, 4).map(([o, b, g]) => `<button class="prow" data-sug="${o.id}:${b.id}">${shirt(b.team, b.pos === 'GK')}<span><span class="n">${esc(o.web)} → ${esc(b.web)}</span><span class="m">${money(o.price)} → ${money(b.price)}</span></span><span class="r"><b class="up">+${f1(g)}</b><br>pts, 5 GWs</span></button>`).join('')}</div>` : '');
  }
  const q = V.q.trim().toLowerCase();
  const L = D.players.filter(p => (!out || p.pos === out.pos) && (!V.club || p.team === +V.club) && (!q || (p.web + ' ' + p.name).toLowerCase().includes(q)) && (!V.afford || !out || affordable(p))).sort((a, b) => key(a) - key(b)).slice(0, 80);
  $('#tlist').innerHTML = L.map(p => row(p)).join('') || '<p class="empty">No players match.</p>';
}
function doTransfer(outId, inId) {
  const o = byId.get(outId), p = byId.get(inId);
  if (S.squad.includes(inId)) return toast(`${p.web} is already in your squad`, 1);
  if (o.pos !== p.pos) return toast('Pick a player in the same position', 1);
  if (S.bank + o.price - p.price < -1e-9) return toast(`You need ${money(p.price - S.bank - o.price)} more`, 1);
  if (clubCount(p.team, o.id) >= 3) return toast(`You already have 3 ${short(p.team)} players`, 1);
  snap();
  S.squad = S.squad.map(i => i === outId ? inId : i); S.xi = S.xi.map(i => i === outId ? inId : i);
  if (S.cap === outId) S.cap = inId; if (S.vc === outId) S.vc = inId;
  S.bank = Math.round((S.bank + o.price - p.price) * 10) / 10;
  V.out = null; V.sel = null; saveTeam(); drawTeam(); toast(`${o.web} out, ${p.web} in`);
}
function bindTeam() {
  const seg = e => { const b = e.target.closest('button[data-s]'); if (!b) return; V.show = b.dataset.s; store.set('show', V.show); document.querySelectorAll('#segFx button,#segAi button').forEach(x => x.setAttribute('aria-pressed', x.dataset.s === V.show)); drawTeam(); };
  $('#segFx').onclick = seg; $('#segAi').onclick = seg;
  $('#bank').onchange = e => { const v = parseFloat(e.target.value); if (!isNaN(v)) { S.bank = Math.round(v * 10) / 10; saveTeam(); drawTeam(); } };
  $('#ft').onchange = e => { const v = parseInt(e.target.value); if (!isNaN(v)) { S.ft = Math.max(0, Math.min(5, v)); saveTeam(); drawTeam(); } };
  $('#bbBtn').onclick = () => { S.bb = !S.bb; saveTeam(); drawTeam(); };
  $('#bestBtn').onclick = () => { snap(); S.xi = bestXI(S.squad); const c = [...S.xi].sort((a, b) => byId.get(b).xp1 - byId.get(a).xp1); S.cap = c[0]; S.vc = c[1]; saveTeam(); drawTeam(); toast('Best XI and captain picked for GW' + NEXT); };
  $('#undoBtn').onclick = () => { const h = hist.pop(); if (h) { S = JSON.parse(h); V.out = null; V.swap = false; saveTeam(); drawTeam(); toast('Undone'); } };
  $('#resetBtn').onclick = () => {
    const ins = S.squad.filter(i => !S.base.includes(i)); if (!ins.length) return toast('No transfers to reset');
    snap(); const outs = S.base.filter(i => !S.squad.includes(i));
    ins.forEach(i => { const p = byId.get(i), b = outs.find(o => byId.get(o).pos === p.pos); outs.splice(outs.indexOf(b), 1);
      S.bank = Math.round((S.bank + p.price - byId.get(b).price) * 10) / 10; S.squad = S.squad.map(x => x === i ? b : x); S.xi = S.xi.map(x => x === i ? b : x); if (S.cap === i) S.cap = b; if (S.vc === i) S.vc = b; });
    V.out = null; saveTeam(); drawTeam(); toast('Transfers reset');
  };
  $('#newBtn').onclick = () => { snap(); S = autoSquad(); saveTeam(); renderTeam(); toast('Built the best £' + (C.budget || 100) + 'm squad from our predictions'); };
  $('#importBtn').onclick = importTeam;
  $('#tq').oninput = e => { V.q = e.target.value; drawTransfers(); };
  $('#tclub').onchange = e => { V.club = e.target.value; drawTransfers(); };
  $('#tsort').onchange = e => { V.sort = e.target.value; drawTransfers(); };
  $('#tafford').onchange = e => { V.afford = e.target.checked; drawTransfers(); };
}
async function importTeam() {
  const id = $('#fplId').value.trim();
  if (!/^\d{1,9}$/.test(id)) return toast('Enter the number from your FPL points page URL', 1);
  const base = C.proxyUrl.replace(/\/$/, ''), gw = Math.max(1, NEXT - 1);
  try {
    $('#importBtn').disabled = true;
    const [entry, picks] = await Promise.all([fetch(`${base}/api/entry/${id}/`).then(r => r.ok ? r.json() : Promise.reject(r.status)), fetch(`${base}/api/entry/${id}/event/${gw}/picks/`).then(r => r.ok ? r.json() : Promise.reject(r.status))]);
    const squad = picks.picks.map(x => x.element).filter(i => byId.has(i));
    if (squad.length !== 15) throw new Error('squad');
    const xi = picks.picks.filter(x => x.position <= 11).map(x => x.element);
    snap();
    S = cleanTeam({ squad, xi, cap: picks.picks.find(x => x.is_captain)?.element, vc: picks.picks.find(x => x.is_vice_captain)?.element, bank: (picks.entry_history?.bank ?? 0) / 10, ft: 1, base: squad, gw: NEXT, name: entry.name || '' }) || S;
    saveTeam(); renderTeam(); toast('Loaded ' + (entry.name || 'your team'));
  } catch (e) { toast('Could not load that team. Check the ID and try again.', 1); }
  finally { const b = $('#importBtn'); if (b) b.disabled = false; }
}
function onPitchClick(id) {
  if (V.swap && V.sel && id !== V.sel) {
    if (!canSwap(V.sel, id)) return toast('That would break the formation: 1 GK, 3+ DEF, 2+ MID, 1+ FWD', 1);
    snap(); const a = V.sel; S.xi = S.xi.map(i => i === a ? id : i === id ? a : i);
    if (!S.xi.includes(S.cap)) S.cap = S.xi.includes(a) ? a : id;
    if (!S.xi.includes(S.vc) || S.vc === S.cap) S.vc = S.xi.find(i => i !== S.cap);
    V.swap = false; V.sel = null; saveTeam(); drawTeam(); return toast('Swapped');
  }
  V.swap = false; V.sel = id; drawTeam(); openPlayer(id, true);
}

/* ---------- player modal ---------- */
const COLS = [
  ['price','Price','Overview',money],['sel','Selected by %','Overview',v => f1(v) + '%'],['form','Form','Overview',f1],['tp','Total points','Overview'],['gwp','Gameweek points','Overview'],['ppg','Points per match','Overview',f1],['min','Minutes','Overview'],['starts','Starts','Overview'],
  ['xp1','Predicted next GW','Predictions',f1],['xp5','Predicted next 5','Predictions',f1],['rate','Verdict','Predictions'],
  ['g','Goals','Attack'],['a','Assists','Attack'],['pm','Penalties missed','Attack'],
  ['xg','xG','Expected',v => v.toFixed(2)],['xa','xA','Expected',v => v.toFixed(2)],['xgi','xGI','Expected',v => v.toFixed(2)],['xgc','xGC','Expected',v => v.toFixed(2)],
  ['cs','Clean sheets','Defence'],['gc','Goals conceded','Defence'],['og','Own goals','Defence'],['ps','Penalties saved','Defence'],['sv','Saves','Defence'],['tkl','Tackles','Defence'],['cbi','Clearances, blocks, interceptions','Defence'],['rec','Recoveries','Defence'],['dc','Defensive contributions','Defence'],
  ['yc','Yellow cards','Discipline'],['rc','Red cards','Discipline'],
  ['bon','Bonus','Bonus & ICT'],['bps','Bonus Points System','Bonus & ICT'],['inf','Influence','Bonus & ICT',f1],['cre','Creativity','Bonus & ICT',f1],['thr','Threat','Bonus & ICT',f1],['ict','ICT index','Bonus & ICT',f1],['dt','Times in Dream Team','Bonus & ICT'],
  ['vf','Value (form)','Value',f1],['vs','Value (season)','Value',f1],
  ['tin','Transfers in','Transfers & price',big],['tout','Transfers out','Transfers & price',big],['tin_gw','Transfers in (GW)','Transfers & price',big],['tout_gw','Transfers out (GW)','Transfers & price',big],['cc_start','Price change (season)','Transfers & price',v => (v > 0 ? '+' : '') + v.toFixed(1)],['cc_gw','Price change (GW)','Transfers & price',v => (v > 0 ? '+' : '') + v.toFixed(1)],
];
const PER90 = new Set(['g','a','xg','xa','xgi','xgc','sv','tkl','cbi','rec','dc','bon','bps','cs','gc','tp']);
const colDef = new Map(COLS.map(c => [c[0], c]));
const fmt = (k, v) => k === 'rate' ? '' : (colDef.get(k)?.[3] || (x => x))(v);
function spark(hist) {
  if (!hist || hist.length < 2) return '<p class="empty">No price change recorded yet. The history fills in as the site updates each day.</p>';
  const W = 600, H = 110, pad = 26, xs = hist.map(h => Date.parse(h[0])), ys = hist.map(h => h[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs, x0 + 1), y0 = Math.min(...ys) - .1, y1 = Math.max(...ys) + .1;
  const X = t => pad + (t - x0) / (x1 - x0) * (W - pad * 2), Y = v => H - 18 - (v - y0) / (y1 - y0) * (H - 34);
  let d = ''; hist.forEach((h, i) => { const x = X(xs[i]), y = Y(h[1]); d += i ? `H${x}V${y}` : `M${x} ${y}`; });
  d += `H${W - pad}`;
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Price history"><path d="${d}" fill="none" stroke="var(--acc)" stroke-width="3"/>${hist.map((h, i) => `<circle cx="${X(xs[i])}" cy="${Y(h[1])}" r="4" fill="var(--acc)"/><text x="${X(xs[i])}" y="${Y(h[1]) - 8}" font-size="12" text-anchor="middle" fill="currentColor">£${h[1].toFixed(1)}</text>`).join('')}<text x="${pad}" y="${H - 2}" font-size="11" fill="var(--mute)">${esc(hist[0][0])}</text><text x="${W - pad}" y="${H - 2}" font-size="11" fill="var(--mute)" text-anchor="end">today</text></svg>`;
}
function openPlayer(id, inTeam) {
  const p = byId.get(id), t = T.get(p.team);
  const mine = S && S.squad.includes(id), inXI = mine && S.xi.includes(id);
  const strip = HZ.map(g => { const xs = gwFx(p.team, g); const d = xs[0]?.d || 3; return `<div class="d${xs.length ? d : 3}"><small>GW${g}</small>${xs.length ? esc(xs.map(fxLabel).join(' + ')) : 'Blank'}<em>${f1(p.xp[g])} pts</em></div>`; }).join('');
  const groups = [...new Set(COLS.map(c => c[2]))].filter(g => g !== 'Predictions');
  const stats = groups.map(g => `<div class="sec">${g}</div><div class="sg">${COLS.filter(c => c[2] === g).map(c => `<div><small>${c[1]}</small><b>${fmt(c[0], p[c[0]])}</b></div>`).join('')}</div>`).join('');
  let acts = '';
  if (mine && S) {
    acts = `<div class="acts"><button class="btn pri" data-a="out" data-id="${id}">Transfer out</button>` +
      `<button class="btn" data-a="swap" data-id="${id}">${inXI ? 'Move to bench' : 'Bring into XI'}</button>` +
      (inXI && S.cap !== id ? `<button class="btn" data-a="cap" data-id="${id}">Make captain</button>` : '') +
      (inXI && S.vc !== id && S.cap !== id ? `<button class="btn" data-a="vc" data-id="${id}">Make vice-captain</button>` : '') + '</div>';
  } else if (S && V.out && byId.get(V.out).pos === p.pos) {
    acts = `<div class="acts"><button class="btn pri" data-a="in" data-id="${id}">Bring in for ${esc(byId.get(V.out).web)}</button></div>`;
  }
  const nw = p.news ? `<p class="news ${['i', 's', 'u', 'n'].includes(p.status) ? 'bad' : ''}">${esc(p.news)}</p>` : '';
  openModal(`<div class="ph">${shirt(p.team, p.pos === 'GK')}<div><h2 id="mTitle">${esc(p.web)}</h2><p>${esc(p.name)} · ${esc(t?.name)} · ${p.pos} · ${money(p.price)} ${rateChip(p)}</p></div></div>${nw}
    <div class="sg"><div><small>Predicted GW${NEXT}</small><b>${f1(p.xp1)}</b></div><div><small>Predicted next 5</small><b>${f1(p.xp5)}</b></div><div><small>Chance to start, 60+ min</small><b>${Math.round(p.p60 * 100)}%</b></div><div><small>Total points</small><b>${p.tp}</b></div><div><small>Form</small><b>${f1(p.form)}</b></div><div><small>Selected by</small><b>${f1(p.sel)}%</b></div></div>
    <div class="sec">Fixtures and predicted points</div><div class="strip">${strip}</div>${acts}
    ${stats}<div class="sec">Price history</div>${spark(D.prices.history[id])}`);
}
document.addEventListener('click', e => {
  const pl = e.target.closest('[data-pl]'); if (pl) return onPitchClick(+pl.dataset.pl);
  const pk = e.target.closest('[data-pick]');
  if (pk) { const id = +pk.dataset.pick; if (V.out && location.hash.slice(1) !== 'players') { doTransfer(V.out, id); return; } return openPlayer(id); }
  const sg = e.target.closest('[data-sug]'); if (sg) { const [o, i] = sg.dataset.sug.split(':').map(Number); return doTransfer(o, i); }
  const op = e.target.closest('[data-open]'); if (op) return openPlayer(+op.dataset.open);
  const a = e.target.closest('[data-a]'); if (!a) return;
  const id = +a.dataset.id, k = a.dataset.a;
  if (k === 'cancel') { V.out = null; drawTeam(); }
  if (k === 'out') { closeModal(); V.out = id; V.sel = id; if (location.hash !== '#team') location.hash = 'team'; else drawTeam(); $('#tq')?.focus(); toast(`Pick a ${byId.get(id).pos} to replace ${byId.get(id).web}`); }
  if (k === 'in') { closeModal(); doTransfer(V.out, id); }
  if (k === 'swap') { closeModal(); V.swap = true; V.sel = id; drawTeam(); toast(`Now click who to swap with ${byId.get(id).web}`); }
  if (k === 'cap') { snap(); if (S.vc === id) S.vc = S.cap; S.cap = id; saveTeam(); closeModal(); drawTeam(); }
  if (k === 'vc') { snap(); S.vc = id; saveTeam(); closeModal(); drawTeam(); }
});

/* ---------- view: players ---------- */
const PV = store.get('pv', { pos: '', team: '', max: '', q: '', avail: false, per90: false, sort: 'xp5', dir: -1, cols: ['price', 'sel', 'form', 'tp', 'gwp', 'xgi', 'xp1', 'xp5', 'rate'] });
PV.page = 0; const CMP = new Set();
const PRESETS = { Overview: ['price','sel','form','tp','gwp','ppg','min','xp1','xp5','rate'], Attack: ['price','min','g','a','xg','xa','xgi','thr','bon','xp5'], Defence: ['price','min','cs','gc','xgc','tkl','cbi','rec','dc','sv','xp5'], 'Bonus & ICT': ['price','bon','bps','inf','cre','thr','ict','dt'], 'Transfers & price': ['price','sel','tin_gw','tout_gw','tin','tout','cc_gw','cc_start'], All: COLS.map(c => c[0]) };
function renderPlayers() {
  $('#app').innerHTML = `<div class="head"><div><h1>Players</h1><p>Every stat from the official game, plus our predicted points. Tick up to four players to compare them.</p></div></div>
  <div class="filters"><input id="pq" type="search" placeholder="Search player" aria-label="Search player">
    <select id="ppos" aria-label="Position"><option value="">All positions</option>${POS.map(p => `<option>${p}</option>`).join('')}</select>
    <select id="pteam" aria-label="Club"><option value="">All clubs</option>${D.teams.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select>
    <input id="pmax" type="number" step="0.5" placeholder="Max price £m" aria-label="Max price">
    <label class="lbl" style="display:flex;gap:6px;align-items:center;flex:0 1 auto"><input type="checkbox" id="pavail"> Available only</label>
    <label class="lbl" style="display:flex;gap:6px;align-items:center;flex:0 1 auto"><input type="checkbox" id="p90"> Per 90 minutes</label></div>
  <div class="toolbar"><span class="lbl">Stat sets</span><div class="seg" id="preset">${Object.keys(PRESETS).map(k => `<button data-p="${esc(k)}" aria-pressed="false">${esc(k)}</button>`).join('')}</div><button class="btn" id="colsBtn">Choose columns</button></div>
  <div class="colpick" id="colpick" hidden>${COLS.map(c => `<label><input type="checkbox" value="${c[0]}" ${PV.cols.includes(c[0]) ? 'checked' : ''}>${esc(c[1])}</label>`).join('')}</div>
  <div class="card scroll" style="padding:0"><table class="stats" id="ptable"></table></div>
  <div class="pager"><button class="btn" id="prev">Previous</button><span id="pinfo" class="lbl"></span><button class="btn" id="next">Next</button></div>
  <div class="cmpbar" id="cmpbar" hidden><span id="cmpn"></span><button class="btn pri" id="cmpGo">Compare</button><button class="btn" id="cmpClr" style="background:none;color:#fff;border-color:rgba(255,255,255,.4)">Clear</button></div>`;
  $('#pq').value = PV.q; $('#ppos').value = PV.pos; $('#pteam').value = PV.team; $('#pmax').value = PV.max; $('#pavail').checked = PV.avail; $('#p90').checked = PV.per90;
  const upd = () => { PV.page = 0; store.set('pv', { ...PV, page: undefined }); drawPlayers(); };
  $('#pq').oninput = e => { PV.q = e.target.value; upd(); };
  $('#ppos').onchange = e => { PV.pos = e.target.value; upd(); };
  $('#pteam').onchange = e => { PV.team = e.target.value; upd(); };
  $('#pmax').oninput = e => { PV.max = e.target.value; upd(); };
  $('#pavail').onchange = e => { PV.avail = e.target.checked; upd(); };
  $('#p90').onchange = e => { PV.per90 = e.target.checked; upd(); };
  $('#colsBtn').onclick = () => { $('#colpick').hidden = !$('#colpick').hidden; };
  $('#colpick').onchange = () => { PV.cols = [...$('#colpick').querySelectorAll('input:checked')].map(i => i.value); upd(); };
  $('#preset').onclick = e => { const b = e.target.closest('button'); if (!b) return; PV.cols = [...PRESETS[b.dataset.p]]; $('#colpick').querySelectorAll('input').forEach(i => i.checked = PV.cols.includes(i.value)); upd(); };
  $('#prev').onclick = () => { PV.page--; drawPlayers(); };
  $('#next').onclick = () => { PV.page++; drawPlayers(); };
  $('#cmpGo').onclick = openCompare;
  $('#cmpClr').onclick = () => { CMP.clear(); drawPlayers(); };
  drawPlayers();
}
const statVal = (p, k) => { const v = p[k]; if (k === 'rate') return { buy: 3, consider: 2, avoid: 1 }[v]; return PV.per90 && PER90.has(k) ? (p.min >= 90 ? v / p.min * 90 : 0) : v; };
function drawPlayers() {
  const q = PV.q.trim().toLowerCase(), mx = parseFloat(PV.max);
  const L = D.players.filter(p => (!PV.pos || p.pos === PV.pos) && (!PV.team || p.team === +PV.team) && (isNaN(mx) || p.price <= mx) && (!PV.avail || p.status === 'a') && (!q || (p.web + ' ' + p.name).toLowerCase().includes(q)))
    .sort((a, b) => (statVal(a, PV.sort) - statVal(b, PV.sort)) * PV.dir || b.tp - a.tp);
  const per = 50, pages = Math.max(1, Math.ceil(L.length / per)); PV.page = Math.max(0, Math.min(PV.page, pages - 1));
  const rows = L.slice(PV.page * per, PV.page * per + per);
  const cols = PV.cols.filter(k => colDef.has(k));
  const cell = (p, k) => k === 'rate' ? rateChip(p) : (PV.per90 && PER90.has(k) ? f1(statVal(p, k)) : fmt(k, p[k]));
  $('#ptable').innerHTML = `<thead><tr><th scope="col" style="width:30px"><span class="sr" style="position:absolute;left:-9999px">Compare</span></th><th scope="col">Player</th>${cols.map(k => `<th data-k="${k}" class="${PV.sort === k ? 'sorted' : ''}" aria-sort="${PV.sort === k ? (PV.dir < 0 ? 'descending' : 'ascending') : 'none'}">${esc(colDef.get(k)[1])}${PV.sort === k ? (PV.dir < 0 ? ' ↓' : ' ↑') : ''}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(p => `<tr><td><input type="checkbox" data-c="${p.id}" ${CMP.has(p.id) ? 'checked' : ''} aria-label="Compare ${esc(p.web)}"></td><td><span class="pn" data-open="${p.id}">${shirt(p.team, p.pos === 'GK')}<span>${esc(p.web)} <span class="st-${p.status}">${p.status !== 'a' ? '●' : ''}</span><br><small class="lbl">${esc(short(p.team))} · ${p.pos}</small></span></span></td>${cols.map(k => `<td>${cell(p, k)}</td>`).join('')}</tr>`).join('')}</tbody>`;
  $('#pinfo').textContent = `${L.length} players · page ${PV.page + 1} of ${pages}`;
  $('#prev').disabled = PV.page === 0; $('#next').disabled = PV.page >= pages - 1;
  $('#ptable thead').onclick = e => { const th = e.target.closest('th[data-k]'); if (!th) return; const k = th.dataset.k; if (PV.sort === k) PV.dir *= -1; else { PV.sort = k; PV.dir = -1; } store.set('pv', { ...PV, page: undefined }); drawPlayers(); };
  $('#ptable tbody').onchange = e => { const c = e.target.closest('[data-c]'); if (!c) return; const id = +c.dataset.c; if (c.checked) { if (CMP.size >= 4) { c.checked = false; return toast('Compare up to 4 players', 1); } CMP.add(id); } else CMP.delete(id); drawCmpBar(); };
  drawCmpBar();
}
function drawCmpBar() { const b = $('#cmpbar'); if (!b) return; b.hidden = CMP.size < 2; $('#cmpn').textContent = `${CMP.size} players ticked: ${[...CMP].map(i => byId.get(i).web).join(', ')}`; }
function openCompare() {
  const ps = [...CMP].map(i => byId.get(i)), col = ['var(--acc)', 'var(--brand2)', 'var(--sky)', 'var(--acc2)'];
  const keys = ['xp1', 'xp5', 'tp', 'form', 'ppg', 'min', 'g', 'a', 'xg', 'xa', 'xgi', 'cs', 'bon', 'bps', 'ict', 'dc', 'sel', 'price'];
  const rows = keys.map(k => { const vals = ps.map(p => statVal(p, k)); const mx = Math.max(...vals, 1e-9);
    return `<div class="row"><span class="lbl">${esc(colDef.get(k)[1])}${PV.per90 && PER90.has(k) ? ' /90' : ''}</span><div class="bars">${ps.map((p, i) => `<div class="bar" style="width:${Math.max(8, vals[i] / mx * 100)}%;background:${col[i]}">${PV.per90 && PER90.has(k) ? f1(vals[i]) : fmt(k, p[k])}</div>`).join('')}</div></div>`; }).join('');
  openModal(`<h2 id="mTitle" style="margin-bottom:10px">Compare players</h2><div class="legend" style="margin:0 0 12px">${ps.map((p, i) => `<span style="display:flex;gap:6px;align-items:center"><i style="background:${col[i]};width:14px;height:14px;padding:0;border-radius:4px"></i><b>${esc(p.web)}</b> ${esc(short(p.team))} ${rateChip(p)}</span>`).join(' ')}</div>
  <div class="sec">Next ${Math.min(5, HZ.length)} fixtures</div><div class="scroll"><table class="tick">${ps.map(p => `<tr><td>${esc(p.web)}</td>${HZ.slice(0, 5).map(g => { const x = gwFx(p.team, g)[0]; return `<td><div class="d${x ? x.d || 3 : 3}">${x ? esc(fxLabel(x)) : 'Blank'}<br>${f1(p.xp[g])}</div></td>`; }).join('')}</tr>`).join('')}</table></div>
  <div class="sec">Stats</div><div class="cmp">${rows}</div>`);
}

/* ---------- view: fixtures ---------- */
let FGW = null, TN = store.get('tn', 3);
const fmtKo = ko => ko ? new Date(ko).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'TBC';
const fmtDay = ko => ko ? new Date(ko).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }) : 'Date to be confirmed';
function outcome(xh, xa) {
  const pois = (k, m) => Math.exp(-m) * m ** k / [1, 1, 2, 6, 24, 120, 720, 5040, 40320][k];
  let h = 0, d = 0, a = 0, best = [0, 0, 0];
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const p = pois(i, xh) * pois(j, xa); if (i > j) h += p; else if (i === j) d += p; else a += p; if (p > best[2]) best = [i, j, p]; }
  return { h, d, a, score: best };
}
function renderFixtures() {
  FGW = FGW && HZ.includes(FGW) ? FGW : HZ[0];
  const fx = D.fixtures.filter(f => f.gw === FGW).sort((a, b) => (a.ko || '').localeCompare(b.ko || ''));
  const days = []; fx.forEach(f => { const d = fmtDay(f.ko); let g = days.find(x => x[0] === d); if (!g) days.push(g = [d, []]); g[1].push(f); });
  const clubs = D.teams.map(t => t.id).sort((a, b) => avgD(a, TN) - avgD(b, TN));
  $('#app').innerHTML = `<div class="head"><div><h1>Fixtures &amp; predictions</h1><p>Kick-off times are in your time zone. Click a match to see each player's predicted points and our verdict.</p></div>
    <div class="seg" id="gwSeg">${HZ.map(g => `<button data-g="${g}" aria-pressed="${g === FGW}">GW${g}</button>`).join('')}</div></div>
  ${days.map(([d, fs]) => `<h2 class="day">${esc(d)}</h2><div class="matches">${fs.map(f => { const o = outcome(f.xh, f.xa); return `<button class="match" data-fx="${f.id}"><span class="tm">${shirt(f.h)}${esc(short(f.h))}</span><span><span class="tme">${f.fin ? 'FT' : fmtKo(f.ko)}</span><br><span class="sc">${f.fin ? `${f.hs} – ${f.as}` : `${o.score[0]} – ${o.score[1]}`}</span><br><small>${f.fin ? 'Final score' : 'Most likely score'}</small></span><span class="tm">${shirt(f.a)}${esc(short(f.a))}</span><span class="hint">Click to see FPL predictions for this game</span></button>`; }).join('')}</div>`).join('') || '<p class="empty">No fixtures in this gameweek.</p>'}
  <div class="head" style="margin-top:32px"><div><h2 style="font-size:26px">Fixture difficulty</h2><p>Clubs sorted by their easiest run over the next ${TN} gameweeks.</p></div><div class="seg" id="tnSeg">${[3, 5, HZ.length].filter((v, i, a) => a.indexOf(v) === i).map(n => `<button data-n="${n}" aria-pressed="${n === TN}">Next ${n}</button>`).join('')}</div></div>
  <div class="card scroll"><table class="tick"><thead><tr><th style="text-align:left">Club</th>${HZ.map(g => `<th>GW${g}</th>`).join('')}<th>Avg</th></tr></thead><tbody>${clubs.map(c => `<tr><td>${esc(T.get(c).name)}</td>${HZ.map((g, i) => { const xs = gwFx(c, g); return `<td><div class="d${xs[0]?.d || 3}" style="${i >= TN ? 'opacity:.35' : ''}">${xs.length ? esc(xs.map(x => short(x.opp) + (x.home ? ' (H)' : ' (A)')).join(' + ')) : 'Blank'}</div></td>`; }).join('')}<td class="num">${avgD(c, TN).toFixed(1)}</td></tr>`).join('')}</tbody></table></div>`;
  $('#gwSeg').onclick = e => { const b = e.target.closest('button'); if (b) { FGW = +b.dataset.g; renderFixtures(); } };
  $('#tnSeg').onclick = e => { const b = e.target.closest('button'); if (b) { TN = +b.dataset.n; store.set('tn', TN); renderFixtures(); } };
  $('#app').onclick = e => { const m = e.target.closest('[data-fx]'); if (m) openMatch(+m.dataset.fx); };
}
function openMatch(fid) {
  const f = D.fixtures.find(x => x.id === fid), o = outcome(f.xh, f.xa);
  const side = (team, cs) => {
    const ps = D.players.filter(p => p.team === team && (p.xpf[fid] ?? 0) > 0.4).sort((a, b) => (b.xpf[fid] || 0) - (a.xpf[fid] || 0)).slice(0, 14);
    const out = D.players.filter(p => p.team === team && p.status !== 'a' && p.news && p.sel > 1);
    return `<div class="card"><h3 style="font-size:20px;margin-bottom:2px">${esc(T.get(team).name)}</h3><p class="lbl" style="margin:0 0 8px">Clean sheet chance ${Math.round(cs * 100)}%</p>
      ${ps.map(p => `<button class="prow" data-open="${p.id}">${shirt(p.team, p.pos === 'GK')}<span><span class="n">${esc(p.web)} ${rateChip(p)}</span><span class="m">${p.pos} · ${money(p.price)} · ${Math.round(p.p60 * 100)}% to play 60+</span></span><span class="r"><b>${f1(p.xpf[fid])}</b><br>pts</span></button>`).join('') || '<p class="empty">No players predicted.</p>'}
      ${out.length ? `<p class="lbl" style="margin:10px 0 0">Missing or doubtful: ${out.map(p => esc(p.web)).join(', ')}</p>` : ''}</div>`;
  };
  openModal(`<div class="mhead"><span>${shirt(f.h)}<br><b>${esc(T.get(f.h).name)}</b></span><span><span class="tme">GW${f.gw} · ${esc(fmtDay(f.ko))} · ${fmtKo(f.ko)}</span><br><span class="sc" id="mTitle">${o.score[0]} – ${o.score[1]}</span><br><span class="tme">Predicted goals ${f.xh.toFixed(1)} – ${f.xa.toFixed(1)}</span></span><span>${shirt(f.a)}<br><b>${esc(T.get(f.a).name)}</b></span></div>
  <div class="probs" aria-hidden="true"><i style="width:${o.h * 100}%;background:var(--brand2)"></i><i style="width:${o.d * 100}%;background:var(--mute)"></i><i style="width:${o.a * 100}%;background:var(--acc)"></i></div>
  <div><span>Home win ${Math.round(o.h * 100)}%</span><span>Draw ${Math.round(o.d * 100)}%</span><span>Away win ${Math.round(o.a * 100)}%</span></div>
  <div class="legend" style="margin:12px 0"><span class="chip r-buy">Buy</span> strong pick for the next 5 GWs <span class="chip r-consider">Consider</span> decent, depends on your team <span class="chip r-avoid">Avoid</span> flagged, unlikely to play or poor value</div>
  <div class="mteams">${side(f.h, f.csh)}${side(f.a, f.csa)}</div>`);
}

/* ---------- view: prices ---------- */
let PRS = null;
function renderPrices() {
  const up = D.players.filter(p => p.cc_gw > 0).sort((a, b) => b.sel - a.sel), down = D.players.filter(p => p.cc_gw < 0).sort((a, b) => b.sel - a.sel);
  const net = D.players.map(p => [p, p.tin_gw - p.tout_gw]);
  const mx = Math.max(...net.map(n => Math.abs(n[1])), 1);
  const inn = [...net].sort((a, b) => b[1] - a[1]).slice(0, 12), outn = [...net].sort((a, b) => a[1] - b[1]).slice(0, 12);
  const season = [...D.players].sort((a, b) => b.cc_start - a.cc_start).slice(0, 10);
  const li = (p, right) => `<button class="prow" data-open="${p.id}">${shirt(p.team, p.pos === 'GK')}<span><span class="n">${esc(p.web)}</span><span class="m">${esc(short(p.team))} · ${p.pos} · ${f1(p.sel)}% owned</span></span><span class="r">${right}</span></button>`;
  const pr = (p, n) => li(p, `<b class="${n > 0 ? 'up' : 'down'}">${n > 0 ? '+' : ''}${big(n)}</b><br>${money(p.price)}<div class="pressure ${n < 0 ? 'neg' : ''}" style="width:90px"><i style="width:${Math.abs(n) / mx * 100}%"></i></div>`);
  $('#app').innerHTML = `<div class="head"><div><h1>Price changes</h1><p>FPL prices change once a day, overnight UK time. This page updates after each change.</p></div></div>
  <div class="kpis"><div class="kpi"><small>Rose since the last update</small><b class="up">${up.length}</b></div><div class="kpi"><small>Fell since the last update</small><b class="down">${down.length}</b></div><div class="kpi"><small>Data updated</small><b style="font-size:18px">${new Date(D.meta.built).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</b></div></div>
  <div class="grid2">
    <div class="card"><h3>Risers this gameweek</h3>${up.map(p => li(p, `<b class="up">+${p.cc_gw.toFixed(1)}</b><br>${money(p.price)}`)).join('') || '<p class="empty">No rises yet this gameweek.</p>'}</div>
    <div class="card"><h3>Fallers this gameweek</h3>${down.map(p => li(p, `<b class="down">${p.cc_gw.toFixed(1)}</b><br>${money(p.price)}`)).join('') || '<p class="empty">No falls yet this gameweek.</p>'}</div>
    <div class="card"><h3>Most bought this gameweek</h3><p class="lbl" style="margin:0 0 4px">Net transfers in. Heavy buying usually comes before a rise.</p>${inn.map(([p, n]) => pr(p, n)).join('')}</div>
    <div class="card"><h3>Most sold this gameweek</h3><p class="lbl" style="margin:0 0 4px">Net transfers out. Heavy selling usually comes before a fall.</p>${outn.map(([p, n]) => pr(p, n)).join('')}</div>
    <div class="card"><h3>Biggest risers this season</h3>${season.map(p => li(p, `<b class="up">+${p.cc_start.toFixed(1)}</b><br>${money(p.price)}`)).join('')}</div>
    <div class="card"><h3>Price history</h3><input id="prq" type="search" placeholder="Search a player" aria-label="Search a player for price history" style="width:100%;margin-bottom:8px"><div id="prList"></div><div id="prChart"><p class="empty">Search for a player to see every price change since the site started tracking.</p></div></div>
  </div>`;
  $('#prq').oninput = e => { const q = e.target.value.trim().toLowerCase(); $('#prList').innerHTML = q.length < 2 ? '' : D.players.filter(p => (p.web + ' ' + p.name).toLowerCase().includes(q)).slice(0, 5).map(p => `<button class="btn" data-ph="${p.id}" style="margin:0 6px 6px 0">${esc(p.web)}</button>`).join(''); };
  $('#prList').onclick = e => { const b = e.target.closest('[data-ph]'); if (!b) return; const p = byId.get(+b.dataset.ph); $('#prChart').innerHTML = `<p class="big">${esc(p.web)} ${money(p.price)}</p>` + spark(D.prices.history[p.id]); };
}

/* ---------- view: news ---------- */
let NMINE = store.get('nmine', false);
function renderNews() {
  const N = D.news, mine = new Set(S ? S.squad : []);
  const keep = x => !NMINE || mine.has(x.id);
  const when = at => at ? ` <small>· ${new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short' })}</small>` : '';
  const item = (x, line) => `<div class="nitem" data-open="${x.id}" role="button" tabindex="0">${shirt(x.team, x.pos === 'GK')}<p>${line}</p></div>`;
  const sec = (title, tone, list, line) => { const L = list.filter(keep); return `<div class="card ncol"><h3>${title} <span class="chip ${tone}">${L.length}</span></h3>${L.map(x => item(x, line(x))).join('') || '<p class="empty">Nobody right now.</p>'}</div>`; };
  const nm = x => `<b>${esc(x.web)}</b> (${esc(short(x.team))})`;
  const br = N.ban_rule || {};
  $('#app').innerHTML = `<div class="head"><div><h1>Team news</h1><p>Straight to the point: who's out, who's a doubt, and who's one card from a ban.</p></div>
    <label class="btn" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="nmine" ${NMINE ? 'checked' : ''}> Only my squad</label></div>
  <div class="grid2">
    ${sec('Ruled out', 'r-avoid', N.injured, x => `${nm(x)} – ${esc(x.news)}${when(x.at)}`)}
    ${sec('Doubtful', 'r-consider', N.doubtful, x => `${nm(x)} – ${x.chance != null ? `<b>${x.chance}% chance of playing.</b> ` : ''}${esc(String(x.news).replace(/\s*-\s*\d+% chance of playing\.?/i, ''))}${when(x.at)}`)}
    ${sec('Suspended', 'r-avoid', N.suspended, x => `${nm(x)} – ${esc(x.news || 'Suspended')}`)}
    ${br.threshold ? sec('One booking from a ban', 'r-consider', N.one_from_ban, x => `${nm(x)} is on ${x.yc} yellow cards. One more before GW${br.until_gw} means a ban.`) : ''}
    <div class="card ncol"><h3>Notes from our team <span class="chip r-buy">${N.notes.length}</span></h3>${N.notes.map(n => `<div class="nitem" style="cursor:default;grid-template-columns:1fr"><p>${n.player_id && byId.has(n.player_id) ? `<b>${esc(byId.get(n.player_id).web)}</b>: ` : ''}${esc(n.text)}${n.date ? ` <small>· ${esc(n.date)}</small>` : ''}</p></div>`).join('') || '<p class="empty">No extra notes this week.</p>'}</div>
  </div>`;
  $('#nmine').onchange = e => { NMINE = e.target.checked; store.set('nmine', NMINE); renderNews(); };
}
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('.nitem[data-open]')) openPlayer(+e.target.dataset.open); });

/* ---------- router & boot ---------- */
const VIEWS = { team: renderTeam, players: renderPlayers, fixtures: renderFixtures, prices: renderPrices, news: renderNews };
function route() {
  const v = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'team';
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
  if (!$('#modal').hidden) closeModal();
  $('#app').onclick = null;
  VIEWS[v](); window.scrollTo(0, 0);
}
function tick() {
  const dl = D.meta.deadline ? Date.parse(D.meta.deadline) : NaN;
  if (isNaN(dl)) { $('#deadline').textContent = 'Season over'; return; }
  let s = Math.max(0, Math.floor((dl - Date.now()) / 1000));
  const d = Math.floor(s / 86400); s -= d * 86400; const h = Math.floor(s / 3600), m = Math.floor((s - h * 3600) / 60);
  $('#deadline').textContent = s <= 0 && d === 0 && h === 0 ? 'Deadline passed' : `Deadline in ${d ? d + 'd ' : ''}${h}h ${String(m).padStart(2, '0')}m`;
}
(async () => {
  try { await load(); }
  catch (e) { $('#app').innerHTML = '<p class="loading">Could not load the data. Please refresh in a minute.</p>'; return; }
  $('#gwChip').textContent = 'GW' + NEXT;
  $('#sampleBar').hidden = !D.meta.sample;
  $('#built').textContent = 'Data updated ' + new Date(D.meta.built).toLocaleString() + '.';
  document.title = (C.siteName || 'Gameweek Lab') + ' – FPL team planner, stats and predictions';
  S = cleanTeam(store.get('team', null)) || autoSquad();
  if (S.gw !== NEXT) { S.base = [...S.squad]; S.gw = NEXT; } // new gameweek: transfers count from zero
  saveTeam();
  tick(); setInterval(tick, 30000);
  window.addEventListener('hashchange', route); route();
})();
})();
