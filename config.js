// Dong public config — NEVER put your API key in this file!
window.DONG_API = "https://higermattress.ir/dong-api/api.php";

// Shared server-side receipt scan proxy (read by ct() in index.html)
window.DONG_SCAN_API = "https://dong-scan.pedram-pnh94.workers.dev";

// Clear old per-browser keys so r6() uses DONG_SCAN_API for everyone
try {
  localStorage.removeItem("dong_ai_cfg");
} catch (e) {}

// Hide API key settings buttons safely via CSS (no index.html edit needed)
(function () {
  try {
    var style = document.createElement("style");
    style.id = "dong-shared-ai-ui";
    style.textContent = "#scnAiOpen, #scnAiCfgE { display: none !important; }";
    (document.head || document.documentElement).appendChild(style);
  } catch (e) {}
})();
