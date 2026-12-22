// Sekai's new reader: manga and comics (scroll down, one page or two pages, either direction), novels and
// books (your font, size and spacing), and PDFs. It saves where you are as you read, goes on to the next
// chapter, downloads chapters for offline, and reads saved ones when there's no connection.
// Text is marked .reader-prose and pages sit in .reader-viewport so the Japanese tools work here too.
(() => {
  const S = () => window.SekaiReader;
  let current = null;  // the open chapter's cleanup

  function el(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k.nodeType ? k : String(k));
    return e;
  }
  const ico = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const I = {
    back: '<path d="M15 6l-6 6 6 6"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    text: '<path d="M4 7V5h16v2M9 19h6M12 5v14"/>', down: '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
    saved: '<path d="M20 6 9 17l-5-5"/>', prev: '<path d="M15 6l-6 6 6 6"/>', next: '<path d="M9 6l6 6-6 6"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  };
  const chapterLabel = (c) => {
    if (!c) return '';
    const n = c.number != null ? `Chapter ${c.number}` : '';
    const name = c.title && c.title !== n && !/^chapter\s*[\d.]+$/i.test(c.title.trim()) ? c.title : '';
    return [n, name].filter(Boolean).join(': ') || c.title || 'Chapter';
  };
  const deviceId = () => { try { let d = localStorage.getItem('omnireader-device'); if (!d) { d = crypto.randomUUID(); localStorage.setItem('omnireader-device', d); } return d; } catch { return 'browser'; } };

  // Text from sources: keep the words, pictures and basic formatting, drop anything that could run code.
  function cleanHtml(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, iframe, object, embed, link, meta, form, input, button, textarea, select, noscript, svg, math, base').forEach((n) => n.remove());
    for (const n of doc.body.querySelectorAll('*')) {
      for (const a of [...n.attributes]) {
        const name = a.name.toLowerCase();
        if (name.startsWith('on') || name === 'style' || name === 'srcset' || (['src', 'href', 'xlink:href'].includes(name) && /^\s*(javascript|data|vbscript):/i.test(a.value))) n.removeAttribute(a.name);
        else if (!['src', 'href', 'alt', 'title', 'lang', 'dir', 'colspan', 'rowspan'].includes(name)) n.removeAttribute(a.name);
      }
      if (n.tagName === 'A') { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer'); }
      if (n.tagName === 'IMG') { n.setAttribute('loading', 'lazy'); n.setAttribute('referrerpolicy', 'no-referrer'); }
    }
    return doc.body.innerHTML;
  }
  const textToHtml = (t) => t.split(/\n{2,}|\r\n\r\n/).map((p) => `<p>${p.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])).replace(/\n/g, '<br>')}</p>`).join('');

  // ---------- Loading, online or from a download ----------
  async function load(api, path, offlinePath) {
    try { return { data: await api(path), offline: false }; }
    catch (e) {
      const saved = window.SekaiOffline ? await window.SekaiOffline.response(offlinePath || path).catch(() => null) : null;
      if (saved) return { data: saved, offline: true };
      throw e;
    }
  }
  const orderOf = (chapters) => {
    const list = chapters.map((c, i) => ({ c, i }));
    const numbered = list.every((x) => Number.isFinite(Number(x.c.number)));
    return numbered ? list.sort((a, b) => Number(a.c.number) - Number(b.c.number) || b.i - a.i).map((x) => x.c) : list.reverse().map((x) => x.c);
  };

  // ---------- Saving where you are ----------
  function progressSaver(api, titleId) {
    let pending = null, timer = null, revision = 0, sending = false;
    const PENDING = 'sekai:pending-progress';
    const queue = (p) => { try { const all = JSON.parse(localStorage.getItem(PENDING) || '{}'); all[titleId] = p; localStorage.setItem(PENDING, JSON.stringify(all)); } catch { /* */ } };
    const unqueue = () => { try { const all = JSON.parse(localStorage.getItem(PENDING) || '{}'); delete all[titleId]; localStorage.setItem(PENDING, JSON.stringify(all)); } catch { /* */ } };
    const send = async () => {
      if (!pending || sending) return;
      const body = { ...pending, baseRevision: revision, deviceId: deviceId(), clientUpdatedAt: new Date().toISOString() };
      sending = true;
      try {
        let r = await api('/api/progress', { method: 'POST', body });
        // Another device saved since: this is the chapter open now, so it wins.
        if (r.conflict) r = await api('/api/progress', { method: 'POST', body: { ...body, baseRevision: r.progress.revision } });
        revision = r.progress?.revision ?? revision;
        if (pending && pending.at === body.at) pending = null;
        unqueue();
      } catch { queue(body); }
      finally { sending = false; }
    };
    return {
      set base(r) { revision = r || 0; },
      update(p) { pending = { ...p, at: Date.now() }; clearTimeout(timer); timer = setTimeout(send, 1500); },
      flush() {
        clearTimeout(timer);
        if (!pending) return;
        const body = JSON.stringify({ ...pending, baseRevision: revision, deviceId: deviceId(), clientUpdatedAt: new Date().toISOString() });
        // Leaving the page: keepalive lets it finish after the page has gone.
        try { fetch('/api/progress', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-OmniReader': '1' }, body }); pending = null; }
        catch { queue(JSON.parse(body)); }
      },
      send,
    };
  }
  // Positions saved while offline go up once there's a connection.
  async function sendQueued(api) {
    let all = {};
    try { all = JSON.parse(localStorage.getItem('sekai:pending-progress') || '{}'); } catch { return; }
    for (const [tid, body] of Object.entries(all)) {
      try {
        let r = await api('/api/progress', { method: 'POST', body });
        if (r.conflict && Date.parse(body.clientUpdatedAt || 0) > Date.parse(r.progress.updatedAt || 0)) r = await api('/api/progress', { method: 'POST', body: { ...body, baseRevision: r.progress.revision } });
        delete all[tid];
      } catch { /* still offline */ }
    }
    try { localStorage.setItem('sekai:pending-progress', JSON.stringify(all)); } catch { /* */ }
  }
  addEventListener('online', () => window.omViews?.api && sendQueued(window.omViews.api));

  // ---------- The reader ----------
  async function open(main, titleId, chapterId, { api, toast, go }) {
    current?.(); current = null;
    document.body.classList.add('reading');
    const root = el('div', { class: 'reader', role: 'main' }, el('div', { class: 'r-loading' }, 'Opening…'));
    main.append(root);
    sendQueued(api);

    let content, detail, prefs, progressAll, offline = false;
    try {
      const [c, d, p, pr] = await Promise.all([
        load(api, `/api/chapters/${encodeURIComponent(chapterId)}?titleId=${encodeURIComponent(titleId)}`),
        load(api, `/api/titles/${encodeURIComponent(titleId)}`).catch(() => ({ data: null })),
        api('/api/preferences').catch(() => ({ preferences: null })),
        api('/api/progress').catch(() => ({ progress: [] })),
      ]);
      content = c.data; offline = c.offline; detail = d.data;
      prefs = { theme: 'anilist', comicMode: 'vertical', direction: 'rtl', fit: 'width', zoom: 100, pageGap: 8, autoNext: true, fontFamily: 'Literata', textAlign: 'justify',
        fontSize: 20, lineHeight: 1.8, paragraphSpacing: 1.2, readingWidth: 760, margin: 24, ...(p.preferences || {}) };
      progressAll = pr.progress || [];
    } catch (e) {
      root.replaceChildren(el('div', { class: 'r-error' }, el('h2', {}, 'This chapter couldn\'t open'), el('p', {}, navigator.onLine === false ? 'You\'re offline and it isn\'t downloaded.' : e.message),
        el('div', { class: 'r-error-actions' }, el('button', { class: 'primary', type: 'button', onclick: () => open(main.replaceChildren() || main, titleId, chapterId, { api, toast, go }) }, 'Try again'),
          el('a', { class: 'secondary', href: `#/title/${encodeURIComponent(titleId)}` }, 'Back to the series'))));
      return;
    }
    if (!root.isConnected) return;
    const title = detail?.title || { id: titleId, title: '' };
    const chapters = orderOf(detail?.chapters?.length ? detail.chapters : [content.chapter]);
    const at = chapters.findIndex((c) => c.id === chapterId);
    const chapter = chapters[at] || content.chapter;
    const prevCh = at > 0 ? chapters[at - 1] : null, nextCh = at >= 0 && at < chapters.length - 1 ? chapters[at + 1] : null;
    const saved = progressAll.find((p) => p.titleId === titleId);
    const saver = progressSaver(api, titleId);
    saver.base = saved?.revision || 0;
    const resumeHere = saved && saved.chapterId === chapterId && !saved.completed ? saved : null;
    const isComic = content.kind === 'images';
    document.title = `${chapterLabel(chapter)} · ${title.title || 'Sekai'}`;

    root.className = `reader r-theme-${prefs.theme}${isComic ? ' r-comic' : ' r-novel'}`;
    const chapterHref = (c) => `#/read/${encodeURIComponent(titleId)}/${encodeURIComponent(c.id)}`;
    const goChapter = (c) => { if (c) { saver.flush(); location.hash = chapterHref(c); } };
    const savePrefs = (() => { let t; return (patch) => { Object.assign(prefs, patch); clearTimeout(t); t = setTimeout(() => api('/api/preferences', { method: 'PUT', body: prefs }).catch(() => {}), 600); }; })();

    // Top and bottom bars (tap the middle of the page to show or hide them).
    const dl = el('button', { class: 'r-btn', type: 'button', 'aria-label': 'Download for offline', title: 'Download for offline', html: ico(I.down) });
    const top = el('header', { class: 'r-top' },
      el('a', { class: 'r-btn', href: `#/title/${encodeURIComponent(titleId)}`, 'aria-label': 'Back to the series', html: ico(I.back) }),
      el('div', { class: 'r-titles' }, el('b', {}, title.title || ''), el('span', {}, `${chapterLabel(chapter)}${offline ? ' · downloaded' : ''}`)),
      el('button', { class: 'r-btn', type: 'button', 'aria-label': 'Chapters', title: 'Chapters', html: ico(I.list), onclick: () => chapterList() }),
      el('button', { class: 'r-btn', type: 'button', 'aria-label': 'Reading options', title: 'Reading options', html: ico(I.text), onclick: () => options() }),
      dl);
    const where = el('span', { class: 'r-where' });
    const slider = el('input', { type: 'range', min: 0, max: 100, value: 0, 'aria-label': 'Where you are in the chapter' });
    const bottom = el('footer', { class: 'r-bottom' },
      el('button', { class: 'r-btn', type: 'button', disabled: !prevCh, 'aria-label': 'Previous chapter', title: prevCh ? chapterLabel(prevCh) : 'No earlier chapter', html: ico(I.prev), onclick: () => goChapter(prevCh) }),
      el('div', { class: 'r-track' }, slider, where),
      el('button', { class: 'r-btn', type: 'button', disabled: !nextCh, 'aria-label': 'Next chapter', title: nextCh ? chapterLabel(nextCh) : 'You\'re on the latest chapter', html: ico(I.next), onclick: () => goChapter(nextCh) }));
    const view = el('div', { class: 'r-view' });
    root.replaceChildren(top, view, bottom);
    let barsHidden = false;
    const bars = (show) => { barsHidden = !show; root.classList.toggle('r-hide', barsHidden); };

    // Downloads
    const drawDl = async () => {
      if (!window.SekaiOffline?.supported()) { dl.hidden = true; return; }
      const has = await window.SekaiOffline.has(chapterId).catch(() => false);
      dl.innerHTML = ico(has ? I.saved : I.down); dl.classList.toggle('on', has);
      dl.title = has ? 'Downloaded (tap to remove)' : content.chapter.offlineAllowed ? 'Download for offline' : 'This source doesn\'t allow downloads';
      dl.onclick = async () => {
        if (has) { if (confirm('Remove this chapter\'s download from this device?')) { await window.SekaiOffline.remove(chapterId); toast('Download removed.'); drawDl(); } return; }
        dl.disabled = true;
        try { await window.SekaiOffline.save(content, title, detail, (pct) => { dl.textContent = `${pct}%`; }); toast('Downloaded. It\'ll open with no connection.'); }
        catch (e) { toast(e.message); }
        dl.disabled = false; drawDl();
      };
    };
    drawDl();

    // The end of a chapter: on to the next one.
    const endCard = () => el('div', { class: 'r-end' },
      el('p', {}, `End of ${chapterLabel(chapter)}`),
      nextCh ? el('a', { class: 'primary', href: chapterHref(nextCh), onclick: () => saver.flush() }, `Next: ${chapterLabel(nextCh)}`) : el('p', { class: 'hint' }, 'You\'re up to date. New chapters show on the series page.'),
      el('a', { class: 'secondary', href: `#/title/${encodeURIComponent(titleId)}` }, 'Back to the series'));

    let report = () => {};  // where you are now → bottom bar and saving
    const record = (position, page, extra = {}) => {
      const completed = position >= 0.985;
      saver.update({ titleId, chapterId, chapterTitle: chapter.title || chapterLabel(chapter), position: Math.max(0, Math.min(1, position)), page, completed, ...extra });
    };

    // ---------- Manga and comics ----------
    if (isComic) {
      const pages = content.pages || [];
      const vp = el('div', { class: 'reader-viewport' });
      const notes = el('div', { class: 'r-notes' });  // messages about pages; kept outside vp, which is redrawn
      view.append(notes, vp);
      const fitStyle = () => {
        vp.style.setProperty('--zoom', `${prefs.zoom / 100}`); vp.style.setProperty('--gap', `${prefs.pageGap}px`);
        vp.dataset.fit = prefs.fit; vp.dataset.mode = prefs.comicMode; vp.dataset.dir = prefs.direction;
      };
      // Pages load a few at a time, in order, so a long chapter doesn't ask the server for everything at once.
      // A page that fails retries quietly (longer waits when the server's busy), then says why with a Retry button.
      let failed = 0, banner = null, active = 0, note = null;
      const queue = [];
      const pump = () => {
        while (active < 4 && queue.length) {
          const im = queue.shift();
          if (!im.isConnected) continue;  // a page from a layout that's gone
          active++; im.dataset.loading = '1';
          im.src = `${pages[Number(im.dataset.i)].url}${im.dataset.tries ? `${pages[Number(im.dataset.i)].url.includes('?') ? '&' : '?'}r=${Date.now()}` : ''}`;
        }
      };
      const settle = (im) => { if (im.dataset.loading) { delete im.dataset.loading; active--; } pump(); };
      const load = (im, first) => { if (first) queue.unshift(im); else queue.push(im); queueMicrotask(pump); };
      const again = (im) => { im.style.display = ''; load(im, true); };
      const showFail = (im, i, why) => {
        if (im.previousElementSibling?.classList?.contains('r-page-fail')) im.previousElementSibling.remove();
        const box = el('div', { class: 'r-page-fail' }, el('b', {}, `Page ${i + 1} didn't load`), el('span', {}, why),
          el('button', { type: 'button', onclick: (e) => { e.stopPropagation(); box.remove(); im.dataset.tries = '1'; again(im); } }, 'Retry'));
        im.style.display = 'none'; im.before(box);
        if (++failed === 3 && !banner) {
          note?.remove(); note = null;
          banner = el('div', { class: 'r-page-fail r-fail-banner' }, el('b', {}, 'Pages aren\'t loading from this source'),
            el('span', {}, elsewhere || `${why} If this source is one that blocks servers (MangaFire, for example), check Settings › Blocked sources. Otherwise try the chapter from another source on the series' page.`),
            el('button', { type: 'button', onclick: (e) => { e.stopPropagation(); banner.remove(); banner = null; failed = 0; vp.querySelectorAll('.r-page-fail').forEach((x) => x.remove());
              vp.querySelectorAll('img[data-i]').forEach((x) => { if (x.style.display === 'none') { x.dataset.tries = '1'; again(x); } }); } }, 'Retry all'));
          notes.append(banner);
        }
      };
      const pageFailed = async (im, i) => {
        settle(im);
        const tries = Number(im.dataset.tries || 0) + 1; im.dataset.tries = String(tries);
        if (navigator.onLine === false) { showFail(im, i, 'You\'re offline.'); return; }
        let status = 0, why = '';
        try { const r = await fetch(`${pages[i].url}${pages[i].url.includes('?') ? '&' : '?'}why=${Date.now()}`, { credentials: 'include', cache: 'no-store' }); status = r.status; why = r.ok ? '' : ((await r.json().catch(() => null))?.error?.message || `The server answered ${r.status}.`); }
        catch { why = 'Couldn\'t reach Sekai.'; }
        if (!why) { again(im); return; }  // it came through this time
        const busy = status === 429 && !/keep failing/.test(why);
        if (!banner) {  // say what's wrong straight away, while it keeps trying
          if (!note) { note = el('div', { class: 'r-page-note', role: 'status' }); notes.append(note); }
          if (!looking && (!busy || !note.textContent)) note.textContent = `Some pages are having trouble: ${why} Still trying…`;
        }
        if (!busy) void findElsewhere(why);
        if (tries < (busy ? 6 : 2)) { setTimeout(() => again(im), busy ? 2000 * tries : 2000); return; }
        showFail(im, i, why);
      };
      // When this source won't send its pages, look for the same chapter on your other sources, check its first page
      // really loads, and switch to it. (Each source has its own copy of a series, so this finds the series by name.)
      let looking = false, elsewhere = '';
      const norm = (x) => String(x || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');
      const sameSeries = (a, b) => { const x = norm(a), y = norm(b); if (!x || !y) return false; if (x === y) return true; const [s1, l1] = x.length < y.length ? [x, y] : [y, x]; return l1.includes(s1) && s1.length / l1.length > 0.7; };
      const findElsewhere = async (why) => {
        if (looking || offline || chapter.number == null || !title.title) return;
        looking = true;
        const say = (t) => {
          elsewhere = t;
          if (banner) { banner.querySelector('span').textContent = t; return; }
          if (!note) { note = el('div', { class: 'r-page-note', role: 'status' }); notes.append(note); }
          note.textContent = t;
        };
        try {
          say(`Pages aren't coming from this source (${why.replace(/\.$/, '')}). Looking for Chapter ${chapter.number} on your other sources…`);
          const r = await api(`/api/search?${new URLSearchParams({ q: title.title })}`);
          const here = title.providerId || String(titleId).split(':')[0];
          const names = new Map((r.sources || []).map((x) => [x.id, x.name]));
          const hereName = names.get(here) || 'this source';
          const picks = (r.titles || []).filter((t) => t.id !== titleId && t.providerId !== here && sameSeries(t.title, title.title)).slice(0, 5);
          for (const t of picks) {
            if (!root.isConnected) return;
            try {
              const d = await api(`/api/titles/${encodeURIComponent(t.id)}`);
              const ch = (d.chapters || []).find((c) => c.number != null && Number(c.number) === Number(chapter.number));
              if (!ch) continue;
              const c = await api(`/api/chapters/${encodeURIComponent(ch.id)}?titleId=${encodeURIComponent(t.id)}`);
              const first = c?.pages?.[0]?.url;
              if (!first) continue;
              const res = await fetch(first, { credentials: 'include', cache: 'no-store' });
              if (!res.ok || !/^image\//.test(res.headers.get('content-type') || '')) continue;
              const name = names.get(t.providerId) || 'another source';
              try { sessionStorage.setItem('sekai-switched', JSON.stringify({ to: ch.id, from: names.get(here) || 'the other source', name })); } catch { /* fine */ }
              say(`Found it on ${name}. Switching…`);
              setTimeout(() => go(`#/read/${encodeURIComponent(t.id)}/${encodeURIComponent(ch.id)}`), 800);
              return;
            } catch { /* try the next source */ }
          }
          say(picks.length
            ? `${hereName} isn't sending Chapter ${chapter.number}'s pages (${why.replace(/\.$/, '')}), and none of your other sources had it working either. Still trying…`
            : `${hereName} isn't sending Chapter ${chapter.number}'s pages (${why.replace(/\.$/, '')}). None of your other sources has this series: add one from Sources › Find sources, and Sekai will switch to it by itself.`);
        } catch { looking = false; }
      };
      // Just switched here from a failing source: say so.
      try {
        const sw = JSON.parse(sessionStorage.getItem('sekai-switched') || 'null');
        if (sw && sw.to === chapterId) {
          sessionStorage.removeItem('sekai-switched');
          notes.append(el('div', { class: 'r-page-note r-switched', role: 'status' }, `Reading from ${sw.name}, because ${sw.from} wasn't sending its pages.`));
        }
      } catch { /* fine */ }
      const img = (p, i, eager) => {
        const im = el('img', { alt: `Page ${i + 1}`, decoding: 'async', draggable: 'false', referrerpolicy: 'no-referrer',
          width: p.width || null, height: p.height || null, 'data-i': i,
          onload: (e) => { const x = e.currentTarget; x.alt = `Page ${i + 1}`; settle(x);
            if (note && ![...vp.querySelectorAll('img[data-i]')].some((y) => y.dataset.tries && !(y.complete && y.naturalWidth))) { note.remove(); note = null; } },
          onerror: (e) => { e.currentTarget.alt = ''; void pageFailed(e.currentTarget, i); } });  // no broken-image icon while it retries
        load(im, false);  // in page order
        return im;
      };
      if (!pages.length) vp.append(el('p', { class: 'r-error' }, 'This chapter has no pages.'));
      const drawComic = () => {
        fitStyle(); cleanupMode?.(); vp.replaceChildren();
        if (prefs.comicMode === 'vertical') cleanupMode = verticalMode(); else cleanupMode = pagedMode(prefs.comicMode === 'double' ? 2 : 1);
      };
      let cleanupMode = null;
      function verticalMode() {
        const imgs = pages.map((p, i) => img(p, i, i < 3));
        vp.append(...imgs, endCard());
        const onScroll = () => {
          const max = document.documentElement.scrollHeight - innerHeight;
          const pos = max > 0 ? scrollY / max : 1;
          const mid = innerHeight / 2;
          let page = 0;
          for (const im of imgs) { const at = im.style.display === 'none' && im.previousElementSibling ? im.previousElementSibling : im; if (at.getBoundingClientRect().top < mid) page = Number(im.dataset.i); else break; }
          slider.value = String(Math.round(pos * 100)); where.textContent = `${page + 1} / ${pages.length}`;
          record(pos, page);
          if (scrollY > lastY + 30) bars(false); else if (scrollY < lastY - 60) bars(true);
          lastY = scrollY;
        };
        let lastY = scrollY;
        slider.oninput = () => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * Number(slider.value) / 100);
        addEventListener('scroll', onScroll, { passive: true });
        // Back to where you were: the saved page.
        if (resumeHere?.page) { const target = imgs[resumeHere.page]; const go2 = () => target?.scrollIntoView({ block: 'start' }); requestAnimationFrame(go2); setTimeout(go2, 600); }
        else scrollTo(0, 0);
        setTimeout(onScroll, 50);
        return () => removeEventListener('scroll', onScroll);
      }
      function pagedMode(per) {
        let page = resumeHere?.page ? Math.min(resumeHere.page, pages.length - 1) : 0;
        if (per === 2) page -= page % 2;
        const frame = el('div', { class: 'r-pages' });
        vp.append(frame);
        const total = pages.length;
        const show = () => {
          if (page >= total) { frame.replaceChildren(endCard()); where.textContent = 'End'; slider.value = '100'; record(1, total - 1); return; }
          const shown = pages.slice(page, page + per).map((p, k) => img(p, page + k, true));
          if (prefs.direction === 'rtl') shown.reverse();
          frame.replaceChildren(...shown);
          where.textContent = per === 2 && page + 1 < total ? `${page + 1}–${Math.min(total, page + 2)} / ${total}` : `${page + 1} / ${total}`;
          slider.value = String(Math.round(((page + per) / total) * 100));
          record(Math.min(1, (page + per) / total), page);
          // Get the next pages ready.
          for (const p of pages.slice(page + per, page + per * 3)) { const pre = new Image(); pre.referrerPolicy = 'no-referrer'; pre.src = p.url; }
        };
        const step = (d) => {
          const nextPage = page + d * per;
          if (nextPage < 0) { if (prevCh && d < 0 && page === 0) return; return; }
          if (page >= total && d > 0) { if (prefs.autoNext && nextCh) goChapter(nextCh); return; }
          page = Math.min(total, nextPage); show();
        };
        // Taps: the side you read towards goes forward; the middle shows the bars.
        const tap = (e) => {
          if (e.target.closest('a, button')) return;
          const x = e.clientX / innerWidth;
          if (x > 0.3 && x < 0.7) { bars(barsHidden); return; }
          const forward = prefs.direction === 'rtl' ? x < 0.3 : x > 0.7;
          step(forward ? 1 : -1);
        };
        const key = (e) => {
          if (e.target.closest('input, select, textarea')) return;
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') step((e.key === 'ArrowLeft') === (prefs.direction === 'rtl') ? 1 : -1);
          else if (e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); step(1); } else if (e.key === 'PageUp') step(-1);
        };
        let sx = null;
        const ts = (e) => { sx = e.touches.length === 1 ? e.touches[0].clientX : null; };
        const te = (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 50) { e.preventDefault(); step((dx < 0) === (prefs.direction === 'ltr') ? 1 : -1); } };
        frame.addEventListener('click', tap); addEventListener('keydown', key);
        frame.addEventListener('touchstart', ts, { passive: true }); frame.addEventListener('touchend', te);
        slider.oninput = () => { page = Math.min(total - 1, Math.floor((Number(slider.value) / 100) * total)); if (per === 2) page -= page % 2; show(); };
        scrollTo(0, 0); show();
        return () => removeEventListener('keydown', key);
      }
      // In scroll mode a tap in the middle shows or hides the bars.
      vp.addEventListener('click', (e) => { if (prefs.comicMode === 'vertical' && !e.target.closest('a, button')) { const x = e.clientX / innerWidth; if (x > 0.25 && x < 0.75) bars(barsHidden); } });
      drawComic();
      S().redraw = drawComic;
      current = () => { cleanupMode?.(); };
    }

    // ---------- Novels, books and PDFs ----------
    else if (content.kind === 'pdf') {
      view.append(el('div', { class: 'r-pdf' }, el('iframe', { src: content.documentUrl, title: 'PDF', loading: 'lazy' }),
        el('p', { class: 'hint' }, 'Showing the PDF in your browser\'s viewer. ', el('a', { href: `/read/${encodeURIComponent(titleId)}/${encodeURIComponent(chapterId)}?old=1` }, 'Page by page in the old reader ↗'))));
      record(0.01, 0);
      current = () => {};
    } else {
      const article = el('article', { class: 'reader-prose', lang: title.languages?.[0] || null, html: content.html ? cleanHtml(content.html) : textToHtml(content.text || '') });
      // The chapter's name on top, unless the text already starts with it.
      const firstLine = (article.firstElementChild?.textContent || '').trim().toLowerCase();
      const label = chapterLabel(chapter);
      const heading = firstLine && (firstLine === label.toLowerCase() || firstLine === (chapter.title || '').trim().toLowerCase()) ? null : el('h1', { class: 'r-heading reader-heading' }, label);
      const wrap = el('div', { class: 'r-text' }, heading, article, endCard());
      view.append(wrap);
      const style = () => {
        Object.assign(article.style, { fontFamily: `'${prefs.fontFamily}', Georgia, serif`, fontSize: `${prefs.fontSize}px`, lineHeight: String(prefs.lineHeight), textAlign: prefs.textAlign || 'justify' });
        article.style.setProperty('--para', `${prefs.paragraphSpacing}em`);
        wrap.style.maxWidth = `${prefs.readingWidth}px`; wrap.style.paddingLeft = wrap.style.paddingRight = `${prefs.margin}px`;
      };
      style();
      const blocks = () => [...article.querySelectorAll('p, h1, h2, h3, h4, li, blockquote, div:not(:has(p))')];
      const onScroll = () => {
        const max = document.documentElement.scrollHeight - innerHeight;
        const pos = max > 0 ? scrollY / max : 1;
        slider.value = String(Math.round(pos * 100)); where.textContent = `${Math.round(pos * 100)}%`;
        // Which paragraph is at the top, so the same spot comes back even with a different text size.
        const list = blocks(); let anchor = 0;
        for (let i = 0; i < list.length; i++) { if (list[i].getBoundingClientRect().bottom > 60) { anchor = i; break; } }
        record(pos, 0, { textAnchor: anchor });
        if (scrollY > lastY + 30) bars(false); else if (scrollY < lastY - 60) bars(true);
        lastY = scrollY;
      };
      let lastY = scrollY;
      slider.oninput = () => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * Number(slider.value) / 100);
      addEventListener('scroll', onScroll, { passive: true });
      wrap.addEventListener('click', (e) => { if (!e.target.closest('a, button') && !String(getSelection?.() || '')) bars(barsHidden); });
      const restore = () => {
        if (!resumeHere) { scrollTo(0, 0); return; }
        const list = blocks();
        if (resumeHere.textAnchor != null && list[resumeHere.textAnchor]) list[resumeHere.textAnchor].scrollIntoView({ block: 'start' });
        else scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * (resumeHere.position || 0));
      };
      requestAnimationFrame(restore); setTimeout(restore, 400);
      setTimeout(onScroll, 500);
      S().redraw = () => { style(); };
      current = () => removeEventListener('scroll', onScroll);
    }

    // Keys that work everywhere: Escape back to the series, [ and ] for chapters.
    const keys = (e) => {
      if (e.target.closest?.('input, select, textarea')) return;
      if (e.key === 'Escape' && !document.querySelector('.r-sheet')) location.hash = `#/title/${encodeURIComponent(titleId)}`;
      if (e.key === ']') goChapter(nextCh); if (e.key === '[') goChapter(prevCh);
    };
    addEventListener('keydown', keys);
    const leave = () => saver.flush();
    addEventListener('pagehide', leave);
    const vis = () => { if (document.hidden) saver.flush(); };
    document.addEventListener('visibilitychange', vis);
    const inner = current;
    current = () => { inner?.(); saver.flush(); removeEventListener('keydown', keys); removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', vis); closeSheet(); };

    // Get the next chapter ready so it opens straight away.
    if (nextCh && navigator.onLine !== false) setTimeout(() => api(`/api/chapters/${encodeURIComponent(nextCh.id)}?titleId=${encodeURIComponent(titleId)}`).then((n) => {
      for (const p of (n.pages || []).slice(0, 3)) { const pre = new Image(); pre.referrerPolicy = 'no-referrer'; pre.src = p.url; }
    }).catch(() => {}), 4000);

    // The 文 button (read Japanese in manga pages), from the Japanese tools add-on.
    if (isComic) for (const hook of S().pageHooks()) if (String(hook.run).includes('om-scan')) try { hook.run(root); } catch { /* */ }

    // ---------- Sheets: chapter list and reading options ----------
    function closeSheet() { document.querySelector('.r-sheet')?.remove(); document.querySelector('.r-scan-off')?.remove(); }
    function sheet(heading, ...body) {
      closeSheet();
      const box = el('div', { class: 'r-sheet', role: 'dialog', 'aria-label': heading },
        el('div', { class: 'r-sheet-card' }, el('div', { class: 'r-sheet-head' }, el('b', {}, heading), el('button', { class: 'r-btn', type: 'button', 'aria-label': 'Close', html: ico(I.x), onclick: closeSheet })), ...body));
      box.addEventListener('click', (e) => { if (e.target === box) closeSheet(); });
      root.append(box);
      return box;
    }
    function chapterList() {
      const list = el('div', { class: 'r-chapters' }, [...chapters].reverse().map((c) => el('a', { href: chapterHref(c), class: c.id === chapterId ? 'here' : null, onclick: () => saver.flush() },
        el('span', {}, chapterLabel(c)), c.id === chapterId ? el('small', {}, 'Reading') : null)));
      sheet(`${chapters.length} chapters`, list);
      list.querySelector('.here')?.scrollIntoView({ block: 'center' });
    }
    function options() {
      const seg = (label, key, opts, after) => {
        const g = el('div', { class: 'suite-seg', role: 'radiogroup', 'aria-label': label, style: `grid-template-columns:repeat(${opts.length},1fr)` });
        const draw = () => g.replaceChildren(...opts.map(([v, l]) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(prefs[key] === v), onclick: () => { savePrefs({ [key]: v }); draw(); after?.(); } }, l)));
        draw();
        return el('div', { class: 'r-opt' }, el('span', {}, label), g);
      };
      const stepper = (label, key, min, max, step, unit) => {
        const out = el('b', {}, `${prefs[key]}${unit}`);
        const set = (d) => { const v = Math.round(Math.min(max, Math.max(min, prefs[key] + d)) * 100) / 100; savePrefs({ [key]: v }); out.textContent = `${v}${unit}`; S().redraw?.(); };
        return el('div', { class: 'r-opt r-step' }, el('span', {}, label), el('div', {}, el('button', { type: 'button', 'aria-label': `Less ${label}`, onclick: () => set(-step) }, '−'), out, el('button', { type: 'button', 'aria-label': `More ${label}`, onclick: () => set(step) }, '+')));
      };
      const themeSeg = seg('Colours', 'theme', [['anilist', 'Blue'], ['dark', 'Dark'], ['oled', 'Black'], ['light', 'Light'], ['sepia', 'Sepia']], () => { root.className = root.className.replace(/r-theme-\w+/, `r-theme-${prefs.theme}`); });
      if (isComic) sheet('Reading options', seg('Pages', 'comicMode', [['vertical', 'Scroll'], ['single', 'One'], ['double', 'Two']], () => S().redraw()),
        seg('Page order', 'direction', [['rtl', 'Right to left'], ['ltr', 'Left to right']], () => S().redraw()),
        seg('Fit', 'fit', [['width', 'Width'], ['height', 'Height'], ['original', 'Actual']], () => S().redraw()),
        stepper('Zoom', 'zoom', 25, 400, 10, '%'), stepper('Gap', 'pageGap', 0, 60, 4, 'px'), themeSeg);
      else sheet('Reading options', stepper('Text size', 'fontSize', 12, 48, 1, 'px'), stepper('Line spacing', 'lineHeight', 1, 3, 0.1, ''),
        stepper('Width', 'readingWidth', 320, 1600, 40, 'px'), stepper('Margins', 'margin', 0, 120, 4, 'px'),
        seg('Text', 'textAlign', [['justify', 'Justified'], ['left', 'Left']], () => S().redraw()), themeSeg,
        el('p', { class: 'hint' }, 'Font and more are in Settings › Reader.'));
    }
  }

  function close() { current?.(); current = null; document.body.classList.remove('reading'); }
  window.SekaiReader = { open, close, redraw: null, pageHooks: () => [] };
})();
