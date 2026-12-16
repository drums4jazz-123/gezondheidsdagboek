/* Gezondheidsdagboek – app-logica. Alle gegevens blijven lokaal (localStorage). */
{
'use strict';
const KEY = 'gezondheidsdagboek.v1';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const MED_COLORS = ['#e4572e', '#17bebb', '#f3a712', '#76b041', '#a23b72', '#2e86ab', '#c73e1d', '#6c757d'];

/* ---------- datums (altijd lokale tijd) ---------- */
const pad = n => String(n).padStart(2, '0');
const keyOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return keyOf(d); };
const todayKey = () => keyOf(new Date());
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const fmtLong = k => parseKey(k).toLocaleDateString('nl-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtShort = k => parseKey(k).toLocaleDateString('nl-BE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const num = v => { if (v === '' || v === null || v === undefined) return null; const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : null; };

/* ---------- opslag ---------- */
function defaults() {
  return {
    v: 3,
    meds: [],
    symptoms: [
      { id: 's_duizel', name: 'Duizeligheid', active: true },
      { id: 's_tinnit', name: 'Tinnitus', active: true }
    ],
    days: {},
    lastBackup: null
  };
}
function valid(s) {
  return s && typeof s === 'object' && Array.isArray(s.meds) && Array.isArray(s.symptoms) && s.days && typeof s.days === 'object';
}
const LEVELS = ['', 'geen', 'weinig', 'matig', 'veel', 'zeer veel'];
/* Symptoomschaal per versie van de opslag:
   v1: 0-10
   v2: 1 = weinig, 2 = middelmatig, 3 = veel
   v3: 1 = geen (tot v1.4: zeer weinig), 2 = weinig, 3 = matig, 4 = veel, 5 = zeer veel (5 smileys, zoals een VAS-schaal)
   Bij v2 -> v3 behouden de woorden hun betekenis: weinig -> 2, middelmatig -> 3, veel -> 4. */
function migrate(s) {
  if (!s.v || s.v < 2) {
    for (const d of Object.values(s.days)) for (const id in (d.sym || {})) {
      const v = d.sym[id]; d.sym[id] = v <= 3 ? 1 : v <= 6 ? 2 : 3;
    }
    s.v = 2;
  }
  if (s.v < 3) {
    for (const d of Object.values(s.days)) for (const id in (d.sym || {})) {
      const v = d.sym[id]; d.sym[id] = v === 1 ? 2 : v === 2 ? 3 : 4;
    }
    s.v = 3;
  }
  return s;
}
let S;
try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; }
if (!valid(S)) S = defaults(); else migrate(S);
let storageOk = true;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); storageOk = true; }
  catch (e) { storageOk = false; toast('Opslaan mislukt: opslag niet beschikbaar.'); }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- toast ---------- */
let tT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.remove('hide'); clearTimeout(tT); tT = setTimeout(() => t.classList.add('hide'), 2600); }

/* ---------- navigatie ---------- */
function show(v) {
  for (const s of ['cal', 'lists', 'exp']) $('v-' + s).classList.toggle('hide', s !== v);
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-current', b.dataset.v === v));
  if (v === 'cal') { renderCal(); if (!dirty) openDay(); }
  if (v === 'lists') renderAdmin();
  if (v === 'exp') renderExport();
  window.scrollTo(0, 0);
}
document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => guard(() => show(b.dataset.v))));

/* ---------- kalender ---------- */
let sel = todayKey();
let view = parseKey(sel); view.setDate(1);
const scoreColor = s => s <= 7 ? '#c0392b' : s <= 11 ? '#e67e22' : s <= 14 ? '#b8a200' : '#27ae60';
const medColor = id => { const i = S.meds.findIndex(m => m.id === id); return MED_COLORS[(i < 0 ? 0 : i) % MED_COLORS.length]; };

function renderCal() {
  $('monthLbl').textContent = cap(view.toLocaleDateString('nl-BE', { month: 'long', year: 'numeric' }));
  const first = new Date(view.getFullYear(), view.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7; // maandag = 0
  const dim = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const tk = todayKey();
  let h = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'].map(d => '<div class="wd">' + d + '</div>').join('');
  for (let i = 0; i < offset; i++) h += '<div class="day out"></div>';
  for (let d = 1; d <= dim; d++) {
    const k = keyOf(new Date(view.getFullYear(), view.getMonth(), d));
    const e = S.days[k];
    let inner = d + '';
    if (e) {
      const ids = Object.keys(e.meds || {});
      if (ids.length) inner += '<span class="dots">' + ids.slice(0, 4).map(id => '<i style="background:' + medColor(id) + '"></i>').join('') + '</span>';
      if (e.score !== null && e.score !== undefined) inner += '<span class="sc" style="background:' + scoreColor(e.score) + '">' + e.score + '</span>';
    }
    const cls = 'day' + (k === tk ? ' today' : '') + (k === sel ? ' sel' : '');
    h += '<button class="' + cls + '" data-k="' + k + '" aria-label="' + esc(fmtLong(k)) + '">' + inner + '</button>';
  }
  $('cal').innerHTML = h;
  // back-upherinnering
  const n = Object.keys(S.days).length;
  const last = S.lastBackup ? new Date(S.lastBackup) : null;
  const old = !last || (Date.now() - last.getTime()) > 14 * 864e5;
  const b = $('bkBanner');
  if (n >= 3 && old) { b.textContent = last ? 'Je laatste back-up is meer dan 2 weken oud. Maak er een via Export.' : 'Je hebt nog geen back-up gemaakt. Doe dat via Export.'; b.classList.remove('hide'); }
  else b.classList.add('hide');
}
$('cal').addEventListener('click', e => {
  const b = e.target.closest('.day[data-k]'); if (!b) return;
  if (b.dataset.k === sel) return;
  guard(() => {
    sel = b.dataset.k; renderCal(); openDay();
    $('editor').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });
});
$('prevM').addEventListener('click', () => { view.setMonth(view.getMonth() - 1); renderCal(); });
$('nextM').addEventListener('click', () => { view.setMonth(view.getMonth() + 1); renderCal(); });
$('todayBtn').addEventListener('click', () => guard(() => { sel = todayKey(); view = parseKey(sel); view.setDate(1); renderCal(); openDay(); }));

/* ---------- dag-editor ---------- */
/* Wijzigingen gaan eerst naar een kladversie (draft) van de gekozen dag.
   Pas na 'Bevestigen' worden ze op die kalenderdag opgeslagen. */
let draft = null, dirty = false, afterLeave = null;
const blank = () => ({ score: null, meds: {}, sym: {}, note: '' });
const day = () => draft;
function openDay() {
  const src = S.days[sel];
  draft = src ? JSON.parse(JSON.stringify(src)) : blank();
  draft.meds = draft.meds || {}; draft.sym = draft.sym || {};
  setDirty(false); renderEditor();
}
function setDirty(v) {
  dirty = v;
  $('confirmDay').disabled = !v;
  const l = $('savedLbl');
  clearTimeout(l._t);
  if (v) { l.textContent = 'Nog niet bevestigd'; l.classList.add('warn'); l.style.opacity = 1; }
  else { l.classList.remove('warn'); l.style.opacity = 0; }
}
function commit() { setDirty(true); $('leaveConfirm').classList.add('hide'); }
function confirmDay() {
  const d = draft;
  const empty = (d.score === null || d.score === undefined) && !Object.keys(d.meds).length && !Object.keys(d.sym).length && !(d.note || '').trim();
  if (empty) delete S.days[sel]; else { d.updated = new Date().toISOString(); S.days[sel] = JSON.parse(JSON.stringify(d)); }
  save();
  if (!storageOk) return false;
  setDirty(false); renderCal();
  const l = $('savedLbl'); l.textContent = 'Opgeslagen ✓'; l.style.opacity = 1;
  l._t = setTimeout(() => { l.style.opacity = 0; }, 2000);
  toast(empty ? 'Dag is leeg: niets opgeslagen.' : 'Opgeslagen op ' + fmtShort(sel) + '.');
  return true;
}
/* vraag wat er met niet-bevestigde wijzigingen moet gebeuren vóór je een andere dag of ander scherm opent */
function guard(fn) {
  if (!dirty) { fn(); return; }
  afterLeave = fn;
  $('leaveConfirm').classList.remove('hide');
  $('leaveConfirm').scrollIntoView({ block: 'center' });
}
function setScoreUI(v) {
  $('scOut').textContent = v === null || v === undefined ? '–' : v;
  $('scRange').classList.toggle('unset', v === null || v === undefined);
  if (v !== null && v !== undefined) $('scRange').value = v;
}
function renderEditor() {
  const d = day();
  $('dayTitle').textContent = cap(fmtLong(sel));
  $('delConfirm').classList.add('hide');
  $('leaveConfirm').classList.add('hide');
  setScoreUI(d.score);
  // medicatie: actieve + die van deze dag
  const meds = S.meds.filter(m => m.active || (d.meds && d.meds[m.id] !== undefined));
  $('medList').innerHTML = meds.length ? meds.map(m => {
    const on = d.meds[m.id] !== undefined;
    const v = on ? d.meds[m.id] : (m.dose ?? '');
    return '<div class="med" data-id="' + m.id + '"><label class="chk"><input type="checkbox"' + (on ? ' checked' : '') + '><span>' + esc(m.name) + '</span></label>' +
      '<span class="mg' + (on ? '' : ' unset') + '"><input type="text" inputmode="decimal" value="' + esc(String(v).replace('.', ',')) + '" aria-label="Dosis ' + esc(m.name) + ' in mg"' + (on ? '' : ' disabled') + '>mg</span></div>';
  }).join('') : '<p class="muted">Nog geen medicatie. Voeg ze toe via <b>Lijsten</b>.</p>';
  $('copyPrev').classList.toggle('hide', !meds.length);
  // symptomen
  const syms = S.symptoms.filter(s => s.active || (d.sym && d.sym[s.id] !== undefined));
  $('symList').innerHTML = syms.length ? syms.map(s => {
    const v = d.sym[s.id];
    return '<div class="sym" data-id="' + s.id + '"><div class="top"><span>' + esc(s.name) + '</span></div>' +
      '<div class="seg" role="group" aria-label="' + esc(s.name) + '">' +
      [1, 2, 3, 4, 5].map(l => '<button type="button" data-l="' + l + '" aria-pressed="' + (v === l) + '" aria-label="' + esc(s.name) + ': ' + LEVELS[l] + '">' + face(l) + '<span>' + LEVELS[l] + '</span></button>').join('') + '</div></div>';
  }).join('') : '<p class="muted">Geen symptomen actief. Voeg ze toe via <b>Lijsten</b>.</p>';
  $('note').value = d.note || '';
}
// score
/* smiley per niveau: 1 = breed lachend (groen) ... 5 = erg ongelukkig (rood) */
const FACE_COL = ['', '#2e9e5b', '#8cbf3f', '#f2c12e', '#f08a24', '#d63c2f'];
const FACE_MOUTH = ['', 'M11 22q7 7 14 0', 'M12 23q6 4 12 0', 'M12 24h12', 'M12 26q6-4 12 0', 'M11 27q7-7 14 0'];
function face(l) {
  return '<svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16" fill="' + FACE_COL[l] + '"/>' +
    '<circle cx="12.5" cy="14" r="2.2" fill="#1b1830"/><circle cx="23.5" cy="14" r="2.2" fill="#1b1830"/>' +
    (l === 5 ? '<path d="M8.5 9.5l6 2M27.5 9.5l-6 2" stroke="#1b1830" stroke-width="2" stroke-linecap="round"/>' : '') +
    '<path d="' + FACE_MOUTH[l] + '" fill="none" stroke="#1b1830" stroke-width="2.4" stroke-linecap="round"/></svg>';
}
function setScore(v) { const d = day(); d.score = v; setScoreUI(v); commit(d); }
$('scRange').addEventListener('input', e => setScore(+e.target.value));
$('scMin').addEventListener('click', () => { const s = day().score; setScore(s === null || s === undefined ? 10 : Math.max(0, s - 1)); });
$('scPlus').addEventListener('click', () => { const s = day().score; setScore(s === null || s === undefined ? 10 : Math.min(20, s + 1)); });
$('scClr').addEventListener('click', () => setScore(null));
// medicatie
$('medList').addEventListener('change', e => {
  const row = e.target.closest('.med'); if (!row) return;
  const id = row.dataset.id, d = day(), cb = row.querySelector('input[type=checkbox]'), inp = row.querySelector('.mg input');
  if (e.target === cb) {
    inp.disabled = !cb.checked; row.querySelector('.mg').classList.toggle('unset', !cb.checked);
    if (cb.checked) { const v = num(inp.value); d.meds[id] = v === null ? 0 : v; } else delete d.meds[id];
    commit(d);
  }
});
$('medList').addEventListener('input', e => {
  if (!e.target.closest('.mg')) return;
  const row = e.target.closest('.med'), d = day(), v = num(e.target.value);
  if (d.meds[row.dataset.id] === undefined) return;
  d.meds[row.dataset.id] = v === null ? 0 : v; commit(d);
});
$('copyPrev').addEventListener('click', () => {
  let k = addDays(sel, -1), found = null;
  for (let i = 0; i < 60 && !found; i++, k = addDays(k, -1)) if (S.days[k] && Object.keys(S.days[k].meds || {}).length) found = k;
  if (!found) { toast('Geen eerdere dag met medicatie gevonden.'); return; }
  const d = day(); d.meds = Object.assign({}, S.days[found].meds); renderEditor(); commit(d);
  toast('Medicatie overgenomen van ' + fmtShort(found) + '.');
});
// symptomen
// tik op een keuze om ze te kiezen, nog eens tikken maakt ze leeg
$('symList').addEventListener('click', e => {
  const b = e.target.closest('[data-l]'); if (!b) return;
  const row = b.closest('.sym'), d = day(), l = +b.dataset.l, id = row.dataset.id;
  if (d.sym[id] === l) delete d.sym[id]; else d.sym[id] = l;
  row.querySelectorAll('[data-l]').forEach(x => x.setAttribute('aria-pressed', +x.dataset.l === d.sym[id]));
  commit(d);
});
// notitie
$('note').addEventListener('input', e => { const d = day(); d.note = e.target.value; commit(d); });
// dag wissen
$('delDay').addEventListener('click', () => $('delConfirm').classList.remove('hide'));
$('delNo').addEventListener('click', () => $('delConfirm').classList.add('hide'));
$('delYes').addEventListener('click', () => { delete S.days[sel]; save(); renderCal(); openDay(); toast('Dag gewist.'); });
// bevestigen
$('confirmDay').addEventListener('click', confirmDay);
$('lvSave').addEventListener('click', () => { if (confirmDay()) { const f = afterLeave; afterLeave = null; $('leaveConfirm').classList.add('hide'); if (f) f(); } });
$('lvDrop').addEventListener('click', () => { const f = afterLeave; afterLeave = null; setDirty(false); $('leaveConfirm').classList.add('hide'); if (f) f(); else openDay(); });
$('lvStay').addEventListener('click', () => { afterLeave = null; $('leaveConfirm').classList.add('hide'); });
window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- lijsten beheren ---------- */
const usedMed = id => Object.values(S.days).some(d => d.meds && d.meds[id] !== undefined);
const usedSym = id => Object.values(S.days).some(d => d.sym && d.sym[id] !== undefined);
function renderAdmin() {
  $('medAdmin').innerHTML = S.meds.length ? S.meds.map(m =>
    '<div class="item' + (m.active ? '' : ' off') + '" data-id="' + m.id + '">' +
    '<input type="text" data-f="name" value="' + esc(m.name) + '" aria-label="Naam">' +
    '<input type="text" inputmode="decimal" data-f="dose" value="' + esc(m.dose === null || m.dose === undefined ? '' : String(m.dose).replace('.', ',')) + '" placeholder="mg" aria-label="Standaarddosis mg">' +
    '<button class="iconbtn" data-act aria-label="' + (usedMed(m.id) ? (m.active ? 'Inactief maken' : 'Opnieuw actief maken') : 'Verwijderen') + '" title="' + (usedMed(m.id) ? (m.active ? 'Inactief maken' : 'Activeren') : 'Verwijderen') + '">' + (usedMed(m.id) ? (m.active ? '⏸' : '▶') : '✕') + '</button></div>'
  ).join('') : '<p class="muted" style="margin:0 0 6px">Nog geen medicatie toegevoegd.</p>';
  $('symAdmin').innerHTML = S.symptoms.map(s =>
    '<div class="item sy' + (s.active ? '' : ' off') + '" data-id="' + s.id + '">' +
    '<input type="text" data-f="name" value="' + esc(s.name) + '" aria-label="Naam">' +
    '<button class="iconbtn" data-act aria-label="' + (usedSym(s.id) ? (s.active ? 'Inactief maken' : 'Opnieuw actief maken') : 'Verwijderen') + '">' + (usedSym(s.id) ? (s.active ? '⏸' : '▶') : '✕') + '</button></div>'
  ).join('');
}
function adminHandlers(box, list, used) {
  box.addEventListener('change', e => {
    const row = e.target.closest('.item'); if (!row || !e.target.dataset.f) return;
    const it = list().find(x => x.id === row.dataset.id); if (!it) return;
    if (e.target.dataset.f === 'name') { const v = e.target.value.trim(); if (v) it.name = v; else e.target.value = it.name; }
    else it.dose = num(e.target.value);
    save(); toast('Bewaard.');
  });
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const row = b.closest('.item'), arr = list(), i = arr.findIndex(x => x.id === row.dataset.id);
    if (i < 0) return;
    if (used(arr[i].id)) { arr[i].active = !arr[i].active; toast(arr[i].active ? 'Weer actief.' : 'Inactief gezet; historiek blijft bewaard.'); }
    else { arr.splice(i, 1); toast('Verwijderd.'); }
    save(); renderAdmin();
  });
}
adminHandlers($('medAdmin'), () => S.meds, usedMed);
adminHandlers($('symAdmin'), () => S.symptoms, usedSym);
$('medForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('medName').value.trim(); if (!name) return;
  S.meds.push({ id: uid('m_'), name, dose: num($('medDose').value), active: true });
  save(); $('medName').value = ''; $('medDose').value = ''; renderAdmin(); toast(name + ' toegevoegd.');
});
$('symForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('symName').value.trim(); if (!name) return;
  S.symptoms.push({ id: uid('s_'), name, active: true });
  save(); $('symName').value = ''; renderAdmin(); toast(name + ' toegevoegd.');
});

/* ---------- export ---------- */
const canShareFiles = (() => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] })); } catch (e) { return false; } })();
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
}
async function share(blob, name) {
  try { await navigator.share({ files: [new File([blob], name, { type: blob.type })], title: name }); return true; }
  catch (e) { if (e.name !== 'AbortError') toast('Delen lukte niet, gebruik Downloaden.'); return false; }
}
function range() {
  const keys = Object.keys(S.days).sort();
  const p = $('period').value, t = todayKey();
  if (p === 'all') return keys.length ? [keys[0], keys[keys.length - 1]] : null;
  if (p === 'month') { const a = keyOf(view), b = keyOf(new Date(view.getFullYear(), view.getMonth() + 1, 0)); return [a, b]; }
  if (p === '30' || p === '90') return [addDays(t, -(+p) + 1), t];
  const a = $('dFrom').value, b = $('dTo').value;
  if (!a || !b) return null;
  return a <= b ? [a, b] : [b, a];
}
function renderExport() {
  const r = range();
  $('customRange').classList.toggle('hide', $('period').value !== 'custom');
  if (!r) { $('expInfo').textContent = Object.keys(S.days).length ? 'Kies een begin- en einddatum.' : 'Er zijn nog geen gegevens om te exporteren.'; }
  else {
    const n = Object.keys(S.days).filter(k => k >= r[0] && k <= r[1]).length;
    $('expInfo').textContent = 'Van ' + fmtShort(r[0]) + ' tot ' + fmtShort(r[1]) + ': ' + n + ' ingevulde dag' + (n === 1 ? '' : 'en') + '.';
  }
  $('xlsxShare').classList.toggle('hide', !canShareFiles);
  $('bkShare').classList.toggle('hide', !canShareFiles);
  const n = Object.keys(S.days).length;
  $('bkInfo').textContent = n + ' ingevulde dag' + (n === 1 ? '' : 'en') + ', ' + S.meds.length + ' medicament' + (S.meds.length === 1 ? '' : 'en') + ', ' + S.symptoms.length + ' symptomen. ' +
    (S.lastBackup ? 'Laatste back-up: ' + new Date(S.lastBackup).toLocaleString('nl-BE', { dateStyle: 'short', timeStyle: 'short' }) + '.' : 'Nog geen back-up gemaakt.');
  if (navigator.storage && navigator.storage.persisted) navigator.storage.persisted().then(p => {
    $('storeInfo').textContent = p ? 'Opslag is als blijvend gemarkeerd: Chrome wist ze niet automatisch.' : 'Tip: installeer de app op je startscherm, dan houdt Chrome de opslag beter bij.';
  }).catch(() => {});
}
['period', 'dFrom', 'dTo'].forEach(id => $(id).addEventListener('change', renderExport));
function makeXlsx() {
  const r = range();
  if (!r) { toast('Geen periode of geen gegevens.'); return null; }
  if (Math.round((parseKey(r[1]) - parseKey(r[0])) / 864e5) > 3700) { toast('Periode te lang (max. 10 jaar).'); return null; }
  const rows = [];
  for (let k = r[0]; k <= r[1]; k = addDays(k, 1)) {
    const d = S.days[k] || {};
    rows.push({ date: k, score: d.score ?? null, meds: d.meds || {}, sym: d.sym || {}, note: d.note || '' });
  }
  // enkel kolommen voor medicatie/symptomen die actief zijn of in de periode voorkomen
  const used = S.meds.filter(m => rows.some(d => d.meds[m.id] !== undefined) || m.active);
  const syms = S.symptoms.filter(s => rows.some(d => d.sym[s.id] !== undefined) || s.active);
  /* Eén reeks (één staaf per dag) per medicament: lijstitems met dezelfde naam, ook als er een dosis
     achter de naam staat (bv. "Betahistine 24 mg" en "Betahistine 36 mg"), worden samengevoegd
     en hun mg van die dag opgeteld. */
  const baseName = n => String(n).replace(/\s*\d+([.,]\d+)?\s*(mg|milligram)?\s*$/i, '').trim() || String(n).trim();
  const groups = new Map();
  for (const m of used) {
    const k = baseName(m.name).toLowerCase();
    if (!groups.has(k)) groups.set(k, { id: 'g' + groups.size, name: baseName(m.name), dose: m.dose, src: [] });
    groups.get(k).src.push(m.id);
  }
  const meds = [...groups.values()];
  const xrows = rows.map(d => {
    const gm = {};
    for (const g of meds) for (const id of g.src) if (d.meds[id] !== undefined && d.meds[id] !== null) gm[g.id] = (gm[g.id] || 0) + d.meds[id];
    return Object.assign({}, d, { meds: gm });
  });
  const bytes = GZXlsx.build({ meds, symptoms: syms, rows: xrows });
  const name = 'gezondheidsdagboek_' + r[0] + '_tot_' + r[1] + '.xlsx';
  return { blob: new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name };
}
$('xlsxBtn').addEventListener('click', () => { const f = makeXlsx(); if (f) { download(f.blob, f.name); toast('Excel-bestand aangemaakt.'); } });
$('xlsxShare').addEventListener('click', () => { const f = makeXlsx(); if (f) share(f.blob, f.name); });
function backupBlob() {
  S.lastBackup = new Date().toISOString(); save();
  const blob = new Blob([JSON.stringify(Object.assign({ app: 'gezondheidsdagboek', exported: S.lastBackup }, S), null, 1)], { type: 'application/json' });
  return { blob, name: 'gezondheidsdagboek_backup_' + todayKey() + '.json' };
}
$('bkBtn').addEventListener('click', () => { const f = backupBlob(); download(f.blob, f.name); renderExport(); toast('Back-up gedownload.'); });
$('bkShare').addEventListener('click', async () => { const f = backupBlob(); await share(f.blob, f.name); renderExport(); });
let pending = null;
$('bkFile').addEventListener('change', async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!valid(data)) throw new Error('ongeldig');
    pending = data;
    $('rsInfo').textContent = 'Deze back-up bevat ' + Object.keys(data.days).length + ' dagen. Ze vervangt ALLE huidige gegevens (' + Object.keys(S.days).length + ' dagen).';
    $('rsConfirm').classList.remove('hide');
  } catch (err) { toast('Dit is geen geldig back-upbestand.'); }
  e.target.value = '';
});
$('rsNo').addEventListener('click', () => { pending = null; $('rsConfirm').classList.add('hide'); });
$('rsYes').addEventListener('click', () => {
  if (!pending) return;
  const d = pending; delete d.app; delete d.exported;
  S = migrate(Object.assign(defaults(), { v: 1 }, d)); save(); pending = null; openDay();
  $('rsConfirm').classList.add('hide'); renderExport(); toast('Back-up teruggezet.');
});

/* ---------- start ---------- */
renderCal(); openDay();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
// testhaak
window.__gz = { get state() { return S; }, makeXlsx };
}
