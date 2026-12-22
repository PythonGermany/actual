// Applies the page background of the last session before the first paint.
// Saved by src/style/startupTheme.ts. This is a separate file because the CSP
// blocks inline scripts, and it is in /static because the desktop app only
// serves files from there.
(function () {
  try {
    const background = JSON.parse(localStorage.getItem('startup-background'));
    if (!background || !background.color) return;

    const isDark = matchMedia('(prefers-color-scheme: dark)').matches;
    if (background.isDark === undefined || background.isDark === isDark) {
      document.documentElement.style.setProperty(
        '--startup-background',
        background.color,
      );
    }
  } catch {
    // Keep the default background from index.html
  }
})();
