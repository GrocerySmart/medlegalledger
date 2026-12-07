/**
 * MedLegal Tracker sync service.
 * A Google Apps Script web app that keeps MedLegal Tracker's cases, supplemental
 * requests and settings in a private Google Sheet, so phone and laptop match.
 *
 * One-time setup (in the Apps Script editor, signed in as the sheet's owner):
 *  1. Run `setup`. It creates the "MedLegal Tracker Data" sheet (or reuses the one in
 *     SHEET_ID) and a private sync code, both saved in Script Properties.
 *     The sync code is printed in the execution log.
 *  2. Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone.
 *  3. In MedLegal Tracker > Settings > Sync, paste the web app address and the sync code.
 *
 * Nothing here is secret except the sync code, which lives only in Script Properties
 * and on your own devices. Never paste it into the website's code or GitHub.
 */

var CASE_COLS = ['id', 'date', 'applicant / case', 'type', 'company', 'city', 'pages', 'billed', 'company share', 'take-home', 'status', 'notes', 'updated', 'data'];
var SUPP_COLS = ['id', 'requested', 'applicant / case', 'company', 'pages', 'admin hours', 'status', 'notes', 'updated', 'data'];
var DEL_COLS = ['id', 'kind', 'deleted at'];

function props_() { return PropertiesService.getScriptProperties(); }

function setup() {
  var p = props_();
  var id = p.getProperty('SHEET_ID');
  var ss;
  try { ss = id ? SpreadsheetApp.openById(id) : null; } catch (e) { ss = null; }
  if (!ss) { ss = SpreadsheetApp.create('MedLegal Tracker Data'); p.setProperty('SHEET_ID', ss.getId()); }
  tab_(ss, 'Cases', CASE_COLS);
  tab_(ss, 'Supplementals', SUPP_COLS);
  tab_(ss, 'Deleted', DEL_COLS);
  tab_(ss, 'Settings', ['key', 'value']);
  var first = ss.getSheetByName('Sheet1');
  if (first && ss.getSheets().length > 1) ss.deleteSheet(first);
  if (!p.getProperty('SYNC_KEY')) p.setProperty('SYNC_KEY', Utilities.getUuid().replace(/-/g, '').slice(0, 20));
  Logger.log('Sheet: ' + ss.getUrl());
  Logger.log('Sync code: ' + p.getProperty('SYNC_KEY'));
}

function tab_(ss, name, cols) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
  sh.setFrozenRows(1);
  return sh;
}

function ss_() { return SpreadsheetApp.openById(props_().getProperty('SHEET_ID')); }

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function doGet(e) {
  var key = e && e.parameter && e.parameter.key;
  if (!key || key !== props_().getProperty('SYNC_KEY')) return out_({ ok: false, error: 'bad-code' });
  return out_(Object.assign({ ok: true }, read_()));
}

function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (x) { return out_({ ok: false, error: 'bad-request' }); }
  if (!body.key || body.key !== props_().getProperty('SYNC_KEY')) return out_({ ok: false, error: 'bad-code' });
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var cur = read_();
    var dels = cur.deleted;
    (body.deleted || []).forEach(function (d) { if (d && d.id && !dels.some(function (x) { return x.id === d.id; })) dels.push(d); });
    var gone = {};
    dels.forEach(function (d) { gone[d.id] = true; });
    var cases = merge_(cur.cases, body.cases || [], gone);
    var supps = merge_(cur.supps, body.supps || [], gone);
    var set = cur.set;
    if (body.set && (!set || (+body.set.u || 0) > (+set.u || 0))) set = body.set;
    write_(cases, supps, dels, set);
    return out_({ ok: true, cases: cases, supps: supps, deleted: dels, set: set });
  } finally {
    lock.releaseLock();
  }
}

function merge_(a, b, gone) {
  var map = {};
  a.concat(b).forEach(function (r) {
    if (!r || !r.id || gone[r.id]) return;
    if (!map[r.id] || (+r.u || 0) > (+map[r.id].u || 0)) map[r.id] = r;
  });
  return Object.keys(map).map(function (k) { return map[k]; });
}

function rows_(sh) {
  var n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, sh.getLastColumn()).getValues();
}

function read_() {
  var ss = ss_();
  var parse = function (rows, col) {
    var out = [];
    rows.forEach(function (r) { try { var o = JSON.parse(r[col]); if (o && o.id) out.push(o); } catch (e) {} });
    return out;
  };
  var cases = parse(rows_(ss.getSheetByName('Cases')), CASE_COLS.length - 1);
  var supps = parse(rows_(ss.getSheetByName('Supplementals')), SUPP_COLS.length - 1);
  var deleted = rows_(ss.getSheetByName('Deleted')).map(function (r) { return { id: String(r[0]), kind: r[1], at: r[2] }; });
  var set = null;
  rows_(ss.getSheetByName('Settings')).forEach(function (r) { if (r[0] === 'settings') { try { set = JSON.parse(r[1]); } catch (e) {} } });
  return { cases: cases, supps: supps, deleted: deleted, set: set };
}

function put_(sh, cols, rows) {
  var n = sh.getLastRow();
  if (n > 1) sh.getRange(2, 1, n - 1, Math.max(sh.getLastColumn(), cols.length)).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, cols.length).setValues(rows);
}

function write_(cases, supps, dels, set) {
  var ss = ss_();
  var when = function (u) { return u ? new Date(+u) : ''; };
  cases.sort(function (x, y) { return x.date < y.date ? 1 : -1; });
  put_(ss.getSheetByName('Cases'), CASE_COLS, cases.map(function (c) {
    var t = c.kind === 'OTHER' ? 'Other' : ((c.kind && c.kind !== 'QME' ? c.kind + ' ' : '') + c.code + (c.spec && c.spec !== 'std' ? ' ' + c.spec : '') + (c.interp ? ' -93' : ''));
    return [c.id, c.date, c.ref, t, c._co || c.co, c.loc || '', +c.pages || 0, +c._fee || 0, (+c._fee || 0) - (+c._take || 0), +c._take || 0, c.status, c.notes || '', when(c.u), JSON.stringify(c)];
  }));
  supps.sort(function (x, y) { return x.req < y.req ? 1 : -1; });
  put_(ss.getSheetByName('Supplementals'), SUPP_COLS, supps.map(function (s) {
    return [s.id, s.req, s.ref, s._co || s.co, +s.pages || 0, +s.hrs || 0, s.status, s.notes || '', when(s.u), JSON.stringify(s)];
  }));
  put_(ss.getSheetByName('Deleted'), DEL_COLS, dels.map(function (d) { return [d.id, d.kind || '', d.at || '']; }));
  put_(ss.getSheetByName('Settings'), ['key', 'value'], set ? [['settings', JSON.stringify(set)]] : []);
}
