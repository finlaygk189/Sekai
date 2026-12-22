// Sekai's new screens. The shell (sidebar, bottom bar, router) and the pages rebuilt so far: Home, Settings
// and More. The add-on pages from the old Sekai (Anime, YouTube, Stats…) run inside it unchanged, through
// window.omViews, the same small interface the old Sekai gives them. Pages not rebuilt yet (a series,
// the reader, search, sources) open in the old Sekai for now.
(() => {
  // ---------- Helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : String(k));
    return el;
  }
  // Every page's data is kept on this device as it comes in, so with no connection the page shows the last copy.
  const KEEP = /^\/api\/(?!files\/|media|books\/cover|comics\/media|novels\/media|sekai\/update|anilist\/compare)/;
  async function api(path, options = {}) {
    const isRead = !options.method || options.method === 'GET';
    let res;
    try {
      res = await fetch(path, { ...options, credentials: 'same-origin',
        headers: { 'X-OmniReader': '1', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
        body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body });
    } catch {
      const saved = isRead && window.SekaiOffline ? await window.SekaiOffline.response(path).catch(() => null) : null;
      if (saved != null) { offlineNote(true); return saved; }
      throw new Error(isRead ? 'You\'re offline, and this hasn\'t been opened on this device before. Downloaded chapters are in Offline.' : 'You\'re offline, so this can\'t be changed right now.');
    }
    if (res.status === 401) { location.href = '/sekai-login'; throw new Error('Sign in first.'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error?.message || `Request failed (${res.status})`), { status: res.status });
    offlineNote(false);
    if (isRead && KEEP.test(path) && window.SekaiOffline?.remember) window.SekaiOffline.remember(path, data);
    return data;
  }
  // A small note at the top while pages are showing saved copies.
  function offlineNote(on) {
    let n = document.getElementById('offline-note');
    if (!on) { if (n) n.remove(); return; }
    if (n) return;
    n = document.createElement('div');
    n.id = 'offline-note';
    n.className = 'offline-note';
    n.textContent = 'Offline: showing what was saved on this device.';
    document.querySelector('.page')?.prepend(n);
  }
  addEventListener('online', () => offlineNote(false));
  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
  }
  const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const ago = (iso) => {
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    return m < 60 ? `${Math.max(1, m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 2880 ? 'yesterday' : `${Math.round(m / 1440)} days ago`;
  };

  // ---------- Pages and icons ----------
  const svg = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const ICON = {
    home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    discover: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    anime: '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M7 21h10"/><path d="m10 8 5 2-5 2z"/>',
    youtube: '<path d="M2.5 17a24 24 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.6 49.6 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24 24 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.6 49.6 0 0 1-16.2 0A2 2 0 0 1 2.5 17"/><path d="m10 15 5-3-5-3z"/>',
    friends: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
    collection: '<path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/>',
    updates: '<path d="M10.3 21a2 2 0 0 0 3.4 0"/><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/>',
    stats: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9M13 17V5M8 17v-3"/>',
    readlists: '<path d="M4 5h11M4 10h11M4 15h7M4 20h16"/><path d="M15 15l2.5 2.5L22 12.5"/>',
    games: '<rect width="20" height="12" x="2" y="6" rx="2"/><path d="M6 12h4M8 10v4M15 13h.01M18 11h.01"/>',
    films: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18M17 3v18M3 7.5h4M3 12h18M3 16.5h4M17 7.5h4M17 16.5h4"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    wrapped: '<path d="M20 12v9H4v-9"/><path d="M2 7h20v5H2z"/><path d="M12 21V7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/>',
    books: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
    sources: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    downloads: '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
    settings: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    apps: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
    old: '<path d="M7 17 17 7"/><path d="M7 7h10v10"/>',
  };
  // old: still the old Sekai's page (opens there).
  const PAGES = [
    { id: 'home', label: 'Home', href: '#/home' },
    { id: 'discover', label: 'Discover', href: '#/discover' },
    { id: 'anime', label: 'Anime', href: '#/anime' },
    { id: 'youtube', label: 'YouTube', href: '#/youtube' },
    { id: 'friends', label: 'Friends', href: '#/friends' },
    { id: 'collection', label: 'My library', href: '#/collection' },
    { id: 'updates', label: 'Updates', href: '#/updates' },
    { id: 'stats', label: 'Stats', href: '#/stats' },
    { id: 'games', label: 'Games', href: '#/games' },
    { id: 'readlists', label: 'Reading lists', href: '#/readlists' },
    { sep: true },
    { id: 'books', label: 'My books', href: '#/books' },
    { id: 'sources', label: 'Sources', href: '#/sources' },
    { id: 'downloads', label: 'Offline', href: '#/downloads' },
    { id: 'settings', label: 'Settings', href: '#/settings' },
  ];
  const TABBAR = ['home', 'anime', 'collection', 'updates', 'more'];
  const MORE_EXTRA = [{ id: 'films', label: 'Films & TV', href: '#/films' }, { id: 'calendar', label: 'This week', href: '#/calendar' }, { id: 'wrapped', label: `${new Date().getFullYear()} Wrapped`, href: '#/wrapped' }];

  // ---------- The interface add-ons use (same as the old Sekai's) ----------
  const views = [], homeHooks = [], pageHooks = [], badges = {};
  let mounted = null, homeDash = null;
  const runHomeHooks = () => { if (homeDash && homeDash.isConnected) for (const hook of homeHooks) try { hook(homeDash); } catch (e) { console.error(e); } };
  window.omViews = {
    register(view) { views.push(view); if (started) route(); },
    onHome(hook) { homeHooks.push(hook); runHomeHooks(); },
    onPage(test, run) { pageHooks.push({ test, run }); },  // Settings runs the ones for /settings (see addonSections)
    badge(id, count) { badges[id] = count; drawBadges(); },
    go, api, esc, today,
  };

  // Where an address from an add-on or link goes: our pages stay here, the old Sekai's open there.
  function go(path) {
    if (!path) return;
    if (/^https?:/.test(path)) { location.href = path; return; }
    if (path === '/' || path === '/#' || path === '#') { location.hash = '#/home'; return; }
    if (path === '/#manga') { location.hash = '#/home?mode=manga'; return; }
    if (path.startsWith('/#/')) { location.hash = path.slice(1); return; }
    if (path.startsWith('#/')) { location.hash = path; return; }
    if (path === '/sources') { location.hash = '#/sources'; return; }
    if (path === '/downloads') { location.hash = '#/downloads'; return; }
    const read = path.match(/^\/read\/([^/?#]+)\/([^/?#]+)/);
    if (read) { location.hash = `#/read/${read[1]}/${read[2]}`; return; }
    if (path.startsWith('/discover')) { location.hash = `#/discover${path.slice('/discover'.length)}`; return; }
    const title = path.match(/^\/title\/([^?#]+)/);
    if (title) { location.hash = `#/title/${title[1]}`; return; }
    location.href = path;  // the old Sekai's pages: /title/…, /read/…, /discover, /settings…
  }

  // ---------- Router ----------
  let started = false;
  const parse = () => {
    const raw = (location.hash || '#/home').slice(1), q = raw.indexOf('?');
    return { path: q < 0 ? raw : raw.slice(0, q), params: new URLSearchParams(q < 0 ? '' : raw.slice(q + 1)) };
  };
  function route() {
    const { path, params } = parse();
    const main = $('#main');
    const view = views.find((v) => path === v.prefix || path.startsWith(v.prefix + '/'));
    const id = view ? view.id : (path.replace(/^\//, '').split('/')[0] || 'home');
    const key = path + '?' + params;
    if (mounted && mounted.key === key) return;
    document.body.classList.toggle('reading', id === 'read');
    if (mounted?.view?.unmount) try { mounted.view.unmount(); } catch { /* */ }
    if (mounted?.reading) window.SekaiReader?.close();
    for (const el of $('#main').children) el._unfold?.();
    mounted = { key, view, reading: id === 'read' };
    homeDash = null;
    main.replaceChildren();
    window.scrollTo(0, 0);
    let title = 'Home';
    if (view) {
      title = view.title;
      const host = h('section', { class: 'page-enter' });
      main.append(host);
      try { view.mount(host, path.slice(view.prefix.length).replace(/^\//, ''), params); }
      catch (e) { host.textContent = 'This page failed to load: ' + e.message; console.error(e); }
      foldHeading(host);
    } else if (id === 'settings') { title = 'Settings'; renderSettings(main, params); }
    else if (id === 'read') {
      const [, , rawTitle, rawChapter] = path.split('/');
      window.SekaiReader.pageHooks = () => pageHooks;
      window.SekaiReader.open(main, decodeURIComponent(rawTitle || ''), decodeURIComponent(rawChapter || ''), { api, toast, go });
      markNav(null);
      return;
    }
    else if (id === 'downloads') { title = 'Offline'; renderDownloads(main); }
    else if (id === 'books') { title = 'My books'; renderBooks(main); }
    else if (id === 'sources') { title = 'Sources'; renderSources(main); }
    else if (id === 'discover') { title = 'Discover'; renderDiscover(main, params); }
    else if (id === 'title') { title = 'Series'; renderTitle(main, decodeURIComponent(path.slice('/title/'.length))); }
    else if (id === 'more') { title = 'More'; renderMore(main); }
    else { renderHome(main, params); }
    $('#title').textContent = title;
    document.title = title === 'Home' ? 'Sekai' : `${title} · Sekai`;
    markNav(view ? view.id : id);
  }

  // Add-on pages start with their own eyebrow and big heading (made for the old Sekai, which had no header).
  // Here the header already says where you are, so the page's heading goes up into it.
  function foldHeading(host) {
    const fold = () => {
      const h1 = host.querySelector('h1:not(.folded-heading)');
      if (!h1 || h1.getBoundingClientRect().top - host.getBoundingClientRect().top > 260) return;  // not the page's own heading
      h1.classList.add('folded-heading');
      const eb = h1.previousElementSibling;
      if (eb && eb.classList.contains('eyebrow')) eb.classList.add('folded-heading');
    };
    fold();
    // Pages that draw themselves again (after loading, or on every change) get folded again.
    const obs = new MutationObserver(fold);
    obs.observe(host, { childList: true, subtree: true });
    host._unfold = () => obs.disconnect();
  }

  // ---------- Navigation ----------
  function navLink(p, cls) {
    const a = h('a', { href: p.href, class: [cls, p.old ? 'old' : null].filter(Boolean).join(' ') || null, 'data-id': p.id, title: p.old ? `${p.label} (opens the old Sekai for now)` : null, html: svg(ICON[p.id] || ICON.more) },
      h('span', {}, p.label), h('b', { class: 'badge', hidden: true }));
    return a;
  }
  function drawNav() {
    const side = $('#side-nav');
    side.replaceChildren(...PAGES.map((p) => (p.sep ? h('div', { class: 'side-sep' }) : navLink(p))));
    const bar = $('#tabbar');
    bar.replaceChildren(...TABBAR.map((id) => (id === 'more' ? navLink({ id: 'more', label: 'More', href: '#/more' }) : navLink(PAGES.find((p) => p.id === id)))));
    const spot = $('#apps-spot');
    if (window.Suite) spot.replaceChildren(window.Suite.appsButton(appsOpts));
    drawBadges();
  }
  function markNav(id) {
    const inMore = !TABBAR.includes(id) && [...PAGES, ...MORE_EXTRA].some((p) => p.id === id);  // a series' page isn't under More
    for (const a of document.querySelectorAll('#side-nav [data-id], #tabbar [data-id]')) {
      const on = a.dataset.id === id || (a.closest('#tabbar') && a.dataset.id === 'more' && inMore);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    }
  }
  function drawBadges() {
    let more = 0;
    for (const a of document.querySelectorAll('#side-nav [data-id], #tabbar [data-id]')) {
      const b = a.querySelector('.badge'); if (!b) continue;
      const n = a.dataset.id === 'more' ? null : badges[a.dataset.id] || 0;
      if (n == null) continue;
      b.hidden = !n; b.textContent = n > 99 ? '99+' : String(n);
      if (a.closest('#tabbar') == null && !TABBAR.includes(a.dataset.id)) more += n;
    }
    const mb = $('#tabbar [data-id="more"] .badge');
    if (mb) { mb.hidden = !more; mb.textContent = more > 99 ? '99+' : String(more); }
  }
  // Your own copy (Tailscale name, no port) gets every app; a friend's gets the apps it's linked to.
  let LINKED = [];
  const owner = () => location.hostname.endsWith('.ts.net') && !location.port;
  const appsOpts = () => ({ current: 'sekai', owner: owner(), also: LINKED });

  // Links inside pages: addresses like /#/anime/21 stay in the new screens.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.button || a.target === '_blank') return;
    const href = a.getAttribute('href');
    if (href.includes('old=1')) return;  // a link to the old screens on purpose
    if (href.startsWith('/#') || href === '/' || href.startsWith('/title/') || href.startsWith('/read/') || href === '/downloads' || href === '/sources') { e.preventDefault(); go(href); }
  });

  // ---------- Home ----------
  const coverOf = (t) => (t?.coverUrl ? h('img', { src: t.coverUrl, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: (e) => e.target.replaceWith(h('span', { class: 'ph' }, t.title || '')) }) : h('span', { class: 'ph' }, t?.title || ''));
  const readUrl = (p) => `#/read/${encodeURIComponent(p.titleId)}/${encodeURIComponent(p.chapterId)}`;
  const titleUrl = (id) => `#/title/${encodeURIComponent(id)}`;
  const chapterName = (p) => p.chapterTitle || (p.chapterNumber != null ? `Chapter ${p.chapterNumber}` : 'Next chapter');
  const pctOf = (p, t) => (t?.chapterCount && p.chapterNumber ? Math.min(100, Math.round((100 * p.chapterNumber) / t.chapterCount)) : null);

  async function renderHome(main, params) {
    const manga = params.get('mode') === 'manga';
    const q = h('input', { type: 'search', placeholder: 'Search manga, novels and anime', 'aria-label': 'Search', enterkeyhint: 'search' });
    const form = h('form', { class: 'search home-search-container', role: 'search', html: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
      onsubmit: (e) => { e.preventDefault(); if (q.value.trim()) location.hash = `#/discover?q=${encodeURIComponent(q.value.trim())}`; } }, q);
    const mode = h('nav', { class: 'mode', 'aria-label': 'Show' },
      h('a', { href: '#/home', 'aria-current': manga ? null : 'page' }, 'Everything'),
      h('a', { href: '#/home?mode=manga', 'aria-current': manga ? 'page' : null }, 'Manga & novels'),
      h('a', { href: '#/anime' }, 'Anime'));
    const dash = h('div', { class: 'dashboard page-enter' }, form, mode);
    main.append(dash);
    homeDash = dash;
    if (!manga) runHomeHooks();

    let history = [], library = [];
    try { [{ history }, { entries: library }] = await Promise.all([api('/api/history'), api('/api/library')]); }
    catch (e) { dash.append(h('p', { class: 'empty' }, e.message)); return; }
    if (!dash.isConnected) return;
    const seen = new Set(), recent = [];
    for (const p of history) if (p.title && !seen.has(p.titleId)) { seen.add(p.titleId); recent.push(p); }
    const first = recent.find((p) => !p.completed) || recent[0];
    if (first) {
      const pct = pctOf(first, first.title);
      const hero = h('a', { class: 'om-hero', href: readUrl(first) },
        h('span', { class: 'cover' }, coverOf(first.title)),
        h('div', {}, h('small', {}, 'CONTINUE READING'), h('h2', {}, first.title.title),
          h('p', {}, `${chapterName(first)} · ${ago(first.updatedAt)}`),
          pct != null ? h('div', { class: 'bar' }, h('i', { style: `width:${pct}%` })) : null,
          h('span', { class: 'go' }, '▶ Resume')));
      mode.after(hero);
    }
    const rest = recent.filter((p) => p !== first).slice(0, 14);
    if (rest.length) dash.append(shelf('KEEP READING', 'Recently read', null, rest.map((p) => tile(readUrl(p), p.title, chapterName(p), pctOf(p, p.title)))));
    const reading = library.filter((e) => e.status === 'reading' && !seen.has(e.title.id));
    const planned = library.filter((e) => e.status === 'planned');
    if (reading.length) dash.append(shelf('YOUR LIBRARY', 'Reading', '/#/collection', reading.slice(0, 20).map((e) => tile(titleUrl(e.title.id), e.title, e.title.format))));
    if (planned.length) dash.append(shelf('YOUR LIBRARY', 'Plan to read', '/#/collection', planned.slice(0, 20).map((e) => tile(titleUrl(e.title.id), e.title, e.title.format))));
    if (!recent.length && !library.length) dash.append(h('div', { class: 'card empty' }, 'Nothing here yet. Search above or open Discover to find something to read.'));
    if (!manga) airing(dash);
    runHomeHooks();
  }
  function tile(href, t, line, pct) {
    return h('a', { class: 'tile', href }, h('span', { class: 'cover' }, coverOf(t)), h('b', {}, t?.title || ''),
      line ? h('small', {}, line) : null, pct != null ? h('span', { class: 'bar' }, h('i', { style: `width:${pct}%` })) : null);
  }
  function shelf(eyebrow, title, more, tiles) {
    return h('section', { class: 'block' },
      h('div', { class: 'section-heading' }, h('div', {}, h('span', { class: 'eyebrow' }, eyebrow), h('h2', {}, title)), more ? h('a', { class: 'text-link', href: more }, 'See all') : null),
      h('div', { class: 'shelf' }, tiles));
  }
  async function airing(dash) {
    const now = Math.floor(Date.now() / 1000);
    let cal;
    try { cal = await api(`/api/anime/calendar?from=${now - 3600}&to=${now + 86400}`); } catch { return; }
    const items = (cal.items || []).filter((i) => i.kind === 'anime');
    if (!items.length || !dash.isConnected) return;
    dash.append(shelf('ANIME', 'Airing in the next 24 hours', '/#/calendar', items.slice(0, 12).map((i) =>
      tile(`/#/anime/${i.mediaId}`, { title: i.title, coverUrl: i.coverUrl }, `Ep ${i.episode} · ${new Date(i.at).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`))));
  }

  // ---------- A series: cover, details, library status and its chapters ----------
  const STATUS = [['reading', 'Reading'], ['planned', 'Plan to read'], ['completed', 'Completed'], ['on-hold', 'On hold'], ['dropped', 'Dropped']];
  const FORMAT = { manga: 'Manga', manhwa: 'Manhwa', manhua: 'Manhua', webtoon: 'Webtoon', novel: 'Novel', comic: 'Comic', book: 'Book', unknown: '' };
  const chapterLabel = (c) => {
    const n = c.number != null ? `Chapter ${c.number}` : '';
    const name = c.title && c.title !== n && !/^chapter\s*[\d.]+$/i.test(c.title.trim()) ? c.title : '';
    return [c.volume ? `Vol. ${c.volume}` : '', n, name].filter(Boolean).join(' · ') || c.title || 'Chapter';
  };

  async function renderTitle(main, id) {
    const page = h('div', { class: 'title-page page-enter' }, h('p', { class: 'hint' }, 'Loading…'));
    main.append(page);
    let title = null, entry = null, detail = null, history = [], ratings = null;
    // Quick first: what Sekai already knows (library or last search), then the source for chapters.
    const [preview, lib, hist] = await Promise.all([
      api(`/api/titles/${encodeURIComponent(id)}/preview`).catch(() => null),
      api('/api/library').catch(() => ({ entries: [] })),
      api(`/api/history?titleId=${encodeURIComponent(id)}&includeTitle=0`).catch(() => ({ history: [] })),
    ]);
    if (!page.isConnected) return;
    entry = lib.entries.find((e) => e.title.id === id || (e.linkedSources || []).some((l) => l.id === id)) || null;
    title = preview?.title || entry?.title || null;
    history = hist.history || [];
    const state = { sort: 'desc', q: '', shown: 80, chaptersError: '' };
    let ctx = null;
    const draw = () => { ctx = Object.assign(ctx || {}, { id, title, entry: ctx ? ctx.entry : entry, detail, history, ratings, state, reload }); drawTitle(page, ctx); };
    const reload = async (refresh) => {
      state.chaptersError = '';
      try { detail = await api(`/api/titles/${encodeURIComponent(id)}${refresh ? '?refresh=1' : ''}`); title = detail.title; }
      catch (e) { state.chaptersError = e.message; }
      if (page.isConnected) draw();
      // The source is still fetching new chapters in the background: look again shortly.
      if (detail?.chapterState?.updating && page.isConnected) setTimeout(() => page.isConnected && reload(false), 4000);
    };
    if (title) draw();
    await reload(false);
    if (!title) { page.replaceChildren(h('div', { class: 'card empty' }, state.chaptersError || 'This series couldn\'t be found.')); return; }
    api(`/api/ratings/${encodeURIComponent(id)}`).then((r) => { ratings = r; if (page.isConnected) draw(); }).catch(() => {});
  }

  function drawTitle(page, ctx) {
    const { id, title, entry, detail, history, ratings, state } = ctx;
    $('#title').textContent = FORMAT[title.format] || 'Series';
    document.title = `${title.title} · Sekai`;
    const chapters = detail?.chapters || [];
    const progress = entry?.progress || history[0] || null;
    const readIds = new Set(history.filter((p) => p.completed || (progress && p.chapterId !== progress.chapterId)).map((p) => p.chapterId));
    // Chapters come newest first from most sources; "next" is the one after where you are.
    const ordered = [...chapters].sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
    const at = progress ? ordered.findIndex((c) => c.id === progress.chapterId) : -1;
    const next = progress ? (progress.completed ? ordered[at + 1] : ordered[at]) || ordered[at] : ordered.find((c) => c.readable) || ordered[0];
    const resumeHref = progress && !progress.completed ? readUrl(progress) : next ? readUrl({ titleId: id, chapterId: next.id }) : null;
    const resumeText = progress ? (progress.completed && next && next.id !== progress.chapterId ? `Read ${chapterLabel(next)}` : `Resume ${chapterName(progress)}`) : 'Start reading';

    // Library status: a select that adds, moves or removes.
    const status = h('select', { 'aria-label': 'Library status', class: 'status-select' },
      h('option', { value: '' }, entry ? 'Remove from library' : '+ Add to library'),
      STATUS.map(([v, l]) => h('option', { value: v, selected: entry?.status === v ? true : null }, l)));
    if (!entry) status.value = '';
    status.addEventListener('change', async () => {
      try {
        if (!status.value) {
          if (!entry || !confirm(`Remove ${title.title} from your library? Your reading progress stays.`)) { status.value = entry?.status || ''; return; }
          await api(`/api/library/${encodeURIComponent(entry.id)}`, { method: 'DELETE' }); ctx.entry = null; toast('Removed from your library.');
        } else if (!entry) {
          ctx.entry = (await api('/api/library', { method: 'POST', body: { title, status: status.value } })).entry; toast('Added to your library.');
        } else {
          ctx.entry = (await api(`/api/library/${encodeURIComponent(entry.id)}`, { method: 'PATCH', body: { status: status.value } })).entry; toast('Saved.');
        }
      } catch (e) { toast(e.message); }
      drawTitle(page, ctx);
    });
    const fav = entry ? h('button', { class: `icon-btn fav${entry.favorite ? ' on' : ''}`, type: 'button', 'aria-pressed': String(!!entry.favorite), 'aria-label': entry.favorite ? 'Favourite (tap to remove)' : 'Add to favourites',
      html: svg('<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z"/>'),
      onclick: async () => {
        try { ctx.entry = (await api(`/api/library/${encodeURIComponent(entry.id)}`, { method: 'PATCH', body: { favorite: !entry.favorite } })).entry; drawTitle(page, ctx); }
        catch (e) { toast(e.message); }
      } }) : null;

    const score = (r, name) => (r?.status === 'rated' && r.score != null ? h(r.url ? 'a' : 'span', { class: 'rating', href: r.url || null, target: r.url ? '_blank' : null, rel: 'noopener' },
      h('b', {}, r.scale === 100 ? `${r.score}%` : r.score.toFixed(2)), h('span', {}, name)) : null);
    const desc = (title.description || '').trim();
    const descEl = desc ? h('p', { class: 'desc clamp' }, desc) : null;
    const more = desc.length > 260 ? h('button', { class: 'text-link', type: 'button', onclick: () => { descEl.classList.toggle('clamp'); more.textContent = descEl.classList.contains('clamp') ? 'More' : 'Less'; } }, 'More') : null;

    const head = h('div', { class: 'title-head' },
      h('div', { class: 'cover title-cover' }, coverOf(title)),
      h('div', { class: 'title-info' },
        h('div', { class: 'kicker' }, [FORMAT[title.format], title.status && title.status !== 'unknown' ? title.status[0].toUpperCase() + title.status.slice(1) : '',
          chapters.length ? `${chapters.length} chapters` : title.chapterCount ? `${title.chapterCount} chapters` : ''].filter(Boolean).join(' · ')),
        h('h2', { class: 'title-name' }, title.title),
        title.authors?.length ? h('p', { class: 'muted' }, title.authors.join(', ')) : null,
        ratings ? h('div', { class: 'ratings' }, score(ratings.anilist, 'AniList'), score(ratings.mal, 'MyAnimeList')) : null,
        h('div', { class: 'title-actions' },
          resumeHref ? h('a', { class: 'primary', href: resumeHref }, '▶ ', resumeText) : h('span', { class: 'hint' }, state.chaptersError ? '' : 'Loading chapters…'),
          h('div', { class: 'title-actions-row' }, status, fav))));
    const genres = title.genres?.length ? h('div', { class: 'genres' }, title.genres.slice(0, 12).map((g) => h('span', { class: 'tag' }, g))) : null;

    // Chapters
    const q = state.q.trim().toLowerCase();
    let list = state.sort === 'desc' ? [...ordered].reverse() : ordered;
    if (q) list = list.filter((c) => chapterLabel(c).toLowerCase().includes(q) || String(c.number ?? '').startsWith(q));
    const search = h('input', { type: 'search', placeholder: 'Find a chapter', 'aria-label': 'Find a chapter', value: state.q, inputmode: 'search' });
    search.addEventListener('input', () => { state.q = search.value; state.shown = 80; const pos = search.selectionStart; drawTitle(page, ctx); const again = page.querySelector('.chapter-tools input'); again?.focus(); again?.setSelectionRange(pos, pos); });
    const row = (c) => {
      const read = readIds.has(c.id) || (progress?.completed && c.id === progress.chapterId);
      const current = progress && !progress.completed && c.id === progress.chapterId;
      const sub = [c.group, c.publishedAt ? new Date(c.publishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '', c.language && c.language !== 'en' ? c.language.toUpperCase() : ''].filter(Boolean).join(' · ');
      const body = [h('span', { class: 'ch-main' }, h('b', {}, chapterLabel(c)), sub ? h('small', {}, sub) : null),
        current ? h('span', { class: 'ch-state now' }, `${Math.round((progress.position || 0) * 100)}%`) : read ? h('span', { class: 'ch-state', 'aria-label': 'Read' }, '✓') : null];
      if (!c.readable) return h(c.externalUrl ? 'a' : 'div', { class: 'chapter off', href: c.externalUrl || null, target: c.externalUrl ? '_blank' : null, rel: 'noopener', title: c.unavailableReason || 'Not readable here' }, body);
      return h('a', { class: `chapter${read ? ' read' : ''}${current ? ' current' : ''}`, href: readUrl({ titleId: id, chapterId: c.id }) }, body);
    };
    const chapterBlock = h('section', { class: 'block' },
      h('div', { class: 'section-heading' }, h('div', {}, h('span', { class: 'eyebrow' }, 'CHAPTERS'), h('h2', {}, chapters.length ? `${chapters.length} chapters` : 'Chapters')),
        h('button', { class: 'text-link', type: 'button', onclick: () => ctx.reload(true) }, '↻ Check for new')),
      detail?.chapterState?.updating ? h('p', { class: 'hint', style: 'margin:-4px 2px 10px' }, 'Checking the source for new chapters…') : null,
      state.chaptersError ? h('div', { class: 'card empty' }, `Chapters couldn't load: ${state.chaptersError}`) : null,
      chapters.length ? h('div', { class: 'chapter-tools' }, h('div', { class: 'input-icon', html: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>') }, search),
        h('button', { class: 'secondary', type: 'button', onclick: () => { state.sort = state.sort === 'desc' ? 'asc' : 'desc'; drawTitle(page, ctx); } }, state.sort === 'desc' ? 'Newest first' : 'Oldest first')) : null,
      chapters.length ? h('div', { class: 'chapters' }, list.slice(0, state.shown).map(row)) : (!state.chaptersError && detail ? h('div', { class: 'card empty' }, 'No chapters from this source yet.') : null),
      list.length > state.shown ? h('button', { class: 'secondary', type: 'button', style: 'width:100%;margin-top:10px', onclick: () => { state.shown += 200; drawTitle(page, ctx); } }, `Show ${Math.min(200, list.length - state.shown)} more`) : null);

    const series = detail?.series?.books?.length > 1 ? h('section', { class: 'block' },
      h('div', { class: 'section-heading' }, h('div', {}, h('span', { class: 'eyebrow' }, 'SERIES'), h('h2', {}, detail.series.name))),
      h('div', { class: 'shelf' }, detail.series.books.map((b) => tile(titleUrl(b.id), b, b.id === id ? 'This one' : '')))) : null;

    const extra = h('div', { class: 'title-links' },
      title.url ? h('a', { class: 'text-link', href: title.url, target: '_blank', rel: 'noopener' }, 'Open on the source ↗') : null,
      h('a', { class: 'text-link', href: `/title/${encodeURIComponent(id)}?old=1` }, 'Other editions on the old page ↗'),
      title.providerId === 'local' ? h('button', { class: 'text-link', type: 'button', style: 'color:var(--danger)', onclick: async () => {
        if (!confirm(`Delete ${title.title}? The imported file and its reading progress are removed from Sekai.`)) return;
        try { await api(`/api/imports/${encodeURIComponent(id)}`, { method: 'DELETE' }); toast('Deleted.'); location.hash = '#/books'; } catch (e) { toast(e.message); }
      } }, 'Delete this file') : null);

    page.replaceChildren(...[head, genres, descEl, more, extra, series, chapterBlock].filter(Boolean));
  }

  // ---------- Discover: search your sources, or browse what's popular ----------
  const FORMATS = [['', 'All'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua'], ['novel', 'Novels']];
  let sourceNames = null;
  const sourceName = async (id) => {
    if (!sourceNames) sourceNames = api('/api/providers').then((r) => new Map(r.providers.map((p) => [p.id, p.name]))).catch(() => new Map());
    return (await sourceNames).get(id) || '';
  };
  function discoverUrl(q, format) {
    const p = new URLSearchParams(); if (q) p.set('q', q); if (format) p.set('format', format);
    return `#/discover${p.toString() ? `?${p}` : ''}`;
  }

  async function renderDiscover(main, params) {
    const q = (params.get('q') || '').trim(), format = params.get('format') || '';
    const input = h('input', { type: 'search', placeholder: 'Search your sources', 'aria-label': 'Search', value: q, enterkeyhint: 'search' });
    const form = h('form', { class: 'search', role: 'search', html: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
      onsubmit: (e) => { e.preventDefault(); location.hash = discoverUrl(input.value.trim(), format); } }, input);
    const chips = h('nav', { class: 'mode', 'aria-label': 'Kind' }, FORMATS.map(([v, l]) => h('a', { href: discoverUrl(q, v), 'aria-current': v === format ? 'page' : null }, l)));
    const body = h('div');
    main.append(h('div', { class: 'page-enter' }, form, chips, body));
    if (!q) input.focus({ preventScroll: true });
    if (q) await searchResults(body, q, format);
    else await browseShelves(body, format);
  }

  async function searchResults(body, q, format) {
    let page = 1, all = [];
    const grid = h('div', { class: 'book-grid' }), note = h('p', { class: 'hint', style: 'margin:0 2px 12px' }, `Searching your sources for “${q}”…`);
    const moreBtn = h('button', { class: 'secondary', type: 'button', style: 'width:100%;margin-top:16px', hidden: true }, 'More results');
    body.replaceChildren(note, grid, moreBtn);
    const load = async () => {
      moreBtn.disabled = true; moreBtn.textContent = 'Loading…';
      let r;
      try { r = await api(`/api/search?${new URLSearchParams({ q, page: String(page), ...(format ? { format } : {}) })}`); }
      catch (e) { note.textContent = `Search failed: ${e.message}`; moreBtn.hidden = true; return; }
      if (!body.isConnected) return;
      const names = new Map((r.sources || []).map((s) => [s.id, s.name]));
      const fresh = r.titles.filter((t) => !all.some((a) => a.id === t.id));
      all = all.concat(fresh);
      grid.append(...fresh.map((t) => resultCard(t, names.get(t.providerId) || '')));
      const failed = (r.errors || []).length;
      note.textContent = all.length
        ? `${all.length} result${all.length === 1 ? '' : 's'} for “${q}”${failed ? ` · ${failed} source${failed === 1 ? '' : 's'} didn't answer` : ''}`
        : `Nothing found for “${q}”${failed ? ` (${failed} source${failed === 1 ? '' : 's'} didn't answer)` : ''}. Try a shorter name, or another spelling.`;
      if (failed) note.title = r.errors.map((e) => `${names.get(e.providerId) || e.providerId}: ${e.message}`).join('\n');
      moreBtn.hidden = !r.hasMore; moreBtn.disabled = false; moreBtn.textContent = 'More results';
    };
    moreBtn.addEventListener('click', () => { page++; load(); });
    await load();
  }
  function resultCard(t, source) {
    const editions = (t.editions || []).length;
    return h('a', { class: 'book-card', href: titleUrl(t.id) },
      h('div', { class: 'book-cover-wrap' }, h('span', { class: 'cover' }, coverOf(t)), FORMAT[t.format] ? h('span', { class: 'format-chip' }, FORMAT[t.format]) : null),
      h('h3', {}, t.title), h('p', {}, [source, editions ? `+${editions} more source${editions === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ') || (t.authors || []).join(', ')));
  }

  // Browsing: popular lists from MangaBaka / AniList / MAL. Tapping one looks for it in your sources.
  async function browseShelves(body, format) {
    const shelves = format === 'novel' ? [['novels', 'Popular novels']] : format === 'manhwa' ? [['manhwa', 'Popular manhwa']] : format === 'manhua' ? [['manhua', 'Popular manhua']]
      : format === 'manga' ? [['manga', 'Popular manga']] : [['trending', 'Trending now'], ['popular', 'Most popular'], ['top', 'Top rated'], ['manhwa', 'Popular manhwa'], ['novels', 'Popular novels']];
    body.replaceChildren(h('p', { class: 'hint', style: 'margin:0 2px 16px' }, 'Popular lists from MangaBaka, AniList and MyAnimeList. Tap one to find it in your sources.'));
    for (const [shelfId, name] of shelves) {
      const row = h('div', { class: 'shelf' }, h('p', { class: 'hint' }, 'Loading…'));
      body.append(h('section', { class: 'block' }, h('div', { class: 'section-heading' }, h('div', {}, h('span', { class: 'eyebrow' }, 'DISCOVER'), h('h2', {}, name))), row));
      api(`/api/discovery?shelf=${shelfId}`).then((r) => {
        if (!r.titles?.length) { row.replaceChildren(h('p', { class: 'hint' }, 'Nothing here right now.')); return; }
        row.replaceChildren(...r.titles.slice(0, 24).map((c) => {
          const score = c.score != null ? (c.scale === 100 ? `${c.score}%` : `${c.score}`) : '';
          return h('a', { class: 'tile', href: discoverUrl(c.title, format), title: c.description ? c.description.slice(0, 300) : null },
            h('span', { class: 'cover' }, coverOf(c)), h('b', {}, c.title), h('small', {}, [FORMAT[c.format] || c.format, c.year, score ? `★ ${score}` : ''].filter(Boolean).join(' · ')));
        }));
      }).catch((e) => row.replaceChildren(h('p', { class: 'hint' }, `Couldn't load: ${e.message}`)));
    }
  }

  // ---------- My books: files you've imported (EPUB, PDF, CBZ…) ----------
  const IMPORT_TYPES = '.epub,.pdf,.cbz,.cbr,.txt,.html,.htm,.md,.markdown';
  async function renderBooks(main) {
    const page = h('div', { class: 'page-enter' });
    main.append(page);
    let kind = 'serial';
    const file = h('input', { type: 'file', accept: IMPORT_TYPES, hidden: true });
    const status = h('p', { class: 'hint' }, 'EPUB, PDF, CBZ, CBR, TXT, HTML or Markdown, up to 80 MB each.');
    const seg = h('div', { class: 'suite-seg', role: 'radiogroup', 'aria-label': 'What is it', style: 'grid-template-columns:1fr 1fr' });
    const drawSeg = () => seg.replaceChildren(...[['serial', 'Light novel or comic'], ['book', 'A book']].map(([v, l]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(kind === v), onclick: () => { kind = v; drawSeg(); } }, l)));
    drawSeg();
    const btn = h('button', { class: 'primary', type: 'button', onclick: () => file.click() }, '+ Import a file');
    file.addEventListener('change', async () => {
      const f = file.files[0]; file.value = '';
      if (!f) return;
      if (f.size > 80 * 1024 * 1024) { status.textContent = 'That file is over 80 MB, the most Sekai takes.'; return; }
      btn.disabled = true; btn.textContent = 'Importing…'; status.textContent = `Reading ${f.name}…`;
      const form = new FormData(); form.append('file', f); if (kind === 'book') form.append('category', 'book');
      try {
        const res = await fetch('/api/import', { method: 'POST', body: form, credentials: 'same-origin', headers: { 'X-OmniReader': '1' } });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error?.message || `Import failed (${res.status}).`);
        toast(`Imported ${data.entry?.title?.title || f.name}.`);
        location.hash = titleUrl(data.entry.title.id);
      } catch (e) { status.textContent = e.message; btn.disabled = false; btn.textContent = '+ Import a file'; }
    });
    const grid = h('div', { class: 'book-grid' }, h('p', { class: 'hint' }, 'Loading…'));
    page.append(h('div', { class: 'card import-card' }, h('b', {}, 'Add your own files'), seg, btn, file, status), h('div', { class: 'section-heading', style: 'margin-top:22px' }, h('div', {}, h('span', { class: 'eyebrow' }, 'IMPORTED'), h('h2', {}, 'Your files'))), grid);
    let lib;
    try { lib = await api('/api/library'); } catch (e) { grid.replaceChildren(h('p', { class: 'hint' }, e.message)); return; }
    const mine = lib.entries.filter((e) => e.title.providerId === 'local' || e.title.providerId === 'books').sort((a, b) => Date.parse(b.lastReadAt || b.addedAt) - Date.parse(a.lastReadAt || a.addedAt));
    if (!mine.length) { grid.replaceChildren(h('div', { class: 'card empty', style: 'grid-column:1/-1' }, 'Nothing imported yet. Books and comics you import show up here and read like everything else.')); return; }
    grid.replaceChildren(...mine.map((e) => resultCard(e.title, e.progress?.chapterNumber != null ? `Chapter ${e.progress.chapterNumber}` : e.title.book ? 'Book' : `${e.title.chapterCount || 0} chapters`)));
  }

  // ---------- Sources: where manga and novels come from ----------
  async function renderSources(main) {
    const page = h('div', { class: 'page-enter sources-page' });
    main.append(page);
    const statusBox = h('div'), mineBox = h('div', {}, h('p', { class: 'hint' }, 'Loading…')), addBox = h('div'), autoBox = h('div');
    // Two tabs, so finding new sources isn't buried under a long list of installed ones.
    let tab = new URLSearchParams(location.hash.split('?')[1] || '').get('tab') === 'find' ? 'find' : 'mine';
    const mineFilter = h('input', { type: 'search', placeholder: 'Search your sources', 'aria-label': 'Search your sources' });
    const mineSec = h('section', { class: 'block' },
      h('div', { class: 'library-toolbar', style: 'margin-bottom:10px' }, h('div', { class: 'input-icon', html: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>') }, mineFilter)),
      h('p', { class: 'hint', style: 'margin:0 2px 12px' }, 'Search looks in the sources that are on. Turn off ones you don\'t use to make it quicker.'), mineBox, autoBox);
    const findSec = h('section', { class: 'block' }, h('p', { class: 'hint', style: 'margin:0 2px 12px' }, 'Search every source you can add, then tap Install.'), addBox);
    const tabBar = h('div', { class: 'pill-tabs', role: 'tablist', 'aria-label': 'Sources', style: 'margin-bottom:16px' });
    const drawTab = () => {
      tabBar.replaceChildren(...[['mine', 'Your sources'], ['find', 'Find sources']].map(([v, l]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === v), class: tab === v ? 'active' : null,
        onclick: () => { tab = v; history.replaceState(null, '', `#/sources${v === 'find' ? '?tab=find' : ''}`); drawTab(); } }, l)));
      mineSec.hidden = tab !== 'mine'; findSec.hidden = tab !== 'find';
      if (tab === 'find') setTimeout(() => addBox.querySelector('input[type=search]')?.focus({ preventScroll: true }), 0);
    };
    page.append(statusBox, tabBar, mineSec, findSec);
    drawTab();
    mineFilter.addEventListener('input', () => {
      const f = mineFilter.value.trim().toLowerCase();
      for (const row of mineBox.querySelectorAll('.source-row')) row.style.display = f && !row.textContent.toLowerCase().includes(f) ? 'none' : '';
    });

    const drawMine = async () => {
      let providers;
      try { providers = (await api('/api/providers')).providers; } catch (e) { mineBox.replaceChildren(h('p', { class: 'hint' }, e.message)); return; }
      providers.sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.name.localeCompare(b.name));
      mineBox.replaceChildren(h('div', { class: 'suite-list' }, providers.map((p) => {
        const sw = h('input', { type: 'checkbox', class: 'switch', checked: p.enabled ? true : null, 'aria-label': `${p.name} on` });
        sw.addEventListener('change', async () => {
          try { await api(`/api/providers/${encodeURIComponent(p.id)}`, { method: 'PATCH', body: { enabled: sw.checked } }); toast(`${p.name} ${sw.checked ? 'on' : 'off'}.`); }
          catch (e) { sw.checked = !sw.checked; toast(e.message); }
        });
        const fails = p.health?.failures || 0, oks = p.health?.successes || 0;
        const health = fails && fails > oks ? ' · often failing lately' : '';
        const removable = /^(keiyoushi-|novel-|lnreader-)/.test(p.id);
        return h('div', { class: 'suite-row source-row' },
          h('span', { class: 'suite-row-txt' }, h('b', {}, p.name), h('span', {}, `${(p.formats || []).map((f) => FORMAT[f] || f).filter(Boolean).join(', ') || 'Reading'} · ${(p.language || '').toUpperCase()}${health}`)),
          removable ? h('button', { class: 'text-link', type: 'button', style: 'color:var(--danger)', onclick: async () => {
            if (!confirm(`Remove ${p.name}? Series you added from it stay in your library but won't update.`)) return;
            try {
              if (p.id.startsWith('keiyoushi-')) await api(`/api/extensions/sources/${encodeURIComponent(p.id)}/uninstall`, { method: 'POST' });
              else await api(`/api/novels/extensions/${encodeURIComponent(p.id.replace(/^(novel-|lnreader-)/, ''))}/uninstall`, { method: 'POST' });
              toast(`Removed ${p.name}.`); drawMine();
            } catch (e) { toast(e.message); }
          } }, 'Remove') : null,
          h('label', { class: 'switch-wrap' }, sw));
      })));
      if (mineFilter.value) mineFilter.dispatchEvent(new Event('input'));
    };

    // The source engine (for manga extensions) can be starting up or stuck.
    api('/api/extensions/status').then((st) => {
      const phase = st.runtime?.phase;
      if (phase === 'ready' || !phase) return;
      statusBox.replaceChildren(h('div', { class: 'card', style: 'margin-bottom:16px;display:flex;flex-direction:column;gap:10px' },
        h('b', {}, phase === 'error' ? 'Manga sources have stopped' : 'Manga sources are starting'),
        h('p', { class: 'hint' }, st.runtime.message || (phase === 'error' ? 'Restart them to try again.' : 'This takes a minute after Sekai starts.')),
        st.canManage ? h('button', { class: 'secondary', type: 'button', onclick: async () => { try { await api('/api/extensions/restart', { method: 'POST' }); toast('Restarting manga sources…'); } catch (e) { toast(e.message); } } }, 'Restart manga sources') : null));
    }).catch(() => {});

    // Add more: manga/comic extensions (Keiyoushi) or novel plugins (LNReader).
    let kind = 'manga', q = '', lang = 'en', pageNo = 1;
    const input = h('input', { type: 'search', placeholder: 'Search sources', 'aria-label': 'Search sources' });
    const langSel = h('select', { 'aria-label': 'Language' });
    const tabs = h('div', { class: 'pill-tabs', style: 'margin-bottom:10px' });
    const list = h('div', { class: 'suite-list' }), more = h('button', { class: 'secondary', type: 'button', style: 'width:100%;margin-top:10px', hidden: true }, 'More');
    const drawTabs = () => tabs.replaceChildren(...[['manga', 'Manga & comics'], ['novel', 'Novels']].map(([v, l]) => h('button', { type: 'button', class: kind === v ? 'active' : null, onclick: () => { kind = v; lang = v === 'manga' ? 'en' : 'English'; pageNo = 1; drawTabs(); findSources(true); } }, l)));
    let timer;
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { q = input.value.trim(); pageNo = 1; findSources(true); }, 300); });
    langSel.addEventListener('change', () => { lang = langSel.value; pageNo = 1; findSources(true); });
    more.addEventListener('click', () => { pageNo++; findSources(false); });
    addBox.append(tabs, h('div', { class: 'library-toolbar' }, h('div', { class: 'input-icon', html: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>') }, input), langSel), list, more);
    drawTabs();
    const action = (label, run, danger) => h('button', { class: danger ? 'text-link' : 'secondary small-btn', type: 'button', style: danger ? 'color:var(--danger)' : null, onclick: async (e) => {
      const b = e.currentTarget; b.disabled = true; const was = b.textContent; b.textContent = '…';
      try { await run(); toast('Done.'); await drawMine(); findSources(true); } catch (err) { toast(err.message); b.disabled = false; b.textContent = was; }
    } }, label);
    async function findSources(reset) {
      if (reset) list.replaceChildren(h('div', { class: 'suite-row' }, h('span', { class: 'hint' }, 'Loading…')));
      try {
        if (kind === 'manga') {
          const r = await api(`/api/extensions/catalogue?${new URLSearchParams({ q, language: lang, page: String(pageNo) })}`);
          if (reset) { langSel.replaceChildren(...['*', ...r.languages].map((l) => h('option', { value: l, selected: l === lang ? true : null }, l === '*' ? 'All languages' : l === 'all' ? 'Multi-language' : l))); list.replaceChildren(); }
          list.append(...r.extensions.map((x) => h('div', { class: 'suite-row source-row' },
            h('span', { class: 'suite-row-txt' }, h('b', {}, x.name), h('span', {}, `${x.lang} · v${x.versionName}${x.obsolete ? ' · no longer maintained' : ''}`)),
            x.installed && x.hasUpdate ? action('Update', () => api(`/api/extensions/${encodeURIComponent(x.pkgName)}/update`, { method: 'POST' })) : null,
            x.installed ? action('Remove', () => api(`/api/extensions/${encodeURIComponent(x.pkgName)}/uninstall`, { method: 'POST' }), true)
              : action('Install', async () => { const r = await api(`/api/extensions/${encodeURIComponent(x.pkgName)}/install`, { method: 'POST' }); if (r?.enabled?.length) setTimeout(() => toast(`Installed and turned on: ${r.enabled.join(', ')} (English). Other languages are off in Your sources.`), 1200); }))));
          if (!r.extensions.length && reset) list.replaceChildren(h('div', { class: 'suite-row' }, h('span', { class: 'hint' }, 'No sources match.')));
          more.hidden = !r.hasMore;
        } else {
          const r = await api(`/api/novels/extensions?${new URLSearchParams({ q, language: lang })}`);
          langSel.replaceChildren(...r.languages.map((l) => h('option', { value: l, selected: l === lang ? true : null }, l)));
          list.replaceChildren(...(r.extensions.length ? r.extensions.slice(0, 200).map((x) => h('div', { class: 'suite-row source-row' },
            h('span', { class: 'suite-row-txt' }, h('b', {}, x.name), h('span', {}, `${x.site ? x.site.replace(/^https?:\/\//, '').replace(/\/$/, '') : x.lang} · v${x.version}`)),
            x.installed && x.hasUpdate ? action('Update', () => api(`/api/novels/extensions/${encodeURIComponent(x.id)}/update`, { method: 'POST' })) : null,
            x.installed ? action('Remove', () => api(`/api/novels/extensions/${encodeURIComponent(x.id)}/uninstall`, { method: 'POST' }), true)
              : action('Install', () => api(`/api/novels/extensions/${encodeURIComponent(x.id)}/install`, { method: 'POST' }))))
            : [h('div', { class: 'suite-row' }, h('span', { class: 'hint' }, 'No sources match.'))]));
          more.hidden = true;
        }
      } catch (e) { list.replaceChildren(h('div', { class: 'suite-row' }, h('span', { class: 'hint' }, e.status === 403 ? 'Only the server\'s owner can add sources.' : `Couldn't load the list: ${e.message}`))); more.hidden = true; }
    }

    // Updates for installed sources, checked automatically.
    api('/api/extension-updates').then((u) => {
      if (!u.canManage) return;
      const row = (k, label) => {
        const st = u.updates?.[k] || {};
        const sw = h('input', { type: 'checkbox', class: 'switch', checked: st.enabled ? true : null, 'aria-label': label });
        sw.addEventListener('change', async () => { try { await api(`/api/extension-updates/${k}`, { method: 'PATCH', body: { enabled: sw.checked } }); toast('Saved.'); } catch (e) { sw.checked = !sw.checked; toast(e.message); } });
        return h('div', { class: 'suite-row source-row' }, h('span', { class: 'suite-row-txt' }, h('b', {}, label), h('span', {}, st.lastChecked ? `Last checked ${ago(st.lastChecked)}` : 'Keeps installed sources up to date')),
          h('button', { class: 'text-link', type: 'button', onclick: async () => { try { await api(`/api/extension-updates/${k}/check`, { method: 'POST' }); toast('Checking for updates…'); } catch (e) { toast(e.message); } } }, 'Check now'),
          h('label', { class: 'switch-wrap' }, sw));
      };
      autoBox.replaceChildren(h('section', { class: 'block' }, h('div', { class: 'section-heading' }, h('div', {}, h('span', { class: 'eyebrow' }, 'UPDATES'), h('h2', {}, 'Keep sources updated'))),
        h('div', { class: 'suite-list' }, row('comics', 'Update manga sources by themselves'), row('novels', 'Update novel sources by themselves'))));
    }).catch(() => {});

    await drawMine();
    findSources(true);
  }

  // ---------- Offline: chapters downloaded on this device ----------
  const size = (n) => { if (!n) return '0 MB'; const u = ['B', 'KB', 'MB', 'GB'], i = Math.min(3, Math.floor(Math.log(n) / Math.log(1024))); return `${(n / 1024 ** i).toFixed(i > 1 ? 1 : 0)} ${u[i]}`; };
  async function renderDownloads(main) {
    const page = h('div', { class: 'page-enter downloads-page' });
    main.append(page);
    const O = window.SekaiOffline;
    if (!O?.supported()) {
      page.append(h('div', { class: 'card empty' }, 'Downloads need Sekai\'s https address (the one with the padlock). Open Sekai from the apps menu or your home screen to use them.'));
      return;
    }
    const head = h('div', { class: 'card storage' }), list = h('div', { class: 'suite-list' }), addon = h('div', { class: 'old-settings-host', hidden: true });
    page.append(head, h('p', { class: 'hint', style: 'margin:10px 2px 16px' }, 'Downloaded chapters are kept on this device and open with no connection. Phones, iPhones especially, can clear them when storage runs low, so check before travelling.'), list, addon);
    // The auto-download add-on (keep the next few chapters of what you're reading) adds its card here.
    for (const hook of pageHooks) if (hook.test({ pathname: '/downloads', search: '', hash: '' })) try { hook.run(addon); } catch (e) { console.error(e); }
    setTimeout(() => { const card = addon.querySelector('.settings-card'); if (card) { card.classList.add('addon-card', 'card'); page.insertBefore(card, list); } }, 600);
    const draw = async () => {
      const [items, st] = await Promise.all([O.list().catch(() => []), O.storage()]);
      const ready = items.filter((d) => d.status === 'complete');
      head.replaceChildren(h('b', {}, `${ready.length} chapter${ready.length === 1 ? '' : 's'} ready offline`),
        h('span', { class: 'hint' }, `${size(st.usage)} used on this device${st.quota ? ` of about ${size(st.quota)}` : ''}`),
        h('div', { class: 'bar', style: 'max-width:none;margin:4px 0 0' }, h('i', { style: `width:${st.quota ? Math.min(100, (100 * st.usage) / st.quota) : 0}%` })));
      if (!items.length) { list.replaceChildren(h('div', { class: 'suite-row' }, h('span', { class: 'hint' }, 'Nothing downloaded yet. In the reader, tap the download button at the top.'))); return; }
      list.replaceChildren(...items.map((d) => h('div', { class: 'suite-row source-row' },
        h('span', { class: 'cover', style: 'width:40px;flex:none' }, coverOf(d.title)),
        h('span', { class: 'suite-row-txt' }, h('b', {}, d.title?.title || 'Saved story'), h('span', {}, `${d.chapterTitle || 'Chapter'} · ${size(d.bytes)}${d.status === 'complete' ? '' : d.status === 'failed' ? ' · didn\'t finish' : ' · downloading'}`)),
        d.status === 'complete' ? h('a', { class: 'secondary small-btn', href: readUrl({ titleId: d.titleId, chapterId: d.chapterId }) }, 'Read') : null,
        h('button', { class: 'text-link', type: 'button', style: 'color:var(--danger)', onclick: async () => { await O.remove(d.chapterId); toast('Removed from this device.'); draw(); } }, 'Remove'))));
    };
    addEventListener('omnireader:offline-changed', () => page.isConnected && draw());
    draw();
  }

  // ---------- More (phones): every page that isn't in the bottom bar ----------
  function renderMore(main) {
    const rows = [...PAGES.filter((p) => !p.sep && !TABBAR.includes(p.id) && p.id !== 'home'), ...MORE_EXTRA];
    const list = h('div', { class: 'suite-list' }, rows.map((p) => h('a', { class: 'suite-row', href: p.href, 'data-id': p.id },
      h('span', { class: 'suite-i', html: svg(ICON[p.id] || ICON.more) }),
      h('span', { class: 'suite-row-txt' }, h('b', {}, p.label), p.old ? h('span', {}, 'Opens the old Sekai for now') : null),
      badges[p.id] ? h('b', { class: 'badge', style: 'position:static' }, String(badges[p.id])) : null)));
    const apps = h('button', { class: 'suite-row', type: 'button' }, h('span', { class: 'suite-i', html: svg(ICON.apps) }), h('span', { class: 'suite-row-txt' }, h('b', {}, 'Your apps'), h('span', {}, 'Yotei, Kintore, Tabi and the hub')));
    apps.addEventListener('click', () => window.Suite?.openApps(appsOpts(), apps));
    main.append(h('div', { class: 'settings-page suite-settings page-enter' }, list, owner() || LINKED.length ? h('div', { class: 'suite-list' }, apps) : null));
  }

  // ---------- Settings ----------
  function renderSettings(main, params) {
    const box = h('div', { class: 'settings-page page-enter' });
    main.append(box);
    const addons = addonSections(box);
    const card = (cls, fallback) => () => addons.get(cls) || h('p', { class: 'hint' }, fallback);
    const NAMES = { reader: 'Reader', ja: 'Japanese & Anki', anilist: 'AniList', discord: 'Discord', accounts: 'Steam and Trakt', relay: 'Blocked sources', backups: 'Backups', server: 'This server', appearance: 'Appearance', update: 'Update', look: 'Old look' };
    const menu = window.Suite.settings([
      'Reading',
      { id: 'reader', title: 'Reader', icon: 'template', summary: 'Page layout, direction, fonts and spacing', body: readerPage },
      { id: 'ja', title: 'Japanese & Anki', icon: 'school', summary: 'Dictionary, text in manga, translations', body: card('om-ja', 'The Japanese tools aren\'t on this copy of Sekai.') },
      { id: 'sources', title: 'Sources', icon: 'link', summary: 'Where manga and novels come from', body: () => { location.hash = '#/sources'; return []; } },
      'Connections',
      { id: 'anilist', title: 'AniList', icon: 'people', summary: 'Your lists, progress and scores', body: anilistPage },
      { id: 'discord', title: 'Discord', icon: 'chat', summary: 'Status on your profile and alerts', body: card('om-dc', 'Discord isn\'t set up on this copy of Sekai.') },
      { id: 'accounts', title: 'Steam and Trakt', icon: 'gym', summary: 'Games, films and TV for Stats', body: accountsPage },
      { id: 'relay', title: 'Blocked sources', icon: 'swap', summary: 'Reach picky sites through your PC', body: card('om-relay', 'This only applies to Sekai on a server.') },
      'Data',
      { id: 'backups', title: 'Backups', icon: 'data', summary: 'Automatic copies of your library', body: card('om-bk', 'Loading…') },
      { id: 'server', title: 'This server', icon: 'update', summary: 'Friends, phone access and storage', body: card('om-srv', 'Loading…') },
      'App',
      window.Suite.appearance(),
      updateSection(),
      { id: 'look', title: 'Old look', icon: 'swap', summary: 'Use the old Sekai screens on this device', body: () => [
        h('p', { class: 'hint' }, 'The old screens are still there in full. Your library, progress, downloads and connections are the same in both.'),
        h('button', { class: 'primary', type: 'button', onclick: () => { try { localStorage.setItem('sekai:look', 'old'); } catch { /* */ } location.href = '/'; } }, 'Use the old look'),
        h('p', { class: 'hint' }, 'Sekai then opens in the old look on this device until you tap New look in its sidebar (under More on a phone).')] },
    ], {
      start: params.get('page'),
      onPage: (id) => { $('#title').textContent = id ? NAMES[id] || 'Settings' : 'Settings'; },
      footer: [h('form', { method: 'post', action: '/sekai-logout' }, h('button', { class: 'secondary suite-logout', type: 'submit', style: 'width:100%' }, 'Log out')),
        versionLine()],
    });
    box.prepend(menu);
  }

  // Add-on sections (Discord, Japanese & Anki, Backups…) are drawn by the add-ons themselves into the old
  // Settings page. Here they draw into a hidden copy of it, and each one is shown on its own page.
  function addonSections(box) {
    const host = h('div', { class: 'old-settings-host', hidden: true },
      h('section', { class: 'settings-card om-accent' }, h('h2', {}, 'Appearance')), h('section', { class: 'settings-card' }, h('h2', {}, 'Phone access')));
    box.append(host);
    const found = new Map();
    const collect = () => {
      for (const cls of ['om-dc', 'om-ja', 'om-relay', 'om-bk', 'om-srv']) {
        const el = host.querySelector(`.${cls}`) || found.get(cls);
        if (el && !found.has(cls)) { found.set(cls, el); el.classList.add('addon-card'); }
      }
    };
    const run = () => { for (const hook of pageHooks) if (hook.test({ pathname: '/settings', search: '', hash: '' })) try { hook.run(host); } catch (e) { console.error(e); } };
    run();
    let n = 0;
    const timer = setInterval(() => { collect(); if (++n % 3 === 0) run(); if (n > 20 || !box.isConnected) clearInterval(timer); }, 300);
    return { get: (cls) => { collect(); return found.get(cls) || null; } };
  }

  // Reader options: the same ones the reader uses, saved on the server.
  function readerPage() {
    const wrap = h('div', { class: 'stack-12' }, h('p', { class: 'hint' }, 'Loading…'));
    api('/api/preferences').then(({ preferences: p }) => {
      const save = async (patch) => {
        Object.assign(p, patch);
        try { await api('/api/preferences', { method: 'PUT', body: p }); toast('Saved.'); } catch (e) { toast(e.message); }
      };
      const seg = (label, key, opts) => {
        const g = h('div', { class: 'suite-seg', role: 'radiogroup', 'aria-label': label, style: `grid-template-columns:repeat(${opts.length},1fr)` });
        const draw = () => g.replaceChildren(...opts.map(([v, l]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(p[key] === v), onclick: () => { save({ [key]: v }); draw(); } }, l)));
        draw();
        return h('div', { class: 'pref' }, h('div', { class: 'suite-label' }, label), g);
      };
      const slider = (label, key, min, max, step, unit = '') => {
        const out = h('b', {}, `${p[key]}${unit}`);
        const r = h('input', { type: 'range', min, max, step, value: p[key], 'aria-label': label });
        r.addEventListener('input', () => { out.textContent = `${r.value}${unit}`; });
        r.addEventListener('change', () => save({ [key]: Number(r.value) }));
        return h('div', { class: 'pref' }, h('div', { class: 'pref-row' }, h('span', { class: 'suite-label' }, label), out), r);
      };
      const toggle = (label, key, hint) => {
        const sw = h('input', { type: 'checkbox', class: 'switch', checked: p[key] ? true : null, 'aria-label': label });
        sw.addEventListener('change', () => save({ [key]: sw.checked }));
        return h('div', { class: 'pref pref-row' }, h('span', {}, h('b', { style: 'font-size:14.5px' }, label), hint ? h('span', { class: 'hint', style: 'display:block' }, hint) : null), sw);
      };
      const font = h('select', { 'aria-label': 'Font' }, ['Arial', 'Georgia', 'Literata', 'Merriweather', 'Noto Serif', 'Noto Sans', 'Inter', 'Atkinson Hyperlegible', 'OpenDyslexic', 'system-ui']
        .concat(p.fontFamily && !['Arial', 'Georgia', 'Literata', 'Merriweather', 'Noto Serif', 'Noto Sans', 'Inter', 'Atkinson Hyperlegible', 'OpenDyslexic', 'system-ui'].includes(p.fontFamily) ? [p.fontFamily] : [])
        .map((f) => h('option', { value: f, selected: f === p.fontFamily ? true : null }, f === 'system-ui' ? 'Your device\'s font' : f)));
      font.addEventListener('change', () => save({ fontFamily: font.value }));
      wrap.replaceChildren(
        h('p', { class: 'hint' }, 'These change the reader on every device. Changes save as you go.'),
        seg('Reader colours', 'theme', [['anilist', 'Blue'], ['dark', 'Dark'], ['oled', 'Black'], ['light', 'Light'], ['sepia', 'Sepia']]),
        seg('Buttons and menus', 'uiStyle', [['liquid-glass', 'Glass'], ['classic', 'Classic']]),
        h('div', { class: 'section-title' }, 'Manga and comics'),
        seg('Pages', 'comicMode', [['vertical', 'Scroll down'], ['single', 'One page'], ['double', 'Two pages']]),
        seg('Page order', 'direction', [['rtl', 'Right to left'], ['ltr', 'Left to right']]),
        seg('Fit', 'fit', [['width', 'Width'], ['height', 'Height'], ['original', 'Actual size']]),
        slider('Zoom', 'zoom', 25, 400, 5, '%'), slider('Gap between pages', 'pageGap', 0, 60, 1, 'px'),
        h('div', { class: 'section-title' }, 'Novels'),
        h('div', { class: 'pref' }, h('div', { class: 'suite-label' }, 'Font'), font),
        slider('Text size', 'fontSize', 12, 48, 1, 'px'), slider('Line spacing', 'lineHeight', 1, 3, 0.1), slider('Space between paragraphs', 'paragraphSpacing', 0, 5, 0.1),
        slider('Text width', 'readingWidth', 320, 1600, 20, 'px'), slider('Side margins', 'margin', 0, 120, 2, 'px'),
        seg('Text', 'textAlign', [['justify', 'Justified'], ['left', 'Left-aligned']]),
        h('div', { class: 'section-title' }, 'Both'),
        toggle('Go on to the next chapter by itself', 'autoNext', 'At the end of a chapter.'));
    }).catch((e) => wrap.replaceChildren(h('p', { class: 'hint' }, e.message)));
    return wrap;
  }

  // AniList: who you're connected as, syncing, and bringing your list in. Connecting the first time
  // happens on the old Settings page, because AniList sends you back to its address.
  function anilistPage() {
    const wrap = h('div', { class: 'stack-12' }, h('p', { class: 'hint' }, 'Loading…'));
    const draw = async () => {
      let st;
      try { st = await api('/api/anilist/status'); } catch (e) { wrap.replaceChildren(h('p', { class: 'hint' }, e.message)); return; }
      if (!st.connected && st.setUp === false) {
        wrap.replaceChildren(h('p', { class: 'hint' }, st.friendCopy
          ? "AniList isn't turned on for your Sekai yet. Ask the person who runs your Sekai to set it up; then come back here and connect."
          : "AniList isn't set up yet. On the server, add an AniList client ID on the old Settings page."));
        return;
      }
      if (!st.connected) {
        wrap.replaceChildren(h('p', { class: 'hint' }, st.reconnect ? 'Your AniList login has run out. Connect again to keep your lists in step.' : 'Connect AniList to keep your manga list, chapters read and scores in step, and to see your anime list in Anime.'),
          h('a', { class: 'primary', href: '/settings' }, st.reconnect ? 'Reconnect on the old Settings page' : 'Connect on the old Settings page'),
          h('p', { class: 'hint' }, 'AniList sends you back to the old Settings page once you approve; after that everything here works.'));
        return;
      }
      const v = st.viewer || {}, avatar = v.avatar?.large || v.avatar || '';
      const sw = h('input', { type: 'checkbox', class: 'switch', checked: st.autoSync ? true : null, 'aria-label': 'Sync by itself' });
      sw.addEventListener('change', async () => { try { await api('/api/anilist/settings', { method: 'PUT', body: { autoSync: sw.checked } }); toast('Saved.'); } catch (e) { sw.checked = !sw.checked; toast(e.message); } });
      wrap.replaceChildren(
        h('div', { class: 'card account' }, avatar ? h('img', { src: avatar, alt: '', referrerpolicy: 'no-referrer' }) : h('span', { class: 'suite-i', html: svg(ICON.friends) }),
          h('span', {}, h('b', {}, v.name || 'Connected'), h('span', { class: 'hint', style: 'display:block' }, st.lastSync ? `Last synced ${ago(st.lastSync)}` : 'Connected'))),
        st.lastError ? h('p', { class: 'hint', style: 'color:var(--danger)' }, st.lastError) : null,
        h('div', { class: 'pref pref-row' }, h('span', {}, h('b', { style: 'font-size:14.5px' }, 'Sync by itself'), h('span', { class: 'hint', style: 'display:block' }, 'Sends chapters read, status and scores to AniList as you read.')), sw),
        h('button', { class: 'secondary', type: 'button', onclick: async (e) => {
          e.currentTarget.disabled = true;
          try { const r = await api('/api/anilist/pull', { method: 'POST' }); toast(`Updated ${r.updated} series from AniList.`); } catch (err) { toast(err.message); }
          e.currentTarget.disabled = false;
        } }, 'Bring in statuses from AniList'),
        h('p', { class: 'hint' }, `${(st.links || []).length} series in your library are matched to AniList.`),
        h('button', { class: 'text-link', type: 'button', style: 'color:var(--danger);align-self:flex-start', onclick: async () => {
          if (!confirm('Disconnect AniList? Nothing is deleted on AniList or here.')) return;
          try { await api('/api/anilist/connection', { method: 'DELETE' }); toast('Disconnected.'); draw(); } catch (e) { toast(e.message); }
        } }, 'Disconnect'));
    };
    draw();
    return wrap;
  }

  // Steam (games on Stats and Games) and Trakt (films and TV on Stats and Films & TV).
  function accountsPage() {
    const wrap = h('div', { class: 'stack-12' }, h('p', { class: 'hint' }, 'Loading…'));
    const draw = async () => {
      const [steam, trakt] = await Promise.all([api('/api/games/status').catch(() => null), api('/api/trakt/status').catch(() => null)]);
      const steamKey = h('input', { type: 'password', autocomplete: 'off', placeholder: steam?.hasKey ? 'Saved (leave empty to keep it)' : '32 letters and numbers', 'aria-label': 'Steam Web API key' });
      const steamProfile = h('input', { type: 'text', value: steam?.steamId || '', placeholder: 'Profile link, custom name or Steam ID', autocapitalize: 'none', 'aria-label': 'Steam profile' });
      const traktUser = h('input', { type: 'text', value: trakt?.username || '', placeholder: 'Your Trakt username', autocapitalize: 'none', 'aria-label': 'Trakt username' });
      const traktId = h('input', { type: 'password', autocomplete: 'off', placeholder: trakt?.configured ? 'Saved (paste again to change)' : '64 letters and numbers', 'aria-label': 'Trakt Client ID' });
      const saveBtn = (label, fn) => h('button', { class: 'primary', type: 'button', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { await fn(); toast('Saved.'); draw(); } catch (err) { toast(err.message); b.disabled = false; } } }, label);
      const forget = (what, path) => h('button', { class: 'text-link', type: 'button', style: 'color:var(--danger);align-self:flex-start', onclick: async () => {
        if (!confirm(`Forget your ${what} details?`)) return; try { await api(path, { method: 'DELETE' }); toast('Forgotten.'); draw(); } catch (e) { toast(e.message); } } }, `Forget ${what}`);
      wrap.replaceChildren(
        h('div', { class: 'section-title' }, steam?.configured ? 'Steam · connected' : 'Steam'),
        h('p', { class: 'hint' }, 'For Games and game time on Stats. Your profile\'s game details need to be public. Get a key at steamcommunity.com/dev/apikey.'),
        h('div', { class: 'pref' }, h('div', { class: 'suite-label' }, 'Steam Web API key'), steamKey), h('div', { class: 'pref' }, h('div', { class: 'suite-label' }, 'Your Steam profile'), steamProfile),
        saveBtn('Save Steam', () => api('/api/games/settings', { method: 'PUT', body: { ...(steamKey.value.trim() ? { apiKey: steamKey.value.trim() } : {}), profile: steamProfile.value.trim() } })),
        steam?.configured ? forget('Steam', '/api/games/settings') : null,
        h('div', { class: 'section-title', style: 'margin-top:10px' }, trakt?.configured ? 'Trakt · connected' : 'Trakt'),
        h('p', { class: 'hint' }, 'For Films & TV and watch time on Stats. Make an app at trakt.tv/oauth/applications to get a Client ID.'),
        h('div', { class: 'pref' }, h('div', { class: 'suite-label' }, 'Trakt username'), traktUser), h('div', { class: 'pref' }, h('div', { class: 'suite-label' }, 'Client ID'), traktId),
        saveBtn('Save Trakt', () => api('/api/trakt/settings', { method: 'PUT', body: { username: traktUser.value.trim(), clientId: traktId.value.trim() } })),
        trakt?.configured ? forget('Trakt', '/api/trakt/settings') : null);
    };
    draw();
    return wrap;
  }
  function versionLine() {
    const p = h('p', { class: 'hint suite-version' }, 'Sekai, based on OmniReader 3.0.8 by TheProPizza.');
    api('/api/sekai/version').then((v) => { if (v.current) p.textContent = `Version ${v.current} · ${v.date ? v.date.slice(0, 10) : ''}. Sekai is based on OmniReader 3.0.8 by TheProPizza.`; }).catch(() => {});
    return p;
  }
  // Sekai's own update (it updates itself and friends' copies). The other apps' "Update now" also updates Sekai.
  function updateSection() {
    return {
      id: 'update', title: 'Update', icon: 'update', summary: 'Get the latest version of Sekai',
      body: () => {
        const status = h('p', { class: 'hint' }, 'Updates Sekai (and friends\' copies on this server). Update now in Yotei, Kintore, Tabi or the hub updates everything, Sekai included. It also happens by itself every night at 04:00.');
        const log = h('pre', { class: 'suite-log', hidden: true });
        const btn = h('button', { class: 'primary', type: 'button' }, 'Update now');
        btn.addEventListener('click', async () => {
          btn.disabled = true; btn.textContent = 'Checking…';
          try {
            const r = await api('/api/sekai/update', { method: 'POST' });
            if (r.changes?.length) { log.hidden = false; log.textContent = r.changes.join('\n'); }
            if (!r.restarting) { status.textContent = 'Sekai is up to date.'; btn.disabled = false; btn.textContent = 'Update now'; return; }
            btn.textContent = 'Restarting…'; status.textContent = `Updated to ${r.latest}. Sekai is restarting; this page reloads when it's back.`;
            const started = Date.now();
            const poll = async () => {
              try { const res = await fetch('/api/health', { cache: 'no-store' }); if (res.ok && Date.now() - started > 3000) { location.reload(); return; } } catch { /* restarting */ }
              if (Date.now() - started < 3 * 60000) setTimeout(poll, 2000); else status.textContent = 'It\'s taking a while. Reload in a minute.';
            };
            setTimeout(poll, 2500);
          } catch (e) {
            status.textContent = e.status === 403 ? 'Only the server\'s owner can update Sekai.' : e.message;
            btn.disabled = false; btn.textContent = 'Update now';
          }
        });
        return [status, btn, log];
      },
    };
  }

  // ---------- Start ----------
  window.Shell = {
    start() {
      started = true;
      // The offline helper: keeps Sekai's files so it opens with no connection (the old look used to set this up).
      if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});
      drawNav();
      addEventListener('hashchange', route);
      addEventListener('scroll', () => $('#top').classList.toggle('scrolled', scrollY > 4), { passive: true });
      route();
      api('/api/links').then((list) => {
        LINKED = (Array.isArray(list) ? list : []).map((l) => String(l.label || '').toLowerCase()).filter(Boolean);
        drawNav(); markNav(mounted?.view?.id || parse().path.replace(/^\//, '').split('/')[0] || 'home');
      }).catch(() => {});
    },
    toast, api, go,
  };
})();
