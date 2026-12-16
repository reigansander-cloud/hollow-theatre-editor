// The Hollow Theatre content editor. On the web it reads and writes the Google Sheet directly, with the link and key in sheet_link.js,
// which the owner chose to publish with the site. Others pasted in under setup() are kept in this browser and used first. Served on this computer (Hollow.Console editor) it goes
// through that service instead, which holds the key itself.
'use strict';
const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STORE = 'hollow-editor-v1', LINK = 'hollow-editor-link', LOCAL = location.port === '8747', SHEET = 'https://docs.google.com/spreadsheets/d/1UMzL4ZHpfbXvSC1oTN_nLacpihU6cXn4LlKdulvbnP0/edit';
const own = () => { try { return JSON.parse(localStorage.getItem(LINK)) || null; } catch { return null; } }, linked = () => own() || window.SHEET_LINK || null;

// one colour a page, the same as its tab in Excel
const PAGES = {
  Cards: { color: '#B08A45', one: 'card', about: 'What you play from your hand.', chips: 'Type', line: r => `${r.Cost || '–'} · ${r.Type}`, img: r => `cards/${r.ID}` },
  Enemies: { color: '#A84C48', one: 'enemy', about: 'Everyone who shares the stage with you in Acts I and II.', chips: 'Act', line: r => `Every ${r['Acts every'] || '–'}M · Act ${r.Act}`, img: r => `heads/${r.ID}` },
  'The Nest': { color: '#7D5FA8', one: 'voice', about: 'The six voices of the final clearing.', line: r => `Every ${r['Acts every'] || '–'}M`, img: r => `heads/${r.ID}` },
  Masks: { color: '#4F8A63', one: 'mask', about: 'Who you are. A Gift you may use, and a Compulsion you must obey.', line: r => r.Gift, img: r => `heads/m_${r.ID}` },
  Terrain: { color: '#2F7C8C', one: 'tile', about: 'The ground, the solids and the things you can push.', chips: 'Kind', line: r => r.Kind, img: r => `portraits/${r.ID === 'Doll' ? 'doll' : r.ID}` },
  Keywords: { color: '#4A66A0', one: 'keyword', about: 'Short reminders shown when a card uses the word.', line: r => r.Meaning },
  Sandbox: { color: '#C2702E', one: 'idea', about: 'Everything you wrote in the sandbox. It appears here by itself.', chips: 'Kind', line: r => r.Ability || 'Nothing written yet', img: r => sandArt(r.ID) },
};
const LONG = new Set(['Text', 'Attack', 'Move and aim', 'Passive', 'Protection', 'Gift', 'Compulsion', 'On entry', 'On collision', 'Schedule', 'Meaning', 'Ability', 'Notes']);
// how it works where the wording could be read two ways: kept apart from the fields, and never part of the card
const CLARIFY = 'Mechanical clarifications';
const STATUS = { Good: 'matches the game', Update: 'changed, not in the game yet', Idea: 'keep it here, leave it out of the game', Delete: 'take it out of the game' };
const HINT = { Cost: 'like 2M, 1D or 0', 'Acts every': 'Moments, 1 to 11', ID: 'links the row to its rules and picture', Notes: 'only for you', 'Mechanical clarifications': 'How it works where the wording could be read two ways. Never shown in the game.' };
// changing these takes effect as soon as the sheet is put into the game; anything else is wording until its rules are built
const LIVE = new Set(['Name', 'Cost', 'Acts every', 'Type', 'Group', 'Meaning']);

const S = { tabs: {}, game: {}, page: 'Cards', ref: null, find: '', chip: '', drafts: {}, stamp: '', saving: false };
let saveTimer, toastTimer;

// ---------------------------------------------------------------- keeping drafts safe
function remember() { localStorage.setItem(STORE, JSON.stringify({ drafts: S.drafts, page: S.page })); }
function recall() { try { const st = JSON.parse(localStorage.getItem(STORE) || '{}'); S.drafts = st.drafts || {}; if (PAGES[st.page]) S.page = st.page; } catch { /* first visit */ } }

async function ask_(link, body) {
  let r; try { r = await fetch(link.url + (body ? '' : '?key=' + encodeURIComponent(link.key)), body ? { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, key: link.key }) } : { cache: 'no-store' }); } catch { throw new Error('Can’t reach the Google Sheet. Check the internet connection; your edits are kept and will be sent again.'); }
  let j; try { j = await r.json(); } catch { throw new Error('The Google Sheet did not answer properly. Try again in a moment.'); } if (!j.ok) throw Object.assign(new Error(j.error || 'The sheet refused.'), { key: /key is wrong/i.test(j.error || '') }); return j;
}
async function call(body) {
  if (!LOCAL) return ask_(linked(), body);
  const r = await fetch('/api', body ? { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const j = await r.json(); if (!j.ok) throw Object.assign(new Error(j.error || 'The sheet refused.'), { busy: j.busy }); return j;
}
async function load(quiet) {
  if (!LOCAL && !linked()) { say('bad', 'Not linked yet'); setup(); return; }
  say('busy', 'Loading…');
  try { const j = await call(); S.tabs = j.tabs; S.game = j.game || {}; S.name = j.sheet; S.open = LOCAL ? j.open : SHEET; S.stamp = j.stamp || ''; rebind(); say('ok', 'Linked to ' + j.sheet); draw(); if (!quiet) toast('Loaded the latest from the sheet.'); }
  catch (e) { if (!LOCAL) { say('bad', e.key ? 'That key no longer works' : 'Can’t reach the sheet'); toast(e.message, true); if (e.key) { if (own() && window.SHEET_LINK) { localStorage.removeItem(LINK); return load(quiet); } setup(); } return; } say('bad', /fetch/i.test(e.message) ? 'The editor service is not running' : 'Can’t reach the sheet'); toast(/fetch/i.test(e.message) ? 'Can’t reach the sheet. Start Open Editor.bat and reload this page.' : e.message, true); }
}
/** Rows move when someone sorts the sheet: point each draft at the row that still holds the same thing. */
function rebind() {
  for (const [ref, d] of Object.entries(S.drafts)) { if (!d.row || !d.match) continue; const t = S.tabs[d.tab]; if (!t) continue; const c = t.headers.indexOf(d.match.column); if (t.rows.find(r => r.row === d.row)?.cells[c] === d.match.value) continue; const f = t.rows.find(r => r.cells[c] === d.match.value); if (f) { delete S.drafts[ref]; d.row = f.row; S.drafts[`${d.tab}#${f.row}`] = d; } }
}

// ---------------------------------------------------------------- rows
const keyOf = tab => (S.tabs[tab]?.headers || []).includes('ID') ? 'ID' : 'Word', nameOf = tab => (S.tabs[tab]?.headers || []).includes('Name') ? 'Name' : 'Word';
function rows(tab) {
  const t = S.tabs[tab]; if (!t) return []; const out = t.rows.map(r => make(tab, `${tab}#${r.row}`, r.row, Object.fromEntries(t.headers.map((h, i) => [h, r.cells[i] ?? '']))));
  for (const [ref, d] of Object.entries(S.drafts)) if (d.tab === tab && !d.row) out.push(make(tab, ref, 0, Object.fromEntries(t.headers.map(h => [h, ''])))); return out;
}
function make(tab, ref, row, base) { const d = S.drafts[ref], now = { ...base, ...(d?.values || {}) }; return { tab, ref, row, base, now, dirty: Object.keys(now).some(h => now[h] !== (base[h] ?? '')) }; }
const find = ref => ref && rows(ref.split('#')[0]).find(r => r.ref === ref);
function inGame(r) { const g = S.game[r.tab]; return g ? g.find(x => x[0] === r.base[keyOf(r.tab)]) || null : undefined; }

function set(ref, h, v) {
  const r = find(ref); if (!r) return; const d = S.drafts[ref] ??= { tab: r.tab, row: r.row, match: r.row ? { column: keyOf(r.tab), value: r.base[keyOf(r.tab)] } : null, values: {} }; d.values[h] = v; remember();
  const now = find(ref); const box = document.querySelector(`.f[data-h="${CSS.escape(h)}"]`); if (box) { box.classList.toggle('changed', v !== (now.base[h] ?? '')); const b = box.querySelector('.bad'); if (b) b.textContent = wrong(now, h) || ''; } if (h === nameOf(r.tab)) $('#form h2').textContent = v || 'Unnamed'; list(); view(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 1100);
}
function wrong(r, h) { const v = (r.now[h] || '').trim(); if (h !== CLARIFY && v.includes('|')) return 'The | character can’t be used.'; if (h === 'Cost' && r.tab === 'Cards' && v && !/^([1-9][MD]|0)$/.test(v)) return 'A cost looks like 2M, 1D or 0.'; if (h === 'Acts every' && v && !(/^\d+$/.test(v) && +v >= 1 && +v <= 11)) return 'A number from 1 to 11.'; return ''; }

async function save() {
  if (S.saving) return; const dirty = Object.entries(S.drafts).filter(([ref]) => find(ref)?.dirty); if (!dirty.length) return; S.saving = true; say('busy', 'Saving…');
  const edits = dirty.map(([ref, d]) => { const r = find(ref); return { tab: d.tab, row: d.row, match: d.match, ref, values: Object.fromEntries(Object.entries(d.values).filter(([h, v]) => v !== (r.base[h] ?? ''))) }; });
  try {
    const j = await call({ edits }); let bad = '';
    for (const res of j.results) {
      if (!res.ok) { bad = res.error; continue; } const t = S.tabs[res.tab], had = t.rows.find(r => r.row === res.row); if (had) had.cells = res.cells; else t.rows.push({ row: res.row, cells: res.cells });
      // keep anything typed while this was on its way
      const sent = edits.find(e => e.ref === res.ref).values, d = S.drafts[res.ref], to = `${res.tab}#${res.row}`; delete S.drafts[res.ref]; if (d) { for (const h in sent) if (d.values[h] === sent[h]) delete d.values[h]; const k = keyOf(res.tab); if (Object.keys(d.values).length) S.drafts[to] = { ...d, row: res.row, match: { column: k, value: res.cells[t.headers.indexOf(k)] } }; } if (S.ref === res.ref) S.ref = to;
    }
    S.stamp = ''; remember(); if (bad) { say('bad', 'Not everything was saved'); toast(bad, true); } else say('ok', 'Saved to ' + S.name); list(); if (!typing()) form(); else { const st = find(S.ref)?.now.Status; document.querySelectorAll('[data-pick=Status]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === st)); const i = document.querySelector('.f[data-h=Status] label i'); if (i) i.textContent = STATUS[st] || ''; } if (typing()) document.querySelectorAll('.f').forEach(f => f.classList.toggle('changed', (find(S.ref)?.now[f.dataset.h] ?? '') !== (find(S.ref)?.base[f.dataset.h] ?? '')));
  } catch (e) { say('bad', e.busy ? 'Waiting: close the workbook in Excel' : 'Not saved yet'); if (!e.busy) toast(e.message, true); setTimeout(save, 4000); }
  finally { S.saving = false; }
}
const typing = () => !!document.activeElement?.closest?.('#form .f');

// ---------------------------------------------------------------- drawing
const pic = p => `art/${p}.${p.startsWith('cards/') ? 'svg' : 'webp'}`;
function sandArt(id) { const [k, d] = String(id).split(':'); return k === 'card' ? `cards/${d}` : k === 'tile' || k === 'prop' ? `portraits/${d === 'Doll' ? 'doll' : d}` : `heads/${d}`; }
function draw() { const p = PAGES[S.page]; document.documentElement.style.setProperty('--page', p.color); tabs(); chips(); if (!find(S.ref) || !S.ref.startsWith(S.page + '#')) S.ref = rows(S.page)[0]?.ref || null; list(); form(); view(); $('#add').textContent = `Add ${/^[aeiou]/.test(p.one) ? 'an' : 'a'} ${p.one}`; $('#add').hidden = S.page === 'Sandbox'; $('#link').hidden = !S.open; }
function tabs() { $('#tabs').innerHTML = Object.entries(PAGES).filter(([n]) => S.tabs[n]).map(([n, p]) => `<button style="--c:${p.color}" data-tab="${n}" ${n === S.page ? 'aria-current="page"' : ''}>${n}<small>${S.tabs[n].rows.length}</small></button>`).join(''); }
function chips() { const p = PAGES[S.page], all = rows(S.page), opts = [...(p.chips ? [...new Set(all.map(r => r.now[p.chips]))].filter(Boolean).sort().map(v => [p.chips, v]) : []), ...['Update', 'Idea', 'Delete'].filter(v => all.some(r => r.now.Status === v)).map(v => ['Status', v])]; $('#chips').innerHTML = opts.map(([h, v]) => `<button data-chip="${h}=${esc(v)}" aria-pressed="${S.chip === `${h}=${v}`}">${h === 'Act' ? 'Act ' : ''}${esc(v)}</button>`).join(''); }
function shown() { const q = S.find.toLowerCase(), [h, v] = S.chip.split('='); return rows(S.page).filter(r => (!q || Object.values(r.now).join(' ').toLowerCase().includes(q)) && (!S.chip || r.now[h] === v)); }
function list() {
  const p = PAGES[S.page], l = shown(), n = nameOf(S.page); $('#list').innerHTML = l.map(r => `<li tabindex="0" data-ref="${esc(r.ref)}" aria-selected="${r.ref === S.ref}">${p.img ? `<img src="${pic(p.img(r.now))}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : '<i></i>'}<div><b>${esc(r.now[n] || 'Unnamed')}</b><span>${esc(short(p.line(r.now)))}</span></div><span class="st ${esc(r.now.Status)}">${r.now.Status === 'Good' ? '' : esc(r.now.Status)}</span></li>`).join('') || `<li class="empty">${S.page === 'Sandbox' ? 'Nothing here yet. What you write in the sandbox will appear.' : 'Nothing matches.'}</li>`;
}
const short = s => String(s || '').length > 44 ? String(s).slice(0, 42) + '…' : s || '';
function form() {
  const r = find(S.ref), f = $('#form'), p = PAGES[S.page]; if (!r) { f.innerHTML = `<h2>${S.page}</h2><p>${p.about}</p>`; return; } const t = S.tabs[S.page], g = inGame(r), heads = t.headers.filter(h => h && h !== 'Status');
  const field = h => {
    const v = r.now[h] ?? '', lock = h === 'ID' && r.row > 0 || S.page === 'Sandbox' && h === 'Kind', i = (S.game[S.page]?.[0] || []).length && g ? t.headers.indexOf(h) : -1, was = g && i >= 0 && i < g.length && g[i] !== v ? g[i] : null; let el;
    if (h === 'Type' || h === 'Kind' && S.page === 'Terrain') { const o = h === 'Type' ? ['Swift', 'Ongoing'] : ['Floor', 'Solid', 'Lethal', 'Hazard', 'Prop', 'Portal', 'String']; el = `<div class="pick">${o.map(x => `<button type="button" data-pick="${h}" data-v="${x}" aria-pressed="${x === v}">${x}</button>`).join('')}</div>`; }
    else el = LONG.has(h) || h === CLARIFY ? `<textarea id="f-${esc(h)}">${esc(v)}</textarea>` : `<input id="f-${esc(h)}" value="${esc(v)}" ${lock ? 'readonly' : ''}>`;
    return `<div class="f${r.now[h] !== r.base[h] ? ' changed' : ''}" data-h="${esc(h)}"><label for="f-${esc(h)}">${esc(h)}${HINT[h] ? `<i>${HINT[h]}</i>` : ''}</label>${el}<div class="bad">${esc(wrong(r, h) || '')}</div>${was !== null ? `<div class="was">In the game now: ${esc(was || 'blank')}${LIVE.has(h) ? '' : '. New wording shows after “Put into the game”; new behaviour needs Claude.'}</div>` : ''}</div>`;
  };
  const small = heads.filter(h => !LONG.has(h) && h !== CLARIFY), long = heads.filter(h => LONG.has(h)); let html = `<h2>${esc(r.now[nameOf(S.page)] || 'Unnamed')}</h2><p>${p.about}</p>`; if (S.page !== 'Sandbox' && g === null) html += `<div class="note">This ${p.one} isn’t in the game yet. Write it out, then ask Claude to “implement the sheet”.</div>`;
  html += `<div class="f" data-h="Status"><label>Status<i>${STATUS[r.now.Status] || ''}</i></label><div class="pick">${Object.keys(STATUS).map(x => `<button type="button" data-pick="Status" data-v="${x}" aria-pressed="${x === r.now.Status}">${x}</button>`).join('')}</div></div>`;
  for (let i = 0; i < small.length; i += 2) html += `<div class="row">${small.slice(i, i + 2).map(field).join('')}</div>`; const extra = heads.includes(CLARIFY) ? `<section class="clarify">${field(CLARIFY)}</section>` : ''; f.innerHTML = html + long.filter(h => h !== 'Notes').map(field).join('') + extra + long.filter(h => h === 'Notes').map(field).join(''); f.scrollTop = 0;
}
function view() {
  const r = find(S.ref), v = $('#view'); if (!r) { v.innerHTML = ''; return; } const n = r.now, p = PAGES[S.page], isCard = S.page === 'Cards' || S.page === 'Sandbox' && String(n.ID).startsWith('card:');
  if (isCard) { const c = n.Cost || '', text = n.Text ?? n.Ability ?? '', size = text.length > 190 ? 14 : text.length > 150 ? 15.5 : text.length > 110 ? 17 : 18.5; v.innerHTML = `<div class="card ${esc(n.Type || 'Swift')}"><h3>${esc(n.Name)}</h3>${c ? `<div class="cost ${c.endsWith('D') ? 'D' : c === '0' ? 'free' : ''}">${esc(c)}</div>` : ''}<img src="${pic(p.img(n))}" alt="" onerror="this.remove()"><em>${esc(n.Type || '')}</em><p style="font-size:${size}px">${esc(text)}</p></div>${n.Target && n.Target !== 'None' ? `<div class="pop"><dl><dt>Target</dt><dd>${esc(n.Target)}</dd></dl></div>` : ''}`; return; }
  const face = p.img ? (S.page === 'Terrain' ? p.img(n) : S.page === 'Sandbox' ? sandArt(n.ID).replace('heads/', 'portraits/') : p.img(n).replace('heads/', 'portraits/')) : '', skip = new Set([CLARIFY, 'ID', 'Name', 'Word', 'Status', 'Notes', 'Act', 'Acts every', 'Kind', 'Cost']);
  const sub = S.page === 'Enemies' || S.page === 'The Nest' ? `Acts every ${n['Acts every']}M` : n.Kind || ''; v.innerHTML = `<div class="pop"><div class="head">${face ? `<img src="${pic(face)}" alt="" onerror="this.remove()">` : ''}<div><h3>${esc(n.Name || n.Word)}</h3><div class="sub">${esc(sub)}</div></div></div><hr><dl>${Object.keys(n).filter(h => !skip.has(h) && n[h]).map(h => `<dt>${esc(h)}</dt><dd>${esc(n[h])}</dd>`).join('') || '<dd class="empty">Nothing written yet.</dd>'}</dl></div>`;
}
function say(kind, text) { const c = $('#conn'); c.className = kind; c.textContent = text; }
function toast(m, bad) { const t = $('#toast'); t.textContent = m; t.className = 'show' + (bad ? ' bad' : ''); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = '', bad ? 7000 : 2600); }
/** Asks once for the sheet's link and key. They stay in this browser. */
function setup() {
  const l = linked() || {}; ask(`<h2>Link this browser to the sheet</h2><ol><li>Open <a href="${SHEET}" target="_blank" rel="noopener">the Google Sheet</a> and choose <b>Hollow Theatre &gt; Editor link and key</b> in its menu bar.</li><li>Copy both into the boxes here and press Link. This browser remembers them.</li></ol><form id="linkform"><div class="f"><label for="setUrl">Link</label><input id="setUrl" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off" value="${esc(l.url)}"></div><div class="f"><label for="setKey">Key</label><input id="setKey" type="password" autocomplete="off"></div><div class="bad" id="setMsg" role="alert"></div><div class="end"><button type="button" data-close>Cancel</button><button class="go">Link</button></div></form>`);
}
async function connect() {
  const url = $('#setUrl').value.trim(), key = $('#setKey').value.trim() || linked()?.key || '', m = $('#setMsg'); if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) { m.textContent = 'The link should start with https://script.google.com/macros/s/ and end with /exec.'; return; } if (!key) { m.textContent = 'Paste the key as well.'; return; }
  m.textContent = 'Checking…'; try { await ask_({ url, key }); localStorage.setItem(LINK, JSON.stringify({ url, key })); $('#box').close(); await load(); if (Object.keys(S.drafts).length) save(); } catch (e) { m.textContent = e.message; }
}
function ask(html) { $('#box').innerHTML = html; $('#box').showModal(); }

// ---------------------------------------------------------------- hands
document.addEventListener('click', async e => {
  const q = s => e.target.closest(s); let b;
  if (b = q('[data-tab]')) { S.page = b.dataset.tab; S.ref = null; S.chip = ''; S.find = $('#find').value = ''; remember(); draw(); }
  else if (b = q('[data-chip]')) { S.chip = S.chip === b.dataset.chip ? '' : b.dataset.chip; chips(); list(); }
  else if (b = q('#list [data-ref]')) { S.ref = b.dataset.ref; list(); form(); view(); }
  else if (b = q('[data-pick]')) { set(S.ref, b.dataset.pick, b.dataset.v); b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); }
  else if (q('#add')) { const ref = `${S.page}#new${Date.now()}`; S.drafts[ref] = { tab: S.page, row: 0, match: null, values: { ...(S.page === 'Cards' ? { Type: 'Swift' } : {}) } }; S.chip = S.find = $('#find').value = ''; S.ref = ref; chips(); list(); form(); view(); ($('#f-Name') || $('#f-Word'))?.focus(); $('#list [aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }
  else if (q('#pull')) { await save(); try { const j = await (await fetch('/api/pull', { method: 'POST', body: 'x' })).json(); if (!j.ok) throw new Error(j.error); ask(`<h2>Put into the game</h2><ul>${j.said.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p>Start the game from its usual shortcut to see it.</p><div class="end"><button data-close>Done</button></div>`); await load(true); } catch (x) { toast(x.message, true); } }
  else if (q('#relink')) setup();
  else if (q('#link')) window.open(S.open, '_blank', 'noopener');
  else if (q('[data-close]')) $('#box').close();
});
document.addEventListener('input', e => { if (e.target.id === 'find') { S.find = e.target.value; list(); return; } const f = e.target.closest('#form .f'); if (f) set(S.ref, f.dataset.h, e.target.value); });
document.addEventListener('submit', e => { if (e.target.id === 'linkform') { e.preventDefault(); connect(); } });
document.addEventListener('keydown', e => { const li = e.target.closest?.('#list li'); if (!li) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); li.click(); } const to = e.key === 'ArrowDown' ? li.nextElementSibling : e.key === 'ArrowUp' ? li.previousElementSibling : null; if (to) { e.preventDefault(); const ref = to.dataset.ref; to.click(); document.querySelector(`#list [data-ref="${CSS.escape(ref)}"]`)?.focus(); } });
// edits made in the sheet itself, or in the sandbox, show up here by themselves
if (!LOCAL) setInterval(async () => {
  const idle = () => linked() && !S.saving && !typing() && !document.hidden && !$('#box').open && !Object.keys(S.drafts).some(r => find(r)?.dirty); if (!idle()) return; const was = JSON.stringify(S.tabs);
  try { const j = await call(); if (idle() && JSON.stringify(S.tabs) === was && JSON.stringify(j.tabs) !== was) { S.tabs = j.tabs; rebind(); draw(); say('ok', 'Linked to ' + S.name); } } catch { /* offline for a moment */ }
}, 25000);
else setInterval(async () => { if (S.saving || typing() || document.hidden || $('#box').open) return; try { const j = await (await fetch('/api/stamp')).json(); if (S.stamp === '') S.stamp = j.stamp; else if (j.stamp !== S.stamp) await load(true); } catch { /* the service was closed */ } }, 3000);
window.addEventListener('beforeunload', e => { if (Object.keys(S.drafts).some(r => find(r)?.dirty)) { save(); e.preventDefault(); } });
(async () => {
  // a browser may still hold an older page that does not load the link and key: fetch them here as well
  if (!LOCAL && !window.SHEET_LINK) await new Promise(done => { const t = document.createElement('script'); t.src = 'sheet_link.js?v=' + Date.now(); t.onload = t.onerror = done; document.head.append(t); });
  $('#pull').hidden = !LOCAL; $('#relink').hidden = LOCAL || !!window.SHEET_LINK; recall(); await load(true); if (Object.keys(S.drafts).length) save();
})();
