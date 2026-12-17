/**
 * @OnlyCurrentDoc   (Google then lets this script touch this one sheet and nothing else of yours)
 */
/**
 * THE HOLLOW THEATRE: the link between the content editor (web page) and this sheet.
 * In the sheet: Extensions > Apps Script, replace everything in Code.gs with this file, save, reload the sheet.
 * Then Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone. The Hollow Theatre menu shows the link and key.
 * Only someone with both the link and the key can read or change anything through it.
 *
 * GET  ?key=K                    every page: headers and rows as shown
 * POST {key, fill:[page…]}       builds the coloured pages of a new sheet; a page that already has rows is left alone
 * POST {key, shelve:[name…], unless:name}   renames pages to "Old …" and moves them to the end, unless a page of that name exists already; may come with fill
 * POST {key, column:{name, before, width, pages}}   adds a column to the pages named (or every page) that lack it, dressed like the one it goes before
 * POST {key, edits:[{tab, row, match:{column, value}, values:{header: text}}]}   row 0 adds a row
 */
var PAGES = ['Cards', 'Enemies', 'Encounters', 'Bosses', 'Terrain', 'Props', 'Action Codex', 'Rules', 'Decisions', 'Tuning'];

function key_() { var p = PropertiesService.getScriptProperties(), k = p.getProperty('EDITOR_KEY'); if (!k) { k = Utilities.getUuid().replace(/-/g, '').slice(0, 16); p.setProperty('EDITOR_KEY', k); } return k; }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Hollow Theatre').addItem('Editor link and key', 'showLink').addItem('Mark this page Good', 'markGood').addItem('Change the key', 'newKey').addToUi();
}
/** Changing a row by hand marks it Update. Idea and Delete rows keep their status. */
function onEdit(e) {
  var sh = e.range.getSheet(); if (PAGES.indexOf(sh.getName()) < 0) return; var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0], c = head.indexOf('Status') + 1; if (!c || e.range.getColumn() === c && e.range.getNumColumns() === 1) return;
  for (var r = Math.max(2, e.range.getRow()); r <= e.range.getLastRow(); r++) { var s = sh.getRange(r, c), v = String(s.getValue()); if (v !== 'Idea' && v !== 'Delete') s.setValue('Update'); }
}
function showLink() {
  var url = ''; try { url = ScriptApp.getService().getUrl() || ''; } catch (x) { }
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput('<div style="font:14px Arial;line-height:1.6"><b>Link</b> (empty until you deploy the web app)<br><input style="width:100%" readonly onclick="this.select()" value="' + url + '"><br><b>Key</b><br><input style="width:100%" readonly onclick="this.select()" value="' + key_() + '"><p>In the editor press Source and paste both. Keep the key private.</p></div>').setWidth(460).setHeight(240), 'Editor link');
}
function newKey() { PropertiesService.getScriptProperties().deleteProperty('EDITOR_KEY'); showLink(); }
function markGood() { var sh = SpreadsheetApp.getActiveSheet(), c = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0].indexOf('Status') + 1; if (c && sh.getLastRow() > 1) sh.getRange(2, c, sh.getLastRow() - 1, 1).setValue('Good'); }

function page_(sh) { var v = sh.getDataRange().getDisplayValues(), rows = []; for (var i = 1; i < v.length; i++) if (v[i].join('') !== '') rows.push({ row: i + 1, cells: v[i] }); return { headers: v[0], rows: rows }; }
function doGet(e) {
  if (String((e && e.parameter && e.parameter.key) || '') !== key_()) return out_({ ok: false, error: 'That key is wrong. The Hollow Theatre menu in the sheet shows the right one.' });
  var ss = SpreadsheetApp.getActiveSpreadsheet(), tabs = {}; PAGES.forEach(function (n) { var sh = ss.getSheetByName(n); if (sh) tabs[n] = page_(sh); }); return out_({ ok: true, tabs: tabs, sheet: ss.getName() });
}
function doPost(e) {
  var body; try { body = JSON.parse(e.postData.contents); } catch (x) { return out_({ ok: false, error: 'Could not read what the editor sent.' }); } if (String(body.key || '') !== key_()) return out_({ ok: false, error: 'That key is wrong.' });
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { var ss = SpreadsheetApp.getActiveSpreadsheet(); if (body.fill || body.shelve) { var said = []; if (body.shelve && !ss.getSheetByName(body.unless || '')) body.shelve.forEach(function (n) { said.push(shelve_(ss, n)); }); (body.fill || []).forEach(function (p, i) { said.push(fill_(ss, p, i)); }); return out_({ ok: true, said: said }); } if (body.column) return out_({ ok: true, said: PAGES.filter(function (n) { return !body.column.pages || body.column.pages.indexOf(n) >= 0; }).map(function (n) { return column_(ss, n, body.column); }) }); var res = (body.edits || []).map(function (d) { try { return apply_(ss, d); } catch (x) { return { ok: false, tab: d.tab, ref: d.ref, error: String(x.message || x) }; } }); SpreadsheetApp.flush(); return out_({ ok: true, results: res }); } finally { lock.releaseLock(); }
}
function fill_(ss, p, i) {
  if (PAGES.indexOf(p.name) < 0) return p.name + ': not one of this sheet’s pages'; var sh = ss.getSheetByName(p.name), blank = ss.getSheets()[0]; if (!sh) { if (i === 0 && blank.getLastRow() === 0) { sh = blank; sh.setName(p.name); } else sh = ss.insertSheet(p.name, i); } if (sh.getLastRow() > 1) return p.name + ': already has rows, left alone';
  var n = p.headers.length, all = [p.headers].concat(p.rows), rg = sh.getRange(1, 1, all.length, n); rg.setNumberFormat('@').setValues(all); sh.setTabColor(p.color); sh.setFrozenRows(1); sh.setFrozenColumns(2);
  var body = sh.getRange(2, 1, sh.getMaxRows() - 1, n); body.setVerticalAlignment('top').setWrap(true).applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, false, false).setFirstRowColor(p.pale).setSecondRowColor(p.tint); sh.getRange(1, 1, 1, n).setBackground(p.dark).setFontColor('#ffffff').setFontWeight('bold').setFontSize(11);
  p.widths.forEach(function (w, c) { sh.setColumnWidth(c + 1, Math.round(w * 7.2)); }); sh.getRange(2, 2, sh.getMaxRows() - 1, 1).setFontWeight('bold'); sh.getRange(2, 1, sh.getMaxRows() - 1, 1).setFontColor('#6b6b6b');
  Object.keys(p.lists).forEach(function (h) { sh.getRange(2, p.headers.indexOf(h) + 1, sh.getMaxRows() - 1, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(p.lists[h], true).setAllowInvalid(true).build()); });
  var st = sh.getRange(2, p.headers.indexOf('Status') + 1, sh.getMaxRows() - 1, 1); sh.setConditionalFormatRules([['Good', '#c6e3cb', '#1f5b33'], ['Update', '#fbe3a6', '#7a5200'], ['Delete', '#f3b9b2', '#8a1f17'], ['Idea', '#dcd0f0', '#4a2f86']].map(function (r) { return SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(r[0]).setBackground(r[1]).setFontColor(r[2]).setBold(true).setRanges([st]).build(); }));
  return p.name + ': ' + p.rows.length + ' rows';
}
/** Keeps a page that is no longer used, out of the way and out of the editor. Nothing in it changes. */
function shelve_(ss, n) { var sh = ss.getSheetByName(n); if (!sh) return n + ': no such page'; var to = 'Old ' + n; if (ss.getSheetByName(to)) return n + ': ' + to + ' exists already, left alone'; sh.setName(to); sh.setTabColor('#999999'); ss.setActiveSheet(sh); ss.moveActiveSheet(ss.getNumSheets()); return n + ': kept as ' + to; }
function column_(ss, n, c) {
  var sh = ss.getSheetByName(n); if (!sh) return n + ': no such page'; var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0]; if (head.indexOf(c.name) >= 0) return n + ': already there'; var at = head.indexOf(c.before) + 1; if (!at) return n + ': has no ' + c.before + ' column, left alone';
  sh.insertColumnBefore(at); var all = sh.getRange(1, at, sh.getMaxRows(), 1); all.clearDataValidations(); sh.getRange(1, at + 1, sh.getMaxRows(), 1).copyTo(all, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false); sh.getRange(1, at).setValue(c.name); sh.setColumnWidth(at, Math.round(c.width * 7.2)); return n + ': added';
}
function apply_(ss, d) {
  if (PAGES.indexOf(d.tab) < 0) throw new Error('The editor can’t change that page.'); var sh = ss.getSheetByName(d.tab); if (!sh) throw new Error('There is no ' + d.tab + ' page.');
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0], col = {}; head.forEach(function (h, i) { if (h && !(h in col)) col[h] = i + 1; }); var row = Number(d.row) || 0, m = d.match;
  if (row && m && col[m.column]) { var want = String(m.value).trim(); if (String(sh.getRange(row, col[m.column]).getDisplayValue()).trim() !== want) { var all = sh.getRange(1, col[m.column], sh.getLastRow(), 1).getDisplayValues(); row = 0; for (var i = 1; i < all.length; i++) if (String(all[i][0]).trim() === want) { row = i + 1; break; } if (!row) throw new Error('Couldn’t find "' + want + '" on ' + d.tab + ' any more. Reload and try again.'); } }
  var fresh = !row; if (fresh) { row = sh.getLastRow() + 1; if (row > 3) sh.getRange(row - 2, 1, 1, head.length).copyTo(sh.getRange(row, 1), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false); }
  var vals = d.values || {}; Object.keys(vals).forEach(function (h) { if (!col[h]) return; var v = vals[h] == null ? '' : String(vals[h]), c = sh.getRange(row, col[h]); if (/^-?\d{1,9}$/.test(v)) c.setValue(Number(v)); else { c.setNumberFormat('@'); c.setValue(v); } });
  if (col.Status && !('Status' in vals)) { var s = sh.getRange(row, col.Status), cur = String(s.getValue()); if (fresh || cur !== 'Idea' && cur !== 'Delete') s.setValue('Update'); }
  return { ok: true, tab: d.tab, ref: d.ref, row: row, cells: sh.getRange(row, 1, 1, head.length).getDisplayValues()[0] };
}
