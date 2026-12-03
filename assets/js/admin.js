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
  const agentCmds = 'sudo mrkmonitor --status\nsudo mrkmonitor --update\nsudo mrkmonitor --uninstall\nsudo mrkmonitor --stop\nsudo mrkmonitor --start';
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
    net: ['Network', '#1f9d55'],
    load: ['Load', '#5d5b78']
  };
  let histKey = 'all';
  let histRange = '1d';
  let histData = [];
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
  function drawTrend() {
    const canvas = document.getElementById('trend');
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 320;
    const h = canvas.clientHeight || 220;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const data = histData || [];
    const keys = histKey === 'all' ? Object.keys(SERIES) : [histKey];
    if (data.length < 2) return;
    const pad = { t: 12, r: 8, b: 16, l: 8 };
    const iw = w - pad.l - pad.r;
    const ih = h - pad.t - pad.b;
    const base = pad.t + ih;
    keys.forEach(key => {
      const color = SERIES[key][1];
      const pts = data.map((p, i) => ({
        x: pad.l + (data.length === 1 ? iw / 2 : i / (data.length - 1) * iw),
        y: pad.t + ih - (Math.max(0, Math.min(100, +p[key] || 0)) / 100) * ih
      }));
      const fade = c.createLinearGradient(0, pad.t, 0, base);
      fade.addColorStop(0, color + '55');
      fade.addColorStop(1, color + '00');
      c.beginPath();
      smooth(c, pts);
      c.lineTo(pts[pts.length - 1].x, base);
      c.lineTo(pts[0].x, base);
      c.closePath();
      c.fillStyle = fade;
      c.fill();
      c.beginPath();
      smooth(c, pts);
      c.strokeStyle = color;
      c.lineWidth = 2.4;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.stroke();
    });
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
  function nicText(m) {
    const mbps = +m.net_mbps || 0;
    let sp = 'Link down';
    if (mbps >= 1000) sp = (mbps % 1000 ? (mbps / 1000).toFixed(1) : String(mbps / 1000)) + ' Gb/s';
    else if (mbps > 0) sp = mbps + ' Mb/s';
    return (m.net_kind || 'Network') + ' · ' + sp;
  }
  function netPct(m) {
    const mbps = +m.net_mbps || 0;
    if (mbps <= 0) return 0;
    return Math.max(0, Math.min(100, (((+m.net_rx || 0) + (+m.net_tx || 0)) * 8) / (mbps * 1000000) * 100));
  }
  function liveBody() {
    return '<div class="sgauges">'
      + gaugeBox('mem', 'fa-memory', 'RAM')
      + gaugeBox('cpu', 'fa-microchip', 'CPU')
      + gaugeBox('disk', 'fa-hard-drive', 'Disk')
      + gaugeBox('swap', 'fa-right-left', 'Swap')
      + gaugeBox('net', 'fa-network-wired', 'Network')
      + gaugeBox('load', 'fa-gauge-high', 'Load')
      + '</div><p class="host" id="m-up"></p>'
      + '<div class="chartop"><select id="series"><option value="all">All</option><option value="mem">RAM</option><option value="cpu">CPU</option><option value="disk">Disk</option><option value="swap">Swap</option><option value="net">Network</option><option value="load">Load</option></select><select id="range"><option value="1d">1 day</option><option value="1w">1 week</option><option value="1m">1 month</option><option value="6m">6 months</option></select></div>'
      + '<canvas class="trend" id="trend"></canvas>'
      + '<p>Running services (<span id="m-svc-n">0</span>)</p><div class="svc" id="svc"></div>';
  }
  function paintServer(s) {
    current = s;
    const y = window.scrollY;
    if (!$('#srv').length) {
      $('#main').html('<article class="glass pad" id="srv">'
        + '<h2><span id="shost"></span> <small id="shealth" style="color:var(--mut)"></small></h2>'
        + '<p class="host" id="shostline"></p><div id="sbody"></div>'
        + '<p>Install command</p><div class="copyline"><code class="sel" id="icmd"></code><button class="btn" type="button" id="icopy"><i class="fa-solid fa-copy"></i> Copy</button></div>'
        + '<p>Agent commands</p><code class="sel" id="ocmd"></code>'
        + '<p>API key</p><div class="copyline"><code class="sel" id="skey"></code><button class="btn" type="button" id="kcopy"><i class="fa-solid fa-copy"></i> Copy</button><button class="btn" type="button" id="rekey">New key</button></div>'
        + '<button class="btn red" id="del" type="button">Delete server</button></article>');
      $('#icopy').on('click', () => copyText($('#icmd').text()));
      $('#kcopy').on('click', () => copyText($('#skey').text()));
      $('#rekey').on('click', () => {
        const run = code => api({ action: 'rekey', id: cfg.id, code: code || '' }).done(r => {
          viewGen++;
          if (!current) current = {};
          current.key = r.key;
          current.base = r.base || current.base;
          current.interval_sec = r.interval || current.interval_sec;
          $('#skey').text(r.key || '');
          syncInstall();
          toast('API key changed. The install command now uses the new key.');
        });
        if (cfg.totp) askCode('New API key', (code, $box) => run(code).done(() => $box.remove()));
        else if (confirm('Generate a new API key? The current agent stops until you install it again.')) run('');
      });
      $('#del').on('click', () => {
        const run = code => api({ action: 'delete', id: cfg.id, code: code || '' }).done(() => { location.href = './'; });
        if (cfg.totp) askCode('Delete server', (code, $box) => run(code).done(() => $box.remove()));
        else if (confirm('Delete this server and its data?')) run('');
      });
    }
    const m = s.m;
    $('#title, #shost').text(s.host || s.name);
    $('#shealth').text(AV[s.status] || '').css('color', toneOf(s));
    $('#shostline').text([s.ip, s.os_family || '', s.os || ''].filter(Boolean).join(' · '));
    $('#ocmd').text(agentCmds);
    $('#skey').text(s.key || '');
    syncInstall();
    const mode = m ? 'live' : 'wait';
    if ($('#sbody').attr('data-mode') !== mode) {
      $('#sbody').attr('data-mode', mode).html(m ? liveBody() : '<p class="wait">Waiting for the first report</p>');
    }
    if (m) {
      const cores = Math.max(1, +m.cores || 1);
      const loadp = Math.max(0, Math.min(100, (+m.load1 || 0) / cores * 100));
      setGauge($('#sbody [data-k=mem]'), pc(m.mem_used, m.mem_total), fb(m.mem_used) + ' / ' + fb(m.mem_total), pc(m.mem_used, m.mem_total) + '%');
      setGauge($('#sbody [data-k=cpu]'), m.cpu, cores + ' cores', (+m.cpu).toFixed(1) + '%');
      setGauge($('#sbody [data-k=disk]'), pc(m.disk_used, m.disk_total), fb(m.disk_used) + ' / ' + fb(m.disk_total), pc(m.disk_used, m.disk_total) + '%');
      setGauge($('#sbody [data-k=swap]'), pc(m.swap_used, m.swap_total), fb(m.swap_used) + ' / ' + fb(m.swap_total), pc(m.swap_used, m.swap_total) + '%');
      setGauge($('#sbody [data-k=net]'), netPct(m), rate((+m.net_rx || 0) + (+m.net_tx || 0)), nicText(m), '#1f9d55');
      setGauge($('#sbody [data-k=load]'), loadp, (+m.load1).toFixed(2), cores + ' cores');
      $('#m-up').data({ base: m.uptime, seen: s.last_seen, st: s.status }).text('Up ' + uptime(m.uptime, s.status === 'online' ? s.last_seen : 0));
      $('#m-svc-n').text((s.services || []).length);
      $('#svc').html((s.failed || []).map(x => '<span class="f">' + esc(x) + '</span>').join('') + (s.services || []).map(x => '<span>' + esc(x) + '</span>').join(''));
      $('#series').val(histKey);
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
    const loadHist = () => {
      if ($('#series, #range').is(':focus')) return;
      api({ action: 'history', id: cfg.id, range: histRange }, { quiet: true }).done(r => {
        histData = r.points || [];
        drawTrend();
      });
    };
    $(document).on('change', '#series', function () { histKey = this.value; drawTrend(); });
    $(document).on('change', '#range', function () { histRange = this.value; loadHist(); });
    load();
    loadHist();
    setInterval(load, 2000);
    setInterval(loadHist, 60000);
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
    return '<div class="gauge" data-k="' + key + '"><svg viewBox="0 4 100 80" aria-hidden="true"><circle class="track" cx="50" cy="50" r="40"></circle><circle class="val" cx="50" cy="50" r="40" style="stroke-dasharray:0 251.33"></circle></svg><div class="mid"><i class="fa-solid ' + icon + '"></i><span>' + label + '</span></div><em class="amt">—</em><small>—</small></div>';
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
    $g.find('small').text(usage).css('color', color);
  }
  function metaLine(s) {
    const bits = [];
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
  function stopAddWatch() {
    if (addWatch) { clearInterval(addWatch); addWatch = 0; }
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
        $sheet.empty().append($('<div class="help">').append(
          $('<h2>').text('Add server'),
          $('<p>').text('Install command'),
          $('<code class="sel">').text(cmd),
          $('<button class="btn" type="button">').html('<i class="fa-solid fa-copy"></i> Copy install command').on('click', () => copyText(cmd)),
          $('<p class="wait" id="aw">').text('Waiting for the first report'),
          $('<a class="btn pri">').attr('href', 'server.php?id=' + r.id).text('Open server'),
          $('<button class="btn" type="button" id="add-x">').text('Close')
        ));
        stopAddWatch();
        addWatch = setInterval(() => {
          api({ action: 'detail', id: r.id }, { quiet: true }).done(s => {
            if (s.last_seen) { stopAddWatch(); $('#aw').text('First report received'); }
          });
        }, 2000);
      }).fail(() => { $f.find('[type=submit]').prop('disabled', false); });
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
  function settings() {
    api({ action: 'settings' }).done(r => {
      const row = r.row || {};
      cfg.totp = !!r.totp;
      const form = (id, title, nodes) => {
        const $f = $('<form class="glass pad part">').append($('<h2>').text(title));
        nodes.forEach(n => $f.append(n));
        $f.append($('<button class="btn pri" type="submit">').text('Save'));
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
        form('general', 'Timezone', [$('<select name="tz">').append((r.zones || []).map(z => $('<option>').val(z.id).text(z.label).prop('selected', z.id === (row.tz || 'UTC'))))]),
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
