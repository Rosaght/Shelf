// Ses geri bildirimleri: Web Audio ile üretilen kısa, yumuşak sesler (ses dosyası yok).
// Her ses, eşlik ettiği animasyonun süresine ve yönüne göre tasarlandı: animasyonla aynı anda başlar, aynı sürede biter,
// perde animasyonla aynı yöne kayar (yükselen hareket = yükselen ses). Logoların her birinin kendi notası var (pentatonik gam),
// bu yüzden hangisine dokunursan o çalar ve hepsi birbiriyle uyumlu kalır.
// Nota alanları: f = başlangıç Hz, to = bitiş Hz (kayma), t = gecikme sn, d = süre sn, v = ses seviyesi, w = dalga.
window.Snd = (function () {
  var VOLUME = 0.7;   // 0-1: genel ses seviyesi
  var JITTER = 0.012; // her çalışta perdeyi en çok bu oranda oynatır
  var CUTOFF = 1600;  // Hz: bunun üstündeki tiz kısımlar yumuşatılır
  var NOTES = [294, 330, 392, 440, 523, 587]; // D4 E4 G4 A4 C5 D5: logo sırasına göre
  function nt(i) { return NOTES[Math.max(0, Math.min(NOTES.length - 1, i | 0))]; }
  var SOUNDS = {
    // Logo havalanır (translateY -2px, .22s): kendi notasına hafifçe yükselir
    hover:     function (o) { var f = nt(o.i); return [{ f: f * .94, to: f, d: .18, v: .035 }]; },
    menuHover: [{ f: 440, d: .09, v: .03 }],
    // Menü açılır (.2s, hafif taşmalı eğri): nota alttan gelip oturur, üstüne yumuşak bir kuvint
    open:      function (o) { var f = nt(o.i); return [{ f: f * .75, to: f, d: .2, v: .1 }, { f: f * 1.5, t: .03, d: .14, v: .02 }]; },
    // Menü kapanır (.12s): kısa alçalma
    close:     function (o) { var f = nt(o.i); return [{ f: f, to: f * .7, d: .12, v: .06 }]; },
    // Panel yeni logoya kayar (.2s): eski logonun notasından yenisine süzülür; sağa gidince yükselir, sola gidince alçalır
    glide:     function (o) { return [{ f: nt(o.from), to: nt(o.i), d: .2, v: .07 }]; },
    // Seçili alan kayar (.32s) + yeni logolar sırayla belirir (her biri .05 sn arayla): kayma sesi ve üstüne kısık bir dizi nota
    tabNext:   function (o) { return slide(330, 494, o.n); },
    tabPrev:   function (o) { return slide(494, 330, o.n); },
    keyNav:    [{ f: 400, d: .06, v: .04 }],
    // Bağlantı açılır, menü kapanır: yükselen kısa bir "git"
    openLink:  [{ f: 400, to: 600, d: .18, v: .08 }],
    // Kopyalama ikonu (.22s) + bildirim yukarı çıkar (.3s): iki notalı yumuşak zil, ikincisi bildirimle birlikte
    copy:      [{ f: 523, d: .25, v: .11 }, { f: 784, t: .12, d: .45, v: .11 }],
    error:     [{ f: 170, to: 135, d: .3, v: .08, w: "triangle" }]
  };
  function slide(a, b, n) {
    var s = [{ f: a, to: b, d: .32, v: .07, w: "triangle" }];
    for (var k = 0; k < (n || 0); k++) s.push({ f: nt(k), t: k * .05, d: .14, v: .022 }); // gecikmeler CSS'teki .grid.enter li ile aynı
    return s;
  }
  var ctx = null, master = null, lastHover = 0;
  function ac() {
    try {
      if (!ctx) {
        var A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
        ctx = new A();
        var lim = ctx.createDynamicsCompressor(); // ani tepeleri yumuşatır
        lim.threshold.value = -18; lim.knee.value = 12; lim.ratio.value = 10; lim.attack.value = .003; lim.release.value = .12;
        master = ctx.createGain(); master.gain.value = VOLUME * VOLUME; // karesi: kulağa daha doğal bir ayar
        master.connect(lim); lim.connect(ctx.destination);
      }
      if (ctx.state === "suspended") ctx.resume();
    } catch (e) { ctx = null; }
    return ctx;
  }
  function go(c, name, o) {
    var def = SOUNDS[name]; if (!def) return;
    var s = typeof def === "function" ? def(o || {}) : def;
    var t0 = c.currentTime + .005, j = 1 + (Math.random() * 2 - 1) * JITTER;
    s.forEach(function (n) {
      var osc = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter(), st = t0 + (n.t || 0), a = Math.min(.014, n.d / 3);
      lp.type = "lowpass"; lp.frequency.value = CUTOFF;
      osc.type = n.w || "sine";
      osc.frequency.setValueAtTime(n.f * j, st);
      if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to * j, st + n.d);
      g.gain.setValueAtTime(0, st);
      g.gain.linearRampToValueAtTime(n.v, st + a);
      g.gain.exponentialRampToValueAtTime(.0001, st + n.d);
      osc.connect(lp); lp.connect(g); g.connect(master);
      osc.start(st); osc.stop(st + n.d + .02);
    });
  }
  // soft: ses motoru henüz açık değilse hiç çalma (hover sesleri ilk tıklamada üst üste binmesin)
  function play(name, o, soft) {
    if (soft && (!ctx || ctx.state !== "running")) return;
    var c = ac(); if (!c) return;
    if (c.state === "running") go(c, name, o);
    else c.resume().then(function () { go(c, name, o); }).catch(function () {});
  }
  // Tarayıcılar ses motorunu ancak ilk dokunuş/tuştan sonra açar
  window.addEventListener("pointerdown", ac, { once: true });
  window.addEventListener("keydown", ac, { once: true });
  // Hover: logolar ve menü seçenekleri (sadece fare)
  document.addEventListener("pointerover", function (e) {
    if (e.pointerType !== "mouse") return;
    var t = e.target.closest && e.target.closest(".tile, .item");
    if (!t || t.contains(e.relatedTarget)) return;
    var now = performance.now(); if (now - lastHover < 50) return; lastHover = now;
    if (t.classList.contains("tile")) {
      var li = t.closest("li");
      play("hover", { i: li ? [].indexOf.call(li.parentNode.children, li) : 0 }, true);
    } else play("menuHover", null, true);
  });
  return { play: play };
})();

// Sekmeler: tıkla ya da ok tuşlarıyla geç
(function () {
  var tabs = [].slice.call(document.querySelectorAll(".tab"));
  var bar = document.querySelector(".tabs");
  // Koyu gri seçili alanı seçili sekmenin üstüne taşır (CSS geçişi kaydırma animasyonunu yapar)
  function slide() {
    var cur = tabs.filter(function (t) { return t.getAttribute("aria-selected") === "true"; })[0];
    if (!cur || !bar) return;
    bar.style.setProperty("--x", cur.offsetLeft + "px");
    bar.style.setProperty("--w", cur.offsetWidth + "px");
  }
  function select(tab, focus) {
    var from = -1; tabs.forEach(function (t, i) { if (t.getAttribute("aria-selected") === "true") from = i; });
    var to = tabs.indexOf(tab);
    if (from !== -1 && from !== to) Snd.play(to > from ? "tabNext" : "tabPrev", { n: document.getElementById(tab.getAttribute("aria-controls")).children.length });
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      var panel = document.getElementById(t.getAttribute("aria-controls"));
      panel.hidden = !on;
      panel.classList.remove("enter");
      if (on) { void panel.offsetWidth; panel.classList.add("enter"); } // geçiş animasyonunu yeniden başlat
    });
    slide();
    if (focus) tab.focus();
  }
  slide();
  requestAnimationFrame(function () { requestAnimationFrame(function () { if (bar) bar.classList.add("ready"); }); }); // ilk konumlama animasyonsuz
  window.addEventListener("resize", slide);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(slide);
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { if (t.getAttribute("aria-selected") === "true") return; select(t); });
    t.addEventListener("keydown", function (e) {
      var n = null;
      if (e.key === "ArrowRight") n = tabs[(i + 1) % tabs.length];
      else if (e.key === "ArrowLeft") n = tabs[(i - 1 + tabs.length) % tabs.length];
      if (n) { e.preventDefault(); select(n, true); }
    });
  });
})();

// Logo menüsü: logoya tıklayınca altında "Open link" ve "Copy ..." seçenekleri açılır
(function () {
  var main = document.querySelector("main"), menu = document.getElementById("menu");
  if (!main || !menu) return;
  var live = document.getElementById("live");
  var mTitle = document.getElementById("menu-title"), mChip = document.getElementById("menu-chip");
  var mOpen = document.getElementById("m-open"), mCopy = document.getElementById("m-copy");
  var caret = document.getElementById("menu-caret");
  var mLabel = document.getElementById("m-copy-label"), mVal = document.getElementById("m-copy-val");
  var cur = null;
  function tileIndex(t) { var li = t.closest("li"); return li ? [].indexOf.call(li.parentNode.children, li) : 0; } // logonun sıra numarası (sesin notası)

  // Bildirim: "Username copied to clipboard!"
  var toast = document.getElementById("toast"), toastTimer = null;
  function showToast(kind) {
    if (!toast) return;
    toast.textContent = kind.charAt(0).toUpperCase() + kind.slice(1) + " copied to clipboard!";
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove("show"); }, 1800);
  }
  function legacy(text) {
    return new Promise(function (resolve, reject) {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy") ? resolve() : reject(); } catch (e) { reject(e); }
      document.body.removeChild(ta);
    });
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return legacy(text); });
    }
    return legacy(text);
  }

  function openMenu(tile, viaKey) {
    if (cur === tile) { closeMenu(true); return; }
    var moving = !!cur; // zaten açıkken başka logoya geçiliyor: panel kayarak yer değiştirir
    var prevI = cur ? tileIndex(cur) : 0;
    if (cur) cur.setAttribute("aria-expanded", "false");
    cur = tile; tile.setAttribute("aria-expanded", "true");
    menu.classList.toggle("glide", moving);
    mTitle.textContent = tile.dataset.name;
    mChip.innerHTML = tile.querySelector(".ico").innerHTML;
    mOpen.href = tile.dataset.href;
    mLabel.textContent = "Copy " + tile.dataset.kind;
    mVal.textContent = tile.dataset.copy;
    menu.setAttribute("aria-hidden", "false");
    // Konum: logonun altı, yer yoksa üstü; yatayda main içinde kalır
    var m = main.getBoundingClientRect(), r = tile.getBoundingClientRect();
    var w = menu.offsetWidth, h = menu.offsetHeight;
    var gap = 14; // üçgene yer bırakır
    var cx = r.left + r.width / 2 - m.left;
    var left = Math.max(0, Math.min(cx - w / 2, m.width - w));
    var below = r.bottom + gap + h <= window.innerHeight || r.top - gap - h < 0;
    menu.style.left = left + "px";
    menu.style.top = (below ? r.bottom - m.top + gap : r.top - m.top - h - gap) + "px";
    var ax = Math.max(22, Math.min(cx - left, w - 22)); // üçgen panelin yuvarlak köşelerine girmesin
    caret.style.setProperty("--ax", ax + "px");
    menu.style.setProperty("--ox", ax + "px");
    menu.style.setProperty("--oy", below ? "0" : "100%");
    menu.classList.toggle("up", !below);
    if (moving) { menu.classList.remove("swap"); void menu.offsetWidth; menu.classList.add("swap"); }
    menu.classList.add("open");
    Snd.play(moving ? "glide" : "open", { i: tileIndex(tile), from: prevI });
    if (viaKey) mOpen.focus();
  }
  function closeMenu(refocus, silent) {
    if (!cur) return;
    if (!silent) Snd.play("close", { i: tileIndex(cur) });
    var t = cur; cur = null;
    t.setAttribute("aria-expanded", "false");
    menu.classList.remove("open", "glide", "swap"); menu.setAttribute("aria-hidden", "true");
    if (refocus) t.focus();
  }

  document.addEventListener("click", function (e) {
    var t = e.target.closest(".tile");
    if (t) { openMenu(t, e.detail === 0); return; } // e.detail === 0: klavye (Enter/Space)
    if (e.target.closest && e.target.closest(".tab[aria-selected=\"true\"]")) return;
    if (!menu.contains(e.target)) closeMenu(false, !!e.target.closest(".tab")); // sekmeye tıklanırsa sekme sesi yeter
  });
  document.addEventListener("keydown", function (e) {
    if (!cur) return;
    if (e.key === "Escape") { e.preventDefault(); closeMenu(true); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      var items = [mOpen, mCopy], i = items.indexOf(document.activeElement);
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus();
      Snd.play("keyNav");
    } else if (e.key === "Tab" || (e.target.closest && e.target.closest(".tab"))) closeMenu(false, true);
  });
  window.addEventListener("scroll", function () { closeMenu(false, true); }, { passive: true });
  window.addEventListener("resize", function () { closeMenu(false, true); });
  mOpen.addEventListener("click", function () { Snd.play("openLink"); closeMenu(false, true); });

  mCopy.addEventListener("click", function () {
    var t = cur; if (!t) return;
    var text = t.dataset.copy, kind = t.dataset.kind || "text";
    copyText(text).then(function () {
      showToast(kind);
      Snd.play("copy");
      if (live) live.textContent = kind + " copied: " + text;
    }).catch(function () { Snd.play("error"); });
    closeMenu(true, true);
  });
})();

// Kedi: sadece sembollerden oluşan canlı kedi (kedi.html'deki motor, olduğu gibi). Collections sekmesi açılınca gelir, kapanınca gider.
// Dokununca mırlar; imleci takip eder; kendi kendine uyur, esner, kuyruk sallar vs.
window.Cat = (function () {
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var host = document.getElementById("cat"), stEl = null;
  var rnd = function (a, b) { return a + Math.random() * (b - a); };
  var POOL = ["·", "˚", "˙", "。", "、", "ˎ", "ˏ", "⁺", "~", "ᐟ", "'", "ᶻ", ".", "‧", "⸝"];

  var CANON = ["           ", "╱|、ᶻ 𝗓 𐰁 .ᐟ ", "(˚ˎ 。7", "|、˜〵", "じしˍ,)ノ~~"];
  var BASE  = ["           ", "╱|、        ", "(˚ˎ 。7", "|、˜〵", "じしˍ,)ノ  "];
  var cells = [], grid = [], rows = BASE.map(function (t) { return Array.from(t); }), canon = CANON.map(function (t) { return Array.from(t); });
  canon[0] = canon[1].slice();
  rows.forEach(function (line, r) {
    var row = document.createElement("div"); row.className = "cl"; grid[r] = [];
    line.forEach(function (ch, c) {
      var el = document.createElement("span"); el.className = "c"; row.appendChild(el);
      // Hangi iskelet parçasına ait? free = serbest semboller (z, !, ♡, ♪)
      var part = (r === 0 || (r === 1 && c >= 3)) ? "free" : (r === 4 && c >= 5) ? "tail" : (r === 1 && c < 2) ? "earL" : (r === 1 && c === 2) ? "earR" : r <= 2 ? "head" : "body";
      var o = { el: el, r: r, c: c, base: ch, txt: ch, vis: false, mode: "", t0: 0, d: 0, next: 0, part: part, x: 0, y: 0, w: 0, h: 0 };
      cells.push(o); grid[r][c] = o;
    });
    host.appendChild(row);
  });
  function paint(o) { if (!o.mode) o.el.textContent = o.vis ? o.txt : " "; }
  var PV = {}; // eklem noktaları (px)
  function measure() {
    cells.forEach(function (o) { o.el.style.width = ""; o.el.textContent = canon[o.r][o.c] || " "; });
    var w = cells.map(function (o) { return o.el.getBoundingClientRect().width; });
    cells.forEach(function (o, i) { o.el.style.width = w[i] + "px"; paint(o); });
    cells.forEach(function (o) { o.x = o.el.offsetLeft; o.y = o.el.offsetTop; o.w = o.el.offsetWidth; o.h = o.el.offsetHeight; });
    var f = grid[4][0], n = grid[3][2], e = grid[1][0], e2 = grid[1][2], t = grid[4][5];
    PV.floor = [0, f.y + f.h];                          // zemin çizgisi: nefes buradan yukarı şişer
    PV.neck  = [n.x + n.w / 2, grid[3][0].y];           // boyun: baş gövdeye buradan bağlı
    PV.earL  = [e.x + e.w, e.y + e.h];                  // sol kulak (╱|) kökü
    PV.earR  = [e2.x + e2.w * .3, e2.y + e2.h];         // sağ kulak (、) kökü
    PV.tail  = [t.x, t.y + t.h * .85];                  // kuyruk kökü
    PV.fs = parseFloat(getComputedStyle(host).fontSize);
  }
  measure();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
  addEventListener("resize", measure);

  function setPatch(list) {
    var map = {};
    list.forEach(function (p) { map[p[0] + "," + p[1]] = p[2]; });
    cells.forEach(function (o) {
      var t = map[o.r + "," + o.c]; if (t === undefined) t = o.base;
      if (o.txt !== t) { o.txt = t; paint(o); }
    });
  }

  // ---- 2B matris yardımcıları [a b c d e f] ----
  function mul(m, n) { return [m[0]*n[0]+m[2]*n[1], m[1]*n[0]+m[3]*n[1], m[0]*n[2]+m[2]*n[3], m[1]*n[2]+m[3]*n[3], m[0]*n[4]+m[2]*n[5]+m[4], m[1]*n[4]+m[3]*n[5]+m[5]]; }
  var I = [1, 0, 0, 1, 0, 0];
  function T(x, y) { return [1, 0, 0, 1, x, y]; }
  function about(m, p) { return mul(T(p[0], p[1]), mul(m, T(-p[0], -p[1]))); }
  function rot(d, p) { var a = d * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return about([c, s, -s, c, 0, 0], p); }

  // ---- Eklemler: yay (spring) ile hedefe yumuşakça gider ----
  var J = {}; ["hx", "hy", "hr", "er", "el", "rr", "tr", "br", "by"].forEach(function (k) { J[k] = { x: 0, v: 0, t: 0 }; });
  var stiff = 110, amp = 1, ampT = 1, period = 3.4, phase = 0, present = false, lastT = 0, cleared = true;
  function pose(p, k, a) { p = p || {}; stiff = k || 110; ampT = a == null ? 1 : a; for (var key in J) J[key].t = p[key] || 0; }
  function spring(s, dt) { var a = stiff * (s.t - s.x) - 2 * Math.sqrt(stiff) * .85 * s.v; s.v += a * dt; s.x += s.v * dt; }

  var tx = 0, ty = 0, lx = 0, ly = 0, lookG = 1, leaving = false;   // bakış: imlece doğru yumuşak baş eğimi
  function frame(t) {
    requestAnimationFrame(frame);
    var dt = Math.min((t - lastT) / 1000, .033); lastT = t;
    if (!present && !leaving && !cells.some(function (o) { return o.mode; })) { if (!cleared) { cells.forEach(function (o) { o.el.style.transform = ""; }); cleared = true; } return; }
    cleared = false;
    for (var key in J) spring(J[key], dt);
    amp += (ampT - amp) * Math.min(dt * 3, 1);
    phase += dt / period * Math.PI * 2;
    var b = Math.sin(phase), fs = PV.fs;
    // Gövde: zeminden şişer / yaslanır. Baş ve kulak onun çocuğu, kuyruk da.
    var body = mul(T(0, J.by.x * fs), mul(rot(J.br.x, PV.floor), about([1, 0, 0, 1 + .03 * amp * b, 0, 0], PV.floor)));
    var k = Math.min(dt * 4, 1); lx += (tx * lookG - lx) * k; ly += (ty * lookG - ly) * k;
    var sway = Math.sin(phase * .5) * .7 - ly * 3;                                   // çok hafif canlılık
    var head = mul(body, mul(T((J.hx.x + lx * .03) * fs, J.hy.x * fs), rot(J.hr.x + sway, PV.neck)));
    var earL = mul(head, rot(-(J.er.x + J.el.x), PV.earL)), earR = mul(head, rot(J.er.x + J.rr.x, PV.earR)); // er: iki kulak birden (+ dışa açılır), el/rr: tek kulak
    var tail = mul(body, rot(J.tr.x, PV.tail));
    cells.forEach(function (o) {
      var m = o.part === "body" ? body : o.part === "head" ? head : o.part === "earL" ? earL : o.part === "earR" ? earR : o.part === "tail" ? tail : null;
      if (!m) m = rot(Math.sin(t / 420 + o.c * 1.7) * 9, [o.x + o.w / 2, o.y + o.h / 2]); // serbest semboller kendi etrafında döner
      // Gözler: varsayılan semboller (˚ ve 。) asimetriyi zaten taşır. Kapalı/şaşkın/mutlu gözlerde (-, ^, O) aynı farkı ölçek ve yükseklikle veririz.
      var ey = o.r === 2 && (o.c === 1 || o.c === 4) && o.txt !== o.base ? EYE[o.c] : null;
      if (ey) m = mul(m, mul(T(0, ey.dy * fs), about([ey.s, 0, 0, ey.s, 0, 0], [o.x + o.w / 2, o.y + o.h / 2])));
      var op = "";
      if (o.mode) {
        var q = (t - o.t0) / o.d, e, c = [o.x + o.w / 2, o.y + o.h / 2];
        if (o.mode === "in") {
          if (q < 0) op = 0;
          else { q = Math.min(q, 1); e = 1 - Math.pow(1 - q, 3); op = e; m = mul(mul(T(o.j * .25 * fs * (1 - e), .7 * fs * (1 - e)), rot(o.j * 25 * (1 - e), c)), m); }
        } else if (q > 0) { q = Math.min(q, 1); e = q * q; op = 1 - e; m = mul(mul(T(o.j * .4 * fs * e, -.8 * fs * e), rot(o.j * 40 * e, c)), m); }
      }
      o.el.style.opacity = op;
      o.el.style.transform = "matrix(" + [m[0], m[1], m[2], m[3], m[0]*o.x + m[2]*o.y + m[4] - o.x, m[1]*o.x + m[3]*o.y + m[5] - o.y].map(function (v) { return +v.toFixed(4); }).join(",") + ")";
    });
  }
  if (!reduce) requestAnimationFrame(frame);
  document.addEventListener("pointermove", function (e) {
    var r = host.getBoundingClientRect();
    tx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (innerWidth / 2)));
    ty = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (innerHeight / 2)));
  });
  document.addEventListener("pointerleave", function () { tx = ty = 0; });

  // ---- Gelme / gitme: karakterler rastgele sembollerden geçip oturur / dağılır ----
  var raf = 0, done = null;
  function tick(t) {
    var busy = false;
    cells.forEach(function (o) {
      if (!o.mode) return;
      var dt = t - o.t0; busy = true;
      if (dt < 0) return;
      if (dt < o.d) { var sc = o.mode === "in" ? dt < o.d * .55 : dt > o.d * .35; if (!sc) o.el.textContent = o.txt; else if (t > o.next) { o.el.textContent = POOL[(Math.random() * POOL.length) | 0]; o.next = t + 48; } return; }
      o.vis = o.mode === "in"; o.mode = ""; paint(o);
    });
    if (busy) raf = requestAnimationFrame(tick);
    else { raf = 0; var f = done; done = null; if (f) f(); }
  }
  function appear(delay, cb) {
    var t = performance.now() + delay; done = cb || null;
    cells.forEach(function (o) {
      if (o.vis && !o.mode) return;
      if (o.txt === " ") { o.vis = true; o.mode = ""; paint(o); return; }
      o.mode = "in"; o.j = rnd(-1, 1); o.t0 = t + (4 - o.r) * 60 + o.c * 10; o.d = 460; o.next = 0;
    });
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function vanish(cb) {
    var t = performance.now(); done = cb || null;
    cells.forEach(function (o) {
      if (!o.vis && !o.mode) return;
      if (o.txt === " ") { o.vis = false; o.mode = ""; paint(o); return; }
      o.mode = "out"; o.j = rnd(-1, 1); o.t0 = t + o.r * 30 + (10 - o.c) * 8; o.d = 420; o.next = 0;
    });
    if (!raf) raf = requestAnimationFrame(tick);
  }

  // ---- Pozlar: kare = {d: ms, s: semboller, p: eklem hedefleri, k: yay sertliği, a: nefes genliği} ----
  // hx,hy: baş kayması (em) · hr,er,tr,br: baş/kulak/kuyruk/gövde dönüşü (derece) · by: gövde yüksekliği (em)
  // Sınırlar: baş ≤ 6°, kulak ≤ 18°, kuyruk ≤ 12°, gövde ≤ 1° → şekil bozulmaz.
  var EYE = { 1: { s: .8, dy: -.14 }, 4: { s: 1.15, dy: .06 } };   // sol göz küçük + yüksek, sağ göz büyük + alçak (em)
  var E = function (ch) { return [[2, 1, ch], [2, 4, ch]]; };
  var rep = function (a, n) { var o = []; for (var i = 0; i < n; i++) o = o.concat(a); return o; };
  function floaty(sym, n) {
    var path = [[1, 4], [0, 5], [0, 7]], out = [], total = n * 2 + 3;
    for (var t = 0; t < total; t++) {
      var s = E("^").slice();
      for (var k = 0; k < n; k++) { var p = path[t - k * 2]; if (p) s.push([p[0], p[1], sym]); }
      out.push({ d: 260, s: s, p: { hr: t % 2 ? 2 : -2, hy: -.01 } });
    }
    return out;
  }
  function sleep() {
    var zs = [[1, 3, "ᶻ"], [1, 5, "𝗓"], [1, 7, "𐰁"], [1, 9, "."], [1, 10, "ᐟ"]], out = [], i = 0;
    function fr(n, d) { var s = E("-").concat(zs.slice(0, n)); s.push([3, 2, i++ % 2 ? "~" : "˜"]); out.push({ d: d, s: s, p: { hy: .035, hr: -4, er: -5, by: .01 }, k: 60, a: 1.3 }); }
    for (var cyc = 0; cyc < 2; cyc++) { fr(1, 480); fr(2, 480); fr(3, 480); fr(5, 1500); fr(3, 360); fr(1, 360); fr(0, 600); }
    return out;
  }
  function yawn() {
    var mo = function (ch) { return E("-").concat([[2, 2, ch]]); };
    return [
      { d: 450, s: E("-"), p: { hy: -.02, hr: 2 }, k: 80 },
      { d: 650, s: mo("o"), p: { hy: -.05, hr: 4, er: 6 }, k: 70, a: 1.8 },
      { d: 1100, s: mo("O"), p: { hy: -.08, hr: 6, er: 10, br: -.8, by: .01 }, k: 70, a: 2.4 },
      { d: 450, s: mo("o"), p: { hy: -.04, hr: 3, er: 4 }, k: 80, a: 1.5 },
      { d: 350, s: E("-"), p: { hy: .01, hr: -1 }, k: 90 },
      { d: 220, s: E("-"), p: { hr: -3 }, k: 260 },
      { d: 220, s: E("-"), p: { hr: 3 }, k: 260 },
      { d: 300, s: [], p: {} }
    ];
  }
  var IDLE = {
    sleep: { n: "uyuyor… zzz", br: 5, nolook: true, f: sleep },
    blink: { n: "göz kırpıyor", f: function () { var f = [{ d: 110, s: E("-"), p: { hy: .012 }, k: 300 }, { d: Math.random() < .3 ? 90 : 1, s: [], p: {}, k: 300 }]; if (f[1].d > 1) f.push({ d: 110, s: E("-"), p: { hy: .012 }, k: 300 }); return f; } },
    ear:   { n: "kulağını oynatıyor", f: function () { return [{ d: 130, s: [], p: { el: 14 }, k: 380 }, { d: 130, s: [], p: { el: -3 }, k: 380 }, { d: 130, s: [], p: { rr: 14 }, k: 380 }, { d: 130, s: [], p: { rr: -3 }, k: 380 }, { d: 150, s: [], p: { el: 10, rr: 10 }, k: 380 }, { d: 150, s: [], p: {}, k: 300 }]; } },
    tail:  { n: "kuyruğunu sallıyor", f: function () { return rep([{ d: 320, s: [[4, 5, "丿"], [4, 6, "~"]], p: { tr: -12 }, k: 140 }, { d: 320, s: [[4, 5, "ノ"], [4, 6, "˜"]], p: { tr: 12 }, k: 140 }], 3); } },
    alert: { n: "şaşırdı!", f: function () { return [
      { d: 700, s: [[0, 2, "!"]].concat(E("O")), p: { hy: -.05, hr: 3, er: 12, by: -.03 }, k: 320 },
      { d: 160, s: [[0, 2, "!"]], p: { hy: -.02, er: 6 }, k: 200 },
      { d: 220, s: [], p: { er: 14 }, k: 260 }]; } },
    yawn:  { n: "esniyor", f: yawn },
    sneeze: { n: "hapşırdı!", f: function () {
      var sq = [[2, 1, ">"], [2, 4, "<"], [2, 2, "o"]];
      return [
        { d: 320, s: E("-"), p: { hy: .02, hr: -3 }, k: 80 },
        { d: 150, s: sq.concat([[1, 6, "˚"], [0, 7, "˙"]]), p: { hy: -.06, hr: 6, er: 12, by: -.02 }, k: 420 },
        { d: 220, s: sq, p: { hy: -.02, hr: 3, er: 6 }, k: 260 },
        { d: 500, s: E("-"), p: { hr: -2 }, k: 120 }
      ]; } },
    purr:  { n: "mırıldanıyor ♡", br: 1.8, f: function () { return floaty("♡", 3); } },
    music: { n: "şarkı mırıldanıyor ♪", f: function () { return floaty("♪", 3); } }
  };
  var WEIGHT = { blink: 6, sneeze: 1, ear: 2, tail: 2, alert: 1, yawn: 1, purr: 1, music: 1, sleep: 2 };

  var gen = 0, lastIdle = "";
  var wait = function (ms, g) { return new Promise(function (r) { setTimeout(function () { r(g === gen); }, ms); }); };
  function status() {}
  async function play(name, g) {
    var it = IDLE[name]; status(it.n); setPatch([]); period = it.br || 3.4; lookG = it.nolook ? 0 : 1;
    var fr = it.f();
    for (var i = 0; i < fr.length; i++) { setPatch(fr[i].s); pose(fr[i].p, fr[i].k, fr[i].a); if (!(await wait(fr[i].d, g))) return false; }
    setPatch([]); pose(); period = 3.4; lookG = 1; return true;
  }
  function pick() {
    var bag = [];
    Object.keys(WEIGHT).forEach(function (k) { if (k !== lastIdle) for (var i = 0; i < WEIGHT[k]; i++) bag.push(k); });
    return lastIdle = bag[(Math.random() * bag.length) | 0];
  }
  async function life(g, first) {
    if (first) { lastIdle = first; if (!(await play(first, g))) return; }
    while (g === gen) {
      if (!(await wait(rnd(1100, 3000), g))) return;
      var n = pick(); if (!(await play(n, g))) return;
      if (n === "sleep" && !(await play("yawn", g))) return;
    }
  }
  function arrive() {
    if (present) return; present = true; var g = ++gen; setPatch([]); pose(); status("");
    if (reduce) { cells.forEach(function (o) { o.vis = true; o.mode = ""; paint(o); }); return; }
    leaving = false;
    appear(0, function () {
      if (g !== gen) return;
      pose({ by: .03, hy: .025 }, 260, 1.6);                       // konma: hafifçe çöker, yay geri iter
      setTimeout(function () { if (g === gen) pose(); }, 170);
      wait(420, g).then(function (ok) { if (ok) life(g, "sleep"); });
    });
  }
  function leave() {
    if (!present) return; present = false; ++gen; setPatch([]); pose(); status("gitti");
    if (reduce) { cells.forEach(function (o) { o.vis = false; o.mode = ""; paint(o); }); return; }
    var g = gen; leaving = true;
    pose({ hy: -.04, hr: 3, er: 10, by: -.02 }, 320);              // giderken önce başını kaldırır, kulaklarını diker
    setTimeout(function () { if (!present && g === gen) vanish(function () { leaving = false; }); }, 340);
  }
  function once(name) {
    if (!present) { arrive(); return; }
    var g = ++gen; if (reduce) return;
    play(name, g).then(function (ok) { if (ok) life(g); });
  }
  function pet() { once("purr"); }


  host.addEventListener("click", pet);
  // Kedi hep yerinde: gelme/gitme animasyonu yok. Sayfa açılınca doğrudan oturur, uyumaya başlar, sonra kendi hayatını yaşar.
  present = true; var g0 = ++gen; setPatch([]); pose();
  cells.forEach(function (o) { o.vis = true; o.mode = ""; paint(o); });
  if (!reduce) life(g0, "sleep");
  return {};
})();
