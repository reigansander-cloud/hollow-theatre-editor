// The Hollow Theatre content editor. It reads and writes the Google Sheet directly, with the link and key in sheet_link.js, which the
// owner chose to publish with the site. Others pasted in under setup() are kept in this browser and used first.
'use strict';
const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STORE = 'hollow-editor-v2', LINK = 'hollow-editor-link', SHEET = 'https://docs.google.com/spreadsheets/d/1UMzL4ZHpfbXvSC1oTN_nLacpihU6cXn4LlKdulvbnP0/edit';
const own = () => { try { return JSON.parse(localStorage.getItem(LINK)) || null; } catch { return null; } }, linked = () => own() || window.SHEET_LINK || null;

// one colour a page, the same as its tab in the sheet
const PAGES = {
  Cards: { color: '#B08A45', one: 'card', about: 'Your grip is built from these. A Sleight costs that many other cards from hand; a Gimmick works while it is held.', chips: 'Type', line: r => (r.Type === 'Gimmick' ? 'Gimmick' : 'Sleight · ' + (r.Cost || 0)), img: r => `cards/${r.ID}` },
  Enemies: { label: 'Puppets', color: '#98594B', one: 'Puppet', about: 'The company. The lowest Initiative acts first.', chips: 'Class', line: r => `Initiative ${r.Initiative || '–'} · ${r.HP || 1} HP`, img: r => `figures/${r.ID}` },
  Encounters: { color: '#8E3B4F', one: 'encounter', about: 'One of the fights of a clearing is picked at random, then one of its ten layouts.', chips: 'Clearing', line: r => `Clearing ${r.Clearing || '–'} · ${r.Type || ''}`, img: r => `figures/${(r.Roster || '').split(' ')[0].replace('*', '')}` },
  Bosses: { color: '#7A2E6B', one: 'boss', about: 'How each boss works. What the player reads, and its HP, are on the Puppets page.', line: r => `${r.HP || '–'} HP`, img: r => `figures/${r.ID}` },
  Terrain: { color: '#526A68', one: 'terrain', about: 'What the ground does.', chips: 'Classification', line: r => r.Classification, img: r => `terrain/${r.ID}` },
  Props: { color: '#8A7150', one: 'prop', about: 'Things that lie about and can be moved.', line: r => r['In-game description'], img: r => `props/${r.ID}` },
  'Action Codex': { color: '#777D4C', one: 'term', about: 'What each capitalized word means, wherever it appears.', chips: 'Category', line: r => r.Category },
  Rules: { color: '#5E6B8A', one: 'rule', about: 'How a turn works, whoever is on stage.', line: r => r['In-game description'] },
  Decisions: { color: '#7D5FA8', one: 'question', about: 'Questions the codex leaves open. “Built as” is what the game does today: change it to what you want instead.', line: r => r['Built as'] },
  Tuning: { color: '#C2702E', one: 'setting', about: 'Every number the codex does not give. These take effect the next time the sheet is put into the game.', line: r => r.Value },
};
const LONG = new Set(['In-game description', 'Reaction', 'Buff', 'Arena (Claude only)', 'Pressure', 'Counterplay', 'Challenge', 'Footprint', 'Turn and telegraph', 'Weak point', 'Moving it', 'Linked parts and victory', 'Readability', 'Animation', 'Implementation (Claude only)', 'Question to resolve', 'Current treatment (not a finalized new rule)', 'Built as', 'What it does', 'Notes']);
// how it works where the wording could be read two ways: kept apart from the fields, and never shown in the game
const CLARIFY = 'Mechanical clarifications', DIAGRAM = 'Hex diagram', title = tab => PAGES[tab].label || tab;
const STATUS = { Good: 'matches the game', Update: 'changed, not in the game yet', Idea: 'keep it here, leave it out of the game', Delete: 'take it out of the game' };
const HINT = { Initiative: 'the lowest acts first', Class: '', Tiles: 'how many it fills', Reaction: 'what it does on your turn', Buff: 'what an improved one does better', Clearing: '1 to 5; takes effect by itself', Roster: 'who is in it; * is improved. Its ten layouts are made again when this changes', 'Stage width': '8, 9 or 10 tiles', 'Arena (Claude only)': 'what the ten layouts must have', Pressure: 'what makes it hard', Counterplay: 'how to beat it', Cost: 'other cards to discard, 0 to 5; blank for a Gimmick', Animation: 'how it should move', ID: 'links the row to its rules and picture', Notes: 'only for you', 'In-game description': 'what the player reads', 'Implementation (Claude only)': 'how Claude builds it; never shown in the game', 'Built as': 'what the game does today', 'Mechanical clarifications': 'How it works where the wording could be read two ways. Never shown in the game.', 'Hex diagram': 'Show where things stand and what is hit. Never shown in the game.' };

const S = { tabs: {}, page: 'Cards', tool: 'Puppet', first: null, ref: null, find: '', chip: '', drafts: {}, saving: false };
let saveTimer, toastTimer;

// ---------------------------------------------------------------- keeping drafts safe
function remember() { localStorage.setItem(STORE, JSON.stringify({ drafts: S.drafts, page: S.page })); }
function recall() { try { const st = JSON.parse(localStorage.getItem(STORE) || '{}'); S.drafts = st.drafts || {}; if (PAGES[st.page]) S.page = st.page; } catch { /* first visit */ } }

async function ask_(link, body) {
  let r; try { r = await fetch(link.url + (body ? '' : '?key=' + encodeURIComponent(link.key)), body ? { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, key: link.key }) } : { cache: 'no-store' }); } catch { throw new Error('Can’t reach the Google Sheet. Check the internet connection; your edits are kept and will be sent again.'); }
  let j; try { j = await r.json(); } catch { throw new Error('The Google Sheet did not answer properly. Try again in a moment.'); } if (!j.ok) throw Object.assign(new Error(j.error || 'The sheet refused.'), { key: /key is wrong/i.test(j.error || '') }); return j;
}
const call = body => ask_(linked(), body);
async function load(quiet) {
  if (!linked()) { say('bad', 'Not linked yet'); setup(); return; }
  say('busy', 'Loading…');
  try { const j = await call(); S.tabs = j.tabs; S.name = j.sheet; S.open = SHEET; rebind(); say('ok', 'Linked to ' + j.sheet); draw(); if (!quiet) toast('Loaded the latest from the sheet.'); }
  catch (e) { say('bad', e.key ? 'That key no longer works' : 'Can’t reach the sheet'); toast(e.message, true); if (e.key) { if (own() && window.SHEET_LINK) { localStorage.removeItem(LINK); return load(quiet); } setup(); } }
}
/** Rows move when someone sorts the sheet: point each draft at the row that still holds the same thing. */
function rebind() {
  for (const [ref, d] of Object.entries(S.drafts)) { if (!d.row || !d.match) continue; const t = S.tabs[d.tab]; if (!t) continue; const c = t.headers.indexOf(d.match.column); if (t.rows.find(r => r.row === d.row)?.cells[c] === d.match.value) continue; const f = t.rows.find(r => r.cells[c] === d.match.value); if (f) { delete S.drafts[ref]; d.row = f.row; S.drafts[`${d.tab}#${f.row}`] = d; } }
}

// ---------------------------------------------------------------- rows
const keyOf = tab => S.tabs[tab]?.headers[0] || 'ID', nameOf = tab => keyOf(tab) === 'ID' ? S.tabs[tab]?.headers[1] || 'ID' : keyOf(tab);
function rows(tab) {
  const t = S.tabs[tab]; if (!t) return []; const out = t.rows.map(r => make(tab, `${tab}#${r.row}`, r.row, Object.fromEntries(t.headers.map((h, i) => [h, r.cells[i] ?? '']))));
  for (const [ref, d] of Object.entries(S.drafts)) if (d.tab === tab && !d.row) out.push(make(tab, ref, 0, Object.fromEntries(t.headers.map(h => [h, ''])))); return out;
}
function make(tab, ref, row, base) { const d = S.drafts[ref], now = { ...base, ...(d?.values || {}) }; return { tab, ref, row, base, now, dirty: Object.keys(now).some(h => now[h] !== (base[h] ?? '')) }; }
const find = ref => ref && rows(ref.split('#')[0]).find(r => r.ref === ref);

function set(ref, h, v) {
  const r = find(ref); if (!r) return; const d = S.drafts[ref] ??= { tab: r.tab, row: r.row, match: r.row ? { column: keyOf(r.tab), value: r.base[keyOf(r.tab)] } : null, values: {} }; d.values[h] = v; remember();
  const now = find(ref); const box = document.querySelector(`.f[data-h="${CSS.escape(h)}"]`); if (box) { box.classList.toggle('changed', v !== (now.base[h] ?? '')); const b = box.querySelector('.bad'); if (b) b.textContent = wrong(now, h) || ''; } if (h === nameOf(r.tab)) $('#form h2').textContent = v || 'Unnamed'; list(); view(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 1100);
}
function wrong(r, h) { const v = (r.now[h] || '').trim(); if (v && ['Initiative', 'HP', 'Cost', 'Clearing', 'Tiles', 'Stage width'].includes(h) && !(/^\d+$/.test(v) && (+v > 0 || h === 'Cost'))) return 'This should be a whole number.'; return ''; }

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
    remember(); if (bad) { say('bad', 'Not everything was saved'); toast(bad, true); } else say('ok', 'Saved to ' + S.name); list(); if (!typing()) form(); else { const st = find(S.ref)?.now.Status; document.querySelectorAll('[data-pick=Status]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === st)); const i = document.querySelector('.f[data-h=Status] label i'); if (i) i.textContent = STATUS[st] || ''; } if (typing()) document.querySelectorAll('.f').forEach(f => f.classList.toggle('changed', (find(S.ref)?.now[f.dataset.h] ?? '') !== (find(S.ref)?.base[f.dataset.h] ?? '')));
  } catch (e) { say('bad', 'Not saved yet'); toast(e.message, true); setTimeout(save, 4000); }
  finally { S.saving = false; }
}
const typing = () => !!brush || !!document.activeElement?.closest?.('#form .f, #hexes');

// ---------------------------------------------------------------- drawing
const pic = p => `art/${p}.webp`;
function draw() { const p = PAGES[S.page]; document.documentElement.style.setProperty('--page', p.color); tabs(); chips(); if (!find(S.ref) || !S.ref.startsWith(S.page + '#')) S.ref = rows(S.page)[0]?.ref || null; list(); form(); view(); $('#add').textContent = `Add ${/^[aeiou]/.test(p.one) ? 'an' : 'a'} ${p.one}`; $('#link').hidden = !S.open; }
function tabs() { $('#tabs').innerHTML = Object.entries(PAGES).filter(([n]) => S.tabs[n]).map(([n, p]) => `<button style="--c:${p.color}" data-tab="${n}" ${n === S.page ? 'aria-current="page"' : ''}>${title(n)}<small>${S.tabs[n].rows.length}</small></button>`).join(''); }
function chips() { const p = PAGES[S.page], all = rows(S.page), opts = [...(p.chips ? [...new Set(all.map(r => r.now[p.chips]))].filter(Boolean).sort().map(v => [p.chips, v]) : []), ...['Update', 'Idea', 'Delete'].filter(v => all.some(r => r.now.Status === v)).map(v => ['Status', v])]; $('#chips').innerHTML = opts.map(([h, v]) => `<button data-chip="${h}=${esc(v)}" aria-pressed="${S.chip === `${h}=${v}`}">${esc(v)}</button>`).join(''); }
function shown() { const q = S.find.toLowerCase(), [h, v] = S.chip.split('='); return rows(S.page).filter(r => (!q || Object.values(r.now).join(' ').toLowerCase().includes(q)) && (!S.chip || r.now[h] === v)); }
function list() {
  const p = PAGES[S.page], l = shown(), n = nameOf(S.page); $('#list').innerHTML = l.map(r => `<li tabindex="0" data-ref="${esc(r.ref)}" aria-selected="${r.ref === S.ref}">${p.img ? `<img src="${pic(p.img(r.now))}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : '<i></i>'}<div><b>${esc(r.now[n] || 'Unnamed')}</b><span>${esc(short(p.line(r.now)))}</span></div><span class="st ${esc(r.now.Status)}">${r.now.Status === 'Good' ? '' : esc(r.now.Status)}</span></li>`).join('') || '<li class="empty">Nothing matches.</li>';
}
const short = s => String(s || '').length > 44 ? String(s).slice(0, 42) + '…' : s || '';
function form() {
  const r = find(S.ref), f = $('#form'), p = PAGES[S.page], top = f.scrollTop, same = S.shown === S.ref; if (!r) { f.innerHTML = `<h2>${title(S.page)}</h2><p>${p.about}</p>`; return; } const t = S.tabs[S.page], heads = t.headers.filter(h => h && h !== 'Status' && h !== DIAGRAM );
  const field = h => {
    const v = r.now[h] ?? '', lock = h === keyOf(S.page) && r.row > 0, el = LONG.has(h) || h === CLARIFY ? `<textarea id="f-${esc(h)}">${esc(v)}</textarea>` : `<input id="f-${esc(h)}" value="${esc(v)}" ${lock ? 'readonly' : ''}>`;
    return `<div class="f${r.now[h] !== r.base[h] ? ' changed' : ''}" data-h="${esc(h)}"><label for="f-${esc(h)}">${esc(h)}${HINT[h] ? `<i>${HINT[h]}</i>` : ''}</label>${el}<div class="bad">${esc(wrong(r, h) || '')}</div></div>`;
  };
  const small = heads.filter(h => !LONG.has(h) && h !== CLARIFY), long = heads.filter(h => LONG.has(h)); let html = `<h2>${esc(r.now[nameOf(S.page)] || 'Unnamed')}</h2><p>${p.about}</p>`; if (!r.row) html += `<div class="note">Write it out here, then ask Claude to “implement the sheet”. ${S.page === 'Tuning' ? '' : 'A new row does nothing in the game until its rules are built.'}</div>`;
  html += `<div class="f" data-h="Status"><label>Status<i>${STATUS[r.now.Status] || ''}</i></label><div class="pick">${Object.keys(STATUS).map(x => `<button type="button" data-pick="Status" data-v="${x}" aria-pressed="${x === r.now.Status}">${x}</button>`).join('')}</div></div>`;
  for (let i = 0; i < small.length; i += 2) html += `<div class="row">${small.slice(i, i + 2).map(field).join('')}</div>`; const extra = heads.includes(CLARIFY) ? `<section class="clarify">${field(CLARIFY)}</section>` : ''; const words = long.filter(h => h !== 'Notes'), pics = t.headers.includes(DIAGRAM) ? '<section id="hexes"></section>' : ''; f.innerHTML = html + words.slice(0, 1).map(field).join('') + pics + words.slice(1).map(field).join('') + extra + long.filter(h => h === 'Notes').map(field).join(''); S.shown = S.ref; S.first = null; hexes(); f.scrollTop = same ? top : 0;
}

// ---------------------------------------------------------------- the hex diagram
const art = n => ({ Puppet: pic(S.page === 'Enemies' && n.ID ? 'figures/' + n.ID : 'figures/E01'), You: pic('figures/player'), 'Other Puppet': pic(n.ID === 'E04' ? 'figures/E03' : 'figures/E04'), Box: pic('props/P03'), Trap: pic('props/P02'), Bomb: pic('props/P01') });
function hexes() {
  const box = $('#hexes'), r = find(S.ref); if (!box || !r || !window.Diagram) return; const text = r.now[DIAGRAM] || '', d = Diagram.read(text);
  box.innerHTML = `<h3>${DIAGRAM}<i>${HINT[DIAGRAM]}</i></h3><div class="tools">${Diagram.TOOLS.map(g => `<div role="group" aria-label="${g.group}"><span>${g.group}</span>${g.items.map(([n]) => `<button type="button" data-tool="${n}" aria-pressed="${n === S.tool}">${Diagram.TINT[n] ? `<i style="background:${Diagram.TINT[n]}"></i>` : ''}${n === 'Puppet' && S.page === 'Enemies' ? esc(r.now['Enemy name'] || n) : n}</button>`).join('')}${g.group === 'Change' ? `<button type="button" data-wipe ${text ? '' : 'disabled'}>Clear all</button>` : ''}</div>`).join('')}</div><p class="how">${S.first ? 'Now click where the path ends.' : Diagram.HELP[S.tool] || (Diagram.KIND[S.tool] === 'piece' ? 'Click a tile to place it, and again to take it away. Turn changes which way it faces.' : 'Click or drag over tiles. Click again to take it away.')}</p>${Diagram.svg(d, art(r.now), { live: true, first: S.first })}<p class="words">${esc(text) || 'Nothing on it yet. 0,0 is the centre; the first number counts tiles to the right, the second counts rows down.'}</p>`;
}
function mark(q, r, paint) { const row = find(S.ref); if (!row) return; const d = Diagram.read(row.now[DIAGRAM]), was = Diagram.write(d); S.first = Diagram.use(d, S.tool, q, r, S.first, paint); const now = Diagram.write(d); if (now !== was) set(S.ref, DIAGRAM, now); hexes(); }

function view() {
  const r = find(S.ref), v = $('#view'); if (!r) { v.innerHTML = ''; return; } const n = r.now, p = PAGES[S.page], text = n['In-game description'] ?? n['Built as'] ?? n['What it does'] ?? n['Weak point'] ?? '', name = n[nameOf(S.page)] || 'Unnamed';
  const d = window.Diagram && Diagram.read(n[DIAGRAM]), shown = d && !Diagram.empty(d) ? Diagram.svg(d, art(n)) : ''; if (S.page === 'Cards') { const gim = n.Type === 'Gimmick'; v.innerHTML = `<div class="card"><img class="art" src="${pic(p.img(n))}" alt="" onerror="this.style.visibility='hidden'"><img class="frame" src="${pic('cards/' + (gim ? 'gimmick' : 'sleight' + Math.min(5, +n.Cost || 0)))}" alt=""><b class="${gim ? 'wide' : ''}">${esc(name)}</b><p>${esc(text)}</p></div>${shown}`; return; }
  if (S.page === 'Encounters') { v.innerHTML = `<div class="pop"><h3>${esc(name)}</h3><div class="sub">${esc(n.Location)} · ${esc(n.Type)}</div><hr><div class="cast">${(n.Roster || '').split(' ').filter(Boolean).map(x => { const id = x.replace('*', ''), who = rows('Enemies').find(e => e.now.ID === id)?.now['Enemy name'] || id; return `<img src="${pic('figures/' + id)}" alt="${esc(who)}" title="${esc(who)}${x.endsWith('*') ? ', improved' : ''}" class="${x.endsWith('*') ? 'better' : ''}">`; }).join('')}</div></div><h3 class="ten">The ten layouts</h3><div class="maps">${(window.LAYOUTS?.[n.ID] || []).map((l, i) => stage(l, i + 1)).join('') || '<p class="empty">Made once the encounter is built.</p>'}</div>`; return; }
  const sub = S.page === 'Enemies' ? `Initiative ${n.Initiative || '–'} · ${n.HP || 1} HP` : n.Classification || n.Category || n.Value || ''; v.innerHTML = `${p.img ? `<div class="plinth"><img src="${pic(p.img(n))}" alt="" onerror="this.parentNode.remove()"></div>` : ''}<div class="pop"><h3>${esc(name)}</h3><div class="sub">${esc(sub)}</div><hr><p>${esc(text) || '<span class="empty">Nothing written yet.</span>'}</p>${n.Reaction ? `<p class="react">On your turn: ${esc(n.Reaction)}</p>` : ''}${n.Buff ? `<p class="buff">Improved: ${esc(n.Buff)}</p>` : ''}</div>${shown}`;
}
/** One ready-made stage, as the game stores it (see layouts.js): width, map, spiked sides, edge walls, pieces. */
function stage([wide, map, spikes, walls, pieces], n) {
  const A = 10, K = Math.sqrt(3) / 2, at = (q, r) => [A * 2 * K * (q + r / 2), A * 1.5 * r], half = wide >> 1, pt = (q, r, k = 1) => [0, 1, 2, 3, 4, 5].map(i => { const [x, y] = at(q, r), a = Math.PI / 3 * i - Math.PI / 6; return [x + A * k * Math.cos(a), y + A * k * Math.sin(a)]; }), poly = p => p.map(x => x.map(y => y.toFixed(1)).join()).join(' '), FILL = { '.': '#dca55a', ':': '#b98038', '~': '#12525c', '#': '#565361', D: '#3a2418' };
  let out = '', x0 = 0, x1 = 0; map.split('/').forEach((row, j) => { const r = j - half, from = -half + Math.max(0, -r); [...row].forEach((c, i) => { const [x, y] = at(from + i, r); x0 = Math.min(x0, x); x1 = Math.max(x1, x); out += `<polygon points="${poly(pt(from + i, r))}" fill="${FILL[c] || FILL['.']}" stroke="#2a1a10"/>`; if (c === ':') out += `<path d="M${x - 5} ${y - 3}l4 3 2-2 4 5" stroke="#2a1a10" fill="none"/>`; if (/\d/.test(c)) out += `<path d="M-5-4L5 0-5 4z" fill="#12cfd2" stroke="#2a1a10" transform="translate(${x} ${y}) rotate(${c * 60})"/>`; }); });
  const sides = (text, color, w, k) => text.split(' ').filter(Boolean).forEach(x => { const [h, bits] = x.split(':'), [q, r] = h.split(',').map(Number), p = pt(q, r, k); for (let d = 0; d < 6; d++) if (bits >> d & 1) { const a = p[d], b = p[(d + 1) % 6]; out += `<path d="M${a}L${b}" stroke="${color}" stroke-width="${w}"/>`; } }); sides(walls, '#8b8796', 3, 1); sides(walls.split(' ').map(x => { const [h, b] = x.split(':'); return h + ':' + (b >> 6); }).join(' '), '#e5352b', 2.4, .86); sides(spikes, '#e5352b', 2.2, 1);
  for (const x of pieces.split(' ').filter(Boolean)) { const [who, rest] = x.split('@'), [q, r] = rest.split('>')[0].split(',').map(Number), [X, Y] = at(q, r), id = who.replace('*', ''), big = id[0] === 'B' ? 40 : 24; out += `<circle cx="${X}" cy="${Y}" r="7.5" fill="${id === 'me' ? '#12cfd2' : who.endsWith('*') ? '#ffd23e' : '#0000'}" opacity=".7"/><image href="${pic(id[0] === 'P' ? 'props/' + id : 'figures/' + (id === 'me' ? 'player' : id))}" x="${X - big / 2}" y="${Y - big * .78}" width="${big}" height="${big}"/>`; }
  const h = A * 1.5 * half + A + 3; return `<figure><svg viewBox="${x0 - 12} ${-h - 8} ${x1 - x0 + 24} ${2 * h + 8}" role="img" aria-label="Layout ${n}">${out}</svg><figcaption>${n}</figcaption></figure>`;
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
  else if (b = q('[data-tool]')) { S.tool = b.dataset.tool; S.first = null; hexes(); document.querySelector(`[data-tool="${S.tool}"]`)?.focus(); }
  else if (q('[data-wipe]')) { S.first = null; set(S.ref, DIAGRAM, ''); hexes(); }
  else if (q('#add')) { const ref = `${S.page}#new${Date.now()}`; S.drafts[ref] = { tab: S.page, row: 0, match: null, values: {} }; S.chip = S.find = $('#find').value = ''; S.ref = ref; chips(); list(); form(); view(); document.querySelector('#form .f input:not([readonly])')?.focus(); $('#list [aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }
  else if (q('#relink')) setup();
  else if (q('#link')) window.open(S.open, '_blank', 'noopener');
  else if (q('[data-close]')) $('#box').close();
});
document.addEventListener('input', e => { if (e.target.id === 'find') { S.find = e.target.value; list(); return; } const f = e.target.closest('#form .f'); if (f) set(S.ref, f.dataset.h, e.target.value); });
// painting: press and drag for marks and ground; a press alone does everything else
let brush = null; const under = e => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#hexes .hx');
document.addEventListener('pointerdown', e => { const h = e.button ? null : e.target.closest?.('#hexes .hx'); if (!h) return; e.preventDefault(); brush = new Set([h.dataset.q + ',' + h.dataset.r]); mark(+h.dataset.q, +h.dataset.r); });
document.addEventListener('pointermove', e => { if (!brush || !['mark', 'ground', 'erase'].includes(Diagram.KIND[S.tool])) return; const h = under(e), at = h && h.dataset.q + ',' + h.dataset.r; if (!h || brush.has(at)) return; brush.add(at); mark(+h.dataset.q, +h.dataset.r, true); });
for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, () => brush = null);
document.addEventListener('keydown', e => {
  const h = e.target.closest?.('#hexes .hx'); if (!h) return; let q = +h.dataset.q, r = +h.dataset.r; const go = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [r % 2 ? -1 : 0, 1], ArrowUp: [r % 2 ? 0 : 1, -1] }[e.key]; if (e.key === 'Enter' || e.key === ' ') mark(q, r); else if (go && Diagram.on(q + go[0], r + go[1])) { q += go[0]; r += go[1]; } else if (!go) return; e.preventDefault(); document.querySelector(`#hexes .hx[data-q="${q}"][data-r="${r}"]`)?.focus();
});
document.addEventListener('submit', e => { if (e.target.id === 'linkform') { e.preventDefault(); connect(); } });
document.addEventListener('keydown', e => { const li = e.target.closest?.('#list li'); if (!li) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); li.click(); } const to = e.key === 'ArrowDown' ? li.nextElementSibling : e.key === 'ArrowUp' ? li.previousElementSibling : null; if (to) { e.preventDefault(); const ref = to.dataset.ref; to.click(); document.querySelector(`#list [data-ref="${CSS.escape(ref)}"]`)?.focus(); } });
// edits made in the sheet itself show up here by themselves
setInterval(async () => {
  const idle = () => linked() && !S.saving && !typing() && !document.hidden && !$('#box').open && !Object.keys(S.drafts).some(r => find(r)?.dirty); if (!idle()) return; const was = JSON.stringify(S.tabs);
  try { const j = await call(); if (idle() && JSON.stringify(S.tabs) === was && JSON.stringify(j.tabs) !== was) { S.tabs = j.tabs; rebind(); draw(); say('ok', 'Linked to ' + S.name); } } catch { /* offline for a moment */ }
}, 25000);
window.addEventListener('beforeunload', e => { if (Object.keys(S.drafts).some(r => find(r)?.dirty)) { save(); e.preventDefault(); } });
(async () => {
  // a browser may still hold an older page that does not load the link and key: fetch them here as well
  if (!window.SHEET_LINK) await new Promise(done => { const t = document.createElement('script'); t.src = 'sheet_link.js?v=' + Date.now(); t.onload = t.onerror = done; document.head.append(t); });
  if (!window.Diagram) await new Promise(done => { const t = document.createElement('script'); t.src = 'diagram.js?v=' + Date.now(); t.onload = t.onerror = done; document.head.append(t); });
  await new Promise(done => { const t = document.createElement('script'); t.src = 'layouts.js?v=' + Date.now(); t.onload = t.onerror = done; document.head.append(t); });
  $('#relink').hidden = !!window.SHEET_LINK; recall(); await load(true); if (Object.keys(S.drafts).length) save();
})();
