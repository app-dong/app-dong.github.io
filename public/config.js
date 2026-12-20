// تنظیمات عمومی دونگ برای GitHub Pages
// در GitHub Pages به هاست PHP شما متصل می‌شود و در سرور فول‌استک Next.js از /api/dong داخلی استفاده می‌کند.
(function () {
  if (typeof window === "undefined") return;
  if (location.hostname.endsWith("github.io")) {
    window.DONG_API = window.DONG_API || "https://higermattress.ir/dong-api/api.php";
    window.DONG_SCAN_API = window.DONG_SCAN_API || "https://app-dong.pedram-pnh94.workers.dev";
  }
})();
