/* 作品集试版 A：转盘导航 + 横向大图带 + 浅色详情页
   内容全部来自 shared/site-data.js（从原网站抽出），这里只负责排版和交互。 */
(function () {
  "use strict";

  var SITE = window.SITE;
  var META = window.IMG_META || {};
  if (!SITE) return;

  var root = document.documentElement;
  var body = document.body;
  var stage = document.getElementById("stage");
  var detail = document.getElementById("detail");
  var dialItems = document.getElementById("dialItems");
  var clocks = Array.from(document.querySelectorAll("time[data-zone]"), function (element) {
    var format = new Intl.DateTimeFormat("en-US", {
      timeZone: element.dataset.zone, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true
    });
    return function (now) { element.textContent = format.format(now); };
  });
  function updateClocks() {
    var now = new Date();
    clocks.forEach(function (render) { render(now); });
  }
  updateClocks();
  window.setInterval(updateClocks, 1000);
  var sheet = document.getElementById("about");
  var veil = document.querySelector(".sheet-veil");

  var sections = SITE.sections;
  var typefaces = sections.find(function (section) { return section.id === "typefaces"; });
  if (typefaces) {
    var items = typefaces.items;
    var aki = items.find(function (item) { return item.id === "aki"; });
    var guqinIndex = items.findIndex(function (item) { return item.id === "guqin"; });
    if (aki && guqinIndex >= 0) {
      var guqin = items.splice(guqinIndex, 1)[0];
      items.splice(items.indexOf(aki), 0, guqin);
    }
    var precedingItem = items.find(function (item) { return item.id === "lihei"; });
    ["futura-100", "jingzhe-an", "shanghai-sky"].forEach(function (id) {
      var index = items.findIndex(function (item) { return item.id === id; });
      if (!precedingItem || index < 0) return;
      var item = items.splice(index, 1)[0];
      items.splice(items.indexOf(precedingItem) + 1, 0, item);
      precedingItem = item;
    });
  }
  var extras = SITE.extraPages || [];
  var sectionById = {};
  sections.forEach(function (s) { sectionById[s.id] = s; });

  var STILL = root.classList.contains("no-motion");
  var LANG_KEY = "cytypeLang";
  var VIEW_KEY = "cytypeView";
  var narrow = window.matchMedia("(max-width: 860px)");

  var state = { section: null, item: null, view: "strip", lang: "en", scroll: {}, current: 0 };
  var renderedSection = null;
  var renderedView = null;
  var activeStrip = null;
  var swapTimer = 0;

  /* ---------- 小工具 ---------- */

  function h(tag, attrs) {
    var n = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === "class") n.className = v;
        else n.setAttribute(k, v === true ? "" : v);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(n, arguments[i]);
    return n;
  }

  function append(parent, kid) {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { append(parent, k); }); return; }
    parent.appendChild(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }

  function withBreaks(text) {
    var out = [];
    String(text).split("\n").forEach(function (line, i) {
      if (i) out.push(document.createElement("br"));
      out.push(document.createTextNode(line));
    });
    return out;
  }

  /* 标题用：® 单独包起来缩成上标 */
  var MISSING = /(\u00ae)/;
  function dispBreaks(text) {
    var out = [];
    String(text).split("\n").forEach(function (line, i) {
      if (i) out.push(document.createElement("br"));
      line.split(MISSING).forEach(function (part, j) {
        if (!part) return;
        if (j % 2) out.push(h("span", { class: part === "\u00ae" ? "reg" : "pn" }, part));
        else out.push(document.createTextNode(part));
      });
    });
    return out;
  }

  function disp(v) {
    if (v == null) return null;
    if (typeof v === "string") return dispBreaks(v);
    var en = v.en || v.zh || "";
    var zh = v.zh || v.en || "";
    if (en === zh) return dispBreaks(en);
    return [h("span", { class: "en", lang: "en" }, dispBreaks(en)), h("span", { class: "zh", lang: "zh-Hans" }, dispBreaks(zh))];
  }

  /* {en, zh} → 两个按语言显隐的 span；两种语言相同就只出一份 */
  function bi(v) {
    if (v == null) return null;
    if (typeof v === "string") return withBreaks(v);
    var en = v.en || v.zh || "";
    var zh = v.zh || v.en || "";
    if (en === zh) return withBreaks(en);
    return [h("span", { class: "en", lang: "en" }, withBreaks(en)), h("span", { class: "zh", lang: "zh-Hans" }, withBreaks(zh))];
  }

  function isLong(t) {
    var cjk = (t.match(/[㐀-鿿]/g) || []).length;
    return cjk > 0 ? (cjk > 9 || t.length > 14) : t.length > 20;
  }

  /* 标题：长标题自动缩一号 */
  function titleNodes(v) {
    var en = v.en || v.zh || "";
    var zh = v.zh || v.en || "";
    function mk(txt, cls, lang) {
      return h("span", { class: cls + (isLong(txt) ? " t-long" : ""), lang: lang }, dispBreaks(txt));
    }
    if (en === zh) return [mk(en, "t", null)];
    return [mk(en, "en", "en"), mk(zh, "zh", "zh-Hans")];
  }

  function aspect(src, lo, hi) {
    var m = META[src];
    var a = m ? m[0] / m[1] : 1.3333;
    if (lo) a = Math.max(lo, a);
    if (hi) a = Math.min(hi, a);
    return Math.round(a * 10000) / 10000;
  }

  function img(src, opts) {
    opts = opts || {};
    var m = opts.size || META[src];
    var el = h("img", {
      src: src,
      alt: opts.alt || "",
      width: m ? m[0] : null,
      height: m ? m[1] : null,
      loading: opts.eager || STILL ? "eager" : "lazy",   /* 检查版式（?still）时一次全载入 */
      decoding: STILL ? "sync" : "async",
      draggable: "false"
    });
    if (!m) {
      /* 尺寸表里没有这张图：载入后按它真实的宽高比撑开外框，保证不被裁剪 */
      el.addEventListener("load", function () {
        if (!el.naturalWidth) return;
        var box = el.closest ? el.closest("[style*='--ar']") : null;
        if (box) box.style.setProperty("--ar", el.naturalWidth / el.naturalHeight);
      });
    }
    return el;
  }


  function resolveHref(href) {
    if (!href) return null;
    if (/^(https?:|mailto:)/.test(href)) return { href: href, external: /^https?:/.test(href) };
    var slug = href.replace(/\.html.*$/, "");
    for (var i = 0; i < sections.length; i++) {
      for (var j = 0; j < sections[i].items.length; j++) {
        if (sections[i].items[j].id === slug) return { href: "#/" + sections[i].id + "/" + slug, external: false };
      }
    }
    var ex = extras.find(function (e) { return e.id === slug; });
    if (ex) return { href: "#/" + ex.parent.section + "/" + slug, external: false };
    return null;
  }

  /* 栏目里的条目，或挂在某个条目下面的额外页面（人员名单、数据库页） */
  function findItem(secId, id) {
    var sec = sectionById[secId];
    var it = sec && sec.items.find(function (x) { return x.id === id; });
    if (it) return it;
    return extras.find(function (e) { return e.id === id && e.parent && e.parent.section === secId; }) || null;
  }

  function link(href, kids, cls) {
    var r = resolveHref(href);
    if (!r) return null;
    return h("a", { href: r.href, class: cls || null, target: r.external ? "_blank" : null, rel: r.external ? "noopener" : null }, kids);
  }

  /* ---------- 刻度尺导航 ---------- */

  var dialEl = document.getElementById("dial");
  var dialTrack = document.getElementById("dialTrack");
  var U = 12;              /* 刻度的基本间距（像素），样式里的 --u 由它设定 */
  var dialMajors = [];     /* 各栏目的行 */
  var dialSubs = [];       /* 当前栏目下各项目的行 */
  var dialSection = null;
  var dialTotal = 0;
  var dialFocus = null;    /* 播放头对着第几个项目（可以是小数）；null 表示停在栏目名上 */
  var dialJump = 0;

  function buildDial() {
    dialEl.style.setProperty("--u", U + "px");
    sections.forEach(function (s) {
      var a = h("a", { class: "dial-item", href: "#/" + s.id, "data-section": s.id }, h("span", { class: "dial-label" }, bi(s.label)));
      dialItems.appendChild(a);
      dialMajors.push(a);
    });
  }

  function updateDial() {
    var idx = sections.findIndex(function (s) { return s.id === state.section; });
    var sec = sections[idx];
    if (dialSection !== sec.id) {
      /* 换栏目：收起旧栏目的项目，展开新栏目的 */
      dialSubs.forEach(function (a) { a.remove(); });
      dialSubs = sec.items.map(function (it, i) {
        var a = h("a", { class: "dial-sub", href: cardHref(sec, it), "data-index": i, style: "--i:" + i },
          h("span", { class: "dial-label" }, disp(it.title)));
        dialItems.appendChild(a);
        return a;
      });
      dialSection = sec.id;
      dialFocus = state.view === "strip" ? 0 : null;
      dialTrack.classList.add("is-jumping");
      clearTimeout(dialJump);
      dialJump = setTimeout(function () { dialTrack.classList.remove("is-jumping"); }, 800);
    }
    /* 所有行都落在 U 的整数倍上，和装饰小刻度对齐 */
    var y = 0;
    sections.forEach(function (s, si) {
      if (si) y += 4 * U;
      var a = dialMajors[si];
      a._y = y;
      a.style.setProperty("--y", y);
      a.classList.toggle("is-active", si === idx);
      if (si === idx) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
      if (si === idx) {
        dialSubs.forEach(function (b, i) {
          y += (i ? 2 : 3) * U;
          b._y = y;
          b.style.setProperty("--y", y);
        });
      }
    });
    dialTotal = y;
    setDialFocus(dialFocus);
  }

  /* 把播放头放到第 f 个项目上（f 可以是小数，表示正滑到两个项目之间） */
  function setDialFocus(f) {
    dialFocus = f;
    var idx = sections.findIndex(function (s) { return s.id === state.section; });
    var n = dialSubs.length;
    var y;
    if (f == null || !n) {
      y = dialMajors[idx] ? dialMajors[idx]._y : 0;
    } else {
      var i = Math.max(0, Math.min(n - 1, Math.floor(f)));
      var a = dialSubs[i]._y;
      var b = dialSubs[Math.min(n - 1, i + 1)]._y;
      y = a + (b - a) * Math.max(0, Math.min(1, f - i));
    }
    var cur = f == null ? -1 : Math.max(0, Math.min(n - 1, Math.round(f)));
    dialSubs.forEach(function (el, k) { el.classList.toggle("is-current", k === cur); });
    dialTrack.classList.toggle("is-on-sub", cur >= 0);
    dialTrack.style.setProperty("--head", y);
    /* 整根刻度尺上下居中；窗口太矮放不下时，跟着播放头挪，保证当前位置看得见 */
    var half = dialTotal / 2;
    var room = Math.max(60, window.innerHeight / 2 - 92);
    var shift = half;
    if (half > room) shift = Math.max(room, Math.min(dialTotal - room, y));
    dialTrack.style.setProperty("--shift", shift);
  }

  /* 点刻度上的项目：先把大图带滑到那一张；已经停在那一张时再点，才进详情页 */
  dialItems.addEventListener("click", function (e) {
    /* 用鼠标点过以后把焦点放掉，免得之后按方向键翻图时，栏目名外面冒出一个框 */
    var hit = e.target.closest ? e.target.closest(".dial-item, .dial-sub") : null;
    if (hit && e.detail > 0) setTimeout(function () { hit.blur(); }, 0);
    var a = e.target.closest ? e.target.closest(".dial-sub") : null;
    if (!a || state.item) return;
    if (state.view !== "strip" || !activeStrip || narrow.matches || renderedSection !== state.section) return;
    var i = Number(a.getAttribute("data-index"));
    if (dialFocus != null && Math.abs(dialFocus - i) < 0.04) return;
    e.preventDefault();
    activeStrip.goTo(i);
  });

  window.addEventListener("resize", function () { if (dialSection) setDialFocus(dialFocus); });

  /* ---------- 路由 ---------- */

  function parseHash() {
    var parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    var sec = sectionById[parts[0]] ? parts[0] : sections[0].id;
    var item = null;
    if (parts[1]) {
      var id = decodeURIComponent(parts[1]);
      if (findItem(sec, id)) item = id;
    }
    return { section: sec, item: item };
  }

  function onRoute() {
    var r = parseHash();
    state.section = r.section;
    state.item = r.item;
    updateDial();
    if (r.item) {
      var item = findItem(r.section, r.item);
      var id = item.parent ? item.parent.item : item.id;
      var index = sectionById[r.section].items.findIndex(function (entry) { return entry.id === id; });
      setDialFocus(index >= 0 ? index : null);
    } else if (renderedSection === r.section) {
      setDialFocus(state.view === "strip" ? state.current : null);
    }
    updateChrome();
    if (r.item) {
      openDetail();
    } else {
      closeDetail();
      if (renderedSection !== state.section || renderedView !== state.view) renderSection();
    }
  }

  function updateChrome() {
    var sec = sectionById[state.section];
    var it = state.item && findItem(sec.id, state.item);
    var up = it && it.parent ? "#/" + it.parent.section + "/" + it.parent.item : "#/" + sec.id;
    Array.prototype.forEach.call(document.querySelectorAll("[data-close-detail]"), function (a) { a.setAttribute("href", up); });
    Array.prototype.forEach.call(document.querySelectorAll("[data-back]"), function (a) { a.setAttribute("href", "#/" + sec.id); });
    var name = "CHEN YUE | 陈月";
    document.title = it ? (state.lang === "zh" ? it.title.zh : it.title.en) + " — " + name : name;
  }

  function setCounter(i) {
    state.current = i;
  }

  /* ---------- 栏目 ---------- */

  function renderSection() {
    var sec = sectionById[state.section];
    var had = !!stage.firstChild;
    clearTimeout(swapTimer);
    stage.classList.add("is-leaving");
    swapTimer = setTimeout(function () {
      if (activeStrip) { activeStrip.destroy(); activeStrip = null; }
      stage.querySelectorAll("video").forEach(function (video) {
        if (videoWatch) videoWatch.unobserve(video);
        video.pause();
      });
      stage.textContent = "";
      renderedSection = sec.id;
      renderedView = state.view;
      if (state.view === "grid") {
        stage.appendChild(buildOverview(sec));
        setCounter(0);
        setDialFocus(null);
      } else {
        var strip = buildStrip(sec);
        stage.appendChild(strip);
        activeStrip = stripController(strip, sec);
      }
      stage.classList.remove("is-leaving");
    }, had ? 280 : 0);
  }

  function cardHref(sec, it) { return "#/" + sec.id + "/" + encodeURIComponent(it.id); }

  function cardLocation(sec, it) {
    if (sec.id !== "talks" && sec.id !== "teaching") return null;
    var locations = {
      "qilu-2025": ["Jinan, China", "济南，中国"],
      "geneva-2026": ["Geneva, Switzerland", "日内瓦，瑞士"],
      "grapholinguistics-2026": ["Reading, United Kingdom", "雷丁，英国"],
      "atypi-2026": ["Stanford, United States", "斯坦福，美国"],
      "wave-2": ["Cambridge, United Kingdom", "剑桥，英国"],
      "talk-04": ["Online", "线上"],
      "graduate-doctoral-research": ["Beijing, China", "北京，中国"],
      "anyang-2025": ["Anyang, China", "安阳，中国"],
      "talk-07": ["Chongqing, China", "重庆，中国"],
      "writing-evolution": ["London, United Kingdom", "伦敦，英国"]
    };
    var place = (it.meta || []).find(function (m) { return m.label.en === "Place"; });
    var value = locations[it.id];
    if (!value && place) {
      var city = place.value;
      var inChina = ["Beijing", "Chongqing"].includes(city.en);
      value = [city.en + (inChina ? ", China" : ""), city.zh + (inChina ? "，中国" : "")];
    }
    return value ? h("span", { class: "card-location" },
      bi({ en: "Location · " + value[0], zh: "地点 · " + value[1] })) : null;
  }

  function coverMedia(item, eager) {
    if (item.coverVideo && !STILL) {
      return buildVideo({ src: item.coverVideo + "?v=web2", poster: item.cover, controls: false });
    }
    return img(item.cover, { eager: eager });
  }

  function buildStrip(sec) {
    var strip = h("div", { class: "strip", tabindex: "0", role: "list", "aria-label": sec.label.en });
    sec.items.forEach(function (it, i) {
      strip.appendChild(h("a", {
        class: "card", href: cardHref(sec, it), role: "listitem", draggable: "false",
        style: "--ar:" + aspect(it.cover) + ";--i:" + Math.min(i, 6)
      },
        h("span", { class: "card-media" }, coverMedia(it, i < 3)),
        h("span", { class: "card-cap" },
          h("span", { class: "card-title" }, titleNodes(it.title)),
          h("span", { class: "card-meta" }, h("span", null, bi(it.kicker)), it.year ? h("span", null, it.year) : null)),
        cardLocation(sec, it)
      ));
    });
    return strip;
  }

  function buildOverview(sec) {
    var wrap = h("div", { class: "overview", role: "list", "aria-label": sec.label.en });
    sec.items.forEach(function (it, i) {
      wrap.appendChild(h("a", {
        class: "tile", href: cardHref(sec, it), role: "listitem",
        style: "--ar:" + aspect(it.cover) + ";--i:" + Math.min(i, 10)
      },
        h("span", { class: "tile-media" }, coverMedia(it, i < 6)),
        h("span", { class: "tile-title" }, disp(it.title)),
        h("span", { class: "tile-meta" }, bi(it.kicker), it.year ? " · " + it.year : ""),
        cardLocation(sec, it)
      ));
    });
    return wrap;
  }

  /* 横向大图带：滚轮、拖拽、键盘都推着它横着走 */
  function stripController(strip, sec) {
    var pos = state.scroll[sec.id] || 0;
    var target = pos;
    var raf = 0;
    var cards = Array.prototype.slice.call(strip.children);

    function padLeft() { return parseFloat(getComputedStyle(strip).paddingLeft) || 0; }
    /* 最远滚到最后一张图的左边对齐起点为止，不让它滑进左侧的渐隐区被切掉 */
    function maxScroll() {
      var last = cards[cards.length - 1];
      var lim = strip.scrollWidth - strip.clientWidth;
      if (last) lim = Math.min(lim, last.offsetLeft - padLeft());
      return Math.max(0, lim);
    }

    function tick() {
      var d = target - pos;
      if (Math.abs(d) < 0.5) { pos = target; strip.scrollLeft = pos; raf = 0; return; }
      pos += d * 0.13;
      strip.scrollLeft = pos;
      raf = requestAnimationFrame(tick);
    }

    function go(x) {
      target = Math.max(0, Math.min(maxScroll(), x));
      if (!raf) raf = requestAnimationFrame(tick);
    }

    function nearest() {
      var x = strip.scrollLeft + padLeft();
      var best = 0, bestD = Infinity;
      cards.forEach(function (c, i) {
        var d = Math.abs(c.offsetLeft - x);
        if (d < bestD) { bestD = d; best = i; }
      });
      return best;
    }

    /* 滑到第几张了（带小数）：给左边的刻度尺用 */
    function progress() {
      var x = strip.scrollLeft + padLeft();
      var i = 0;
      for (var k = 0; k < cards.length; k++) { if (cards[k].offsetLeft <= x + 0.5) i = k; }
      if (i >= cards.length - 1) return cards.length - 1;
      var a = cards[i].offsetLeft;
      var b = cards[i + 1].offsetLeft;
      return i + Math.max(0, Math.min(1, (x - a) / (b - a)));
    }

    function onScroll() {
      if (!raf) { pos = strip.scrollLeft; target = pos; }
      state.scroll[sec.id] = strip.scrollLeft;
      var i = nearest();
      if (i !== state.current) setCounter(i);
      if (!state.item && !narrow.matches && dialSection === sec.id) setDialFocus(progress());
    }

    function wheel(e) {
      if (narrow.matches || e.ctrlKey) return;
      var d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (!d) return;
      e.preventDefault();
      var unit = e.deltaMode === 1 ? 34 : e.deltaMode === 2 ? strip.clientWidth : 1;
      go(target + d * unit);
    }

    function step(dir) {
      var i = Math.max(0, Math.min(cards.length - 1, nearest() + dir));
      go(cards[i].offsetLeft - padLeft());
    }

    /* 鼠标拖拽 */
    var drag = null;
    function down(e) {
      if (narrow.matches || e.pointerType === "touch" || e.button !== 0) return;
      drag = { x: e.clientX, start: strip.scrollLeft, moved: false, lastX: e.clientX, lastT: performance.now(), v: 0 };
    }
    function move(e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 5) { drag.moved = true; strip.classList.add("is-dragging"); cancelAnimationFrame(raf); raf = 0; }
      if (!drag.moved) return;
      var now = performance.now();
      drag.v = (e.clientX - drag.lastX) / Math.max(1, now - drag.lastT);
      drag.lastX = e.clientX; drag.lastT = now;
      pos = target = Math.max(0, Math.min(maxScroll(), drag.start - dx));
      strip.scrollLeft = pos;
    }
    function up() {
      if (!drag) return;
      var d = drag; drag = null;
      if (!d.moved) return;
      strip.classList.remove("is-dragging");
      go(pos - d.v * 260);
      /* 拖完不算点击 */
      var stop = function (ev) { ev.preventDefault(); ev.stopPropagation(); };
      strip.addEventListener("click", stop, { capture: true, once: true });
      setTimeout(function () { strip.removeEventListener("click", stop, true); }, 60);
    }

    function resize() { pos = target = strip.scrollLeft; }

    strip.addEventListener("scroll", onScroll, { passive: true });
    strip.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("resize", resize);

    /* 回到上次看到的位置 */
    if (!narrow.matches && pos) strip.scrollLeft = pos;
    pos = target = strip.scrollLeft;
    setCounter(nearest());
    if (!state.item && dialSection === sec.id) setDialFocus(narrow.matches ? null : progress());

    return {
      wheel: wheel,
      step: step,
      goTo: function (i) {
        i = Math.max(0, Math.min(cards.length - 1, i));
        go(cards[i].offsetLeft - padLeft());
      },
      current: function () { return cards[nearest()]; },
      destroy: function () {
        cancelAnimationFrame(raf);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("resize", resize);
      }
    };
  }

  /* ---------- 详情页 ---------- */

  function openDetail() {
    var sec = sectionById[state.section];
    var it = findItem(sec.id, state.item);
    var idx = sec.items.indexOf(it);
    body.classList.add("mode-detail");
    body.classList.toggle("shanghai-detail", it.id === "shanghai-sky");
    body.classList.toggle("jingzhe-detail", it.id === "jingzhe-an");
    body.classList.toggle("yourong-detail", it.id === "yourong");
    body.classList.toggle("guqin-detail", it.id === "guqin");
    body.classList.toggle("futura-detail", it.id === "futura-100");
    body.classList.remove("mode-section");
    detail.hidden = false;
    detail.classList.remove("is-open");
    clearDetail();
    detail.appendChild(buildDetail(sec, it, idx));
    detail.scrollTop = 0;
    void detail.offsetWidth;
    var show = function () { if (state.item) detail.classList.add("is-open"); };
    requestAnimationFrame(show);
    setTimeout(show, 60);
  }

  function closeDetail() {
    if (detail.hidden) return;
    body.classList.remove("mode-detail", "futura-detail", "guqin-detail", "yourong-detail", "jingzhe-detail", "shanghai-detail");
    body.classList.add("mode-section");
    detail.classList.remove("is-open");
    setTimeout(function () {
      if (!state.item) { detail.hidden = true; clearDetail(); }
    }, 460);
  }

  /* ---------- 视频：默认自动播放、静音、循环（和原网站一致），滚出画面就暂停 ---------- */

  var calmMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function tryPlay(v) {
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
  }

  var videoWatch = "IntersectionObserver" in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      var v = en.target;
      if (en.isIntersecting && en.intersectionRatio >= 0.2) {
        if (v._resume) tryPlay(v);
      } else if (!v.paused) {
        v._resume = true;      /* 是滚出去才停的，滚回来接着放 */
        v.pause();
      } else if (v._seen && v.controls) {
        v._resume = false;     /* 在画面里时被手动暂停过，滚回来不自作主张 */
      }
      if (en.isIntersecting) v._seen = true;
    });
  }, { threshold: [0, 0.2, 0.6] }) : null;

  function buildVideo(v) {
    var auto = v.autoplay !== false && !calmMotion.matches;
    var el = h("video", { src: v.src, poster: v.poster || (v.src === "assets/videos/shanghai-sky-20240131.mp4" ? "media/shanghai-seasons/sky-film-poster.jpg" : null), playsinline: true, preload: auto ? "auto" : "metadata" });
    el.controls = v.controls !== false;
    el.loop = v.loop !== false;
    /* 浏览器只放行静音的自动播放；muted 必须用属性赋值，光写在标签上对脚本生成的视频不起作用 */
    el.muted = auto || v.muted !== false;
    el.defaultMuted = el.muted;
    if (el.muted) el.setAttribute("muted", "");
    el._resume = auto;
    if (v.playOnOpen) el.autoplay = auto;
    else if (videoWatch) videoWatch.observe(el);
    else if (auto) el.autoplay = true;
    return el;
  }

  /* 清空详情页前，先把里面的视频停掉并放开 */
  var galleryCleanups = [];
  function clearDetail() {
    galleryCleanups.splice(0).forEach(function (stop) { stop(); });
    Array.prototype.forEach.call(detail.querySelectorAll("video"), function (v) {
      if (videoWatch) videoWatch.unobserve(v);
      v.pause();
    });
    detail.textContent = "";
  }

  function metaList(rows, cls) {
    var dl = h("dl", { class: cls });
    rows.forEach(function (r) {
      var value = bi(r.value);
      var a = r.href ? link(r.href, value) : null;
      dl.appendChild(h("div", null, h("dt", null, bi(r.label)), h("dd", null, a || value)));
    });
    return dl;
  }

  function paragraphs(list) {
    var out = [];
    var ul = null;
    (list || []).forEach(function (p) {
      if (p.kind === "li") {
        if (!ul) { ul = h("ul"); out.push(ul); }
        var li = p.lead ? h("li", null, h("strong", null, bi(p.lead)), h("span", null, bi(p.body))) : h("li", null, bi(p));
        if (p.sub && p.sub.length) {
          /* 条目里再套的小列表 */
          var sub = h("ul", { class: "d-sublist" });
          p.sub.forEach(function (s) { sub.appendChild(h("li", null, bi(s))); });
          li.appendChild(sub);
        }
        ul.appendChild(li);
      } else {
        ul = null;
        out.push(h("p", null, bi(p)));
      }
    });
    return out;
  }

  function akiSlides(images) {
    var frame = h("div", { class: "aki-slides" });
    var interval = 2000;
    var duration = images.length * interval;
    var animations = [];
    images.forEach(function (item, index) {
      var slide = img(item.src, { alt: item.alt });
      frame.appendChild(slide);
      var playback = slide.animate([
        { opacity: 1, offset: 0 },
        { opacity: 1, offset: (interval - 300) / duration },
        { opacity: 0, offset: interval / duration },
        { opacity: 0, offset: 1 - 300 / duration },
        { opacity: 1, offset: 1 }
      ], { duration: duration, iterations: Infinity, delay: (index - images.length) * interval });
      playback.pause();
      animations.push(playback);
    });
    var visible = false;
    function updatePlayback() {
      var playing = visible && !frame.matches(":hover");
      animations.forEach(function (animation) {
        if (playing) animation.play();
        else animation.pause();
      });
    }
    frame.addEventListener("mouseenter", updatePlayback);
    frame.addEventListener("mouseleave", updatePlayback);
    var observer = new IntersectionObserver(function (entries) {
      visible = entries[entries.length - 1].isIntersecting;
      updatePlayback();
    });
    galleryCleanups.push(function () {
      observer.disconnect();
      animations.forEach(function (animation) { animation.cancel(); });
    });
    observer.observe(frame);
    return frame;
  }

  function figure(im, cls) {
    return h("figure", { class: cls || null, style: "--ar:" + aspect(im.src) }, img(im.src, { alt: im.alt, eager: im.eager, size: im.size }));
  }

  function dragScroll(row) {
    var d = null;
    row.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "touch" || e.button !== 0) return;
      d = { x: e.clientX, start: row.scrollLeft, moved: false };
    });
    window.addEventListener("pointermove", function (e) {
      if (!d) return;
      var dx = e.clientX - d.x;
      if (Math.abs(dx) > 4) { d.moved = true; row.classList.add("is-dragging"); }
      if (d.moved) row.scrollLeft = d.start - dx;
    });
    window.addEventListener("pointerup", function () {
      if (!d) return;
      var moved = d.moved;
      d = null;
      row.classList.remove("is-dragging");
      if (moved) {
        /* 拖完不算点击，免得误触发放大 */
        var stop = function (ev) { ev.preventDefault(); ev.stopPropagation(); };
        row.addEventListener("click", stop, { capture: true, once: true });
        setTimeout(function () { row.removeEventListener("click", stop, true); }, 60);
      }
    });
    return row;
  }

  function playGallery(row) {
    var frame = 0, previous = 0, position = 0, resumeAt = 0, held = false;
    function pauseBriefly() { resumeAt = performance.now() + 1600; }
    function release() { if (held) { held = false; pauseBriefly(); } }
    row.addEventListener("pointerdown", function () { held = true; });
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
    row.addEventListener("wheel", pauseBriefly, { passive: true });
    function advance(now) {
      var elapsed = previous ? Math.min(now - previous, 50) : 0;
      previous = now;
      var end = row.scrollWidth - row.clientWidth;
      if (held || now < resumeAt || calmMotion.matches || document.hidden) {
        position = row.scrollLeft;
      } else if (end > 0) {
        position += elapsed * 0.035;
        if (position >= end + 35) position = 0;
        row.scrollLeft = Math.min(position, end);
      }
      frame = requestAnimationFrame(advance);
    }
    var observer = new IntersectionObserver(function (entries) {
      cancelAnimationFrame(frame);
      previous = 0;
      position = row.scrollLeft;
      if (entries[0].isIntersecting) frame = requestAnimationFrame(advance);
    });
    observer.observe(row);
    galleryCleanups.push(function () {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
    });
  }

  function imageRow(images, small) {
    var row = h("div", { class: "d-row" + (small ? " is-small" : "") });
    images.forEach(function (im) { row.appendChild(figure(im)); });
    if (!STILL && images.length > 1) playGallery(row);
    return dragScroll(row);
  }

  function imageGrid(images, allFull) {
    var grid = h("div", { class: "d-images" });
    var n = images.length;
    images.forEach(function (im, i) {
      var a = aspect(im.src);
      var full = allFull || n === 1 || a >= 1.9 || (n % 2 === 1 && i === 0);
      grid.appendChild(figure(im, full ? "is-full" : null));
    });
    return grid;
  }

  /* 研究图表：每张按原图的同一比例显示（图里的字一样大），白底衬着，图下带图注；不裁剪 */
  function figureStack(images) {
    var wrap = h("div", { class: "d-figs" });
    images.forEach(function (im) {
      var m = META[im.src];
      wrap.appendChild(h("figure", { class: "d-fig", style: m ? "--nw:" + m[0] + "px;--ar:" + aspect(im.src) : null },
        h("div", { class: "d-fig-box" }, img(im.src, { alt: im.alt })),
        im.caption ? h("figcaption", null, bi(im.caption)) : null));
    });
    return wrap;
  }

  function imageWall(images) {
    var FIRST = 36;
    var wrap = h("div");
    var wall = h("div", { class: "d-wall" });
    images.slice(0, FIRST).forEach(function (im) { wall.appendChild(img(im.src, { alt: im.alt })); });
    wrap.appendChild(wall);
    if (images.length > FIRST) {
      var btn = h("button", { type: "button", class: "d-more" },
        bi({ en: "Show all " + images.length, zh: "显示全部 " + images.length + " 张" }));
      btn.addEventListener("click", function () {
        images.slice(FIRST).forEach(function (im) { wall.appendChild(img(im.src, { alt: im.alt })); });
        btn.remove();
      });
      wrap.appendChild(btn);
    }
    return wrap;
  }

  var ROW_LAYOUTS = { "talk-gallery-strip": 1, "research-marquee": 1, "horizontal-gallery-section": 1, "card-row": 1 };
  var FULL_LAYOUTS = { "specimen-pages": 1 };   /* 字多的样张页：每张都占满整行，才看得清 */

  function buildTester(b) {
    var text = h("div", { class: "d-tester-text", contenteditable: "true", spellcheck: "false" }, b.sample || "aki family");
    var sel = h("select", { "aria-label": "Style" });
    (b.styles || []).forEach(function (s) { sel.appendChild(h("option", { value: s.value }, s.label)); });
    sel.addEventListener("change", function () { text.classList.toggle("is-italic", /italic/.test(sel.value)); });
    var size = h("input", { type: "range", min: "24", max: "180", value: "112", "aria-label": "Size" });
    size.addEventListener("input", function () { text.style.fontSize = size.value + "px"; });
    return h("section", { class: "d-block d-tester" },
      h("div", { class: "d-tester-bar" },
        h("span", null, bi({ en: "Type tester", zh: "字体测试" })),
        h("label", null, bi({ en: "Style ", zh: "样式 " }), sel),
        h("label", null, bi({ en: "Size ", zh: "大小 " }), size)),
      text);
  }

  /* 巡展的一站：预览图一行，点开可看这一站的全部现场照片 */
  function groupBox(g) {
    var box = h("div", { class: "d-group" },
      g.kicker ? h("p", { class: "d-group-kicker" }, bi(g.kicker)) : null,
      g.title ? h("h3", null, disp(g.title)) : null,
      paragraphs((g.paragraphs || []).slice(0, 2)),
      g.images && g.images.length ? imageRow(g.images, true) : null);
    var n = (g.photos || []).length;
    if (n) {
      var openLabel = { en: "All " + n + " photos", zh: "全部现场照片 " + n + " 张" };
      var btn = h("button", { type: "button", class: "d-more" }, bi(openLabel));
      var wall = null;
      btn.addEventListener("click", function () {
        btn.textContent = "";
        if (wall) { wall.remove(); wall = null; append(btn, bi(openLabel)); return; }
        wall = h("div", { class: "d-wall is-photos" });
        g.photos.forEach(function (im) { wall.appendChild(img(im.src, { alt: im.alt })); });
        box.appendChild(wall);
        append(btn, bi({ en: "Hide photos", zh: "收起照片" }));
      });
      box.appendChild(btn);
    }
    return box;
  }

  /* 表格。没有表头的两列表格按“名称—内容”的清单排；其余照表格排，窄屏可以横向滑动 */
  function tableNode(t) {
    var plain = !t.head.length && !(t.foot || []).length && t.rows.every(function (r) { return r.length === 2; });
    if (plain) return metaList(t.rows.map(function (r) { return { label: r[0], value: r[1] }; }), "d-rows");
    function row(cells, tag) {
      return h("tr", null, cells.map(function (c) { return h(tag, { colspan: c.span || null }, bi(c)); }));
    }
    /* “名称＋数字”的表（首列之后全是数字）：宽屏上首列的名称不折行 */
    var figures = t.rows.length > 0 && t.rows.every(function (r) {
      return r.length > 1 && r.slice(1).every(function (c) { return /^[\d.,%\s–-]+$/.test(String(c.en || c.zh || "")); });
    });
    return h("div", { class: "d-table-wrap" }, h("table", { class: "d-table" + (figures ? " is-figures" : "") },
      t.head.length ? h("thead", null, row(t.head, "th")) : null,
      h("tbody", null, t.rows.map(function (r) { return row(r, "td"); })),
      (t.foot || []).length ? h("tfoot", null, t.foot.map(function (r) { return row(r, "td"); })) : null));
  }

  /* 放在外站的影片（YouTube）：先只显示一块带片名的画面，点了才向外站要内容。
     这样页面打开不受外站快慢影响，外站打不开时也还有一条直接去看的链接。 */
  function buildEmbed(b) {
    var frame = h("div", { class: "d-film-frame", style: "--ar:" + (b.ratio || 1.7778) });
    var play = h("button", { type: "button", class: "d-film-play" },
      h("i", { class: "d-film-icon", "aria-hidden": "true" }),
      h("span", { class: "d-film-title" }, disp(b.title)),
      h("span", { class: "d-film-note" }, bi({ en: "Film · loads from YouTube when played", zh: "影片 · 点击后从 YouTube 载入" })));
    play.addEventListener("click", function () {
      var src = b.provider === "youtube"
        ? "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(b.id) + "?autoplay=1&rel=0&playsinline=1"
        : b.src;
      if (!src) return;
      frame.textContent = "";
      frame.appendChild(h("iframe", {
        src: src, title: (b.title && b.title.en) || "Film",
        allow: "autoplay; encrypted-media; picture-in-picture; fullscreen", allowfullscreen: true,
        referrerpolicy: "strict-origin-when-cross-origin"
      }));
    });
    frame.appendChild(play);
    var out = b.href ? link(b.href, bi({ en: "Watch on YouTube", zh: "在 YouTube 上观看" })) : null;
    return h("section", { class: "d-block d-film" }, frame,
      h("p", { class: "d-film-cap" }, b.credit ? h("span", null, bi(b.credit)) : null, out));
  }

  /* 长名单：按职务分组，人名后面跟负责的文字 */
  function rosterBlock(b) {
    var src = b.source ? link(b.source.href, bi(b.source.label)) : null;
    return h("section", { class: "d-block d-text d-roster" },
      h("h2", null, b.heading ? disp(b.heading) : null),
      h("div", { class: "d-text-body" },
        (b.groups || []).map(function (g) {
          return h("div", { class: "d-roster-group" },
            h("h3", null, bi(g.title)),
            h("ul", null, (g.people || []).map(function (p) {
              return h("li", { class: p.self ? "is-self" : null },
                h("b", null, p.name), p.note ? h("span", null, bi(p.note)) : null);
            })));
        }),
        b.rows ? metaList(b.rows, "d-rows") : null,
        src ? h("div", { class: "d-links" }, src) : null));
  }

  function creditsBlock(b) {
    return h("section", { class: "d-block d-credits" },
      b.title ? h("h3", null, disp(b.title)) : null,
      h("div", { class: "d-people" }, (b.people || []).map(function (p) {
        return h("div", { class: "d-person" },
          p.img ? img(p.img, { alt: p.name ? p.name.en : "" }) : h("i", { class: "d-avatar" }),
          h("div", null, h("b", null, bi(p.name)), p.role ? h("span", null, bi(p.role)) : null));
      })),
      paragraphs(b.notes));
  }

  function futuraArticle(blocks, heroSrc) {
    var story = blocks.find(function (b) { return b.type === "text" && !b.heading; });
    var film = blocks.find(function (b) { return b.type === "video"; });
    var gallery = blocks.find(function (b) { return b.layout === "wide-specimen-stack"; });
    if (!story || !film || !gallery) return blocks;
    var images = gallery.images.filter(function (im) {
      return im.src !== heroSrc && !im.src.endsWith("/futura-feature-03.jpg");
    });
    var paragraphs = story.paragraphs;
    var article = [];
    function textPassage(start, end) {
      var passage = paragraphs.slice(start, end);
      if (passage.length) article.push({ type: "text", paragraphs: passage });
    }
    function specimens(start, end) {
      var group = images.slice(start, end);
      if (group.length) article.push({ type: "images", layout: "editorial", images: group });
    }
    textPassage(0, 1);
    article.push(Object.assign({}, film, {
      videos: film.videos.map(function (video) {
        return Object.assign({}, video, { autoplay: true, muted: true, playOnOpen: true });
      })
    }));
    textPassage(1, 2);
    specimens(0, 2);
    textPassage(2);
    specimens(2);
    return article.concat(blocks.filter(function (b) {
      return b !== story && b !== film && b !== gallery;
    }));
  }

  function buildDetail(sec, it, idx) {
    var d = it.detail || {};
    var hero = d.hero || {};
    var tabs = d.tabs || [];
    var frag = document.createDocumentFragment();
    var parent = it.parent ? findItem(it.parent.section, it.parent.item) : null;

    var futura = it.id === "futura-100";
    var heroSrc = futura ? "assets/details/futura-gallery/futura-wall-015.jpg" : d.header || it.cover;
    var posterStrip = it.id === "zidao" && (d.blocks || []).find(function (block) {
      return block.layout === "research-marquee" && block.images && block.images.length;
    });
    if (posterStrip) {
      frag.appendChild(imageRow(posterStrip.images));
    } else if (heroSrc) {
      var heroMeta = META[heroSrc];
      var heroImage = heroSrc;
      if (it.id === "jigu-hanli") {
        heroImage = "images/jigu/character-sheet.webp";
        heroMeta = [2105, 948];
      }
      if (it.id === "guqin") heroImage = "images/guqin-header-violet.png";
      if (it.id === "shanghai-sky") heroImage = "images/shanghai-sky-header.png?v=2044";
      frag.appendChild(h("figure", {
        class: "d-hero" + (aspect(heroSrc) > 1.6 ? " is-wide" : ""),
        style: heroMeta ? "--ar:" + (heroMeta[0] / heroMeta[1]) + ";--nw:" + heroMeta[0] + "px" : null
      }, img(heroImage, { eager: true })));
    }

    /* 有页签时两个页签的内容都要，靠页签切换；没有页签就只取默认显示的 */
    var blocks = (d.blocks || []).filter(function (b) { return b !== posterStrip && (tabs.length || !b.hidden); });
    if (it.id === "aki") {
      blocks = blocks.filter(function (block) { return block.type !== "tester"; }).map(function (block) {
        if (block.layout === "image-grid") return Object.assign({}, block, { layout: "specimen-pages" });
        return block.layout === "specimen-carousel"
          ? Object.assign({}, block, { layout: "aki-slides" })
          : block;
      });
    }
    if (it.id === "shanghai-sky") {
      var seasonMedia = "media/shanghai-seasons/";
      var closingFilms = blocks.filter(function (block) { return block.type === "video"; });
      blocks = blocks.filter(function (block) {
        return block.layout !== "specimen-carousel" && block.type !== "video";
      }).concat([
        { type: "season-films", videos: ["qingming", "guyu"].map(function (name) {
          return { src: seasonMedia + name + ".mp4", poster: seasonMedia + name + ".jpg", autoplay: false, loop: false };
        }) },
        { type: "images", layout: "season-posters", images: [
          ["01", "立春"], ["16", "秋分"], ["17", "寒露"], ["18", "霜降"], ["20", "小雪"], ["22", "冬至"]
        ].map(function (entry) { return { src: seasonMedia + entry[0] + ".webp", alt: entry[1], eager: true, size: [1400, 2001] }; }) }
      ], closingFilms);
    }
    var firstMeta = blocks.find(function (b) { return b.type === "meta" && !b.panel; });
    var rows = firstMeta ? firstMeta.rows : (it.meta || []);
    if (futura) {
      rows = [{ label: { en: "Family scripts", zh: "家族文种" }, value: {"en": "Simplified Chinese\nArabic\nArmenian\nBengali\nCyrillic\nDevanagari\nGeorgian\nGreek\nGujarati\nGurmukhi\nHebrew\nKannada\nKhmer\nKorean\nLao\nLatin\nMalayalam\nMyanmar\nOdia\nPanafrican Latin\nTamil\nTelugu\nThai", "zh": "简体中文\n阿拉伯文\n亚美尼亚文\n孟加拉文\n西里尔文\n天城文\n格鲁吉亚文\n希腊文\n古吉拉特文\n古木基文\n希伯来文\n卡纳达文\n高棉文\n韩文\n老挝文\n拉丁文\n马拉雅拉姆文\n缅甸文\n奥里亚文\n泛非拉丁文\n泰米尔文\n泰卢固文\n泰文"} }, {
        label: {"en": "Award", "zh": "获奖"},
        value: {"en": "Tokyo TDC · Grand Prize\nEuropean Design Awards · Bronze\nThe One Club TDC · Certificate of Typographic Excellence\nCommunication Arts Typography Annual · Best of Show", "zh": "东京 TDC · 全场大奖\n欧洲设计奖 · 铜奖\nThe One Club TDC · 卓越字体设计证书\nCommunication Arts 字体设计年鉴 · 全场最佳"}
      }].concat(rows);
    }
    var title = hero.title || it.title;
    var lead = (hero.lead && hero.lead.length ? hero.lead : it.summary) || [];
    var kicker = hero.kicker || it.kicker || (parent ? parent.title : null);
    var headLinks = ((firstMeta && firstMeta.links) || []).map(function (l) { return link(l.href, bi(l.label)); }).filter(Boolean);
    if (it.id === "atypi-2026") headLinks.push(h("a", {
      href: "shared/atypi-stanford-speaking-certificate.pdf", target: "_blank", rel: "noopener"
    }, bi({ en: "Speaker certificate (PDF)", zh: "演讲证书（PDF）" })));


    frag.appendChild(h("header", { class: "d-head" + (heroSrc ? "" : " is-bare") },
      h("div", null,
        kicker ? h("p", { class: "d-kicker" }, bi(kicker), it.year && !firstMeta ? " · " + it.year : "") : null,
        h("h1", { class: "d-title" }, titleNodes(title)),
        h("div", { class: "d-lead" }, paragraphs(lead))),
      rows.length || headLinks.length ? h("div", null,
        futura ? h("div", { class: "futura-facts" },
          metaList(rows.slice(0, 1), "d-meta futura-scripts"),
          metaList(rows.slice(1), "d-meta"))
          : rows.length ? metaList(rows, "d-meta") : null,
        headLinks.length ? h("div", { class: "d-links" }, headLinks) : null) : null));

    if (it.placeholder) {
      frag.appendChild(h("p", { class: "d-empty" }, bi({ en: "Details to come.", zh: "内容待补。" })));
    }

    /* 页签（如“展览 / 论坛”）：出现在第一个属于某个页签的内容之前 */
    var tabBar = null;
    var panelNodes = [];
    function setTab(id) {
      panelNodes.forEach(function (n) { n.hidden = n.getAttribute("data-panel") !== id; });
      Array.prototype.forEach.call(tabBar.children, function (bt) {
        var on = bt.getAttribute("data-tab") === id;
        bt.classList.toggle("is-active", on);
        bt.setAttribute("aria-selected", on ? "true" : "false");
      });
    }
    function place(node, b) {
      if (b.panel && tabs.length) {
        if (!tabBar) {
          tabBar = h("div", { class: "d-tabs", role: "tablist" }, tabs.map(function (t) {
            var bt = h("button", { type: "button", class: "d-tab", "data-tab": t.id, role: "tab" }, disp(t.label));
            bt.addEventListener("click", function () { setTab(t.id); });
            return bt;
          }));
          frag.appendChild(tabBar);
        }
        node.setAttribute("data-panel", b.panel);
        panelNodes.push(node);
      }
      frag.appendChild(node);
    }

    if (it.id === "jigu-hanli") {
      blocks = blocks.filter(function (block) { return !(block.images || []).some(function (im) { return im.src.startsWith("assets/details/jigu-hanli/jigu-hanli-detail-"); }); });
      blocks.unshift({ type: "images", layout: "specimen-pages", images: [
        { src: "images/jigu/book.webp", alt: "集古汉隶展开字样册：江山大字与汉字密排", size: [1800, 960] },
        { src: "images/jigu/columns.webp", alt: "集古汉隶竖排字样：日星、江山、海潮、松月", size: [1800, 960] },
        { src: "images/jigu/moonrise.webp", alt: "山月与 Moonrise 中拉标题", size: [1800, 960] },
        { src: "images/jigu/alphabet.webp", alt: "集古汉隶拉丁大小写、数字与标点", size: [1800, 960] },
        { src: "images/jigu/tidal-record.webp", alt: "海潮唱片封套与黑胶唱片样机", size: [1800, 960] },
        { src: "images/jigu/slips.webp", alt: "山月、海潮、日星三张竖幅印刷签样机", size: [1800, 960] },
        { src: "images/jigu/water.webp", alt: "集古汉隶字形对照：永、江、海、潮", size: [1800, 960] }
      ] });
    }
    if (futura) blocks = futuraArticle(blocks, heroSrc);
    if (it.id === "jingzhe-an") {
      var studyPages = Array.from({ length: 17 }, function (_, index) {
        var number = String(index + 1).padStart(2, "0");
        return { src: "images/jingzhe-study/" + number + ".webp", alt: "静者安释义 · " + number };
      });
      blocks = blocks.map(function (block) {
        return block.layout === "paired-specimen"
          ? { type: "images", layout: "jingzhe-study", images: studyPages }
          : block;
      });
    }
    if (it.id === "guqin") {
      blocks = blocks.filter(function (block) {
        return block.layout !== "image-stack";
      }).map(function (block) {
        if (block.layout !== "specimen-pages") return block;
        return Object.assign({}, block, { images: block.images.map(function (im) {
          if (!/guqin-specimen-0[1-7]\.jpg$/.test(im.src)) return im;
          return Object.assign({}, im, { src: im.src.replace("shared/", "images/") });
        }) });
      });
    }
    blocks.forEach(function (b) {
      if (b === firstMeta) return;
      if (b.type === "meta") {
        var teamRows = it.id === "zidao" && b.rows.some(function (row) {
          return row.label.en === "Curatorial Team";
        });
        place(h("section", { class: "d-block" }, metaList(b.rows, teamRows ? "d-rows d-team-rows" : "d-rows")), b);
      } else if (b.type === "text") {
        var links = (b.links || []).map(function (l) { return link(l.href, bi(l.label)); }).filter(Boolean);
        place(h("section", { class: "d-block d-text" },
          h("h2", null, b.heading ? disp(b.heading) : null),
          h("div", { class: "d-text-body" },
            paragraphs(b.paragraphs),
            b.rows ? metaList(b.rows, "d-rows") : null,
            (b.tables || []).map(tableNode),
            links.length ? h("div", { class: "d-links" }, links) : null)), b);
        if (b.images && b.images.length) place(h("section", { class: "d-block" }, imageGrid(b.images)), b);
      } else if (b.type === "images") {
        var node = b.layout === "editorial" ? h("div", { class: "futura-specimens" },
          b.images.map(function (im) { return figure(im); }))
          : b.layout === "jingzhe-study" ? h("div", { class: "jingzhe-study" },
            b.images.map(function (im) { return figure(im); }))
          : b.layout === "aki-slides" ? akiSlides(b.images)
          : b.layout === "station-wall" ? imageWall(b.images)
          : b.layout === "figures" ? figureStack(b.images)
          : (ROW_LAYOUTS[b.layout] || (b.layout === "image-grid" && (sec.id === "talks" || sec.id === "teaching") && b.images.length > 1)) ? imageRow(b.images)
          : imageGrid(b.images, FULL_LAYOUTS[b.layout]);
        place(h("section", { class: "d-block" }, node), b);
      } else if (b.type === "season-films") {
        place(h("section", { class: "d-block season-films" }, b.videos.map(buildVideo)), b);
      } else if (b.type === "groups") {
        place(h("section", { class: "d-block" }, b.groups.map(groupBox)), b);
      } else if (b.type === "credits") {
        place(creditsBlock(b), b);
      } else if (b.type === "video") {
        b.videos.forEach(function (v) {
          place(h("section", { class: "d-block d-video" }, buildVideo(v)), b);
        });
      } else if (b.type === "embed") {
        place(buildEmbed(b), b);
      } else if (b.type === "roster") {
        place(rosterBlock(b), b);
      } else if (b.type === "tester") {
        place(buildTester(b), b);
      }
    });
    if (tabBar) setTab(tabs[0].id);

    if (parent) {
      frag.appendChild(h("nav", { class: "d-pager is-single", "aria-label": "Back" },
        h("a", { href: "#/" + it.parent.section + "/" + it.parent.item },
          h("small", null, bi({ en: "Back to", zh: "返回" })), h("b", null, disp(parent.title)))));
    } else if (idx >= 0 && sec.items.length > 1) {
      var prev = sec.items[(idx - 1 + sec.items.length) % sec.items.length];
      var next = sec.items[(idx + 1) % sec.items.length];
      frag.appendChild(h("nav", { class: "d-pager", "aria-label": "More" },
        h("a", { href: cardHref(sec, prev) }, h("small", null, bi({ en: "Previous", zh: "上一个" })), h("b", null, disp(prev.title))),
        h("a", { href: cardHref(sec, next) }, h("small", null, bi({ en: "Next", zh: "下一个" })), h("b", null, disp(next.title)))));
    }

    return frag;
  }

  /* ---------- 点图放大 ---------- */

  var zoom = document.getElementById("zoom");
  var zoomImg = zoom.querySelector("img");
  var zoomCount = document.getElementById("zoomCount");
  var zoomList = [];
  var zoomAt = 0;

  function zoomOpen() { return !zoom.hidden; }

  function zoomShow(i) {
    zoomAt = (i + zoomList.length) % zoomList.length;
    var el = zoomList[zoomAt];
    zoomImg.src = el.currentSrc || el.src;
    zoomImg.alt = el.alt || "";
    zoomCount.textContent = (zoomAt + 1) + " / " + zoomList.length;
    zoom.classList.toggle("is-single", zoomList.length < 2);
  }

  function zoomClose() { zoom.hidden = true; zoomImg.removeAttribute("src"); }

  detail.addEventListener("click", function (e) {
    var el = e.target;
    if (!el || el.tagName !== "IMG") return;
    if (el.closest(".d-person") || el.closest(".is-dragging")) return;
    /* 同一组里的图可以左右翻 */
    var box = el.closest(".d-row, .d-images, .d-wall, .d-figs") || el.parentNode;
    zoomList = Array.prototype.slice.call(box.querySelectorAll("img"));
    zoom.hidden = false;
    zoomShow(Math.max(0, zoomList.indexOf(el)));
  });

  zoom.addEventListener("click", function (e) {
    var step = e.target.closest ? e.target.closest("[data-zoom-step]") : null;
    if (step) { zoomShow(zoomAt + Number(step.getAttribute("data-zoom-step"))); return; }
    zoomClose();
  });

  /* ---------- 关于 ---------- */

  function buildAbout() {
    var a = SITE.about || {};
    var box = document.getElementById("aboutBody");
    var dl = h("dl", { class: "about-contact" });
    (a.contact || []).forEach(function (r) {
      var value = bi(r.value);
      dl.appendChild(h("div", null, h("dt", null, bi(r.label)), h("dd", null, r.href ? link(r.href, value) || value : value)));
    });
    append(box, [
      h("p", { class: "about-name" }, SITE.name.zh),
      h("p", { class: "about-latin" }, SITE.name.en),
      dl,
      a.qr ? h("img", { class: "about-qr", src: a.qr, alt: "QR", loading: "lazy" }) : null,
      h("p", { class: "about-note" }, "© " + new Date().getFullYear() + " Chen Yue")
    ]);
  }

  function setAbout(open) {
    if (open) {
      sheet.hidden = false; veil.hidden = false;
      void sheet.offsetWidth;
      sheet.classList.add("is-open"); veil.classList.add("is-open");
      sheet.setAttribute("aria-hidden", "false");
    } else {
      sheet.classList.remove("is-open"); veil.classList.remove("is-open");
      sheet.setAttribute("aria-hidden", "true");
      setTimeout(function () {
        if (!sheet.classList.contains("is-open")) { sheet.hidden = true; veil.hidden = true; }
      }, 600);
    }
  }

  /* ---------- 语言、浏览方式 ---------- */

  function setLang(lang) {
    state.lang = lang === "zh" ? "zh" : "en";
    root.classList.toggle("lang-zh", state.lang === "zh");
    root.lang = state.lang === "zh" ? "zh-Hans" : "en";
    try { localStorage.setItem(LANG_KEY, state.lang); } catch (e) {}
    Array.prototype.forEach.call(document.querySelectorAll(".lang-btn"), function (b) {
      var selected = b.getAttribute("data-lang") === state.lang;
      b.classList.toggle("is-active", selected);
      b.setAttribute("aria-pressed", String(selected));
    });
    if (state.section) updateChrome();
  }

  function setView(view, rerender) {
    state.view = view === "grid" ? "grid" : "strip";
    body.classList.toggle("view-grid", state.view === "grid");
    body.classList.toggle("view-strip", state.view === "strip");
    try { localStorage.setItem(VIEW_KEY, state.view); } catch (e) {}
    Array.prototype.forEach.call(document.querySelectorAll(".view-btn"), function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-view") === state.view);
    });
    if (rerender && !state.item) renderSection();
  }

  /* ---------- 事件 ---------- */

  function sheetOpen() { return sheet.classList.contains("is-open"); }

  window.addEventListener("wheel", function (e) {
    if (state.item || sheetOpen()) return;
    if (state.view === "strip") { if (activeStrip) activeStrip.wheel(e); return; }
    /* 总览：鼠标停在左边空白处滚动时，也带着右边的列表走 */
    var ov = stage.querySelector(".overview");
    if (ov && !(e.target.closest && e.target.closest(".overview"))) ov.scrollTop += e.deltaY;
  }, { passive: false });

  window.addEventListener("keydown", function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))) return;
    if (zoomOpen()) {
      if (e.key === "Escape") zoomClose();
      else if (e.key === "ArrowRight") zoomShow(zoomAt + 1);
      else if (e.key === "ArrowLeft") zoomShow(zoomAt - 1);
      return;
    }
    if (e.key === "Escape") {
      if (sheetOpen()) setAbout(false);
      else if (state.item) location.hash = "#/" + state.section;
      return;
    }
    if (state.item || sheetOpen()) return;
    var idx = sections.findIndex(function (s) { return s.id === state.section; });
    if (e.key === "ArrowDown" && !narrow.matches) { e.preventDefault(); location.hash = "#/" + sections[(idx + 1) % sections.length].id; }
    else if (e.key === "ArrowUp" && !narrow.matches) { e.preventDefault(); location.hash = "#/" + sections[(idx - 1 + sections.length) % sections.length].id; }
    else if (activeStrip && state.view === "strip" && !narrow.matches) {
      if (e.key === "ArrowRight") { e.preventDefault(); activeStrip.step(1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); activeStrip.step(-1); }
      else if (e.key === "Enter" && t === document.body) { var c = activeStrip.current(); if (c) location.hash = c.getAttribute("href"); }
    }
  });

  document.addEventListener("click", function (e) {
    var el = e.target.closest ? e.target.closest("[data-lang], [data-view], [data-open-about], [data-close-about]") : null;
    if (!el) return;
    if (el.hasAttribute("data-lang")) setLang(el.getAttribute("data-lang"));
    else if (el.hasAttribute("data-view")) setView(el.getAttribute("data-view"), true);
    else if (el.hasAttribute("data-open-about")) setAbout(true);
    else if (el.hasAttribute("data-close-about")) setAbout(false);
  });

  window.addEventListener("hashchange", onRoute);

  /* ---------- 开始 ---------- */

  var savedLang = null, savedView = null;
  try { savedLang = localStorage.getItem(LANG_KEY); savedView = localStorage.getItem(VIEW_KEY); } catch (e) {}
  buildDial();
  buildAbout();
  /* 网址里可以直接指定语言和浏览方式（?lang=zh、?view=grid），方便把某个状态的链接发给别人 */
  var urlLang = (/[?&]lang=(zh|en)\b/.exec(location.search) || [])[1];
  var urlView = (/[?&]view=(grid|strip)\b/.exec(location.search) || [])[1];
  setLang(urlLang || (savedLang === "zh" ? "zh" : "en"));
  setView(urlView || (savedView === "grid" ? "grid" : "strip"), false);
  onRoute();
})();
