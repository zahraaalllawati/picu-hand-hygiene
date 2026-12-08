// PICU Hands settings. Edit these, then publish.
window.PICU_CONFIG = {
  // Web app URL from the Google Apps Script deployment. Leave empty for demo mode (entries stay on the phone).
  apiUrl: "https://script.google.com/macros/s/AKfycby_fp2-IhWCwDJX8lDndEeK3yosBzCmewaRgDyuYb33o22yqYl4K9R9zIkytf6hB8Wj/exec",
  // Colour template: "scrubs", "lagoon", "raspberry" or "night"
  brand: "raspberry",
  // Am Shift runs from amStart (inclusive) to amEnd (exclusive), 24-hour clock. Everything else (the on-call period) is Night Shift.
  amStart: 8,
  amEnd: 15,
  // Target length of one observation session, in minutes
  sessionMinutes: 20,
  // Shown in the app header
  appName: "PICU Hands"
};
