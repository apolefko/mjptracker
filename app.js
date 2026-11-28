/* ============================================================
   MJP Tracker — app
   ============================================================ */
(function () {
  'use strict';

  var KEY = '76deebd570066f10097118b232a398de160b703bcc1ab0e44bd44a8bb79b1245';
  var DAY = 864e5;
  var TZ = 'America/New_York';
  var D = window.MJP;
  var DUE = new Date(D.due).getTime();
  var LMP = DUE - 280 * DAY;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------------- theme ---------------- */
  function applyTheme(t) {
    var root = document.documentElement;
    if (t === 'light' || t === 'dark') root.setAttribute('data-theme', t);
    else root.removeAttribute('data-theme');
    document.querySelectorAll('[data-theme-set]').forEach(function (b) {
      b.setAttribute('aria-checked', String(b.getAttribute('data-theme-set') === (t || 'auto')));
    });
  }
  var savedTheme = 'auto';
  try { savedTheme = localStorage.getItem('mjp-theme') || 'auto'; } catch (e) {}
  applyTheme(savedTheme);
  document.querySelectorAll('[data-theme-set]').forEach(function (b) {
    b.addEventListener('click', function () {
      var t = b.getAttribute('data-theme-set');
      applyTheme(t);
      try { t === 'auto' ? localStorage.removeItem('mjp-theme') : localStorage.setItem('mjp-theme', t); } catch (e) {}
    });
  });

  /* ---------------- gate ---------------- */
  function sha256(str) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then(function (buf) {
      return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    });
  }
  var started = false;
  function unlock() {
    document.documentElement.classList.add('unlocked');
    if (!started) { started = true; start(); }
  }
  $('gate-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var pw = $('gate-pw').value.trim().toLowerCase();
    sha256(pw).then(function (h) {
      if (h === KEY) {
        try { localStorage.setItem('mjp-key', KEY); } catch (err) {}
        unlock();
      } else {
        var card = $('gate-form');
        $('gate-err').hidden = false;
        card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
        $('gate-pw').select();
      }
    });
  });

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
    html += '<span class="car" style="left:' + pct(cw) + '" title="Today: ' + gaStr(ga) + '"></span>';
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

  /* ---------------- size ---------------- */
  function emojiOrGlyph(el, s) {
    if (s.emoji) { el.textContent = s.emoji; el.classList.remove('mono-glyph'); }
    else { el.textContent = s.name.charAt(0); el.classList.add('mono-glyph'); }
  }
  function renderSize(ga) {
    var wk = Math.max(4, Math.min(42, Math.floor(ga / 7)));
    var s = sizeFor(wk);
    $('sz-week').textContent = 'Wk ' + wk;
    $('sz-name').textContent = s.name;
    emojiOrGlyph($('sz-emoji'), s);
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
      el.innerHTML = '<span class="label">' + label + ' · wk ' + w + '</span>' +
        '<div class="mini-name">' + (x.emoji ? x.emoji + ' ' : '') + x.name + '</div>' +
        '<div class="mono">' + fmtLen(x.len).split(' · ')[0] + ' · ' + fmtWt(x.oz).split(' · ')[0] + '</div>';
    }
    mini($('sz-prev'), 'Last week', wk - 1);
    mini($('sz-next'), 'Next week', wk + 1);

    $('size-table').querySelector('tbody').innerHTML = D.sizes.map(function (x) {
      return '<tr' + (x.wk === wk ? ' class="cur"' : '') + '><td>' + x.wk + '</td><td>' +
        (x.emoji ? x.emoji + ' ' : '') + x.name + '</td><td>' + fmtLen(x.len) + '</td><td>' + fmtWt(x.oz) + '</td></tr>';
    }).join('');
  }

  /* ---------------- checklist ---------------- */
  function renderChecklist() {
    var items = D.checklist, done = 0;
    var check = '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="4 12.5 10 18 20 6"/></svg>';
    $('ck-list').innerHTML = items.map(function (it, i) {
      if (it.done) done++;
      return '<li class="' + (it.done ? 'done' : '') + '">' +
        '<span class="ck-num">P' + pad(i + 1) + '</span>' +
        '<span class="ck-box">' + (it.done ? check : '') + '</span>' +
        '<span class="ck-text">' + it.text + '<span class="sr-only">' + (it.done ? ' (done)' : '') + '</span></span>' +
        (it.note ? '<span class="ck-note">' + it.note + '</span>' : '') + '</li>';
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
    var compact = W < 520;
    var m = { l: compact ? 34 : 44, r: 12, t: 22 };
    var paneH = compact ? 110 : 130, gap = 30, axisH = 22;
    var H = m.t + paneH * 2 + gap + axisH;
    var X0 = 4, X1 = 42;
    var x = function (w) { return m.l + (w - X0) / (X1 - X0) * (W - m.l - m.r); };

    var panes = [
      { key: 'len', title: 'LENGTH · IN', max: 22, ticks: [0, 5, 10, 15, 20], top: m.t, val: function (s) { return s.len; } },
      { key: 'wt', title: 'WEIGHT · LB', max: 9, ticks: [0, 2, 4, 6, 8], top: m.t + paneH + gap, val: function (s) { return s.oz / 16; } }
    ];

    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Average length and weight by week of pregnancy, with a marker at today.');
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

    // crosshair group + hit area
    el('g', { id: 'cross', style: 'display:none' });
    el('rect', { id: 'hit', x: m.l, y: m.t - 4, width: W - m.l - m.r, height: xb - m.t + 4, fill: 'transparent' });

    svg.innerHTML = out.join('');
    host.insertBefore(svg, tip);

    var cross = svg.querySelector('#cross');
    var hit = svg.querySelector('#hit');
    function show(evt) {
      var r = svg.getBoundingClientRect();
      var scale = W / r.width;
      var px = (evt.clientX - r.left) * scale;
      var wk = Math.round(X0 + (px - m.l) / (W - m.l - m.r) * (X1 - X0));
      wk = Math.max(X0, Math.min(X1, wk));
      var s = sizeFor(wk), cx = x(wk);
      cross.style.display = '';
      cross.innerHTML =
        '<line class="cross-l" x1="' + cx + '" x2="' + cx + '" y1="' + (m.t - 4) + '" y2="' + xb + '"/>' +
        '<circle class="cross-dot" cx="' + cx + '" cy="' + panes[0].y(s.len) + '" r="4"/>' +
        '<circle class="cross-dot" cx="' + cx + '" cy="' + panes[1].y(s.oz / 16) + '" r="4"/>';
      tip.innerHTML = '<b>Week ' + wk + ' · ' + s.name + '</b>' +
        '<div class="row"><span>Length</span><span>' + fmtLen(s.len).split(' · ')[0] + '</span></div>' +
        '<div class="row"><span>Weight</span><span>' + fmtWt(s.oz).split(' · ')[0] + '</span></div>';
      tip.hidden = false;
      var left = cx / scale + 14;
      if (left + tip.offsetWidth > r.width) left = cx / scale - tip.offsetWidth - 14;
      tip.style.left = Math.max(0, left) + 'px';
      tip.style.top = (m.t + 10) / scale + 'px';
    }
    function hide() { cross.style.display = 'none'; tip.hidden = true; }
    hit.addEventListener('pointermove', show);
    hit.addEventListener('pointerdown', show);
    hit.addEventListener('pointerleave', hide);
    chartState = { W: W };
  }

  function renderLive(now) {
    var ga = gaDays(now);
    // fractional week for a smooth live readout
    var frac = (ga + ((now - (DUE - (280 - ga) * DAY)) / DAY)) / 7;
    frac = Math.max(4, Math.min(42, frac));
    $('live-len').textContent = 'LEN ' + interp('len', frac).toFixed(2) + ' in';
    $('live-wt').textContent = 'WT ' + (interp('oz', frac) / 16).toFixed(2) + ' lb';
    return frac;
  }

  /* ---------------- boot ---------------- */
  var lastGa = null, nowWk = 0;
  function daily() {
    var now = Date.now();
    var ga = gaDays(now);
    nowWk = renderLive(now);
    if (ga === lastGa) return;
    lastGa = ga;
    renderLights(ga);
    renderTrack(ga);
    renderSize(ga);
    renderChart(nowWk);
  }
  function start() {
    renderChecklist();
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
