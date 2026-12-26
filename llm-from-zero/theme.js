// Light, dark, or follow the device. Loaded first in <head> so the page never flashes the wrong colours.
// The choice is kept per device ("lfz-theme"): a phone at night and a laptop by day may differ.
(function () {
  var KEY = "lfz-theme", CHOICES = ["system", "light", "dark"], memoryChoice = null;
  var media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function choice() {
    if (memoryChoice !== null) return memoryChoice;
    try { var v = localStorage.getItem(KEY); return CHOICES.indexOf(v) >= 0 ? v : "system"; } catch (e) { return "system"; }
  }
  function apply() {
    var c = choice(), dark = c === "dark" || (c === "system" && !!(media && media.matches));
    var root = document.documentElement;
    root.setAttribute("data-theme", dark ? "dark" : "light");
    root.setAttribute("data-theme-choice", c);
    var themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.setAttribute("content", dark ? "#0f141a" : "#f6f7f9");
    var buttons = document.querySelectorAll("[data-theme-toggle]");
    for (var i = 0; i < buttons.length; i++) {
      var svg = c === "dark" ? '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'
        : c === "system" ? '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>'
        : '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';
      buttons[i].innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + svg + '</svg><span class="tt-label">' + (c === "system" ? "Auto" : c === "dark" ? "Dark" : "Light") + "</span>";
      var next = CHOICES[(CHOICES.indexOf(c) + 1) % CHOICES.length];
      var current = c === "system" ? "System, currently " + (dark ? "dark" : "light") : c.charAt(0).toUpperCase() + c.slice(1);
      buttons[i].setAttribute("aria-label", "Colour theme: " + current + ". Activate to switch to " + next.charAt(0).toUpperCase() + next.slice(1) + ".");
    }
  }
  function set(c) {
    memoryChoice = c;
    try {
      if (c === "system") localStorage.removeItem(KEY); else localStorage.setItem(KEY, c);
      var saved = localStorage.getItem(KEY);
      if (c === "system" ? saved === null : saved === c) memoryChoice = null;
    } catch (e) {}
    apply();
  }
  if (media) {
    if (media.addEventListener) media.addEventListener("change", apply); else if (media.addListener) media.addListener(apply);
  }
  document.addEventListener("click", function (e) {
    var b = e.target && e.target.closest && e.target.closest("[data-theme-toggle]");
    if (b) set(CHOICES[(CHOICES.indexOf(choice()) + 1) % CHOICES.length]);
  });
  document.addEventListener("DOMContentLoaded", apply);
  window.addEventListener("storage", function (e) { if (e.key === KEY) { memoryChoice = null; apply(); } });
  window.lfzTheme = { get: choice, set: set, apply: apply };
  apply();
})();
