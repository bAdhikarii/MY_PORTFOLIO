window.SITE_CONFIG = Object.freeze({
  email: "badhikari2525@gmail.com",
  linkedin: "",
  github: "",
  company: "https://www.consicalabs.com/"
});

// Apply the saved theme before the page is painted to prevent a light/dark flash.
(function () {
  try {
    var savedTheme = localStorage.getItem('portfolio-theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

    if (savedTheme === 'dark' || (!savedTheme && prefersDark)) {
      document.documentElement.classList.add('dark');
    }

    var themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) {
      themeColor.content = document.documentElement.classList.contains('dark') ? '#111112' : '#f6f6f3';
    }
  } catch (error) {
    // The site remains usable when storage or matchMedia is unavailable.
  }
})();
