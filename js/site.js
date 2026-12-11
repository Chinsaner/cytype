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
    body.classList.toggle("jigu-detail", it.id === "jigu-hanli");   /* 2026-12-11 用户定：集古汉隶整页黑底 */
    body.classList.remove("mode-section");
    detail.hidden = false;
    detail.classList.remove("is-open");
    clearDetail();
    detail.appendChild(buildDetail(sec, it, idx));
    detail.scrollTop = 0;
    if (swarmOn(it)) {   /* 2026-12-11 光标群搭页面，见 swarmBuild */
      swarmStop = swarmBuild(detail);
      galleryCleanups.push(function () { if (swarmStop) swarmStop(); });
    }
    void detail.offsetWidth;
    var show = function () { if (state.item) detail.classList.add("is-open"); };
    requestAnimationFrame(show);
    setTimeout(show, 60);
  }

  function closeDetail() {
    if (detail.hidden) return;
    if (swarmStop) swarmStop();
    body.classList.remove("mode-detail", "futura-detail", "guqin-detail", "yourong-detail", "jingzhe-detail", "shanghai-detail", "jigu-detail");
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

  /* 集古汉隶样张（2026-12-11）：底图上叠三张黑底参考字和三条橘红连线，位置是占底图宽高的百分比。
     往下滚时每一组先从单字那边把连线画出去，参考字再慢慢显出来：参考字的中线从屏幕 90% 高处升到 50% 高处之间从无到有，
     滚回去就收起来；滚到页底时看得见的都显全。?still 和系统“减少动态效果”时直接全显示 */
  function jiguSpecimen(b, swarm) {
    var pos = function (v) { return "left:" + v[0] + "%;top:" + v[1] + "%;width:" + v[2] + "%;height:" + v[3] + "%"; };
    var art = h("div", { class: "jigu-spec-art", style: "--w:" + b.base.size[0] + ";--lead:" + b.lead },
      img(b.base.src, { alt: b.base.alt, size: b.base.size }));
    var pairs = b.refs.map(function (r) {
      var pic = h("span", { class: "jigu-spec-ref", style: pos(r.box) }, img(r.src, { alt: r.alt, size: r.size }));
      var line = h("i", { class: "jigu-spec-line", style: pos(r.line) });
      art.appendChild(pic);
      art.appendChild(line);
      return { pic: pic, line: line };
    });
    function set(p, t) {
      p.line.style.setProperty("--draw", Math.min(1, t / 0.45).toFixed(3));
      p.pic.style.setProperty("--show", Math.max(0, (t - 0.35) / 0.65).toFixed(3));
    }
    var box = h("figure", { class: "jigu-spec" }, art);
    box.swarmGlyphs = b.glyphs;   /* 光标群搭页面时用：每张纸、每个字的位置 */
    box.swarmBlank = b.blank;     /* 没有字的底图（纸、框、格线），字由光标一个个引出来 */
    if (STILL || calmMotion.matches || swarm) {   /* 开着光标群时，参考字和连线由光标来放，这里先全显示 */
      pairs.forEach(function (p) { set(p, 1); });
      return box;
    }
    var frame = 0;
    function update() {
      frame = 0;
      var vh = detail.clientHeight;
      var atEnd = detail.scrollTop + vh >= detail.scrollHeight - 2;
      pairs.forEach(function (p) {
        var r = p.pic.getBoundingClientRect();
        var t = (vh * 0.9 - (r.top + r.height / 2)) / (vh * 0.4);
        if (atEnd && r.top < vh) t = 1;
        set(p, Math.min(1, Math.max(0, t)));
      });
    }
    function queue() { if (!frame) frame = requestAnimationFrame(update); }
    pairs.forEach(function (p) { set(p, 0); });
    detail.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    setTimeout(queue, 0);
    galleryCleanups.push(function () {
      detail.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      cancelAnimationFrame(frame);
    });
    return box;
  }

  /* ---------- 光标群搭页面 ----------
     2026-12-11 用户发来小红书“AI 光标改网页”那条视频（swarm-cursors 浏览器扩展，源头是 Joel Califa 的 Swarm 网站），要这个效果。
     那两个项目都没有开源许可，这里没有抄它们的代码，是照着看到的效果自己写的：
     页面先是空的，一群光标转一圈后散开干活——从标尺上拉出参考线；十字光标拖出标着尺寸的框；
     拉出文字框，一个字一个字打出来（大标题先用小字打，再一级级放大）；第一条信息做好后复制拖到别的位置再改字；
     钢笔点两下画出橘红连线。下面的内容滚到了才搭，没活干的光标会飞走。
     同晚用户又要：顶图和样张里其实都是字，不要整张图一下子显出来，要很多光标把字一个个引出来
     （每个字的位置见 SWARM_HERO_GLYPHS 和样张数据里的 glyphs，是拆图脚本对着 AI 原稿算的）；光标颜色以橘红和蓝为主。
     现在只用在集古汉隶详情页：JIGU_SWARM 改成 false 就关掉（参考字回到原来的随滚动慢慢出现）；
     ?still 和系统“减少动态效果”时不播；中途切换中英文会直接全部显示 */
  var JIGU_SWARM = true;
  var swarmStop = null;
  var SWARM_HERO_GLYPHS = "images/jigu/character-sheet-glyphs.json?v=20261212-fill";   /* 顶图上每个字的位置（杂项/作品集网站_集古首图改色/首图_原稿样式.py 出的） */

  function swarmOn(it) {
    return JIGU_SWARM && !!it && it.id === "jigu-hanli" && !STILL && !calmMotion.matches;
  }

  var SWARM_CURSOR =
    '<svg class="sw-i sw-fly" width="18" height="18" viewBox="0 0 18 18"><path d="M2.5 2.5 15.6 7.9 9.5 9.5 7.9 15.6z"/></svg>' +
    '<svg class="sw-i sw-arrow" width="17" height="22" viewBox="0 0 17 22"><path d="M2 2v15.5l4.1-3.8 2.8 6.4 2.7-1.1-2.7-6.3h5.7z"/></svg>' +
    '<svg class="sw-i sw-cross" width="21" height="21" viewBox="0 0 21 21"><path d="M10.5 2v17M2 10.5h17"/></svg>' +
    '<svg class="sw-i sw-beam" width="13" height="21" viewBox="0 0 13 21"><path d="M3 2.5c2.4 0 3.5.8 3.5 2.6v10.8c0 1.8-1.1 2.6-3.5 2.6M10 2.5c-2.4 0-3.5.8-3.5 2.6M10 18.5c-2.4 0-3.5-.8-3.5-2.6M4.2 10.5h4.6"/></svg>' +
    '<svg class="sw-i sw-pen" width="21" height="21" viewBox="0 0 21 21"><path d="M2.5 18.5 5 10.8 13 2.8l5.2 5.2-8 8z"/><path class="sw-slit" d="m2.5 18.5 5.4-5.4"/></svg>' +
    '<span class="sw-name"></span>';

  function swarmBuild(page) {
    var ABORT = { swarm: "abort" };
    var NAMES = ["侧", "勒", "努", "趯", "策", "掠", "啄", "磔", "蚕头", "燕尾", "波磔", "结字"];   /* 永字八法加隶书的笔画名 */
    /* 颜色以橘红和蓝为主（用户 12-11 夜要的）：橘红一系、蓝一系深浅交替；浅色的名字牌用深色字 */
    var COLORS = ["#f83f0f", "#0d99ff", "#ff7a45", "#1f6fe5", "#d8340b", "#4db8ff", "#ff9a6b", "#0b7fd4", "#ff5a24", "#6ec6ff", "#c42f0a", "#2b8cff"];
    var LIGHT = { "#ff7a45": 1, "#4db8ff": 1, "#ff9a6b": 1, "#6ec6ff": 1 };
    var small = narrow.matches;
    var count = small ? 8 : 12;
    var INTRO = 850;
    var now = performance.now(), introStart = now, raf = 0, lastBusy = now;
    var halt = false, ended = false, gone = false, introDone = false, chromeOn = null, rulerKey = "";
    var jobs = [], tasks = [], cursors = [], guides = [], temps = [], bands = [], undo = [];
    var pending = 0, rcache = null;   /* pending：还在等字的位置数据的几块，等到了才可能收尾 */
    var mouse = null;
    var zhAtStart = root.classList.contains("lang-zh");
    var layer = document.createElement("div");
    layer.className = "sw";
    layer.setAttribute("aria-hidden", "true");
    document.body.appendChild(layer);

    function div(cls, tag) { var n = document.createElement(tag || "div"); n.className = cls; layer.appendChild(n); return n; }
    function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
    function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
    function lin(t) { return t; }
    function pos(n, x, y) { n.style.left = x.toFixed(1) + "px"; n.style.top = y.toFixed(1) + "px"; }
    function size(n, x, y, w, hh) { pos(n, x, y); n.style.width = Math.max(0, w).toFixed(1) + "px"; n.style.height = Math.max(0, hh).toFixed(1) + "px"; }
    function rectOf(n) {   /* 同一帧里同一个元素只量一次（字一多，每帧要量很多回） */
      if (!rcache) return n.getBoundingClientRect();
      var r = rcache.get(n);
      if (!r) { r = n.getBoundingClientRect(); rcache.set(n, r); }
      return r;
    }
    function isDone(t) { return t.done; }
    function byOrder(a, b) { return a.order - b.order; }

    /* 每帧跑的小动画；中途收工（halt）时，干活用的动画抛出 ABORT 停下 */
    function anim(ms, fn, curve, keep) {
      return new Promise(function (res, rej) {
        var t0 = now;
        jobs.push(function () {
          if (halt && !keep) { rej(ABORT); return false; }
          var p = ms > 0 ? clamp((now - t0) / ms, 0, 1) : 1;
          fn((curve || ease)(p));
          if (p >= 1) { res(); return false; }
        });
      });
    }
    function wait(ms) { return anim(ms, function () {}, lin); }

    /* 临时的框、标签、插入点：每帧跟着对应的东西摆位置，收掉时淡出 */
    function temp(cls, upd, tag) {
      var t = { n: div(cls, tag), upd: upd };
      temps.push(t);
      if (upd) upd(t.n);
      return t;
    }
    function drop(t, at_once) {
      if (!t || t.out) return;
      t.out = true;
      var rm = function () { t.n.remove(); var i = temps.indexOf(t); if (i >= 0) temps.splice(i, 1); };
      if (at_once) rm(); else { t.n.classList.add("is-out"); setTimeout(rm, 320); }
    }
    function unband(f) { var i = bands.indexOf(f); if (i >= 0) bands.splice(i, 1); }

    /* ---- 光标 ---- */
    function makeCursor(i) {
      var col = COLORS[i % COLORS.length];
      var n = div("sw-cur is-away");
      n.style.setProperty("--c", col);
      if (LIGHT[col]) n.classList.add("is-light");
      n.innerHTML = SWARM_CURSOR;
      n.querySelector(".sw-name").textContent = NAMES[i % NAMES.length];
      var c = { i: i, n: n, color: col, fly: n.querySelector(".sw-fly"), x: -60, y: -60, px: -60, py: -60, vx: 0, vy: 0, ang: -2.36,
        busy: false, ctl: false, away: true, idle: now, slot: i / count * Math.PI * 2, t: "" };
      c.tool = function (t) { if (c.t !== t) { c.t = t; n.setAttribute("data-tool", t); } };
      c.tool("fly");
      return c;
    }
    function turn(a, b, k) {
      var d = b - a;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      return a + d * k;
    }
    /* 闲着的光标往哪儿靠：开场绕着首图转圈；之后围着鼠标，或者在屏幕右下方盘旋 */
    function home(c) {
      var a, r, cx, cy;
      if (!introDone) {
        a = c.slot + (now - introStart) * 0.0026;
        return [introC[0] + Math.cos(a) * introR, introC[1] + Math.sin(a) * introR];
      }
      var m = mouse && now - mouse.t < 2500 ? mouse : null;
      cx = m ? m.x : innerWidth * (small ? 0.5 : 0.64);
      cy = m ? m.y : innerHeight * 0.72;
      a = c.slot + now * 0.0012 * (c.i % 2 ? 1 : -1);
      r = (m ? 36 : 64) + (c.i % 3) * 14;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.75];
    }
    function steer(c, dt) {
      if (c.away) return;   /* 飞走了的不用管，再派活时从屏幕边上重新进来 */
      if (c.busy || c.ctl) {
        if (dt > 0) { c.vx = (c.x - c.px) / dt; c.vy = (c.y - c.py) / dt; }
      } else {
        var g = home(c);
        var ax = (g[0] - c.x) * 16 - c.vx * 6.5, ay = (g[1] - c.y) * 16 - c.vy * 6.5;
        for (var k = 0; k < cursors.length; k++) {
          var o = cursors[k];
          if (o === c || o.away) continue;
          var dx = c.x - o.x, dy = c.y - o.y, d2 = dx * dx + dy * dy;
          if (d2 > 0.5 && d2 < 1400) { ax += dx / d2 * 2600; ay += dy / d2 * 2600; }
        }
        c.vx += ax * dt; c.vy += ay * dt;
        c.x += c.vx * dt; c.y += c.vy * dt;
      }
      c.px = c.x; c.py = c.y;
      if (c.vx * c.vx + c.vy * c.vy > 600) c.ang = turn(c.ang, Math.atan2(c.vy, c.vx), 0.3);
      c.n.style.transform = "translate3d(" + c.x.toFixed(1) + "px," + c.y.toFixed(1) + "px,0)";
      var flip = c.x > innerWidth - 90;   /* 靠右边时名字标签挪到光标左边，免得被屏幕边切掉 */
      if (flip !== c.flip) { c.flip = flip; c.n.classList.toggle("is-flip", flip); }
      if (c.t === "fly") c.fly.style.transform = "rotate(" + (c.ang * 57.2958 + 135).toFixed(1) + "deg)";
    }
    function edgePoint(p) {
      var w = innerWidth, hh = innerHeight, d = [p[0], w - p[0], p[1], hh - p[1]], m = Math.min.apply(null, d);
      return m === d[0] ? [-40, p[1]] : m === d[1] ? [w + 40, p[1]] : m === d[2] ? [p[0], -40] : [p[0], hh + 40];
    }
    /* 飞到某处（目标每帧重新算，页面滚动时会跟着走），路线带一点弧度 */
    function flyTo(c, to, ms) {
      c.tool("fly");
      var p = to(), x0 = c.x, y0 = c.y, bend = (Math.random() - 0.5) * 0.3;
      return anim(ms || clamp(170 + Math.hypot(p[0] - x0, p[1] - y0) * 0.42, 200, 760), function (e) {
        var q = to(), dx = q[0] - x0, dy = q[1] - y0, s = Math.sin(Math.PI * e) * bend;
        c.x = x0 + dx * e - dy * s;
        c.y = y0 + dy * e + dx * s;
      });
    }
    function flyAway(c) {
      c.ctl = true;
      c.tool("fly");
      var e = edgePoint([c.x, c.y]), x0 = c.x, y0 = c.y;
      anim(clamp(Math.hypot(e[0] - x0, e[1] - y0) * 0.9 + 200, 300, 900), function (k) {
        c.x = x0 + (e[0] - x0) * k;
        c.y = y0 + (e[1] - y0) * k;
      }, function (t) { return t * t; }, true).then(function () {
        c.away = true;
        c.ctl = false;
        c.n.classList.add("is-away");
      });
    }

    /* ---- 活儿：按从上到下的顺序，滚到了（进入屏幕下方 88% 以内）而且前置的活干完了才开始 ---- */
    function task(order, run, o) {
      o = o || {};
      var t = { order: order, run: run, deps: (o.deps || []).filter(Boolean), soft: !!o.soft, need: o.need || 1, min: o.min || o.need || 1,
        finish: o.finish || function () {}, started: false, done: false, hand: false, open: false };
      t.top = o.top || (o.el ? function () { return rectOf(o.el).top; } : function () { return 0; });
      t.point = o.point || (o.el ? function () { var r = rectOf(o.el); return [r.left, r.top]; } : null);
      tasks.push(t);
      return t;
    }
    /* 离这件活最近的几个闲着的光标（飞走了的排在最后） */
    function pick(t, n) {
      var p = t.point ? t.point() : null;
      return cursors.filter(function (c) { return !c.busy && !c.ctl; }).map(function (c) {
        return { c: c, d: (p ? Math.hypot(c.x - p[0], c.y - p[1]) : 0) + (c.away ? 5000 : 0) };
      }).sort(function (x, y) { return x.d - y.d; }).slice(0, n).map(function (x) { return x.c; });
    }
    function launch(t, cs) {
      t.started = true;
      cs.forEach(function (c) {
        c.busy = true;
        c.n.classList.add("is-busy");
        if (c.away) {   /* 从离活最近的屏幕边上飞进来 */
          var e = edgePoint(t.point ? t.point() : [innerWidth / 2, innerHeight / 2]);
          c.x = c.px = e[0] + (Math.random() - 0.5) * 40;
          c.y = c.py = e[1] + (Math.random() - 0.5) * 40;
          c.away = false;
          c.n.classList.remove("is-away");
        }
      });
      t.run(cs[0], cs).then(null, function (err) { if (err !== ABORT) console.error(err); }).then(function () {
        if (!t.done) { t.done = true; t.finish(); }
        cs.forEach(function (c) {
          c.busy = false;
          c.idle = now;
          c.n.classList.remove("is-busy");
          c.tool("fly");
        });
      });
    }
    function schedule() {
      if (!introDone || halt) return;
      var vh = innerHeight, ready = [];
      for (var i = 0; i < tasks.length; i++) {
        var t = tasks[i];
        if (t.started) continue;
        if (!t.open) t.open = t.top() < vh * 0.88;
        if (t.open && t.deps.every(function (d) { return d.done || (t.soft && d.hand); })) ready.push(t);   /* soft：前一件活交接了（hand）就能开始 */
      }
      ready.sort(byOrder);
      for (var j = 0; j < ready.length; j++) {
        var cs = pick(ready[j], ready[j].need);
        if (cs.length < ready[j].min) break;   /* 光标不够就先等着，免得后面的活把光标都占了 */
        launch(ready[j], cs);
      }
      if (!ended && !pending && tasks.every(isDone)) finale();
    }

    /* ---- 标尺和参考线（窄屏不放标尺） ---- */
    var titleEl = page.querySelector(".d-title"), heroImg = page.querySelector(".d-hero img"), metaEl = page.querySelector(".d-head .d-meta");
    function originX() { return rectOf(titleEl || page).left; }
    function originY() { return rectOf(page.firstElementChild || page).top; }
    var rulerX = null, rulerY = null, ctxX = null, ctxY = null;
    if (!small) {
      rulerX = div("sw-ruler sw-ruler-x");
      rulerY = div("sw-ruler sw-ruler-y");
      ctxX = rulerX.appendChild(document.createElement("canvas")).getContext("2d");
      ctxY = rulerY.appendChild(document.createElement("canvas")).getContext("2d");
    }
    function rulerLeft() { return Math.round(originX() - 30); }
    function setChrome(on) {
      if (on === chromeOn) return;
      chromeOn = on;
      if (rulerX) { rulerX.classList.toggle("is-on", on); rulerY.classList.toggle("is-on", on); }
      guides.forEach(function (g) { g.n.classList.toggle("is-on", on && g.placed); });
    }
    function sizeCanvas(cv, w, hh, dpr) {
      var a = Math.round(w * dpr), b = Math.round(hh * dpr);
      if (cv.width !== a) cv.width = a;
      if (cv.height !== b) cv.height = b;
      cv.style.width = w + "px";
      cv.style.height = hh + "px";
    }
    function ticks(ctx, len, thick, o, vertical) {
      ctx.strokeStyle = "#3d3d3d";
      ctx.fillStyle = "#7a7a7a";
      ctx.lineWidth = 1;
      ctx.font = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.beginPath();
      var v, q;
      for (v = Math.ceil(-o / 10) * 10; o + v <= len; v += 10) {
        q = Math.round(o + v) + 0.5;
        var l = v % 100 === 0 ? 8 : v % 50 === 0 ? 5 : 3;
        if (vertical) { ctx.moveTo(thick, q); ctx.lineTo(thick - l, q); }
        else { ctx.moveTo(q, thick); ctx.lineTo(q, thick - l); }
      }
      ctx.stroke();
      for (v = Math.ceil(-o / 100) * 100; o + v <= len; v += 100) {
        q = Math.round(o + v);
        if (vertical) {
          var tw = ctx.measureText(String(v)).width;
          ctx.save();
          ctx.translate(11, q + 3 + tw);
          ctx.rotate(-Math.PI / 2);
          ctx.fillText(String(v), 0, 0);
          ctx.restore();
        } else ctx.fillText(String(v), q + 3, 9);
      }
    }
    function drawRulers() {
      if (!rulerX) return;
      var ox = originX(), oy = originY(), w = innerWidth, hh = innerHeight, left = rulerLeft(), H = 18;
      var key = [ox, oy, w, hh].map(Math.round).join() + "|" + bands.length + (bands.length ? now : "");
      if (key === rulerKey) return;
      rulerKey = key;
      var dpr = Math.min(2, window.devicePixelRatio || 1), W = w - left;
      rulerX.style.left = left + "px";
      sizeCanvas(ctxX.canvas, W, H, dpr);
      ctxX.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctxX.clearRect(0, 0, W, H);
      ctxX.fillStyle = "rgba(13,153,255,.22)";
      bands.forEach(function (b) { var r = b(); ctxX.fillRect(r.left - left, 0, r.width, H); });
      ticks(ctxX, W, H, ox - left, false);
      rulerY.style.left = left + "px";
      rulerY.style.top = H + "px";
      sizeCanvas(ctxY.canvas, H, hh - H, dpr);
      ctxY.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctxY.clearRect(0, 0, H, hh - H);
      ctxY.fillStyle = "rgba(13,153,255,.22)";
      bands.forEach(function (b) { var r = b(); ctxY.fillRect(0, r.top - H, H, r.height); });
      ticks(ctxY, hh - H, H, oy - H, true);
    }
    /* 从竖尺上拉一条参考线到某条边上，标签显示离内容左边多少像素 */
    function guideTask(order, getX) {
      var g = { n: div("sw-guide"), placed: false, x: -10, get: null };
      guides.push(g);
      var startX = function () { return rulerX ? originX() - 21 : 4; };
      return task(order, async function (c) {
        var y = innerHeight * (0.3 + Math.random() * 0.4);
        await flyTo(c, function () { return [startX(), y]; });
        c.tool("arrow");
        await wait(90);
        g.placed = true;
        g.x = c.x;
        g.n.classList.toggle("is-on", !!chromeOn);
        var tag = temp("sw-tag is-red");
        var x0 = c.x;
        await anim(clamp(Math.abs(getX() - x0) * 0.45 + 280, 330, 700), function (e) {
          var x = x0 + (getX() - x0) * e;
          c.x = x;
          g.x = x;
          tag.n.textContent = Math.round(x - originX());
          var tw = tag.n.offsetWidth;
          pos(tag.n, x + 9 + tw > innerWidth - 6 ? x - 9 - tw : x + 9, y - 26);   /* 靠右边时标签放到线的左边 */
        });
        g.get = getX;
        await wait(140);
        drop(tag);
      }, { top: function () { return 0; }, point: function () { return [startX(), innerHeight / 2]; } });
    }

    /* ---- 打字：把元素里看得见的字先清空（保留原来的高度，免得下面的内容跳），再一个个放回去 ---- */
    function typer(node, opts) {
      var list = [], walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), n;
      while ((n = walk.nextNode())) {
        var p = n.parentElement;
        if (!n.data || !p || !p.getClientRects().length) continue;   /* 另一种语言的字是藏着的，不用打 */
        list.push({ n: n, s: Array.from(n.data), orig: n.data });
      }
      if (!list.length) return null;
      var total = list.reduce(function (a, x) { return a + x.s.length; }, 0);
      var text = list.map(function (x) { return x.orig; }).join("");
      var keepH = node.style.minHeight, keepSize = node.style.fontSize;
      var finalSize = parseFloat(getComputedStyle(node).fontSize) || 16;
      node.style.minHeight = rectOf(node).height + "px";
      if (opts && opts.start) node.style.fontSize = opts.start + "px";
      list.forEach(function (x) { x.n.data = ""; });
      var shown = 0, rg = document.createRange();
      return {
        total: total, text: text, finalSize: finalSize,
        show: function (k) {
          k = clamp(Math.round(k), 0, total);
          if (k === shown) return;
          shown = k;
          list.forEach(function (x) { var m = Math.min(x.s.length, k); x.n.data = x.s.slice(0, m).join(""); k -= m; });
        },
        caret: function () {
          for (var i = list.length - 1; i >= 0; i--) {
            var x = list[i];
            if (!x.n.data.length) continue;
            rg.setStart(x.n, x.n.data.length - 1);
            rg.setEnd(x.n, x.n.data.length);
            var rs = rg.getClientRects(), q = rs[rs.length - 1];
            if (q && q.height) return { x: q.right, y: q.top, h: q.height };
          }
          var r = rectOf(node), fs = parseFloat(getComputedStyle(node).fontSize) || 16;
          return { x: r.left, y: r.top, h: fs * 1.25 };
        },
        done: function () {
          list.forEach(function (x) { x.n.data = x.orig; });
          node.style.minHeight = keepH;
          node.style.fontSize = keepSize;
        }
      };
    }
    function typeOut(c, T, per, max) {
      var caret = temp("sw-caret", function (n) { var q = T.caret(); size(n, q.x, q.y, 2, q.h); });
      caret.n.style.background = c.color;
      c.tool("beam");
      var cjk = /[㐀-鿿＀-￯]/.test(T.text);
      return anim(clamp(T.total * (cjk ? per[0] : per[1]), 140, max), function (e) {
        T.show(T.total * e);
        var q = T.caret();
        c.x = q.x + 7;
        c.y = q.y + q.h * 0.55;
      }, lin).then(function () { drop(caret, true); }, function (err) { drop(caret, true); throw err; });
    }
    function typeTask(order, node, opts) {
      opts = opts || {};
      var T = typer(node, opts);
      if (!T) return null;
      var R = function () { return rectOf(node); };
      return task(order, async function (c) {
        await flyTo(c, function () { var r = R(); return [r.left, r.top]; });
        c.tool("beam");
        var f = 0;
        var frame = temp("sw-box is-text", function (n) { var r = R(); size(n, r.left, r.top, r.width * f, r.height * f); });
        bands.push(R);
        try {
          await anim(clamp(R().width * 0.3 + 120, 180, 380), function (e) {
            f = e;
            var r = R();
            c.x = r.left + r.width * e;
            c.y = r.top + r.height * e;
          });
        } finally { unband(R); }
        await typeOut(c, T, [32, 14], opts.max || 1600);
        if (opts.start) {   /* 大标题：先用小字打，再一级级放大到原来的字号 */
          var a = opts.start, b = T.finalSize;
          var tag = temp("sw-tag is-blue", function (n) { var q = T.caret(); pos(n, q.x + 16, q.y + q.h / 2 - 9); });   /* 字号标签跟在最后一个字后面 */
          for (var s = 1; s <= 5; s++) {
            var v = a + (b - a) * s / 5;
            node.style.fontSize = v.toFixed(2) + "px";
            tag.n.textContent = Math.round(v) + " px";
            var q = T.caret();
            c.x = q.x + 7;
            c.y = q.y + q.h * 0.55;
            await wait(90);
          }
          drop(tag);
        }
        drop(frame);
      }, { el: node, finish: function () { T.done(); } });
    }

    /* ---- 框和图：十字光标从左上拖到右下，框下面标着宽 × 高；松手后图从上往下显出来 ---- */
    async function drawRect(c, R) {
      await flyTo(c, function () { var r = R(); return [r.left, r.top]; });
      c.tool("cross");
      await wait(60);
      var k = 0, full = false;
      var span = function (r) { return Math.min(r.height, Math.max(48, innerHeight - 14 - r.top)); };   /* 太高的框，光标拖到屏幕底边为止 */
      var frame = temp("sw-box is-fill", function (n) {
        var r = R();
        size(n, r.left, r.top, r.width * (full ? 1 : k), full ? r.height : span(r) * k);
      });
      var tag = temp("sw-tag is-blue is-mid", function (n) {
        var r = R(), w = r.width * (full ? 1 : k), hh = full ? r.height : span(r) * k;
        n.textContent = Math.round(w) + " × " + Math.round(hh);
        pos(n, r.left + w / 2, Math.min(r.top + hh + 8, innerHeight - 24));
      });
      bands.push(R);
      try {
        var r0 = R();
        await anim(clamp(280 + Math.hypot(r0.width, span(r0)) * 0.3, 360, 820), function (e) {
          k = e;
          var r = R();
          c.x = r.left + r.width * e;
          c.y = r.top + span(r) * e;
        });
        full = true;
        await wait(90);
      } catch (err) { drop(frame); drop(tag); throw err; } finally { unband(R); }
      return [frame, tag];
    }
    function ready(im) {
      if (im.complete && im.naturalWidth) return Promise.resolve();
      return Promise.race([
        new Promise(function (res) { im.addEventListener("load", res, { once: true }); im.addEventListener("error", res, { once: true }); }),
        wait(2500).then(null, function () {})
      ]);
    }
    function sweep(im, ms) {
      return anim(ms, function (e) { im.style.clipPath = e >= 1 ? "" : "inset(0 0 " + ((1 - e) * 100).toFixed(2) + "% 0)"; }, easeOut);
    }
    function mediaTask(order, holder, im, deps) {
      if (!im) return null;
      var R = function () { return rectOf(holder); };
      im.style.clipPath = "inset(0 0 100% 0)";
      return task(order, async function (c) {
        var marks = await drawRect(c, R);
        await ready(im);
        marks.forEach(function (m) { drop(m); });
        await sweep(im, 560);
      }, { el: holder, deps: deps, finish: function () { im.style.clipPath = ""; } });
    }

    /* ---- 图上的字一个个引出来（用户 12-11 夜要的：图里其实是字，要很多光标把字引出来，别整张图一下子出来）。
       字的位置是原图像素 [x, y, 宽, 高]（拆图脚本对着 AI 原稿算的），图上面叠一层放字（putGlyph）；
       一串字由一个光标顺着打（横排往右、竖排往下），光标走过哪里字就露到哪里，外面闪一下这个光标颜色的框；
       大字由两到四个光标抓住中间往四角拉开 ---- */
    function getJSON(url) {
      if (!url || !window.fetch) return Promise.resolve(null);
      return Promise.race([
        fetch(url).then(function (r) { return r.ok ? r.json() : null; }),
        new Promise(function (res) { setTimeout(res, 4000, null); })
      ]).then(null, function () { return null; });
    }
    function glyphLayer(host, before) {
      var lay = document.createElement("div");
      lay.className = "sw-glyphs";
      host.insertBefore(lay, before || null);
      undo.push(function () { lay.remove(); });
      return lay;
    }
    /* 一个字：字那一层里放一张和整张图一样大、位置也一样的图，用 clip-path 只露出这个字（或它已经打出来的那一截）。
       这样画出来和原图一个像素都不差（试过切小块背景图、或者小框里套整张图，浏览器画出来都和原图差半个像素，换回原图时字会跳） */
    function putGlyph(o) {
      var m = document.createElement("i");
      m.className = "sw-gi";
      m.style.backgroundImage = 'url("' + o.src + '")';
      m.style.clipPath = "inset(50%)";
      o.lay.appendChild(m);
      return m;
    }
    function showPart(o, m, x, y, w, h) {   /* 露出原图像素 [x, y, 宽, 高] 这一块；四边各多留约一个屏幕像素，字边上的浅色也露全（贴着图边的字可以伸出图外，负数） */
      var W = o.W, H = o.H, e = W / Math.max(1, rectOf(o.lay).width);
      var pc = function (v, t) { return (v / t * 100).toFixed(4) + "%"; };
      m.style.clipPath = w <= 0 || h <= 0 ? "inset(50%)"
        : "inset(" + [pc(y - e, H), pc(W - x - w - e, W), pc(H - y - h - e, H), pc(x - e, W)].join(" ") + ")";
    }
    function flashBox(o, g, color) {   /* 字出来时外面闪一下打字那个光标颜色的框，闪完就拿掉 */
      var b = document.createElement("span");
      var pc = function (v, t) { return (v / t * 100).toFixed(4) + "%"; };
      b.className = "sw-gb";
      b.style.left = pc(g[0], o.W);
      b.style.top = pc(g[1], o.H);
      b.style.width = pc(g[2], o.W);
      b.style.height = pc(g[3], o.H);
      b.style.setProperty("--c", color);
      b.addEventListener("animationend", function () { b.remove(); });
      o.lay.appendChild(b);
    }
    function gRect(o, g) {
      var r = rectOf(o.im), sx = r.width / o.W, sy = r.height / o.H;
      return { left: r.left + g[0] * sx, top: r.top + g[1] * sy, width: g[2] * sx, height: g[3] * sy };
    }
    /* 一串字：光标飞到第一个字前面，换成文字光标，一个字一个字往后走，光标走过的地方字就露出来 */
    function runTask(order, run, o) {
      var vertical = run.length > 1 && Math.abs(run[1][1] - run[0][1]) > Math.abs(run[1][0] - run[0][0]);
      var next = 0, cur = null;
      var R = function (g) { return gRect(o, g); };
      var whole = function (m, g) { showPart(o, m, g[0], g[1], g[2], g[3]); };
      return task(order, async function (c) {
        await flyTo(c, function () { var r = R(run[0]); return vertical ? [r.left + r.width / 2, r.top - 3] : [r.left - 3, r.top + r.height * 0.55]; });
        await ready(o.im);
        c.tool(vertical ? "vbeam" : "beam");
        while (next < run.length) {
          var g = run[next++], r0 = R(g), x0 = c.x, y0 = c.y, m = putGlyph(o);
          cur = [m, g];
          flashBox(o, g, c.color);
          await anim(clamp(22 + (vertical ? r0.height : r0.width) * 0.8, 34, 110), function (e) {
            var r = R(g);
            var tx = vertical ? r.left + r.width / 2 : r.left + r.width + 3, ty = vertical ? r.top + r.height + 3 : r.top + r.height * 0.55;
            c.x = x0 + (tx - x0) * e;
            c.y = y0 + (ty - y0) * e;
            var f = clamp(vertical ? (c.y - r.top) / r.height : (c.x - r.left) / r.width, 0, 1);
            showPart(o, m, g[0], g[1], vertical ? g[2] : g[2] * f, vertical ? g[3] * f : g[3]);
          }, lin);
          whole(m, g);
          cur = null;
        }
      }, { deps: o.deps, top: function () { return R(run[0]).top; }, point: function () { var r = R(run[0]); return [r.left, r.top]; },
        finish: function () {   /* 中途收工时剩下的字直接放上去 */
          if (cur) whole(cur[0], cur[1]);
          while (next < run.length) whole(putGlyph(o), run[next++]);
          if (o.done) o.done();
        } });
    }
    /* 大字：几个光标先聚到字的中间，再抓着四个角往外拉，字从中间往四周露出来，框下面标着宽 × 高 */
    function bigTask(order, g, o) {
      var el = null, k = 0.06;
      var R = function () { return gRect(o, g); };
      var grow = function () { showPart(o, el, g[0] + g[2] * (1 - k) / 2, g[1] + g[3] * (1 - k) / 2, g[2] * k, g[3] * k); };
      return task(order, async function (c, cs) {
        var spots = cs.length >= 4 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : cs.length === 3 ? [[0, 0], [1, 0], [0.5, 1]] : [[0, 0], [1, 1]];
        await Promise.all(cs.map(function (cc, j) {
          return flyTo(cc, function () { var r = R(); return [r.left + r.width * (0.5 + (spots[j][0] - 0.5) * 0.12), r.top + r.height * (0.5 + (spots[j][1] - 0.5) * 0.12)]; });
        }));
        await ready(o.im);
        cs.forEach(function (cc) { cc.tool("arrow"); });
        el = putGlyph(o);
        grow();
        var box = temp("sw-box", function (n) { var r = R(); size(n, r.left + r.width * (0.5 - k / 2), r.top + r.height * (0.5 - k / 2), r.width * k, r.height * k); });
        var tag = temp("sw-tag is-blue is-mid", function (n) {
          var r = R();
          n.textContent = Math.round(r.width * k) + " × " + Math.round(r.height * k);
          pos(n, r.left + r.width / 2, r.top + r.height * (0.5 + k / 2) + 8);
        });
        var handles = [0, 1, 2, 3].map(function (j) {
          var q = [[0, 0], [1, 0], [1, 1], [0, 1]][j];
          return temp("sw-anchor", function (n) { var r = R(); pos(n, r.left + r.width * (0.5 + (q[0] - 0.5) * k), r.top + r.height * (0.5 + (q[1] - 0.5) * k)); });
        });
        try {
          await wait(90);
          await anim(clamp(R().width * 0.9 + 320, 560, 950), function (e) {
            k = 0.06 + 0.94 * e;
            var r = R();
            grow();
            cs.forEach(function (cc, j) {
              cc.x = r.left + r.width * (0.5 + (spots[j][0] - 0.5) * k);
              cc.y = r.top + r.height * (0.5 + (spots[j][1] - 0.5) * k);
            });
          });
          await wait(140);
        } finally { drop(box); drop(tag); handles.forEach(function (hd) { drop(hd); }); }
      }, { need: 4, min: 2, deps: o.deps, top: function () { return R().top; }, point: function () { var r = R(); return [r.left + r.width / 2, r.top + r.height / 2]; },
        finish: function () {
          if (!el) el = putGlyph(o);
          k = 1;
          grow();
          if (o.done) o.done();
        } });
    }

    /* ---- 复制：选中第一条信息，按住拖出一份到别的位置（红线标出间距），放下后把字改成这一条的 ---- */
    function dupTask(order, master, target, dep) {
      var T = typer(target);
      if (!T) return null;
      var M = function () { return rectOf(master); }, G = function () { return rectOf(target); };
      return task(order, async function (c) {
        await flyTo(c, function () { var r = M(); return [r.left + r.width * 0.3, r.top + r.height * 0.45]; });
        c.tool("arrow");
        var sel = temp("sw-box is-sel", function (n) { var r = M(); size(n, r.left, r.top, r.width, r.height); });
        var k = 0, ghost = null, meas = null, mtag = null;
        try {
          await wait(150);
          ghost = temp("d-meta sw-ghost", function (n) {
            var a = M(), b = G();
            size(n, a.left + (b.left - a.left) * k, a.top + (b.top - a.top) * k, a.width, a.height);
          }, "dl");
          ghost.n.appendChild(master.cloneNode(true));
          meas = temp("sw-meas");
          mtag = temp("sw-tag is-red is-mid");
          var a0 = M(), b0 = G(), across = Math.abs(b0.left - a0.left) >= Math.abs(b0.top - a0.top);
          await anim(clamp(Math.hypot(b0.left - a0.left, b0.top - a0.top) * 0.55 + 260, 320, 640), function (e) {
            k = e;
            var a = M(), b = G(), gx = a.left + (b.left - a.left) * e, gy = a.top + (b.top - a.top) * e;
            c.x = gx + a.width * 0.3;
            c.y = gy + a.height * 0.45;
            var gap;
            if (across) {
              var x1 = a.right, x2 = gx, my = a.top + a.height / 2;
              gap = x2 - x1;
              size(meas.n, x1, my, gap, 1);
              pos(mtag.n, (x1 + x2) / 2, my - 24);
            } else {
              var y1 = a.bottom, y2 = gy, mx = a.left + Math.min(a.width, 60) / 2;
              gap = y2 - y1;
              size(meas.n, mx, y1, 1, gap);
              pos(mtag.n, mx + 24, (y1 + y2) / 2 - 9);
            }
            mtag.n.textContent = Math.round(gap);
            meas.n.style.opacity = mtag.n.style.opacity = gap > 2 ? "" : "0";   /* 复制品还压在原件上时不标间距 */
          });
          ghost.n.classList.add("is-picked");
          await wait(160);
        } finally { drop(ghost, true); drop(sel); drop(meas); drop(mtag); }
        await typeOut(c, T, [20, 9], 700);
      }, { el: target, deps: [dep], finish: function () { T.done(); } });
    }

    /* ---- 钢笔：在起点点一下，拖着线走到终点再点一下 ---- */
    function lineTask(order, ln, deps) {
      var art = ln.offsetParent || ln.parentNode;
      function A() { var r = rectOf(art); return [r.left + ln.offsetLeft, r.top + ln.offsetTop + ln.offsetHeight / 2]; }
      ln.style.transition = "none";
      ln.style.setProperty("--draw", "0");
      return task(order, async function (c) {
        await flyTo(c, A);
        c.tool("pen");
        var a1 = temp("sw-anchor", function (n) { var p = A(); pos(n, p[0], p[1]); }), a2 = null;
        try {
          await wait(90);
          await anim(clamp(ln.offsetWidth * 0.8 + 220, 340, 760), function (e) {
            var p = A();
            c.x = p[0] + ln.offsetWidth * e;
            c.y = p[1];
            ln.style.setProperty("--draw", e.toFixed(4));
          });
          a2 = temp("sw-anchor", function (n) { var p = A(); pos(n, p[0] + ln.offsetWidth, p[1]); });
          await wait(110);
        } finally { drop(a1); drop(a2); }
      }, { deps: deps, soft: true, top: function () { return A()[1]; }, point: A, finish: function () { ln.style.removeProperty("--draw"); ln.style.transition = ""; } });
    }

    /* ---- 样张：一张纸一张纸地拖出框、显出纸（先显没有字的底图），纸上的字再由光标一串串打出来，大字由几个光标从中间往四角拉开；
       纸有叠压，显出的范围是每张纸露在外面的部分。一张纸的字都出来以后，那块换成原图；大字出来后画连线、再放参考字 ---- */
    function specTasks(spec) {
      var base = spec.querySelector(".jigu-spec-art > img");
      if (!base) return;
      var art = base.parentNode, keepLoading = base.getAttribute("loading");
      base.style.clipPath = "inset(0 0 100% 0)";
      base.setAttribute("loading", "eager");   /* 样张原图是“滚到了才载入”的，被裁到看不见时浏览器不去载，光标就干等；字要从它上面切，现在就载 */
      undo.push(function () { base.style.clipPath = ""; base.style.position = ""; if (keepLoading) base.setAttribute("loading", keepLoading); });
      pending++;
      getJSON(spec.swarmGlyphs).then(function (d) {
        pending--;
        if (gone) return;
        var hostOf;
        if (d && d.sheets && d.sheets.length && spec.swarmBlank) hostOf = sheetTasks(d);
        else {   /* 没拿到字的位置：退回整张样张从上往下显出来 */
          var whole = mediaTask(100, base, base);
          hostOf = function () { return [whole]; };
        }
        var refs = spec.querySelectorAll(".jigu-spec-ref");
        Array.prototype.forEach.call(spec.querySelectorAll(".jigu-spec-line"), function (ln, k) {
          var lt = lineTask(200 + k, ln, hostOf(parseFloat(ln.style.left) || 0, parseFloat(ln.style.top) || 0));
          if (refs[k]) mediaTask(300 + k, refs[k], refs[k].querySelector("img"), [lt]);
        });
      });

      function sheetTasks(d) {
        var W = d.size[0], H = d.size[1];
        var o = { im: base, W: W, H: H, src: base.currentSrc || base.src };
        var pre = new Image();
        pre.src = spec.swarmBlank;
        var blank = document.createElement("div");   /* 没有字的底图；用 div 背景，不算进点开放大的那组图里 */
        blank.className = "sw-blank";
        blank.style.backgroundImage = 'url("' + spec.swarmBlank + '")';
        blank.style.clipPath = "inset(0 0 100% 0)";
        art.insertBefore(blank, base);
        base.style.position = "relative";   /* 原图压在无字底图上面，只露出已经搭好的纸 */
        o.lay = glyphLayer(art, base.nextSibling);
        undo.push(function () { blank.remove(); });
        var qs = d.sheets.map(function (s) { return { s: s, p: 0, full: false }; });
        var lastA = null, lastB = null;
        function clips() {
          var w = base.offsetWidth, hh = base.offsetHeight, sx = w / W, sy = hh / H, pa = "", pb = "", all = true;
          qs.forEach(function (q) {
            var cut = q.s.r[1] + q.s.r[3] * q.p;
            q.s.vis.forEach(function (v) {
              var head = "M" + (v[0] * sx).toFixed(1) + " " + (v[1] * sy).toFixed(1) + "h" + (v[2] * sx).toFixed(1) + "v";
              var tail = "h" + (-v[2] * sx).toFixed(1) + "z", y2 = Math.min(v[1] + v[3], cut);
              if (q.p > 0 && y2 > v[1]) pa += head + ((y2 - v[1]) * sy).toFixed(1) + tail;
              if (q.full) pb += head + (v[3] * sy).toFixed(1) + tail;
            });
            if (!q.full) all = false;
          });
          var a = pa ? 'path("' + pa + '")' : "inset(0 0 100% 0)";
          var b = all ? "" : pb ? 'path("' + pb + '")' : "inset(0 0 100% 0)";
          if (a !== lastA) { blank.style.clipPath = a; lastA = a; }
          if (b !== lastB) { base.style.clipPath = b; lastB = b; }
          return b !== "";
        }
        clips();
        jobs.push(function () { if (gone || !clips()) return false; });
        var sheetT = qs.map(function (q, k) {
          var R = function () { return gRect(o, q.s.r); };
          var n = q.s.runs.length + q.s.big.length, me = null;
          me = task(100 + k, async function (c) {
            var marks = await drawRect(c, R);
            await ready(pre);
            q.p = 0.001;
            me.hand = true;
            marks.forEach(function (m) { drop(m); });
            await anim(480, function (e) { q.p = Math.max(0.001, e); }, easeOut);
          }, { top: function () { return R().top; }, point: function () { var r = R(); return [r.left, r.top]; },
            finish: function () { q.p = 1; if (!n) q.full = true; } });
          var oo = Object.assign({}, o, { deps: [me], done: function () { if (--n <= 0) setTimeout(function () { q.full = true; }, 450); } });
          me.bigs = q.s.big.map(function (g, j) { return bigTask(100 + k + 0.1 + j / 1000, g, oo); });
          q.s.runs.forEach(function (run, j) { runTask(100 + k + 0.2 + j / 1000, run, oo); });
          return me;
        });
        return function (x, y) {   /* 连线从哪张纸上的字画出去：那张纸的大字出来以后再画（没有大字就等纸显出来） */
          var X = x / 100 * W, Y = y / 100 * H, hit = -1;
          qs.forEach(function (q, j) { q.s.vis.forEach(function (v) { if (X >= v[0] && X <= v[0] + v[2] && Y >= v[1] && Y <= v[1] + v[3]) hit = j; }); });
          if (hit < 0) return [];
          return sheetT[hit].bigs.length ? sheetT[hit].bigs : [sheetT[hit]];
        };
      }
    }

    /* ---- 顶图：先拖出框，再由很多光标把图上的小字一行行打出来，大「汉」由几个光标从中间往四角拉开；字全出来后换回原图 ---- */
    function heroTasks() {
      var fig = heroImg.parentNode, keepPos = fig.style.position, marks = null, closed = false, lay = null;
      var R = function () { return rectOf(heroImg); };
      var data = getJSON(SWARM_HERO_GLYPHS);
      heroImg.style.clipPath = "inset(0 0 100% 0)";
      undo.push(function () { closed = true; heroImg.style.clipPath = ""; fig.style.position = keepPos; });
      pending++;
      var frameT = task(10, async function (c) {
        marks = await drawRect(c, R);
        drop(marks[1]);   /* 尺寸标签收掉，框留着，等字都出来再收 */
        if (!(await data)) {   /* 没拿到字的位置：退回整张图从上往下显出来 */
          drop(marks[0]);
          await ready(heroImg);
          await sweep(heroImg, 560);
        }
      }, { el: heroImg });
      function close() {
        if (closed) return;
        closed = true;
        heroImg.style.clipPath = "";
        if (lay) lay.remove();
        fig.style.position = keepPos;
        if (marks) drop(marks[0]);
      }
      data.then(function (d) {
        pending--;
        if (gone) return;
        if (!d || !d.runs) { frameT.finish = close; return; }
        fig.style.position = "relative";
        lay = glyphLayer(fig);
        var last = "";
        var place = function () {   /* 图不一定占满整个 figure，字那一层跟着图的位置和大小走（按小数像素对齐，换回原图时字不跳） */
          var fr = rectOf(fig), ir = rectOf(heroImg);   /* 这几个数本来就是 1/64 像素的整倍数，原样写回去，和图的位置分毫不差 */
          var k = [ir.left - fr.left - fig.clientLeft, ir.top - fr.top - fig.clientTop, ir.width, ir.height];
          if (k.join() === last) return;
          last = k.join();
          lay.style.left = k[0] + "px";
          lay.style.top = k[1] + "px";
          lay.style.width = k[2] + "px";
          lay.style.height = k[3] + "px";
        };
        place();
        jobs.push(function () { if (closed || gone) return false; place(); });
        var n = d.runs.length + d.big.length;
        var o = { im: heroImg, W: d.size[0], H: d.size[1], src: heroImg.currentSrc || heroImg.src, lay: lay, deps: [frameT],
          done: function () { if (--n <= 0) setTimeout(close, 450); } };
        d.big.forEach(function (g, k) { bigTask(10.5 + k / 1000, g, o); });
        d.runs.forEach(function (run, k) { runTask(11 + k / 1000, run, o); });
      });
    }

    /* ---- 排活 ---- */
    guideTask(1, originX);
    if (!small && metaEl && rectOf(metaEl).left > originX() + 120) guideTask(2, function () { return rectOf(metaEl).left; });
    if (!small && heroImg) guideTask(3, function () { return rectOf(heroImg).right; });
    if (heroImg) heroTasks();
    var kicker = page.querySelector(".d-head .d-kicker");
    if (kicker) typeTask(20, kicker);
    if (titleEl) typeTask(21, titleEl, { start: 18 });
    Array.prototype.forEach.call(page.querySelectorAll(".d-head .d-lead > p, .d-head .d-lead li"), function (p, k) { typeTask(22 + k, p); });
    /* 信息栏：第一条打字，其余的从离它最近、已经做好的那一条复制过去（先往右、往下各复制一份，再接着往下），免得几份叠在一起 */
    var items = page.querySelectorAll(".d-head .d-meta > div"), made = [];
    Array.prototype.forEach.call(items, function (el, k) {
      var r = rectOf(el), src = -1, best = Infinity;
      for (var j = 0; j < k; j++) {
        if (!made[j]) continue;
        var q = rectOf(items[j]), d = Math.hypot(r.left - q.left, r.top - q.top);
        if (d < best) { best = d; src = j; }
      }
      made[k] = src >= 0 ? dupTask(40 + k, items[src], el, made[src]) : typeTask(40 + k, el);
    });
    var spec = page.querySelector(".jigu-spec");
    if (spec) specTasks(spec);
    Array.prototype.forEach.call(page.querySelectorAll(".d-pager a"), function (a, k) { typeTask(500 + k, a, { max: 600 }); });

    /* ---- 开场：光标在首图中间绕圈，然后散开 ---- */
    var hr = rectOf(heroImg || page);
    var introC = [hr.left + Math.min(hr.width, innerWidth - hr.left) / 2, clamp(hr.top + hr.height / 2, 120, innerHeight * 0.55)];
    var introR = small ? 46 : 74;
    for (var i = 0; i < count; i++) {
      var c = makeCursor(i);
      c.x = c.px = introC[0] + Math.cos(c.slot) * introR;
      c.y = c.py = introC[1] + Math.sin(c.slot) * introR;
      c.away = false;
      cursors.push(c);
      (function (c, i) { setTimeout(function () { if (!c.away) c.n.classList.remove("is-away"); }, 30 + i * 28); })(c, i);
    }

    function setIdle() {
      var busy = cursors.some(function (c) { return c.busy; });
      if (busy || !introDone) lastBusy = now;
      setChrome(!ended && now - lastBusy < 900);
      if (!introDone || ended) return;
      cursors.forEach(function (c) {
        if (!c.busy && !c.ctl && !c.away && now - Math.max(c.idle, lastBusy) > 1500) flyAway(c);
      });
    }
    function finale() {
      if (ended) return;
      ended = true;
      setChrome(false);
      cursors.forEach(function (c, i) {
        setTimeout(function () { if (!gone && !c.away && !c.ctl) flyAway(c); }, 200 + i * 45);
      });
      setTimeout(destroy, 2000);
    }
    function finishAll() {
      if (ended) return;
      halt = true;
      tasks.forEach(function (t) { if (!t.done) { t.done = true; t.finish(); } });
      temps.slice().forEach(function (t) { drop(t); });
      finale();
    }
    function frame(t) {
      raf = 0;
      if (gone) return;
      rcache = new Map();
      try { tick(t); } finally { rcache = null; }
      if (!gone) raf = requestAnimationFrame(frame);
    }
    function tick(t) {
      var dt = clamp((t - now) / 1000, 0, 0.05);
      now = Math.max(now, t);
      if (!introDone && now - introStart > INTRO) {
        introDone = true;
        cursors.forEach(function (c) { c.idle = now; });
      }
      for (var i = 0; i < jobs.length; i++) {
        if (jobs[i]() === false) { jobs.splice(i, 1); i--; }
      }
      schedule();
      setIdle();
      cursors.forEach(function (c) { steer(c, dt); });
      temps.forEach(function (tp) { if (tp.upd) tp.upd(tp.n); });
      guides.forEach(function (g) { g.n.style.transform = "translateX(" + ((g.get ? g.get() : g.x) - 0.5).toFixed(1) + "px)"; });
      drawRulers();
    }
    function onMove(e) { mouse = { x: e.clientX, y: e.clientY, t: now }; }
    var langWatch = new MutationObserver(function () {
      if (root.classList.contains("lang-zh") !== zhAtStart) finishAll();
    });
    function destroy() {
      if (gone) return;
      gone = true;
      halt = true;
      tasks.forEach(function (t) { if (!t.done) { t.done = true; t.finish(); } });
      undo.forEach(function (f) { f(); });
      cancelAnimationFrame(raf);
      layer.remove();
      window.removeEventListener("mousemove", onMove);
      langWatch.disconnect();
      if (swarmStop === destroy) swarmStop = null;
    }
    window.addEventListener("mousemove", onMove, { passive: true });
    langWatch.observe(root, { attributes: true, attributeFilter: ["class"] });
    raf = requestAnimationFrame(frame);
    return destroy;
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
        /* 2026-12-11 照用户原稿的样式从 Illustrator 原稿重出（杂项/作品集网站_集古首图改色/首图_原稿样式.py）：
           透明底、小字灰（白 25%）、大「汉」橘红 #F83F0F（用户 12-11 晚要的，原稿是白），按字的墨迹裁齐，铺满详情栏时最左边的字对齐下面的文字。
           12-12 改用 MuPDF 渲染：原来 macOS 的渲染把字里重叠的笔画画成反白（用户指出），图因此高了少 1 像素 */
        heroImage = "images/jigu/character-sheet.webp?v=20261212-fill";   /* 换过图，加版本号免得浏览器用旧的 */
        heroMeta = [2406, 1028];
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
      /* 2026-12-11 用户给的《集古汉隶样张》（桌面 集古汉隶样张.ai；21:50 那版把三组单字和参考字挪到了最上面，23:23 又把最上面这几张图改小了一点）换下面 7 张样机图。
         拆成底图 + 三张黑底参考字 + 三条橘红连线（杂项/作品集网站_集古样张/拆样张.py，位置.json 里是下面这些数），
         参考字随页面往下滚一个一个显出来（jiguSpecimen）；开着光标群（JIGU_SWARM）时改由光标一张纸一张纸地搭、把字一个个引出来，
         要用 blank（没有字的底图）和 glyphs（每张纸、每个字的位置），也是 拆样张.py 出的。
         12-12 拆样张.py 改用 MuPDF 渲染（原来 macOS 的渲染把「雕」等字里重叠的笔画画成反白，用户指出），纸、参考字、连线的位置都没变，字框随边缘渲染最多差 2 像素。
         要换回样机图，把 JIGU_SPECIMEN_SHEETS 改成 false */
      var JIGU_SPECIMEN_SHEETS = true;
      blocks.unshift(JIGU_SPECIMEN_SHEETS ? { type: "images", layout: "jigu-specimen", lead: 4,
        base: { src: "images/jigu/specimen-sheets.webp?v=20261212-fill", alt: "集古汉隶样张", size: [2454, 8964] },
        blank: "images/jigu/specimen-blank.webp?v=20261212-fill",
        glyphs: "images/jigu/specimen-glyphs.json?v=20261212-fill",
        refs: [
          { src: "images/jigu/specimen-ref-1.webp?v=20261212-fill", alt: "「松」的参考字", size: [480, 318],
            box: [55.4605, 1.1825, 19.5599, 3.5475], line: [35.0037, 1.7621, 22.8509, 0.0482] },
          { src: "images/jigu/specimen-ref-2.webp?v=20261212-fill", alt: "「雕」的参考字", size: [526, 330],
            box: [59.8615, 8.1883, 21.4344, 3.6814], line: [38.9929, 9.0386, 22.8509, 0.0482] },
          { src: "images/jigu/specimen-ref-3.webp?v=20261212-fill", alt: "「正」的参考字", size: [603, 345],
            box: [52.3227, 16.3097, 24.5721, 3.8487], line: [28.0583, 17.6461, 27.4098, 0.0482] }
        ] } : { type: "images", layout: "specimen-pages", images: [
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
          : b.layout === "jigu-specimen" ? jiguSpecimen(b, swarmOn(it))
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
    var box = el.closest(".d-row, .d-images, .d-wall, .d-figs, .jigu-spec") || el.parentNode;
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
