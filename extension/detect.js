/**
 * ClipForge — détecteur de session réseau (content script).
 * Répond au message { type: 'cf:detect' } avec des indices publics :
 * pseudo / nom affiché et présence d'une session ouverte. Aucun jeton
 * d'authentification n'est lu ni transmis.
 */
(() => {
  if (window.__cfDetectLoaded) return;
  window.__cfDetectLoaded = true;
  if (window.top !== window) return;

  const HOSTS = {
    youtube: 'youtube.com',
    tiktok: 'tiktok.com',
    instagram: 'instagram.com',
    facebook: 'facebook.com',
    x: 'x.com',
    threads: 'threads.net',
    linkedin: 'linkedin.com',
    discord: 'discord.com',
    telegram: 'telegram.org',
  };

  function cleanHandle(value) {
    if (!value) return '';
    const text = String(value).trim().replace(/^@/, '').replace(/[/?#].*$/, '');
    if (!text || /\s/.test(text) || text.length > 40) return '';
    if (/^(home|explore|reels|direct|login|signup|search|notifications|messages|feed|in|settings|tv|watch)$/i.test(text)) return '';
    return text;
  }

  function firstHandleFromLinks(selectors) {
    for (const selector of selectors) {
      const links = document.querySelectorAll(selector);
      for (const link of links) {
        const href = link.getAttribute('href') || '';
        const match = href.match(/^\/(@?[A-Za-z0-9_.-]{2,40})\/?$/);
        if (match) {
          const handle = cleanHandle(match[1]);
          if (handle) return handle;
        }
      }
    }
    return '';
  }

  function metaTitle() {
    const meta = document.querySelector('meta[property="og:title"], meta[name="twitter:title"]');
    const content = meta ? meta.getAttribute('content') || '' : '';
    return content.replace(/\s*[•·|]\s*(Instagram|TikTok|Threads|LinkedIn|X|Facebook|YouTube).*$/i, '').trim();
  }

  function nameFromDocument() {
    const meta = metaTitle();
    if (meta && meta.length <= 60 && !/^(Home|Accueil|Feed|Threads|Instagram|TikTok|X|LinkedIn|Facebook|YouTube)$/i.test(meta)) return meta;
    return '';
  }

  function detect() {
    const host = location.hostname.replace(/^www\./, '');
    const result = { platform: null, loggedIn: false, username: '', name: '' };

    if (host.endsWith('youtube.com')) {
      result.platform = 'youtube';
      const avatar = document.querySelector('button#avatar-btn, #avatar-btn, ytd-topbar-menu-button-renderer #avatar-btn');
      const signIn = document.querySelector('a[href*="accounts.google.com/ServiceLogin"], ytd-button-renderer a[href*="ServiceLogin"]');
      result.loggedIn = Boolean(avatar) || (!signIn && Boolean(document.querySelector('ytd-topbar-menu-button-renderer')));
      const account = document.querySelector('#account-name, ytd-topbar-menu-button-renderer #account-name');
      if (account && account.textContent) result.name = account.textContent.trim().slice(0, 60);
      return result;
    }
    if (host.endsWith('tiktok.com')) {
      result.platform = 'tiktok';
      result.username = firstHandleFromLinks(['a[href^="/@"]']);
      result.loggedIn = Boolean(result.username) || Boolean(document.querySelector('[data-e2e="profile-icon"], [data-e2e="upload-icon"]'));
      const nick = document.querySelector('[data-e2e="profile-icon"] img[alt], [data-e2e="live-avatar"] img[alt]');
      if (nick && nick.alt) result.name = nick.alt.trim().slice(0, 60);
      else if (result.username) result.name = `@${result.username}`;
      return result;
    }
    if (host.endsWith('instagram.com')) {
      result.platform = 'instagram';
      result.loggedIn = Boolean(document.querySelector('a[href="/direct/inbox/"], svg[aria-label="Direct"], a[href^="/direct/"]'));
      if (location.pathname.length > 1) {
        result.username = firstHandleFromLinks(['a[href^="/"][href*="/"]']);
      }
      const alt = document.querySelector('img[alt][src*="cdninstagram"]');
      if (!result.username && alt) {
        const candidate = cleanHandle((alt.getAttribute('alt') || '').split(' ')[0]);
        if (candidate && /^[A-Za-z0-9_.]{2,30}$/.test(candidate)) result.username = candidate;
      }
      result.name = result.username ? `@${result.username}` : nameFromDocument();
      return result;
    }
    if (host.endsWith('facebook.com')) {
      result.platform = 'facebook';
      result.loggedIn = Boolean(document.querySelector('[aria-label="Votre profil"], [aria-label="Your profile"], a[href*="/me/"], [data-testid="bluebar_profile_image"]'));
      result.name = nameFromDocument();
      const profile = document.querySelector('a[href*="/me/"]');
      if (profile) {
        const aria = profile.getAttribute('aria-label') || '';
        if (aria) result.name = aria.trim().slice(0, 60);
      }
      return result;
    }
    if (host === 'x.com' || host.endsWith('twitter.com')) {
      result.platform = 'x';
      const profileLink = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]');
      if (profileLink) {
        result.username = cleanHandle(profileLink.getAttribute('href') || '');
        result.loggedIn = true;
      }
      const account = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]');
      if (account) {
        result.loggedIn = true;
        const texts = account.textContent ? account.textContent.trim().split('\n').filter(Boolean) : [];
        const nick = texts.find((line) => line.length <= 50);
        if (nick) result.name = nick;
      }
      return result;
    }
    if (host.endsWith('threads.net') || host.endsWith('threads.com')) {
      result.platform = 'threads';
      result.loggedIn = Boolean(document.querySelector('a[href="/settings"], a[href*="/settings"], [aria-label="Create"], svg[aria-label="Create"]'));
      result.username = firstHandleFromLinks(['a[href^="/@"][href$="/"]']);
      result.name = result.username ? `@${result.username}` : nameFromDocument();
      return result;
    }
    if (host.endsWith('linkedin.com')) {
      result.platform = 'linkedin';
      result.loggedIn = Boolean(document.querySelector('.global-nav__me, [class*="global-nav__me"], img.global-nav__me-photo, [data-control-name="identity_profile_photo"]'));
      const me = document.querySelector('.global-nav__me-photo[alt], img.global-nav__me-photo');
      if (me && me.alt) result.name = me.alt.trim().slice(0, 60);
      else result.name = nameFromDocument();
      return result;
    }
    if (host.endsWith('discord.com')) {
      result.platform = 'discord';
      let hasToken = false;
      try {
        hasToken = Boolean(localStorage.getItem('token'));
      } catch {
        hasToken = false;
      }
      result.loggedIn = hasToken || Boolean(document.querySelector('[data-list-item-id="guildsnav___home"], [class*="avatar_"]'));
      const avatar = document.querySelector('[class*="avatar_"][aria-label], img[class*="avatar_"]');
      if (avatar) result.name = (avatar.getAttribute('aria-label') || avatar.getAttribute('alt') || '').trim().slice(0, 60);
      return result;
    }
    if (host.endsWith('telegram.org')) {
      result.platform = 'telegram';
      let hasAuth = false;
      try {
        hasAuth = Object.keys(localStorage).some((key) => /auth_key|dc\d+_auth/i.test(key));
      } catch {
        hasAuth = false;
      }
      result.loggedIn = hasAuth || Boolean(document.querySelector('.ChatList, .chat-list, #LeftColumn'));
      return result;
    }
    return result;
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'cf:detect') return false;
    try {
      sendResponse(detect());
    } catch {
      sendResponse({ loggedIn: false, username: '', name: '' });
    }
    return false;
  });
})();
