/* GWLab front end. Plain JavaScript, no build step. */
(() => {
'use strict';
const C = window.GWL_CONFIG || {};
const I18N = window.GWL_I18N || { en: {} };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* Storage follows the visitor's privacy choice: accepted = kept in this browser (localStorage);
   declined or not yet chosen = kept only for this visit (sessionStorage). The choice itself is always remembered. */
const CONSENT_V = 1;
function consent() { try { const c = JSON.parse(localStorage.getItem('gwl.consent')); return c && c.v === CONSENT_V ? c.ok : null; } catch { return null; } }
const store = {
  get(k, d) {
    try {
      let v = sessionStorage.getItem('gwl.' + k);
      if (consent() === true || (v == null && consent() === null)) v = localStorage.getItem('gwl.' + k) ?? v;
      return v == null ? d : JSON.parse(v);
    } catch { return d; }
  },
  set(k, v) { try { (consent() === true ? localStorage : sessionStorage).setItem('gwl.' + k, JSON.stringify(v)); } catch {} },
};
function setConsent(ok) {
  try {
    const keys = s => Object.keys(s).filter(k => k.startsWith('gwl.') && k !== 'gwl.consent');
    if (ok) { keys(sessionStorage).forEach(k => { localStorage.setItem(k, sessionStorage.getItem(k)); sessionStorage.removeItem(k); }); }
    else { keys(localStorage).forEach(k => { sessionStorage.setItem(k, localStorage.getItem(k)); localStorage.removeItem(k); }); }
    localStorage.setItem('gwl.consent', JSON.stringify({ v: CONSENT_V, ok, at: new Date().toISOString() }));
  } catch {}
}

/* ---------- language & theme ---------- */
let LANG = store.get('lang', (navigator.language || '').toLowerCase().startsWith('vi') ? 'vi' : 'en');
if (!I18N[LANG]) LANG = 'en';
const t = (k, v = {}) => String(I18N[LANG]?.[k] ?? I18N.en[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');
const LOC = () => LANG === 'vi' ? 'vi-VN' : 'en-GB';
const posL = p => t('p.' + p);
function applyTheme() {
  const th = store.get('theme', 'auto');
  if (th === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = th;
}
function applyStatic() {
  document.documentElement.lang = LANG;
  document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
  $('#gear').setAttribute('aria-label', t('settings'));
  $('#mClose').setAttribute('aria-label', t('close'));
  $('#aboutText').textContent = t('aboutText', { n: C.creator || 'Minh Doan' });
}

const f1 = v => (v == null || isNaN(v)) ? '–' : Number(v).toLocaleString(LOC(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const money = v => '£' + Number(v).toFixed(1) + 'm';
const big = v => Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.abs(v) >= 1e3 ? Math.round(v / 1e3) + 'K' : String(v);

/* ---------- data ---------- */
const ACC = { on: !!(C.supabaseUrl && C.supabaseAnonKey), sb: null, user: null, prof: null };
let D, T = new Map(), byId = new Map(), FXT = new Map(), HZ = [], NEXT = 1;
async function getJSON(name) {
  const r = await fetch('data/' + name + '.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(name + ' ' + r.status);
  return r.json();
}
async function load() {
  const [meta, teams, players, fixtures, news, prices] = await Promise.all(['meta', 'teams', 'players', 'fixtures', 'news', 'prices'].map(getJSON));
  D = { meta, teams, players, fixtures, news, prices };
  D.suggest = ACC.on ? null : await getJSON('suggestion').catch(() => null);
  D.review = await getJSON('review').catch(() => null);
  teams.forEach(x => T.set(x.id, x));
  players.forEach(p => byId.set(p.id, p));
  HZ = meta.horizon; NEXT = meta.next_gw;
  teams.forEach(x => FXT.set(x.id, []));
  fixtures.filter(f => !f.fin && HZ.includes(f.gw)).forEach(f => {
    FXT.get(f.h).push({ gw: f.gw, opp: f.a, home: true, d: f.hd, fid: f.id });
    FXT.get(f.a).push({ gw: f.gw, opp: f.h, home: false, d: f.ad, fid: f.id });
  });
}
const short = id => T.get(id)?.short || '?';
const gwFx = (team, gw) => (FXT.get(team) || []).filter(x => x.gw === gw);
const fxLabel = x => `${short(x.opp)} (${x.home ? 'H' : 'A'})`;
const avgD = (team, n) => { const a = HZ.slice(0, n).flatMap(g => gwFx(team, g).map(x => x.d || 3)); return a.length ? a.reduce((s, v) => s + v, 0) / a.length : 5; };

/* ---------- kits: one design per club, inspired by their colours (no crests, sponsors or exact copies) ---------- */
// b body, s sleeves, c collar and cuffs, p pattern, q pattern colour
const KIT = {
  ARS:{b:'#e0141e',s:'#ffffff',c:'#ffffff'},
  AVL:{b:'#7a1b3e',s:'#8fc1e6',c:'#8fc1e6'},
  BOU:{b:'#d71e28',s:'#d71e28',c:'#111111',p:'stripes',q:'#111111'},
  BRE:{b:'#e30613',s:'#111111',c:'#111111',p:'stripes',q:'#ffffff'},
  BHA:{b:'#0b5cb5',s:'#0b5cb5',c:'#ffffff',p:'stripes',q:'#ffffff'},
  CHE:{b:'#0a4595',s:'#0a4595',c:'#ffffff',p:'cuff',q:'#ffffff'},
  COV:{b:'#6fcbee',s:'#ffffff',c:'#13213c'},
  CRY:{b:'#1b458f',s:'#1b458f',c:'#d4132f',p:'halves',q:'#d4132f'},
  EVE:{b:'#1d3f94',s:'#1d3f94',c:'#ffffff',p:'side',q:'#ffffff'},
  FUL:{b:'#ffffff',s:'#ffffff',c:'#111111',p:'yoke',q:'#111111'},
  HUL:{b:'#f5a12d',s:'#111111',c:'#111111',p:'stripes',q:'#111111'},
  IPS:{b:'#1650a8',s:'#ffffff',c:'#ffffff'},
  LEE:{b:'#ffffff',s:'#ffffff',c:'#1b3a8c',p:'side',q:'#ffcd00'},
  LIV:{b:'#c8102e',s:'#c8102e',c:'#f3d27a',p:'cuff',q:'#f3d27a'},
  MCI:{b:'#79b8e6',s:'#79b8e6',c:'#12284c',p:'cuff',q:'#12284c'},
  MUN:{b:'#d81920',s:'#d81920',c:'#111111',p:'side',q:'#111111'},
  NEW:{b:'#111111',s:'#111111',c:'#ffffff',p:'stripes',q:'#ffffff'},
  NFO:{b:'#dd0000',s:'#dd0000',c:'#ffffff',p:'sash',q:'#ffffff'},
  SUN:{b:'#eb172b',s:'#eb172b',c:'#111111',p:'pin',q:'#ffffff'},
  TOT:{b:'#ffffff',s:'#ffffff',c:'#132257',p:'cuff',q:'#132257'},
  BUR:{b:'#6c1d45',s:'#99d6ea',c:'#99d6ea'}, LEI:{b:'#003090',s:'#003090',c:'#fdbe11'}, SHU:{b:'#ee2737',s:'#ee2737',c:'#111',p:'stripes',q:'#fff'},
  SOU:{b:'#d71920',s:'#d71920',c:'#111',p:'stripes',q:'#fff'}, WHU:{b:'#7a263a',s:'#1bb1e7',c:'#1bb1e7'}, WOL:{b:'#fdb913',s:'#fdb913',c:'#231f20'},
};
let kitN = 0;
const BODY = 'M18 4 L24 2 Q30 7 36 2 L42 4 L46 22 L46 54 L14 54 L14 22 Z';
const PAT = {
  stripes: q => [16, 24, 32, 40].map(x => `<rect x="${x}" width="4" height="56" fill="${q}"/>`).join(''),
  pin: q => [17, 21, 25, 29, 33, 37, 41].map(x => `<rect x="${x}" width="1.3" height="56" fill="${q}" opacity=".85"/>`).join(''),
  halves: q => `<rect x="30" width="16" height="56" fill="${q}"/>`,
  side: q => `<rect x="14" width="4" height="56" fill="${q}"/><rect x="42" width="4" height="56" fill="${q}"/>`,
  yoke: q => `<rect width="60" height="13" fill="${q}"/>`,
  sash: q => `<path d="M14 14 L24 4 L46 44 L46 54 L40 54 Z" fill="${q}"/>`,
};
function shirt(team, _gk, ghost) {
  const id = 'k' + (kitN++);
  if (ghost) return `<svg viewBox="0 0 60 56" aria-hidden="true"><path d="M18 4 L2 14 L8 26 L14 22 Z M42 4 L58 14 L52 26 L46 22 Z" fill="rgba(255,255,255,.14)" stroke="rgba(255,255,255,.7)" stroke-width="1.5" stroke-dasharray="3 3"/><path d="${BODY}" fill="rgba(255,255,255,.2)" stroke="rgba(255,255,255,.7)" stroke-width="1.5" stroke-dasharray="3 3"/></svg>`;
  const k = KIT[short(team)] || { b: '#8a9a93', s: '#5d6d66', c: '#ffffff' };
  const light = /^#f|^#e[0-9a-f]e/i.test(k.b) && k.b.toLowerCase() === '#ffffff';
  const st = `stroke="${light ? 'rgba(0,0,0,.35)' : 'rgba(0,0,0,.28)'}" stroke-width="1"`;
  const pat = k.p && PAT[k.p] ? `<g clip-path="url(#${id})">${PAT[k.p](k.q)}</g>` : '';
  const cuffs = `<path d="M3.2 15.6 L8.6 26.4 M56.8 15.6 L51.4 26.4" stroke="${k.p === 'cuff' ? k.q : k.c}" stroke-width="${k.p === 'cuff' ? 3 : 1.6}"/>`;
  return `<svg viewBox="0 0 60 56" aria-hidden="true"><defs><clipPath id="${id}"><path d="${BODY}"/></clipPath></defs><path d="M18 4 L2 14 L8 26 L14 22 Z M42 4 L58 14 L52 26 L46 22 Z" fill="${k.s}" ${st}/>${cuffs}<path d="${BODY}" fill="${k.b}" ${st}/>${pat}<path d="M24 2 Q30 8 36 2" fill="none" stroke="${k.c}" stroke-width="2.4"/><path d="${BODY}" fill="url(#sh)" opacity=".18"/></svg>`;
}
const rateChip = p => `<span class="chip r-${p.rate}">${t('r.' + p.rate)}</span>`;
const flagOf = p => p.status !== 'a' ? `<span class="flag ${p.status}" title="${esc(p.news)}">${p.status === 'd' ? '!' : '×'}</span>` : '';

/* ---------- toast, modal, compare bar ---------- */
let toastT;
function toast(msg, err) { const x = $('#toast'); x.textContent = msg; x.className = 'toast show' + (err ? ' err' : ''); clearTimeout(toastT); toastT = setTimeout(() => x.className = 'toast', 2600); }
let lastFocus;
function openModal(html, wide) { lastFocus = document.activeElement; $('#mBody').innerHTML = html; $('.sheet').classList.toggle('wide', !!wide); $('#modal').hidden = false; $('#mClose').focus(); }
function closeModal() { $('#modal').hidden = true; lastFocus?.focus?.(); }
$('#mClose').onclick = closeModal;
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });
const CMP = new Set();
function drawCmpBar() { const b = $('#cmpbar'); b.hidden = CMP.size < 2; $('#cmpn').textContent = t('ticked', { n: CMP.size }) + ': ' + [...CMP].map(i => byId.get(i).web).join(', '); }
$('#cmpGo').onclick = () => openCompare();
$('#cmpClr').onclick = () => { CMP.clear(); drawCmpBar(); document.querySelectorAll('[data-c]').forEach(c => c.checked = false); };

/* ---------- team state ---------- */
const POS = ['GK', 'DEF', 'MID', 'FWD'], QUOTA = { GK: 2, DEF: 5, MID: 5, FWD: 3 };
let S, hist = [];
const emptyTeam = () => ({ squad: [], xi: [], cap: null, vc: null, bank: C.budget || 100, ft: 1, base: [], bb: false, gw: NEXT, name: '' });
const complete = () => S.squad.length === 15;
const countPos = pos => S.squad.filter(i => byId.get(i).pos === pos).length;
function validXI(xi) {
  const c = { GK: 0, DEF: 0, MID: 0, FWD: 0 }; xi.forEach(i => c[byId.get(i).pos]++);
  return xi.length === 11 && c.GK === 1 && c.DEF >= 3 && c.MID >= 2 && c.FWD >= 1;
}
/* Best XI for a squad: best keeper, best 3 DEF, 2 MID, 1 FWD, then the 4 best outfield players left.
   With only minimum-per-position rules this greedy choice is the true optimum. */
function bestXI(squad, key = 'xp1') {
  const ps = squad.map(i => byId.get(i)).sort((a, b) => b[key] - a[key]);
  const xi = [], need = { GK: 1, DEF: 3, MID: 2, FWD: 1 };
  ps.forEach(p => { if (need[p.pos] > 0) { xi.push(p.id); need[p.pos]--; } });
  ps.filter(p => p.pos !== 'GK' && !xi.includes(p.id)).slice(0, 11 - xi.length).forEach(p => xi.push(p.id));
  return xi;
}
function setCaptains() { const c = [...S.xi].sort((a, b) => byId.get(b).xp1 - byId.get(a).xp1); S.cap = c[0]; S.vc = c[1]; }
/* Squad value of a full squad for the optimiser: best XI over 5 GWs + captain + a little bench value. */
function squadScore(sq) {
  const xi = bestXI(sq, 'xp5');
  const ps = xi.map(i => byId.get(i));
  const cap = Math.max(...ps.map(p => p.xp1)) * 1.5;
  const bench = sq.filter(i => !xi.includes(i)).reduce((s, i) => s + byId.get(i).xp5, 0);
  return ps.reduce((s, p) => s + p.xp5, 0) + cap + 0.12 * bench;
}
/* Fill the empty places with the best squad the budget allows, keeping the players already chosen.
   Greedy start, then swap players one at a time while any swap raises the squad's predicted points. */
function optimise(fixed, budget) {
  const pool = D.players.filter(p => p.status === 'a' && p.min > 0 && p.p60 > 0.25 && !fixed.includes(p.id));
  const club = sq => sq.reduce((m, i) => (m[byId.get(i).team] = (m[byId.get(i).team] || 0) + 1, m), {});
  const cost = sq => sq.reduce((s, i) => s + byId.get(i).price, 0);
  const cheapest = pos => Math.min(...pool.filter(p => p.pos === pos).map(p => p.price));
  const sq = [...fixed], left = { ...QUOTA };
  fixed.forEach(i => left[byId.get(i).pos]--);
  let spent = cost(sq);
  const byVal = [...pool].sort((a, b) => b.xp5 / Math.sqrt(b.price) - a.xp5 / Math.sqrt(a.price));
  for (const p of byVal) {
    if (!left[p.pos]) continue;
    const cl = club(sq); if ((cl[p.team] || 0) >= 3) continue;
    const reserve = POS.reduce((s, q) => s + (left[q] - (q === p.pos ? 1 : 0)) * cheapest(q), 0);
    if (spent + p.price + reserve > budget + 1e-9) continue;
    sq.push(p.id); left[p.pos]--; spent += p.price;
    if (sq.length === 15) break;
  }
  if (sq.length < 15) return null;
  const cand = pos => pool.filter(p => p.pos === pos).sort((a, b) => b.xp5 - a.xp5).slice(0, 60);
  let score = squadScore(sq);
  for (let pass = 0; pass < 40; pass++) {
    let best = null;
    for (const out of sq) {
      if (fixed.includes(out)) continue;
      const o = byId.get(out), money0 = budget - cost(sq) + o.price, cl = club(sq);
      for (const p of cand(o.pos)) {
        if (sq.includes(p.id) || p.price > money0 + 1e-9) continue;
        if (p.team !== o.team && (cl[p.team] || 0) >= 3) continue;
        const trial = sq.map(i => i === out ? p.id : i), s = squadScore(trial);
        if (s > score + 0.01 && (!best || s > best[2])) best = [out, p.id, s];
      }
    }
    if (!best) break;
    const i = sq.indexOf(best[0]); sq[i] = best[1]; score = best[2];
  }
  return sq;
}
function cleanTeam(o) {
  if (!o || !Array.isArray(o.squad) || o.squad.length > 15 || !o.squad.every(i => byId.has(i))) return null;
  // A saved team must name the same players as today's data (ids from older or sample data point at other players)
  if (o.squad.length && (!Array.isArray(o.names) || o.names.length !== o.squad.length || o.squad.some((i, k) => byId.get(i).web !== o.names[k]))) return null;
  const c = {}; for (const i of o.squad) { const p = byId.get(i); c[p.pos] = (c[p.pos] || 0) + 1; if (c[p.pos] > QUOTA[p.pos]) return null; }
  const full = o.squad.length === 15;
  const xi = full ? (o.xi || []).filter(i => o.squad.includes(i)) : [];
  if (full && !validXI(xi)) return null;
  return { squad: o.squad, xi, cap: xi.includes(o.cap) ? o.cap : xi[0] || null, vc: xi.includes(o.vc) ? o.vc : xi[1] || null, bank: Number.isFinite(+o.bank) ? +o.bank : (C.budget || 100),
    ft: Math.max(0, Math.min(5, +o.ft || 0)), base: Array.isArray(o.base) && o.base.every(i => byId.has(i)) ? o.base : (full ? o.squad : []), bb: !!o.bb, gw: o.gw || NEXT, name: o.name || '', fromSuggest: !!o.fromSuggest && full };
}
const teamBlob = () => ({ ...S, names: S.squad.map(i => byId.get(i).web) });
let syncT;
const saveTeam = () => { store.set('team', teamBlob()); if (complete()) { const h = store.get('gwTeams', {}); h[NEXT] = { xi: S.xi, bench: benchOf(), cap: S.cap, vc: S.vc, names: S.xi.map(i => byId.get(i).web) }; Object.keys(h).filter(g => +g < NEXT - 6).forEach(g => delete h[g]); store.set('gwTeams', h); } if (ACC.user && ACC.sb) { clearTimeout(syncT); syncT = setTimeout(() => ACC.sb.from('profiles').update({ team: teamBlob() }).eq('id', ACC.user.id).then(() => {}), 1500); } };
function snap() { hist.push(JSON.stringify(S)); if (hist.length > 60) hist.shift(); if (S) S.fromSuggest = false; }
const clubCount = (team, except) => S.squad.filter(i => i !== except && byId.get(i).team === team).length;
const benchOf = () => S.squad.filter(i => !S.xi.includes(i)).sort((a, b) => (byId.get(a).pos === 'GK' ? -1 : 0) - (byId.get(b).pos === 'GK' ? -1 : 0));
function teamPts(key) {
  if (!complete()) return S.squad.reduce((s, i) => s + (typeof key === 'function' ? key(i) : byId.get(i)[key]), 0);
  const v = typeof key === 'function' ? key : i => byId.get(i)[key];
  let x = S.xi.reduce((s, i) => s + v(i), 0) + (S.cap ? v(S.cap) : 0);
  if (S.bb && key !== 'xp5') x += benchOf().reduce((s, i) => s + v(i), 0);
  return x;
}
const transfersMade = () => S.base.length ? S.squad.filter(i => !S.base.includes(i)).length : 0;
const hitCost = () => Math.max(0, transfersMade() - S.ft) * 4;

/* What the player browser can do right now: swap someone in, add to an unfinished squad, or nothing. */
const V = { g: 0, n: store.get('n', 3), show: store.get('show', 'fx'), sel: null, swap: false, out: null };
function pickCtx() {
  if (V.out) { const o = byId.get(V.out); return { mode: 'swap', pos: o.pos, budget: S.bank + o.price, out: o }; }
  if (!complete()) return { mode: 'add', budget: S.bank };
  return null;
}
function canAct(p, ctx = pickCtx()) {
  if (!ctx || S.squad.includes(p.id)) return null;
  if (ctx.mode === 'swap') {
    if (p.pos !== ctx.pos) return null;
    if (clubCount(p.team, ctx.out.id) >= 3) return { ok: false, why: t('tClub', { c: short(p.team) }) };
    if (p.price > ctx.budget + 1e-9) return { ok: false, why: t('short', { m: money(p.price - ctx.budget) }) };
    return { ok: true, label: t('swapIn') };
  }
  if (countPos(p.pos) >= QUOTA[p.pos]) return null;
  if (clubCount(p.team) >= 3) return { ok: false, why: t('tClub', { c: short(p.team) }) };
  if (p.price > ctx.budget + 1e-9) return { ok: false, why: t('short', { m: money(p.price - ctx.budget) }) };
  return { ok: true, label: t('add') };
}
function doAct(id) {
  const p = byId.get(id), ctx = pickCtx(), a = canAct(p, ctx);
  if (!a) return toast(S.squad.includes(id) ? t('tInSquad', { n: p.web }) : t('tRoom', { p: posL(p.pos) }), 1);
  if (!a.ok) return toast(a.why, 1);
  snap();
  if (ctx.mode === 'swap') {
    const o = ctx.out;
    S.squad = S.squad.map(i => i === o.id ? id : i); S.xi = S.xi.map(i => i === o.id ? id : i);
    if (S.cap === o.id) S.cap = id; if (S.vc === o.id) S.vc = id;
    S.bank = Math.round((S.bank + o.price - p.price) * 10) / 10;
    V.out = null; V.sel = null; saveTeam(); refreshTeam(); toast(t('tTransfer', { a: o.web, b: p.web }));
    return;
  }
  S.squad.push(id); S.bank = Math.round((S.bank - p.price) * 10) / 10;
  finishIfComplete(); saveTeam(); refreshTeam();
  if (!complete()) toast(`${p.web} ✓`);
}
function finishIfComplete() {
  if (!complete()) return;
  S.xi = bestXI(S.squad); setCaptains(); S.base = [...S.squad];
  toast(t('tComplete'));
}
function refreshTeam() { if (VIEW === 'team') drawTeam(); else if (VIEW === 'players') TB.players.draw(); }

/* ---------- player browser (shared by My team and Players) ---------- */
const COLS = [
  ['price','Overview',money],['sel','Overview',v => f1(v) + '%'],['form','Overview',f1],['tp','Overview'],['gwp','Overview'],['ppg','Overview',f1],['min','Overview'],['starts','Overview'],
  ['xp1','Predictions',f1],['xp5','Predictions',f1],['rate','Predictions'],
  ['g','Attack'],['a','Attack'],['pm','Attack'],
  ['xg','Expected',v => v.toFixed(2)],['xa','Expected',v => v.toFixed(2)],['xgi','Expected',v => v.toFixed(2)],['xgc','Expected',v => v.toFixed(2)],
  ['cs','Defence'],['gc','Defence'],['og','Defence'],['ps','Defence'],['sv','Defence'],['tkl','Defence'],['cbi','Defence'],['rec','Defence'],['dc','Defence'],
  ['yc','Discipline'],['rc','Discipline'],
  ['bon','Bonus & ICT'],['bps','Bonus & ICT'],['inf','Bonus & ICT',f1],['cre','Bonus & ICT',f1],['thr','Bonus & ICT',f1],['ict','Bonus & ICT',f1],['dt','Bonus & ICT'],
  ['vf','Value',f1],['vs','Value',f1],
  ['tin','Transfers & price',big],['tout','Transfers & price',big],['tin_gw','Transfers & price',big],['tout_gw','Transfers & price',big],['cc_start','Transfers & price',v => (v > 0 ? '+' : '') + v.toFixed(1)],['cc_gw','Transfers & price',v => (v > 0 ? '+' : '') + v.toFixed(1)],
];
const PER90 = new Set(['g','a','xg','xa','xgi','xgc','sv','tkl','cbi','rec','dc','bon','bps','cs','gc','tp']);
const colDef = new Map(COLS.map(c => [c[0], c]));
const colL = k => t('c.' + k);
const fmt = (k, v) => k === 'rate' ? '' : (colDef.get(k)?.[2] || (x => x))(v);
const PRESETS = { Overview: ['price','sel','form','tp','gwp','ppg','min','xp1','xp5','rate'], Predictions: ['price','form','xp1','xp5','rate','sel'], Attack: ['price','min','g','a','xg','xa','xgi','thr','bon','xp5'], Defence: ['price','min','cs','gc','xgc','tkl','cbi','rec','dc','sv','xp5'], 'Bonus & ICT': ['price','bon','bps','inf','cre','thr','ict','dt'], 'Transfers & price': ['price','sel','tin_gw','tout_gw','tin','tout','cc_gw','cc_start'], All: COLS.map(c => c[0]) };

function makeBrowser(key, opts) {
  const st = store.get('tb.' + key, { pos: '', team: '', max: '', q: '', avail: false, per90: false, afford: true, sort: 'xp5', dir: -1, cols: opts.cols });
  st.page = 0;
  let el = null;
  const statVal = (p, k) => { const v = p[k]; if (k === 'rate') return { buy: 3, consider: 2, avoid: 1 }[v]; return st.per90 && PER90.has(k) ? (p.min >= 90 ? v / p.min * 90 : 0) : v; };
  const save = () => store.set('tb.' + key, { ...st, page: undefined });
  function mount(container) {
    el = container;
    el.innerHTML = `<div class="filters"><input data-f="q" type="search" placeholder="${esc(t('search'))}" aria-label="${esc(t('search'))}">
      <select data-f="pos" aria-label="${esc(t('allPos'))}"><option value="">${esc(t('allPos'))}</option>${POS.map(p => `<option value="${p}">${esc(posL(p))}</option>`).join('')}</select>
      <select data-f="team" aria-label="${esc(t('allClubs'))}"><option value="">${esc(t('allClubs'))}</option>${D.teams.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>
      <input data-f="max" type="number" step="0.5" placeholder="${esc(t('maxPrice'))}" aria-label="${esc(t('maxPrice'))}"></div>
      <div class="filters chk"><label><input type="checkbox" data-f="avail"> ${esc(t('availOnly'))}</label><label><input type="checkbox" data-f="per90"> ${esc(t('per90'))}</label>${opts.pick ? `<label><input type="checkbox" data-f="afford"> ${esc(t('affordable'))}</label>` : ''}</div>
      <div class="toolbar"><div class="seg sm" data-presets>${Object.keys(PRESETS).map(k => `<button data-p="${esc(k)}" aria-pressed="false">${esc(t('g.' + k))}</button>`).join('')}</div><button class="btn sm colsbtn" data-cols><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M3 4h5v16H3zm6.5 0h5v16h-5zM16 4h5v16h-5z"/></svg> ${esc(t('chooseCols'))}${TIPS.cols ? '' : ` <span class="newtag">${esc(t('tipNew'))}</span>`}</button></div>
      <div class="colpick" hidden>${COLS.map(c => `<label><input type="checkbox" value="${c[0]}" ${st.cols.includes(c[0]) ? 'checked' : ''}>${esc(colL(c[0]))}</label>`).join('')}</div>
      <div class="ctxline" data-ctx></div>
      <div class="tablewrap"><table class="stats"></table></div>
      <div class="pager"><button class="btn sm" data-pg="-1">${esc(t('prev'))}</button><span class="lbl" data-pinfo></span><button class="btn sm" data-pg="1">${esc(t('next'))}</button></div>`;
    el.querySelectorAll('[data-f]').forEach(i => { const k = i.dataset.f; if (i.type === 'checkbox') i.checked = !!st[k]; else i.value = st[k] ?? ''; });
    el.addEventListener('input', e => { const i = e.target.closest('[data-f]'); if (!i) return; const k = i.dataset.f; st[k] = i.type === 'checkbox' ? i.checked : i.value; st.page = 0; save(); draw(); });
    el.addEventListener('change', e => {
      const cp = e.target.closest('.colpick'); if (cp) { st.cols = [...cp.querySelectorAll('input:checked')].map(i => i.value); save(); draw(); return; }
      const c = e.target.closest('[data-c]'); if (!c) return; const id = +c.dataset.c;
      if (c.checked) { if (CMP.size >= 4) { c.checked = false; return toast(t('tMax4'), 1); } CMP.add(id); } else CMP.delete(id); drawCmpBar();
    });
    el.addEventListener('click', e => {
      const pr = e.target.closest('[data-p]'); if (pr) { st.cols = [...PRESETS[pr.dataset.p]]; el.querySelectorAll('.colpick input').forEach(i => i.checked = st.cols.includes(i.value)); save(); draw(); return; }
      if (e.target.closest('[data-cols]')) { const cp = el.querySelector('.colpick'); cp.hidden = !cp.hidden; return; }
      const pg = e.target.closest('[data-pg]'); if (pg) { st.page += +pg.dataset.pg; draw(); return; }
      const th = e.target.closest('th[data-k]'); if (th) { const k = th.dataset.k; if (st.sort === k) st.dir *= -1; else { st.sort = k; st.dir = -1; } save(); draw(); return; }
      const act = e.target.closest('[data-act]'); if (act) { doAct(+act.dataset.act); return; }
      const op = e.target.closest('[data-open]'); if (op) openPlayer(+op.dataset.open);
      if (e.target.closest('[data-cancel]')) { V.out = null; refreshTeam(); }
    });
    draw();
  }
  function draw() {
    if (!el || !el.isConnected) return;
    const ctx = opts.pick || VIEW === 'players' ? pickCtx() : null;
    const lockPos = ctx?.mode === 'swap' ? ctx.pos : (opts.pick && V.slotPos && ctx ? V.slotPos : null);
    const posSel = el.querySelector('[data-f="pos"]');
    if (lockPos) { posSel.value = lockPos; st.pos = lockPos; }
    posSel.disabled = ctx?.mode === 'swap';
    const ctxEl = el.querySelector('[data-ctx]');
    ctxEl.innerHTML = ctx?.mode === 'swap' ? `<span>${esc(t('replacing', { n: ctx.out.web, p: posL(ctx.pos), m: money(ctx.budget) }))}</span> <button class="btn sm" data-cancel>${esc(t('cancel'))}</button>`
      : ctx?.mode === 'add' && st.pos ? esc(t('addHint', { p: posL(st.pos) })) : opts.pick ? esc(t('browserHint')) : '';
    const q = (st.q || '').trim().toLowerCase(), mx = parseFloat(st.max);
    const L = D.players.filter(p => (!st.pos || p.pos === st.pos) && (!st.team || p.team === +st.team) && (isNaN(mx) || p.price <= mx) && (!st.avail || p.status === 'a') && (!q || (p.web + ' ' + p.name).toLowerCase().includes(q))
      && (!opts.pick || !st.afford || !ctx || p.price <= ctx.budget + 1e-9))
      .sort((a, b) => (statVal(a, st.sort) - statVal(b, st.sort)) * st.dir || b.tp - a.tp);
    const per = opts.per || 50, pages = Math.max(1, Math.ceil(L.length / per)); st.page = Math.max(0, Math.min(st.page, pages - 1));
    const rows = L.slice(st.page * per, st.page * per + per), cols = st.cols.filter(k => colDef.has(k));
    const cell = (p, k) => k === 'rate' ? rateChip(p) : (st.per90 && PER90.has(k) ? f1(statVal(p, k)) : fmt(k, p[k]));
    const actCell = p => { const a = canAct(p, ctx); return a ? `<button class="act${a.ok ? '' : ' no'}" data-act="${p.id}" ${a.ok ? '' : `title="${esc(a.why)}"`}>${esc(a.ok ? a.label : a.why)}</button>` : (S.squad.includes(p.id) ? '<span class="mine">✓</span>' : ''); };
    const showAct = !!ctx;
    el.querySelector('.stats').innerHTML = `<thead><tr><th class="cb"><span class="vh">${esc(t('compare'))}</span></th>${showAct ? '<th class="ac"></th>' : ''}<th>${esc(t('player'))}</th>${cols.map(k => `<th data-k="${k}" class="${st.sort === k ? 'sorted' : ''}" aria-sort="${st.sort === k ? (st.dir < 0 ? 'descending' : 'ascending') : 'none'}">${esc(colL(k))}${st.sort === k ? (st.dir < 0 ? ' ↓' : ' ↑') : ''}</th>`).join('')}<th>${esc(t('nextFix', { n: 3 }))}</th></tr></thead>
    <tbody>${rows.map(p => `<tr><td class="cb"><input type="checkbox" data-c="${p.id}" ${CMP.has(p.id) ? 'checked' : ''} aria-label="${esc(t('compare'))} ${esc(p.web)}"></td>${showAct ? `<td class="ac">${actCell(p)}</td>` : ''}<td><span class="pn" data-open="${p.id}" role="button" tabindex="0">${shirt(p.team, p.pos === 'GK')}<span>${esc(p.web)} <span class="st-${p.status}">${p.status !== 'a' ? '●' : ''}</span><br><small class="lbl">${esc(short(p.team))} · ${esc(posL(p.pos))}</small></span></span></td>${cols.map(k => `<td>${cell(p, k)}</td>`).join('')}<td><span class="mini">${HZ.slice(0, 3).map(g => { const x = gwFx(p.team, g)[0]; return x ? `<span class="d${x.d || 3}">${esc(short(x.opp))}${x.home ? '' : ' a'}</span>` : '<span class="d3">–</span>'; }).join('')}</span></td></tr>`).join('')}</tbody>`;
    if (!rows.length) el.querySelector('.stats').insertAdjacentHTML('beforeend', `<tbody><tr><td colspan="99" class="empty">${esc(t('noMatch'))}</td></tr></tbody>`);
    el.querySelector('[data-pinfo]').textContent = t('pageInfo', { n: L.length, p: st.page + 1, t: pages });
    el.querySelector('[data-pg="-1"]').disabled = st.page === 0; el.querySelector('[data-pg="1"]').disabled = st.page >= pages - 1;
  }
  function setPos(pos) { st.pos = pos; st.page = 0; save(); }
  return { mount, draw, setPos, st };
}
const TB = {};

/* ---------- view: my team ---------- */
const WIN = () => HZ.slice(V.g, V.g + V.n);
const GWDATE = gw => { const k = D.fixtures.filter(f => f.gw === gw && f.ko).map(f => f.ko).sort()[0]; return k ? new Date(k).toLocaleDateString(LOC(), { weekday: 'short', day: 'numeric', month: 'short' }) : ''; };
function cells(p) {
  return WIN().map(g => {
    const xs = gwFx(p.team, g);
    if (!xs.length) return `<span class="c d3"><b>${V.show === 'pts' ? '0' : '–'}</b><small>${esc(t('blank'))}</small></span>`;
    const d = xs[0].d || 3, opp = xs.map(x => short(x.opp)).join('+');
    return V.show === 'pts' ? `<span class="c d${d}"><b>${f1(p.xp[g])}</b><small>${esc(opp)} ${xs[0].home ? 'H' : 'A'}</small></span>`
      : `<span class="c d${d}"><b>${esc(opp)}</b><small>${xs[0].home ? 'H' : 'A'}${xs.length > 1 ? ' ×2' : ''}</small></span>`;
  }).join('');
}
function plCard(id) {
  const p = byId.get(id), cls = ['pl'];
  if (V.sel === id) cls.push('sel');
  if (V.swap && V.sel && id !== V.sel) cls.push(canSwap(V.sel, id) ? 'tgt' : 'dim');
  if (S.base.length && !S.base.includes(id)) cls.push('new');
  const bd = S.cap === id ? '<span class="bd">C</span>' : S.vc === id ? '<span class="bd v">V</span>' : '';
  return `<button class="${cls.join(' ')}" style="--n:${WIN().length}" data-pl="${id}" aria-label="${esc(p.web)}, ${esc(posL(p.pos))}">${bd}${flagOf(p)}${shirt(p.team, p.pos === 'GK')}<span class="nm"><b>${esc(p.web)}</b><i>${p.price.toFixed(1)}</i></span><span class="cells">${cells(p)}</span></button>`;
}
const ghost = pos => `<button class="pl ghost" data-slot="${pos}" aria-label="${esc(t('add'))} ${esc(posL(pos))}">${shirt(0, false, true)}<span class="nm"><b>+ ${esc(posL(pos))}</b></span></button>`;
function canSwap(a, b) {
  if (S.xi.includes(a) === S.xi.includes(b)) return false;
  return validXI(S.xi.map(i => i === a ? b : i === b ? a : i));
}
function renderTeam() {
  const canImport = !!(C.proxyUrl || '').trim(), locked = ACC.on && !isPrem();
  $('#app').innerHTML = `
  <div class="head"><div><h1 id="tTitle"></h1><p id="tSub"></p></div></div>
  <div class="import${canImport ? '' : ' soon'}"><div class="imtext"><h2><span class="excl big">${esc(t('exclusive'))}</span> ${esc(t('importTitle'))}${ACC.on ? ` <span class="ptag prem">${lockSvg} Premium</span>` : ''}</h2><p>${esc(t('importText'))}</p><small>${esc(t('importHow'))}</small></div>
    <div class="loadbar">${locked ? `<button class="btn pri" id="unlockImport">${esc(t('unlock'))}</button>` : `<input id="fplId" type="text" inputmode="numeric" placeholder="${esc(t('idPh'))}" aria-label="${esc(t('idPh'))}" ${canImport ? '' : 'disabled'}><button class="btn pri" id="importBtn" ${canImport ? '' : 'disabled'}>${esc(canImport ? t('load') : t('importSoon'))}</button>`}</div></div>
  <div class="kpis">
    <div class="kpi"><small>${esc(t('bank'))}</small><b>£<input id="bank" type="number" step="0.1" inputmode="decimal" aria-label="${esc(t('bank'))}"></b></div>
    <div class="kpi"><small>${esc(t('value'))}</small><b id="kVal"></b></div>
    <div class="kpi" id="kTr"><small id="kTrL"></small><b id="kTrv"></b></div>
    <div class="kpi hot"><small id="kP1L"></small><b id="kP1"></b></div>
    <div class="kpi"><small>${esc(t('pred5'))}</small><b id="kP5"></b></div>
  </div>
  <div class="teamgrid"><section aria-label="${esc(t('teamTitle'))}">
    <div class="toolbar">
      <div class="seg" id="segN" role="group">${[1, 3, 5].map(n => `<button data-n="${n}" aria-pressed="${V.n === n}">${esc(t(n === 1 ? 'span1' : 'spanN', { n }))}</button>`).join('')}</div>
      <div class="seg ai" id="segShow" role="group"><button data-s="fx" aria-pressed="${V.show === 'fx'}">${esc(t('showFx'))}</button><button data-s="pts" aria-pressed="${V.show === 'pts'}"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4z"/></svg> ${esc(t('showPts'))}</button></div>
    </div>
    <div class="gwstrip" id="gwStrip" role="group" aria-label="${esc(t('gwPick'))}"></div>
    <div class="toolbar" id="actBar"></div>
    <div class="pitch" id="pitch"></div>
    <div class="bench" id="benchWrap"><h3>${esc(t('subs'))}</h3><div class="line" id="bench"></div></div>
    <p class="snote" id="snote" hidden></p>
    <div id="review"></div>
    <div class="legend">${esc(t('diff'))} <i class="d1">1</i><i class="d2">2</i><i class="d3">3</i><i class="d4">4</i><i class="d5">5</i> · ${esc(t('legNew'))} · <span class="flag d st">!</span> ${esc(t('doubt'))} · <span class="flag i st">×</span> ${esc(t('out'))}</div>
  </section>
  <aside class="card browser" aria-label="${esc(t('browser'))}"><div class="bhead"><h2>${esc(t('browser'))}</h2><button class="lnk" id="tipsAgain">${esc(t('showTips'))}</button></div><div id="tbTeam"></div></aside></div>`;
  TB.team = makeBrowser('team', { pick: true, per: 20, cols: ['price', 'form', 'xp1', 'xp5', 'rate'] });
  $('#tipsAgain').onclick = () => { Object.keys(TIPS).forEach(k => delete TIPS[k]); store.set('tips', TIPS); closeTip(); TB.team.draw(); $('#tbTeam').scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(queueTips, 500); };
  setTimeout(queueTips, 700);
  TB.team.mount($('#tbTeam'));
  $('#segN').onclick = e => { const b = e.target.closest('button'); if (!b) return; V.n = +b.dataset.n; store.set('n', V.n); $('#segN').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawTeam(); };
  $('#segShow').onclick = e => { const b = e.target.closest('button'); if (!b) return; V.show = b.dataset.s; store.set('show', V.show); $('#segShow').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawTeam(); };
  $('#gwStrip').onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled) return; V.g = b.dataset.g != null ? +b.dataset.g : Math.max(0, Math.min(HZ.length - 1, V.g + +b.dataset.gs)); drawTeam(); };
  $('#bank').onchange = e => { const v = parseFloat(e.target.value); if (!isNaN(v)) { S.bank = Math.round(v * 10) / 10; saveTeam(); drawTeam(); } };
  if ($('#importBtn')) $('#importBtn').onclick = importTeam;
  if ($('#unlockImport')) $('#unlockImport').onclick = () => ACC.user ? openPremium('import') : openSignIn('import');
  $('#app').onclick = onTeamClick;
  drawTeam(true);
}
function drawTeam(intro) {
  if (VIEW !== 'team') return;
  const full = complete();
  $('#tTitle').textContent = S.name || t('teamTitle');
  $('#tSub').textContent = full ? t('teamSub') : t('teamSubBuild', { b: C.budget || 100 });
  const pitch = $('#pitch');
  if (full) {
    pitch.innerHTML = POS.map(pos => `<div class="line">${S.xi.filter(i => byId.get(i).pos === pos).map(plCard).join('')}</div>`).join('');
    $('#bench').innerHTML = benchOf().map(plCard).join('');
  } else {
    pitch.innerHTML = POS.map(pos => { const have = S.squad.filter(i => byId.get(i).pos === pos); return `<div class="line">${have.map(plCard).join('')}${Array.from({ length: QUOTA[pos] - have.length }, () => ghost(pos)).join('')}</div>`; }).join('') + `<p class="pitchnote">${esc(t('buildHint'))}</p>`;
  }
  $('#benchWrap').hidden = !full;
  const sn = $('#snote'), sg = D.suggest;
  if (sg && S.fromSuggest) { sn.hidden = false; sn.innerHTML = `${esc(t('suggestNote', { g: sg.gw, d: new Date(sg.updated + 'T12:00:00Z').toLocaleDateString(LOC(), { day: 'numeric', month: 'short' }) }))} ${sg.sources.map(x => `<a href="${/^https:\/\//.test(x.url) ? esc(x.url) : '#'}" target="_blank" rel="noopener">${esc(x.title)}</a>`).join(' · ')}`; } else sn.hidden = true;
  pitch.classList.toggle('intro', !!intro);
  drawReview();
  const w = WIN();
  $('#gwStrip').innerHTML = `<button class="arr" data-gs="-1" ${V.g ? '' : 'disabled'} aria-label="${esc(t('prevGw'))}">‹</button><div class="gws">${HZ.map((g, i) => `<button data-g="${i}" class="${w.includes(g) ? 'in' : ''}${i === V.g ? ' first' : ''}${i === V.g + w.length - 1 ? ' last' : ''}" aria-pressed="${w.includes(g)}"><b>GW${g}</b><small>${esc(GWDATE(g))}</small></button>`).join('')}</div><button class="arr" data-gs="1" ${V.g < HZ.length - 1 ? '' : 'disabled'} aria-label="${esc(t('nextGw'))}">›</button>`;
  { const f = $('#gwStrip .first'), c = $('#gwStrip .gws'); // scroll the strip sideways only, never the page
    if (f && c && (f.offsetLeft < c.scrollLeft || f.offsetLeft + f.offsetWidth > c.scrollLeft + c.clientWidth)) c.scrollLeft = f.offsetLeft - 8; }
  $('#actBar').innerHTML = full
    ? `<button class="btn" data-ta="best">${esc(t('bestXI'))}</button><button class="btn ${S.bb ? 'on' : ''}" data-ta="bb" aria-pressed="${S.bb}">${esc(t('bb'))}</button>${D.suggest || ACC.on ? `<button class="btn" data-ta="suggest">${esc(t('suggest'))}${sugBadge()}</button>` : ''}${ACC.prof?.is_admin ? `<button class="btn" data-ta="publish">${esc(t('publish'))}</button>` : ''}<span class="sp"></span><button class="btn" data-ta="undo" ${hist.length ? '' : 'disabled'}>${esc(t('undo'))}</button><button class="btn" data-ta="reset">${esc(t('reset'))}</button><button class="btn" data-ta="clear">${esc(t('clear'))}</button>`
    : `${D.suggest || ACC.on ? `<button class="btn pri" data-ta="suggest"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4z"/></svg> ${esc(t('suggest'))}${sugBadge()}</button>` : ''}<button class="btn" data-ta="auto">${esc(t('autoFill'))}</button><span class="sp"></span><button class="btn" data-ta="undo" ${hist.length ? '' : 'disabled'}>${esc(t('undo'))}</button><button class="btn" data-ta="clear" ${S.squad.length ? '' : 'disabled'}>${esc(t('clear'))}</button>`;
  const val = S.squad.reduce((s, i) => s + byId.get(i).price, 0) + S.bank;
  if (document.activeElement?.id !== 'bank') $('#bank').value = S.bank.toFixed(1);
  $('#bank').style.color = S.bank < 0 ? 'var(--avoid)' : '';
  $('#kVal').textContent = money(val);
  const hit = hitCost();
  if (full) {
    $('#kTrL').innerHTML = `${esc(t('transfers'))} · ${esc(t('free'))} <input id="ft" type="number" min="0" max="5" aria-label="${esc(t('free'))}" value="${S.ft}">`;
    $('#ft').onchange = e => { const v = parseInt(e.target.value); if (!isNaN(v)) { S.ft = Math.max(0, Math.min(5, v)); saveTeam(); drawTeam(); } };
    $('#kTrv').textContent = transfersMade() + (hit ? ` (−${hit})` : '');
  } else { $('#kTrL').textContent = t('picked'); $('#kTrv').textContent = `${S.squad.length}/15`; }
  $('#kTr').classList.toggle('warn', hit > 0);
  const g0 = HZ[V.g] ?? NEXT;
  $('#kP1L').textContent = t('predGw', { g: g0 });
  $('#kP1').textContent = f1(teamPts(i => byId.get(i).xp[g0] || 0) - (g0 === NEXT ? hit : 0));
  $('#kP5').textContent = f1(teamPts('xp5') - hit);
  TB.team?.draw();
}
function applySuggestion(sg) {
  if (!sg) return;
  const sq = sg.squad.filter(i => byId.has(i)); if (sq.length !== 15) return toast(t('tLoadErr'), 1);
  const budget = S.squad.reduce((s, i) => s + byId.get(i).price, 0) + S.bank;
  snap();
  S = { ...emptyTeam(), squad: sq, xi: validXI(sg.xi) ? [...sg.xi] : bestXI(sq), cap: sg.cap, vc: sg.vc, bank: Math.round((Math.max(budget, C.budget || 100) - sq.reduce((s, i) => s + byId.get(i).price, 0)) * 10) / 10, base: [...sq], fromSuggest: true };
  if (!S.xi.includes(S.cap)) setCaptains();
  saveTeam(); drawTeam(); toast(t('tSuggest'));
}
function onTeamClick(e) {
  const g = e.target.closest('[data-slot]');
  if (g) { V.slotPos = g.dataset.slot; TB.team.setPos(V.slotPos); TB.team.draw(); if (innerWidth < 1100) $('#tbTeam').scrollIntoView({ behavior: 'smooth' }); return; }
  const pl = e.target.closest('[data-pl]'); if (pl) return onPitchClick(+pl.dataset.pl);
  const a = e.target.closest('[data-ta]'); if (!a) return;
  const k = a.dataset.ta;
  if (k === 'bb') { S.bb = !S.bb; saveTeam(); drawTeam(); }
  if (k === 'best') { snap(); S.xi = bestXI(S.squad); setCaptains(); saveTeam(); drawTeam(); toast(t('tBest', { g: NEXT })); }
  if (k === 'undo') { const h = hist.pop(); if (h) { S = JSON.parse(h); V.out = null; V.swap = false; saveTeam(); drawTeam(); toast(t('tUndone')); } }
  if (k === 'clear') { snap(); S = emptyTeam(); V.out = null; V.slotPos = null; saveTeam(); drawTeam(); toast(t('tCleared')); }
  if (k === 'publish') return openPublish();
  if (k === 'suggest') {
    if (ACC.on) return suggestFromServer();
    return applySuggestion(D.suggest);
  }
  if (k === 'auto') {
    const budget = S.bank + S.squad.reduce((s, i) => s + byId.get(i).price, 0);
    const sq = optimise(S.squad, budget); if (!sq) return toast(t('tNeed', { m: '' }), 1);
    snap(); S.squad = sq; S.bank = Math.round((budget - sq.reduce((s, i) => s + byId.get(i).price, 0)) * 10) / 10;
    finishIfComplete(); saveTeam(); drawTeam(); toast(t('tAuto'));
  }
  if (k === 'reset') {
    const ins = S.squad.filter(i => !S.base.includes(i)); if (!ins.length) return toast(t('tNoReset'));
    snap(); const outs = S.base.filter(i => !S.squad.includes(i));
    ins.forEach(i => { const p = byId.get(i), b = outs.find(o => byId.get(o).pos === p.pos); outs.splice(outs.indexOf(b), 1);
      S.bank = Math.round((S.bank + p.price - byId.get(b).price) * 10) / 10; S.squad = S.squad.map(x => x === i ? b : x); S.xi = S.xi.map(x => x === i ? b : x); if (S.cap === i) S.cap = b; if (S.vc === i) S.vc = b; });
    V.out = null; saveTeam(); drawTeam(); toast(t('tReset'));
  }
}
async function importTeam() {
  const id = $('#fplId').value.trim();
  if (!/^\d{1,9}$/.test(id)) return toast(t('tIdHelp'), 1);
  const base = C.proxyUrl.replace(/\/$/, ''), gw = Math.max(1, NEXT - 1);
  const btn = $('#importBtn');
  try {
    btn.disabled = true;
    const tok = ACC.sb ? (await ACC.sb.auth.getSession()).data.session?.access_token : null;
    const get = u => fetch(u, tok ? { headers: { Authorization: 'Bearer ' + tok } } : {}).then(r => r.ok ? r.json() : Promise.reject(r.status));
    const [entry, picks] = await Promise.all([get(`${base}/api/entry/${id}/`), get(`${base}/api/entry/${id}/event/${gw}/picks/`)]);
    const squad = picks.picks.map(x => x.element).filter(i => byId.has(i));
    if (squad.length !== 15) throw new Error('squad');
    snap();
    S = cleanTeam({ squad, xi: picks.picks.filter(x => x.position <= 11).map(x => x.element), cap: picks.picks.find(x => x.is_captain)?.element, vc: picks.picks.find(x => x.is_vice_captain)?.element,
      bank: (picks.entry_history?.bank ?? 0) / 10, ft: 1, base: squad, gw: NEXT, name: entry.name || '', names: squad.map(i => byId.get(i).web) }) || S;
    saveTeam(); drawTeam(); toast(t('tLoaded', { n: entry.name || '' }));
  } catch { toast(t('tLoadErr'), 1); }
  finally { btn.disabled = false; }
}
function onPitchClick(id) {
  if (V.swap && V.sel && id !== V.sel) {
    if (!canSwap(V.sel, id)) return toast(t('tFormation'), 1);
    snap(); const a = V.sel; S.xi = S.xi.map(i => i === a ? id : i === id ? a : i);
    if (!S.xi.includes(S.cap)) S.cap = S.xi.includes(a) ? a : id;
    if (!S.xi.includes(S.vc) || S.vc === S.cap) S.vc = S.xi.find(i => i !== S.cap);
    V.swap = false; V.sel = null; saveTeam(); drawTeam(); return toast(t('tSwapped'));
  }
  V.swap = false; V.sel = id; drawTeam(); openPlayer(id);
}



/* ---------- last gameweek: predictions vs what happened ---------- */
const XI_MIN = { GK: 1, DEF: 3, MID: 2, FWD: 1 };
function scoreTeam(xi, bench, cap, vc, pts, mins) {
  const played = i => (mins.get(i) || 0) > 0, pos = i => byId.get(i)?.pos;
  let team = [...xi];
  xi.filter(i => !played(i)).forEach(out => {
    const b = bench.find(b => !team.includes(b) && played(b) && ((pos(out) === 'GK') === (pos(b) === 'GK')) &&
      Object.entries(XI_MIN).every(([p, n]) => team.map(j => j === out ? b : j).filter(j => pos(j) === p).length >= n));
    if (b) team = team.map(j => j === out ? b : j);
  });
  const c = played(cap) ? cap : (played(vc) ? vc : null);
  return team.reduce((s, i) => s + (pts.get(i) || 0), 0) + (c ? pts.get(c) || 0 : 0);
}
function drawReview() {
  const box = $('#review'), R = D.review;
  if (!box) return;
  if (!R || !R.players) { box.innerHTML = ''; return; }
  const pred = new Map(R.players.map(r => [r[0], r[1]])), pts = new Map(R.players.map(r => [r[0], r[2]])), mins = new Map(R.players.map(r => [r[0], r[3]]));
  const saved = store.get('gwTeams', {})[R.gw];
  const valid = saved && saved.xi.every((i, k) => byId.get(i)?.web === saved.names[k]);
  const mine = valid ? saved : (complete() ? { xi: S.xi, bench: benchOf(), cap: S.cap, vc: S.vc } : null);
  const mineReal = mine ? scoreTeam(mine.xi, mine.bench, mine.cap, mine.vc, pts, mins) : null;
  const minePred = mine ? mine.xi.reduce((s, i) => s + (pred.get(i) || 0), 0) + (pred.get(mine.cap) || 0) : null;
  const hits = R.players.filter(r => r[3] > 0).map(r => ({ id: r[0], d: r[2] - r[1], p: r[1], a: r[2] }));
  const over = [...hits].sort((a, b) => b.d - a.d).slice(0, 3), flop = hits.filter(h => h.p >= 4).sort((a, b) => a.d - b.d).slice(0, 3);
  const nm = id => esc(byId.get(id)?.web || '?'), tm = id => esc(R.teams[id] || short(id));
  const tile = (label, big, sub, cls = '') => `<div class="rtile ${cls}"><small>${esc(label)}</small><b>${big}</b><span>${sub}</span></div>`;
  box.innerHTML = `<div class="card review">
    <div class="rhead"><h3>${esc(t('revTitle', { g: R.gw }))}</h3>${R.kind === 'replay' ? `<span class="ptag rep" title="${esc(t('revReplayL'))}">${esc(t('revReplay'))}</span>` : ''}</div>
    <p class="lbl">${esc(t(R.kind === 'replay' ? 'revIntroR' : 'revIntro'))}</p>
    <div class="rtiles">
      ${mine ? tile(valid ? t('revYours') : t('revYoursNow'), `${mineReal}`, esc(t('revPred', { p: f1(minePred) })), 'you') : tile(t('revYours'), '–', esc(t('revNoTeam')))}
      ${tile(t('revBest'), `${R.best.pts}`, esc(t('revPred', { p: f1(R.best.pred) })) + ` · <button class="lnk" data-rv="best">${esc(t('revSee'))}</button>`, 'best')}
      ${tile(t('revAvg'), R.avg ?? '–', esc(t('revHigh', { n: R.high ?? '–' })))}
      ${tile(t('revDream'), `${R.dream.pts}`, `<button class="lnk" data-rv="dream">${esc(t('revSee'))}</button>`)}
    </div>
    <div class="rsplit">
      <div><h4>${esc(t('revMatches', { r: R.acc.right, n: R.acc.matches, e: R.acc.exact }))}</h4>
        <ul class="rmatch">${R.matches.map(m => `<li class="${m.ok ? 'ok' : 'no'}"><span>${tm(m.h)} – ${tm(m.a)}</span><span class="pr">${m.ps[0]}-${m.ps[1]}</span><span class="re">${m.hs}-${m.as}</span><span class="mk">${m.ok ? '✓' : '✗'}</span></li>`).join('')}</ul>
        <p class="lbl">${esc(t('revKey'))}</p></div>
      <div><h4>${esc(t('revBeat'))}</h4><ul class="rpl">${over.map(h => `<li><button class="lnk" data-open="${h.id}">${nm(h.id)}</button><span>${f1(h.p)} → <b>${h.a}</b></span></li>`).join('')}</ul>
        <h4>${esc(t('revMiss'))}</h4><ul class="rpl">${flop.map(h => `<li><button class="lnk" data-open="${h.id}">${nm(h.id)}</button><span>${f1(h.p)} → <b>${h.a}</b></span></li>`).join('')}</ul>
        <p class="lbl">${esc(t('revAcc', { m: f1(R.acc.mae), n: R.acc.n }))}</p></div>
    </div></div>`;
  box.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openPlayer(+b.dataset.open));
  box.querySelectorAll('[data-rv]').forEach(b => b.onclick = () => {
    const k = b.dataset.rv, ids = k === 'best' ? R.best.xi : R.dream.xi;
    const order = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
    const rows = [...ids].sort((a, b) => order[byId.get(a)?.pos] - order[byId.get(b)?.pos]);
    openModal(`<h2 id="mTitle">${esc(t(k === 'best' ? 'revBestT' : 'revDreamT', { g: R.gw }))}</h2>
      <p class="lbl">${esc(t(k === 'best' ? 'revBestL' : 'revDreamL'))}</p>
      ${rows.map(i => { const p = byId.get(i); return `<button class="prow" data-open="${i}">${p ? shirt(p.team, p.pos === 'GK') : ''}<span><span class="n">${nm(i)}${k === 'best' && i === R.best.cap ? ' (C)' : ''}</span><span class="m">${p ? esc(posL(p.pos)) + ' · ' + esc(short(p.team)) : ''}</span></span><span class="r">${k === 'best' ? `${esc(t('revPredS'))} ${f1(pred.get(i) || 0)}<br>` : ''}<b>${pts.get(i) || 0} ${esc(t('pts'))}</b></span></button>`; }).join('')}
      <p class="lbl" style="margin-top:10px">${esc(t('revTotal', { n: k === 'best' ? R.best.pts : R.dream.pts }))}</p>`);
    $('#mBody').querySelectorAll('[data-open]').forEach(x => x.onclick = () => openPlayer(+x.dataset.open));
  });
}


/* ---------- guided tips: a bubble with an arrow pointing at a feature, shown once ---------- */
const TIPS = store.get('tips', {});
const TIP_ORDER = ['drag', 'cols'];
const TIP_DEF = {
  drag: { target: () => $('#tbTeam tbody tr .pn'), title: () => t('tipDragT'), text: () => t(matchMedia('(pointer: coarse)').matches ? 'tipDragM' : 'tipDrag'), demo: true },
  cols: { target: () => $('#tbTeam [data-cols]'), title: () => t('tipColsT'), text: () => t('tipCols') },
};
let TIP = null, tipObs = null;
function queueTips() {
  if (VIEW !== 'team' || TIP) return;
  const id = TIP_ORDER.find(k => !TIPS[k]); if (!id) return;
  const el = TIP_DEF[id].target(); if (!el) return;
  tipObs?.disconnect();
  tipObs = new IntersectionObserver(es => {
    if (!es.some(e => e.isIntersecting && e.intersectionRatio > .6)) return;
    tipObs.disconnect(); tipObs = null;
    setTimeout(() => { if (!$('#modal:not([hidden])') && !DRAG.st && !$('#consent')) showTip(id); else setTimeout(queueTips, 1500); }, 350);
  }, { threshold: [.6] });
  tipObs.observe(el);
}
function showTip(id) {
  closeTip();
  const d = TIP_DEF[id], n = TIP_ORDER.indexOf(id) + 1;
  const b = document.createElement('div'); b.className = 'tip'; b.setAttribute('role', 'dialog'); b.setAttribute('aria-labelledby', 'tipT');
  b.innerHTML = `<i class="tiparrow" aria-hidden="true"></i><small>${esc(t('tipStep', { n, t: TIP_ORDER.length }))}</small><b id="tipT">${esc(d.title())}</b><p>${esc(d.text())}</p>
    <div class="tipbtn"><button class="lnk" data-tip="skip">${esc(t('skipTips'))}</button><button class="btn pri sm" data-tip="ok">${esc(t('gotIt'))}</button></div>`;
  document.body.appendChild(b);
  let demo = null;
  if (d.demo) {
    const src = byId.get(+d.target().dataset.open);
    demo = document.createElement('div'); demo.className = 'tipdemo'; demo.setAttribute('aria-hidden', 'true');
    demo.innerHTML = `<span class="chip2">${src ? shirt(src.team, src.pos === 'GK') + `<b>${esc(src.web)}</b>` : ''}</span><svg class="hand" viewBox="0 0 24 24" width="30" height="30"><path fill="#fff" stroke="#10201a" stroke-width="1.3" stroke-linejoin="round" d="M9 11V4.5a1.5 1.5 0 0 1 3 0V10h.5V8.5a1.5 1.5 0 0 1 3 0V10h.5V9a1.5 1.5 0 0 1 3 0v6.5c0 3-2.2 5.5-5.5 5.5h-1.2c-1.8 0-3.2-.8-4.2-2.2L5 14.6a1.4 1.4 0 0 1 2.2-1.8L9 14.5z"/></svg>`;
    document.body.appendChild(demo);
  }
  TIP = { id, b, demo, el: null };
  b.onclick = e => { const k = e.target.closest('[data-tip]')?.dataset.tip; if (!k) return;
    if (k === 'skip') TIP_ORDER.forEach(x => { TIPS[x] = 1; }); else TIPS[id] = 1;
    store.set('tips', TIPS); closeTip(); if (id === 'cols' || k === 'skip') $$('.newtag').forEach(x => x.remove()); setTimeout(queueTips, 400); };
  placeTip(); b.querySelector('[data-tip="ok"]').focus({ preventScroll: true });
}
function placeTip() {
  if (!TIP) return;
  const el = TIP_DEF[TIP.id].target();
  if (TIP.el !== el) { TIP.el?.classList.remove('tiptarget'); el?.classList.add('tiptarget'); TIP.el = el; }
  if (!el || VIEW !== 'team') { TIP.b.hidden = true; if (TIP.demo) TIP.demo.hidden = true; requestAnimationFrame(placeTip); return; }
  TIP.b.hidden = false;
  const r = el.getBoundingClientRect(), w = TIP.b.offsetWidth, h = TIP.b.offsetHeight;
  const below = r.bottom + 14 + h < innerHeight || r.top - 14 - h < 0;
  const left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  TIP.b.style.left = left + scrollX + 'px';
  TIP.b.style.top = (below ? r.bottom + 14 : r.top - 14 - h) + scrollY + 'px';
  TIP.b.classList.toggle('above', !below);
  TIP.b.querySelector('.tiparrow').style.left = Math.max(14, Math.min(w - 26, r.left + r.width / 2 - left - 6)) + 'px';
  if (TIP.demo) {
    // animate from the list row toward the pitch (or toward where it is, if it's off screen)
    const pr = $('#pitch')?.getBoundingClientRect();
    let tx = r.left - 40, ty = r.top - 150;
    if (pr) { const cx = pr.left + pr.width / 2, cy = pr.top + pr.height / 2, dx = cx - r.left, dy = cy - r.top, len = Math.hypot(dx, dy), k = Math.min(1, 380 / len); tx = r.left + dx * k; ty = r.top + dy * k; }
    TIP.demo.hidden = false;
    TIP.demo.style.left = r.left + scrollX + 'px'; TIP.demo.style.top = r.top + scrollY + 'px';
    TIP.demo.style.setProperty('--dx', (tx - r.left) + 'px'); TIP.demo.style.setProperty('--dy', (ty - r.top) + 'px');
  }
  requestAnimationFrame(placeTip);
}
function closeTip() {
  if (!TIP) return;
  TIP.b.remove(); TIP.demo?.remove(); TIP.el?.classList.remove('tiptarget'); TIP = null;
}

/* ---------- drag and drop on My team ----------
   Drag a player from the list onto the pitch to add him (or onto a squad player in the same position
   to transfer), or drag between the pitch and the bench to make a substitution. Mouse: drag straight
   away. Touch: press and hold a moment, then drag, so normal scrolling still works. */
const DRAG = { st: null };
function dropPlan(src, el) {
  if (!el) return null;
  const p = byId.get(src.id);
  if (src.kind === 'pool') {
    const tray = el.closest('[data-tray-pl]');
    if (tray) {
      const o = byId.get(+tray.dataset.trayPl), a = canAct(p, { mode: 'swap', pos: o.pos, budget: S.bank + o.price, out: o });
      if (!a) return { ok: false, el: tray, why: t('tInSquad', { n: p.web }) };
      return a.ok ? { ok: true, el: tray, label: t('dSwap', { a: o.web, b: p.web }), run: () => { V.out = o.id; doAct(p.id); } } : { ok: false, el: tray, why: a.why };
    }
    if (el.closest('[data-tray-add]')) {
      const z = el.closest('[data-tray-add]'), a = canAct(p, { mode: 'add', budget: S.bank });
      if (!a) return { ok: false, el: z, why: S.squad.includes(p.id) ? t('tInSquad', { n: p.web }) : t('tRoom', { p: posL(p.pos) }) };
      return a.ok ? { ok: true, el: z, label: t('dAdd', { n: p.web }), run: () => { V.out = null; doAct(p.id); } } : { ok: false, el: z, why: a.why };
    }
    const slot = el.closest('[data-slot]'), card = el.closest('#pitch [data-pl], #bench [data-pl]'), onPitch = el.closest('#pitch');
    if (card) {
      const o = byId.get(+card.dataset.pl);
      if (o.pos !== p.pos) return { ok: false, el: card, why: t('dPos', { p: posL(o.pos) }) };
      const a = canAct(p, { mode: 'swap', pos: o.pos, budget: S.bank + o.price, out: o });
      if (!a) return { ok: false, el: card, why: t('tInSquad', { n: p.web }) };
      return a.ok ? { ok: true, el: card, label: t('dSwap', { a: o.web, b: p.web }), run: () => { V.out = o.id; doAct(p.id); } } : { ok: false, el: card, why: a.why };
    }
    if ((slot || onPitch) && !complete()) {
      const a = canAct(p, { mode: 'add', budget: S.bank });
      // dropping anywhere on the pitch adds him to his own position
      const tgt = (slot && slot.dataset.slot === p.pos ? slot : null) || $(`#pitch [data-slot="${p.pos}"]`) || onPitch;
      if (!a) return { ok: false, el: tgt, why: S.squad.includes(p.id) ? t('tInSquad', { n: p.web }) : t('tRoom', { p: posL(p.pos) }) };
      return a.ok ? { ok: true, el: tgt, label: t('dAdd', { n: p.web }), run: () => { V.out = null; doAct(p.id); } } : { ok: false, el: tgt, why: a.why };
    }
    return null;
  }
  const card = el.closest('#pitch [data-pl], #bench [data-pl]');
  if (!card || +card.dataset.pl === src.id || !complete()) return null;
  const b = +card.dataset.pl, aIn = S.xi.includes(src.id), bIn = S.xi.includes(b);
  if (aIn === bIn) return { ok: false, el: card, why: t('dBoth') };
  if (!canSwap(src.id, b)) return { ok: false, el: card, why: t('tFormation') };
  return { ok: true, el: card, label: t('dSub', { a: byId.get(aIn ? src.id : b).web, b: byId.get(aIn ? b : src.id).web }), run: () => { V.swap = true; V.sel = src.id; onPitchClick(b); } };
}
function dragStart(st, x, y) {
  st.active = true;
  if (TIP?.id === 'drag') { TIPS.drag = 1; store.set('tips', TIPS); closeTip(); setTimeout(queueTips, 1500); }
  const p = byId.get(st.id);
  const g = document.createElement('div'); g.className = 'dragghost'; g.setAttribute('aria-hidden', 'true');
  g.innerHTML = `${shirt(p.team, p.pos === 'GK')}<b>${esc(p.web)}</b><small></small>`;
  document.body.appendChild(g); st.ghost = g;
  document.body.classList.add('dragging');
  // show every place this player can go
  $$('#pitch [data-pl], #bench [data-pl], #pitch [data-slot]').forEach(el => { const r = dropPlan(st, el); if (r?.ok && r.el === el) el.classList.add('dz-ok'); });
  if (st.kind === 'pool' && !complete()) $('#pitch').classList.add('dz-area');
  if (st.kind === 'pool') {   // drop tray at the top of the screen, for when the pitch is out of view
    const same = S.squad.filter(i => byId.get(i).pos === p.pos), room = !complete() && same.length < QUOTA[p.pos];
    const tr = document.createElement('div'); tr.id = 'dropTray'; tr.className = 'droptray';
    tr.innerHTML = `${room ? `<div class="tz add" data-tray-add><b>+</b><span>${esc(t('dAddTray', { p: posL(p.pos) }))}</span></div>` : ''}${same.map(i => { const o = byId.get(i); return `<div class="tz" data-tray-pl="${i}">${shirt(o.team, o.pos === 'GK')}<span>${esc(o.web)}</span></div>`; }).join('')}${!room && !same.length ? `<div class="tz none"><span>${esc(t('tRoom', { p: posL(p.pos) }))}</span></div>` : ''}`;
    document.body.appendChild(tr);
    tr.querySelectorAll('.tz').forEach(z => { const r = dropPlan(st, z); if (r?.ok) z.classList.add('dz-ok'); });
  }
  if (navigator.vibrate && st.touch) navigator.vibrate(12);
  dragMove(st, x, y);
}
function dragMove(st, x, y) {
  st.lx = x; st.ly = y;
  st.ghost.style.transform = st.touch ? `translate(${x - 60}px, ${y - 90}px)` : `translate(${x + 14}px, ${y + 14}px)`;   // above the finger on touch
  st.ghost.hidden = true; const under = document.elementFromPoint(x, y); st.ghost.hidden = false;
  const plan = dropPlan(st, under);
  if (st.hover && st.hover !== plan?.el) st.hover.classList.remove('dz-hover', 'dz-bad');
  st.plan = plan; st.hover = plan?.el || null;
  if (plan) plan.el.classList.add(plan.ok ? 'dz-hover' : 'dz-bad');
  st.ghost.querySelector('small').textContent = plan ? (plan.ok ? plan.label : plan.why) : (st.kind === 'pool' ? t('dHint') : t('dHintSub'));
  st.ghost.classList.toggle('bad', !!plan && !plan.ok);
  // keep the pitch in view while dragging from the list on small screens
  const trayH = $('#dropTray')?.offsetHeight || 0;
  if (y > trayH && y < trayH + 60) scrollBy(0, -18); else if (y > innerHeight - 60) scrollBy(0, 18);
}
function dragEnd(commit) {
  const st = DRAG.st; DRAG.st = null;
  if (!st) return;
  clearTimeout(st.hold);
  if (!st.active) return;
  st.ghost.remove(); document.body.classList.remove('dragging'); $('#dropTray')?.remove();
  $$('.dz-ok, .dz-hover, .dz-bad').forEach(el => el.classList.remove('dz-ok', 'dz-hover', 'dz-bad'));
  $('#pitch')?.classList.remove('dz-area');
  DRAG.suppress = { t: Date.now(), x: st.lx, y: st.ly };   // swallow only the click this drop produces
  if (commit && st.plan) { if (st.plan.ok) st.plan.run(); else toast(st.plan.why, 1); }
}
document.addEventListener('pointerdown', e => {
  if (VIEW !== 'team' || e.button > 0 || DRAG.st) return;
  const card = e.target.closest('#pitch [data-pl], #bench [data-pl]');
  const row = !card && e.target.closest('#tbTeam tbody tr');
  const nameEl = row && row.querySelector('[data-open]');
  if (!card && !nameEl) return;
  if (row && e.target.closest('input, button, a')) return;
  const st = { id: +(card ? card.dataset.pl : nameEl.dataset.open), kind: card ? 'squad' : 'pool', x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', active: false, pid: e.pointerId };
  DRAG.st = st;
  if (st.touch) st.hold = setTimeout(() => { if (DRAG.st === st) dragStart(st, st.x, st.y); }, 280);
});
document.addEventListener('pointermove', e => {
  const st = DRAG.st; if (!st || e.pointerId !== st.pid) return;
  if (!st.active) {
    const far = Math.hypot(e.clientX - st.x, e.clientY - st.y) > 8;
    if (st.touch) { if (far) dragEnd(false); return; }     // moved before the hold: it's a scroll
    if (far) dragStart(st, e.clientX, e.clientY); else return;
  }
  e.preventDefault();
  dragMove(st, e.clientX, e.clientY);
});
document.addEventListener('touchmove', e => { if (DRAG.st?.active) e.preventDefault(); }, { passive: false });
document.addEventListener('pointerup', e => { if (DRAG.st && e.pointerId === DRAG.st.pid) dragEnd(true); });
document.addEventListener('pointercancel', () => dragEnd(false));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && DRAG.st) dragEnd(false); });
document.addEventListener('click', e => { const s = DRAG.suppress; if (s && Date.now() - s.t < 400 && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 12) { e.stopPropagation(); e.preventDefault(); } DRAG.suppress = null; }, true);
document.addEventListener('contextmenu', e => { if (DRAG.st?.active) e.preventDefault(); });

/* ---------- player modal ---------- */
function spark(h) {
  if (!h || h.length < 2) return `<p class="empty">${esc(t('noHist'))}</p>`;
  const W = 600, H = 110, pad = 26, xs = h.map(x => Date.parse(x[0])), ys = h.map(x => x[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs, x0 + 1), y0 = Math.min(...ys) - .1, y1 = Math.max(...ys) + .1;
  const X = v => pad + (v - x0) / (x1 - x0) * (W - pad * 2), Y = v => H - 18 - (v - y0) / (y1 - y0) * (H - 34);
  let d = ''; h.forEach((r, i) => { d += i ? `H${X(xs[i])}V${Y(r[1])}` : `M${X(xs[i])} ${Y(r[1])}`; }); d += `H${W - pad}`;
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('priceHist'))}"><path d="${d}" fill="none" stroke="var(--acc)" stroke-width="3"/>${h.map((r, i) => `<circle cx="${X(xs[i])}" cy="${Y(r[1])}" r="4" fill="var(--acc)"/><text x="${X(xs[i])}" y="${Y(r[1]) - 8}" font-size="12" text-anchor="middle" fill="currentColor">£${r[1].toFixed(1)}</text>`).join('')}<text x="${pad}" y="${H - 2}" font-size="11" fill="var(--mute)">${esc(h[0][0])}</text><text x="${W - pad}" y="${H - 2}" font-size="11" fill="var(--mute)" text-anchor="end">${esc(t('today'))}</text></svg>`;
}
function rankIn(p, key) {
  const g = D.players.filter(x => x.pos === p.pos && x.min > 0);
  return { r: g.filter(x => x[key] > p[key]).length + 1, n: g.length };
}
function openPlayer(id, full) {
  const p = byId.get(id), tm = T.get(p.team), mine = S.squad.includes(id), inXI = mine && S.xi.includes(id), done = complete();
  let acts = '';
  if (mine && !done) acts = `<button class="btn pri" data-m="remove" data-id="${id}">${esc(t('remove'))}</button>`;
  else if (mine) acts = `<button class="btn pri" data-m="out" data-id="${id}">${esc(t('transferOut'))}</button><button class="btn" data-m="swap" data-id="${id}">${esc(inXI ? t('toBench') : t('toXI'))}</button>` +
      (inXI && S.cap !== id ? `<button class="btn" data-m="cap" data-id="${id}">${esc(t('makeC'))}</button>` : '') + (inXI && S.vc !== id && S.cap !== id ? `<button class="btn" data-m="vc" data-id="${id}">${esc(t('makeV'))}</button>` : '');
  else { const a = canAct(p); if (a?.ok) acts = `<button class="btn pri" data-m="act" data-id="${id}">${esc(V.out ? t('bringIn', { n: byId.get(V.out).web }) : t('addSquad'))}</button>`; else if (a) acts = `<span class="lbl">${esc(a.why)}</span>`; }
  if (ACC.on) acts += `<button class="btn" data-m="watch" data-id="${id}">${watching(id) ? '★ ' + esc(t('watching')) : '☆ ' + esc(t('watch'))}</button>`;
  const nw = p.news ? `<p class="news ${['i', 's', 'u', 'n'].includes(p.status) ? 'bad' : ''}">${esc(p.news)}</p>` : '';
  const key = k => { const r = rankIn(p, k); return `<div><small>${esc(colL(k))}</small><b>${k === 'sel' ? f1(p.sel) + '%' : f1(p[k])}</b><em>${esc(t('rankOf', { r: r.r, n: r.n, p: posL(p.pos) }))}</em></div>`; };
  const rec = (p.rec || []).slice(-5);
  const mxp = Math.max(8, ...rec.map(r => r[1]));
  const last = rec.length ? `<div class="form5">${rec.map(r => `<div class="fg"><i style="height:${Math.round(Math.max(22, r[1] / mxp * 96))}px" class="${r[1] >= 6 ? 'hi' : r[1] >= 3 ? 'mid' : 'lo'}"><b>${r[1]}</b></i><small>GW${r[0]}</small><small>${esc(short(r[3]))} ${r[4] ? 'H' : 'A'}</small><small>${esc(t('minShort', { m: r[2] }))}</small></div>`).join('')}</div>` : `<p class="empty">${esc(t('noRecent'))}</p>`;
  const next5 = HZ.slice(0, 5).map(g => { const xs = gwFx(p.team, g); return `<div class="d${xs.length ? xs[0].d || 3 : 3}"><small>GW${g}</small>${xs.length ? esc(xs.map(fxLabel).join(' + ')) : esc(t('blank'))}<em>${f1(p.xp[g])} ${esc(t('pts'))}</em></div>`; }).join('');
  let more = '';
  if (full) {
    const groups = [...new Set(COLS.map(c => c[1]))].filter(g => g !== 'Predictions');
    more = `<div class="sg wide"><div><small>${esc(t('predGw', { g: NEXT }))}</small><b>${f1(p.xp1)}</b></div><div><small>${esc(t('pred5'))}</small><b>${f1(p.xp5)}</b></div><div><small>${esc(t('chance60'))}</small><b>${Math.round(p.p60 * 100)}%</b></div></div>` +
      groups.map(g => `<div class="sec">${esc(t('g.' + g))}</div><div class="sg">${COLS.filter(c => c[1] === g).map(c => `<div><small>${esc(colL(c[0]))}</small><b>${fmt(c[0], p[c[0]])}</b></div>`).join('')}</div>`).join('') +
      `<div class="sec">${esc(t('priceHist'))}</div>${spark(D.prices.history[id])}`;
  }
  openModal(`<div class="ph" style="--club:${(KIT[short(p.team)] || {}).b || '#555'}">${shirt(p.team)}<div><h2 id="mTitle">${esc(p.web)}</h2><p>${esc(tm?.name)} · ${esc(posL(p.pos))} · ${money(p.price)} ${rateChip(p)}</p></div></div>${nw}
    ${acts ? `<div class="acts top">${acts}</div>` : ''}
    <div class="sec">${esc(t('keyStats'))}</div><div class="sg keys">${key('ppg')}${key('form')}${key('sel')}<div><small>${esc(t('predGw', { g: NEXT }))}</small><b>${f1(p.xp1)}</b><em>${esc(t('rankOf', { ...rankIn(p, 'xp1'), p: posL(p.pos) }).replace('{r}', ''))}</em></div></div>
    <div class="sec">${esc(t('lastGames'))}</div>${last}
    <div class="sec">${esc(t('next5'))}</div><div class="strip">${next5}</div>
    ${more}
    <div class="acts center"><button class="btn ${full ? '' : 'dark'}" data-m="${full ? 'less' : 'full'}" data-id="${id}">${esc(full ? t('lessProfile') : t('fullProfile'))}</button></div>`);
  if (full) $('.sheet').scrollIntoView?.({ block: 'start' });
}
$('#mBody').addEventListener('click', e => {
  const b = e.target.closest('[data-m]'); if (!b) return;
  const id = +b.dataset.id, k = b.dataset.m, p = byId.get(id);
  if (k === 'full' || k === 'less') return openPlayer(id, k === 'full');
  if (k === 'watch') return toggleWatch(id);
  closeModal();
  if (k === 'act') return doAct(id);
  if (k === 'remove') { snap(); S.squad = S.squad.filter(i => i !== id); S.bank = Math.round((S.bank + p.price) * 10) / 10; saveTeam(); drawTeam(); return toast(t('tRemoved', { n: p.web })); }
  if (k === 'out') { V.out = id; V.sel = id; if (VIEW !== 'team') location.hash = 'team'; else drawTeam(); return toast(t('tPick', { p: posL(p.pos), n: p.web })); }
  if (k === 'swap') { V.swap = true; V.sel = id; drawTeam(); return toast(t('tSwapWho', { n: p.web })); }
  if (k === 'cap') { snap(); if (S.vc === id) S.vc = S.cap; S.cap = id; }
  if (k === 'vc') { snap(); S.vc = id; }
  saveTeam(); drawTeam();
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('[data-open]')) openPlayer(+e.target.dataset.open); });

function openCompare() {
  const ps = [...CMP].map(i => byId.get(i)), col = ['var(--acc)', 'var(--brand2)', 'var(--sky)', 'var(--acc2)'];
  const keys = ['xp1', 'xp5', 'tp', 'form', 'ppg', 'min', 'g', 'a', 'xg', 'xa', 'xgi', 'cs', 'bon', 'bps', 'ict', 'dc', 'sel', 'price'];
  const rows = keys.map(k => { const vals = ps.map(p => p[k]); const mx = Math.max(...vals, 1e-9);
    return `<div class="row"><span class="lbl">${esc(colL(k))}</span><div class="bars">${ps.map((p, i) => `<div class="bar" style="width:${Math.max(8, vals[i] / mx * 100)}%;background:${col[i]}">${fmt(k, p[k])}</div>`).join('')}</div></div>`; }).join('');
  openModal(`<h2 id="mTitle" style="margin-bottom:10px">${esc(t('comparePlayers'))}</h2><div class="legend" style="margin:0 0 12px">${ps.map((p, i) => `<span style="display:flex;gap:6px;align-items:center"><i style="background:${col[i]};width:14px;height:14px;padding:0;border-radius:4px"></i><b>${esc(p.web)}</b> ${esc(short(p.team))} ${rateChip(p)}</span>`).join(' ')}</div>
  <div class="sec">${esc(t('nextFix', { n: Math.min(5, HZ.length) }))}</div><div class="scroll"><table class="tick">${ps.map(p => `<tr><td>${esc(p.web)}</td>${HZ.slice(0, 5).map(g => { const x = gwFx(p.team, g)[0]; return `<td><div class="d${x ? x.d || 3 : 3}">${x ? esc(fxLabel(x)) : esc(t('blank'))}<br>${f1(p.xp[g])}</div></td>`; }).join('')}</tr>`).join('')}</table></div>
  <div class="sec">${esc(t('stats'))}</div><div class="cmp">${rows}</div>`);
}

/* ---------- view: players ---------- */
function renderPlayers() {
  $('#app').innerHTML = `<div class="head"><div><h1>${esc(t('playersTitle'))}</h1><p>${esc(t('playersSub'))}</p></div></div><div class="card" id="tbPlayers"></div>`;
  TB.players = makeBrowser('players', { pick: false, per: 50, cols: ['price', 'sel', 'form', 'tp', 'gwp', 'xgi', 'xp1', 'xp5', 'rate'] });
  TB.players.mount($('#tbPlayers'));
}

/* ---------- view: fixtures ---------- */
let FGW = null, TN = store.get('tn', 3);
const fmtKo = ko => ko ? new Date(ko).toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' }) : '';
const fmtDay = ko => ko ? new Date(ko).toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long' }) : t('tbc');
function outcome(xh, xa, f) {
  if (f && f.ph != null) return { h: f.ph, d: f.pd, a: f.pa, score: f.ps };   // from the data build's model
  const pois = (k, m) => Math.exp(-m) * m ** k / [1, 1, 2, 6, 24, 120, 720, 5040, 40320][k];
  let h = 0, d = 0, a = 0; const cells = [];
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const p = pois(i, xh) * pois(j, xa); cells.push([i, j, p]); if (i > j) h += p; else if (i === j) d += p; else a += p; }
  // Predicted score: first the likeliest result (a near coin-flip counts as a draw), then the likeliest score with that result.
  const r = Math.abs(h - a) < 0.08 ? 0 : (h > a ? 1 : -1);
  const best = cells.filter(([i, j]) => Math.sign(i - j) === r).reduce((x, y) => y[2] > x[2] ? y : x);
  return { h, d, a, score: best };
}
function matchHeat(f) { return D.players.filter(p => p.team === f.h || p.team === f.a).reduce((s, p) => s + p.sel, 0); }
function renderFixtures() {
  FGW = FGW && HZ.includes(FGW) ? FGW : HZ[0];
  const fx = D.fixtures.filter(f => f.gw === FGW).sort((a, b) => (a.ko || '').localeCompare(b.ko || ''));
  const days = []; fx.forEach(f => { const d = fmtDay(f.ko); let g = days.find(x => x[0] === d); if (!g) days.push(g = [d, []]); g[1].push(f); });
  const clubs = D.teams.map(x => x.id).sort((a, b) => avgD(a, TN) - avgD(b, TN));
  const open = fx.filter(f => !f.fin);
  const hero = open.length ? open.reduce((a, b) => matchHeat(b) > matchHeat(a) ? b : a) : null;
  const pct = v => Math.round(v * 100);
  const row = f => { const o = outcome(f.xh, f.xa, f); const kc = id => { const k = KIT[short(id)] || { b: '#888', c: '#888' }; return /^#f{3}(f{3})?$/i.test(k.b) ? k.c : k.b; };
    return `<button class="mrow" data-fx="${f.id}" style="--h:${kc(f.h)};--a:${kc(f.a)}">
      <span class="mt">${f.fin ? `<b class="ftag">${esc(t('ft'))}</b>` : `<b>${fmtKo(f.ko)}</b>`}</span>
      <span class="mteams2"><span class="mside">${shirt(f.h)}<span class="mname">${esc(T.get(f.h).name)}</span><b class="mg">${f.fin ? f.hs : o.score[0]}</b></span><span class="mside">${shirt(f.a)}<span class="mname">${esc(T.get(f.a).name)}</span><b class="mg">${f.fin ? f.as : o.score[1]}</b></span></span>
      <span class="mprob" aria-label="${esc(t('homeWin'))} ${pct(o.h)}%, ${esc(t('draw'))} ${pct(o.d)}%, ${esc(t('awayWin'))} ${pct(o.a)}%"><span class="pbar"><i style="width:${pct(o.h)}%;background:var(--h)"></i><i style="width:${pct(o.d)}%" class="dr"></i><i style="width:${pct(o.a)}%;background:var(--a)"></i></span><small>${pct(o.h)}% · ${pct(o.d)}% · ${pct(o.a)}%</small>${f.fin ? '' : `<small class="mxg">xG ${f1(f.xh)} – ${f1(f.xa)}</small>`}</span>
      <span class="mgo"><span class="mgt">${esc(t('seePred'))}</span> <span aria-hidden="true">›</span></span></button>`; };
  let heroHtml = '';
  if (hero) { const o = outcome(hero.xh, hero.xa, hero); const kc = id => { const k = KIT[short(id)] || { b: '#888', c: '#888' }; return /^#f{3}(f{3})?$/i.test(k.b) ? k.c : k.b; };
    heroHtml = `<button class="hero" data-fx="${hero.id}" style="--h:${kc(hero.h)};--a:${kc(hero.a)}"><span class="htag">${esc(t('matchWeek'))}</span>
      <span class="hteam">${shirt(hero.h)}<b>${esc(T.get(hero.h).name)}</b></span>
      <span class="hmid"><small>${esc(fmtDay(hero.ko))} · ${fmtKo(hero.ko)}</small><span class="hsc">${o.score[0]} – ${o.score[1]}</span><small>${esc(t('likely'))} · xG ${f1(hero.xh)} – ${f1(hero.xa)}</small><span class="pbar big"><i style="width:${pct(o.h)}%;background:var(--h)"></i><i style="width:${pct(o.d)}%" class="dr"></i><i style="width:${pct(o.a)}%;background:var(--a)"></i></span><small>${esc(t('homeWin'))} ${pct(o.h)}% · ${esc(t('draw'))} ${pct(o.d)}% · ${esc(t('awayWin'))} ${pct(o.a)}%</small><span class="btn pri">${esc(t('seePred'))} ›</span></span>
      <span class="hteam">${shirt(hero.a)}<b>${esc(T.get(hero.a).name)}</b></span></button>`; }
  $('#app').innerHTML = `<div class="predictor"><span class="excl big">${esc(t('exclusive'))}</span><div><h2><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4z"/></svg> ${esc(t('predictor'))}</h2><p>${esc(t('predictorText'))}</p></div></div>
  <div class="head"><div><h1>${esc(t('fxTitle'))}</h1><p>${esc(t('fxSub'))}</p></div><div class="seg" id="gwSeg">${HZ.map(g => `<button data-g="${g}" aria-pressed="${g === FGW}">GW${g}</button>`).join('')}</div></div>
  ${heroHtml}
  ${days.map(([d, fs]) => `<h2 class="day"><span>${esc(d)}</span></h2><div class="mlist">${fs.map(row).join('')}</div>`).join('') || `<p class="empty">${esc(t('noFx'))}</p>`}
  <div class="head" style="margin-top:32px"><div><h2 style="font-size:28px">${esc(t('fdrTitle'))}</h2><p>${esc(t('fdrSub', { n: TN }))}</p></div><div class="seg" id="tnSeg">${[3, 5, HZ.length].filter((v, i, a) => a.indexOf(v) === i).map(n => `<button data-n="${n}" aria-pressed="${n === TN}">${esc(t('nextN', { n }))}</button>`).join('')}</div></div>
  <div class="card scroll"><table class="tick"><thead><tr><th style="text-align:left">${esc(t('club'))}</th>${HZ.map(g => `<th>GW${g}</th>`).join('')}<th>${esc(t('avg'))}</th></tr></thead><tbody>${clubs.map(c => `<tr><td>${esc(T.get(c).name)}</td>${HZ.map((g, i) => { const xs = gwFx(c, g); return `<td><div class="d${xs[0]?.d || 3}" style="${i >= TN ? 'opacity:.35' : ''}">${xs.length ? esc(xs.map(x => short(x.opp) + (x.home ? ' (H)' : ' (A)')).join(' + ')) : esc(t('blank'))}</div></td>`; }).join('')}<td class="num">${f1(avgD(c, TN))}</td></tr>`).join('')}</tbody></table></div>`;
  $('#gwSeg').onclick = e => { const b = e.target.closest('button'); if (b) { FGW = +b.dataset.g; renderFixtures(); } };
  $('#tnSeg').onclick = e => { const b = e.target.closest('button'); if (b) { TN = +b.dataset.n; store.set('tn', TN); renderFixtures(); } };
  $('#app').onclick = e => { const m = e.target.closest('[data-fx]'); if (m) openMatch(+m.dataset.fx); };
}
function openMatch(fid) {
  const f = D.fixtures.find(x => x.id === fid), o = outcome(f.xh, f.xa, f);
  const side = (team, cs) => {
    const ps = D.players.filter(p => p.team === team && (p.xpf[fid] ?? 0) > 0.4).sort((a, b) => (b.xpf[fid] || 0) - (a.xpf[fid] || 0)).slice(0, 14);
    const miss = D.players.filter(p => p.team === team && p.status !== 'a' && p.news && p.sel > 1);
    return `<div class="card"><h3 style="font-size:20px;margin-bottom:2px">${esc(T.get(team).name)}</h3><p class="lbl" style="margin:0 0 8px">${esc(t('csChance', { p: Math.round(cs * 100) }))}</p>
      ${ps.map(p => `<button class="prow" data-open="${p.id}">${shirt(p.team, p.pos === 'GK')}<span><span class="n">${esc(p.web)} ${rateChip(p)}</span><span class="m">${esc(posL(p.pos))} · ${money(p.price)} · ${esc(t('play60', { p: Math.round(p.p60 * 100) }))}</span></span><span class="r"><b>${f1(p.xpf[fid])}</b><br>${esc(t('pts'))}</span></button>`).join('') || `<p class="empty">${esc(t('noPred'))}</p>`}
      ${miss.length ? `<p class="lbl" style="margin:10px 0 0">${esc(t('missing'))} ${miss.map(p => esc(p.web)).join(', ')}</p>` : ''}</div>`;
  };
  openModal(`<div class="mhead"><span>${shirt(f.h)}<br><b>${esc(T.get(f.h).name)}</b></span><span><span class="tme">GW${f.gw} · ${esc(fmtDay(f.ko))} · ${fmtKo(f.ko)}</span><br><span class="sc" id="mTitle">${o.score[0]} – ${o.score[1]}</span><br><span class="tme">${esc(t('predGoals', { a: f1(f.xh), b: f1(f.xa) }))}</span></span><span>${shirt(f.a)}<br><b>${esc(T.get(f.a).name)}</b></span></div>
  <div class="probs" aria-hidden="true"><i style="width:${o.h * 100}%;background:var(--brand2)"></i><i style="width:${o.d * 100}%;background:var(--mute)"></i><i style="width:${o.a * 100}%;background:var(--acc)"></i></div>
  <div class="probl"><span>${esc(t('homeWin'))} ${Math.round(o.h * 100)}%</span><span>${esc(t('draw'))} ${Math.round(o.d * 100)}%</span><span>${esc(t('awayWin'))} ${Math.round(o.a * 100)}%</span></div>
  ${f.top ? `<div class="mextra"><span><b>${esc(t('likelyScores'))}</b> ${f.top.map(([i, j, p]) => `${i}-${j} <small>${Math.round(p * 100)}%</small>`).join(' · ')}</span><span><b>${esc(t('over25'))}</b> ${Math.round(f.o25 * 100)}%</span><span><b>${esc(t('btts'))}</b> ${Math.round(f.btts * 100)}%</span></div>` : ''}
  <div class="legend" style="margin:12px 0"><span class="chip r-buy">${esc(t('r.buy'))}</span> ${esc(t('buyL'))} <span class="chip r-consider">${esc(t('r.consider'))}</span> ${esc(t('considerL'))} <span class="chip r-avoid">${esc(t('r.avoid'))}</span> ${esc(t('avoidL'))}</div>
  <div class="mteams">${side(f.h, f.csh)}${side(f.a, f.csa)}</div>`, true);
}
$('#mBody').addEventListener('click', e => { const op = e.target.closest('.prow[data-open]'); if (op) openPlayer(+op.dataset.open); });

/* ---------- view: prices ---------- */
function renderPrices() {
  const up = D.players.filter(p => p.cc_gw > 0).sort((a, b) => b.sel - a.sel), down = D.players.filter(p => p.cc_gw < 0).sort((a, b) => b.sel - a.sel);
  const net = D.players.map(p => [p, p.tin_gw - p.tout_gw]), mx = Math.max(...net.map(n => Math.abs(n[1])), 1);
  const inn = [...net].sort((a, b) => b[1] - a[1]).slice(0, 12), outn = [...net].sort((a, b) => a[1] - b[1]).slice(0, 12);
  const season = [...D.players].sort((a, b) => b.cc_start - a.cc_start).slice(0, 10);
  const li = (p, right) => `<button class="prow" data-open="${p.id}">${shirt(p.team, p.pos === 'GK')}<span><span class="n">${esc(p.web)}</span><span class="m">${esc(short(p.team))} · ${esc(posL(p.pos))} · ${esc(t('owned', { p: f1(p.sel) }))}</span></span><span class="r">${right}</span></button>`;
  const pr = (p, n) => li(p, `<b class="${n > 0 ? 'up' : 'down'}">${n > 0 ? '+' : ''}${big(n)}</b><br>${money(p.price)}<div class="pressure ${n < 0 ? 'neg' : ''}"><i style="width:${Math.abs(n) / mx * 100}%"></i></div>`);
  $('#app').innerHTML = `<div class="head"><div><h1>${esc(t('pricesTitle'))}</h1><p>${esc(t('pricesSub'))}</p></div></div>
  <div class="kpis"><div class="kpi"><small>${esc(t('rose'))}</small><b class="up">${up.length}</b></div><div class="kpi"><small>${esc(t('fell'))}</small><b class="down">${down.length}</b></div><div class="kpi"><small>${esc(t('dataUpd'))}</small><b style="font-size:18px">${esc(new Date(D.meta.built).toLocaleString(LOC(), { weekday: 'short', hour: '2-digit', minute: '2-digit' }))}</b></div></div>
  ${alertsCard()}
  <div class="grid2">
    <div class="card"><h3>${esc(t('risers'))}</h3>${up.map(p => li(p, `<b class="up">+${p.cc_gw.toFixed(1)}</b><br>${money(p.price)}`)).join('') || `<p class="empty">${esc(t('noRise'))}</p>`}</div>
    <div class="card"><h3>${esc(t('fallers'))}</h3>${down.map(p => li(p, `<b class="down">${p.cc_gw.toFixed(1)}</b><br>${money(p.price)}`)).join('') || `<p class="empty">${esc(t('noFall'))}</p>`}</div>
    <div class="card"><h3>${esc(t('mostIn'))}</h3><p class="lbl" style="margin:0 0 4px">${esc(t('mostInSub'))}</p>${inn.map(([p, n]) => pr(p, n)).join('')}</div>
    <div class="card"><h3>${esc(t('mostOut'))}</h3><p class="lbl" style="margin:0 0 4px">${esc(t('mostOutSub'))}</p>${outn.map(([p, n]) => pr(p, n)).join('')}</div>
    <div class="card"><h3>${esc(t('seasonRise'))}</h3>${season.map(p => li(p, `<b class="up">+${p.cc_start.toFixed(1)}</b><br>${money(p.price)}`)).join('')}</div>
    <div class="card"><h3>${esc(t('priceHist'))}</h3><input id="prq" type="search" placeholder="${esc(t('histSearch'))}" aria-label="${esc(t('histSearch'))}" style="width:100%;margin-bottom:8px"><div id="prList"></div><div id="prChart"><p class="empty">${esc(t('histHint'))}</p></div></div>
  </div>`;
  $('#prq').oninput = e => { const q = e.target.value.trim().toLowerCase(); $('#prList').innerHTML = q.length < 2 ? '' : D.players.filter(p => (p.web + ' ' + p.name).toLowerCase().includes(q)).slice(0, 5).map(p => `<button class="btn sm" data-ph="${p.id}" style="margin:0 6px 6px 0">${esc(p.web)}</button>`).join(''); };
  bindAlertsCard();
  $('#app').onclick = e => {
    const b = e.target.closest('[data-ph]'); if (b) { const p = byId.get(+b.dataset.ph); $('#prChart').innerHTML = `<p class="big">${esc(p.web)} ${money(p.price)}</p>` + spark(D.prices.history[p.id]); return; }
    const op = e.target.closest('[data-open]'); if (op) openPlayer(+op.dataset.open);
  };
}

/* ---------- view: news ---------- */
let NMINE = store.get('nmine', false);
function stories() {
  const N = D.news, br = N.ban_rule || {}, out = [];
  const fresh = at => { if (!at) return 1; const days = (Date.now() - Date.parse(at)) / 864e5; return days <= 7 ? 1.7 : days <= 21 ? 1 : days <= 45 ? .55 : .3; };
  const add = (x, type, w, head, sub) => out.push({ id: x.id, team: x.team, pos: x.pos, type, score: w * fresh(x.at) * (num(x.sel) + 0.5), head, sub, at: x.at });
  N.injured.forEach(x => add(x, 'out', 1, t('hOut', { n: x.web }), x.news));
  N.doubtful.forEach(x => add(x, 'doubt', .85, t('hDoubt', { n: x.web, g: NEXT }), (x.chance != null ? t('chancePlay', { c: x.chance }) + ' ' : '') + String(x.news || '').replace(/\s*-\s*\d+% chance of playing\.?/i, '')));
  N.suspended.forEach(x => add(x, 'susp', .95, t('hSusp', { n: x.web }), x.news || ''));
  if (br.threshold) N.one_from_ban.forEach(x => add(x, 'ban', .35, t('hBan', { n: x.web }), t('banSub', { y: x.yc, g: br.until_gw })));
  D.players.filter(p => p.cc_gw > 0).forEach(p => add({ ...p, sel: p.sel }, 'rise', .55, t('hRise', { n: p.web, m: money(p.price) }), t('sOwned', { p: f1(p.sel) })));
  D.players.filter(p => p.cc_gw < 0).forEach(p => add({ ...p, sel: p.sel }, 'fall', .55, t('hFall', { n: p.web, m: money(p.price) }), t('sOwned', { p: f1(p.sel) })));
  (N.notes || []).forEach(n => { const p = byId.get(n.player_id); out.push({ id: p?.id, team: p?.team, pos: p?.pos, type: 'note', score: 1e6, head: p ? p.web : t('notes'), sub: n.text, at: null }); });
  return out.sort((a, b) => b.score - a.score);
}
const num = v => Number(v) || 0;
const KIND = { out: 'kOut', doubt: 'kDoubt', susp: 'kSusp', ban: 'kBan', rise: 'kRise', fall: 'kFall', note: 'kNote' };
function poster(x, size) {
  const k = KIT[short(x.team)] || { b: '#2a4a3c', s: '#1b3329' };
  return `<div class="poster ${size}" style="--pb:${k.b};--ps:${k.s === k.b ? k.c || '#fff' : k.s}">${x.team ? shirt(x.team) : ''}<span class="pname">${esc(x.id ? byId.get(x.id).web : '')}</span><span class="ptag t-${x.type}">${esc(t(KIND[x.type]))}</span></div>`;
}
function renderNews() {
  const mine = new Set(S.squad);
  const L = stories().filter(x => !NMINE || (x.id && mine.has(x.id)));
  const when = at => at ? ` · ${esc(new Date(at).toLocaleDateString(LOC(), { day: 'numeric', month: 'short' }))}` : '';
  const lead = L[0], mids = L.slice(1, 5), rest = L.slice(5, 60);
  const art = (x, size) => `<article class="story ${size}" ${x.id ? `data-open="${x.id}" role="button" tabindex="0"` : ''}>${poster(x, size)}<div class="stext"><h3>${esc(x.head)}</h3><p>${esc(x.sub)}<small>${x.id ? ' · ' + esc(short(x.team)) : ''}${when(x.at)}</small></p></div></article>`;
  $('#app').innerHTML = `<div class="head masthead"><div><h1>${esc(t('newsTitle'))}</h1><p>${esc(t('newsSub'))}</p></div>
    <label class="btn" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="nmine" ${NMINE ? 'checked' : ''}> ${esc(t('onlyMine'))}</label></div>
  ${lead ? `<div class="paper">${art(lead, 'lead')}<div class="side">${mids.map(x => art(x, 'mid')).join('')}</div></div>
  ${rest.length ? `<h2 class="day"><span>${esc(t('moreHeadlines'))}</span></h2><div class="heads">${rest.map(x => `<div class="hl" ${x.id ? `data-open="${x.id}" role="button" tabindex="0"` : ''}><span class="ptag t-${x.type}">${esc(t(KIND[x.type]))}</span>${x.team ? shirt(x.team) : ''}<p><b>${esc(x.head)}</b><small>${esc(x.sub)}</small></p></div>`).join('')}</div>` : ''}` : `<p class="empty">${esc(t('noNews'))}</p>`}`;
  $('#nmine').onchange = e => { NMINE = e.target.checked; store.set('nmine', NMINE); renderNews(); };
  $('#app').onclick = e => { const op = e.target.closest('[data-open]'); if (op) openPlayer(+op.dataset.open); };
}

/* ---------- festive effects ---------- */
let fxLayer = null, fxTimer = null;
function festiveMode(d = new Date()) {
  const m = d.getMonth(), day = d.getDate();
  if ((m === 11 && day >= 31) || (m === 0 && day <= 2)) return 'newyear';
  if (m === 11 && day >= 1) return 'xmas';
  return null;
}
function applyFestive() {
  fxLayer?.remove(); fxLayer = null; clearInterval(fxTimer);
  const mode = festiveMode();
  document.body.classList.toggle('xmas', mode === 'xmas' && store.get('festive', true));
  if (!mode || !store.get('festive', true) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  fxLayer = document.createElement('div'); fxLayer.className = 'festive'; fxLayer.setAttribute('aria-hidden', 'true');
  if (mode === 'xmas') {
    fxLayer.innerHTML = Array.from({ length: 36 }, () => { const sz = 3 + Math.random() * 5; return `<i style="left:${Math.random() * 100}%;width:${sz}px;height:${sz}px;animation-duration:${9 + Math.random() * 10}s,${3 + Math.random() * 3}s;animation-delay:-${Math.random() * 18}s,-${Math.random() * 3}s;opacity:${.45 + Math.random() * .5}"></i>`; }).join('');
  } else {
    const burst = () => {
      if (document.hidden) return;
      const x = 10 + Math.random() * 80, y = 10 + Math.random() * 35, col = ['#ffb627', '#ff5a3c', '#4cc9f0', '#7CFC9A', '#fff'][Math.floor(Math.random() * 5)];
      const b = document.createElement('span'); b.className = 'burst'; b.style.cssText = `left:${x}%;top:${y}%;color:${col}`;
      b.innerHTML = Array.from({ length: 14 }, (_, i) => `<b style="--a:${i * 360 / 14}deg"></b>`).join('');
      fxLayer.appendChild(b); setTimeout(() => b.remove(), 1600);
    };
    burst(); fxTimer = setInterval(burst, 1400);
  }
  document.body.appendChild(fxLayer);
}


/* ---------- accounts & Premium (Supabase: Google / Facebook sign-in) ---------- */
const PLAN = Object.assign({ month: 1.99, year: 15.99, trialDays: 7, freeSuggestions: 2 }, C.plans || {});
const lockSvg = '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V7a3 3 0 0 0-6 0z"/></svg>';
const paidUntil = () => Date.parse(ACC.prof?.premium_until || 0) || 0;
const trialUntil = () => Date.parse(ACC.prof?.trial_ends_at || 0) || 0;
function isPrem() { return !ACC.on || paidUntil() > Date.now() || trialUntil() > Date.now(); }
const onTrial = () => ACC.on && paidUntil() <= Date.now() && trialUntil() > Date.now();
const dLeft = ms => Math.max(1, Math.ceil((ms - Date.now()) / 864e5));
const dateL = ms => new Date(ms).toLocaleDateString(LOC(), { day: 'numeric', month: 'short', year: 'numeric' });
const sugBadge = () => { if (!ACC.on || (ACC.user && isPrem())) return ''; const left = Math.max(0, PLAN.freeSuggestions - (ACC.prof?.suggest_gws?.length || 0)); return ` <span class="ptag prem">${left ? esc(t('freeLeft', { n: left })) : lockSvg + ' Premium'}</span>`; };
const watching = id => (ACC.prof?.watchlist || []).includes(id);
const myIds = () => [...new Set([...S.squad, ...(ACC.prof?.watchlist || [])])];

function loadScript(src) { return new Promise((ok, no) => { const x = document.createElement('script'); x.src = src; x.onload = ok; x.onerror = no; document.head.appendChild(x); }); }
async function initAccounts() {
  drawAcct();
  if (!ACC.on) return;
  try {
    if (!window.supabase) await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js');
    ACC.sb = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } });
    const { data } = await ACC.sb.auth.getSession();
    if (/[?&]code=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
    await setUser(data.session?.user || null);
    ACC.sb.auth.onAuthStateChange((ev, session) => {
      const u = session?.user || null;
      if ((u?.id || null) !== (ACC.user?.id || null)) setTimeout(() => setUser(u).then(() => route()), 0);
    });
  } catch (e) { ACC.sb = null; }
  drawAcct();
}
async function loadProfile() {
  for (let i = 0; i < 3; i++) {
    const { data } = await ACC.sb.from('profiles').select('*').eq('id', ACC.user.id).maybeSingle();
    if (data) return data;
    await new Promise(r => setTimeout(r, 700));
  }
  return null;
}
async function setUser(u) {
  ACC.user = u; ACC.prof = null;
  if (u) {
    ACC.prof = await loadProfile();
    if (ACC.prof) {
      const saved = ACC.prof.team && cleanTeam(ACC.prof.team);
      if (!S.squad.length && saved) { S = saved; store.set('team', teamBlob()); }
      else if (S.squad.length && !ACC.prof.team) saveTeam();
      const patch = {};
      if (ACC.prof.lang !== LANG) patch.lang = LANG;
      const src = store.get('src', null); if (src && !ACC.prof.source) patch.source = src;
      if (Object.keys(patch).length) { ACC.sb.from('profiles').update(patch).eq('id', u.id).then(() => {}); Object.assign(ACC.prof, patch); }
    }
  }
  drawAcct(); priceBar();
}
async function patchProfile(patch) {
  const { error } = await ACC.sb.from('profiles').update(patch).eq('id', ACC.user.id);
  if (error) { toast(t('tSaveErr'), 1); return false; }
  Object.assign(ACC.prof, patch); return true;
}
function drawAcct() {
  const b = $('#acct'); b.hidden = !ACC.on;
  if (!ACC.on) return;
  if (ACC.user) {
    const nm = ACC.prof?.name || ACC.user.email || '?';
    b.className = 'acct in'; b.innerHTML = `<span class="av">${esc(nm.trim()[0].toUpperCase())}</span>${isPrem() ? '<b class="pro">PRO</b>' : ''}`;
    b.setAttribute('aria-label', t('account'));
  } else { b.className = 'acct'; b.textContent = t('signIn'); b.removeAttribute('aria-label'); }
}
$('#acct').onclick = () => ACC.user ? openAccount() : openSignIn();

const G_LOGO = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A11.9 11.9 0 0 1 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
const F_LOGO = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#fff" d="M13.5 22v-8.2h2.8l.4-3.2h-3.2V8.5c0-.9.3-1.6 1.6-1.6h1.7V4.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.4H7.3v3.2h2.8V22z"/></svg>';
function openSignIn(why) {
  if (consent() !== true) return showConsent(t('cNeed'), () => openSignIn(why));
  openModal(`<div class="auth">
    <div class="authmark" aria-hidden="true">${$('.mark svg').outerHTML}</div>
    <h2 id="mTitle">${esc(t('signInTitle'))}</h2>
    <p>${esc(why ? t('why.' + why) + ' ' : '')}${esc(t('signInText', { d: PLAN.trialDays }))}</p>
    <button class="sso g" data-sso="google">${G_LOGO}<span>${esc(t('withGoogle'))}</span></button>
    <button class="sso f" data-sso="facebook">${F_LOGO}<span>${esc(t('withFacebook'))}</span></button>
    <small>${esc(t('signInLegal'))} <a href="legal.html#terms" target="_blank" rel="noopener">${esc(t('terms'))}</a> · <a href="legal.html#privacy" target="_blank" rel="noopener">${esc(t('privacy'))}</a></small></div>`);
  $('#mBody').querySelectorAll('[data-sso]').forEach(b => b.onclick = async () => {
    if (!ACC.sb) return toast(t('acctDown'), 1);
    b.disabled = true;
    const { error } = await ACC.sb.auth.signInWithOAuth({ provider: b.dataset.sso, options: { redirectTo: location.origin + location.pathname } });
    if (error) { b.disabled = false; toast(t('acctDown'), 1); }
  });
}
function planLine() {
  if (paidUntil() > Date.now()) return t('planPaid', { d: dateL(paidUntil()) });
  if (onTrial()) return t('planTrial', { n: dLeft(trialUntil()) });
  return t('planFree');
}
const FEATS = ['import', 'alerts', 'suggest'];
function openAccount() {
  const nm = ACC.prof?.name || ACC.user.email, prem = isPrem();
  openModal(`<div class="acctbox"><div class="who"><span class="av big">${esc(String(nm).trim()[0].toUpperCase())}</span><div><h2 id="mTitle">${esc(nm)}</h2><p>${esc(ACC.user.email || '')}</p></div></div>
    <div class="planbox ${prem ? 'on' : ''}"><b>${esc(planLine())}</b>
      <ul class="pfeat">${FEATS.map(f => `<li class="${prem ? 'ok' : ''}">${prem ? '✓' : lockSvg} ${esc(t('feat.' + f))}</li>`).join('')}</ul>
      ${paidUntil() > Date.now() ? '' : `<button class="btn pri" data-a="prem">${esc(t('seePremium'))}</button>`}</div>
    ${prem ? `<label class="chk"><input type="checkbox" id="alertsEmail" ${ACC.prof?.alerts_email ? 'checked' : ''}> ${esc(t('emailAlerts'))}</label>` : ''}
    ${ACC.prof?.is_admin ? `<p class="lbl">${esc(t('adminHint'))}</p>` : ''}
    <div class="acts"><button class="btn" data-a="out">${esc(t('signOut'))}</button><span class="sp"></span><button class="btn ghost danger" data-a="del">${esc(t('deleteAcct'))}</button></div></div>`);
  const box = $('#mBody');
  if ($('#alertsEmail')) $('#alertsEmail').onchange = async e => { if (await patchProfile({ alerts_email: e.target.checked })) toast(t(e.target.checked ? 'tAlertsOn' : 'tAlertsOff')); };
  box.querySelector('[data-a="prem"]')?.addEventListener('click', () => openPremium());
  box.querySelector('[data-a="out"]').onclick = async () => { await ACC.sb.auth.signOut(); closeModal(); await setUser(null); route(); toast(t('tSignedOut')); };
  const del = box.querySelector('[data-a="del"]');
  del.onclick = async () => {
    if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = t('deleteSure'); return; }
    const { error } = await ACC.sb.rpc('delete_me');
    if (error) return toast(t('tSaveErr'), 1);
    await ACC.sb.auth.signOut(); closeModal(); await setUser(null); route(); toast(t('tDeleted'));
  };
}
function openPremium(why) {
  const signed = !!ACC.user, prem = isPrem(), paid = paidUntil() > Date.now();
  const co = C.checkout || {}, hasPay = !!(co.month || co.year);
  const link = (u) => { if (!u || !signed) return '#'; const x = new URL(u); x.searchParams.set('client_reference_id', ACC.user.id); if (ACC.user.email) x.searchParams.set('prefilled_email', ACC.user.email); return x.href; };
  const save = Math.round((1 - PLAN.year / (PLAN.month * 12)) * 100);
  let cta;
  if (!signed) cta = `<button class="btn pri big" data-a="trial">${esc(t('startTrial', { d: PLAN.trialDays }))}</button><small>${esc(t('noCard'))}</small>`;
  else if (paid) cta = `<p class="lbl">${esc(t('planPaid', { d: dateL(paidUntil()) }))}</p>`;
  else if (hasPay) cta = `${onTrial() ? `<p class="lbl">${esc(t('planTrial', { n: dLeft(trialUntil()) }))}</p>` : ''}<div class="acts center">${co.month ? `<a class="btn pri" href="${esc(link(co.month))}" rel="noopener">${esc(t('buyMonth'))}</a>` : ''}${co.year ? `<a class="btn pri" href="${esc(link(co.year))}" rel="noopener">${esc(t('buyYear'))}</a>` : ''}</div>`;
  else cta = `${onTrial() ? `<p class="lbl">${esc(t('planTrial', { n: dLeft(trialUntil()) }))}</p>` : ''}${ACC.prof?.waitlist ? `<p class="lbl ok">✓ ${esc(t('onList'))}</p>` : `<button class="btn pri big" data-a="wait">${esc(t('notifyMe'))}</button><small>${esc(t('paySoon'))}</small>`}`;
  openModal(`<div class="prem">
    <span class="excl big">Premium</span>
    <h2 id="mTitle">${esc(t('premTitle'))}</h2>
    <p>${esc(why && !prem ? t('lock.' + why) : t('premText'))}</p>
    <ul class="pfeat big">${FEATS.map(f => `<li class="ok">✓ ${esc(t('feat.' + f))}</li>`).join('')}<li class="ok">✓ ${esc(t('feat.free'))}</li></ul>
    <div class="plans"><div class="plan"><small>${esc(t('monthly'))}</small><b>$${PLAN.month.toFixed(2)}</b><small>${esc(t('per30'))}</small></div>
      <div class="plan best"><span class="tag">${esc(t('saveP', { p: save }))}</span><small>${esc(t('yearly'))}</small><b>$${PLAN.year.toFixed(2)}</b><small>${esc(t('per360'))}</small></div></div>
    <div class="cta">${cta}</div>
    <small class="fine">${esc(t('trialFine', { d: PLAN.trialDays, n: PLAN.freeSuggestions }))}</small></div>`);
  const box = $('#mBody');
  box.querySelector('[data-a="trial"]')?.addEventListener('click', () => openSignIn('trial'));
  box.querySelector('[data-a="wait"]')?.addEventListener('click', async () => { if (await patchProfile({ waitlist: true })) { toast(t('tWaitlist')); openPremium(why); } });
}
async function suggestFromServer() {
  if (!ACC.sb) return toast(t('acctDown'), 1);
  if (!ACC.user) return openSignIn('suggest');
  const { data, error } = await ACC.sb.rpc('get_suggestion');
  if (error || !data) return toast(t('tLoadErr'), 1);
  if (data.status === 'signin') return openSignIn('suggest');
  if (data.status === 'locked') return openPremium('suggest');
  if (data.status !== 'ok') return toast(t('noSuggest'));
  D.suggest = data.data;
  if (data.left != null && ACC.prof) { const g = +data.data.gw; if (!ACC.prof.suggest_gws.includes(g)) ACC.prof.suggest_gws = [...ACC.prof.suggest_gws, g]; }
  applySuggestion(D.suggest);
  if (data.left != null) setTimeout(() => toast(t('tFreeLeft', { n: data.left })), 1400);
}
function openPublish() {
  if (!complete()) return toast(t('tPublishNeed'), 1);
  const src = (D.suggest?.sources || []).map(x => `${x.title} | ${x.url}`).join('\n');
  openModal(`<h2 id="mTitle">${esc(t('publish'))}</h2><p class="lbl">${esc(t('publishText', { g: NEXT }))}</p>
    <textarea id="pubSrc" rows="6" style="width:100%" aria-label="${esc(t('publishSrc'))}" placeholder="Fantasy Football Scout – picks | https://…">${esc(src)}</textarea>
    <div class="acts"><button class="btn pri" id="pubGo">${esc(t('publish'))}</button></div>`);
  $('#pubGo').onclick = async () => {
    const sources = $('#pubSrc').value.split('\n').map(l => l.split('|').map(x => x.trim())).filter(x => x[0] && /^https:\/\//.test(x[1] || '')).map(([title, url]) => ({ title, url }));
    const d = { gw: NEXT, updated: new Date().toISOString().slice(0, 10), squad: [...S.squad], xi: [...S.xi], cap: S.cap, vc: S.vc, sources };
    const { error } = await ACC.sb.rpc('set_suggestion', { d });
    if (error) return toast(error.message || t('tSaveErr'), 1);
    D.suggest = d; closeModal(); toast(t('tPublished', { g: NEXT }));
  };
}
async function toggleWatch(id) {
  if (!ACC.user) return openSignIn('alerts');
  if (!isPrem()) return openPremium('alerts');
  const w = new Set(ACC.prof.watchlist || []); w.has(id) ? w.delete(id) : w.add(id);
  if (await patchProfile({ watchlist: [...w] })) { toast(t(w.has(id) ? 'tWatch' : 'tUnwatch', { n: byId.get(id).web })); openPlayer(id); if (VIEW === 'prices') renderPrices(); }
}
function alertsCard() {
  if (!ACC.on) return '';
  if (!ACC.user || !isPrem()) return `<div class="card alerts locked"><div><h3>${lockSvg} ${esc(t('alertsTitle'))}</h3><p>${esc(t('alertsPitch'))}</p></div><button class="btn pri" data-al="unlock">${esc(ACC.user ? t('unlock') : t('startTrial', { d: PLAN.trialDays }))}</button></div>`;
  const ids = myIds(), moved = ids.map(i => byId.get(i)).filter(p => p && p.cc_gw);
  const wl = (ACC.prof.watchlist || []).filter(i => byId.has(i));
  return `<div class="card alerts"><div class="ahead"><h3>${esc(t('alertsTitle'))}</h3><label class="chk"><input type="checkbox" id="alertsEmail2" ${ACC.prof.alerts_email ? 'checked' : ''}> ${esc(t('emailAlerts'))}</label></div>
    <p class="lbl">${esc(t('alertsFor', { n: ids.length }))}</p>
    ${moved.length ? moved.map(p => `<button class="prow" data-open="${p.id}">${shirt(p.team, p.pos === 'GK')}<span><span class="n">${esc(p.web)}</span><span class="m">${esc(short(p.team))} · ${esc(t(S.squad.includes(p.id) ? 'inSquad' : 'watched'))}</span></span><span class="r"><b class="${p.cc_gw > 0 ? 'up' : 'down'}">${p.cc_gw > 0 ? '+' : ''}${p.cc_gw.toFixed(1)}</b><br>${money(p.price)}</span></button>`).join('') : `<p class="empty">${esc(t('noMoves'))}</p>`}
    <div class="wl"><span class="lbl">${esc(t('watchlist'))}:</span> ${wl.length ? wl.map(i => `<button class="btn sm" data-unw="${i}">${esc(byId.get(i).web)} ×</button>`).join(' ') : `<span class="lbl">${esc(t('watchHint'))}</span>`}</div></div>`;
}
function bindAlertsCard() {
  const box = $('.alerts'); if (!box) return;
  box.querySelector('[data-al="unlock"]')?.addEventListener('click', () => ACC.user ? openPremium('alerts') : openSignIn('alerts'));
  const em = $('#alertsEmail2'); if (em) em.onchange = async e => { if (await patchProfile({ alerts_email: e.target.checked })) toast(t(e.target.checked ? 'tAlertsOn' : 'tAlertsOff')); };
  box.querySelectorAll('[data-unw]').forEach(b => b.onclick = ev => { ev.stopPropagation(); toggleWatch(+b.dataset.unw).then(renderPrices); });
}
// Bar under the header when a Premium user's players changed price since their last visit.
function priceBar() {
  $('#priceBar')?.remove();
  if (!ACC.on || !ACC.user || !isPrem() || !D) return;
  const seen = store.get('seenPrices', {}), now = {}, moves = [];
  myIds().forEach(i => { const p = byId.get(i); if (!p) return; now[i] = p.price; if (seen[i] != null && seen[i] !== p.price) moves.push([p, Math.round((p.price - seen[i]) * 10) / 10]); });
  store.set('seenPrices', { ...seen, ...now });
  if (!moves.length) return;
  const bar = document.createElement('div'); bar.id = 'priceBar'; bar.className = 'pricebar'; bar.setAttribute('role', 'status');
  bar.innerHTML = `<b>${esc(t('barTitle'))}</b> ${moves.map(([p, d]) => `<span class="${d > 0 ? 'up' : 'down'}">${esc(p.web)} ${d > 0 ? '▲' : '▼'} ${money(p.price)}</span>`).join(' ')}<button aria-label="${esc(t('close'))}">×</button>`;
  bar.querySelector('button').onclick = () => bar.remove();
  $('.nav').after(bar);
}

/* ---------- privacy choice (Accept / Decline) ---------- */
function showConsent(note, then) {
  $('#consent')?.remove();
  const c = document.createElement('div');
  c.id = 'consent'; c.className = 'consent'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-labelledby', 'cTitle');
  const cur = consent();
  c.innerHTML = `<div class="cin"><div class="ctext"><b id="cTitle">${esc(t('cTitle'))}</b>
    ${note ? `<p class="cnote">${esc(note)}</p>` : ''}<p>${esc(t('cText'))} <a href="legal.html#terms" target="_blank" rel="noopener">${esc(t('terms'))}</a> · <a href="legal.html#privacy" target="_blank" rel="noopener">${esc(t('privacy'))}</a></p>
    <p class="cmuted">${esc(t('cDecline'))}${cur != null ? ' ' + esc(t(cur ? 'cNowYes' : 'cNowNo')) : ''}</p></div>
    <div class="cbtn"><button class="btn" data-c="no">${esc(t('decline'))}</button><button class="btn pri" data-c="yes">${esc(t('accept'))}</button></div></div>`;
  c.onclick = async e => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    const ok = b.dataset.c === 'yes';
    setConsent(ok); c.remove();
    if (!ok && ACC.user && ACC.sb) { await ACC.sb.auth.signOut(); await setUser(null); route(); }
    toast(t(ok ? 'tAccepted' : 'tDeclined'));
    if (ok && then) then();
  };
  document.body.appendChild(c);
  c.querySelector('[data-c="yes"]').focus({ preventScroll: true });
}
$('#privSet').onclick = e => { e.preventDefault(); showConsent(); };

/* ---------- settings ---------- */
function openSettings() {
  const th = store.get('theme', 'auto');
  openModal(`<h2 id="mTitle" style="margin-bottom:16px">${esc(t('settings'))}</h2>
  <div class="sec">${esc(t('language'))}</div><div class="seg" id="setLang"><button data-v="en" aria-pressed="${LANG === 'en'}">English</button><button data-v="vi" aria-pressed="${LANG === 'vi'}">Tiếng Việt</button></div>
  <div class="sec">${esc(t('theme'))}</div><div class="seg" id="setTheme">${['auto', 'light', 'dark'].map(v => `<button data-v="${v}" aria-pressed="${th === v}">${esc(t(v))}</button>`).join('')}</div>
  <div class="sec">${esc(t('festive'))}</div><div class="seg" id="setFest">${[[true, 'on'], [false, 'off']].map(([v, l]) => `<button data-v="${v}" aria-pressed="${store.get('festive', true) === v}">${esc(t(l))}</button>`).join('')}</div>`);
  $('#setFest').onclick = e => { const b = e.target.closest('button'); if (!b) return; store.set('festive', b.dataset.v === 'true'); applyFestive(); openSettings(); };
  $('#setLang').onclick = e => { const b = e.target.closest('button'); if (!b) return; LANG = b.dataset.v; store.set('lang', LANG); applyStatic(); tick(); renderFooter(); route(); openSettings(); };
  $('#setTheme').onclick = e => { const b = e.target.closest('button'); if (!b) return; store.set('theme', b.dataset.v); applyTheme(); openSettings(); };
}
$('#gear').onclick = openSettings;

/* ---------- router & boot ---------- */
let VIEW = 'team';
const VIEWS = { team: renderTeam, players: renderPlayers, fixtures: renderFixtures, prices: renderPrices, news: renderNews };
function route() {
  closeTip(); tipObs?.disconnect(); tipObs = null;
  VIEW = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'team';
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.v === VIEW));
  if (!$('#modal').hidden) closeModal();
  $('#app').onclick = null;
  VIEWS[VIEW]();
}
function tick() {
  const dl = D.meta.deadline ? Date.parse(D.meta.deadline) : NaN;
  if (isNaN(dl)) { $('#deadline').textContent = t('seasonOver'); return; }
  let s = Math.floor((dl - Date.now()) / 1000);
  if (s <= 0) { $('#deadline').textContent = t('deadlinePassed'); return; }
  const d = Math.floor(s / 86400); s -= d * 86400; const h = Math.floor(s / 3600), m = Math.floor((s - h * 3600) / 60);
  $('#deadline').textContent = t('deadline', { t: `${d ? d + 'd ' : ''}${h}h ${String(m).padStart(2, '0')}m` });
}
function renderFooter() { $('#built').textContent = t('updated', { d: new Date(D.meta.built).toLocaleString(LOC()) }); }
(async () => {
  applyTheme(); applyStatic(); applyFestive();
  $('#app').innerHTML = `<p class="loading">${esc(t('loading'))}</p>`;
  try { await load(); }
  catch { $('#app').innerHTML = `<p class="loading">${esc(t('loadErr'))}</p>`; return; }
  $('#gwChip').textContent = 'GW' + NEXT;
  $('#sampleBar').hidden = !D.meta.sample;
  renderFooter();
  S = cleanTeam(store.get('team', null)) || emptyTeam();
  if (complete() && S.gw !== NEXT) { S.base = [...S.squad]; S.gw = NEXT; } // new gameweek: transfers count from zero
  saveTeam();
  tick(); setInterval(tick, 30000);
  const ref = new URLSearchParams(location.search).get('ref') || new URLSearchParams(location.search).get('utm_source'); if (ref) store.set('src', ref.slice(0, 40));
  window.addEventListener('hashchange', route); route();
  if (consent() === null) setTimeout(() => showConsent(), 600);
  initAccounts().then(() => { if (ACC.user) route(); });
})();
})();
