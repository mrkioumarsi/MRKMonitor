(function () {
  const d = document.documentElement;
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const allow = (d.dataset.langs || 'fa,en').split(',').filter(Boolean);

  function setLang(l) {
    if (allow.indexOf(l) < 0) l = allow[0] || 'fa';
    d.lang = l;
    d.dir = l === 'fa' ? 'rtl' : 'ltr';
    set('lang', l);
    const b = document.getElementById('lang');
    if (b) b.textContent = l === 'fa' ? 'EN' : 'فا';
    document.querySelectorAll('[data-fa][data-en]').forEach(el => {
      el.setAttribute('aria-label', l === 'fa' ? el.getAttribute('data-fa') : el.getAttribute('data-en'));
    });
  }
  function paintTheme(t) {
    d.dataset.theme = t;
    d.style.backgroundColor = t === 'dark' ? '#0d0b1e' : '#f3f0ff';
  }
  setLang(allow.indexOf(get('lang')) >= 0 ? get('lang') : (d.lang || allow[0] || 'fa'));
  paintTheme(get('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));

  $(function () {
    setLang(d.lang);
    $('#lang').on('click', () => setLang(d.lang === 'fa' ? 'en' : 'fa'));
    $('#theme').on('click', () => {
      const t = d.dataset.theme === 'dark' ? 'light' : 'dark';
      paintTheme(t);
      set('theme', t);
    });
    $('#help').on('click', () => $('#help-box').prop('hidden', false));
    $('#help-close').on('click', () => $('#help-box').prop('hidden', true));
    $('#help-box').on('click', function (e) {
      if (e.target === this) $(this).prop('hidden', true);
    });
  });
})();
