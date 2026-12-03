/* 投资大师档案 · 交互层（渐进增强）
   没有这份脚本，页面也完整可读；脚本只负责三处点睛与文献库检索。
   - 光斑：列表行随指针出现极淡的纸色光晕
   - 倾斜：封面随指针轻微倾斜（vanilla-tilt.js，MIT，github.com/micku7zu/vanilla-tilt.js）
   - 文献库：按类别筛选、按标题与年份检索
   全部遵守「减少动效」偏好。 */
(function () {
  "use strict";
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hover = window.matchMedia && matchMedia("(hover: hover)").matches;

  /* 光斑 */
  if (hover && !reduce) {
    document.addEventListener("pointermove", function (e) {
      var el = e.target && e.target.closest ? e.target.closest(".spot") : null;
      if (!el) return;
      var r = el.getBoundingClientRect();
      el.style.setProperty("--mx", (e.clientX - r.left) + "px");
      el.style.setProperty("--my", (e.clientY - r.top) + "px");
    }, { passive: true });
  }

  /* 倾斜 */
  if (hover && !reduce && window.VanillaTilt) {
    window.VanillaTilt.init(document.querySelectorAll(".tilt"), {
      max: 7, speed: 700, perspective: 900, scale: 1.02,
      glare: true, "max-glare": 0.12, gyroscope: false
    });
  }

  /* 文献库：筛选与检索 */
  Array.prototype.forEach.call(document.querySelectorAll("[data-library]"), function (tools) {
    var root = tools.parentElement;
    var input = tools.querySelector("[data-lib-search]");
    var chips = Array.prototype.slice.call(tools.querySelectorAll("[data-lib-filter]"));
    var count = tools.querySelector("[data-lib-count]");
    var empty = root.querySelector("[data-lib-empty]");
    var sections = Array.prototype.slice.call(root.querySelectorAll("[data-lib-section]"));
    var filter = "all";
    tools.classList.add("is-ready");

    function apply() {
      var q = (input.value || "").trim().toLowerCase();
      var total = 0;
      sections.forEach(function (sec) {
        var inScope = filter === "all" || sec.getAttribute("data-lib-section") === filter;
        var list = sec.querySelectorAll("[data-search]");
        var shown = 0;
        Array.prototype.forEach.call(list, function (it) {
          var ok = inScope && (!q || it.getAttribute("data-search").indexOf(q) !== -1);
          if (ok) { it.removeAttribute("data-lib-hidden"); shown++; }
          else it.setAttribute("data-lib-hidden", "");
        });
        var keep = inScope && (shown > 0 || (!q && list.length === 0));
        if (keep) sec.removeAttribute("data-lib-hidden"); else sec.setAttribute("data-lib-hidden", "");
        total += shown;
      });
      count.textContent = (q || filter !== "all") ? "显示 " + total + " 份" : "";
      if (empty) empty.hidden = total > 0 || (!q && filter === "all");
    }
    input.addEventListener("input", apply);
    chips.forEach(function (c) {
      c.setAttribute("aria-pressed", c.classList.contains("is-on") ? "true" : "false");
      c.addEventListener("click", function () {
        filter = c.getAttribute("data-lib-filter");
        chips.forEach(function (x) { var on = x === c; x.classList.toggle("is-on", on); x.setAttribute("aria-pressed", on ? "true" : "false"); });
        apply();
      });
    });
    var m = location.search.match(/[?&]q=([^&]+)/);
    if (m) { input.value = decodeURIComponent(m[1].replace(/\+/g, " ")); apply(); }
  });
})();
