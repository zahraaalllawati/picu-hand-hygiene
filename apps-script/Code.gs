/**
 * PICU Hands: connects the audit app to the WHO Hand Hygiene Audit response sheet.
 *
 * Setup (once, by the sheet owner):
 *   1. In the response spreadsheet: Extensions > Apps Script. Replace everything with this file.
 *   2. Change UNIT_CODE below to the access code you give at orientation.
 *   3. Choose the function "setup" in the toolbar and press Run. Allow the permissions Google asks for.
 *   4. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Deploy.
 *   5. Copy the Web app URL into config.js of the app (apiUrl).
 *
 * New entries are written to "Form Responses 1" in exactly the same format as the Google Form,
 * so the Monthly Summary keeps working. Close the old Google Form to new responses once the app is live.
 */

const UNIT_CODE = 'CHANGE-ME';   // access code given to residents and nurses at orientation
const NOTIFY_EMAIL = '';         // who gets the "certified" emails; blank = the account that owns this script
const PASS_MARK = 0.8;           // 80% on the mock audit
const MIN_QUESTIONS = 20;        // a certification must report at least this many questions
const UNDO_MINUTES = 15;         // an auditor can undo their own entry for this long

const RESPONSES_SHEET = 'Form Responses 1';
const AUDITORS_SHEET = 'Trained auditors';

const CATEGORIES = ['Doctor', 'Nurse', 'Allied Health', 'Visiting Teams', 'Others'];
const MOMENTS = ['Before touching a patient', 'Before clean/aseptic procedure', 'After body fluid exposure risk', 'After touching a patient', 'After touching patient surroundings'];
const ACTIONS = ['Hand Rub (HR)', 'Hand Wash (HW)', 'Missed'];
const SHIFTS = ['Am Shift', 'Night Shift'];
const DISPENSER = ['Yes — within arm’s reach (≤1 meter)', 'Yes — but requires walking (>1 meter)', 'No — not available in the area'];
const GLOVES = ['Yes', 'No'];
const ROLES = ['Resident', 'Nurse', 'Other'];
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function setup() {
  const ss = SpreadsheetApp.getActive();
  let a = renameOldTab_(ss);
  if (!a) {
    a = ss.insertSheet(AUDITORS_SHEET);
    a.appendRow(['App ID', 'Name', 'Role', 'Score', 'Out of', 'Percent', 'Completed at', 'Status', 'Device']);
    a.setFrozenRows(1);
    a.getRange('A1:I1').setFontWeight('bold');
  }
  if (String(a.getRange('A1').getValue()) === 'Auditor code') a.getRange('A1').setValue('App ID');
  const r = ss.getSheetByName(RESPONSES_SHEET);
  if (!r) throw new Error('Cannot find the sheet "' + RESPONSES_SHEET + '".');
  columns_(r);
  notifyAddress_();
  return 'Setup complete';
}

function doGet() {
  return out_({ ok: true, service: 'PICU Hands' });
}

function doPost(e) {
  let b;
  try {
    b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return out_({ ok: false, error: 'bad-request' });
  }
  try {
    switch (b.action) {
      case 'ping': return out_({ ok: true });
      case 'checkUnit': return out_(checkUnit_(b));
      case 'certify': return out_(certify_(b));
      case 'restore': return out_(restore_(b));
      case 'restoreName': return out_(restoreName_(b));
      case 'entries': return out_(entries_(b));
      case 'undo': return out_(undo_(b));
      case 'stats': return out_(stats_(b));
      default: return out_({ ok: false, error: 'unknown-action' });
    }
  } catch (err) {
    return out_({ ok: false, error: 'server', detail: String((err && err.message) || err) });
  }
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function norm_(s) {
  return String(s || '').trim().toLowerCase();
}

function unitOk_(code) {
  if (UNIT_CODE === 'CHANGE-ME' || !UNIT_CODE) return false;
  return norm_(code) === norm_(UNIT_CODE);
}

function checkUnit_(b) {
  if (UNIT_CODE === 'CHANGE-ME') return { ok: false, error: 'unit-not-set' };
  if (!unitOk_(b.unitCode)) {
    Utilities.sleep(700);
    return { ok: false, error: 'unit-code' };
  }
  return { ok: true };
}

// Earlier versions of this script named the tab "Certified auditors". Rename it in place if found.
function renameOldTab_(ss) {
  let a = ss.getSheetByName(AUDITORS_SHEET);
  if (a) return a;
  const old = ss.getSheetByName('Certified auditors');
  if (!old) return null;
  old.setName(AUDITORS_SHEET);
  if (String(old.getRange('G1').getValue()) === 'Certified at') old.getRange('G1').setValue('Completed at');
  return old;
}

function auditorsSheet_() {
  const a = renameOldTab_(SpreadsheetApp.getActive());
  if (!a) throw new Error('Run setup() first.');
  return a;
}

function findAuditor_(code) {
  const a = auditorsSheet_();
  const n = a.getLastRow() - 1;
  if (n < 1) return null;
  const rows = a.getRange(2, 1, n, 8).getValues();
  const c = String(code || '').trim().toUpperCase();
  for (let i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][0]).toUpperCase() === c) {
      return { row: i + 2, code: rows[i][0], name: rows[i][1], role: rows[i][2], status: rows[i][7] };
    }
  }
  return null;
}

function activeAuditor_(code) {
  const f = findAuditor_(code);
  if (!f || String(f.status) !== 'Active') return null;
  return f;
}

function certify_(b) {
  if (UNIT_CODE === 'CHANGE-ME') return { ok: false, error: 'unit-not-set' };
  if (!unitOk_(b.unitCode)) { Utilities.sleep(700); return { ok: false, error: 'unit-code' }; }
  const name = String(b.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const role = ROLES.indexOf(b.role) >= 0 ? b.role : 'Other';
  const score = Number(b.score), total = Number(b.total);
  if (!name) return { ok: false, error: 'name' };
  if (!(total >= MIN_QUESTIONS) || !(score >= 0) || score > total || score / total < PASS_MARK) return { ok: false, error: 'not-passed' };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const a = auditorsSheet_();
    const now = new Date();
    const pct = Math.round(score / total * 100);
    const n = a.getLastRow() - 1;
    const rows = n > 0 ? a.getRange(2, 1, n, 9).getValues() : [];
    let code = '';
    for (let i = rows.length - 1; i >= 0; i--) {
      if (norm_(rows[i][1]) === norm_(name) && rows[i][2] === role && rows[i][7] === 'Active') {
        code = rows[i][0];
        a.getRange(i + 2, 4, 1, 4).setValues([[score, total, pct + '%', now]]);
        break;
      }
    }
    const isNew = !code;
    if (isNew) {
      const taken = {};
      rows.forEach(function (r) { taken[String(r[0])] = true; });
      do {
        code = 'HH-';
        for (let k = 0; k < 4; k++) code += CODE_CHARS.charAt(Math.floor(Math.random() * CODE_CHARS.length));
      } while (taken[code]);
      a.appendRow([code, name, role, score, total, pct + '%', now, 'Active', String(b.device || '').slice(0, 60)]);
    }
    try {
      const ss = SpreadsheetApp.getActive();
      const when = Utilities.formatDate(now, ss.getSpreadsheetTimeZone(), 'd MMM yyyy, HH:mm');
      MailApp.sendEmail(notifyAddress_(),
        'PICU Hands: ' + name + ' has completed the audit training',
        name + ' (' + role + ') passed the hand hygiene auditor module on ' + when + ' with ' + score + ' of ' + total + ' (' + pct + '%).\n\n' +
        (isNew ? '' : 'They had completed the training before; this updates their score and date.\n\n') +
        'Trained auditors: ' + ss.getUrl() + '#gid=' + a.getSheetId());
    } catch (mailErr) {
      // the certification still counts if the email fails
    }
    return { ok: true, code: code, name: name, role: role };
  } finally {
    lock.releaseLock();
  }
}

function notifyAddress_() {
  return NOTIFY_EMAIL || Session.getEffectiveUser().getEmail();
}

function restore_(b) {
  const f = activeAuditor_(b.code);
  if (!f) { Utilities.sleep(700); return { ok: false, error: 'not-certified' }; }
  return { ok: true, code: f.code, name: f.name, role: f.role };
}

// A trained auditor on a new phone: find them by the name they trained with, plus the unit access code.
function restoreName_(b) {
  if (UNIT_CODE === 'CHANGE-ME') return { ok: false, error: 'unit-not-set' };
  if (!unitOk_(b.unitCode)) {
    // People trained with the first version were shown a personal code (HH-XXXX); accept it here too.
    const f = /^HH-[A-Z0-9]{4}$/i.test(String(b.unitCode || '').trim()) ? activeAuditor_(String(b.unitCode).trim()) : null;
    if (f) return { ok: true, code: f.code, name: f.name, role: f.role };
    Utilities.sleep(700);
    return { ok: false, error: 'unit-code' };
  }
  const clean = function (s) { return norm_(String(s || '').replace(/\s+/g, ' ')); };
  const name = clean(b.name);
  if (!name) return { ok: false, error: 'name' };
  const a = auditorsSheet_();
  const n = a.getLastRow() - 1;
  if (n > 0) {
    const rows = a.getRange(2, 1, n, 8).getValues();
    for (let i = rows.length - 1; i >= 0; i--) {
      if (clean(rows[i][1]) === name && rows[i][7] === 'Active') return { ok: true, code: rows[i][0], name: rows[i][1], role: rows[i][2] };
    }
  }
  Utilities.sleep(500);
  return { ok: false, error: 'not-found' };
}

function columns_(r) {
  let width = Math.max(r.getLastColumn(), 1);
  const head = r.getRange(1, 1, 1, width).getValues()[0].map(String);
  const find = function (pred) { for (let i = 0; i < head.length; i++) if (pred(head[i])) return i + 1; return 0; };
  const c = {
    ts: find(function (h) { return h === 'Timestamp'; }),
    auditors: find(function (h) { return h === 'Auditors'; }),
    cat: find(function (h) { return h === 'Professional Category Observed'; }),
    mom: find(function (h) { return h === 'Indications / Moments'; }),
    act: find(function (h) { return h === 'Action Taken'; }),
    shift: find(function (h) { return h === 'Timing observed'; }),
    abhr: find(function (h) { return h.indexOf('Is an Alcohol-Based Hand Rub') === 0; }),
    glove: find(function (h) { return h === 'Glove Worn'; }),
    name: find(function (h) { return h === 'Data Collector Name'; }),
    id: find(function (h) { return h === 'App entry ID'; }),
    sess: find(function (h) { return h === 'App session ID'; })
  };
  ['ts', 'cat', 'mom', 'act', 'shift', 'abhr', 'glove', 'name'].forEach(function (k) {
    if (!c[k]) throw new Error('Column missing in ' + RESPONSES_SHEET + ': ' + k);
  });
  if (!c.id) { width += 1; c.id = width; r.getRange(1, c.id).setValue('App entry ID'); }
  if (!c.sess) { width += 1; c.sess = width; r.getRange(1, c.sess).setValue('App session ID'); }
  c.width = Math.max(width, c.id, c.sess);
  return c;
}

function validEntry_(e, code) {
  if (!e || typeof e !== 'object') return 'format';
  if (!/^[a-z0-9]{8,40}$/i.test(String(e.id || ''))) return 'id';
  if (String(e.sessionId || '').indexOf(code + '-') !== 0) return 'session';
  const t = new Date(e.ts);
  if (isNaN(t.getTime())) return 'time';
  const now = Date.now();
  if (t.getTime() > now + 10 * 60000 || t.getTime() < now - 14 * 86400000) return 'time-range';
  if (CATEGORIES.indexOf(e.category) < 0) return 'category';
  if (!Array.isArray(e.moments) || !e.moments.length || e.moments.length > 3) return 'moments';
  for (let i = 0; i < e.moments.length; i++) if (MOMENTS.indexOf(e.moments[i]) < 0) return 'moments';
  if (e.moments.indexOf(MOMENTS[3]) >= 0 && e.moments.indexOf(MOMENTS[4]) >= 0) return 'moments-4-and-5';
  if (ACTIONS.indexOf(e.action) < 0) return 'action';
  if (SHIFTS.indexOf(e.shift) < 0) return 'shift';
  if (DISPENSER.indexOf(e.dispenser) < 0) return 'dispenser';
  if (GLOVES.indexOf(e.glove) < 0) return 'glove';
  return '';
}

function entries_(b) {
  const who = activeAuditor_(b.code);
  if (!who) { Utilities.sleep(700); return { ok: false, error: 'not-certified' }; }
  const list = Array.isArray(b.entries) ? b.entries.slice(0, 50) : [];
  if (!list.length) return { ok: true, saved: [], rejected: [] };

  const cache = CacheService.getScriptCache();
  const rlKey = 'rl_' + who.code;
  const used = Number(cache.get(rlKey) || 0);
  if (used + list.length > 300) return { ok: false, error: 'rate-limit' };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const r = SpreadsheetApp.getActive().getSheetByName(RESPONSES_SHEET);
    const c = columns_(r);
    const last = r.getLastRow();
    const look = Math.min(Math.max(last - 1, 0), 3000);
    const seen = {};
    if (look > 0) r.getRange(last - look + 1, c.id, look, 1).getValues().forEach(function (v) { if (v[0]) seen[String(v[0])] = true; });

    const saved = [], rejected = [], rows = [];
    list.forEach(function (e) {
      const why = validEntry_(e, who.code);
      if (why) { rejected.push({ id: String((e && e.id) || ''), reason: why }); return; }
      if (seen[e.id]) { saved.push(e.id); return; }
      const row = new Array(c.width).fill('');
      row[c.ts - 1] = new Date(e.ts);
      if (c.auditors) row[c.auditors - 1] = '';
      row[c.cat - 1] = e.category;
      row[c.mom - 1] = MOMENTS.filter(function (m) { return e.moments.indexOf(m) >= 0; }).join(', ');
      row[c.act - 1] = e.action;
      row[c.shift - 1] = e.shift;
      row[c.abhr - 1] = e.dispenser;
      row[c.glove - 1] = e.glove;
      row[c.name - 1] = who.name;
      row[c.id - 1] = e.id;
      row[c.sess - 1] = e.sessionId;
      rows.push(row);
      seen[e.id] = true;
      saved.push(e.id);
    });
    if (rows.length) r.getRange(last + 1, 1, rows.length, c.width).setValues(rows);
    cache.put(rlKey, String(used + rows.length), 600);
    return { ok: true, saved: saved, rejected: rejected };
  } finally {
    lock.releaseLock();
  }
}

function undo_(b) {
  const who = activeAuditor_(b.code);
  if (!who) return { ok: false, error: 'not-certified' };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const r = SpreadsheetApp.getActive().getSheetByName(RESPONSES_SHEET);
    const c = columns_(r);
    const last = r.getLastRow();
    const look = Math.min(Math.max(last - 1, 0), 1000);
    if (!look) return { ok: false, error: 'not-found' };
    const start = last - look + 1;
    const ids = r.getRange(start, c.id, look, 1).getValues();
    for (let i = ids.length - 1; i >= 0; i--) {
      if (String(ids[i][0]) === String(b.id)) {
        const rowNo = start + i;
        const sess = String(r.getRange(rowNo, c.sess).getValue());
        if (sess.indexOf(who.code + '-') !== 0) return { ok: false, error: 'not-yours' };
        const ts = r.getRange(rowNo, c.ts).getValue();
        if (ts instanceof Date && Date.now() - ts.getTime() > UNDO_MINUTES * 60000) return { ok: false, error: 'too-late' };
        r.deleteRow(rowNo);
        return { ok: true };
      }
    }
    return { ok: false, error: 'not-found' };
  } finally {
    lock.releaseLock();
  }
}

function stats_(b) {
  const who = activeAuditor_(b.code);
  if (!who) return { ok: false, error: 'not-certified' };
  const ss = SpreadsheetApp.getActive();
  const r = ss.getSheetByName(RESPONSES_SHEET);
  const c = columns_(r);
  const last = r.getLastRow();
  if (last < 2) return { ok: true, entries: 0, sessions: 0, nightOrWeekend: 0, last28: { entries: 0, sessions: 0 } };
  const tz = ss.getSpreadsheetTimeZone();
  const sess = r.getRange(2, c.sess, last - 1, 1).getValues();
  const ts = r.getRange(2, c.ts, last - 1, 1).getValues();
  const shift = r.getRange(2, c.shift, last - 1, 1).getValues();
  const pre = who.code + '-';
  const all = {}, recent = {}, nightWeekend = {};
  let n = 0, n28 = 0;
  const cutoff = Date.now() - 28 * 86400000;
  for (let i = 0; i < sess.length; i++) {
    const s = String(sess[i][0]);
    if (s.indexOf(pre) !== 0) continue;
    n++;
    all[s] = true;
    const d = ts[i][0];
    if (d instanceof Date) {
      if (d.getTime() >= cutoff) { n28++; recent[s] = true; }
      const dow = Number(Utilities.formatDate(d, tz, 'u'));
      if (shift[i][0] === 'Night Shift' || dow === 5 || dow === 6) nightWeekend[s] = true;
    }
  }
  return {
    ok: true,
    entries: n,
    sessions: Object.keys(all).length,
    nightOrWeekend: Object.keys(nightWeekend).length,
    last28: { entries: n28, sessions: Object.keys(recent).length }
  };
}
