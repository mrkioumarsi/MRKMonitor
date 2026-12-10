$(function () {
  const d = document.documentElement;
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }
  };
  function paintTheme(t) {
    d.dataset.theme = t;
    d.style.backgroundColor = t === 'dark' ? '#0d0b1e' : '#f3f0ff';
  }
  paintTheme(store.get('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  $('#mode').on('click', () => {
    const t = d.dataset.theme === 'dark' ? 'light' : 'dark';
    paintTheme(t);
    store.set('theme', t);
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});

  const cfg = $('body').data('cfg') || {};
  let tt;
  const toast = (msg, bad) => {
    $('#toast').text(msg).toggleClass('bad', !!bad).addClass('show');
    clearTimeout(tt);
    tt = setTimeout(() => $('#toast').removeClass('show'), 2800);
  };
  const errs = {
    'Wrong username or password': 'Wrong username or password',
    'Session expired. Reload the page.': 'Session expired. Reload the page.',
    'Authenticator code is wrong': 'Authenticator code is wrong',
    'Hostname and address are required': 'Hostname and address are required',
    'Choose a Linux family': 'Choose a Linux family',
    'Too many attempts': 'Too many attempts'
  };
  function waitPhrase(sec) {
    sec = Math.max(1, +sec || 1);
    let n, one, many;
    if (sec < 3600) { n = Math.ceil(sec / 60); one = 'minute'; many = 'minutes'; }
    else if (sec < 86400) { n = Math.ceil(sec / 3600); one = 'hour'; many = 'hours'; }
    else if (sec < 7 * 86400) { n = Math.ceil(sec / 86400); one = 'day'; many = 'days'; }
    else { n = Math.ceil(sec / (7 * 86400)); one = 'week'; many = 'weeks'; }
    return 'Too many attempts. Try again in ' + n + ' ' + (n === 1 ? one : many) + '.';
  }
  function api(data, opt) {
    const req = {
      url: 'admin/api.php',
      method: 'POST',
      data: data,
      headers: { 'X-CSRF': cfg.csrf },
      dataType: 'json'
    };
    if (opt && opt.file) {
      req.processData = false;
      req.contentType = false;
    }
    return $.ajax(req).fail(x => {
      if (opt && opt.quiet) return;
      const r = x.responseJSON || {};
      let msg = errs[r.error] || r.error || 'Error';
      if (r.wait) msg = waitPhrase(r.wait);
      toast(msg, true);
    });
  }
  const esc = s => $('<i>').text(s == null ? '' : s).html();
  const fb = b => {
    if (!b) return '0 B';
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    b = +b;
    while (b >= 1024 && i < 4) { b /= 1024; i++; }
    return b.toFixed(i ? 1 : 0) + ' ' + u[i];
  };
  const pc = (u, t) => t ? Math.round(u / t * 100) : 0;
  const ago = t => {
    if (!t) return '—';
    const s = Math.floor(Date.now() / 1000) - t;
    if (s < 60) return s + 's ago';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    return Math.floor(s / 3600) + 'h ago';
  };
  const uptime = (s, seen) => {
    let n = Math.max(0, +s || 0);
    const extra = seen ? Math.floor(Date.now() / 1000) - (+seen || 0) : 0;
    if (extra > 0 && extra < 20) n += extra;
    const d0 = Math.floor(n / 86400), h = Math.floor(n % 86400 / 3600), m = Math.floor(n % 3600 / 60), sec = Math.floor(n % 60);
    return (d0 ? d0 + 'd ' : '') + h + 'h ' + m + 'm ' + sec + 's';
  };
  const bar = (label, p, extra) => '<div class="meter"><div class="t"><span>' + label + '</span><span>' + (extra || (p + '%')) + '</span></div><div class="b"><i class="' + (p >= 90 ? 'c' : p >= 75 ? 'w' : '') + '" style="width:' + Math.max(0, Math.min(100, p)) + '%"></i></div></div>';
  const AV = { online: 'Available', off: 'Offline', stopped: 'Stopped', down: 'Unreachable', pending: 'Waiting' };
  const installCmd = (base, key) => 'curl -fsSL "' + base + '/agent/setup.php?key=' + key + '&every=2" | sudo bash';
  const agentCmdBase = ['sudo mrkmonitor --status', 'sudo mrkmonitor --update', 'sudo mrkmonitor --uninstall', 'sudo mrkmonitor --stop', 'sudo mrkmonitor --start'];
  function copyText(text) {
    const ok = () => toast('Copied');
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(ok).catch(() => copyFallback(text));
      return;
    }
    copyFallback(text);
    function copyFallback(value) {
      const el = document.createElement('textarea');
      el.value = value;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.left = '-9999px';
      document.body.appendChild(el);
      el.select();
      try { document.execCommand('copy'); ok(); } catch (e) { toast('Copy failed', true); }
      el.remove();
    }
  }

  function setNav(open) {
    $('body').toggleClass('nav-open', open);
    $('#menu').attr({ 'aria-expanded': open ? 'true' : 'false', 'aria-label': open ? 'Close' : 'Menu' });
    if (open) $('body').trigger('mrk-nav');
  }
  $('#menu').attr('aria-label', 'Menu').on('click', () => setNav(!$('body').hasClass('nav-open')));

  if ($('#login').length) {
    $('#login').on('submit', function (e) {
      e.preventDefault();
      const $f = $(this);
      api($f.serialize() + '&action=login').done(r => {
        if (r.need_code) {
          $('#code-row').prop('hidden', false).find('input').prop('required', true).trigger('focus');
          $f.find('[type=submit]').text('Verify');
          return;
        }
        location.reload();
      }).fail(x => {
        const r = x.responseJSON || {};
        if (r.need_code) $('#code-row').prop('hidden', false);
        if (r.wait) {
          $('#lock').prop('hidden', false).text(waitPhrase(r.wait));
          $f.find('[type=submit]').prop('disabled', true);
        }
      });
    });
    return;
  }

  function field(name, label, value) {
    return $('<label class="f">').append($('<span>').text(label), $('<input>').attr({ name: name, value: value || '' }));
  }
  const SERIES = {
    cpu: ['CPU', '#6c5ce7'],
    mem: ['RAM', '#00b4d8'],
    disk: ['Disk', '#e08a00'],
    swap: ['Swap', '#a855f7'],
    load: ['Load', '#5d5b78']
  };
  const NIC_COLORS = ['#1f9d55', '#14964c', '#3ecf7a', '#0f7a40', '#67d99a', '#0b5e32', '#8ee4b3', '#127a45'];
  let histKey = 'all';
  let histRange = 'live';
  let histData = [];
  let histFrom = 0;
  let histTo = 0;
  let histGap = 0;
  let trendPts = [];
  let trendGeom = null;
  let nicNames = [];
  let nicPick = '';
  let trendWait = false;
  function smooth(c, pts) {
    c.moveTo(pts[0].x, pts[0].y);
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2] || p2;
      c.bezierCurveTo(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6, p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6, p2.x, p2.y);
    }
  }
  function seriesSpec() {
    const spec = [
      ['mem', SERIES.mem[1]],
      ['cpu', SERIES.cpu[1]],
      ['disk', SERIES.disk[1]],
      ['swap', SERIES.swap[1]]
    ];
    nicNames.forEach((name, i) => spec.push(['nic:' + name, NIC_COLORS[i % NIC_COLORS.length]]));
    spec.push(['load', SERIES.load[1]]);
    return spec;
  }
  function nicScale(data, name) {
    let maxU = 0, maxB = 0;
    data.forEach(p => {
      const row = p.nics && p.nics[name];
      if (!row) return;
      maxU = Math.max(maxU, +row.u || 0);
      maxB = Math.max(maxB, +row.b || 0);
    });
    return { maxU: maxU, maxB: maxB };
  }
  function pointY(p, key, scales) {
    if (key.indexOf('nic:') === 0) {
      const name = key.slice(4);
      const row = (p.nics && p.nics[name]) || {};
      const scale = scales[name] || { maxU: 0, maxB: 0 };
      if (scale.maxU > 0) return +row.u || 0;
      if (scale.maxB > 0) return Math.max(0, Math.min(100, (+row.b || 0) / scale.maxB * 100));
      return 0;
    }
    return +p[key] || 0;
  }
  function drawTrend() {
    const canvas = document.getElementById('trend');
    if (!canvas) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight || 220;
    if (w < 20) {
      if (!trendWait) {
        trendWait = true;
        requestAnimationFrame(() => { trendWait = false; drawTrend(); });
      }
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const data = histData || [];
    const spec = seriesSpec();
    const keys = histKey === 'all' ? spec : spec.filter(s => s[0] === histKey);
    const scales = {};
    nicNames.forEach(name => { scales[name] = nicScale(data, name); });
    const pad = { t: 10, r: 0, b: 10, l: 0 };
    const iw = w - pad.l - pad.r;
    const ih = h - pad.t - pad.b;
    const base = pad.t + ih;
    c.save();
    c.strokeStyle = 'rgba(127,127,140,.38)';
    c.fillStyle = 'rgba(127,127,140,.9)';
    c.lineWidth = 1;
    c.font = '10px sans-serif';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    [100, 75, 50, 25, 0].forEach(pct => {
      const y = pad.t + ih - (pct / 100) * ih;
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(w, y);
      c.stroke();
      c.fillText(String(pct), 6, y);
    });
    c.restore();
    paintTicks(data);
    if (!data.length) {
      trendPts = [];
      trendGeom = null;
      hideTrendTip();
      return;
    }
    const span = Math.max(1, (histTo || 0) - (histFrom || 0));
    const xOf = (p, i) => histTo > histFrom
      ? pad.l + (((+p.t || histFrom) - histFrom) / span) * iw
      : pad.l + (data.length === 1 ? 0 : i / (data.length - 1)) * iw;
    const gap = histGap || (histRange === 'live' ? 8 : 1);
    trendPts = data.map((p, i) => ({ t: +p.t || 0, x: xOf(p, i), row: p }));
    trendGeom = { padL: pad.l, iw: iw, from: histFrom, to: histTo, gap: gap };
    keys.forEach(item => {
      const key = item[0];
      const color = item[1];
      const segs = [];
      let cur = [];
      let prev = 0;
      data.forEach((p, i) => {
        const t = +p.t || 0;
        if (prev && t - prev > gap) {
          if (cur.length) segs.push(cur);
          cur = [];
        }
        prev = t || prev;
        cur.push({ x: xOf(p, i), y: pad.t + ih - (Math.max(0, Math.min(100, pointY(p, key, scales))) / 100) * ih });
      });
      if (cur.length) segs.push(cur);
      segs.forEach(pts => {
        if (pts.length === 1) {
          c.beginPath();
          c.fillStyle = color;
          c.arc(pts[0].x, pts[0].y, 2.2, 0, Math.PI * 2);
          c.fill();
          return;
        }
        if (histKey !== 'all') {
          const fade = c.createLinearGradient(0, pad.t, 0, base);
          fade.addColorStop(0, color + 'f2');
          fade.addColorStop(0.42, color + 'a8');
          fade.addColorStop(1, color + '00');
          c.beginPath();
          smooth(c, pts);
          c.lineTo(pts[pts.length - 1].x, base);
          c.lineTo(pts[0].x, base);
          c.closePath();
          c.fillStyle = fade;
          c.fill();
        }
        c.beginPath();
        smooth(c, pts);
        c.strokeStyle = color;
        c.lineWidth = 2.4;
        c.lineJoin = 'round';
        c.lineCap = 'round';
        c.stroke();
      });
    });
  }
  function tickText(ts) {
    const opt = { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: '2-digit', hourCycle: 'h23' };
    if (cfg.tz) opt.timeZone = cfg.tz;
    let parts;
    try {
      parts = new Intl.DateTimeFormat('en-GB', opt).formatToParts(new Date(ts * 1000));
    } catch (e) {
      delete opt.timeZone;
      parts = new Intl.DateTimeFormat('en-GB', opt).formatToParts(new Date(ts * 1000));
    }
    const g = {};
    parts.forEach(p => { g[p.type] = p.value; });
    const hm = (g.hour || '00') + ':' + (g.minute || '00');
    if (histRange === 'live' || histRange === '1h' || histRange === '1d') return hm;
    if (histRange === '6m') return (g.month || '') + '/' + (g.year || '');
    return (g.day || '') + '/' + (g.month || '');
  }
  function paintTicks(data) {
    const box = document.getElementById('ticks');
    if (!box) return;
    let times = [];
    if (histTo > histFrom) {
      const n = histRange === 'live' ? 5 : 3;
      for (let i = 0; i < n; i++) times.push(Math.round(histFrom + (histTo - histFrom) * (i / (n - 1))));
    } else times = (data || []).map(p => +p.t || 0).filter(Boolean);
    if (!times.length) {
      box.textContent = '';
      return;
    }
    const n = Math.min(histRange === 'live' ? 5 : 3, times.length);
    box.innerHTML = '';
    for (let i = 0; i < n; i++) {
      const idx = n === 1 ? 0 : Math.round(i * (times.length - 1) / (n - 1));
      const span = document.createElement('span');
      span.textContent = tickText(times[idx]);
      box.appendChild(span);
    }
  }
  function fillSeries() {
    const sel = document.getElementById('series');
    if (!sel) return;
    const want = ['all', 'mem', 'cpu', 'disk', 'swap'].concat(nicNames.map(n => 'nic:' + n)).concat(['load']);
    const labels = { all: 'All', mem: 'RAM', cpu: 'CPU', disk: 'Disk', swap: 'Swap', load: 'Load' };
    nicNames.forEach(n => { labels['nic:' + n] = n; });
    if (sel.getAttribute('data-opts') === want.join('|')) {
      sel.value = histKey;
      return;
    }
    sel.setAttribute('data-opts', want.join('|'));
    sel.innerHTML = '';
    want.forEach(v => {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = labels[v];
      sel.appendChild(o);
    });
    if (want.indexOf(histKey) < 0) histKey = 'all';
    sel.value = histKey;
  }
  function drawQr(box, text) {
    if (!box || !text || typeof qrcode !== 'function') return;
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const cell = 4, margin = 2, n = q.getModuleCount();
    const size = n * cell + margin * 2;
    let marks = '';
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        if (!q.isDark(row, col)) continue;
        marks += '<rect x="' + (col * cell + margin) + '" y="' + (row * cell + margin) + '" width="4" height="4" fill="#111"/>';
      }
    }
    box.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '"><rect width="100%" height="100%" fill="#fff"/>' + marks + '</svg>';
  }

  function askCode(title, done) {
    const $box = $('<div class="modal">').append($('<form class="glass pad help">').append(
      $('<h2>').text(title),
      $('<p class="muted">').text('Enter the 6-digit code from Google Authenticator.'),
      field('code', 'Authenticator code', ''),
      $('<div class="btns">').append(
        $('<button class="btn pri" type="submit">').text('Confirm'),
        $('<button class="btn" type="button" id="cx">').text('Cancel')
      )
    ));
    $box.find('input').attr({ inputmode: 'numeric', autocomplete: 'one-time-code', required: true });
    $box.on('click', e => { if (e.target === $box[0]) $box.remove(); });
    $box.find('#cx').on('click', () => $box.remove());
    $box.find('form').on('submit', function (e) {
      e.preventDefault();
      done($box.find('[name=code]').val(), $box);
    });
    $('body').append($box);
  }

  let current = null;
  let viewGen = 0;
  let svcManage = false;
  let svcFind = '';
  let logAsked = false;
  let logWait = 0;
  let logFiles = [];
  let logFileSig = null;
  let logListed = false;
  let logShown = 0;
  let logOpen = false;
  let logWant = 0;
  let termBox = null;
  let termFit = null;
  let termTimer = 0;
  let termLive = false;
  let termPulling = false;
  let termNote = '';
  let termFilled = false;
  let termEdit = false;
  let termKnown = false;
  let termBuf = '';
  let termBusy = false;
  let termWait = 0;
  let termLatch = { ctrl: false, alt: false, shift: false };
  let termHoldWait = 0;
  let termHoldTimer = 0;
  let termLayTimer = 0;
  let termLayoutBound = false;
  let termDowns = {};
  let svcSig = '';
  let svcPickSig = '';
  let svcDrag = null;
  let watchHold = null;
  let monHold = null;
  let watchReq = 0;
  let srvTab = 'svc';
  function syncInstall() {
    const key = ($('#skey').text() || '').trim();
    const base = (current && current.base) || '';
    $('#icmd').text(key && base ? installCmd(base, key) : '');
  }
  function rate(b) {
    b = +b || 0;
    const u = ['B/s', 'KB/s', 'MB/s', 'GB/s'];
    let i = 0;
    while (b >= 1024 && i < 3) { b /= 1024; i++; }
    return (i ? b.toFixed(1) : Math.round(b)) + ' ' + u[i];
  }
  function namesOf(m) {
    const out = [];
    ((m && m.nics) || []).forEach(n => {
      const name = String((n && n.name) || '');
      if (name && name !== 'none' && out.indexOf(name) < 0) out.push(name);
    });
    return out;
  }
  function useNics(m) {
    const names = namesOf(m);
    if (!nicPick || names.indexOf(nicPick) < 0) nicPick = names[0] || '';
    nicNames = names;
    return names;
  }
  function pickedNic(m) {
    const rows = (m && m.nics) || [];
    for (let i = 0; i < rows.length; i++) if (rows[i].name === nicPick) return rows[i];
    return rows[0] || null;
  }
  function netPct(m) {
    if (!m) return 0;
    let mbps = +(m.mbps != null ? m.mbps : m.net_mbps) || 0;
    if (mbps <= 0) mbps = 1000;
    const rx = +(m.rx != null ? m.rx : m.net_rx) || 0;
    const tx = +(m.tx != null ? m.tx : m.net_tx) || 0;
    const bps = Math.max(0, rx + tx);
    return Math.max(0, Math.min(100, bps * 8 / (mbps * 1000000) * 100));
  }
  function paintNet(m) {
    const $g = $('#sbody [data-k=net]');
    if (!$g.length || !m) return;
    const names = useNics(m);
    const nic = pickedNic(m);
    const rx = nic ? (+nic.rx || 0) : 0;
    const tx = nic ? (+nic.tx || 0) : 0;
    const at = Math.max(0, names.indexOf(nicPick));
    $g.find('.mid i').css('color', NIC_COLORS[at % NIC_COLORS.length]);
    setGauge($g, netPct(nic), rate(rx + tx), null, '#1f9d55');
    const sig = names.join('|');
    const $small = $g.find('small');
    if ($small.attr('data-sig') !== sig) {
      let pick = '';
      if (names.length > 1) {
        pick = '<button class="nicbtn" type="button" aria-label="Choose adapter"><i></i></button><ul class="nicmenu" hidden>'
          + names.map(n => '<li><button type="button" data-nic="' + esc(n) + '">' + esc(n) + '</button></li>').join('')
          + '</ul>';
      }
      $small.attr('data-sig', sig).html('<span class="nicrow"><span class="niclab"></span>' + pick + '</span>');
    }
    $small.css('color', 'var(--tx)');
    $small.find('.niclab').text(nic ? nic.name : '');
    $small.find('.nicmenu button').removeClass('on').filter(function () { return $(this).attr('data-nic') === nicPick; }).addClass('on');
  }
  function liveBody() {
    return '<div class="trendbox"><canvas class="trend" id="trend"></canvas><div class="trendhair" id="trendhair"></div><div class="ticks" id="ticks"></div><div class="trendwait" id="trendwait">Waiting for the first report</div></div>'
      + '<div class="chartop"><select id="series"></select><select id="range"><option value="live">Live</option><option value="1h">1 hour</option><option value="1d">1 day</option><option value="1w">1 week</option><option value="1m">1 month</option><option value="6m">6 months</option></select></div>'
      + '<div class="sgauges">'
      + gaugeBox('mem', 'fa-memory', 'RAM')
      + gaugeBox('cpu', 'fa-microchip', 'CPU')
      + gaugeBox('disk', 'fa-hard-drive', 'Disk')
      + gaugeBox('swap', 'fa-right-left', 'Swap')
      + gaugeBox('net', 'fa-network-wired', 'Network')
      + gaugeBox('load', 'fa-gauge-high', 'Load')
      + '</div>';
  }
  function tipHtml(row) {
    const names = { mem: 'RAM', cpu: 'CPU', disk: 'Disk', swap: 'Swap', load: 'Load' };
    const keys = histKey === 'all' ? seriesSpec() : seriesSpec().filter(s => s[0] === histKey);
    let html = '<time>' + tickText(+row.t || 0) + '</time>';
    keys.forEach(item => {
      const key = item[0];
      if (key.indexOf('nic:') === 0) {
        const nic = row.nics && row.nics[key.slice(4)];
        if (!nic) return;
        const val = (+nic.u || 0) > 0 ? (+nic.u).toFixed(1) + '%' : rate(+nic.b || 0);
        html += '<div><i style="background:' + item[1] + '"></i><span>' + esc(key.slice(4)) + '</span><b>' + val + '</b></div>';
        return;
      }
      html += '<div><i style="background:' + item[1] + '"></i><span>' + names[key] + '</span><b>' + (+row[key] || 0).toFixed(1) + '%</b></div>';
    });
    return html;
  }
  function hideTrendTip() {
    $('#trendtip, #trendhair').removeClass('on');
  }
  function showTrendTip(e) {
    const g = trendGeom;
    const canvas = e.currentTarget;
    if (!g || !trendPts.length) { hideTrendTip(); return; }
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    if (x < g.padL || x > g.padL + g.iw) { hideTrendTip(); return; }
    const span = Math.max(1, (g.to || 0) - (g.from || 0));
    const t = g.to > g.from ? g.from + ((x - g.padL) / g.iw) * span : 0;
    let best = null;
    let bestD = 1e15;
    trendPts.forEach(pt => {
      const d = g.to > g.from ? Math.abs(pt.t - t) : Math.abs(pt.x - x);
      if (d < bestD) { best = pt; bestD = d; }
    });
    const limit = g.to > g.from ? Math.max(1, g.gap / 2) : 24;
    if (!best || bestD > limit) { hideTrendTip(); return; }
    const $tip = $('#trendtip');
    if (!$tip.length) $('body').append('<div class="trendtip" id="trendtip"></div>');
    const $box = $('#trendtip');
    $box.html(tipHtml(best.row)).addClass('on');
    const tw = $box.outerWidth();
    const th = $box.outerHeight();
    let left = e.clientX + 14;
    let top = e.clientY + 16;
    if (left + tw > window.innerWidth - 8) left = e.clientX - tw - 14;
    if (top + th > window.innerHeight - 8) top = e.clientY - th - 16;
    $box.css({ left: left, top: top });
    const host = canvas.parentElement.getBoundingClientRect();
    $('#trendhair').css({ left: (rect.left - host.left) + best.x }).addClass('on');
  }
  function paintUptime(s) {
    const $u = $('#m-up').removeClass('bad warn mut ok').removeData('base');
    const $seen = $('#m-seen');
    if (s.status === 'down') {
      $u.addClass('bad').data('st', 'down').text('Unreachable');
      $seen.text(s.last_seen ? 'Last report ' + ago(s.last_seen) : '');
      return;
    }
    if (s.status === 'stopped') {
      $u.addClass('warn').data('st', 'stopped').text('Stopped');
      $seen.text('The agent was stopped');
      return;
    }
    if (s.status === 'off') {
      $u.addClass('mut').data('st', 'off').text('Offline');
      $seen.text('The server is powered off');
      return;
    }
    if (s.status !== 'online' || !s.m) {
      $u.addClass('mut').data('st', 'pending').text('Waiting');
      $seen.text('No report yet');
      return;
    }
    $u.addClass('ok').data({ base: s.m.uptime, seen: s.last_seen, st: 'online' }).text(uptime(s.m.uptime, s.last_seen));
    $seen.text(s.last_seen ? 'Last report ' + ago(s.last_seen) : '');
  }
  function sameList(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  function showTab(k) {
    const same = srvTab === k && $('#pane-' + k).length && !$('#pane-' + k).attr('hidden');
    srvTab = k;
    if (same) return;
    $('#tabs button').each(function () {
      const on = $(this).attr('data-tab') === k;
      $(this).toggleClass('on', on).attr('aria-selected', on ? 'true' : 'false');
    });
    $('.tabpane').each(function () {
      if (this.id === 'pane-' + k) $(this).removeAttr('hidden');
      else $(this).attr('hidden', true);
    });
    if (k === 'log' && !logAsked) {
      logAsked = true;
      askLog('list', '');
    }
    if (k === 'term') {
      ensureTerm();
      termLayoutSoon();
    } else termFull(false);
  }
  function paintCmds() {
    const key = ($('#skey').text() || '').trim();
    const lines = ['sudo mrkmonitor --newkey ' + key].concat(agentCmdBase);
    const $box = $('#ocmds');
    if ($box.children().length !== lines.length) {
      $box.empty();
      lines.forEach(line => {
        $box.append($('<div class="cmdrow">').append(
          $('<code class="sel">').text(line),
          $('<button class="btn" type="button">').attr('aria-label', 'Copy').html('<i class="fa-solid fa-copy"></i>').on('click', function () {
            copyText($(this).siblings('code').text());
          })
        ));
      });
      return;
    }
    $box.children().each(function (i) { $(this).children('code').text(lines[i]); });
  }
  function saveWatch(names) {
    const req = ++watchReq;
    watchHold = names.slice();
    api({ action: 'watch', id: cfg.id, names: names.join(',') }).done(() => {
      if (req !== watchReq) return;
      if (current) current.watch = names.slice();
    }).fail(() => {
      if (req !== watchReq) return;
      watchHold = null;
      svcSig = '';
      if (current) paintSvc(current);
    });
  }
  function pctShort(v) {
    if (v == null || v < 0 || v === '') return '—';
    const n = Math.round(+v * 10) / 10;
    return (n >= 10 ? String(Math.round(n)) : String(n).replace(/\.0$/, '')) + '%';
  }
  function watchNow() {
    if (watchHold) return watchHold;
    return current && Array.isArray(current.watch) ? current.watch : [];
  }
  function rowOrder() {
    const visible = $('#svc .svcrow').map(function () { return $(this).attr('data-unit'); }).get();
    const rest = watchNow().filter(n => visible.indexOf(n) < 0);
    return visible.concat(rest);
  }
  function paintSvc(s) {
    const blank = s.status === 'down' || s.status === 'pending' || !s.m;
    const failed = blank ? [] : (s.failed || []);
    const services = blank ? [] : (s.services || []);
    const serverWatch = Array.isArray(s.watch) ? s.watch : [];
    if (watchHold && sameList(watchHold, serverWatch)) watchHold = null;
    const watch = watchHold ? watchHold : serverWatch;
    const use = {};
    if (s.status === 'online' && s.m) (s.svc || []).forEach(row => { if (row && row.name) use[row.name] = row; });
    const rows = [];
    watch.forEach(name => {
      if (services.indexOf(name) >= 0) rows.push({ name: name, state: 'up', cpu: use[name] ? use[name].cpu : -1, mem: use[name] ? use[name].mem : -1 });
      else if (failed.indexOf(name) >= 0) rows.push({ name: name, state: 'down', cpu: -1, mem: -1 });
    });
    const shownS = rows.filter(r => r.state === 'up').length;
    const shownF = rows.filter(r => r.state === 'down').length;
    $('#m-svc-n').text(String(shownS));
    $('#m-fail').text(String(shownF));
    let note = '';
    if (s.status === 'down') note = 'Unreachable';
    else if (!s.m) note = 'Waiting for the first report';
    else if (!rows.length) note = (services.length || failed.length) ? 'No service selected for monitoring. Use Manage to turn services on.' : 'No services reported';
    $('#svc-empty').text(note);
    const sig = rows.map(r => r.state + ' ' + r.name).join('\n');
    if (!svcDrag && sig !== svcSig) {
      svcSig = sig;
      const $list = $('#svc').empty();
      rows.forEach(r => {
        const $meta = $('<span class="meta">');
        if (r.state === 'up') {
          $meta.append($('<b class="up">').text('Up'), document.createTextNode(' '), $('<em>').text('CPU'), document.createTextNode(' '), $('<b class="cpu">').text(pctShort(r.cpu)), document.createTextNode(' '), $('<em>').text('RAM'), document.createTextNode(' '), $('<b class="mem">').text(pctShort(r.mem)));
        } else {
          $meta.append($('<b class="down">').text('Down'));
        }
        $list.append($('<div class="svcrow">').attr('data-unit', r.name).append(
          $('<b class="nm">').text(r.name),
          $meta,
          $('<button class="sgrip" type="button" aria-label="Reorder">').html('<i class="fa-solid fa-ellipsis-vertical"></i>')
        ));
      });
    } else if (sig === svcSig) {
      rows.forEach(r => {
        if (r.state !== 'up') return;
        const $row = $('#svc .svcrow').filter(function () { return $(this).attr('data-unit') === r.name; });
        $row.find('.cpu').text(pctShort(r.cpu));
        $row.find('.mem').text(pctShort(r.mem));
      });
    }
    const all = [];
    failed.forEach(x => { if (all.indexOf(x) < 0) all.push(x); });
    services.forEach(x => { if (all.indexOf(x) < 0) all.push(x); });
    const pickSig = (svcManage ? '1' : '0') + '\0' + all.join('\n') + '\0' + watch.join('\n');
    if (pickSig !== svcPickSig) {
      svcPickSig = pickSig;
      const $box = $('#svc-pick').empty();
      if (!all.length) {
        const pickNote = s.status === 'down' ? 'Unreachable' : (!s.m ? 'Waiting for the first report' : 'No services reported');
        $box.append($('<p class="muted">').text(pickNote));
      } else {
        $box.append($('<input id="svc-find" type="search" placeholder="Search services" dir="ltr" autocomplete="off">').val(svcFind));
      }
      const $list = $('<div class="picklist">');
      all.forEach(name => {
        $list.append($('<div class="pickrow">').toggleClass('fail', failed.indexOf(name) >= 0).append(
          $('<span class="pickname">').text(name),
          $('<label class="sw svcsw">').append(
            $('<input type="checkbox">').prop('checked', watch.indexOf(name) >= 0).attr('data-unit', name),
            $('<i>')
          )
        ));
      });
      if (all.length) $box.append($list);
      filterSvc();
    }
    $('#svc-manage').text(svcManage ? 'Done' : 'Manage').toggleClass('on', svcManage);
    $('#svc, #svc-empty').toggle(!svcManage);
    $('#svc-pick').toggleClass('on', svcManage);
  }
  function filterSvc() {
    const q = svcFind.trim().toLowerCase();
    let shown = 0;
    $('#svc-pick .pickrow').each(function () {
      const hit = !q || $(this).find('.pickname').text().toLowerCase().indexOf(q) >= 0;
      $(this).toggleClass('gone', !hit);
      if (hit) shown++;
    });
    let $none = $('#svc-pick .nomatch');
    if (q && !shown && $('#svc-pick .pickrow').length) {
      if (!$none.length) $none = $('<p class="muted nomatch">').text('No matching services').appendTo('#svc-pick');
      $none.removeAttr('hidden');
    } else if ($none.length) {
      $none.attr('hidden', true);
    }
  }
  function logLines() {
    let n = parseInt($('#log-n').val(), 10);
    if (!n || n < 1) n = 50;
    if (n > 500) n = 500;
    return n;
  }
  function askLog(op, path) {
    if (!cfg.id) return;
    path = (path || '').trim();
    if (op === 'tail' && !path) {
      $('#log-status').text('Enter a log file path.');
      return;
    }
    if (op === 'tail') { logOpen = true; logWant = 0; }
    $('#log-status').text('Waiting for the agent…');
    api({ action: 'log', id: cfg.id, op: op, path: path, n: String(logLines()) }).done(r => {
      logWait = r.id || 0;
      if (op === 'tail') logWant = logWait;
    }).fail(xhr => {
      logWait = 0;
      let msg = 'Could not request the log';
      try { msg = JSON.parse(xhr.responseText).error || msg; } catch (e) {}
      $('#log-status').text(msg);
    });
  }
  function paintLog(s) {
    if (!$('#log-files').length) return;
    const done = s.log && typeof s.log === 'object' ? s.log : null;
    if (logWait && done && done.id === logWait) {
      logWait = 0;
      if (done.op === 'tail') logWant = done.id;
    }
    if (done && done.op === 'list' && Array.isArray(done.files)) {
      logFiles = done.files.slice();
      logListed = true;
    }
    const sig = logFiles.join('\n');
    if (logListed && sig !== logFileSig) {
      logFileSig = sig;
      const $files = $('#log-files').empty();
      if (!logFiles.length) $files.append($('<p class="muted logempty">').text('No log files reported'));
      let dir = '';
      logFiles.forEach(p => {
        const cut = p.lastIndexOf('/');
        const folder = cut > 0 ? p.slice(0, cut) : '/';
        const name = p.slice(cut + 1);
        if (folder !== dir) {
          dir = folder;
          $files.append($('<div class="logdir">').text(folder));
        }
        $files.append($('<button type="button" class="logf">').attr('data-path', p).toggleClass('on', !!(done && done.op === 'tail' && done.path === p)).append(
          $('<i class="fa-solid fa-file-lines" aria-hidden="true">'),
          $('<span>').text(name)
        ));
      });
    } else {
      $('#log-files .logf').each(function () {
        $(this).toggleClass('on', !!(done && done.op === 'tail' && done.path === $(this).attr('data-path')));
      });
    }
    const viewing = logOpen && done && done.op === 'tail' && done.id === logWant && !logWait;
    $('#log-files').prop('hidden', viewing);
    $('#log-pane').prop('hidden', !viewing);
    if (viewing && done.id !== logShown) {
      logShown = done.id;
      const lines = done.lines || [];
      $('#log-name').text(done.path || '');
      $('#log-meta').text(done.err ? '' : (lines.length + (lines.length === 1 ? ' line' : ' lines')));
      $('#log-view').text(done.err ? done.err : (lines.length ? lines.join('\n') : '(empty)'));
    }
    if (logWait) $('#log-status').text('Waiting for the agent…');
    else if ($('#log-status').text() === 'Waiting for the agent…') $('#log-status').text('');
  }
  function bytesB64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function b64Bytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => reject();
      document.body.appendChild(s);
    });
  }
  function ensureXterm() {
    if (window.Terminal && window.FitAddon) return Promise.resolve();
    if (!document.querySelector('link[data-xterm]')) {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = 'assets/vendor/xterm.css?v=67';
      css.setAttribute('data-xterm', '1');
      document.head.appendChild(css);
    }
    return loadScript('assets/vendor/xterm.js?v=67').then(() => loadScript('assets/vendor/xterm-addon-fit.js?v=67'));
  }
  function termSize() {
    if (!termFit || !termBox) return { cols: 80, rows: 24 };
    termFit.fit();
    return { cols: termBox.cols || 80, rows: termBox.rows || 24 };
  }
  function termSend(data) {
    if (!termLive || !cfg.id || data == null || data === '') return;
    termBuf += data;
    if (termBusy || termWait) return;
    termWait = setTimeout(termFlush, 16);
  }
  function termFlush() {
    termWait = 0;
    if (termBusy || !termBuf || !termLive || !cfg.id) return;
    termBusy = true;
    const body = bytesB64(termBuf);
    termBuf = '';
    api({ action: 'term_in', id: cfg.id, b: body }, { quiet: true }).always(() => {
      termBusy = false;
      if (termBuf) termFlush();
    });
  }
  function paintLatch() {
    ['ctrl', 'alt', 'shift'].forEach(k => {
      const on = !!termLatch[k];
      $('#term-keys [data-k="' + k + '"]').toggleClass('on', on).attr('aria-pressed', on ? 'true' : 'false');
    });
  }
  function clearLatch() {
    termLatch.ctrl = false;
    termLatch.alt = false;
    termLatch.shift = false;
    paintLatch();
  }
  function termModNum() {
    let n = 1;
    if (termLatch.shift) n += 1;
    if (termLatch.alt) n += 2;
    if (termLatch.ctrl) n += 4;
    return n;
  }
  function termAppCursor() {
    try { return !!(termBox && termBox.modes && termBox.modes.applicationCursorKeysMode); } catch (e) { return false; }
  }
  function termSeq(name) {
    const mod = termModNum();
    const app = termAppCursor();
    if (name === 'esc') return '\x1b';
    if (name === 'tab') return termLatch.shift ? '\x1b[Z' : '\t';
    if (name === 'bs') return '\x7f';
    if (name === 'enter') return '\r';
    if (name === 'intr') return '\x03';
    const arrow = { up: 'A', down: 'B', right: 'C', left: 'D' };
    if (arrow[name]) {
      if (mod === 1 && app) return '\x1bO' + arrow[name];
      if (mod === 1) return '\x1b[' + arrow[name];
      return '\x1b[1;' + mod + arrow[name];
    }
    if (name === 'home' || name === 'end') {
      const letter = name === 'home' ? 'H' : 'F';
      if (mod === 1 && app) return '\x1bO' + letter;
      if (mod === 1) return '\x1b[' + letter;
      return '\x1b[1;' + mod + letter;
    }
    if (name === 'pgup' || name === 'pgdn' || name === 'del') {
      const code = name === 'pgup' ? '5' : (name === 'pgdn' ? '6' : '3');
      if (mod === 1) return '\x1b[' + code + '~';
      return '\x1b[' + code + ';' + mod + '~';
    }
    const fn = /^f(\d+)$/.exec(name);
    if (!fn) return '';
    const n = parseInt(fn[1], 10);
    if (n >= 1 && n <= 4) {
      const letter = 'PQRS'[n - 1];
      if (mod === 1) return '\x1bO' + letter;
      return '\x1b[1;' + mod + letter;
    }
    const code = { 5: 15, 6: 17, 7: 18, 8: 19, 9: 20, 10: 21, 11: 23, 12: 24 }[n];
    if (!code) return '';
    if (mod === 1) return '\x1b[' + code + '~';
    return '\x1b[' + code + ';' + mod + '~';
  }
  function termApplyLatch(data) {
    if (!data || (!termLatch.ctrl && !termLatch.alt && !termLatch.shift)) return data;
    const named = {
      '\x1b[A': 'up', '\x1b[B': 'down', '\x1b[C': 'right', '\x1b[D': 'left',
      '\x1bOA': 'up', '\x1bOB': 'down', '\x1bOC': 'right', '\x1bOD': 'left',
      '\x1b[H': 'home', '\x1b[F': 'end', '\x1bOH': 'home', '\x1bOF': 'end',
      '\x1b[5~': 'pgup', '\x1b[6~': 'pgdn', '\t': 'tab'
    };
    if (named[data]) {
      const seq = termSeq(named[data]);
      clearLatch();
      return seq;
    }
    if (data.charCodeAt(0) < 32 || data === '\x7f' || Array.from(data).length !== 1) {
      clearLatch();
      return data;
    }
    let out = data;
    if (termLatch.shift && out >= 'a' && out <= 'z') out = out.toUpperCase();
    if (termLatch.ctrl) {
      const c = out.charCodeAt(0);
      if (c >= 65 && c <= 90) out = String.fromCharCode(c - 64);
      else if (c >= 97 && c <= 122) out = String.fromCharCode(c - 96);
      else if (out === ' ') out = '\u0000';
    }
    if (termLatch.alt) out = '\x1b' + out;
    clearLatch();
    return out;
  }
  function focusTerm() {
    if (!termBox) return;
    const ta = termBox.textarea;
    if (ta) {
      ta.setAttribute('autocapitalize', 'off');
      ta.setAttribute('autocomplete', 'off');
      ta.setAttribute('autocorrect', 'off');
      ta.setAttribute('spellcheck', 'false');
      ta.setAttribute('enterkeyhint', 'send');
      ta.style.fontSize = '16px';
    }
    try {
      if (ta && ta.focus) ta.focus({ preventScroll: true });
      else termBox.focus();
    } catch (e) {
      try { termBox.focus(); } catch (err) {}
    }
  }
  function termHoldStop() {
    if (termHoldWait) { clearTimeout(termHoldWait); termHoldWait = 0; }
    if (termHoldTimer) { clearInterval(termHoldTimer); termHoldTimer = 0; }
  }
  function termHoldStart(name) {
    termHoldStop();
    const seq = termSeq(name);
    clearLatch();
    termSend(seq);
    focusTerm();
    if (name !== 'up' && name !== 'down' && name !== 'left' && name !== 'right' && name !== 'bs') return;
    termHoldWait = setTimeout(() => {
      termHoldWait = 0;
      termHoldTimer = setInterval(() => termSend(termSeq(name)), 70);
    }, 340);
  }
  function termLayout() {
    const pane = document.getElementById('pane-term');
    const screen = document.getElementById('term-screen');
    if (!pane || !screen) return;
    const full = pane.classList.contains('term-full');
    const vv = window.visualViewport;
    if (!full) {
      pane.style.top = '';
      pane.style.height = '';
      const keyboard = vv && window.innerWidth < 980 && (window.innerHeight - vv.height) > 120;
      if (keyboard && !pane.hasAttribute('hidden')) {
        const keys = document.getElementById('term-keys');
        const avail = vv.offsetTop + vv.height - screen.getBoundingClientRect().top - (keys ? keys.offsetHeight : 0) - 10;
        screen.style.height = Math.max(96, Math.floor(avail)) + 'px';
      } else screen.style.height = '';
    } else {
      pane.style.top = (vv ? vv.offsetTop : 0) + 'px';
      pane.style.height = (vv ? vv.height : window.innerHeight) + 'px';
      screen.style.height = '';
    }
    if (termFit && !pane.hasAttribute('hidden')) termSize();
  }
  function termLayoutSoon() {
    if (termLayTimer) clearTimeout(termLayTimer);
    termLayTimer = setTimeout(termLayout, 40);
  }
  function termFull(force) {
    const pane = document.getElementById('pane-term');
    if (!pane) return;
    const on = force == null ? !pane.classList.contains('term-full') : !!force;
    pane.classList.toggle('term-full', on);
    document.documentElement.classList.toggle('term-locked', on);
    if (!on) {
      pane.style.top = '';
      pane.style.height = '';
      const screen = document.getElementById('term-screen');
      if (screen) screen.style.height = '';
    }
    const btn = document.getElementById('term-full');
    if (btn) {
      btn.textContent = on ? 'Exit' : 'Full screen';
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (!pane.hasAttribute('hidden')) termLayout();
  }
  function termStatus(text) {
    if (termNote === text) return;
    termNote = text;
    $('#term-status').text(text);
  }
  function pullTerm() {
    if (!termLive || termPulling || !cfg.id) return;
    termPulling = true;
    api({ action: 'term_poll', id: cfg.id }, { quiet: true }).done(r => {
      if (r.b && termBox) termBox.write(b64Bytes(r.b));
      if (r.dead) {
        termLive = false;
        termStatus('Shell ended');
        paintTermFace();
        return;
      }
      if (r.beat && termNote === 'Waiting for the agent…') termStatus('');
    }).always(() => { termPulling = false; });
  }
  function connectTerm() {
    const user = ($('#term-user').val() || '').trim();
    const pass = $('#term-pass').val() || '';
    const key = ($('#term-key').val() || '').trim();
    const host = ($('#term-host').val() || '').trim();
    let port = parseInt($('#term-port').val(), 10);
    if (!port) port = 22;
    if (!/^[a-z_][a-z0-9_-]{0,31}$/.test(user) || (pass === '' && key === '') || !/^[A-Za-z0-9._:-]{1,190}$/.test(host) || port < 1 || port > 65535) {
      termEdit = true;
      paintTermFace();
      termStatus('Enter the user, a password or SSH key, the IP, and the port.');
      return;
    }
    const size = termSize();
    termLive = true;
    termEdit = false;
    if (termBox) termBox.reset();
    termStatus('');
    paintTermFace();
    api({ action: 'term_open', id: cfg.id, cols: String(size.cols), rows: String(size.rows), user: user, pw: pass === '' ? '' : bytesB64(pass), key: key === '' ? '' : bytesB64(key), host: host, port: String(port) }).done(() => {
      termKnown = true;
      termEdit = false;
      paintTermFace();
      focusTerm();
    }).fail(xhr => {
      termLive = false;
      termEdit = true;
      paintTermFace();
      let msg = 'Could not open the shell';
      try { msg = JSON.parse(xhr.responseText).error || msg; } catch (e) {}
      termStatus(msg);
    });
    if (!termTimer) termTimer = setInterval(pullTerm, 40);
  }
  function closeTerm() {
    termLive = false;
    termHoldStop();
    clearLatch();
    termFull(false);
    if (termTimer) { clearInterval(termTimer); termTimer = 0; }
    if (cfg.id) api({ action: 'term_close', id: cfg.id });
    if (termBox) { termBox.dispose(); termBox = null; termFit = null; }
    $('#term-screen').empty();
    termStatus('');
    paintTermFace();
  }
  function ensureTerm() {
    return ensureXterm().then(() => {
      if (!$('#term-screen').length || !window.Terminal || !window.FitAddon) return;
      if (!termBox) {
        const dark = document.documentElement.getAttribute('data-theme') !== 'light';
        termBox = new window.Terminal({
          cursorBlink: true,
          fontSize: window.innerWidth < 820 ? 16 : 14,
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          theme: {
            background: dark ? '#16142a' : '#fbfbff',
            foreground: dark ? '#f2f1ff' : '#1b1a2e',
            cursor: '#6c5ce7',
            selectionBackground: '#6c5ce788'
          },
          scrollback: 5000
        });
        termFit = new window.FitAddon.FitAddon();
        termBox.loadAddon(termFit);
        termBox.open(document.getElementById('term-screen'));
        termFit.fit();
        termBox.onData(data => {
          if (!termLive || !cfg.id) return;
          termSend(termApplyLatch(data));
        });
        termBox.onResize(size => {
          if (!cfg.id) return;
          api({ action: 'term_size', id: cfg.id, cols: String(size.cols), rows: String(size.rows) }, { quiet: true });
        });
        if (!termLayoutBound) {
          termLayoutBound = true;
          window.addEventListener('resize', termLayoutSoon);
          if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', termLayoutSoon);
            window.visualViewport.addEventListener('scroll', termLayoutSoon);
          }
        }
        setTimeout(termLayout, 60);
      }
    }).catch(() => {
      $('#term-status').text('Could not load the terminal');
    });
  }
  function termHasLogin() {
    const user = ($('#term-user').val() || '').trim();
    const host = ($('#term-host').val() || '').trim();
    const key = ($('#term-key').val() || '').trim();
    return user !== '' && host !== '' && (($('#term-pass').val() || '') !== '' || key !== '');
  }
  function paintTermFace() {
    const idle = document.getElementById('term-idle');
    const form = document.getElementById('term-form');
    const btns = document.getElementById('term-idle-btns');
    const done = document.getElementById('term-done');
    const close = document.getElementById('term-close');
    const showForm = !termLive && (!termKnown || termEdit);
    const showBtns = !termLive && termKnown && !termEdit;
    if (idle) { if (termLive) idle.setAttribute('hidden', ''); else idle.removeAttribute('hidden'); }
    if (form) { if (showForm) form.removeAttribute('hidden'); else form.setAttribute('hidden', ''); }
    if (btns) { if (showBtns) btns.removeAttribute('hidden'); else btns.setAttribute('hidden', ''); }
    if (done) { if (showForm && termKnown) done.removeAttribute('hidden'); else done.setAttribute('hidden', ''); }
    if (close) { if (termLive) close.removeAttribute('hidden'); else close.setAttribute('hidden', ''); }
  }
  function fillTerm(s) {
    if (termFilled || !$('#term-user').length) return;
    const t = s.term_login;
    if (t && typeof t === 'object') {
      $('#term-user').val(t.user || '');
      $('#term-host').val(t.host || s.ip || '');
      $('#term-port').val(t.port || 22);
      if (t.pw) {
        try { $('#term-pass').val(new TextDecoder().decode(b64Bytes(t.pw))); } catch (e) {}
      }
      if (t.key) {
        try { $('#term-key').val(new TextDecoder().decode(b64Bytes(t.key))); } catch (e) {}
      }
      termKnown = termHasLogin();
      termEdit = !termKnown;
    } else {
      if (s.ip) $('#term-host').val(s.ip);
      if (!$('#term-port').val()) $('#term-port').val('22');
      termKnown = false;
      termEdit = true;
    }
    termFilled = true;
    paintTermFace();
  }
  function paintAgent(s) {
    const $v = $('#agent-ver');
    if (!$v.length) return;
    const ver = (s.agent_ver || '').trim();
    $v.text(ver ? (/^v/i.test(ver) ? ver : 'V' + ver) : '—');
  }
  function paintMon(s) {
    if (!$('#mon').length) return;
    const on = monHold == null ? s.mon !== 0 : monHold === 1;
    const age = s.last_seen ? (Date.now() / 1000 - s.last_seen) : 9999;
    $('#mon').prop('checked', on);
    $('#moncard').toggleClass('off', !on);
    $('#mon-ico').attr('class', on ? 'fa-solid fa-signal' : 'fa-solid fa-stop');
    $('#mon-state').text(on ? 'On' : 'Off');
    if (!on) $('#mon-note').text('Live readings are paused. The agent stays installed.');
    else if (s.status === 'stopped') $('#mon-note').text(age > 20 ? 'The agent process is stopped. Run the start command on the server.' : 'Waiting for the agent to resume.');
    else $('#mon-note').text('Live readings are on.');
  }
  function paintServer(s) {
    current = s;
    const y = window.scrollY;
    if (!$('#srv').length) {
      $('#main').html('<article class="glass pad part" id="uptime"><div class="uphead"><h2>Uptime</h2><span id="m-seen"></span></div><p class="upbig" id="m-up">—</p></article>'
        + '<article class="glass pad" id="srv"><div id="sbody"></div></article>'
        + '<div class="tabs" id="tabs" role="tablist">'
        + '<button type="button" class="on" data-tab="svc" role="tab" aria-selected="true">Services</button>'
        + '<button type="button" data-tab="term" role="tab" aria-selected="false">Terminal</button>'
        + '<button type="button" data-tab="log" role="tab" aria-selected="false">Logs</button>'
        + '<button type="button" data-tab="agent" role="tab" aria-selected="false">Agent</button>'
        + '<button type="button" data-tab="manage" role="tab" aria-selected="false">Manage server</button></div>'
        + '<article class="glass pad part tabpane" id="pane-svc"><div class="tabhead"><h2>Services</h2><button class="btn" type="button" id="svc-manage">Manage</button></div><p class="svc-n">Running <b id="m-svc-n">0</b> · Failed <b id="m-fail">0</b></p><div class="svc" id="svc"></div><p class="muted" id="svc-empty"></p><div id="svc-pick"></div></article>'
        + '<article class="glass pad part tabpane" id="pane-term" hidden><div class="tabhead"><h2>Terminal</h2><div class="termtop"><button class="btn" type="button" id="term-close" hidden>Disconnect</button><button class="btn termfull" type="button" id="term-full" aria-pressed="false">Full screen</button></div></div><div class="termstage" id="term-stage"><div id="term-screen"></div><div class="termidle" id="term-idle"><div class="termhost" id="term-form" hidden><input id="term-user" type="text" dir="ltr" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="User"><div class="termpair"><input id="term-pass" type="password" dir="ltr" autocomplete="current-password" placeholder="Password"><textarea id="term-key" dir="ltr" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="SSH private key" rows="4"></textarea></div><input id="term-host" type="text" dir="ltr" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="IP"><input id="term-port" type="number" min="1" max="65535" inputmode="numeric" dir="ltr" placeholder="Port" value="22"><button class="btn pri" type="button" id="term-connect">Connect</button><button class="btn pri" type="button" id="term-done" hidden>Done</button></div><div class="termidle-btns" id="term-idle-btns"><button class="btn pri" type="button" id="term-reconnect">Connect</button><button class="btn" type="button" id="term-edit">Edit host</button></div><p class="muted" id="term-status"></p></div></div><div class="termkeys" id="term-keys"><button type="button" id="term-keys-toggle" aria-expanded="false" aria-controls="term-scroll">Keys</button><div class="termscroll" id="term-scroll" hidden><button type="button" data-tone="edit" data-k="esc">Esc</button><button type="button" data-tone="edit" data-k="tab">Tab</button><button type="button" data-tone="mod" data-k="ctrl" aria-pressed="false">Ctrl</button><button type="button" data-tone="mod" data-k="alt" aria-pressed="false">Alt</button><button type="button" data-tone="mod" data-k="shift" aria-pressed="false">Shift</button><button type="button" data-tone="bad" data-k="intr">Ctrl+C</button><button type="button" data-tone="edit" data-k="bs" aria-label="Backspace">⌫</button><button type="button" data-tone="edit" data-k="del">Del</button><button type="button" data-tone="go" data-k="enter">Enter</button><button type="button" data-tone="nav" data-k="up" aria-label="Up">↑</button><button type="button" data-tone="nav" data-k="down" aria-label="Down">↓</button><button type="button" data-tone="nav" data-k="left" aria-label="Left">←</button><button type="button" data-tone="nav" data-k="right" aria-label="Right">→</button><button type="button" data-tone="nav" data-k="home">Home</button><button type="button" data-tone="nav" data-k="end">End</button><button type="button" data-tone="nav" data-k="pgup">PgUp</button><button type="button" data-tone="nav" data-k="pgdn">PgDn</button><button type="button" data-tone="fn" data-k="f1">F1</button><button type="button" data-tone="fn" data-k="f2">F2</button><button type="button" data-tone="fn" data-k="f3">F3</button><button type="button" data-tone="fn" data-k="f4">F4</button><button type="button" data-tone="fn" data-k="f5">F5</button><button type="button" data-tone="fn" data-k="f6">F6</button><button type="button" data-tone="fn" data-k="f7">F7</button><button type="button" data-tone="fn" data-k="f8">F8</button><button type="button" data-tone="fn" data-k="f9">F9</button><button type="button" data-tone="fn" data-k="f10">F10</button><button type="button" data-tone="fn" data-k="f11">F11</button><button type="button" data-tone="fn" data-k="f12">F12</button></div></div></article>'
        + '<article class="glass pad part tabpane" id="pane-log" hidden><h2>Logs</h2><p class="partlead">Log files are read only when you open them.</p><div class="logbar"><input class="logpath" id="log-path" type="text" dir="ltr" placeholder="/var/log/syslog" autocomplete="off"><label class="loglines">Lines <input id="log-n" type="number" min="1" max="500" value="50"></label><button class="btn" type="button" id="log-open">Open</button><button class="btn" type="button" id="log-refresh">Refresh</button></div><p class="muted" id="log-status"></p><div class="logfiles" id="log-files"></div><div class="logpane" id="log-pane" hidden><div class="loghead"><b id="log-name"></b><span id="log-meta"></span><button class="btn" type="button" id="log-copy">Copy</button><button class="btn" type="button" id="log-close">Close</button></div><pre class="logview" id="log-view"></pre></div></article>'
        + '<article class="glass pad part tabpane" id="pane-agent" hidden><div class="uphead"><h2>Agent</h2><span class="agentver" id="agent-ver">—</span></div><p class="partlead">The agent sends live CPU, memory, disk, swap, network, load, uptime, and service state every 2 seconds. It updates itself when this panel has a newer agent.</p>'
        + '<span class="ops-k">Install</span><code class="sel" id="icmd"></code><button class="btn opsbtn" type="button" id="icopy">Copy</button>'
        + '<span class="ops-k">API key</span><code class="sel" id="skey"></code><div class="ops-btns"><button class="btn opsbtn" type="button" id="kcopy">Copy</button><button class="btn opsbtn" type="button" id="rekey">New key</button></div>'
        + '<span class="ops-k">Commands</span><div id="ocmds"></div></article>'
        + '<article class="glass pad part tabpane" id="pane-manage" hidden><h2>Manage server</h2><div class="moncard" id="moncard"><span class="monico"><i class="fa-solid fa-signal" id="mon-ico"></i></span><div class="moncopy"><b id="mon-state">On</b><p id="mon-note">Live readings are on.</p></div><label class="sw monsw"><input type="checkbox" id="mon" checked><i></i></label></div><p class="partlead">The agent stays installed until you run the uninstall command.</p><div class="danger"><button class="btn red" id="del" type="button">Delete server</button></div></article>');
      $('#tabs').on('click', 'button', function () { showTab($(this).attr('data-tab')); });
      $('#term-connect, #term-reconnect').on('click', () => { ensureTerm().then(() => connectTerm()); });
      $('#term-close').on('click', () => closeTerm());
      $('#term-full').on('click', () => termFull());
      $('#term-edit').on('click', () => { termEdit = true; paintTermFace(); $('#term-user').trigger('focus'); });
      $('#term-done').on('click', () => {
        const user = ($('#term-user').val() || '').trim();
        const pass = $('#term-pass').val() || '';
        const key = ($('#term-key').val() || '').trim();
        const host = ($('#term-host').val() || '').trim();
        let port = parseInt($('#term-port').val(), 10);
        if (!port) port = 22;
        if (!/^[a-z_][a-z0-9_-]{0,31}$/.test(user) || (pass === '' && key === '') || !/^[A-Za-z0-9._:-]{1,190}$/.test(host) || port < 1 || port > 65535) {
          termStatus('Enter the user, a password or SSH key, the IP, and the port.');
          return;
        }
        api({ action: 'term_save', id: cfg.id, user: user, pw: pass === '' ? '' : bytesB64(pass), key: key === '' ? '' : bytesB64(key), host: host, port: String(port) }).done(() => {
          termKnown = true;
          termEdit = false;
          termStatus('');
          paintTermFace();
        });
      });
      $('#term-keys-toggle').on('pointerdown', function (e) {
        e.preventDefault();
        const scroll = document.getElementById('term-scroll');
        if (!scroll) return;
        const open = scroll.hasAttribute('hidden');
        if (open) scroll.removeAttribute('hidden');
        else scroll.setAttribute('hidden', '');
        $(this).toggleClass('on', open).attr('aria-expanded', open ? 'true' : 'false');
        termLayoutSoon();
      });
      $('#term-scroll').on('pointerdown', 'button[data-k]', function (e) {
        const k = $(this).attr('data-k');
        if (!k) return;
        const rec = { k: k, x: e.clientX, y: e.clientY, moved: false, timer: 0, sent: false };
        if (k === 'ctrl' || k === 'alt' || k === 'shift') {
          rec.timer = setTimeout(() => {
            if (rec.moved) return;
            rec.sent = true;
            termLatch[k] = !termLatch[k];
            paintLatch();
          }, 1000);
        } else {
          rec.timer = setTimeout(() => {
            if (rec.moved || rec.sent) return;
            rec.sent = true;
            termSend(termSeq(k));
            termLatch.ctrl = false;
            termLatch.alt = false;
            termLatch.shift = false;
            paintLatch();
            focusTerm();
          }, 40);
        }
        termDowns[e.pointerId] = rec;
      });
      $(document).on('pointermove', function (e) {
        const d = termDowns[e.pointerId];
        if (!d) return;
        if (Math.abs(e.clientX - d.x) > 8 || Math.abs(e.clientY - d.y) > 8) {
          d.moved = true;
          if (d.timer) { clearTimeout(d.timer); d.timer = 0; }
        }
      });
      $(document).on('pointerup pointercancel', function (e) {
        const d = termDowns[e.pointerId];
        if (!d) return;
        delete termDowns[e.pointerId];
        if (d.k === 'ctrl' || d.k === 'alt' || d.k === 'shift') {
          if (!d.sent && d.timer) clearTimeout(d.timer);
          return;
        }
        if (d.timer) clearTimeout(d.timer);
        if (d.moved || d.sent) return;
        d.sent = true;
        termSend(termSeq(d.k));
        termLatch.ctrl = false;
        termLatch.alt = false;
        termLatch.shift = false;
        paintLatch();
        focusTerm();
      });
      $('#term-screen').on('pointerdown', () => focusTerm());
      const openTypedLog = () => askLog('tail', $('#log-path').val());
      $('#log-open').on('click', openTypedLog);
      $('#log-path').on('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); openTypedLog(); } });
      $('#log-refresh').on('click', () => askLog('list', ''));
      $('#log-copy').on('click', function () {
        const $b = $(this);
        copyText($('#log-view').text());
        $b.text('Copied');
        clearTimeout($b.data('tt'));
        $b.data('tt', setTimeout(() => $b.text('Copy'), 1600));
      });
      $('#log-close').on('click', () => {
        logOpen = false;
        $('#log-pane').prop('hidden', true);
        $('#log-files').prop('hidden', false);
      });
      $('#log-files').on('click', '.logf', function () {
        const p = $(this).attr('data-path') || '';
        $('#log-path').val(p);
        askLog('tail', p);
      });
      $('#svc-manage').on('click', () => {
        svcManage = !svcManage;
        svcSig = '';
        if (current) paintSvc(current);
      });
      $('#svc-pick').on('input', '#svc-find', function () {
        svcFind = this.value;
        filterSvc();
      });
      $('#svc-pick').on('change', 'input[type=checkbox]', function () {
        const names = [];
        $('#svc-pick input[type=checkbox]').each(function () { if (this.checked) names.push($(this).attr('data-unit')); });
        saveWatch(names);
      });
      const copiedBtn = ($btn, label, text) => {
        copyText(text);
        $btn.text('Copied');
        clearTimeout($btn.data('tt'));
        $btn.data('tt', setTimeout(() => $btn.text(label), 1600));
      };
      $('#icopy').on('click', function () { copiedBtn($(this), 'Copy', $('#icmd').text()); });
      $('#kcopy').on('click', function () { copiedBtn($(this), 'Copy', $('#skey').text()); });
      $('#rekey').on('click', () => {
        const run = code => api({ action: 'rekey', id: cfg.id, code: code || '' }).done(r => {
          viewGen++;
          if (!current) current = {};
          current.key = r.key;
          current.base = r.base || current.base;
          current.interval_sec = r.interval || current.interval_sec;
          $('#skey').text(r.key || '');
          syncInstall();
          paintCmds();
          toast('API key changed. Run the new-key command on the server.');
        });
        if (cfg.totp) askCode('New API key', (code, $box) => run(code).done(() => $box.remove()));
        else if (confirm('Generate a new API key? On the server, run the new-key command with this key.')) run('');
      });
      $('#mon').on('change', function () {
        const on = this.checked ? 1 : 0;
        monHold = on;
        if (current) {
          current.mon = on;
          if (on === 0) current.status = 'stopped';
          paintMon(current);
          paintUptime(current);
        }
        api({ action: 'monitor', id: cfg.id, on: String(on) }).done(r => {
          monHold = null;
          if (current) current.mon = r.mon;
        }).fail(() => {
          monHold = null;
          if (current) paintMon(current);
        });
      });
      $('#del').on('click', () => {
        const run = code => api({ action: 'delete', id: cfg.id, code: code || '' }).done(() => { location.href = './'; });
        if (cfg.totp) askCode('Delete server', (code, $box) => run(code).done(() => $box.remove()));
        else if (confirm('Delete this server and its data?')) run('');
      });
    }
    const m = s.m;
    $('#title').text(s.host || s.name);
    $('#sos').text([s.os || s.os_family || '', s.ip || ''].filter(Boolean).join(' · '));
    $('#skey').text(s.key || '');
    syncInstall();
    paintCmds();
    paintAgent(s);
    paintMon(s);
    paintLog(s);
    fillTerm(s);
    showTab(srvTab);
    if (!$('#trend').length) $('#sbody').html(liveBody());
    $('#trendwait').toggleClass('on', !m && s.status !== 'down');
    paintUptime(s);
    paintSvc(s);
    if (s.status === 'down' || !m) {
      gaugesOff($('#sbody'));
      fillSeries();
      $('#range').val(histRange);
      drawTrend();
    } else if (m) {
      const cores = Math.max(1, +m.cores || 1);
      const loadp = Math.max(0, Math.min(100, (+m.load1 || 0) / cores * 100));
      setGauge($('#sbody [data-k=mem]'), pc(m.mem_used, m.mem_total), fb(m.mem_used) + ' / ' + fb(m.mem_total), pc(m.mem_used, m.mem_total) + '%');
      setGauge($('#sbody [data-k=cpu]'), m.cpu, cores + ' cores', (+m.cpu).toFixed(1) + '%');
      setGauge($('#sbody [data-k=disk]'), pc(m.disk_used, m.disk_total), fb(m.disk_used) + ' / ' + fb(m.disk_total), pc(m.disk_used, m.disk_total) + '%');
      setGauge($('#sbody [data-k=swap]'), pc(m.swap_used, m.swap_total), fb(m.swap_used) + ' / ' + fb(m.swap_total), pc(m.swap_used, m.swap_total) + '%');
      paintNet(m);
      setGauge($('#sbody [data-k=load]'), loadp, (+m.load1).toFixed(2), cores + ' cores');
      fillSeries();
      $('#range').val(histRange);
      drawTrend();
    }
    window.scrollTo(window.scrollX, y);
  }

  setInterval(() => {
    $('#cards .srv').each(function () {
      const $a = $(this);
      if ($a.data('st') !== 'online' || $a.data('up') == null || $a.data('up') === '') return;
      $a.find('.host').text('Up ' + uptime($a.data('up'), $a.data('seen')) + ' · Load ' + $a.data('load'));
    });
    const $up = $('#m-up');
    if ($up.length && $up.data('st') === 'online' && $up.data('base') != null) $up.text(uptime($up.data('base'), $up.data('seen')));
  }, 1000);

  if (cfg.page === 'server') {
    const load = () => {
      if ($('#iv').is(':focus')) return;
      const gen = viewGen;
      api({ action: 'detail', id: cfg.id }, { quiet: true }).done(s => {
        if (gen !== viewGen) return;
        paintServer(s);
      }).fail(x => {
        if (gen !== viewGen) return;
        if (x.status === 404) $('#main').html('<div class="glass pad empty">Server not found.</div>');
      });
    };
    let histReq = 0;
    const loadHist = (force) => {
      if (!force && $('#series, #range').is(':focus')) return;
      const req = ++histReq;
      const range = histRange;
      api({ action: 'history', id: cfg.id, range: range }, { quiet: true }).done(r => {
        if (req !== histReq || range !== histRange) return;
        histData = r.points || [];
        histFrom = +r.from || 0;
        histTo = +r.to || 0;
        histGap = +r.gap || 0;
        if (!nicNames.length) {
          const found = [];
          histData.forEach(p => Object.keys(p.nics || {}).forEach(n => { if (found.indexOf(n) < 0) found.push(n); }));
          if (found.length) nicNames = found;
        }
        fillSeries();
        drawTrend();
      });
    };
    $(document).on('click', '.nicbtn', function (e) {
      e.preventDefault();
      e.stopPropagation();
      const $menu = $(this).siblings('.nicmenu');
      const open = $menu.prop('hidden');
      $('.nicmenu').prop('hidden', true);
      $menu.prop('hidden', !open);
    });
    $(document).on('click', '.nicmenu', function (e) { e.stopPropagation(); });
    $(document).on('click', '.nicmenu button', function (e) {
      e.preventDefault();
      nicPick = $(this).attr('data-nic') || nicPick;
      $(this).closest('.nicmenu').prop('hidden', true);
      if (current && current.m) paintNet(current.m);
    });
    $(document).on('click', () => { $('.nicmenu').prop('hidden', true); });
    $(document).on('change', '#series', function () { histKey = this.value; drawTrend(); });
    window.addEventListener('resize', () => drawTrend());
    $(document).on('change', '#range', function () { histRange = this.value; loadHist(true); });
    $(document).on('pointermove', '#trend', showTrendTip);
    $(document).on('pointerleave', '#trend', hideTrendTip);
    function placeSvc(y, row) {
      const parent = row.parentNode;
      const others = [...parent.querySelectorAll('.svcrow')].filter(el => el !== row);
      let closest = null;
      let best = Infinity;
      others.forEach(el => {
        const r = el.getBoundingClientRect();
        const d = Math.abs(y - (r.top + r.height / 2));
        if (d < best) { best = d; closest = el; }
      });
      if (!closest) return;
      const r = closest.getBoundingClientRect();
      parent.insertBefore(row, y > r.top + r.height / 2 ? closest.nextElementSibling : closest);
    }
    function endSvcDrag(e) {
      if (!svcDrag || e.pointerId !== svcDrag.id) return;
      const moved = svcDrag.moved;
      svcDrag.row.classList.remove('hold');
      document.body.classList.remove('sorting');
      svcDrag = null;
      if (moved) saveWatch(rowOrder());
    }
    document.addEventListener('pointerdown', function (e) {
      const grip = e.target.closest && e.target.closest('.sgrip');
      if (!grip || (e.button && e.button !== 0)) return;
      const row = grip.closest('.svcrow');
      if (!row) return;
      e.preventDefault();
      try { grip.setPointerCapture(e.pointerId); } catch (err) {}
      svcDrag = { id: e.pointerId, row: row, y: e.clientY, moved: false };
      watchHold = rowOrder();
      document.body.classList.add('sorting');
      row.classList.add('hold');
    }, true);
    document.addEventListener('pointermove', function (e) {
      if (!svcDrag || e.pointerId !== svcDrag.id) return;
      e.preventDefault();
      if (Math.abs(e.clientY - svcDrag.y) > 4) svcDrag.moved = true;
      if (svcDrag.moved) placeSvc(e.clientY, svcDrag.row);
    }, { passive: false });
    document.addEventListener('pointerup', endSvcDrag);
    document.addEventListener('pointercancel', endSvcDrag);
    load();
    loadHist();
    setInterval(load, 2000);
    setInterval(() => { if (histRange === 'live') loadHist(); }, 2000);
    setInterval(() => { if (histRange !== 'live') loadHist(); }, 60000);
    $('#out').on('click', () => api({ action: 'logout' }).done(() => { location.href = './'; }));
    return;
  }

  let page = 'dash';
  const nav = [['dash', 'fa-solid fa-gauge-high', 'Dashboard'], ['settings', 'fa-solid fa-gear', 'Settings']];
  nav.forEach(item => {
    $('#nav').append($('<button type="button" class="btn">').attr('data-k', item[0]).append($('<i>').addClass(item[1]), $('<span>').text(item[2])).on('click', () => open(item[0])));
  });

  function showAdd(on) {
    $('body').toggleClass('has-add', !!on);
    $('#add-fab').prop('hidden', !on);
    $('#actions').empty();
    if (on) $('#actions').append($('<button class="btn pri" type="button" id="add">').html('<i class="fa-solid fa-plus"></i> Add server'));
  }
  function toneOf(s) {
    if (s.status === 'online') return 'var(--good)';
    if (s.status === 'down') return 'var(--bad)';
    if (s.status === 'stopped') return 'var(--warn)';
    if (s.status === 'pending') return 'var(--ac)';
    return '#9a9aa3';
  }
  function arcOf(p) {
    const c = 2 * Math.PI * 40;
    const arc = c * 0.7;
    const val = arc * Math.max(0, Math.min(100, +p || 0)) / 100;
    return val + ' ' + (c - val);
  }
  function qty(b) {
    b = +b || 0;
    if (b < 1024) return Math.round(b) + 'B';
    const u = ['Kb', 'Mb', 'Gb', 'Tb'];
    let i = -1;
    do { b /= 1024; i++; } while (b >= 1024 && i < u.length - 1);
    const n = b >= 10 || b < 0.1 ? Math.round(b) : Math.round(b * 10) / 10;
    return n + u[i];
  }
  function gaugeBox(key, icon, label) {
    const col = key === 'net' ? '#1f9d55' : (SERIES[key] ? SERIES[key][1] : 'var(--ac)');
    const name = '<span>' + label + '</span>';
    return '<div class="gauge" data-k="' + key + '"><svg viewBox="0 4 100 80" aria-hidden="true"><circle class="track" cx="50" cy="50" r="40"></circle><circle class="val" cx="50" cy="50" r="40" style="stroke-dasharray:0 251.33"></circle></svg><div class="mid"><i class="fa-solid ' + icon + '" style="color:' + col + '"></i>' + name + '</div><em class="amt">—</em><small>—</small></div>';
  }
  function heatColor(p) {
    const g = [31, 157, 85], o = [224, 138, 0], r = [226, 59, 50];
    const mix = (a, b, u) => a.map((v, i) => Math.round(v + (b[i] - v) * u));
    const t = Math.max(0, Math.min(1, p / 100));
    const c = t < 0.5 ? mix(g, o, t / 0.5) : mix(o, r, (t - 0.5) / 0.5);
    return 'rgb(' + c.join(',') + ')';
  }
  function setGauge($g, pct, amount, usage, color) {
    const p = Math.max(0, Math.min(100, +pct || 0));
    color = color || heatColor(p);
    $g.find('.val').css({ strokeDasharray: arcOf(p), stroke: color });
    $g.find('.amt').text(amount);
    if (usage != null) $g.find('small').text(usage).css('color', color);
  }
  function gaugesOff($root) {
    $root.find('.gauge').each(function () {
      setGauge($(this), 0, '—', '—', '#9a9aa3');
    });
  }
  function metaLine(s) {
    const bits = [];
    if (s.status === 'down') return '';
    if (s.m) bits.push('Up ' + uptime(s.m.uptime, s.status === 'online' ? s.last_seen : 0));
    if (s.m) bits.push('Load ' + (+s.m.load1).toFixed(2));
    return bits.join(' · ');
  }
  function cardShell(s) {
    return '<article class="glass srv" data-id="' + s.id + '"><a class="hit" draggable="false" href="server.php?id=' + s.id + '"><h3><span class="dot"></span><span class="name"></span><span class="tag"></span></h3><div class="host"></div><div class="empty wait">Waiting for the first report</div><div class="gauges" hidden>' + gaugeBox('cpu', 'fa-microchip', 'CPU') + gaugeBox('mem', 'fa-memory', 'RAM') + gaugeBox('disk', 'fa-hard-drive', 'Disk') + '</div></a><button class="grip" type="button" draggable="false" aria-label="Reorder"><i class="fa-solid fa-ellipsis-vertical"></i></button></article>';
  }
  function fillCard($a, s, animate) {
    $a.css('--c', toneOf(s));
    $a.find('.name').text(s.host || s.name);
    $a.find('.tag').text(AV[s.status] || 'Waiting');
    $a.find('.host').text(metaLine(s));
    if (s.m) $a.data({ up: s.m.uptime, seen: s.last_seen, load: (+s.m.load1).toFixed(2), st: s.status });
    else $a.removeData('up');
    const m = s.m;
    if (s.status === 'down') {
      $a.find('.wait').prop('hidden', true);
      $a.find('.gauges').prop('hidden', false);
      $a.removeData('up');
      gaugesOff($a);
      return;
    }
    $a.find('.wait').prop('hidden', !!m);
    $a.find('.gauges').prop('hidden', !m);
    if (!m) return;
    const apply = () => {
      const memp = pc(m.mem_used, m.mem_total);
      const diskp = pc(m.disk_used, m.disk_total);
      const cores = Math.max(1, +m.cores || 1);
      const cpu = Math.max(0, Math.min(100, +m.cpu || 0));
      setGauge($a.find('[data-k=cpu]'), cpu, (cpu / 100 * cores).toFixed(1) + ' / ' + cores, cpu.toFixed(1) + '%');
      setGauge($a.find('[data-k=mem]'), memp, qty(m.mem_used) + ' / ' + qty(m.mem_total), memp + '%');
      setGauge($a.find('[data-k=disk]'), diskp, qty(m.disk_used) + ' / ' + qty(m.disk_total), diskp + '%');
    };
    if (animate) requestAnimationFrame(() => requestAnimationFrame(apply));
    else apply();
  }
  function stat(tone, icon, label, n) {
    return '<div class="glass pad stat ' + tone + '"><span class="ic"><i class="fa-solid ' + icon + '"></i></span><span><small>' + label + '</small><b>' + n + '</b></span></div>';
  }
  let orderHold = false;
  function paintList(r) {
    const y = window.scrollY;
    const c = r.counts || {};
    if (!$('#stats').length) {
      $('#main').html('<div id="stats"><div class="stats">'
        + stat('all', 'fa-server', 'All', 0)
        + stat('good', 'fa-circle-check', 'Healthy', 0)
        + stat('warn', 'fa-triangle-exclamation', 'Warning', 0)
        + stat('bad', 'fa-circle-exclamation', 'Critical', 0)
        + stat('off', 'fa-plug-circle-xmark', 'Offline', 0)
        + stat('wait', 'fa-hourglass-half', 'Pending', 0)
        + '</div></div><div class="cards" id="cards"></div>');
    }
    const nums = [c.all || 0, c.good || 0, c.warning || 0, c.critical || 0, c.offline || 0, c.pending || 0];
    $('#stats b').each(function (i) { if (this.textContent !== String(nums[i])) this.textContent = nums[i]; });
    const $cards = $('#cards');
    const list = r.servers || [];
    if (!list.length) {
      if (!$cards.children('.empty').length) $cards.html('<div class="glass pad empty">No servers yet.</div>');
      window.scrollTo(window.scrollX, y);
      return;
    }
    $cards.children('.empty').remove();
    const keep = {};
    list.forEach(s => {
      keep[s.id] = 1;
      let $a = $cards.children('.srv[data-id="' + s.id + '"]');
      const fresh = !$a.length;
      if (fresh) $a = $(cardShell(s));
      fillCard($a, s, fresh);
      if (fresh) $cards.append($a);
    });
    $cards.children('.srv').each(function () { if (!keep[$(this).data('id')]) $(this).remove(); });
    if (!orderHold) list.forEach((s, i) => {
      const el = $cards.children('.srv[data-id="' + s.id + '"]')[0];
      const at = $cards.children('.srv')[i];
      if (el && el !== at) $cards[0].insertBefore(el, at || null);
    });
    window.scrollTo(window.scrollX, y);
  }

  let drag = null;
  function saveOrder() {
    const ids = $('#cards .srv').map(function () { return $(this).data('id'); }).get().join(',');
    if (!ids) { orderHold = false; return; }
    api({ action: 'order', ids: ids }).always(() => { orderHold = false; });
  }
  function placeCard(x, y, card) {
    const parent = card.parentNode;
    const others = [...parent.querySelectorAll('.srv')].filter(el => el !== card);
    let closest = null;
    let best = Infinity;
    others.forEach(el => {
      const r = el.getBoundingClientRect();
      const dx = x - (r.left + r.width / 2);
      const dy = y - (r.top + r.height / 2);
      const d = dx * dx + dy * dy;
      if (d < best) { best = d; closest = el; }
    });
    if (!closest) return;
    const r = closest.getBoundingClientRect();
    const after = y > r.top + r.height / 2 || (Math.abs(y - (r.top + r.height / 2)) < r.height * 0.3 && x > r.left + r.width / 2);
    parent.insertBefore(card, after ? closest.nextElementSibling : closest);
  }
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const moved = drag.moved;
    drag.card.classList.remove('hold');
    document.body.classList.remove('sorting');
    drag = null;
    if (moved) saveOrder();
    else orderHold = false;
  }
  document.addEventListener('pointerdown', function (e) {
    const grip = e.target.closest && e.target.closest('.grip');
    if (!grip || (e.button && e.button !== 0)) return;
    const card = grip.closest('.srv');
    if (!card) return;
    e.preventDefault();
    try { grip.setPointerCapture(e.pointerId); } catch (err) {}
    drag = { id: e.pointerId, card: card, x: e.clientX, y: e.clientY, moved: false };
    orderHold = true;
    document.body.classList.add('sorting');
    card.classList.add('hold');
  }, true);
  document.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.moved = true;
    if (drag.moved) placeCard(e.clientX, e.clientY, drag.card);
  }, { passive: false });
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('.grip')) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  document.addEventListener('contextmenu', function (e) {
    if (e.target.closest && e.target.closest('.grip')) e.preventDefault();
  });

  let addWatch = 0;
  let addNav = 0;
  function stopAddWatch() {
    if (addWatch) { clearInterval(addWatch); addWatch = 0; }
    if (addNav) { clearTimeout(addNav); addNav = 0; }
  }
  function watchNew(id) {
    stopAddWatch();
    addWatch = setInterval(() => {
      if (!$('body').hasClass('add-open') || $('#add-sheet').data('newid') !== id) { stopAddWatch(); return; }
      api({ action: 'detail', id: id }, { quiet: true }).done(s => {
        if (!s || !s.last_seen || s.status === 'pending') return;
        stopAddWatch();
        $('#add-wait').text('Monitoring connection is established.');
        addNav = setTimeout(() => {
          addNav = 0;
          if ($('body').hasClass('add-open') && $('#add-sheet').data('newid') === id) location.href = 'server.php?id=' + id;
        }, 1200);
      });
    }, 2000);
  }
  function closeAdd() {
    $('body').removeClass('add-open');
    $('#add-fab').attr('aria-expanded', 'false');
    stopAddWatch();
  }
  $('body').on('mrk-nav', closeAdd);
  function addForm() {
    return $('<form class="help">').append(
      $('<h2>').text('Add server'),
      field('host', 'Hostname', ''),
      field('ip', 'IP or domain', ''),
      $('<div class="btns">').append($('<button class="btn add-save" type="submit">').text('Save'), $('<button class="btn" type="button" id="add-x">').text('Cancel'))
    );
  }
  function ensureAdd() {
    if ($('#add-sheet').length) return;
    const $back = $('<div class="add-back" id="add-back">');
    const $sheet = $('<div class="add-sheet" id="add-sheet">');
    $back.on('click', closeAdd);
    $sheet.on('click', '#add-x', closeAdd);
    $sheet.on('submit', 'form', function (e) {
      e.preventDefault();
      const $f = $(this);
      $f.find('[type=submit]').prop('disabled', true);
      api($f.serialize() + '&action=add').done(r => {
        const cmd = installCmd(r.base, r.key);
        $sheet.data('newid', r.id);
        $sheet.empty().append(
          $('<h2>').text('Add server'),
          $('<p class="muted" id="add-wait">').text('Waiting for the first report'),
          $('<span class="ops-k">').text('Install'),
          $('<code class="sel">').text(cmd),
          $('<button class="btn" type="button" id="add-copy">').text('Copy'),
          $('<div class="btns">').append(
            $('<button class="btn add-save" type="button" id="add-go">').text('Open server')
          )
        );
        watchNew(r.id);
      }).fail(() => { $f.find('[type=submit]').prop('disabled', false); });
    });
    $sheet.on('click', '#add-copy', function () {
      const $btn = $(this);
      copyText($btn.siblings('code').text());
      $btn.text('Copied');
      clearTimeout($btn.data('tt'));
      $btn.data('tt', setTimeout(() => $btn.text('Copy'), 1600));
    });
    $sheet.on('click', '#add-go', () => {
      const id = $sheet.data('newid');
      if (id) location.href = 'server.php?id=' + id;
    });
    $('body').append($back, $sheet);
  }
  function addBox() {
    if ($('body').hasClass('add-open')) { closeAdd(); return; }
    setNav(false);
    ensureAdd();
    stopAddWatch();
    $('#add-sheet').empty().append(addForm());
    $('body').addClass('add-open');
    $('#add-fab').attr('aria-expanded', 'true');
  }

  function filePick(name, label, src) {
    const $img = $('<img class="pick" alt="">').attr('src', src);
    const $file = $('<b>').text('Choose image');
    const $input = $('<input type="file" accept="image/png,image/jpeg,image/webp">').attr('name', name).on('change', function () {
      const file = this.files && this.files[0];
      $file.text(file ? file.name : 'Choose image');
      if (!file) return;
      const url = URL.createObjectURL(file);
      $img.attr('src', url);
    });
    return $('<label class="filepick">').append($img, $('<span class="fp-txt">').append($('<span>').text(label), $file), $input);
  }
  function tzRow(zones, current) {
    const $sel = $('<select name="tz">');
    zones.forEach(z => $sel.append($('<option>').val(z.id).text(z.label).prop('selected', z.id === current)));
    return $('<div class="tzrow">').append($sel, $('<button class="btn pri" type="submit">').text('Save'));
  }
  function settings() {
    api({ action: 'settings' }).done(r => {
      const row = r.row || {};
      cfg.totp = !!r.totp;
      const form = (id, title, nodes, saveIn) => {
        const $f = $('<form class="glass pad part">').append($('<h2>').text(title));
        nodes.forEach(n => $f.append(n));
        if (!saveIn) $f.append($('<button class="btn pri" type="submit">').text('Save'));
        $f.on('submit', function (e) {
          e.preventDefault();
          const done = res => { toast('Saved'); if (res.reload) location.reload(); };
          if (id === 'pwa') {
            const fd = new FormData(this);
            fd.append('action', 'save');
            fd.append('part', 'pwa');
            api(fd, { file: true }).done(done);
            return;
          }
          api($(this).serialize() + '&action=save&part=' + id).done(done);
        });
        return $f;
      };
      const saved = !!r.totp;
      const $hint = $('<p class="muted">').text(saved ? 'On. Sign-in and delete ask for a code.' : 'Off. Password only.');
      const $extra = $('<div>');
      const $input = $('<input type="checkbox">').prop('checked', saved).attr('aria-label', 'Google Authenticator');
      const $totp = $('<form class="glass pad part">').append(
        $('<label class="sw authline">').append($input, $('<i>'), $('<h2>').text('Google Authenticator')),
        $hint,
        $extra
      );
      const codeField = () => field('code', '6-digit code', '').find('input').attr({ inputmode: 'numeric', autocomplete: 'one-time-code', required: true }).end();
      function arm(on) {
        $extra.empty();
        if (on === saved) {
          $hint.text(saved ? 'On. Sign-in and delete ask for a code.' : 'Off. Password only.');
          return;
        }
        if (on) {
          $hint.text('Scan the QR code, then enter the 6-digit code.');
          const $qr = $('<div class="qr">')[0];
          const $secret = $('<code class="sel">');
          const $copy = $('<button class="btn" type="button">').html('<i class="fa-solid fa-copy"></i> Copy').on('click', () => copyText($secret.text()));
          $extra.append($qr, $('<div class="copyline">').append($copy, $secret), codeField(), $('<button class="btn pri" type="submit">').text('Turn on'));
          api({ action: 'totp_begin' }).done(res => {
            $secret.text(res.secret);
            drawQr($qr, res.uri);
          });
        } else {
          $hint.text('Enter the 6-digit code to turn it off.');
          $extra.append(codeField(), $('<button class="btn red" type="submit">').text('Turn off'));
        }
      }
      $input.on('change', function () { arm(this.checked); });
      $totp.on('submit', function (e) {
        e.preventDefault();
        const on = $input.prop('checked');
        if (on === saved) return;
        api($(this).serialize() + '&action=' + (on ? 'totp_confirm' : 'totp_disable')).done(() => {
          toast(on ? 'Authenticator turned on' : 'Authenticator turned off');
          cfg.totp = on;
          settings();
        });
      });
      const pass = $('<form class="glass pad part">').append(
        $('<h2>').text('Password'),
        field('cur', 'Current password', '').find('input').attr({ type: 'password', required: true, autocomplete: 'current-password' }).end(),
        field('new', 'New password (10+ characters)', '').find('input').attr({ type: 'password', required: true, autocomplete: 'new-password' }).end(),
        $('<button class="btn pri">').text('Change password')
      ).on('submit', function (e) {
        e.preventDefault();
        api($(this).serialize() + '&action=password').done(() => { toast('Password changed'); this.reset(); });
      });
      $('#main').empty().append(
        form('pwa', 'App', [
          field('app_name', 'App name', row.app_name || 'MRKMonitor'),
          field('short_name', 'Short name', row.short_name || 'Monitor'),
          field('theme_color', 'Color', row.theme_color || '#6c5ce7').find('input').attr('type', 'color').end(),
          filePick('app_icon', 'App icon', r.logo || 'assets/icon.svg'),
          filePick('favicon', 'Favicon', r.favicon || 'assets/icon.svg')
        ]),
        form('general', 'Timezone', [tzRow(r.zones || [], row.tz || 'UTC')], true),
        $totp,
        updateCard(),
        pass
      );
    });
  }

  function updateCard() {
    const $vers = $('<div class="vers">');
    const $btn = $('<button class="btn pri" type="button">').text('Update');
    const $again = $('<button class="btn" type="button">').text('Reinstall');
    const paint = r => {
      const cur = r.current || '—';
      const next = r.latest || '—';
      $vers.empty();
      if (r.update) {
        $vers.append(
          $('<div>').append($('<small>').text('Current'), $('<b>').text(cur)),
          $('<span class="go">').append($('<i class="fa-solid fa-arrow-right">')),
          $('<div>').append($('<small>').text('Update'), $('<b>').text(next))
        );
      } else {
        $vers.append($('<div>').append($('<small>').text('Version'), $('<b>').text(cur)));
      }
      $btn.prop('hidden', !r.update);
    };
    const run = (op, $b, busy, doneText) => {
      $btn.add($again).prop('disabled', true);
      $b.text(busy);
      api({ action: 'update', op: op }).done(r => {
        paint(r);
        toast(r.updated ? doneText : 'Up to date');
        if (r.updated) setTimeout(() => location.reload(), 800);
      }).always(() => {
        $btn.add($again).prop('disabled', false);
        $btn.text('Update');
        $again.text('Reinstall');
      });
    };
    api({ action: 'update', op: 'check' }, { quiet: true }).done(paint).fail(() => $vers.empty().append($('<p class="muted">').text('Could not read the GitHub release')));
    $btn.on('click', () => run('apply', $btn, 'Updating…', 'Updated'));
    $again.on('click', () => run('reinstall', $again, 'Reinstalling…', 'Current version reinstalled'));
    return $('<form class="glass pad part">').on('submit', e => e.preventDefault()).append(
      $('<h2>').text('Update'),
      $vers,
      $('<div class="btns">').append($btn, $again)
    );
  }

  function open(name) {
    page = name;
    setNav(false);
    $('#nav button').each(function () { $(this).toggleClass('on', $(this).data('k') === page); });
    $('#title').text(name === 'settings' ? 'Settings' : 'Dashboard');
    showAdd(name === 'dash');
    if (name === 'settings') { settings(); return; }
    api({ action: 'dash' }, { quiet: true }).done(paintList);
  }
  $('#add-fab').on('click', addBox);
  $(document).on('click', '#add', addBox);
  $('#out').on('click', () => api({ action: 'logout' }).done(() => location.reload()));
  const params = new URLSearchParams(location.search);
  open(params.get('open') === 'settings' ? 'settings' : 'dash');
  setInterval(() => { if (page === 'dash') api({ action: 'dash' }, { quiet: true }).done(paintList); }, 2000);
});
