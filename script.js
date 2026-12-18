(function () {
  var ctx = null;
  function audio() {
    try {
      if (!ctx) { var AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); }
      if (ctx && ctx.state === "suspended") ctx.resume();
    } catch (e) { ctx = null; }
    return ctx;
  }
  // Her ses hafif farklı perdede çıksın diye rastgele çarpan: [min, max] aralığında,
  // bir öncekine çok yakın olmayan bir değer seçer.
  var lastRand = {};
  function rnd(key, min, max) {
    var v, tries = 0, prev = lastRand[key];
    do { v = min + Math.random() * (max - min); tries++; }
    while (prev !== undefined && Math.abs(v - prev) < (max - min) * 0.25 && tries < 8);
    lastRand[key] = v;
    return v;
  }

  // Ortak çıkış: tüm sesler bir limiter'dan geçer (aşırı yüksek tepe = patlama olmaz)
  var out = null, keep = null;
  function master(c) {
    if (out) return out;
    var lim = c.createDynamicsCompressor();
    lim.threshold.value = -14; lim.knee.value = 10; lim.ratio.value = 12;
    lim.attack.value = 0.003; lim.release.value = 0.12;
    lim.connect(c.destination);
    out = lim;
    return out;
  }
  // Uzun bekleyişten sonra bazı ses kartları/Bluetooth cihazlar kapanır, ilk ses "pop" yapar.
  // Duyulmayacak kadar kısık, sürekli bir sinyal cihazı uyanık tutar.
  function keepAlive(c) {
    if (keep) return;
    var o = c.createOscillator(), g = c.createGain();
    o.type = "sine"; o.frequency.value = 40; g.gain.value = 0.0006;
    o.connect(g); g.connect(c.destination); o.start();
    keep = o;
  }

  var noise = null;
  function noiseBuf(c) {
    if (!noise) {
      var n = c.sampleRate * 2, m = Math.floor(c.sampleRate * 0.1), raw = new Float32Array(n + m), last = 0, i, sum = 0, peak = 0;
      for (i = 0; i < raw.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; raw[i] = last; } // kahverengi gürültü: derin, yumuşak
      for (i = 0; i < m; i++) { raw[i] = raw[i] * (i / m) + raw[n + i] * (1 - i / m); } // başı ve sonu birleştir: döngüde çıtlama olmaz
      for (i = 0; i < n; i++) sum += raw[i];
      var mean = sum / n; // DC kaymasını sıfırla: kapı açılırken "tok" diye vuran basamak olmasın
      for (i = 0; i < n; i++) { raw[i] -= mean; if (Math.abs(raw[i]) > peak) peak = Math.abs(raw[i]); }
      noise = c.createBuffer(1, n, c.sampleRate);
      var d = noise.getChannelData(0);
      for (i = 0; i < n; i++) d[i] = raw[i] / peak * 0.9; // tepe değeri 0.9'a normalle
    }
    return noise;
  }
  // Alçak geçiren filtreden geçen yumuşak "üfleme": f = [başlangıç, tepe, bitiş] Hz
  // Her çağrıda rastgele tampon konumu ve çalma hızı kullanır, hep aynı ses çıkmaz.
  function puff(c, f, attack, dur, vol, rate) {
    var t = c.currentTime, s = c.createBufferSource(), lp = c.createBiquadFilter(), hp = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf(c); s.loop = true; s.playbackRate.value = rate || 1;
    lp.type = "lowpass"; lp.Q.value = 0.8;
    hp.type = "highpass"; hp.frequency.value = 40;
    lp.frequency.setValueAtTime(f[0], t);
    lp.frequency.exponentialRampToValueAtTime(f[1], t + attack);
    lp.frequency.exponentialRampToValueAtTime(f[2], t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.02);
    s.connect(lp); lp.connect(hp); hp.connect(g); g.connect(master(c));
    s.start(t, Math.random() * (noise.duration - 0.5));
    s.stop(t + dur + 0.05);
    return { g: g, s: s };
  }
  // Yumuşak, yavaş başlayan alçak gövde sesi (tıklamanın "basıldı" hissi)
  function body(c, f1, f2, attack, dur, vol) {
    var t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.02);
    o.connect(g); g.connect(master(c));
    o.start(t); o.stop(t + dur + 0.03);
  }

  // Yumuşak, kısa "tık": üçgen dalga + alçak geçiren filtre. Rüzgar/gürültü yok, perde neredeyse sabit (tutarlı ve rahatsız etmeyen).
  function tick(c, f, dur, vol) {
    var t = c.currentTime, o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 0.8, t + dur);
    lp.type = "lowpass"; lp.frequency.value = 1100; lp.Q.value = 0.5;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.02);
    o.connect(lp); lp.connect(g); g.connect(master(c));
    o.start(t); o.stop(t + dur + 0.03);
  }

  // Hover: çok kısık ve kısa bir tık; sık tetiklenmesin diye aralık sınırı var.
  var lastHover = 0;
  function hover() {
    var c = audio(); if (!c || c.state !== "running") return;
    var t = c.currentTime;
    if (t - lastHover < 0.2) return;
    lastHover = t;
    keepAlive(c);
    tick(c, 520 * rnd("hover", 0.96, 1.04), 0.05, 0.028);
  }
  // Ses yalnızca gerçek bir tıklamada çalar (kaydırma tıklama sayılmaz): alçak yumuşak basış + çok hafif hava
  function click() {
    var c = audio(); if (!c) return;
    var go = function () {
      keepAlive(c);
      var k = rnd("click", 0.95, 1.05);
      body(c, 200 * k, 120 * k, 0.008, 0.13, 0.16);
      puff(c, [900, 600, 300], 0.006, 0.07, 0.05, 1);
    };
    if (c.state === "running") go(); else c.resume().then(go).catch(function () {});
  }

  // Tarayıcılar ses motorunu ancak ilk dokunuş/tıklamadan sonra açar
  function unlock() { audio(); }
  window.addEventListener("pointerdown", unlock, { once: true });
  window.addEventListener("keydown", unlock, { once: true });

  // Sesler: logolara (.tile) ve menü seçeneklerine (.item) hover, hepsine tıklama. Menü sonradan açıldığı için
  // dinleyiciler belge düzeyinde (event delegation) çalışır.
  document.addEventListener("pointerover", function (e) {
    if (e.pointerType !== "mouse") return;
    var t = e.target.closest && e.target.closest(".tile, .item");
    if (t && !t.contains(e.relatedTarget)) hover();
  });
  document.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest(".tab[aria-selected=\"true\"]")) return;
    if (e.target.closest && e.target.closest(".tile, .tab, .item")) click();
  });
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
    if (viaKey) mOpen.focus();
  }
  function closeMenu(refocus) {
    if (!cur) return;
    var t = cur; cur = null;
    t.setAttribute("aria-expanded", "false");
    menu.classList.remove("open", "glide", "swap"); menu.setAttribute("aria-hidden", "true");
    if (refocus) t.focus();
  }

  document.addEventListener("click", function (e) {
    var t = e.target.closest(".tile");
    if (t) { openMenu(t, e.detail === 0); return; } // e.detail === 0: klavye (Enter/Space)
    if (e.target.closest && e.target.closest(".tab[aria-selected=\"true\"]")) return;
    if (!menu.contains(e.target)) closeMenu(false);
  });
  document.addEventListener("keydown", function (e) {
    if (!cur) return;
    if (e.key === "Escape") { e.preventDefault(); closeMenu(true); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      var items = [mOpen, mCopy], i = items.indexOf(document.activeElement);
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus();
    } else if (e.key === "Tab" || (e.target.closest && e.target.closest(".tab"))) closeMenu(false);
  });
  window.addEventListener("scroll", function () { closeMenu(false); }, { passive: true });
  window.addEventListener("resize", function () { closeMenu(false); });
  mOpen.addEventListener("click", function () { closeMenu(false); });

  mCopy.addEventListener("click", function () {
    var t = cur; if (!t) return;
    var text = t.dataset.copy, kind = t.dataset.kind || "text";
    copyText(text).then(function () {
      showToast(kind);
      if (live) live.textContent = kind + " copied: " + text;
    }).catch(function () {});
    closeMenu(true);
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
