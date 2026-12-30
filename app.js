/* ============================================================
   MJP Tracker — app
   ============================================================ */
(function () {
  'use strict';

  var KEY = 'c13e7fab3dc66f9813e56218d0d09cb2c836b217138b9c6ef53f5ee2e080dc6d';
  var DAY = 864e5;
  var TZ = 'America/New_York';
  var D = window.MJP;
  var DUE = new Date(D.due).getTime();
  var LMP = DUE - 280 * DAY;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------------- window color (Materia UI themes) ---------------- */
  var THEMES = ['blue', 'mako', 'crimson', 'amethyst', 'midnight', 'gold'];
  function applyTheme(t) {
    if (THEMES.indexOf(t) < 0) t = 'blue';
    var root = document.documentElement;
    if (t === 'blue') root.removeAttribute('data-mako-theme');
    else root.setAttribute('data-mako-theme', t);
    document.querySelectorAll('[data-theme-set]').forEach(function (b) {
      var on = b.getAttribute('data-theme-set') === t;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on) b.setAttribute('data-pressed', ''); else b.removeAttribute('data-pressed');
      if (on) $('theme-cur').textContent = b.getAttribute('title');
    });
    return t;
  }
  function saveTheme(t) {
    try { t === 'blue' ? localStorage.removeItem('mjp-window') : localStorage.setItem('mjp-window', t); } catch (e) {}
  }
  var savedTheme = 'blue';
  try { savedTheme = localStorage.getItem('mjp-window') || 'blue'; localStorage.removeItem('mjp-theme'); } catch (e) {}
  applyTheme(savedTheme);
  var themeBtns = Array.prototype.slice.call(document.querySelectorAll('[data-theme-set]'));
  themeBtns.forEach(function (b, i) {
    b.addEventListener('click', function () { saveTheme(applyTheme(b.getAttribute('data-theme-set'))); });
    // radiogroup arrow-key navigation
    b.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      var nb = themeBtns[(i + d + themeBtns.length) % themeBtns.length];
      saveTheme(applyTheme(nb.getAttribute('data-theme-set')));
      nb.focus();
    });
  });

  // On narrow screens the picker is a dropdown behind a small button.
  var themeSwitch = $('theme-switch'), themeTrigger = $('theme-trigger');
  function setMenu(open, refocus) {
    themeSwitch.classList.toggle('open', open);
    themeTrigger.setAttribute('aria-expanded', String(open));
    if (open) {
      var cur = themeSwitch.querySelector('[data-theme-set][aria-checked="true"]');
      if (cur) cur.focus();
    } else if (refocus) themeTrigger.focus();
  }
  themeTrigger.addEventListener('click', function () { setMenu(!themeSwitch.classList.contains('open')); });
  themeBtns.forEach(function (b) {
    b.addEventListener('click', function () { if (themeSwitch.classList.contains('open')) setMenu(false, true); });
  });
  document.addEventListener('click', function (e) {
    if (themeSwitch.classList.contains('open') && !themeSwitch.contains(e.target)) setMenu(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && themeSwitch.classList.contains('open')) setMenu(false, true);
  });

  /* ---------------- gate ---------------- */
  // Plain-JS SHA-256 so the gate works on any page (crypto.subtle is https-only).
  function sha256(str) {
    var ascii = unescape(encodeURIComponent(str));
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    var maxWord = Math.pow(2, 32), result = '', words = [], bitLen = ascii.length * 8;
    var hash = [], k = [], n = 0, comp = {}, i, j;
    for (var c = 2; n < 64; c++) {
      if (!comp[c]) {
        for (i = 0; i < 313; i += c) comp[i] = c;
        hash[n] = (Math.pow(c, 0.5) * maxWord) | 0;
        k[n++] = (Math.pow(c, 1 / 3) * maxWord) | 0;
      }
    }
    hash = hash.slice(0, 8);
    ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (i = 0; i < ascii.length; i++) words[i >> 2] |= ascii.charCodeAt(i) << ((3 - i) % 4) * 8;
    words[words.length] = (bitLen / maxWord) | 0;
    words[words.length] = bitLen;
    for (j = 0; j < words.length;) {
      var w = words.slice(j, j += 16), old = hash;
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2], a = hash[0], e = hash[4];
        var t1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ (~e & hash[6])) + k[i] +
          (w[i] = i < 16 ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        var t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(t1 + t2) | 0].concat(hash);
        hash[4] = (hash[4] + t1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + old[i]) | 0;
    }
    for (i = 0; i < 8; i++) for (j = 3; j + 1; j--) {
      var b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
    return result;
  }
  var started = false;
  function unlock() {
    document.documentElement.classList.add('unlocked');
    if (!started) { started = true; start(); }
  }
  $('gate-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var pw = $('gate-pw').value.trim().toLowerCase();
    if (sha256(pw) === KEY) {
      try { localStorage.setItem('mjp-key', KEY); } catch (err) {}
      $('gate-err').hidden = true;
      unlock();
    } else {
      var card = $('gate-form');
      $('gate-err').hidden = false;
      card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
      $('gate-pw').select();
    }
  });
  $('gate-show').addEventListener('click', function () {
    var inp = $('gate-pw'), showing = inp.type === 'text';
    inp.type = showing ? 'password' : 'text';
    this.setAttribute('aria-pressed', String(!showing));
    this.textContent = showing ? 'Show' : 'Hide';
    inp.focus();
  });
  window.MJP_SHA256 = sha256; // exposed for testing

  /* ---------------- helpers ---------------- */
  function pad(n) { return String(n).padStart(2, '0'); }
  function dateAt(weeks) { return LMP + weeks * 7 * DAY; }
  function fmtDate(ms, opts) {
    return new Date(ms).toLocaleDateString('en-US', Object.assign({ timeZone: TZ, month: 'short', day: 'numeric' }, opts || {}));
  }
  // Gestational age in whole days; ticks over at midnight Eastern.
  function gaDays(now) { return 280 - Math.ceil((DUE - now) / DAY); }
  function gaStr(days) { return Math.floor(days / 7) + 'w ' + (days % 7) + 'd'; }
  function relDays(n) {
    if (n === 0) return 'today';
    return n > 0 ? 'in ' + n + 'd' : Math.abs(n) + 'd ago';
  }
  function signed(n) { return (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n) + 'd'; }
  function sizeFor(wk) {
    wk = Math.max(4, Math.min(42, wk));
    for (var i = 0; i < D.sizes.length; i++) if (D.sizes[i].wk === wk) return D.sizes[i];
    return D.sizes[D.sizes.length - 1];
  }
  function fmtLen(inch) {
    return (inch < 1 ? inch.toFixed(2) : inch.toFixed(1)) + ' in · ' + (inch * 2.54).toFixed(inch < 1 ? 1 : 0) + ' cm';
  }
  function fmtWt(oz) {
    if (!oz) return '< 1 g';
    var g = oz * 28.3495;
    if (oz < 16) return oz.toFixed(oz < 1 ? 2 : 1) + ' oz · ' + Math.round(g) + ' g';
    var lb = Math.floor(oz / 16), r = Math.round(oz - lb * 16);
    if (r === 16) { lb++; r = 0; }
    return lb + ' lb ' + r + ' oz · ' + (g / 1000).toFixed(2) + ' kg';
  }
  // MJP's own weight track: average × (1 + z·SD) from the 20-week scan percentile.
  var SCAN = D.scan, MJP_K = 1 + SCAN.z * SCAN.sd;
  function mjpOz(wk) { return wk >= SCAN.wk ? D.hadlockGrams(wk) * MJP_K / 28.3495 : null; }
  // Latest scan: the measured weight as a multiple of that day's average sets the new track.
  var NEW = D.latest, NEW_WK = NEW.days / 7, NEW_SCAN_WK = Math.floor(NEW_WK);
  var NEW_K = NEW.oz * 28.3495 / D.hadlockGrams(NEW_WK);
  var NEW_PCT = NEW.pct.replace('>', '&gt;');
  // The scan week shows the measured weight itself; later weeks are projected.
  function newOz(wk) {
    if (wk < NEW_SCAN_WK) return null;
    return wk <= NEW_WK ? NEW.oz : D.hadlockGrams(wk) * NEW_K / 28.3495;
  }
  function interp(key, wkFrac) {
    var w = Math.max(4, Math.min(42, wkFrac));
    var a = sizeFor(Math.floor(w)), b = sizeFor(Math.ceil(w));
    if (key === 'len' && a.wk === 19 && b.wk === 20) return a.len; // measurement switch
    var t = w - Math.floor(w);
    return a[key] + (b[key] - a[key]) * t;
  }

  /* ---------------- countdown ---------------- */
  function tickClock() {
    var now = Date.now();
    var diff = DUE - now;
    var abs = Math.abs(diff);
    var d = Math.floor(abs / DAY);
    var h = Math.floor(abs % DAY / 36e5);
    var m = Math.floor(abs % 36e5 / 6e4);
    var s = Math.floor(abs % 6e4 / 1e3);
    $('cd-d').textContent = d;
    $('cd-h2').textContent = pad(h);
    $('cd-m').textContent = pad(m);
    $('cd-s').textContent = pad(s);
    if (diff < 0) $('cd-h').textContent = 'Past due date';
    var ga = gaDays(now);
    $('cd-delta').textContent = 'Δ ' + signed(ga - 280);
    $('ga-str').textContent = gaStr(ga);
    $('day-str').textContent = ga + ' / 280';
    $('race-fill').style.width = Math.min(100, ga / 280 * 100) + '%';
  }

  /* ---------------- start lights ---------------- */
  var LIGHTS = [
    { w: 13, cap: 'T1<br>13w', name: 'First trimester complete' },
    { w: 27, cap: 'T2<br>27w', name: 'Second trimester complete' },
    { w: 37, cap: 'Early<br>37w', name: 'Early term (37w)' },
    { w: 39, cap: 'Full<br>39w', name: 'Full term (39w)' },
    { w: 40, cap: 'Due<br>40w', name: 'Due date (40w)' }
  ];
  function renderLights(ga) {
    var on = 0, next = null, html = '';
    LIGHTS.forEach(function (L) {
      var lit = ga >= L.w * 7;
      if (lit) on++; else if (!next) next = L;
      html += '<div class="lamp-col' + (lit ? ' on' : '') + '">' +
        '<div class="lamp-box"><span class="lamp"></span><span class="lamp r"></span></div>' +
        '<span class="lamp-cap">' + L.cap + '</span></div>';
    });
    $('gantry').innerHTML = html;
    $('lt-count').textContent = on + ' / 5';
    $('lights-note').innerHTML = next
      ? '<b>Next light:</b> ' + next.name + ' ' + relDays(next.w * 7 - ga) + ' · ' + fmtDate(dateAt(next.w), { weekday: 'short' })
      : '<b>All five lights on.</b> Lights out any day now.';
  }

  /* ---------------- term track ---------------- */
  var T0 = 28, T1 = 42;
  function pct(w) { return ((w - T0) / (T1 - T0) * 100).toFixed(3) + '%'; }
  function renderTrack(ga) {
    var wk = ga / 7;
    var html =
      '<div class="zone early" style="left:' + pct(37) + ';width:calc(' + pct(39) + ' - ' + pct(37) + ')"></div>' +
      '<div class="zone full"  style="left:' + pct(39) + ';width:calc(' + pct(41) + ' - ' + pct(39) + ')"></div>' +
      '<div class="zone late"  style="left:' + pct(41) + ';right:0;border-radius:0 17px 17px 0"></div>' +
      '<span class="zone-label" style="left:' + pct(32.5) + '">Preterm</span>' +
      '<span class="zone-label zl-minor" style="left:' + pct(38) + '">Early</span>' +
      '<span class="zone-label" style="left:' + pct(40) + '">Full term</span>' +
      '<span class="zone-label zl-minor" style="left:' + pct(41.5) + '">Late</span>' +
      '<span class="due-line" style="left:' + pct(40) + '"></span>';
    [28, 30, 32, 34, 36, 38, 40, 42].forEach(function (w) {
      html += '<span class="tick" style="left:' + pct(w) + '">' + w + '</span>';
    });
    var cw = Math.max(T0, Math.min(T1, wk));
    html += '<span class="car mako-materia-orb mako-materia-orb--magic" style="left:' + pct(cw) + '" title="Today: ' + gaStr(ga) + '"></span>';
    $('track').innerHTML = html;

    var status;
    if (ga < 259) status = 'Preterm · term ' + relDays(259 - ga);
    else if (ga < 273) status = 'Early term';
    else if (ga < 287) status = 'Full term';
    else if (ga < 294) status = 'Late term';
    else status = 'Post-term';
    $('tw-status').textContent = status + ' · ' + signed(ga - 280);

    var ms = [
      { w: 36, name: '36 weeks' },
      { w: 37, name: 'Early term' },
      { w: 39, name: 'Full term' },
      { w: 40, name: 'Due date', due: true },
      { w: 41, name: 'Late term' },
      { w: 42, name: 'Post-term' }
    ];
    $('milestones').innerHTML = ms.map(function (m) {
      var off = m.w * 7 - ga;
      return '<li class="' + (off <= 0 ? 'past' : '') + (m.due ? ' due' : '') + '">' +
        '<span class="m-name">' + m.name + ' · ' + m.w + 'w</span>' +
        '<span class="m-date">' + fmtDate(dateAt(m.w), { weekday: 'short' }) + '</span>' +
        '<span class="m-delta">' + relDays(off) + '</span></li>';
    }).join('');
  }

  /* ---------------- full timeline ("how far we've come") ---------------- */
  function renderTimeline(ga) {
    var TOTAL = 42, wk = ga / 7;
    var p = function (w) { return (Math.min(TOTAL, Math.max(0, w)) / TOTAL * 100).toFixed(3) + '%'; };
    var cells = '';
    for (var w = 0; w < TOTAL; w++) {
      var cls = w + 1 <= Math.floor(wk) ? 'lap done' : (w < wk ? 'lap cur' : 'lap');
      if (w >= 37) cls += ' tw';
      cells += '<span class="' + cls + '" title="Week ' + (w + 1) + '"></span>';
    }
    var marks = [
      { w: 0,  t: 'Start', d: fmtDate(LMP, { year: 'numeric' }) },
      { w: 13, t: 'T1 done' },
      { w: 20, t: '20w scan · 67th pct' },
      { w: 27, t: 'T2 done' },
      { w: 37, t: 'Early term' },
      { w: 40, t: 'Due', due: true },
      { w: NEW_WK, t: 'Scan · ' + NEW_PCT + ' pct', low: true }
    ];
    var mk = marks.map(function (m) {
      return '<span class="tl-mark' + (m.due ? ' due' : '') + (m.low ? ' low' : '') + (ga >= m.w * 7 ? ' past' : '') + '" style="left:' + p(m.w) + '">' +
        '<b>' + m.t + '</b><em>' + (m.d || fmtDate(dateAt(m.w))) + '</em></span>';
    }).join('');
    var pctDone = Math.min(100, ga / 280 * 100);
    $('tl-body').innerHTML =
      '<div class="tl-stats">' +
        '<div><span class="label mako-label">Covered</span><span class="mono tl-big">' + pctDone.toFixed(1) + '%</span></div>' +
        '<div><span class="label mako-label">Days down</span><span class="mono tl-big">' + ga + '</span></div>' +
        '<div><span class="label mako-label">Weeks down</span><span class="mono tl-big">' + Math.floor(ga / 7) + '</span></div>' +
        '<div><span class="label mako-label">To go</span><span class="mono tl-big">' + Math.max(0, 280 - ga) + 'd</span></div>' +
      '</div>' +
      '<div class="tl-track">' +
        '<div class="tl-sector s1" style="left:0;width:' + p(13) + '"><span>Sector 1</span></div>' +
        '<div class="tl-sector s2" style="left:' + p(13) + ';width:calc(' + p(27) + ' - ' + p(13) + ')"><span>Sector 2</span></div>' +
        '<div class="tl-sector s3" style="left:' + p(27) + ';right:0"><span>Sector 3</span></div>' +
        '<div class="tl-laps">' + cells + '</div>' +
        '<span class="tl-now" style="left:' + p(wk) + '"><i>NOW · ' + gaStr(ga) + '</i></span>' +
        '<div class="tl-marks">' + mk + '</div>' +
      '</div>' +
      '<p class="tl-foot">Each block is one week (one lap). Filled laps are done; the checkered laps are the term window.</p>';
  }
  $('tl-toggle').addEventListener('click', function () {
    var open = this.getAttribute('aria-expanded') === 'true';
    this.setAttribute('aria-expanded', String(!open));
    this.querySelector('span').textContent = open ? 'Show the whole timeline' : 'Hide the whole timeline';
    $('timeline').hidden = open;
  });

  /* ---------------- size ---------------- */
  function emojiOrGlyph(el, s) {
    if (s.emoji) { el.textContent = s.emoji; el.classList.remove('mono-glyph'); }
    else { el.textContent = s.name.charAt(0); el.classList.add('mono-glyph'); }
  }
  function renderSize(ga) {
    var todayWk = Math.max(4, Math.min(42, Math.floor(ga / 7)));
    var wk = scrubWk || todayWk;
    var s = sizeFor(wk);
    var obj = wk === NEW_SCAN_WK ? NEW.like : s; // scan week: match MJP's measured weight
    var who = wk > NEW_SCAN_WK ? 'an average baby' : 'MJP';
    var scrubbing = wk !== todayWk;
    $('sz-week').textContent = 'Wk ' + wk;
    $('sz-h').textContent = (scrubbing ? 'At week ' + wk + ' ' : 'This week ') + who + ' is about as ' + (obj.by === 'heavy' ? 'heavy' : 'long') + ' as a';
    var off = wk * 7 - ga;
    $('scrub-when').textContent = fmtDate(dateAt(wk), { weekday: 'short' }) + ' – ' + fmtDate(dateAt(wk + 1) - DAY) +
      (scrubbing ? ' · ' + (off > 0 ? 'starts in ' + off + 'd' : 'started ' + Math.abs(off) + 'd ago') : ' · this week');
    $('scrub').value = wk;
    $('scrub-out').textContent = 'Wk ' + wk;
    $('scrub-today').hidden = !scrubbing;
    $('size-panel').classList.toggle('scrubbing', scrubbing);
    $('sz-name').textContent = obj.name;
    $('sz-ref').textContent = (obj !== s ? 'Matched to his scan weight' : s.by === 'heavy' ? 'Matched by weight' : 'Matched by length') + ' · ' + obj.name.toLowerCase() + ' ≈ ' + obj.ref;
    var was = mjpOz(wk), cur = newOz(wk), est = cur || was;
    $('sz-mjp-wrap').hidden = est == null;
    if (est != null) {
      $('sz-mjp-l').textContent = wk === NEW_SCAN_WK ? 'MJP scan · ' + NEW.pct : 'MJP est · ' + (cur ? NEW.pct : '67th');
      $('sz-mjp').textContent = fmtWt(est);
    }
    $('sz-old-wrap').hidden = cur == null;
    if (cur != null) $('sz-old').textContent = fmtWt(wk === NEW_SCAN_WK ? mjpOz(NEW_WK) : was);
    emojiOrGlyph($('sz-emoji'), obj);
    $('sz-len').textContent = fmtLen(s.len);
    $('sz-wt').textContent = fmtWt(s.oz);
    var MAX = 22;
    $('ruler-fill').style.width = Math.min(100, s.len / MAX * 100) + '%';
    var t = '';
    for (var i = 1; i < MAX; i++) {
      var major = i % 2 === 0;
      t += '<span class="' + (major ? 'major' : 'minor') + '" style="left:' + (i / MAX * 100) + '%"></span>';
      if (i % 4 === 0) t += '<em style="left:' + (i / MAX * 100) + '%">' + i + '″</em>';
    }
    $('ruler-ticks').innerHTML = t;

    function mini(el, label, w) {
      if (w < 4 || w > 42) { el.style.visibility = 'hidden'; return; }
      var x = sizeFor(w);
      el.innerHTML = '<span class="label mako-label">' + label + ' · wk ' + w + '</span>' +
        '<div class="mini-name">' + (x.emoji ? x.emoji + ' ' : '') + x.name + '</div>' +
        '<div class="mono">' + fmtLen(x.len).split(' · ')[0] + ' · ' + fmtWt(x.oz).split(' · ')[0] + '</div>';
      el.style.visibility = '';
    }
    mini($('sz-prev'), 'Avg last week', wk - 1);
    mini($('sz-next'), 'Avg next week', wk + 1);

    $('size-table').querySelector('tbody').innerHTML = D.sizes.map(function (x) {
      var e = mjpOz(x.wk), n = newOz(x.wk);
      return '<tr' + (x.wk === wk ? ' class="cur"' : '') + '><td>' + x.wk + '</td><td>' +
        (x.emoji ? x.emoji + ' ' : '') + x.name + ' <span class="by">(' + (x.by === 'heavy' ? 'weight' : 'length') + ')</span></td><td>' +
        fmtLen(x.len) + '</td><td>' + fmtWt(x.oz) + '</td><td>' + (e ? fmtWt(e) : '—') + '</td><td>' +
        (n ? fmtWt(n) + (x.wk === NEW_SCAN_WK ? ' (scan)' : '') : '—') + '</td></tr>';
    }).join('');
  }

  /* ---------------- latest scan vs the 67th-percentile track ---------------- */
  function lbOz(oz) { return fmtWt(oz).split(' · ')[0]; }
  function renderScan() {
    var avg = D.hadlockGrams(NEW_WK) / 28.3495, was = mjpOz(NEW_WK);
    $('sc-tag').textContent = NEW.flag + ' · ' + NEW.pct + ' pct';
    $('sc-when').textContent = NEW.date + ' · ' + gaStr(NEW.days);
    $('sc-now').textContent = lbOz(NEW.oz);
    $('sc-was').textContent = lbOz(was);
    $('sc-diff').textContent = '+' + lbOz(NEW.oz - was).replace(/^0 lb /, '');
    $('sc-pct').textContent = '+' + Math.round((NEW.oz / was - 1) * 100) + '%';
    $('sc-bars').innerHTML = [
      ['now', 'Scan · ' + NEW_PCT, NEW.oz], ['was', '67th track', was], ['avg', 'Average (50th)', avg]
    ].map(function (b) {
      return '<div class="sc-bar ' + b[0] + '"><span class="sc-bar-l">' + b[1] + '</span>' +
        '<span class="sc-bar-t"><i style="width:' + (b[2] / NEW.oz * 100).toFixed(1) + '%"></i></span>' +
        '<span class="sc-bar-v">' + lbOz(b[2]) + '</span></div>';
    }).join('');
    $('sc-proj').innerHTML = [37, 39, 40].map(function (w) {
      return '<tr><td>' + w + 'w' + (w === 40 ? ' · due' : '') + '</td><td>' + lbOz(mjpOz(w)) + '</td><td>' + lbOz(newOz(w)) + '</td></tr>';
    }).join('');
  }

  /* ---------------- checklist ---------------- */
  function renderChecklist() {
    var items = D.checklist, done = 0;
    // Materia slot; a done item gets a socketed orb.
    var orb = '<span class="mako-checkbox-indicator"></span>';
    $('ck-list').innerHTML = items.map(function (it, i) {
      if (it.done) done++;
      return '<li class="' + (it.done ? 'done' : '') + '">' +
        '<span class="ck-num">P' + pad(i + 1) + '</span>' +
        '<span class="ck-box mako-checkbox" aria-hidden="true">' + (it.done ? orb : '') + '</span>' +
        '<span class="ck-text">' + it.text + '<span class="sr-only">' + (it.done ? ' (done)' : '') + '</span></span>' +
        (it.note ? '<span class="ck-note mako-badge mako-badge--cyan">' + it.note + '</span>' : '') + '</li>';
    }).join('');
    $('ck-count').textContent = done + ' / ' + items.length;
    $('ck-fill').style.width = (done / items.length * 100) + '%';
  }

  /* ---------------- telemetry chart ---------------- */
  var NS = 'http://www.w3.org/2000/svg';
  var chartState = null;

  function renderChart(nowWk) {
    var host = $('chart');
    var tip = $('chart-tip');
    var old = host.querySelector('svg');
    if (old) old.remove();

    var W = Math.max(300, host.clientWidth);
    var compact = W < 520, stack = W < 900, newMark;
    var m = { l: compact ? 34 : 44, r: 12, t: 22 };
    var paneH = compact ? 110 : 130, gap = 30, axisH = 22;
    var H = m.t + paneH * 2 + gap + axisH;
    var X0 = 4, X1 = 42;
    var x = function (w) { return m.l + (w - X0) / (X1 - X0) * (W - m.l - m.r); };

    var panes = [
      { key: 'len', title: 'LENGTH · IN', max: 22, ticks: [0, 5, 10, 15, 20], top: m.t, val: function (s) { return s.len; } },
      { key: 'wt', title: 'WEIGHT · LB', max: 12, ticks: [0, 2, 4, 6, 8, 10, 12], top: m.t + paneH + gap, val: function (s) { return s.oz / 16; } }
    ];

    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Average length and weight by week of pregnancy, with MJP’s 67th-percentile track, his latest scan and a marker at today.');
    var out = [];
    function el(name, attrs, text) {
      var a = Object.keys(attrs).map(function (k) { return k + '="' + attrs[k] + '"'; }).join(' ');
      out.push('<' + name + ' ' + a + (text != null ? '>' + text + '</' + name + '>' : '/>'));
    }

    // sectors (trimesters)
    var sectors = [[X0, 13, 'SECTOR 1'], [13, 27, 'SECTOR 2'], [27, X1, 'SECTOR 3']];
    sectors.forEach(function (s, i) {
      el('rect', { 'class': 'sector' + (i % 2 ? ' alt' : ''), x: x(s[0]), y: m.t - 4, width: x(s[1]) - x(s[0]), height: H - m.t - axisH + 4 });
      el('text', { 'class': 'sector-l', x: (x(s[0]) + x(s[1])) / 2, y: m.t - 9, 'text-anchor': 'middle' }, compact ? 'S' + (i + 1) : s[2]);
    });

    panes.forEach(function (p) {
      var y = function (v) { return p.top + paneH - v / p.max * paneH; };
      p.y = y;
      p.ticks.forEach(function (t) {
        el('line', { 'class': 'grid-l', x1: m.l, x2: W - m.r, y1: y(t), y2: y(t) });
        el('text', { x: m.l - 6, y: y(t) + 3, 'text-anchor': 'end' }, t);
      });
      el('text', { 'class': 'ch-title', x: m.l + 6, y: p.top + 12 }, p.title);

      // build series, split at the wk 19→20 length measurement switch
      var segs = [[]];
      D.sizes.forEach(function (s) {
        if (p.key === 'len' && s.wk === 20) segs.push([]);
        segs[segs.length - 1].push([s.wk, p.val(s)]);
      });
      if (p.key === 'len') el('line', { 'class': 'switch-l', x1: x(19.5), x2: x(19.5), y1: y(6.02), y2: y(10.08) });

      segs.forEach(function (seg) {
        var past = [], fut = [];
        seg.forEach(function (pt) { (pt[0] <= nowWk ? past : fut).push(pt); });
        if (past.length && fut.length) {
          var a = past[past.length - 1], b = fut[0];
          var t = (nowWk - a[0]) / (b[0] - a[0]);
          var mid = [nowWk, a[1] + (b[1] - a[1]) * t];
          past.push(mid); fut.unshift(mid);
        }
        var path = function (pts) { return pts.map(function (q, i) { return (i ? 'L' : 'M') + x(q[0]).toFixed(1) + ' ' + y(q[1]).toFixed(1); }).join(''); };
        if (past.length > 1) {
          el('path', { 'class': 'area', d: path(past) + 'L' + x(past[past.length - 1][0]).toFixed(1) + ' ' + y(0) + 'L' + x(past[0][0]).toFixed(1) + ' ' + y(0) + 'Z' });
          el('path', { 'class': 'line-past', d: path(past) });
        }
        if (fut.length > 1) el('path', { 'class': 'line-future', d: path(fut) });
      });

      if (p.key === 'wt') {
        // MJP's 67th-percentile track from the 20-week scan onward
        var pts = [];
        for (var w = SCAN.wk; w <= X1; w++) pts.push([w, mjpOz(w) / 16]);
        var mpath = pts.map(function (q, i) { return (i ? 'L' : 'M') + x(q[0]).toFixed(1) + ' ' + y(q[1]).toFixed(1); }).join('');
        el('path', { 'class': 'line-old', d: mpath });
        var sx = x(SCAN.wk), sy = y(mjpOz(SCAN.wk) / 16);
        el('rect', { 'class': 'scan-mk', x: sx - 4.5, y: sy - 4.5, width: 9, height: 9, transform: 'rotate(45 ' + sx + ' ' + sy + ')' });
        el('text', { 'class': 'scan-t', x: sx, y: sy - 10, 'text-anchor': 'middle' }, '20w scan · 67th');
        // latest scan and the new projection from it
        var npts = [[NEW_WK, NEW.oz / 16]];
        for (var nw = NEW_SCAN_WK + 1; nw <= X1; nw++) npts.push([nw, newOz(nw) / 16]);
        el('path', { 'class': 'line-mjp', d: npts.map(function (q, i) { return (i ? 'L' : 'M') + x(q[0]).toFixed(1) + ' ' + y(q[1]).toFixed(1); }).join('') });
        var qx = x(NEW_WK), qy = y(NEW.oz / 16);
        newMark = function () {
          el('rect', { 'class': 'scan-mk', x: qx - 5.5, y: qy - 5.5, width: 11, height: 11, transform: 'rotate(45 ' + qx + ' ' + qy + ')' });
          el('text', { 'class': 'scan-t', x: qx - 12, y: qy + 4, 'text-anchor': 'end' }, (compact ? '' : NEW.date + ' scan · ') + lbOz(NEW.oz));
        };
        // legend (top-right of the weight pane)
        var lx = m.l + (stack ? 8 : 150), ly = p.top + (stack ? 30 : 8);
        el('line', { 'class': 'line-past', x1: lx, x2: lx + 18, y1: ly, y2: ly });
        el('text', { x: lx + 23, y: ly + 3 }, 'Average (50th)');
        var lx2 = stack ? lx : lx + 150, ly2 = stack ? ly + 18 : ly;
        el('line', { 'class': 'line-old', x1: lx2, x2: lx2 + 18, y1: ly2, y2: ly2 });
        el('text', { x: lx2 + 23, y: ly2 + 3 }, 'Was · 67th');
        var lx3 = stack ? lx : lx2 + 130, ly3 = stack ? ly2 + 18 : ly;
        el('line', { 'class': 'line-mjp', x1: lx3, x2: lx3 + 18, y1: ly3, y2: ly3 });
        el('text', { x: lx3 + 23, y: ly3 + 3 }, 'MJP now · ' + NEW_PCT);
      }
    });

    // x axis
    var xb = H - axisH;
    [4, 8, 12, 16, 20, 24, 28, 32, 36, 40].forEach(function (w) {
      if (compact && w % 8 !== 0 && w !== 4) return;
      el('text', { x: x(w), y: xb + 15, 'text-anchor': 'middle' }, w + 'w');
    });

    // now marker
    var nx = x(Math.min(X1, nowWk));
    el('line', { 'class': 'now-l', x1: nx, x2: nx, y1: m.t - 4, y2: xb });
    panes.forEach(function (p) {
      var v = p.key === 'len' ? interp('len', nowWk) : interp('oz', nowWk) / 16;
      el('circle', { 'class': 'now-dot', cx: nx, cy: p.y(v), r: 4.5 });
    });
    el('text', { 'class': 'now-t', x: nx + 5, y: xb - 4 }, 'NOW');

    newMark(); // on top of the now line, which sits on it on scan day

    // crosshair group + hit area
    el('g', { id: 'cross', style: 'display:none' });
    el('rect', { id: 'hit', x: m.l, y: m.t - 4, width: W - m.l - m.r, height: xb - m.t + 4, fill: 'transparent' });

    svg.innerHTML = out.join('');
    host.insertBefore(svg, tip);

    var cross = svg.querySelector('#cross');
    var hit = svg.querySelector('#hit');
    function show(evt) {
      var r = svg.getBoundingClientRect();
      var px = (evt.clientX - r.left) * (W / r.width);
      var wk = Math.round(X0 + (px - m.l) / (W - m.l - m.r) * (X1 - X0));
      crossAt(Math.max(X0, Math.min(X1, wk)));
    }
    function crossAt(wk) {
      var r = svg.getBoundingClientRect();
      var scale = W / r.width;
      var s = sizeFor(wk), cx = x(wk), n = wk > NEW_WK ? newOz(wk) : null;
      cross.style.display = '';
      cross.innerHTML =
        '<line class="cross-l" x1="' + cx + '" x2="' + cx + '" y1="' + (m.t - 4) + '" y2="' + xb + '"/>' +
        '<circle class="cross-dot" cx="' + cx + '" cy="' + panes[0].y(s.len) + '" r="4"/>' +
        '<circle class="cross-dot" cx="' + cx + '" cy="' + panes[1].y(s.oz / 16) + '" r="4"/>' +
        (mjpOz(wk) ? '<circle class="cross-dot mjp" cx="' + cx + '" cy="' + panes[1].y(mjpOz(wk) / 16) + '" r="4"/>' : '') +
        (n ? '<circle class="cross-dot mjp" cx="' + cx + '" cy="' + panes[1].y(n / 16) + '" r="4"/>' : '');
      tip.innerHTML = '<b>Week ' + wk + ' · ' + s.name + '</b>' +
        '<div class="row"><span>Length</span><span>' + fmtLen(s.len).split(' · ')[0] + '</span></div>' +
        '<div class="row"><span>Weight (avg)</span><span>' + fmtWt(s.oz).split(' · ')[0] + '</span></div>' +
        (mjpOz(wk) ? '<div class="row"><span>67th track</span><span>' + lbOz(mjpOz(wk)) + '</span></div>' : '') +
        (n ? '<div class="row"><span>MJP · ' + NEW_PCT + '</span><span>' + lbOz(n) + '</span></div>' : '');
      tip.hidden = false;
      var left = cx / scale + 14;
      if (left + tip.offsetWidth > r.width) left = cx / scale - tip.offsetWidth - 14;
      tip.style.left = Math.max(0, left) + 'px';
      tip.style.top = (m.t + 10) / scale + 'px';
    }
    function hide() {
      if (scrubWk) { crossAt(scrubWk); return; }
      cross.style.display = 'none'; tip.hidden = true;
    }
    hit.addEventListener('pointermove', show);
    hit.addEventListener('pointerdown', show);
    hit.addEventListener('pointerleave', hide);
    chartState = { W: W, crossAt: crossAt, hide: hide };
    if (scrubWk) crossAt(scrubWk);
  }

  function renderLive(now) {
    var ga = gaDays(now);
    // fractional week for a smooth live readout
    var frac = (ga + ((now - (DUE - (280 - ga) * DAY)) / DAY)) / 7;
    frac = Math.max(4, Math.min(42, frac));
    $('live-len').textContent = 'LEN ' + interp('len', frac).toFixed(2) + ' in';
    $('live-wt').textContent = 'WT ' + (interp('oz', frac) / 16).toFixed(2) + ' lb';
    $('live-mjp').textContent = frac >= SCAN.wk ? 'MJP ' + (interp('oz', frac) * (frac >= NEW_WK ? NEW_K : MJP_K) / 16).toFixed(2) + ' lb' : '';
    return frac;
  }

  /* ---------------- week scrubber ---------------- */
  var scrubWk = null;
  function setScrub(wk) {
    var todayWk = Math.max(4, Math.min(42, Math.floor(lastGa / 7)));
    scrubWk = (wk == null || wk === todayWk) ? null : wk;
    renderSize(lastGa);
    if (chartState) { scrubWk ? chartState.crossAt(scrubWk) : chartState.hide(); }
    var laps = document.querySelectorAll('.tl-laps .lap');
    laps.forEach(function (l, i) { l.classList.toggle('sel', scrubWk != null && i === scrubWk - 1); });
  }
  $('scrub').addEventListener('input', function () { setScrub(parseInt(this.value, 10)); });
  $('scrub-today').addEventListener('click', function () { setScrub(null); });

  /* ---------------- lights-out start sequence (tap the gantry) ---------------- */
  var seqRunning = false;
  function runStart() {
    if (seqRunning) return;
    seqRunning = true;
    var g = $('gantry'), note = $('lights-note');
    var cols = g.querySelectorAll('.lamp-col');
    cols.forEach(function (c) { c.classList.remove('on'); });
    g.classList.add('seq');
    note.innerHTML = '<b>Start sequence…</b>';
    var i = 0;
    setTimeout(function step() {
      cols[i].classList.add('on');
      i++;
      if (i < cols.length) { setTimeout(step, 1000); return; }
      // real F1 holds all five reds for a random 0.2–3 s before lights out
      setTimeout(function () {
        cols.forEach(function (c) { c.classList.remove('on'); });
        g.classList.add('go');
        note.innerHTML = '<b>Lights out and away we go!</b> 🏁 MJP’s race start: ' + fmtDate(DUE, { weekday: 'short', year: 'numeric' });
        setTimeout(function () {
          g.classList.remove('seq', 'go');
          seqRunning = false;
          renderLights(lastGa);
        }, 4000);
      }, 200 + Math.random() * 2800);
    }, 700);
  }
  $('gantry').addEventListener('click', runStart);
  $('gantry').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); runStart(); }
  });

  /* ---------------- boot ---------------- */
  var lastGa = null, nowWk = 0;
  function daily() {
    var now = Date.now();
    var ga = gaDays(now);
    nowWk = renderLive(now);
    if (ga === lastGa) return;
    lastGa = ga;
    if (!seqRunning) renderLights(ga);
    renderTrack(ga);
    renderTimeline(ga);
    renderSize(ga);
    renderChart(nowWk);
    if (scrubWk) setScrub(scrubWk);
  }
  function start() {
    renderChecklist();
    renderScan();
    tickClock();
    daily();
    setInterval(tickClock, 1000);
    setInterval(daily, 60000);
    var rt;
    window.addEventListener('resize', function () {
      clearTimeout(rt);
      rt = setTimeout(function () {
        if (chartState && Math.abs($('chart').clientWidth - chartState.W) > 4) renderChart(nowWk);
      }, 150);
    });
  }

  // Auto-unlock last, after every renderer above is defined.
  if (document.documentElement.classList.contains('unlocked')) unlock();
  else $('gate-pw').focus();
})();
