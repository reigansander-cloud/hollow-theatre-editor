// The hex diagram: seven tiles across, centre 0,0. It is kept in the sheet as words with coordinates, so it can be read (and written) there too:
//   Puppet (0,0) W; You (-2,0); Strike (-1,0) (-2,0); Path (0,0)>(-1,0); Number 1 (-1,0)
// A tile is (q,r): q counts tiles to the right, r counts rows down (each row down also shifts half a tile right).
'use strict';
const Diagram = (() => {
  const R = 3, SIZE = 50, K = Math.sqrt(3) / 2, DIRS = ['E', 'SE', 'SW', 'W', 'NW', 'NE'], WAY = ['right', 'down-right', 'down-left', 'left', 'up-left', 'up-right'], STEP = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
  const CELLS = []; for (let r = -R; r <= R; r++) for (let q = -R; q <= R; q++) if (Math.abs(q + r) <= R) CELLS.push([q, r]);
  const on = (q, r) => Math.abs(q) <= R && Math.abs(r) <= R && Math.abs(q + r) <= R, px = (q, r) => [SIZE * 2 * K * (q + r / 2), SIZE * 1.5 * r], k = (q, r) => q + ',' + r;
  const TOOLS = [
    { group: 'Place', items: [['Puppet', 'piece'], ['You', 'piece'], ['Other Puppet', 'piece'], ['Box', 'piece'], ['Trap', 'piece'], ['Bomb', 'piece']] },
    { group: 'Mark', items: [['Strike', 'mark', '#e5352b'], ['Move', 'mark', '#12cfd2'], ['Landing', 'mark', '#ffd23e'], ['Push', 'mark', '#b565e8'], ['Path', 'path'], ['Number', 'number']] },
    { group: 'Ground', items: [['Wall', 'ground'], ['Black Water', 'ground'], ['Unstable Floor', 'ground'], ['Trapdoor', 'ground'], ['Arrow', 'ground']] },
    { group: 'Change', items: [['Turn', 'turn'], ['Erase', 'erase']] },
  ];
  const KIND = {}, TINT = {}; TOOLS.forEach(g => g.items.forEach(([n, t, c]) => { KIND[n] = t; if (c) TINT[n] = c; })); const TURNS = new Set(['Puppet', 'You', 'Other Puppet', 'Arrow']), ONE = new Set(['Puppet', 'You']);
  const HELP = { Path: 'Click where it starts, then where it ends.', Number: 'Click tiles in order: 1, 2, 3…', Turn: 'Click a puppet or arrow to turn it.', Erase: 'Click a tile to clear it.' };

  /** Words to tiles. Anything it can't read is kept aside, so nothing typed in the sheet is lost. */
  function read(text) {
    const d = { cells: {}, paths: [], rest: [] }, cell = (q, r) => d.cells[k(q, r)] ??= { marks: [] };
    for (const part of String(text || '').split(';').map(x => x.trim()).filter(Boolean)) {
      const m = part.match(/^([A-Za-z ]+?)\s*(\d*)\s*(\(.*)$/), name = m && Object.keys(KIND).find(n => n.toLowerCase() === m[1].toLowerCase()), spots = m ? [...m[3].matchAll(/\(\s*(-?\d)\s*,\s*(-?\d)\s*\)\s*(NE|NW|SE|SW|E|W)?/gi)].map(x => [+x[1], +x[2], x[3]?.toUpperCase()]).filter(x => on(x[0], x[1])) : [], kind = KIND[name];
      if (!spots.length || !kind || kind === 'turn' || kind === 'erase') { d.rest.push(part); continue; }
      if (kind === 'path') { for (let i = 0; i + 1 < spots.length; i += 2) d.paths.push([spots[i].slice(0, 2), spots[i + 1].slice(0, 2)]); continue; }
      for (const [q, r, way] of spots) { const c = cell(q, r), dir = Math.max(0, DIRS.indexOf(way || (name === 'Puppet' || name === 'Other Puppet' ? 'W' : 'E'))); if (kind === 'piece') { c.piece = name; c.dir = dir; } else if (kind === 'ground') { c.ground = name; c.turn = dir; } else if (kind === 'number') c.number = +m[2] || 1; else if (!c.marks.includes(name)) c.marks.push(name); }
    } return d;
  }
  function write(d) {
    const by = {}, put = (n, s) => (by[n] ??= []).push(s); for (const [q, r] of CELLS) { const c = d.cells[k(q, r)], at = `(${q},${r})`; if (!c) continue; if (c.piece) put(c.piece, at + (TURNS.has(c.piece) ? ' ' + DIRS[c.dir] : '')); if (c.ground) put(c.ground, at + (c.ground === 'Arrow' ? ' ' + DIRS[c.turn] : '')); c.marks.forEach(m => put(m, at)); if (c.number) put('Number ' + c.number, at); }
    const out = []; for (const g of TOOLS) for (const [n, t] of g.items) { if (t === 'number') Object.keys(by).filter(x => x.startsWith('Number ')).sort((a, b) => a.slice(7) - b.slice(7)).forEach(x => out.push(x + ' ' + by[x].join(' '))); else if (t === 'path') { if (d.paths.length) out.push('Path ' + d.paths.map(([a, b]) => `(${a})>(${b})`).join(' ')); } else if (by[n]) out.push(n + ' ' + by[n].join(' ')); } return out.concat(d.rest).join('; ');
  }

  /** One click of a tool on a tile. `first` is where a path began; `paint` is true while dragging, which only ever adds. Returns where a path began, if it is waiting for its end. */
  function use(d, tool, q, r, first, paint) {
    const at = k(q, r), c = d.cells[at] ??= { marks: [] }, kind = KIND[tool];
    if (kind === 'piece') { if (c.piece === tool) { if (!paint) { delete c.piece; delete c.dir; } } else { if (ONE.has(tool)) for (const o of Object.values(d.cells)) if (o.piece === tool) { delete o.piece; delete o.dir; } c.piece = tool; c.dir = tool === 'You' ? 0 : 3; if (c.ground === 'Wall') delete c.ground; } }
    else if (kind === 'mark') { if (!c.marks.includes(tool)) c.marks.push(tool); else if (!paint) c.marks = c.marks.filter(m => m !== tool); }
    else if (kind === 'ground') { if (c.ground === tool) { if (!paint) delete c.ground; } else { c.ground = tool; c.turn = 0; if (tool === 'Wall') delete c.piece; } }
    else if (kind === 'number') { if (c.number) { const n = c.number; delete c.number; for (const o of Object.values(d.cells)) if (o.number > n) o.number--; } else c.number = Math.max(0, ...Object.values(d.cells).map(o => o.number || 0)) + 1; }
    else if (kind === 'turn') { if (TURNS.has(c.piece)) c.dir = (c.dir + 1) % 6; else if (c.ground === 'Arrow') c.turn = (c.turn + 1) % 6; }
    else if (kind === 'erase') { delete d.cells[at]; d.paths = d.paths.filter(p => p.every(x => k(...x) !== at)); }
    else if (kind === 'path') { if (!first) return [q, r]; if (k(...first) !== at) { const same = p => k(...p[0]) === k(...first) && k(...p[1]) === at; if (d.paths.some(same)) d.paths = d.paths.filter(p => !same(p)); else d.paths.push([first, [q, r]]); } }
    return null;
  }

  // ---------------------------------------------------------------- drawing
  const hex = (x, y, s) => [...Array(6)].map((_, i) => { const a = Math.PI / 3 * i - Math.PI / 2; return (x + Math.cos(a) * s).toFixed(1) + ',' + (y + Math.sin(a) * s).toFixed(1); }).join(' ');
  function aim(x, y, dir, far, size, fill) { const a = Math.atan2(STEP[dir][1] * 1.5, 2 * K * (STEP[dir][0] + STEP[dir][1] / 2)); return `<path d="M${size},0 L${-size * .6},${-size * .8} L${-size * .6},${size * .8}Z" fill="${fill}" stroke="#1a100a" stroke-width="2.5" stroke-linejoin="round" transform="translate(${(x + Math.cos(a) * far).toFixed(1)} ${(y + Math.sin(a) * far).toFixed(1)}) rotate(${(a * 180 / Math.PI).toFixed(0)})"/>`; }
  /** @param art what stands for the Puppet and the other pictures: { Puppet: url, You: url, … } */
  function svg(d, art, opts = {}) {
    const w = SIZE * 2 * K * (R * 2 + 1) / 2 + 6, h = SIZE * (1.5 * R + 1) + 6; let ground = '', marks = '', things = '', over = '';
    for (const [q, r] of CELLS) {
      const [x, y] = px(q, r), c = d.cells[k(q, r)] || { marks: [] }, g = c.ground; const said = [`Tile ${q},${r}`, c.piece && c.piece + (TURNS.has(c.piece) ? ' facing ' + WAY[c.dir] : ''), g, ...c.marks, c.number && 'number ' + c.number].filter(Boolean).join(', ');
      ground += `<g class="hx" data-q="${q}" data-r="${r}" ${opts.live ? `role="button" tabindex="${q || r ? -1 : 0}" aria-label="${said}"` : ''}><polygon points="${hex(x, y, SIZE - 1)}" fill="${g === 'Wall' ? '#4c4650' : g === 'Black Water' ? '#06232b' : '#f2b25e'}" stroke="#1a100a" stroke-width="3"/>`;
      if (g === 'Wall') ground += `<polygon points="${hex(x, y, SIZE * .72)}" fill="#68616c"/>`; if (g === 'Black Water') ground += [-14, 2, 18].map((o, i) => `<path d="M${x - 24 + i * 5},${y + o} l10,-6 l9,7 l11,-7 l9,5" fill="none" stroke="#148fa6" stroke-width="3.5"/>`).join('');
      if (g === 'Unstable Floor') ground += `<path d="M${x - 34},${y - 12} l16,5 l8,-12 l12,10 l18,-13 M${x - 10},${y - 18} l-4,-18 M${x + 2},${y - 8} l-6,18 l11,10 l-5,17 M${x - 4},${y + 10} l-20,9 M${x + 8},${y + 20} l20,2" fill="none" stroke="#5a2d12" stroke-width="3.5"/>`; if (g === 'Trapdoor') ground += `<rect x="${x - 23}" y="${y - 20}" width="46" height="40" rx="3" fill="#6b3d1c" stroke="#1a100a" stroke-width="3"/><path d="M${x},${y - 20}v40" stroke="#1a100a" stroke-width="3"/><circle cx="${x - 6}" cy="${y}" r="3" fill="#ffd23e"/><circle cx="${x + 6}" cy="${y}" r="3" fill="#ffd23e"/>`;
      if (g === 'Arrow') { const a = Math.atan2(STEP[c.turn][1] * 1.5, 2 * K * (STEP[c.turn][0] + STEP[c.turn][1] / 2)) * 180 / Math.PI; ground += `<path d="M-26,-8 H4 V-20 L28,0 L4,20 V8 H-26Z" fill="#12cfd2" stroke="#1a100a" stroke-width="3" stroke-linejoin="round" transform="translate(${x} ${y}) rotate(${a.toFixed(0)})"/>`; }
      c.marks.forEach((m, i) => { const s = SIZE * (.86 - i * .15); ground += `<polygon points="${hex(x, y, s)}" fill="${TINT[m]}" fill-opacity="${i ? .25 : .5}" stroke="${TINT[m]}" stroke-width="5"/>`; });
      ground += `<text x="${x}" y="${y + SIZE - 15}" class="at" fill="${g === 'Wall' || g === 'Black Water' ? '#ffffffb0' : '#3a1d0ab0'}">${q},${r}</text></g>`;
      if (c.piece) { const flip = TURNS.has(c.piece) && [0, 1, 5].includes(c.dir), src = art[c.piece], tall = TURNS.has(c.piece), s = tall ? 78 : 54; things += `<ellipse cx="${x}" cy="${y + 20}" rx="24" ry="8" fill="#0005"/><g transform="translate(${x} ${y + (tall ? -16 : -2)})${flip ? ' scale(-1 1)' : ''}"><image href="${src}" x="${-s / 2}" y="${-s / 2}" width="${s}" height="${s}"/></g>`; if (TURNS.has(c.piece)) things += aim(x, y, c.dir, SIZE * .72, 9, c.piece === 'You' ? '#12cfd2' : '#e5352b'); }
      if (c.number) over += `<circle cx="${x + 24}" cy="${y - 20}" r="13" fill="#1a100a" stroke="#ffc26a" stroke-width="2.5"/><text x="${x + 24}" y="${y - 14.5}" class="no">${c.number}</text>`;
    }
    for (const [a, b] of d.paths) { const [x1, y1] = px(...a), [x2, y2] = px(...b), l = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / l, uy = (y2 - y1) / l, line = `M${x1 + ux * 16},${y1 + uy * 16} L${x2 - ux * 24},${y2 - uy * 24}`, tip = `M${x2 - ux * 10},${y2 - uy * 10} l${-ux * 20 - uy * 12},${-uy * 20 + ux * 12} l${uy * 24},${-ux * 24}Z`; marks += `<path d="${line}" stroke="#1a100a" stroke-width="12" stroke-linecap="round"/><path d="${tip}" fill="#fff6e0" stroke="#1a100a" stroke-width="6" stroke-linejoin="round"/><path d="${line}" stroke="#fff6e0" stroke-width="6" stroke-linecap="round"/><path d="${tip}" fill="#fff6e0"/>`; }
    if (opts.first) { const [x, y] = px(...opts.first); over += `<polygon points="${hex(x, y, SIZE * .9)}" fill="none" stroke="#fff6e0" stroke-width="5" stroke-dasharray="9 7"/>`; }
    return `<svg class="hexes" viewBox="${-w} ${-h - 14} ${w * 2} ${h * 2 + 16}" ${opts.live ? 'role="group" aria-label="Hex diagram"' : 'role="img" aria-label="Hex diagram"'}>${ground}<g pointer-events="none">${things}${marks}${over}</g></svg>`;
  }
  const empty = d => !d.paths.length && !Object.values(d.cells).some(c => c.piece || c.ground || c.number || c.marks.length);
  return { TOOLS, KIND, TINT, HELP, STEP, read, write, use, svg, empty, on };
})();
window.Diagram = Diagram;
