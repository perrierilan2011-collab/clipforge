/* ClipForge — comportements partagés du site (navigation, langue, animations, liens). */
(() => {
  const config = window.CLIPFORGE_CONFIG || {};
  const dict = window.CF_STRINGS || { fr: {}, en: {} };
  const supported = ['fr', 'en'];
  const noI18n = document.body && document.body.hasAttribute('data-no-i18n');

  function detectLang() {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromQuery = params.get('lang');
      if (supported.includes(fromQuery)) return fromQuery;
      const saved = localStorage.getItem('cf_lang');
      if (supported.includes(saved)) return saved;
      const nav = (navigator.language || 'fr').toLowerCase();
      return nav.startsWith('en') ? 'en' : 'fr';
    } catch {
      return 'fr';
    }
  }

  let lang = noI18n ? 'fr' : detectLang();

  function t(key, vars) {
    const table = dict[lang] || dict.fr || {};
    let text = table[key];
    if (text === undefined) text = (dict.fr || {})[key];
    if (text === undefined) text = key;
    if (vars) {
      for (const [name, value] of Object.entries(vars)) text = String(text).split(`{${name}}`).join(String(value));
    }
    return text;
  }

  function applyTranslations() {
    if (noI18n) return;
    document.documentElement.lang = lang;
    for (const node of document.querySelectorAll('[data-i18n]')) {
      const key = node.getAttribute('data-i18n');
      const value = t(key);
      if (/<[a-z][\s\S]*>/i.test(value)) node.innerHTML = value;
      else node.textContent = value;
    }
    for (const node of document.querySelectorAll('[data-i18n-attr]')) {
      const spec = node.getAttribute('data-i18n-attr') || '';
      for (const pair of spec.split(';')) {
        const [attr, key] = pair.split(':').map((part) => part && part.trim());
        if (!attr || !key) continue;
        node.setAttribute(attr, t(key));
      }
    }
    for (const btn of document.querySelectorAll('[data-lang]')) {
      const active = btn.getAttribute('data-lang') === lang;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function setLang(next, persist = true) {
    if (!supported.includes(next)) return;
    lang = next;
    if (persist) {
      try {
        localStorage.setItem('cf_lang', lang);
      } catch {
        // stockage indisponible (navigation privée)
      }
    }
    applyTranslations();
    applyConfigLinks();
    document.dispatchEvent(new CustomEvent('cf:lang', { detail: { lang } }));
  }

  function releaseUrl() {
    const base = (config.releasesUrl || 'https://github.com/perrierilan2011-collab/clipforge/releases').replace(/\/+$/, '');
    const version = String(config.latestVersion || '1.6.2').replace(/^v/, '');
    return `${base}/download/v${version}/${config.installerFile || 'ClipForge-Setup-1.6.2.exe'}`;
  }

  function extensionUrl() {
    return config.extensionZip || 'downloads/clipforge-extension-v1.0.0.zip';
  }

  function applyConfigLinks() {
    for (const link of document.querySelectorAll('[data-cf-download]')) link.setAttribute('href', releaseUrl());
    for (const link of document.querySelectorAll('[data-cf-extension-zip]')) {
      link.setAttribute('href', extensionUrl());
      if (link.hasAttribute('download')) link.setAttribute('download', `clipforge-extension-v${config.extensionVersion || '1.0.0'}.zip`);
    }
    for (const link of document.querySelectorAll('[data-cf-releases]')) {
      link.setAttribute('href', `${(config.releasesUrl || '').replace(/\/+$/, '')}`);
    }
    for (const link of document.querySelectorAll('[data-cf-docs]')) link.setAttribute('href', config.docsUrl || '#');
    for (const node of document.querySelectorAll('[data-cf-version]')) node.textContent = `v${config.latestVersion || '1.6.2'}`;
    for (const node of document.querySelectorAll('[data-cf-ext-version]')) node.textContent = `v${config.extensionVersion || '1.0.0'}`;
    for (const node of document.querySelectorAll('[data-cf-setup-name]')) node.textContent = config.installerFile || 'ClipForge-Setup-1.6.2.exe';
    for (const link of document.querySelectorAll('[data-cf-account-page]')) {
      link.setAttribute('href', 'comptes.html');
    }
  }

  /* Header & navigation */
  const header = document.getElementById('site-header');
  function onScroll() {
    if (header) header.classList.toggle('is-scrolled', window.scrollY > 8);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const navToggle = document.getElementById('nav-toggle');
  const nav = document.getElementById('site-nav') || document.querySelector('.site-header .nav');
  if (navToggle && nav) {
    navToggle.addEventListener('click', () => {
      const open = nav.classList.toggle('is-open');
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  /* Popover menus */
  function closePopovers(except) {
    for (const menu of document.querySelectorAll('[data-popover]')) {
      if (menu === except) continue;
      menu.hidden = true;
      const trigger = document.querySelector(`[data-popover-btn="${menu.id}"]`);
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
    }
  }
  for (const trigger of document.querySelectorAll('[data-popover-btn]')) {
    trigger.addEventListener('click', (event) => {
      event.stopPropagation();
      const menu = document.getElementById(trigger.getAttribute('data-popover-btn'));
      if (!menu) return;
      const willOpen = menu.hidden;
      closePopovers(menu);
      menu.hidden = !willOpen;
      trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
  }
  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-popover]') || event.target.closest('[data-popover-btn]')) return;
    closePopovers();
    if (nav && nav.classList.contains('is-open') && !event.target.closest('.site-header')) {
      nav.classList.remove('is-open');
      if (navToggle) navToggle.setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closePopovers();
  });

  /* Language buttons */
  for (const btn of document.querySelectorAll('[data-lang]')) {
    btn.addEventListener('click', () => setLang(btn.getAttribute('data-lang')));
  }

  /* Reveal on scroll */
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && revealEls.length) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    );
    for (const el of revealEls) observer.observe(el);
  } else {
    for (const el of revealEls) el.classList.add('is-visible');
  }

  /* Release filter (versions page) */
  for (const btn of document.querySelectorAll('[data-release-filter]')) {
    btn.addEventListener('click', () => {
      const filter = btn.getAttribute('data-release-filter');
      for (const other of document.querySelectorAll('[data-release-filter]')) {
        other.classList.toggle('is-active', other === btn);
        other.setAttribute('aria-pressed', other === btn ? 'true' : 'false');
      }
      for (const card of document.querySelectorAll('.release-card[data-release]')) {
        const version = card.getAttribute('data-release') || '';
        const show = filter === 'all' || version.startsWith(filter);
        card.hidden = !show;
      }
    });
  }

  /* Ask AI / demo interactions not needed here. Year */
  for (const node of document.querySelectorAll('[data-cf-year]')) node.textContent = String(new Date().getFullYear());

  /* Header account chip */
  function readSession() {
    try {
      const raw = localStorage.getItem('cf_session');
      if (!raw) return null;
      const session = JSON.parse(raw);
      if (!session || !session.access_token || !session.user) return null;
      return session;
    } catch {
      return null;
    }
  }
  function paintAccountChip() {
    const chip = document.getElementById('cf-account-chip');
    if (!chip) return;
    const session = readSession();
    const label = chip.querySelector('[data-account-label]') || chip;
    if (session && session.user) {
      const name = session.user.name || session.user.email || '';
      label.textContent = t('nav.accountSignedIn', { name: String(name).split('@')[0] });
      chip.classList.add('is-signed-in');
    } else {
      label.textContent = t('nav.account');
      chip.classList.remove('is-signed-in');
    }
  }

  window.CF = {
    config,
    t,
    get lang() {
      return lang;
    },
    setLang,
    applyTranslations,
    applyConfigLinks,
    releaseUrl,
    extensionUrl,
    paintAccountChip,
    readSession,
    noI18n,
  };

  applyConfigLinks();
  applyTranslations();
  paintAccountChip();
  for (const node of document.querySelectorAll('[data-cf-year]')) node.textContent = String(new Date().getFullYear());
})();
