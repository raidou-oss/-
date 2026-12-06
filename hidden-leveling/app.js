/* Hidden Leveling — prototype jouable (données gardées sur le téléphone) */
(() => {
'use strict';

/* ---------- Outils ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);
const fr = (n, d = 0) => Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const eur = (n) => fr(n, 2) + ' €';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const weekStart = () => { const d = new Date(); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return d.toISOString().slice(0, 10); };

/* ---------- Sons ---------- */
const SND = {};
// Sons du Système (générés par IA)
['tap', 'fenetre_ouverture', 'notification', 'quete_accomplie', 'xp', 'niveau_superieur', 'passage_de_rang', 'scan', 'alerte', 'glitch', 'demarrage', 'refus']
  .forEach((n) => { const a = new Audio('sons/' + n + '.mp3'); a.preload = 'auto'; SND[n] = a; });
function sfx(n, vol = 0.8) {
  if (!S.sound || !SND[n]) return;
  try { const a = SND[n].cloneNode(); a.volume = vol; a.play().catch(() => {}); } catch (e) { /* rien */ }
}

/* ---------- Sauvegarde ---------- */
const KEY = 'hidden-leveling-v1';
const DEFAULT = () => ({
  name: 'Chasseur', xp: 0, sound: true, started: false,
  stats: { force: 0, endurance: 0, souplesse: 0, vitalite: 0, savoir: 0, or: 0 },
  profile: { goal: 'masse', w: 72, h: 178, age: 20, sex: 'h', act: 1.55, meals: 3, budget: 40, store: 'Lidl', excl: '', fat: 18, mus: 33 },
  measures: [], sessions: [], prs: {}, titles: [],
  day: { date: today(), prot: 0, done: {}, xp: 0, protClaimed: false, chest: false },
  week: { start: weekStart(), spent: 0, recipes: [], checked: {} },
  library: [], streak: 0, lastActive: '',
  status: 'dispo', instanceStart: null, raids: []
});
let S;
try { S = Object.assign(DEFAULT(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { S = DEFAULT(); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* stockage plein ou bloqué */ } };

function rollDay() {
  const t = today();
  if (S.day.date !== t) {
    S.day = { date: t, prot: 0, done: {}, xp: 0, protClaimed: false, chest: false };
  }
  if (S.week.start !== weekStart()) S.week = { start: weekStart(), spent: 0, recipes: [], checked: {} };
  save();
}

/* ---------- Progression : niveaux, rangs, Oméga ---------- */
const DAILY_CAP = 350;
const RANKS = [['E', 1], ['D', 10], ['C', 20], ['B', 35], ['A', 55], ['S', 80]];
const need = (l) => 60 + 30 * l;            // XP pour passer du niveau l à l+1
const OMEGA_START = 100;
const omegaNeed = (n) => Math.round(15000 * Math.pow(1.12, n - 1));
function progress(xp) {
  let lvl = 1, left = xp;
  while (lvl < OMEGA_START && left >= need(lvl)) { left -= need(lvl); lvl++; }
  if (lvl < OMEGA_START) return { lvl, omega: 0, into: left, need: need(lvl) };
  let o = 0;
  while (left >= omegaNeed(o + 1)) { left -= omegaNeed(o + 1); o++; }
  return { lvl: OMEGA_START, omega: o, into: left, need: omegaNeed(o + 1) };
}
function rankOf(p) {
  if (p.omega > 0) return 'Ω';
  let r = 'E';
  for (const [k, min] of RANKS) if (p.lvl >= min) r = k;
  return r;
}
const RANK_NAMES = { E: 'Chasseur novice', D: 'Chasseur confirmé', C: 'Chasseur aguerri', B: 'Chasseur d\'élite', A: 'Chasseur légendaire', S: 'Monarque', 'Ω': 'Au-delà du Système' };
function xpToNextRank(p) {
  const r = rankOf(p);
  const i = RANKS.findIndex(([k]) => k === r);
  if (i < 0 || i === RANKS.length - 1) return null;
  let x = p.need - p.into;
  for (let l = p.lvl + 1; l < RANKS[i + 1][1]; l++) x += need(l);
  return { rank: RANKS[i + 1][0], xp: x };
}

function addXP(n, why) {
  rollDay();
  const room = Math.max(0, DAILY_CAP - S.day.xp);
  const gain = Math.min(n, room);
  if (gain <= 0) { toast('Plafond d\'XP du jour atteint (' + DAILY_CAP + '). Reviens demain, chasseur.'); sfx('refus'); return 0; }
  const before = progress(S.xp), rb = rankOf(before);
  S.xp += gain; S.day.xp += gain;
  touchStreak();
  save();
  const after = progress(S.xp), ra = rankOf(after);
  if (ra !== rb) setTimeout(() => showRankUp(ra), 250);
  else if (after.lvl > before.lvl || after.omega > before.omega) setTimeout(() => showLevelUp(before, after), 250);
  else { sfx('xp', 0.7); toast((why ? why + ' · ' : '') + '+' + gain + ' XP' + (gain < n ? ' (plafond)' : '')); }
  return gain;
}
function removeXP(n) { S.xp = Math.max(0, S.xp - n); S.day.xp = Math.max(0, S.day.xp - n); save(); }
function touchStreak() {
  const t = today();
  if (S.lastActive === t) return;
  S.streak = S.lastActive && daysBetween(S.lastActive, t) === 1 ? S.streak + 1 : 1;
  S.lastActive = t;
}

/* ---------- Calculs nutrition ---------- */
function targets() {
  const p = S.profile;
  const f = { seche: 2.2, maintien: 1.6, masse: 2.0 }[p.goal] || 1.8;
  const bmr = 10 * p.w + 6.25 * p.h - 5 * p.age + (p.sex === 'h' ? 5 : -161);
  const kcal = Math.max(0, Math.round((bmr * p.act + { seche: -400, maintien: 0, masse: 300 }[p.goal]) / 10) * 10);
  return { prot: Math.round(p.w * f), kcal, perMeal: p.budget / (p.meals * 7) };
}

/* ---------- Recettes de démo (l'extraction réelle demandera un serveur) ---------- */
const DEMO = [
  { name: 'Bowl poulet, riz et teriyaki', time: 20, ing: [['Filet de poulet', '150 g', 1.95, 34], ['Riz basmati', '80 g', 0.25, 6], ['Sauce soja + miel', '2 c. à s.', 0.35, 0], ['Brocoli', '150 g', 0.6, 4], ['Sésame', '1 c. à c.', 0.1, 1]],
    opti: 'Haut de cuisse au lieu du filet, edamame en plus : moins cher et plus protéiné.', optiCost: -0.55, optiProt: 9 },
  { name: 'Pâtes au thon et à la crème légère', time: 15, ing: [['Pâtes complètes', '100 g', 0.25, 13], ['Thon au naturel', '1 boîte', 1.1, 26], ['Skyr nature', '100 g', 0.45, 10], ['Tomates cerises', '100 g', 0.6, 1], ['Basilic', 'quelques feuilles', 0.15, 0]],
    opti: 'Ajoute 1 œuf mollet : +6 g de protéines pour 0,25 €.', optiCost: 0.25, optiProt: 6 },
  { name: 'Wrap bœuf haché et haricots rouges', time: 18, ing: [['Bœuf haché 5 %', '125 g', 1.6, 26], ['Haricots rouges', '100 g', 0.3, 8], ['Tortilla', '2', 0.4, 6], ['Poivron', '½', 0.45, 1], ['Fromage blanc', '50 g', 0.15, 4]],
    opti: 'Moitié bœuf, moitié lentilles : même goût, 30 % moins cher.', optiCost: -0.7, optiProt: -2 },
  { name: 'Omelette protéinée épinards-feta', time: 10, ing: [['Œufs', '4', 1.0, 25], ['Blancs d\'œufs', '100 g', 0.5, 11], ['Épinards', '80 g', 0.4, 2], ['Feta', '30 g', 0.35, 5], ['Pain complet', '2 tranches', 0.3, 6]],
    opti: 'Remplace la feta par du cottage cheese : +4 g de protéines.', optiCost: -0.05, optiProt: 4 }
];
const STORE_K = { Lidl: 0.95, Aldi: 0.93, Leclerc: 1.0, Carrefour: 1.06, Auchan: 1.03, 'Intermarché': 1.05 };
function priced(r) {
  const k = STORE_K[S.profile.store] || 1;
  const ing = r.ing.map(([n, q, c, p]) => ({ n, q, c: c * k, p }));
  return { name: r.name, time: r.time, ing, cost: ing.reduce((a, i) => a + i.c, 0), prot: ing.reduce((a, i) => a + i.p, 0), opti: r.opti, optiCost: r.optiCost * k, optiProt: r.optiProt };
}

/* ---------- Quêtes de remise en forme ---------- */
const FIT = [
  ['etir_m', 'Étirements du matin · 10 min', 'MATIN', 'souplesse', 15],
  ['pompes', 'Pompes', 'JOURNÉE', 'force', 20],
  ['squats', 'Squats', 'JOURNÉE', 'force', 20],
  ['gainage', 'Gainage', 'JOURNÉE', 'endurance', 15],
  ['cardio', 'Marche rapide ou footing · 30 min', 'CARDIO', 'endurance', 25],
  ['eau', 'Boire 2 L d\'eau', 'JOURNÉE', 'vitalite', 10],
  ['etir_s', 'Étirements du soir · 10 min', 'SOIR', 'souplesse', 15]
];
const SCALE = { E: 1, D: 1.3, C: 1.6, B: 2, A: 2.5, S: 3, 'Ω': 3.5 };
function fitLabel(id, label) {
  const k = SCALE[rankOf(progress(S.xp))];
  if (id === 'pompes') return 'Pompes · 3 × ' + Math.round(10 * k);
  if (id === 'squats') return 'Squats · 3 × ' + Math.round(15 * k);
  if (id === 'gainage') return 'Gainage · 3 × ' + Math.round(30 * k) + ' s';
  return label;
}
const STAT_NAMES = { force: 'FORCE', endurance: 'ENDURANCE', souplesse: 'SOUPLESSE', vitalite: 'VITALITÉ', savoir: 'SAVOIR' };

/* ---------- Interface commune ---------- */
let route = 'splash';
const ICONS = {
  quetes: '<path d="M12 3l9 16H3z"></path><path d="M12 10v4"></path>',
  scan: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 12h16"></path>',
  courses: '<path d="M3 5h2l2 11h11l2-8H7"></path><circle cx="9" cy="20" r="1"></circle><circle cx="17" cy="20" r="1"></circle>',
  progres: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"></path>',
  statut: '<rect x="4" y="4" width="16" height="16"></rect><path d="M8 15v-3M12 15V9M16 15v-5"></path>'
};
const NAV = [['quetes', 'QUÊTES'], ['scan', 'SCAN'], ['courses', 'COURSES'], ['progres', 'PROGRÈS'], ['statut', 'STATUT']];
const navOf = (r) => ({ donnees: 'statut', raid: 'statut' }[r] || r);

function header() {
  const st = { dispo: ['DISPONIBLE', 'var(--ok)', ''], instance: ['EN INSTANCE', 'var(--h)', 'dia'], repos: ['EN REPOS', 'var(--gold)', 'dia'], off: ['HORS LIGNE', 'var(--mu)', ''] }[S.status] || ['EN LIGNE', 'var(--ok)', ''];
  return `<div class="top"><div class="brand"><img src="icons/icon-192.png" alt=""><b class="gl">HIDDEN LEVELING</b></div>
  <button class="online" data-go="raid" style="border:0;background:none"><span class="dot ${st[2]}" style="background:${st[1]};box-shadow:0 0 6px ${st[1]}"></span>${st[0]}</button></div>`;
}
const win = (title, body, delay = 0) => `<div class="win" style="animation-delay:${delay}s"><div class="wb"><div class="wi"><div class="hd">${title}</div><div class="wc">${body}</div></div></div></div>`;
const bar = (pct, cls = '') => `<div class="bar ${cls}"><i style="width:${clamp(pct, 0, 100)}%"></i></div>`;

function render() {
  rollDay();
  const app = $('#app');
  if (route === 'splash') { app.innerHTML = splash(); return; }
  const body = (VIEWS[route] || VIEWS.quetes)();
  const n = navOf(route);
  app.innerHTML = `<main class="screen" id="screen">${header()}${body}</main>
  <nav>${NAV.map(([id, l]) => `<button data-go="${id}" class="${n === id ? 'on' : ''}" aria-label="${l}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${ICONS[id]}</svg>${l}</button>`).join('')}</nav>`;
  if (route === 'raid') startTimer(); else stopTimer();
}
function go(r) {
  if (r === route) return;
  route = r; sfx('fenetre_ouverture', 0.5); render();
  const sc = $('#screen'); if (sc) sc.scrollTop = 0;
}

let toastT;
function toast(msg, sound) {
  const t = $('#toast');
  t.innerHTML = '<b>[ SYSTÈME ]</b><span>' + esc(msg) + '</span>';
  t.classList.add('show');
  if (sound) sfx(sound);
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3200);
}
function overlay(html) { const o = $('#overlay'); o.innerHTML = html; o.classList.add('show'); }
function closeOverlay() { const o = $('#overlay'); o.classList.remove('show'); o.innerHTML = ''; }

function showLevelUp(b, a) {
  sfx('niveau_superieur');
  const nr = xpToNextRank(a);
  const lvl = a.omega ? 'Ω' + a.omega : String(a.lvl).padStart(2, '0');
  const prev = b.omega ? 'Ω' + b.omega : String(b.lvl).padStart(2, '0');
  overlay(`<div class="ring"></div><div class="ring g"></div>${win('Notification', `
    <div class="big gl">NIVEAU SUPÉRIEUR</div>
    <div class="m up" style="text-align:center;font-size:18px;font-weight:700;animation-delay:.8s">NIV. ${prev} → <span class="c-h">${lvl}</span></div>
    ${nr ? `<div class="m up small" style="text-align:center;animation-delay:1s">RANG ${nr.rank} DANS ${fr(nr.xp)} XP</div>` : ''}
    <button class="btn fill up" data-act="close" style="animation-delay:1.2s">Continuer</button>`)}`);
}
function showRankUp(r) {
  sfx('passage_de_rang');
  if (!S.titles.includes('rang-' + r)) { S.titles.push('rang-' + r); save(); }
  overlay(`<div class="ring"></div><div class="ring g"></div>${win('Éveil', `
    <div class="small m" style="text-align:center;letter-spacing:3px">LE SYSTÈME A RECONNU TA PROGRESSION</div>
    <div style="display:flex;justify-content:center">${emblem(r)}</div>
    <div class="big gl" style="font-size:28px">RANG ${r}</div>
    <div class="m c-h" style="text-align:center;font-size:12px;letter-spacing:2px">${esc(RANK_NAMES[r].toUpperCase())}</div>
    <button class="btn fill" data-act="close">Accepter</button>`)}`);
}
function emblem(r) {
  return `<div class="emblem ${r === 'Ω' ? 'omega' : ''}">
  <svg class="r1" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="6 5"></circle></svg>
  <svg class="r2" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" fill="none" stroke="currentColor" stroke-width="2.5" stroke-dasharray="34 29"></circle></svg>
  <div class="orb"><span></span></div><div class="core"></div><div class="let gl">${r}</div></div>`;
}

/* ---------- Écrans ---------- */
function splash() {
  const p = progress(S.xp);
  return `<div class="splash">
  <div class="row m small" style="align-self:stretch;letter-spacing:3px"><span>SYS · BOOT</span><span>v0.1</span></div>
  <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;width:100%">
    <div class="eye"><div class="flash"></div>
      <svg class="r1" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" fill="none" stroke="currentColor" stroke-width="0.6" stroke-dasharray="3 3"></circle></svg>
      <svg class="r2" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="22 14"></circle></svg>
      <div class="orb"><span></span></div>
      <img src="icons/icon-512.png" alt="Logo Hidden Leveling"></div>
    <h1 class="gl up" style="margin:0;font:800 30px var(--head);letter-spacing:5px;color:var(--h);text-align:center;animation-delay:1.5s">HIDDEN LEVELING</h1>
    <div class="m up" style="font-size:12px;letter-spacing:3px;color:var(--mu2);animation-delay:1.7s">LE SYSTÈME T'OBSERVE.</div>
    <div class="m small" style="align-self:stretch;display:flex;flex-direction:column;gap:5px">
      <div class="up" style="animation-delay:1.9s">&gt; initialisation du Système ..... <span class="c-ok">OK</span></div>
      <div class="up" style="animation-delay:2.2s">&gt; synchronisation des quêtes ... <span class="c-ok">OK</span></div>
      <div class="up cur c-h" style="animation-delay:2.5s">&gt; chasseur détecté : ${esc(S.name.toUpperCase())} · RANG ${rankOf(p)}</div>
    </div>
  </div>
  <button class="btn up" data-act="enter" style="align-self:stretch;min-height:52px;background:var(--s);border-color:var(--h);font-size:13px;letter-spacing:4px;animation-delay:2.8s">Entrer dans le Système</button>
  </div>`;
}

const VIEWS = {};

VIEWS.quetes = () => {
  const p = progress(S.xp), r = rankOf(p), tg = targets();
  const lvl = p.omega ? 'Ω' + p.omega : String(p.lvl).padStart(2, '0');
  const pp = Math.round(S.day.prot / tg.prot * 100);
  const protDone = S.day.prot >= tg.prot;
  const done = FIT.filter(([id]) => S.day.done[id]).length;
  const fitXp = FIT.filter(([id]) => S.day.done[id]).reduce((a, f) => a + f[4], 0);
  const budPct = S.week.spent / S.profile.budget * 100;
  return `
  <div class="panel m">
    <div class="row" style="font-size:11px;letter-spacing:1px"><span>JOUEUR <b class="c-h">${esc(S.name.toUpperCase())}</b></span><span>NIV. <b class="c-h">${lvl}</b></span><span>RANG <b class="c-h">${r}</b></span></div>
    ${bar(p.into / p.need * 100)}
    <div class="row small" style="font-size:10px;letter-spacing:1px"><span>XP ${fr(p.into)}/${fr(p.need)}</span><span>AUJOURD'HUI ${S.day.xp}/${DAILY_CAP}</span></div>
  </div>
  ${win('Quête quotidienne', `
    <div class="m cur small">&gt; objectif nutrition reçu</div>
    <h2 class="title">${tg.prot} G DE PROTÉINES</h2>
    <div class="row m" style="font-size:12px"><span class="c-mu">PROGRESSION</span><span><b class="c-h">${S.day.prot}</b> / ${tg.prot} G · ${clamp(pp, 0, 999)} %</span></div>
    ${bar(pp)}
    <div class="grid3">
      <button class="btn" data-act="prot" data-v="10">+10 G</button>
      <button class="btn" data-act="prot" data-v="25">+25 G</button>
      <button class="btn" data-act="prot" data-v="-10">−10 G</button>
    </div>
    ${protDone && !S.day.protClaimed ? `<button class="btn gold" data-act="claimProt">Réclamer la récompense · +50 XP</button>` : ''}
    ${S.day.protClaimed ? `<div class="m c-ok small" style="color:var(--ok)">[✓] QUÊTE ACCOMPLIE · +50 XP · FORCE +1</div>` : `<div class="m small c-gold" style="color:var(--gold);letter-spacing:1px">⚠ ÉCHEC : AUCUNE PÉNALITÉ. LE SYSTÈME OBSERVE.</div>`}
  `)}
  ${win('Remise en forme', `
    <div class="row m" style="font-size:10px;letter-spacing:2px"><span class="c-mu">GRATUIT · SANS SALLE · RANG ${r}</span><span class="c-h">${done} / ${FIT.length} · +${fitXp} XP</span></div>
    ${bar(done / FIT.length * 100)}
    ${FIT.map(([id, label, when, stat, xp]) => `<button class="q ${S.day.done[id] ? 'done' : ''}" data-act="fit" data-id="${id}">
      <span class="box">✓</span><span class="tx"><b>${esc(fitLabel(id, label))}</b><i>${when} · ${STAT_NAMES[stat]}</i></span><span class="xp">+${xp}</span></button>`).join('')}
    <div class="small">${S.day.chest ? '<span class="c-gold" style="color:var(--gold)">Coffre bonus ouvert : +40 XP</span>' : 'Tout valider dans la journée : coffre bonus +40 XP. Les quantités montent avec ton rang.'}</div>
  `, 0.2)}
  <div class="panel m" style="animation-delay:.4s">
    <div class="row" style="font-size:11px;letter-spacing:1px"><span class="c-gold" style="color:var(--gold)">OR · SEMAINE</span><span><b>${eur(S.week.spent)}</b> <span class="c-mu">/ ${eur(S.profile.budget)}</span></span></div>
    ${bar(budPct, 'gold')}
    <div class="small" style="font-size:10px;letter-spacing:1px">${S.week.spent > S.profile.budget ? '<span class="c-bad">BUDGET DÉPASSÉ</span>' : 'RESTANT ' + eur(S.profile.budget - S.week.spent)} · ${S.week.recipes.length} REPAS PLANIFIÉS · SÉRIE ${S.streak} J</div>
  </div>`;
};

let scanState = { phase: 'idle', url: '', recipe: null };
VIEWS.scan = () => {
  const r = scanState.recipe;
  return `
  ${win('Analyse de contenu', `
    <label class="f"><span>LIEN TIKTOK, REEL OU SHORT</span><input id="url" type="url" inputmode="url" placeholder="https://www.tiktok.com/@…" value="${esc(scanState.url)}"></label>
    <div class="grid2"><button class="btn" data-act="paste">Coller</button><button class="btn fill" data-act="analyse">Analyser</button></div>
    <div id="log" class="m small" style="display:flex;flex-direction:column;gap:4px">${scanState.phase === 'idle' ? '&gt; en attente d\'un lien<span class="cur"></span>' : ''}</div>
    <div class="small" style="font-size:10px">PROTOTYPE : la recette affichée est un exemple. La vraie extraction des vidéos arrivera avec le serveur de l'appli.</div>
  `)}
  ${r ? recipeCard(r) : ''}
  ${S.library.length ? `<div class="sec">// RECETTES SCANNÉES</div>${S.library.slice(-5).reverse().map((x, i) => `<div class="panel row m" style="font-size:12px"><span>${esc(x.name)}</span><button class="btn" style="min-height:36px" data-act="reopen" data-i="${S.library.length - 1 - i}">Voir</button></div>`).join('')}` : ''}`;
};
function recipeCard(r) {
  return `${win('Recette détectée', `
    <h2 class="title" style="font-size:21px">${esc(r.name.toUpperCase())}</h2>
    <div class="grid4 m" style="text-align:center">
      <div class="panel" style="padding:7px 2px"><b class="c-gold" style="color:var(--gold)">${fr(r.cost, 2)}€</b><span class="small" style="font-size:9px">COÛT</span></div>
      <div class="panel" style="padding:7px 2px"><b class="c-h">${r.prot} G</b><span class="small" style="font-size:9px">PROT.</span></div>
      <div class="panel" style="padding:7px 2px"><b>${r.time} MIN</b><span class="small" style="font-size:9px">TEMPS</span></div>
      <div class="panel" style="padding:7px 2px"><b class="c-ok" style="color:var(--ok)">+30</b><span class="small" style="font-size:9px">XP</span></div>
    </div>
    <div class="m" style="display:flex;flex-direction:column;gap:5px;font-size:12px">${r.ing.map((i) => `<div class="row"><span>${esc(i.n)} · ${esc(i.q)}</span><span class="c-mu">${eur(i.c)}</span></div>`).join('')}</div>
    <div class="small" style="font-size:10px">PRIX ESTIMÉS · ${esc(S.profile.store.toUpperCase())}</div>
  `)}
  <div class="panel gold m">
    <div style="font-size:11px;font-weight:700;letter-spacing:2px;color:var(--gold)">[ ★ ] OPTIMISATION DU SYSTÈME</div>
    <div style="font-size:12px;color:var(--mu2);font-family:var(--body)">${esc(r.opti)}</div>
    <div style="font-size:12px">${eur(r.cost + r.optiCost)} · <span class="c-h">${r.prot + r.optiProt} G</span></div>
  </div>
  <div class="grid2"><button class="btn fill" data-act="addWeek">+ Ma semaine</button><button class="btn gold" data-act="cooked">J'ai cuisiné</button></div>`;
}

VIEWS.courses = () => {
  const items = {};
  S.week.recipes.forEach((r) => r.ing.forEach((i) => {
    const k = i.n; items[k] = items[k] || { n: i.n, qs: [], c: 0 }; items[k].qs.push(i.q); items[k].c += i.c;
  }));
  const list = Object.values(items);
  const total = list.reduce((a, i) => a + i.c, 0);
  const left = list.filter((i) => !S.week.checked[i.n]).reduce((a, i) => a + i.c, 0);
  return `${win('Liste de courses', list.length ? `
    <div class="row m" style="font-size:11px;letter-spacing:1px"><span class="c-mu">${S.week.recipes.length} REPAS · ${esc(S.profile.store.toUpperCase())}</span><span><b class="c-gold" style="color:var(--gold)">${eur(total)}</b> / ${eur(S.profile.budget)}</span></div>
    ${bar(total / S.profile.budget * 100, 'gold')}
    ${list.map((i) => `<button class="q ${S.week.checked[i.n] ? 'done' : ''}" data-act="check" data-n="${esc(i.n)}"><span class="box">✓</span><span class="tx"><b>${esc(i.n)}</b><i>${esc(i.qs.join(' + '))}</i></span><span class="xp" style="color:var(--mu2)">${eur(i.c)}</span></button>`).join('')}
    <div class="small">Reste à acheter : ${eur(left)}</div>
    <button class="btn bad" data-act="clearWeek">Vider la semaine</button>` : `
    <div class="m cur small">&gt; aucun repas planifié</div>
    <div class="small">Scanne une recette puis appuie sur « + Ma semaine » : ses ingrédients apparaîtront ici avec leur prix.</div>
    <button class="btn fill" data-go="scan">Scanner une recette</button>`)}
  ${S.week.recipes.length ? `<div class="sec">// REPAS DE LA SEMAINE</div>${S.week.recipes.map((r, i) => `<div class="panel row m" style="font-size:12px"><span>${esc(r.name)}<br><span class="c-mu" style="font-size:10px">${eur(r.cost)} · ${r.prot} G</span></span><button class="btn" style="min-height:36px" data-act="rmWeek" data-i="${i}">×</button></div>`).join('')}` : ''}`;
};

let metric = 'w';
VIEWS.progres = () => {
  const ms = S.measures;
  const first = ms[0], last = ms[ms.length - 1];
  const card = (lab, k, unit, goodUp) => {
    if (!last) return `<div class="panel" style="padding:9px 10px"><div class="lab">${lab}</div><b class="c-h m">—</b></div>`;
    const d = last[k] - first[k]; const good = goodUp ? d >= 0 : d <= 0;
    return `<div class="panel" style="padding:9px 10px"><div class="lab">${lab}</div><div class="row m"><b class="c-h" style="font-size:16px">${fr(last[k], 1)} ${unit}</b><span style="font-size:11px;font-weight:700;color:${d === 0 ? 'var(--mu)' : good ? 'var(--ok)' : 'var(--bad)'}">${d > 0 ? '+' : ''}${fr(d, 1)}</span></div></div>`;
  };
  const goalUp = S.profile.goal !== 'seche';
  const vals = ms.map((m) => m[metric]);
  let chart = '<div class="small" style="text-align:center;padding-top:44px">Ajoute au moins 2 mesures pour voir ta courbe.</div>';
  if (vals.length >= 2) {
    const lo = Math.min(...vals), hi = Math.max(...vals), span = (hi - lo) || 1;
    const pts = vals.map((v, i) => [Math.round(i * 300 / (vals.length - 1)), Math.round(100 - (v - lo) / span * 90)]);
    chart = `<svg viewBox="0 0 300 110" preserveAspectRatio="none" role="img" aria-label="Courbe de progression">
      <path d="M0 27.5H300M0 55H300M0 82.5H300" stroke="#17345E" stroke-width="1" fill="none"></path>
      <polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="var(--a)" stroke-width="2.5" vector-effect="non-scaling-stroke" style="filter:drop-shadow(0 0 4px var(--a))"></polyline>
      ${pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="var(--h)"></circle>`).join('')}</svg>
      <div class="ax"><span>${esc(ms[0].d.slice(5).split('-').reverse().join('/'))}</span><span>${esc(last.d.slice(5).split('-').reverse().join('/'))}</span></div>`;
  }
  const sess = S.sessions.slice(-6).reverse();
  return `${win('Rapport de progression', `
    <div class="grid2">${card('POIDS', 'w', 'KG', goalUp)}${card('MASSE GRASSE', 'fat', '%', false)}${card('MASSE MUSCU.', 'mus', 'KG', true)}
      <div class="panel" style="padding:9px 10px"><div class="lab">SÉANCES</div><b class="c-h m" style="font-size:16px">${S.sessions.length}</b></div></div>
    <div class="grid3">${[['w', 'POIDS'], ['mus', 'MUSCLE'], ['fat', 'GRAISSE']].map(([k, l]) => `<button class="chip ${metric === k ? 'on' : ''}" data-act="metric" data-k="${k}">${l}</button>`).join('')}</div>
    <div class="chart">${chart}</div>
    <div class="m small c-h cur">&gt; ${esc(insight())}</div>
  `)}
  <div class="grid2"><button class="btn fill" data-act="session">+ Séance</button><button class="btn" data-go="donnees">+ Mesure</button></div>
  <div class="sec">// SÉANCES</div>
  ${sess.length ? sess.map((s) => `<div class="panel m" style="border-left:2px solid var(--a)"><div class="row" style="font-size:12px"><b>${esc(s.type.toUpperCase())}</b><span class="c-mu">${esc(s.d.slice(5).split('-').reverse().join('/'))}</span></div>
    <div class="row" style="font-size:10px"><span style="color:var(--mu2)">${s.ex.length} exos · volume ${fr(s.vol)} kg</span><span class="c-ok" style="color:var(--ok)">+${s.xp} XP</span></div>
    ${s.prs && s.prs.length ? `<div style="font-size:10px;color:var(--gold);letter-spacing:1px">★ RECORD : ${esc(s.prs.join(', '))}</div>` : ''}</div>`).join('') : '<div class="small">Aucune séance enregistrée pour l\'instant.</div>'}`;
};
function insight() {
  const ms = S.measures;
  if (ms.length < 2) return 'enregistre tes mesures chaque semaine pour suivre tes progrès';
  const a = ms[0], b = ms[ms.length - 1], days = Math.max(1, daysBetween(a.d, b.d));
  const dm = b.mus - a.mus, df = b.fat - a.fat;
  return `en ${days} j : muscle ${dm >= 0 ? '+' : ''}${fr(dm, 1)} kg · graisse ${df >= 0 ? '+' : ''}${fr(df, 1)} pt`;
}

VIEWS.statut = () => {
  const p = progress(S.xp), r = rankOf(p), nr = xpToNextRank(p);
  const lvl = p.omega ? 'Ω' + p.omega : String(p.lvl).padStart(2, '0');
  const order = ['E', 'D', 'C', 'B', 'A', 'S'];
  const ri = order.indexOf(r);
  const st = S.stats; const mx = Math.max(20, ...Object.keys(STAT_NAMES).map((k) => st[k]));
  const cols = { force: 'var(--a)', endurance: 'var(--ok)', souplesse: '#7DD3FC', vitalite: '#F472B6', savoir: '#C084FC' };
  return `${win('Statut', `
    <div class="row" style="align-items:flex-start">
      <div class="m" style="display:flex;flex-direction:column;gap:4px;font-size:12px;min-width:0">
        <div><span class="c-mu">NOM :</span> <b>${esc(S.name.toUpperCase())}</b> <button data-act="rename" style="border:0;background:none;color:var(--a);font-size:11px">[modifier]</button></div>
        <div><span class="c-mu">NIVEAU :</span> <b class="c-h">${lvl}</b></div>
        <div><span class="c-mu">RANG :</span> <b class="c-h">${r}</b> · ${esc(RANK_NAMES[r].toUpperCase())}</div>
        <div><span class="c-mu">SÉRIE :</span> ${S.streak} JOUR${S.streak > 1 ? 'S' : ''}</div>
        <div><span class="c-mu">OR ÉCONOMISÉ :</span> <span style="color:var(--gold)">${eur(st.or)}</span></div>
      </div>${emblem(r)}
    </div>
    <div class="row m" style="font-size:10px;letter-spacing:2px"><span class="c-mu">ÉCHELLE DES RANGS</span><span class="c-h">${nr ? r + ' → ' + nr.rank + ' · ' + fr(nr.xp) + ' XP' : r === 'S' ? 'S → Ω · ' + fr(p.need - p.into) + ' XP' : 'Ω' + p.omega + ' → Ω' + (p.omega + 1)}</span></div>
    <div class="ladder">${order.map((k, i) => `<div class="rk ${k === 'S' && i !== ri ? 's' : ''} ${i < ri || r === 'Ω' ? 'past' : ''} ${i === ri ? 'on' : ''} ${i === ri + 1 ? 'next' : ''}"><b>${k}</b></div>`).join('')}<div class="rk om"><b>Ω</b></div></div>
    <div class="small m" style="text-align:center;font-size:9px;letter-spacing:2px">APRÈS S : <span style="color:#E9D5FF">Ω1 → Ω∞</span> · CHAQUE NIVEAU +12 % D'XP</div>
    <div style="border-top:1px dashed var(--ln)"></div>
    ${Object.keys(STAT_NAMES).map((k) => `<div class="stat"><span style="color:${cols[k]}">${STAT_NAMES[k]}</span><div class="bar thin"><i style="width:${st[k] / mx * 100}%;background:repeating-linear-gradient(90deg,${cols[k]} 0 6px,transparent 6px 8px)"></i></div><span>${st[k]}</span></div>`).join('')}
  `)}
  <div class="grid2"><button class="btn fill" data-go="raid">Instance / Raid</button><button class="btn" data-go="donnees">Mes données</button></div>
  <div class="sec">// RÉGLAGES</div>
  <div class="grid2"><button class="btn" data-act="sound">Sons : ${S.sound ? 'oui' : 'non'}</button><button class="btn bad" data-act="reset">Tout effacer</button></div>
  <div class="small">Tes données restent sur ce téléphone. Pour installer l'appli : Safari › Partager › « Sur l'écran d'accueil ».</div>`;
};

VIEWS.donnees = () => {
  const p = S.profile, tg = targets();
  const opt = (v, list) => list.map(([val, l]) => `<option value="${val}" ${String(v) === String(val) ? 'selected' : ''}>${l}</option>`).join('');
  return `${win('Données du joueur', `
    <div class="m cur small">&gt; saisie des paramètres</div>
    <div class="lab">OBJECTIF</div>
    <div class="grid3">${[['seche', 'SÈCHE'], ['maintien', 'MAINTIEN'], ['masse', 'MASSE']].map(([k, l]) => `<button class="chip ${p.goal === k ? 'on' : ''}" data-act="goal" data-k="${k}">${l}</button>`).join('')}</div>
    <form id="fdata" class="grid2" onsubmit="return false">
      <label class="f"><span>POIDS (KG)</span><input name="w" type="number" step="0.1" inputmode="decimal" value="${p.w}"></label>
      <label class="f"><span>TAILLE (CM)</span><input name="h" type="number" inputmode="numeric" value="${p.h}"></label>
      <label class="f"><span>ÂGE</span><input name="age" type="number" inputmode="numeric" value="${p.age}"></label>
      <label class="f"><span>SEXE</span><select name="sex">${opt(p.sex, [['h', 'Homme'], ['f', 'Femme']])}</select></label>
      <label class="f"><span>MASSE GRASSE (%)</span><input name="fat" type="number" step="0.1" inputmode="decimal" value="${p.fat}"></label>
      <label class="f"><span>MASSE MUSCU. (KG)</span><input name="mus" type="number" step="0.1" inputmode="decimal" value="${p.mus}"></label>
      <label class="f"><span>ACTIVITÉ</span><select name="act">${opt(p.act, [[1.2, 'Sédentaire'], [1.375, '1–2 séances'], [1.55, '3–4 séances'], [1.725, '5+ séances']])}</select></label>
      <label class="f"><span>REPAS / JOUR</span><input name="meals" type="number" inputmode="numeric" value="${p.meals}"></label>
      <label class="f"><span>BUDGET / SEMAINE (€)</span><input name="budget" type="number" inputmode="decimal" value="${p.budget}"></label>
      <label class="f"><span>MAGASIN</span><select name="store">${opt(p.store, Object.keys(STORE_K).map((s) => [s, s]))}</select></label>
      <label class="f" style="grid-column:1/-1"><span>EXCLUSIONS / ALLERGIES</span><input name="excl" type="text" placeholder="ex : porc, lactose" value="${esc(p.excl)}"></label>
    </form>
  `)}
  <div class="panel blue m">
    <div style="font-size:11px;font-weight:700;letter-spacing:3px" class="c-h">CALCUL DU SYSTÈME</div>
    <div class="grid3" style="text-align:center" id="calc">${calcCells(tg)}</div>
    <div class="small" style="font-family:var(--body);font-size:10px">Estimations indicatives (formule de Mifflin-St Jeor), pas un avis médical.</div>
  </div>
  <button class="btn fill" data-act="saveData" style="min-height:50px">Valider et enregistrer la mesure</button>`;
};
const calcCells = (tg) => `<div class="panel" style="padding:8px 2px"><b class="c-h" style="font-size:17px">${tg.prot} G</b><span class="small" style="font-size:9px">PROTÉINES / J</span></div>
  <div class="panel" style="padding:8px 2px"><b style="font-size:17px">${fr(tg.kcal)}</b><span class="small" style="font-size:9px">KCAL / J</span></div>
  <div class="panel" style="padding:8px 2px"><b style="font-size:17px;color:var(--gold)">${fr(tg.perMeal, 2)} €</b><span class="small" style="font-size:9px">PAR REPAS</span></div>`;
function readData() {
  const f = $('#fdata'); if (!f) return;
  const v = Object.fromEntries(new FormData(f).entries());
  const num = (x, d) => { const n = parseFloat(String(x).replace(',', '.')); return isFinite(n) && n > 0 ? n : d; };
  Object.assign(S.profile, { w: num(v.w, S.profile.w), h: num(v.h, S.profile.h), age: num(v.age, S.profile.age), sex: v.sex, fat: num(v.fat, S.profile.fat), mus: num(v.mus, S.profile.mus), act: num(v.act, 1.55), meals: Math.round(num(v.meals, 3)), budget: num(v.budget, 40), store: v.store, excl: v.excl || '' });
}

let timerI;
VIEWS.raid = () => {
  const stList = [['dispo', 'DISPONIBLE', 'var(--ok)', ''], ['instance', 'EN INSTANCE', 'var(--h)', 'dia'], ['repos', 'EN REPOS', 'var(--gold)', 'dia'], ['off', 'HORS LIGNE', 'var(--mu)', '']];
  const raids = S.raids.filter((r) => r.date >= today()).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return `${win('Statut du chasseur', `
    <div class="grid2">${stList.map(([k, l, c, sh]) => `<button class="chip ${S.status === k ? 'on' : ''}" data-act="status" data-k="${k}"><span class="dot ${sh}" style="background:${c};box-shadow:0 0 6px ${c}"></span>${l}</button>`).join('')}</div>
    ${S.status === 'instance' ? `<div class="panel blue" style="animation:pp .5s both">
      <div class="row m" style="font-size:10px;letter-spacing:2px"><span class="c-h">◆ INSTANCE SOLO · EN COURS</span><span style="color:var(--ok)">+15 XP / 15 MIN</span></div>
      <div id="timer" class="gl" style="font:800 40px var(--head);text-align:center;letter-spacing:3px;color:var(--h)">00:00:00</div>
      <div class="grid2"><button class="btn fill" data-act="session">+ Séance</button><button class="btn bad" data-act="leave">Quitter</button></div></div>`
    : `<div class="small">Arrivé à la salle ? Passe « En instance » : le chrono démarre, et chaque quart d'heure te rapporte de l'XP.</div>`}
  `)}
  ${win('Préparer un raid', `
    <form id="fraid" class="grid2" onsubmit="return false">
      <label class="f"><span>TYPE</span><select name="type">${['Legs', 'Push', 'Pull', 'Full body', 'Cardio'].map((x) => `<option>${x}</option>`).join('')}</select></label>
      <label class="f"><span>SALLE</span><input name="gym" type="text" placeholder="Ta salle"></label>
      <label class="f"><span>DATE</span><input name="date" type="date" value="${today()}"></label>
      <label class="f"><span>HEURE</span><input name="time" type="time" value="18:30"></label>
      <label class="f" style="grid-column:1/-1"><span>ROSTER (PSEUDOS SÉPARÉS PAR DES VIRGULES, 3 MAX)</span><input name="roster" type="text" placeholder="ex : Yuto, Inès, Karim"></label>
    </form>
    <div class="panel gold m" style="font-size:10px;letter-spacing:1px;color:var(--gold)">BONUS DE RAID : +25 % D'XP SUR LA SÉANCE QUAND TU LA VALIDES LE JOUR DU RAID</div>
    <button class="btn fill" data-act="createRaid">Créer le raid et inviter</button>
    <div class="small" style="font-size:10px">L'invitation part par le partage de ton téléphone (Messages, WhatsApp, Discord…).</div>
  `, 0.2)}
  ${raids.length ? `<div class="sec">// RAIDS À VENIR</div>${raids.map((r) => `<div class="panel m" style="border-left:2px solid var(--a)">
    <div class="row" style="font-size:12px"><b>${esc(r.type.toUpperCase())}${r.gym ? ' · ' + esc(r.gym) : ''}</b><span class="c-h">${esc(r.date.slice(5).split('-').reverse().join('/'))} ${esc(r.time)}</span></div>
    <div class="small">ROSTER : ${esc(S.name)}${r.roster.length ? ', ' + esc(r.roster.join(', ')) : ''}</div>
    <div class="grid2"><button class="btn" style="min-height:38px" data-act="shareRaid" data-id="${r.id}">Partager</button><button class="btn bad" style="min-height:38px" data-act="rmRaid" data-id="${r.id}">Annuler</button></div></div>`).join('')}` : ''}`;
};
function startTimer() {
  stopTimer();
  const tick = () => {
    const el = $('#timer'); if (!el || !S.instanceStart) return;
    const s = Math.floor((Date.now() - S.instanceStart) / 1000), p = (n) => String(n).padStart(2, '0');
    el.textContent = p(Math.floor(s / 3600)) + ':' + p(Math.floor(s / 60) % 60) + ':' + p(s % 60);
  };
  tick(); timerI = setInterval(tick, 1000);
}
function stopTimer() { clearInterval(timerI); }

/* ---------- Saisie d'une séance ---------- */
function sessionModal() {
  const row = (i) => `<div class="grid4" data-row="${i}" style="grid-template-columns:2fr 1fr 1fr 1fr">
    <input name="n" placeholder="Exercice" aria-label="Exercice"><input name="s" type="number" inputmode="numeric" placeholder="Séries" aria-label="Séries">
    <input name="r" type="number" inputmode="numeric" placeholder="Reps" aria-label="Répétitions"><input name="kg" type="number" step="0.5" inputmode="decimal" placeholder="Kg" aria-label="Charge en kg"></div>`;
  overlay(win('Nouvelle séance', `<div class="modal-scroll" style="display:flex;flex-direction:column;gap:10px">
    <label class="f"><span>TYPE</span><select id="stype">${['Push', 'Pull', 'Legs', 'Full body', 'Cardio', 'Maison'].map((x) => `<option>${x}</option>`).join('')}</select></label>
    <div class="lab">EXERCICES (SÉRIES · REPS · KG)</div>
    <div id="rows" style="display:flex;flex-direction:column;gap:6px">${row(0)}${row(1)}${row(2)}</div>
    <button class="btn ghost" data-act="addRow">+ Exercice</button>
    <div class="grid2"><button class="btn" data-act="close">Annuler</button><button class="btn fill" data-act="saveSession">Valider</button></div></div>`));
}
function saveSession() {
  const type = $('#stype').value;
  const ex = [...document.querySelectorAll('#rows [data-row]')].map((r) => {
    const g = (n) => r.querySelector(`[name="${n}"]`).value;
    return { n: g('n').trim(), s: +g('s') || 0, r: +g('r') || 0, kg: +String(g('kg')).replace(',', '.') || 0 };
  }).filter((e) => e.n);
  if (!ex.length) { toast('Ajoute au moins un exercice.', 'refus'); return; }
  const vol = Math.round(ex.reduce((a, e) => a + e.s * e.r * e.kg, 0));
  const prs = [];
  ex.forEach((e) => { const k = e.n.toLowerCase(); if (e.kg > 0 && e.kg > (S.prs[k] || 0)) { if (S.prs[k]) prs.push(e.n + ' ' + fr(e.kg, 1) + ' kg'); S.prs[k] = e.kg; } });
  const raidToday = S.raids.some((r) => r.date === today());
  let xp = 40 + prs.length * 10; if (raidToday) xp = Math.round(xp * 1.25);
  S.stats.force += 1; if (type === 'Cardio') S.stats.endurance += 1;
  closeOverlay();
  const got = addXP(xp, prs.length ? '★ Record battu' : 'Séance validée');
  S.sessions.push({ d: today(), type, ex, vol, prs, xp: got });
  save(); if (route === 'progres') render();
}

/* ---------- Actions ---------- */
const ACT = {
  enter() { S.started = true; save(); sfx('demarrage', 0.6); route = 'quetes'; render(); },
  close() { closeOverlay(); render(); },
  prot(el) {
    const tg = targets(); S.day.prot = clamp(S.day.prot + +el.dataset.v, 0, 999); save(); sfx('tap', 0.5); render();
    if (S.day.prot >= tg.prot && !S.day.protClaimed) toast('Objectif protéines atteint. Réclame ta récompense.', 'notification');
  },
  claimProt() { S.day.protClaimed = true; S.stats.force += 1; save(); sfx('quete_accomplie'); addXP(50, 'Quête accomplie'); render(); },
  fit(el) {
    const id = el.dataset.id, f = FIT.find((x) => x[0] === id);
    if (S.day.done[id]) { delete S.day.done[id]; S.stats[f[3]] = Math.max(0, S.stats[f[3]] - 1); removeXP(f[4]); save(); render(); return; }
    S.day.done[id] = true; S.stats[f[3]] += 1; save();
    addXP(f[4], f[1].split(' ·')[0]);
    if (FIT.every(([k]) => S.day.done[k]) && !S.day.chest) { S.day.chest = true; save(); setTimeout(() => { sfx('quete_accomplie'); addXP(40, 'Coffre bonus'); render(); }, 900); }
    render();
  },
  async paste() { try { const t = await navigator.clipboard.readText(); $('#url').value = t; scanState.url = t; } catch (e) { toast('Colle le lien à la main dans le champ.'); } },
  analyse() {
    const url = ($('#url').value || '').trim(); scanState.url = url;
    if (!/tiktok\.com|instagram\.com|youtube\.com|youtu\.be/i.test(url)) { toast('Lien non reconnu : TikTok, Instagram ou YouTube.', 'refus'); return; }
    let h = 0; for (const c of url) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const src = /tiktok/i.test(url) ? 'TIKTOK' : /instagram/i.test(url) ? 'INSTAGRAM' : 'YOUTUBE';
    scanState = { phase: 'run', url, recipe: null }; render(); sfx('scan');
    const log = $('#log'); log.innerHTML = '';
    const lines = ['&gt; source : ' + src + ' ......... <span class="c-ok">OK</span>', '&gt; transcription audio ...... <span class="c-ok">OK</span>', '&gt; détection ingrédients .... <span class="c-ok">TROUVÉS</span>', '&gt; calcul coût / macros ..... <span class="c-ok">OK</span>'];
    lines.forEach((l, i) => setTimeout(() => { if ($('#log')) $('#log').insertAdjacentHTML('beforeend', `<div class="up">${l}</div>`); }, 250 + i * 300));
    setTimeout(() => {
      const r = priced(DEMO[h % DEMO.length]);
      scanState = { phase: 'done', url, recipe: r };
      S.library.push(r); if (S.library.length > 30) S.library.shift(); save();
      sfx('notification'); render();
    }, 1600);
  },
  reopen(el) { scanState = { phase: 'done', url: '', recipe: S.library[+el.dataset.i] }; render(); },
  addWeek() {
    const r = scanState.recipe; if (!r) return;
    S.week.recipes.push(r); save();
    const total = S.week.recipes.reduce((a, x) => a + x.cost, 0);
    if (total > S.profile.budget) toast('Attention : ta liste dépasse ton budget de la semaine.', 'alerte'); else toast('Ajouté à ta semaine et à la liste de courses.', 'notification');
  },
  cooked() {
    const r = scanState.recipe; if (!r) return;
    S.day.prot = clamp(S.day.prot + r.prot, 0, 999); S.week.spent += r.cost; S.stats.savoir += 1;
    const saved = Math.max(0, targets().perMeal - r.cost); S.stats.or = Math.round((S.stats.or + saved) * 100) / 100; save();
    addXP(30, 'Recette cuisinée'); render();
    if (S.week.spent > S.profile.budget) setTimeout(() => toast('Budget de la semaine dépassé.', 'alerte'), 1200);
  },
  check(el) { const n = el.dataset.n; S.week.checked[n] = !S.week.checked[n]; save(); sfx('tap', 0.5); render(); },
  rmWeek(el) { S.week.recipes.splice(+el.dataset.i, 1); save(); render(); },
  clearWeek() { ask('Vider les repas et la liste de la semaine ?', () => { S.week.recipes = []; S.week.checked = {}; save(); render(); }); },
  metric(el) { metric = el.dataset.k; sfx('tap', 0.5); render(); },
  session() { sfx('fenetre_ouverture', 0.5); sessionModal(); },
  addRow() {
    const rows = $('#rows'); const i = rows.children.length;
    rows.insertAdjacentHTML('beforeend', rows.lastElementChild.outerHTML.replace(/data-row="\d+"/, `data-row="${i}"`).replace(/ value="[^"]*"/g, ''));
    rows.lastElementChild.querySelectorAll('input').forEach((x) => { x.value = ''; });
  },
  saveSession() { saveSession(); },
  goal(el) { readData(); S.profile.goal = el.dataset.k; save(); sfx('tap', 0.5); render(); },
  saveData() {
    readData();
    const p = S.profile, t = today();
    const m = { d: t, w: p.w, fat: p.fat, mus: p.mus };
    const i = S.measures.findIndex((x) => x.d === t);
    const first = i < 0;
    if (first) S.measures.push(m); else S.measures[i] = m;
    save();
    if (first) addXP(10, 'Mesure enregistrée'); else toast('Mesure du jour mise à jour.', 'notification');
    render();
  },
  rename() { overlay(win('Nom du chasseur', `<label class="f"><span>TON NOM</span><input id="nm" maxlength="16" value="${esc(S.name)}"></label><div class="grid2"><button class="btn" data-act="close">Annuler</button><button class="btn fill" data-act="saveName">Valider</button></div>`)); },
  saveName() { const n = ($('#nm').value || '').trim(); if (n) { S.name = n.slice(0, 16); save(); } closeOverlay(); render(); },
  yes() { const f = pending; pending = null; closeOverlay(); if (f) f(); },
  sound() { S.sound = !S.sound; save(); render(); sfx('tap'); },
  reset() { ask('Effacer toute ta progression ? C\'est définitif.', () => { try { localStorage.removeItem(KEY); } catch (e) { /* rien */ } S = DEFAULT(); route = 'splash'; render(); }); },
  status(el) {
    const k = el.dataset.k;
    if (S.status === 'instance' && k !== 'instance') ACT.leave(true);
    S.status = k; if (k === 'instance') { S.instanceStart = Date.now(); toast('Instance ouverte. Le chrono tourne.', 'notification'); }
    save(); render();
  },
  leave(silent) {
    if (S.instanceStart) {
      const q = Math.min(8, Math.floor((Date.now() - S.instanceStart) / 900000));
      S.instanceStart = null; S.status = 'dispo'; save();
      if (q > 0) addXP(q * 15, 'Instance terminée'); else if (silent !== true) toast('Instance fermée (moins de 15 min : pas d\'XP).');
    }
    if (silent !== true) render();
  },
  createRaid() {
    const v = Object.fromEntries(new FormData($('#fraid')).entries());
    if (!v.date || v.date < today()) { toast('Choisis une date à venir.', 'refus'); return; }
    const r = { id: Date.now().toString(36), type: v.type, gym: (v.gym || '').trim().slice(0, 30), date: v.date, time: v.time || '18:30', roster: (v.roster || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 3) };
    S.raids.push(r); save(); toast('Raid créé.', 'notification'); render(); shareRaid(r);
  },
  shareRaid(el) { const r = S.raids.find((x) => x.id === el.dataset.id); if (r) shareRaid(r); },
  rmRaid(el) { S.raids = S.raids.filter((x) => x.id !== el.dataset.id); save(); render(); }
};
let pending = null;
function ask(msg, yes) { pending = yes; sfx('alerte', 0.6); overlay(win('Confirmation', `<div class="m" style="font-size:13px;line-height:1.5">${esc(msg)}</div><div class="grid2"><button class="btn" data-act="close">Non</button><button class="btn bad" data-act="yes">Oui</button></div>`)); }
function shareRaid(r) {
  const d = r.date.split('-').reverse().join('/');
  const text = `[ SYSTÈME ] Raid ${r.type} le ${d} à ${r.time}${r.gym ? ' · ' + r.gym : ''}. Rejoins le roster de ${S.name} sur Hidden Leveling. Bonus : +25 % d'XP.`;
  const copy = () => { if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Invitation copiée : colle-la à ton roster.'), () => toast('Invitation : ' + text)); else toast('Invitation : ' + text); };
  if (navigator.share) navigator.share({ title: 'Raid Hidden Leveling', text }).catch((e) => { if (!e || e.name !== 'AbortError') copy(); });
  else copy();
}

/* ---------- Événements ---------- */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-go],[data-act]');
  if (!el) return;
  if (el.dataset.go) { go(el.dataset.go); return; }
  const a = ACT[el.dataset.act];
  if (a) a(el);
});
document.addEventListener('input', (e) => {
  if (e.target.closest('#fdata')) { readData(); const c = $('#calc'); if (c) c.innerHTML = calcCells(targets()); save(); }
  if (e.target.id === 'url') scanState.url = e.target.value;
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

/* Particules de fond */
const pt = $('#particles');
[[6, 0, 9], [19, 3, 7], [33, 5.5, 10], [51, 1.5, 8], [64, 4, 9], [78, 2.2, 7.5], [90, 6, 10]].forEach(([x, d, t]) => {
  const s = document.createElement('span'); s.className = 'p'; s.style.cssText = `left:${x}%;animation-delay:${d}s;animation-duration:${t}s`; pt.appendChild(s);
});

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

render();
})();
