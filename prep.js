(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (id) { return document.getElementById(id); };
  var DAY = 864e5;
  var PLATFORMS = { cf: ['Codeforces', '#1a7fd0'], ac: ['AtCoder', '#eef1f7'], lc: ['LeetCode', '#f5b301'] };

  // ---------- page chrome: scroll progress + reveal ----------
  var bar = $('progress');
  function onScroll() {
    var h = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = 'scaleX(' + (h > 0 ? Math.min(1, scrollY / h) : 0) + ')';
  }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  var items = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (en) {
      en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    items.forEach(function (el) { io.observe(el); });
  } else items.forEach(function (el) { el.classList.add('in'); });

  // ---------- date helpers (viewer's local time) ----------
  function key(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function parse(s, endOfDay) { var p = s.split('-'); return new Date(+p[0], p[1] - 1, +p[2], endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0); }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  var fmt = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
  var fmtLong = new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  var monthFmt = new Intl.DateTimeFormat('en-AU', { month: 'short' });

  function chipsFilter(el, attr, cb) {
    el.addEventListener('click', function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      el.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', c === b); });
      cb(b.getAttribute(attr));
    });
    el.querySelectorAll('.chip').forEach(function (c) { c.setAttribute('aria-pressed', c.classList.contains('on')); });
  }

  // ---------- practice heatmap ----------
  var activity = null, platform = 'all';
  var grid = $('heat-grid'), tip = $('tip'), card = document.querySelector('.heat-card');

  function count(c) {
    if (!c) return 0;
    if (platform !== 'all') return c[platform] || 0;
    var n = 0; for (var k in c) n += c[k]; return n;
  }
  function level(n) { return n === 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 9 ? 3 : 4; }

  function drawHeat() {
    var days = activity.days, today = new Date(); today.setHours(0, 0, 0, 0);
    var start = addDays(today, -364);
    start = addDays(start, -((start.getDay() + 6) % 7)); // back to Monday
    var html = '', months = '', total = 0, active = 0, col = 0, lastMonth = -1;
    // size cells so all 53 weeks fit the card; below 9px the card scrolls sideways instead
    var sc = $('heat-scroll'), cols = Math.ceil((today - start) / DAY / 7 + 1e-9);
    var cell = Math.max(9, Math.min(14, Math.floor((sc.clientWidth - 32) / cols) - 3));
    sc.firstElementChild.style.setProperty('--c', cell + 'px');
    var step = cell + 3;
    for (var d = new Date(start); ; d = addDays(d, 1)) {
      var dow = (d.getDay() + 6) % 7;
      if (dow === 0 && d > today) break;
      if (dow === 0) {
        if (d.getMonth() !== lastMonth && d.getDate() <= 7) {
          months +='<span style="left:' + (col * step) + 'px">' + monthFmt.format(d) + '</span>';
          lastMonth = d.getMonth();
        }
        col++;
      }
      if (d > today) { html += '<i class="future"></i>'; continue; }
      var k = key(d), n = count(days[k]);
      total += n; if (n) active++;
      html += '<i class="l' + level(n) + (+d === +today ? ' today' : '') + '" data-k="' + k + '" data-n="' + n + '"></i>';
    }
    grid.innerHTML = html;
    $('heat-months').innerHTML = months;
    $('heat-total').textContent = total + ' submission' + (total === 1 ? '' : 's') + ' in the last year';
    grid.setAttribute('aria-label', 'Practice heatmap: ' + total + ' submissions on ' + active + ' days in the last year');
    sc.scrollLeft = sc.scrollWidth;
  }

  function stats() {
    var days = activity.days, keys = Object.keys(days).filter(function (k) { return count(days[k]) > 0; }).sort();
    var set = {}; keys.forEach(function (k) { set[k] = 1; });
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var cur = 0, d = set[key(today)] ? today : addDays(today, -1);
    while (set[key(d)]) { cur++; d = addDays(d, -1); }
    var best = 0, run = 0, prev = null;
    keys.forEach(function (k) {
      var t = parse(k);
      run = prev && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1;
      if (run > best) best = run; prev = t;
    });
    var yearAgo = key(addDays(today, -364));
    var solved = 0, s = activity.solved || {};
    for (var p in s) if (s[p] && (platform === 'all' || platform === p)) solved += s[p];
    $('st-solved').textContent = solved;
    $('st-active').textContent = keys.filter(function (k) { return k >= yearAgo; }).length;
    $('st-streak').textContent = cur + (cur === 1 ? ' day' : ' days');
    $('st-best').textContent = best + (best === 1 ? ' day' : ' days');
  }

  function showTip(cell) {
    if (!cell || !cell.dataset.k) return hideTip();
    var n = +cell.dataset.n, c = activity.days[cell.dataset.k] || {}, parts = [];
    for (var p in PLATFORMS) if (c[p] && (platform === 'all' || platform === p)) parts.push(PLATFORMS[p][0] + ' ' + c[p]);
    tip.innerHTML = (n ? n + ' submission' + (n === 1 ? '' : 's') : 'No submissions') +
      '<small>' + fmtLong.format(parse(cell.dataset.k)) + (parts.length > 1 ? ' · ' + parts.join(' · ') : '') + '</small>';
    var r = cell.getBoundingClientRect(), cr = card.getBoundingClientRect();
    tip.hidden = false;
    var w = tip.offsetWidth / 2, x = r.left - cr.left + r.width / 2;
    tip.style.left = Math.max(w + 4, Math.min(cr.width - w - 4, x)) + 'px';
    tip.style.top = (r.top - cr.top) + 'px';
  }
  function hideTip() { tip.hidden = true; }

  grid.addEventListener('pointerover', function (e) { if (e.pointerType === 'mouse') showTip(e.target.closest('i')); });
  grid.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') hideTip(); });
  grid.addEventListener('click', function (e) {
    var cell = e.target.closest('i'), sel = grid.querySelector('.sel');
    if (sel) sel.classList.remove('sel');
    if (!cell || cell === sel) return hideTip();
    cell.classList.add('sel'); showTip(cell);
  });
  $('heat-scroll').addEventListener('scroll', hideTip, { passive: true });

  fetch('../data/activity.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (data) {
    activity = data;
    var f = $('heat-filter'), used = {};
    for (var k in data.days) for (var p in data.days[k]) used[p] = 1;
    Object.keys(PLATFORMS).forEach(function (p) {
      if (!used[p]) return;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.dataset.p = p;
      b.innerHTML = '<span class="dot" style="background:' + PLATFORMS[p][1] + '"></span>' + PLATFORMS[p][0];
      f.appendChild(b);
    });
    chipsFilter(f, 'data-p', function (p) { platform = p; hideTip(); drawHeat(); stats(); });
    drawHeat(); stats();
    var h = data.handles || {}, names = [];
    if (h.codeforces && h.codeforces.length) names.push('Codeforces ' + h.codeforces.join(', '));
    if (h.atcoder && h.atcoder.length) names.push('AtCoder ' + h.atcoder.join(', '));
    if (h.leetcode && h.leetcode.length) names.push('LeetCode ' + h.leetcode.join(', '));
    $('heat-updated').textContent = 'Updated ' + fmt.format(new Date(data.generated)) + ' · ' + names.join(' · ');
  }).catch(function () {
    $('heat-updated').textContent = 'Practice data could not be loaded.';
  });
  addEventListener('resize', function () { if (activity) drawHeat(); });

  // ---------- application countdowns ----------
  var programs = [], region = 'all', kind = 'all';

  function phase(p, now) {
    var o = p.opens && parse(p.opens), c = p.closes && parse(p.closes, true);
    if (c && c < now) return { ph: 'past', o: o, c: c };
    if (p.status === 'open' || (o && o <= now)) return { ph: 'open', t: c, o: o, c: c };
    if (o) return { ph: 'soon', t: o, o: o, c: c };
    return { ph: 'past', o: o, c: c };
  }
  function short(ms) {
    var d = Math.floor(ms / DAY), h = Math.floor(ms % DAY / 36e5);
    if (d >= 1) return d + 'd ' + h + 'h';
    return h + 'h ' + Math.floor(ms % 36e5 / 6e4) + 'm';
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var KIND = { 'first-year': 'First-year / early', competition: 'Competition', internship: 'Internship' };

  function visible() {
    var now = new Date();
    return programs.filter(function (p) {
      if (region === 'AU' && p.region !== 'AU') return false;
      if (region === 'intl' && p.region === 'AU') return false;
      if (kind === 'internship' && p.kind !== 'internship') return false;
      if (kind === 'early' && p.kind === 'internship') return false;
      return true;
    }).map(function (p) { var x = phase(p, now); x.p = p; return x; }).sort(function (a, b) {
      var rank = { open: 0, soon: 1, past: 2 };
      if (rank[a.ph] !== rank[b.ph]) return rank[a.ph] - rank[b.ph];
      return (a.t || a.c || a.o || Infinity) - (b.t || b.c || b.o || Infinity);
    });
  }

  function drawPrograms() {
    var now = new Date(), list = visible(), html = '';
    list.forEach(function (x) {
      var p = x.p, est = p.status === 'estimated', approx = est ? '≈ ' : '';
      var big, small;
      if (x.ph === 'open') {
        big = x.t ? short(x.t - now) : 'Open';
        small = x.t ? 'until it closes · ' + approx + fmt.format(x.c) : (est ? 'should be open now (estimated)' : 'open now');
      } else if (x.ph === 'soon') {
        big = short(x.t - now);
        small = 'until it opens · ' + approx + fmt.format(x.o);
      } else { big = 'Closed'; small = x.c ? 'closed ' + fmt.format(x.c) : 'past'; }
      var badge = p.status === 'open' ? '<span class="tag open">Open now</span>'
        : est ? '<span class="tag est">Estimated from last year</span>' : '<span class="tag listed">Listed date</span>';
      html += '<article class="prog' + (x.ph === 'open' ? ' is-open' : '') + (x.ph === 'past' ? ' past' : '') + '">' +
        '<div><div class="co">' + esc(p.company) + '</div><h3>' + esc(p.program) + '</h3>' +
        '<div class="tags"><span class="tag">' + esc(p.region) + '</span><span class="tag">' + (KIND[p.kind] || esc(p.kind)) + '</span>' + badge + '</div></div>' +
        '<div class="when"><b>' + big + '</b><span>' + small + '</span></div>' +
        '<p>' + esc(p.basis) + '</p>' +
        '<a class="src" href="' + esc(p.source) + '" target="_blank" rel="noopener">CHECK SOURCE <span class="arr">↗</span></a>' +
        '</article>';
    });
    $('programs').innerHTML = html || '<div class="empty">Nothing matches these filters.</div>';
    drawNext(list);
  }

  var nextItem = null;
  function drawNext(list) {
    nextItem = list.filter(function (x) { return x.t; })[0] || null;
    var box = $('next');
    if (!nextItem) { box.hidden = true; return; }
    box.hidden = false;
    var p = nextItem.p, est = p.status === 'estimated';
    $('next-kind').textContent = nextItem.ph === 'open' ? 'Open now · closes in' : 'Next to open' + (est ? ' (estimated)' : '');
    $('next-name').textContent = p.company + ' · ' + p.program;
    $('next-date').textContent = (nextItem.ph === 'open' ? 'Closes ' : 'Opens ') + (est ? '≈ ' : '') + fmtLong.format(nextItem.t) +
      (est ? ' · estimated from last year, check the source' : '');
    tick();
  }
  function tick() {
    if (!nextItem) return;
    var ms = Math.max(0, nextItem.t - new Date());
    var parts = [[Math.floor(ms / DAY), 'days'], [Math.floor(ms % DAY / 36e5), 'hrs'], [Math.floor(ms % 36e5 / 6e4), 'min'], [Math.floor(ms % 6e4 / 1e3), 'sec']];
    $('next-clock').innerHTML = parts.map(function (q) { return '<div><b>' + ('0' + q[0]).slice(-2) + '</b><span>' + q[1] + '</span></div>'; }).join('');
  }
  setInterval(tick, 1000);
  setInterval(function () { if (programs.length) drawPrograms(); }, 60000);

  chipsFilter($('f-region'), 'data-v', function (v) { region = v; drawPrograms(); });
  chipsFilter($('f-kind'), 'data-v', function (v) { kind = v; drawPrograms(); });

  fetch('../data/programs.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (data) {
    programs = data.programs;
    $('programs-note').textContent = data.note + ' Last checked ' + fmt.format(parse(data.updated)) + '.';
    drawPrograms();
  }).catch(function () {
    $('programs').innerHTML = '<div class="empty">Program list could not be loaded.</div>';
  });
})();
