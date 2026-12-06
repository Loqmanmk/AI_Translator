// Applies the saved (or system) theme before the first paint, so dark-mode users never
// see a white flash. An external file because the CSP forbids inline scripts.
(function applyInitialTheme() {
  var preference = "system";
  try {
    preference = localStorage.getItem("translator.theme") || "system";
  } catch (error) {
    // Storage can be unavailable (private mode); the system theme is used instead.
  }
  var prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  var isDark = preference === "dark" || (preference !== "light" && prefersDark);
  document.documentElement.classList.toggle("dark", isDark);
})();
