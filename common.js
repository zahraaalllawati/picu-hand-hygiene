// Shared helpers for the PICU Hands app and training page.
(function () {
  var C = window.PICU_CONFIG || {};
  document.documentElement.dataset.brand = C.brand || "scrubs";

  var K = { cert: "picu-hh-cert", profile: "picu-hh-profile", queue: "picu-hh-queue", session: "picu-hh-session", sticky: "picu-hh-sticky", history: "picu-hh-history", rejected: "picu-hh-rejected", device: "picu-hh-device", unit: "picu-hh-unit" };

  // A shared link can carry the unit access code (?unit=...). Keep it on this phone so the forms fill it in.
  try {
    var linkCode = (new URLSearchParams(location.search).get("unit") || "").trim();
    if (linkCode && linkCode.length <= 40) localStorage.setItem(K.unit, JSON.stringify(linkCode));
  } catch (e) {}

  // Exact values used by the existing Google Form. Do not change: the sheet's formulas match these strings.
  var V = {
    categories: ["Doctor", "Nurse", "Allied Health", "Visiting Teams", "Others"],
    moments: ["Before touching a patient", "Before clean/aseptic procedure", "After body fluid exposure risk", "After touching a patient", "After touching patient surroundings"],
    actions: ["Hand Rub (HR)", "Hand Wash (HW)", "Missed"],
    shifts: ["Am Shift", "Night Shift"],
    dispenser: ["Yes — within arm’s reach (≤1 meter)", "Yes — but requires walking (>1 meter)", "No — not available in the area"],
    dispenserShort: ["Within reach (1 m or less)", "Needs a walk (more than 1 m)", "None in the area"],
    gloves: ["Yes", "No"]
  };

  function get(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function del(k) { try { localStorage.removeItem(k); } catch (e) {} }

  function uid() {
    var a = new Uint8Array(8);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
  }
  function device() { var d = get(K.device, ""); if (!d) { d = "dev-" + uid(); set(K.device, d); } return d; }

  function isoLocal(d) {
    function p(n) { return String(n).padStart(2, "0"); }
    var o = -d.getTimezoneOffset(), s = o >= 0 ? "+" : "-", a = Math.abs(o);
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds()) + s + p(Math.floor(a / 60)) + ":" + p(a % 60);
  }
  function shiftFor(d) {
    var h = d.getHours() + d.getMinutes() / 60, s = C.amStart == null ? 7 : C.amStart, e = C.amEnd == null ? 19 : C.amEnd;
    return h >= s && h < e ? "Am Shift" : "Night Shift";
  }

  var MSG = {
    "not-configured": "Demo mode: no connection to the sheet is set up yet.",
    "unit-code": "That unit access code isn't right. Check it with the PICU team.",
    "unit-not-set": "The unit access code hasn't been set up yet. Tell the PICU audit lead.",
    "not-certified": "You are not on the auditor list yet. Complete the training first.",
    "not-found": "That name isn't on the auditor list. Use the name you trained with, or complete the training on this phone.",
    "unknown-action": "The sheet connection needs updating. Tell the PICU audit lead.",
    "not-passed": "The result didn't reach the pass mark.",
    "name": "Add your full name first.",
    "rate-limit": "Too many entries in a short time. Wait a few minutes and try again.",
    "offline": "Couldn't reach the audit sheet. Check your signal and try again in a moment.",
    "timeout": "The sheet took too long to answer. Try again."
  };
  function message(code) { return MSG[code] || "Something went wrong (" + code + "). Try again."; }

  function api(action, payload, ms) {
    if (!C.apiUrl) return Promise.resolve({ ok: false, error: "not-configured" });
    if (!navigator.onLine) return Promise.resolve({ ok: false, error: "offline" });
    var ctrl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms || 20000);
    var body = Object.assign({ action: action }, payload || {});
    return fetch(C.apiUrl, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "text/plain;charset=utf-8" }, signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.json(); })
      .catch(function (e) { return { ok: false, error: e && e.name === "AbortError" ? "timeout" : "offline" }; })
      .finally(function () { clearTimeout(t); });
  }

  var flushing = null;
  function flush() {
    if (flushing) return flushing;
    flushing = (function () {
      var q = get(K.queue, []), cert = get(K.cert, null);
      if (!q.length || !cert || cert.demo || !C.apiUrl) return Promise.resolve({ sent: 0, left: q.length });
      var batch = q.slice(0, 40);
      return api("entries", { code: cert.code, entries: batch }).then(function (r) {
        if (r && r.ok) {
          var done = {};
          (r.saved || []).forEach(function (id) { done[id] = 1; });
          (r.rejected || []).forEach(function (x) { done[x.id] = 1; });
          var left = get(K.queue, []).filter(function (x) { return !done[x.id]; });
          set(K.queue, left);
          if (r.rejected && r.rejected.length) set(K.rejected, get(K.rejected, []).concat(r.rejected).slice(-50));
          var more = left.length && batch.length === 40;
          return more ? (flushing = null, flush()) : { sent: (r.saved || []).length, left: left.length, rejected: r.rejected || [] };
        }
        return { sent: 0, left: get(K.queue, []).length, error: (r && r.error) || "offline" };
      });
    })().finally(function () { flushing = null; });
    return flushing;
  }

  function registerSW() {
    if ("serviceWorker" in navigator && location.protocol !== "file:") {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    }
  }

  window.PICU = { C: C, K: K, V: V, get: get, set: set, del: del, uid: uid, device: device, isoLocal: isoLocal, shiftFor: shiftFor, api: api, flush: flush, message: message, registerSW: registerSW, linkUnit: function () { return get(K.unit, ""); } };
})();
