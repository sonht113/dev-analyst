(() => {
  const darkPreference = window.matchMedia('(prefers-color-scheme: dark)');

  function restoreTheme() {
    let savedTheme;
    try {
      savedTheme = localStorage.getItem('devanalyst-docs-theme');
    } catch {
      // Use the system preference when storage is unavailable.
    }
    document.documentElement.dataset.theme =
      savedTheme === 'dark' || savedTheme === 'light'
        ? savedTheme
        : darkPreference.matches
          ? 'dark'
          : 'light';
  }

  restoreTheme();
  darkPreference.addEventListener('change', restoreTheme);
})();
