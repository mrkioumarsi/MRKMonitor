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
  const fa = (cfg.lang || d.lang) === 'fa';
  let tt;
  const toast = (msg, bad) => {
    $('#toast').text(msg).toggleClass('bad', !!bad).addClass('show');
    clearTimeout(tt);
    tt = setTimeout(() => $('#toast').removeClass('show'), 2800);
  };
  const errs = {
    'Wrong username or password': 'نام کاربری یا رمز نادرست است',
    'Session expired. Reload the page.': 'نشست تمام شد. صفحه را دوباره باز کنید.',
    'Not authorized': 'اجازه دسترسی نیست',
    'Current password is wrong': 'رمز فعلی نادرست است',
    'New password needs at least 10 characters': 'رمز جدید باید حداقل ۱۰ نویسه باشد',
    'Keep at least one language on': 'حداقل یک زبان روشن بماند',
    'Server name is required': 'نام سرور لازم است',
    'Too many attempts': 'تلاش زیاد بود',
    'Could not download the release': 'دانلود نسخه از گیت‌هاب انجام نشد',
    'GitHub did not return a release': 'نسخه گیت‌هاب پیدا نشد',
    'Could not write the update': 'نوشتن بروزرسانی روی هاست انجام نشد',
    'Zip support is missing on this server': 'افزونه Zip روی هاست نیست'
  };
  const T = fa ? {
    dash: 'داشبورد', servers: 'سرورها', settings: 'تنظیمات', add: 'افزودن سرور',
    visits: 'بازدید', today: 'امروز', week: '۷ روز', month: '۳۰ روز',
    all: 'کل', good: 'سالم', warning: 'هشدار', critical: 'بحرانی', offline: 'آفلاین', pending: 'در انتظار',
    empty: 'هنوز سروری نیست.', waiting: 'در انتظار اولین اطلاعات',
    cpu: 'پردازنده', ram: 'حافظه', disk: 'دیسک', load: 'بار', uptime: 'روشن‌ماندن',
    services: 'سرویس‌های در حال اجرا', failed: 'سرویس خراب', interval: 'بازه ارسال',
    key: 'کلید API', cmd: 'دستور نصب ایجنت', del: 'حذف سرور', delAsk: 'این سرور و اطلاعاتش حذف شود؟',
    name: 'نام سرور', host: 'نام هاست', ip: 'آی‌پی', save: 'ذخیره', back: 'بازگشت',
    intro: 'معرفی', lang: 'زبان', pwa: 'برنامه', general: 'عمومی',
    nameFa: 'نام فارسی', nameEn: 'نام انگلیسی', bioFa: 'توضیح فارسی', bioEn: 'توضیح انگلیسی',
    defLang: 'زبان پیش‌فرض', showFa: 'فارسی', showEn: 'انگلیسی',
    appName: 'نام برنامه', shortName: 'نام کوتاه', color: 'رنگ',
    tz: 'منطقه زمانی', help: 'دکمه راهنما', creator: 'لینک سازنده',
    pass: 'رمز عبور', cur: 'رمز فعلی', next: 'رمز جدید (حداقل ۱۰ نویسه)', change: 'تغییر رمز', passOk: 'رمز عوض شد',
    update: 'بروزرسانی از گیت‌هاب', updateNow: 'بروزرسانی', updating: 'در حال بروزرسانی…', updated: 'بروزرسانی شد',
    reinstall: 'نصب مجدد نسخه فعلی', reinstalling: 'در حال نصب مجدد…', reinstalled: 'نسخه فعلی دوباره نصب شد',
    upToDate: 'به‌روز است', updateFail: 'نسخه گیت‌هاب خوانده نشد',
    current: 'نسخه فعلی', latest: 'آخرین نسخه',
    keep: 'تنظیمات دیتابیس، پوشه uploads و فایل htaccess ریشه دست نمی‌خورند',
    saved: 'ذخیره شد', got: 'اولین اطلاعات رسید',
    menu: 'منو', close: 'بستن'
  } : {
    dash: 'Dashboard', servers: 'Servers', settings: 'Settings', add: 'Add server',
    visits: 'Visits', today: 'Today', week: '7 days', month: '30 days',
    all: 'All', good: 'Healthy', warning: 'Warning', critical: 'Critical', offline: 'Offline', pending: 'Waiting',
    empty: 'No servers yet.', waiting: 'Waiting for the first report',
    cpu: 'CPU', ram: 'Memory', disk: 'Disk', load: 'Load', uptime: 'Uptime',
    services: 'Running services', failed: 'Failed services', interval: 'Report interval',
    key: 'API key', cmd: 'Agent install command', del: 'Delete server', delAsk: 'Delete this server and its data?',
    name: 'Server name', host: 'Hostname', ip: 'IP address', save: 'Save', back: 'Back',
    intro: 'Intro', lang: 'Language', pwa: 'App', general: 'General',
    nameFa: 'Persian name', nameEn: 'English name', bioFa: 'Persian text', bioEn: 'English text',
    defLang: 'Default language', showFa: 'Persian', showEn: 'English',
    appName: 'App name', shortName: 'Short name', color: 'Color',
    tz: 'Timezone', help: 'Help button', creator: 'Creator link',
    pass: 'Password', cur: 'Current password', next: 'New password (10+ characters)', change: 'Change password', passOk: 'Password changed',
    update: 'Update from GitHub', updateNow: 'Update', updating: 'Updating…', updated: 'Updated',
    reinstall: 'Reinstall current version', reinstalling: 'Reinstalling…', reinstalled: 'Current version reinstalled',
    upToDate: 'Up to date', updateFail: 'Could not read the GitHub release',
    current: 'Current', latest: 'Latest',
    keep: 'Database settings, the uploads folder, and the root htaccess file stay in place',
    saved: 'Saved', got: 'First report received',
    menu: 'Menu', close: 'Close'
  };
  const HL = { good: T.good, warning: T.warning, critical: T.critical, offline: T.offline, pending: T.pending, unknown: T.pending };
  const IV = [[60, fa ? '۱ دقیقه' : '1 minute'], [300, fa ? '۵ دقیقه' : '5 minutes'], [900, fa ? '۱۵ دقیقه' : '15 minutes'], [1800, fa ? '۳۰ دقیقه' : '30 minutes'], [3600, fa ? '۱ ساعت' : '1 hour']];

  function api(data, opt) {
    return $.ajax({
      url: 'api.php',
      method: 'POST',
      data: data,
      headers: { 'X-CSRF': cfg.csrf },
      dataType: 'json'
    }).fail(x => {
      if (opt && opt.quiet) return;
      const r = x.responseJSON || {};
      let msg = r.error || 'Error';
      if (fa && errs[msg]) msg = errs[msg];
      if (r.wait) msg = waitPhrase(r.wait);
      toast(msg, true);
    });
  }
  function waitPhrase(sec) {
    sec = Math.max(1, +sec || 1);
    let n, faWord, enOne, enMany;
    if (sec < 3600) { n = Math.ceil(sec / 60); faWord = 'دقیقه'; enOne = 'minute'; enMany = 'minutes'; }
    else if (sec < 86400) { n = Math.ceil(sec / 3600); faWord = 'ساعت'; enOne = 'hour'; enMany = 'hours'; }
    else if (sec < 7 * 86400) { n = Math.ceil(sec / 86400); faWord = 'روز'; enOne = 'day'; enMany = 'days'; }
    else { n = Math.ceil(sec / (7 * 86400)); faWord = 'هفته'; enOne = 'week'; enMany = 'weeks'; }
    const shown = fa ? String(n).replace(/\d/g, ch => '۰۱۲۳۴۵۶۷۸۹'[ch]) : String(n);
    return fa ? ('تلاش زیاد بود. ' + shown + ' ' + faWord + ' دیگر امتحان کنید.') : ('Too many attempts. Try again in ' + shown + ' ' + (n === 1 ? enOne : enMany) + '.');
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
    if (s < 60) return fa ? (s + ' ثانیه پیش') : (s + 's ago');
    if (s < 3600) return fa ? (Math.floor(s / 60) + ' دقیقه پیش') : (Math.floor(s / 60) + 'm ago');
    return fa ? (Math.floor(s / 3600) + ' ساعت پیش') : (Math.floor(s / 3600) + 'h ago');
  };
  const uptime = s => {
    const d0 = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    return (d0 ? d0 + (fa ? ' روز ' : 'd ') : '') + h + (fa ? 'س ' : 'h ') + m + (fa ? 'د' : 'm');
  };
  const bar = (label, p, extra) => '<div class="meter"><div class="t"><span>' + label + '</span><span>' + (extra || (p + '%')) + '</span></div><div class="b"><i class="' + (p >= 90 ? 'c' : p >= 75 ? 'w' : '') + '" style="width:' + Math.max(0, Math.min(100, p)) + '%"></i></div></div>';
  const cmdOf = (base, key) => 'curl -fsSL ' + base + '/agent/install.sh | sudo bash -s -- install ' + base + ' ' + key;

  let page = 'dash';
  let openId = null;
  let poll;

  function setNav(open) {
    $('body').toggleClass('nav-open', open);
    $('#menu').attr({ 'aria-expanded': open ? 'true' : 'false', 'aria-label': open ? T.close : T.menu });
  }
  $('#menu').attr('aria-label', T.menu).on('click', () => setNav(!$('body').hasClass('nav-open')));

  const nav = [['dash', 'fa-solid fa-gauge-high', T.dash], ['servers', 'fa-solid fa-server', T.servers], ['settings', 'fa-solid fa-gear', T.settings]];
  nav.forEach(item => {
    $('#nav').append($('<button type="button" class="btn">').attr('data-k', item[0]).append($('<i>').addClass(item[1]), $('<span>').text(item[2])).on('click', () => open(item[0])));
  });

  function showAdd(on) {
    $('body').toggleClass('has-add', !!on);
    $('#add-fab').prop('hidden', !on);
    $('#actions').empty();
    if (on && openId == null) {
      $('#actions').append($('<button class="btn pri" type="button" id="add">').html('<i class="fa-solid fa-plus"></i> ' + T.add));
    }
  }

  function card(s) {
    const m = s.m;
    const color = s.health === 'good' ? 'var(--good)' : s.health === 'warning' ? 'var(--warn)' : s.health === 'critical' ? 'var(--bad)' : s.health === 'pending' ? 'var(--ac)' : 'var(--off)';
    let body = '<div class="empty">' + T.waiting + '</div>';
    if (m) {
      body = bar(T.cpu, Math.round(m.cpu))
        + bar(T.ram, pc(m.mem_used, m.mem_total), fb(m.mem_used) + ' / ' + fb(m.mem_total))
        + bar(T.disk, pc(m.disk_used, m.disk_total))
        + '<div class="meta"><span>' + T.load + ': ' + (+m.load1).toFixed(2) + '</span><span>' + m.svc_running + (m.svc_failed > 0 ? ' / ' + m.svc_failed : '') + '</span><span>' + ago(s.last_seen) + '</span></div>';
    }
    return '<article class="glass srv" data-id="' + s.id + '" style="--c:' + color + '"><h3><span class="dot"></span>' + esc(s.name) + '<span class="tag">' + esc(HL[s.health] || s.health) + '</span></h3><div class="host">' + esc(s.ip || s.host || '') + '</div>' + body + '</article>';
  }

  function paintList(r) {
    const c = r.counts || {};
    const stats = '<div class="stats">'
      + stat(T.all, c.all || 0) + stat(T.good, c.good || 0) + stat(T.warning, c.warning || 0)
      + stat(T.critical, c.critical || 0) + stat(T.offline, c.offline || 0) + '</div>';
    const visits = r.visits ? ('<div class="stats">' + stat(T.today, r.visits.today) + stat(T.week, r.visits.week) + stat(T.month, r.visits.month) + '</div>') : '';
    const cards = (r.servers && r.servers.length) ? r.servers.map(card).join('') : '<div class="glass pad empty">' + T.empty + '</div>';
    $('#main').html((page === 'dash' ? visits : '') + stats + '<div class="cards">' + cards + '</div>');
    $('#main .srv').on('click', function () { detail(+$(this).data('id')); });
  }
  function stat(label, n) { return '<div class="glass pad stat"><small>' + label + '</small><b>' + n + '</b></div>'; }

  function spark(canvas, data, key, color) {
    const c = canvas.getContext('2d');
    const w = canvas.width = canvas.clientWidth * 2;
    const h = canvas.height = 240;
    c.clearRect(0, 0, w, h);
    if (data.length < 2) return;
    c.strokeStyle = color;
    c.lineWidth = 3;
    c.beginPath();
    data.forEach((p, i) => {
      const x = i / (data.length - 1) * w;
      const y = h - 8 - (Math.min(p[key] || 0, 100) / 100) * (h - 16);
      i ? c.lineTo(x, y) : c.moveTo(x, y);
    });
    c.stroke();
  }

  function detail(id) {
    openId = id;
    page = 'servers';
    mark();
    showAdd(false);
    $('#title').text(T.servers);
    api({ action: 'detail', id: id }).done(s => {
      if (openId !== id) return;
      const m = s.m;
      const head = '<button class="btn" type="button" id="back"><i class="fa-solid ' + (fa ? 'fa-arrow-right' : 'fa-arrow-left') + '"></i> ' + T.back + '</button>';
      let body = '<p class="wait">' + T.waiting + '</p>';
      if (m) {
        body = '<div class="grid2">'
          + '<div class="mini">' + T.cpu + '<b>' + (+m.cpu).toFixed(1) + '%</b></div>'
          + '<div class="mini">' + T.ram + '<b>' + pc(m.mem_used, m.mem_total) + '%</b>' + fb(m.mem_used) + ' / ' + fb(m.mem_total) + '</div>'
          + '<div class="mini">Swap<b>' + pc(m.swap_used, m.swap_total) + '%</b></div>'
          + '<div class="mini">' + T.disk + '<b>' + pc(m.disk_used, m.disk_total) + '%</b>' + fb(m.disk_used) + ' / ' + fb(m.disk_total) + '</div>'
          + '<div class="mini">' + T.load + '<b>' + (+m.load1).toFixed(2) + ' ' + (+m.load5).toFixed(2) + ' ' + (+m.load15).toFixed(2) + '</b>' + m.cores + '</div>'
          + '<div class="mini">' + T.uptime + '<b>' + uptime(m.uptime) + '</b></div></div>'
          + '<p>' + T.cpu + '</p><canvas class="spark" id="c1"></canvas><p>' + T.ram + '</p><canvas class="spark" id="c2"></canvas>'
          + '<p>' + T.services + ' (' + (s.services || []).length + ')</p><div class="svc">'
          + (s.failed || []).map(x => '<span class="f">' + esc(x) + '</span>').join('')
          + (s.services || []).map(x => '<span>' + esc(x) + '</span>').join('') + '</div>';
      }
      const iv = '<label class="f"><span>' + T.interval + '</span><select id="iv">' + IV.map(o => '<option value="' + o[0] + '"' + (o[0] == s.interval_sec ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>';
      $('#main').html('<article class="glass pad">' + head + '<h2>' + esc(s.name) + '</h2><p class="host">' + esc(s.host) + ' — ' + esc(s.ip) + ' — ' + esc(s.os || '') + '</p>' + body + iv
        + '<p>' + T.key + '</p><code class="sel">' + esc(s.key) + '</code><p>' + T.cmd + '</p><code class="sel">' + esc(cmdOf(s.base, s.key)) + '</code>'
        + '<button class="btn red" id="del" type="button">' + T.del + '</button></article>');
      if (m) {
        spark($('#c1')[0], s.history, 'cpu', '#6c5ce7');
        spark($('#c2')[0], s.history, 'mem', '#00b4d8');
      }
      $('#back').on('click', () => { openId = null; open('servers'); });
      $('#iv').on('change', function () { api({ action: 'interval', id: id, interval: this.value }); });
      $('#del').on('click', () => {
        if (!confirm(T.delAsk)) return;
        api({ action: 'delete', id: id }).done(() => { openId = null; open('servers'); });
      });
    });
  }

  function field(name, label, value, dir) {
    return $('<label class="f">').append($('<span>').text(label), $('<input>').attr({ name: name, dir: dir || 'ltr', value: value || '' }));
  }
  function sw(name, label, on) {
    return $('<label class="sw">').append($('<span>').text(label), $('<input type="checkbox">').attr('name', name).prop('checked', on).val('1'), $('<i>'));
  }

  function settings() {
    api({ action: 'settings' }, { quiet: true }).done(r => {
      const row = r.row || {};
      const form = (id, title, nodes) => {
        const $f = $('<form class="glass pad part">').append($('<h2>').text(title));
        nodes.forEach(n => $f.append(n));
        $f.append($('<button class="btn pri" type="submit">').text(T.save));
        $f.on('submit', function (e) {
          e.preventDefault();
          const $form = $(this);
          $form.find('input.off').remove();
          $form.find('.sw input[type=checkbox]').each(function () {
            if (!this.checked) $form.append($('<input type="hidden" class="off">').attr({ name: this.name, value: '0' }));
          });
          api($form.serialize() + '&action=save&part=' + id).done(res => {
            toast(T.saved);
            if (res.reload) {
              try { sessionStorage.setItem('mrk-open', 'settings'); } catch (err) {}
              location.reload();
            }
          });
        });
        return $f;
      };
      $('#main').empty().append(
        form('intro', T.intro, [
          field('name_fa', T.nameFa, row.name_fa, 'rtl'),
          field('name_en', T.nameEn, row.name_en, 'ltr'),
          field('bio_fa', T.bioFa, row.bio_fa, 'rtl'),
          field('bio_en', T.bioEn, row.bio_en, 'ltr')
        ]),
        form('lang', T.lang, [
          $('<label class="f">').append($('<span>').text(T.defLang), $('<select name="default_lang">').append(
            (row.show_fa !== '0' ? '<option value="fa"' + (row.default_lang !== 'en' ? ' selected' : '') + '>' + (fa ? 'فارسی' : 'Persian') + '</option>' : ''),
            (row.show_en !== '0' ? '<option value="en"' + (row.default_lang === 'en' ? ' selected' : '') + '>' + (fa ? 'انگلیسی' : 'English') + '</option>' : '')
          )),
          sw('show_fa', T.showFa, row.show_fa !== '0'),
          sw('show_en', T.showEn, row.show_en !== '0')
        ]),
        form('pwa', T.pwa, [
          field('app_name', T.appName, row.app_name, 'ltr'),
          field('short_name', T.shortName, row.short_name, 'ltr'),
          field('theme_color', T.color, row.theme_color || '#6c5ce7', 'ltr').find('input').attr('type', 'color').end()
        ]),
        form('general', T.general, [
          field('tz', T.tz, row.tz || 'Asia/Tehran', 'ltr'),
          sw('show_help', T.help, row.show_help !== '0'),
          $('<p class="muted">').text(T.creator),
          $('<a>').attr({ href: 'https://github.com/mrkioumarsi/MRKMonitor', target: '_blank', rel: 'noopener' }).text('github.com/mrkioumarsi/MRKMonitor')
        ]),
        updateCard(),
        password()
      );
    });
  }

  function updateCard() {
    const $note = $('<p class="muted">');
    const $btn = $('<button class="btn pri" type="button">').text(T.updateNow);
    const $again = $('<button class="btn" type="button">').text(T.reinstall);
    const paint = r => {
      $note.text(T.current + ' ' + (r.current || '—') + ' · ' + T.latest + ' ' + (r.latest || '—'));
      $btn.text(r.update ? T.updateNow : T.upToDate);
    };
    const run = (op, $b, busy, doneText) => {
      $btn.add($again).prop('disabled', true);
      $b.text(busy);
      api({ action: 'update', op: op }).done(r => {
        paint(r);
        toast(r.updated ? doneText : T.upToDate);
        if (r.updated) setTimeout(() => location.reload(), 800);
      }).always(() => {
        $btn.add($again).prop('disabled', false);
        $again.text(T.reinstall);
      });
    };
    api({ action: 'update', op: 'check' }, { quiet: true }).done(paint).fail(() => $note.text(T.updateFail));
    $btn.on('click', () => run('apply', $btn, T.updating, T.updated));
    $again.on('click', () => run('reinstall', $again, T.reinstalling, T.reinstalled));
    return $('<form class="glass pad part">').on('submit', e => e.preventDefault()).append(
      $('<h2>').text(T.update), $note, $('<p class="muted">').text(T.keep), $('<div class="btns">').append($btn, $again)
    );
  }

  function password() {
    const f = (name, text, auto) => $('<label class="f">').append($('<span>').text(text), $('<input type="password" required dir="ltr">').attr({ name: name, autocomplete: auto }));
    return $('<form class="glass pad part">').append(
      $('<h2>').text(T.pass), f('cur', T.cur, 'current-password'), f('new', T.next, 'new-password'), $('<button class="btn pri">').text(T.change)
    ).on('submit', function (e) {
      e.preventDefault();
      api($(this).serialize() + '&action=password').done(() => { toast(T.passOk); this.reset(); });
    });
  }

  function addBox() {
    const $box = $('<div class="modal">').append($('<form class="glass pad help">').append(
      $('<h2>').text(T.add),
      field('name', T.name, '', 'rtl'),
      field('host', T.host, '', 'ltr'),
      field('ip', T.ip, '', 'ltr'),
      $('<div class="btns">').append($('<button class="btn pri" type="submit">').text(T.save), $('<button class="btn" type="button" id="add-x">').text(T.back))
    ));
    $box.on('click', e => { if (e.target === $box[0]) $box.remove(); });
    $box.find('#add-x').on('click', () => $box.remove());
    $box.find('form').on('submit', function (e) {
      e.preventDefault();
      api($(this).serialize() + '&action=add').done(r => {
        $box.find('form').html('<h2>' + T.add + '</h2><p>' + T.key + '</p><code class="sel">' + esc(r.key) + '</code><p>' + T.cmd + '</p><code class="sel">' + esc(cmdOf(r.base, r.key)) + '</code><p class="wait" id="aw">' + T.waiting + '</p><button class="btn" type="button" id="add-x2">' + T.back + '</button>');
        $box.find('#add-x2').on('click', () => { $box.remove(); open(page); });
        const watch = setInterval(() => {
          api({ action: 'detail', id: r.id }, { quiet: true }).done(s => {
            if (s.last_seen) {
              clearInterval(watch);
              $('#aw').text(T.got);
            }
          });
        }, 5000);
      });
    });
    $('body').append($box);
  }

  function mark() {
    $('#nav button').each(function () { $(this).toggleClass('on', $(this).data('k') === page); });
  }

  function open(name) {
    page = name;
    openId = null;
    setNav(false);
    mark();
    $('#title').text(T[name] || name);
    showAdd(name === 'dash' || name === 'servers');
    if (name === 'settings') {
      clearInterval(poll);
      settings();
      return;
    }
    const load = () => {
      if (openId) {
        if (!$('#iv').is(':focus')) detail(openId);
        return;
      }
      api({ action: 'dash' }, { quiet: true }).done(paintList);
    };
    load();
    clearInterval(poll);
    poll = setInterval(load, 5000);
  }

  $('#add-fab').on('click', addBox);
  $(document).on('click', '#add', addBox);
  $('#out').on('click', () => api({ action: 'logout' }).done(() => location.reload()));

  if ($('#login').length) {
    $('#login').on('submit', function (e) {
      e.preventDefault();
      api($(this).serialize() + '&action=login').done(() => location.reload()).fail(x => {
        const r = x.responseJSON || {};
        if (r.wait) {
          $('#lock').prop('hidden', false).text(waitPhrase(r.wait));
          $(this).find('[type=submit]').prop('disabled', true);
        }
      });
    });
    return;
  }

  let start = 'dash';
  try { start = sessionStorage.getItem('mrk-open') || 'dash'; sessionStorage.removeItem('mrk-open'); } catch (e) {}
  if (start !== 'dash' && start !== 'servers' && start !== 'settings') start = 'dash';
  open(start);
});
