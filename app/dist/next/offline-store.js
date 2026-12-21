// Downloads saved on this device, in exactly the format the old Sekai uses (IndexedDB "omnireader-offline"
// plus Cache Storage "omnireader-downloads-<user>"), so chapters downloaded in either look read in both, and
// the auto-download add-on (offline.js) keeps working. Sekai's service worker hands the saved page images
// back whenever there's no connection.
(() => {
  const DB = 'omnireader-offline', FILES = 'omnireader-downloads-';
  const MAX_FILES = 2000, MAX_BYTES = 256 * 1024 * 1024;
  let opening = null;

  function openDb() {
    opening ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('meta');
        db.createObjectStore('responses', { keyPath: 'key' }).createIndex('by-user', 'userId');
        db.createObjectStore('downloads', { keyPath: 'id' }).createIndex('by-user', 'userId');
        db.createObjectStore('mutations', { keyPath: 'id' }).createIndex('by-user', 'userId');
      };
      req.onsuccess = () => { const db = req.result; db.onversionchange = () => { db.close(); opening = null; }; resolve(db); };
      req.onerror = () => { opening = null; reject(req.error); };
      req.onblocked = () => { opening = null; reject(new Error('Close Sekai in your other tabs, then try again.')); };
    });
    return opening;
  }
  const done = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  const finished = (tx) => new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('Saving was interrupted.')); });
  async function os(name, mode = 'readonly') { return (await openDb()).transaction(name, mode).objectStore(name); }

  // Who's signed in on this device (the old Sekai keeps it as "active-user"; downloads are kept per person).
  async function user() {
    let u = null;
    try { u = await done((await os('meta')).get('active-user')); } catch { /* */ }
    if (navigator.onLine !== false) {
      try {
        const r = await fetch('/api/local-profile', { credentials: 'same-origin' });
        const d = r.ok ? await r.json() : null;
        if (d?.user && d.user.id !== u?.id) { u = d.user; await done((await os('meta', 'readwrite')).put(u, 'active-user')); }
      } catch { /* offline: keep the saved one */ }
    }
    return u;
  }
  const key = (uid, path) => `${uid}:${path}`;
  const chapterPath = (chapterId, titleId) => `/api/chapters/${encodeURIComponent(chapterId)}?titleId=${encodeURIComponent(titleId)}`;
  const titlePath = (titleId) => `/api/titles/${encodeURIComponent(titleId)}`;

  // Who's signed in, asked once per page load (remember() runs after every reply, so it mustn't ask each time).
  let userOnce = null;
  const userCached = () => (userOnce ||= user().catch(() => null));
  // Keep a copy of a server reply, so the page can show it when there's no connection.
  async function remember(path, value) {
    try { const u = await userCached(); if (u) await putResponse(u.id, path, value); } catch { /* storage full or private browsing */ }
  }

  async function putResponse(uid, path, value) {
    await done((await os('responses', 'readwrite')).put({ key: key(uid, path), userId: uid, path, value, updatedAt: Date.now() }));
  }
  // A saved server reply: exact address, or for a chapter any saved copy of it.
  async function response(path) {
    const u = await userCached(); if (!u) return null;
    const store = await os('responses');
    const exact = await done(store.get(key(u.id, path)));
    if (exact) return exact.value;
    if (!path.startsWith('/api/chapters/') && !path.startsWith('/api/titles/')) return null;
    const base = path.split('?')[0];
    const plain = await done(store.get(key(u.id, base)));
    if (plain) return plain.value;
    const range = IDBKeyRange.bound(key(u.id, base) + '?', key(u.id, base) + '@', false, true);
    const any = await done(store.getAll(range, 1));
    return any[0]?.value || null;
  }

  // The files a chapter needs: its page images, PDF, or pictures inside the text. Only Sekai's own addresses.
  function assetsOf(content) {
    const urls = (content.pages || []).map((p) => p.url);
    if (content.documentUrl) urls.push(content.documentUrl);
    if (content.html) for (const img of new DOMParser().parseFromString(content.html, 'text/html').querySelectorAll('img[src]')) urls.push(img.getAttribute('src'));
    return [...new Set(urls.map((u) => {
      try { const x = new URL(u, location.origin); if (x.origin === location.origin && /^\/api\/(files\/|media\?|comics\/media\/|novels\/media\/)/.test(x.pathname + x.search)) return x.pathname + x.search; } catch { /* */ }
      throw new Error('Only chapters served through Sekai can be downloaded.');
    }))];
  }

  async function save(content, title, detail, onProgress) {
    if (!content.chapter.offlineAllowed) throw new Error('This source doesn\'t allow downloads. You can still read it online.');
    if (!('caches' in window) || !window.isSecureContext) throw new Error('Downloads need Sekai\'s https address.');
    const u = await user(); if (!u) throw new Error('Sign in first.');
    const assets = assetsOf(content);
    if (assets.length > MAX_FILES) throw new Error('This chapter has too many files to download.');
    const record = { id: `${u.id}:${content.chapter.id}`, userId: u.id, chapterId: content.chapter.id, titleId: title.id, title, chapterTitle: content.chapter.title,
      kind: content.kind, bytes: 0, assetUrls: assets, downloadedAt: new Date().toISOString(), status: 'downloading' };
    await done((await os('downloads', 'readwrite')).put(record));
    try {
      const cache = await caches.open(FILES + u.id);
      onProgress?.(0);
      for (const [i, url] of assets.entries()) {
        const request = new Request(new URL(url, location.origin), { credentials: 'same-origin', headers: { 'X-OmniReader-User': u.id } });
        let res = await cache.match(request, { ignoreVary: true });
        if (!res) {
          res = await fetch(request, { cache: 'no-store' });
          if (!res.ok) throw new Error(`A page couldn't be downloaded (${res.status}). Try again when connected.`);
          if (!/^(image\/(jpeg|png|gif|webp|avif)|application\/pdf)(;|$)/i.test(res.headers.get('content-type') || '')) throw new Error('The source sent something that isn\'t a page image.');
          const blob = await res.clone().blob();
          record.bytes += blob.size;
          if (record.bytes > MAX_BYTES) throw new Error('This chapter is too big to download.');
          await cache.put(request, res);
        } else record.bytes += Number(res.headers.get('content-length')) || 0;
        onProgress?.(Math.round(((i + 1) / Math.max(1, assets.length)) * 100));
      }
      await putResponse(u.id, chapterPath(content.chapter.id, content.chapter.titleId || title.id), content);
      await putResponse(u.id, titlePath(title.id), detail || { title, chapters: [content.chapter] });
      record.status = 'complete';
      await done((await os('downloads', 'readwrite')).put(record));
      dispatchEvent(new CustomEvent('omnireader:offline-changed'));
      return record;
    } catch (e) {
      record.status = 'failed'; record.error = e.message;
      await done((await os('downloads', 'readwrite')).put(record)).catch(() => {});
      dispatchEvent(new CustomEvent('omnireader:offline-changed'));
      throw e;
    }
  }

  async function list() {
    const u = await user(); if (!u) return [];
    const all = await done((await os('downloads')).index('by-user').getAll(u.id));
    return all.sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt));
  }

  async function remove(chapterId) {
    const u = await user(); if (!u) return;
    const id = `${u.id}:${chapterId}`;
    const record = await done((await os('downloads')).get(id));
    if (!record) return;
    const others = (await list()).filter((d) => d.id !== id);
    const keep = new Set(others.flatMap((d) => d.assetUrls));
    const cache = await caches.open(FILES + u.id);
    await Promise.all(record.assetUrls.filter((a) => !keep.has(a)).map((a) => cache.delete(new URL(a, location.origin))));
    const db = await openDb();
    const tx = db.transaction(['responses', 'downloads'], 'readwrite');
    const base = `/api/chapters/${encodeURIComponent(chapterId)}`;
    tx.objectStore('responses').delete(key(u.id, base));
    tx.objectStore('responses').delete(IDBKeyRange.bound(key(u.id, base) + '?', key(u.id, base) + '@', false, true));
    tx.objectStore('downloads').delete(id);
    await finished(tx);
    dispatchEvent(new CustomEvent('omnireader:offline-changed'));
  }

  async function has(chapterId) {
    const u = await user(); if (!u) return false;
    const r = await done((await os('downloads')).get(`${u.id}:${chapterId}`)).catch(() => null);
    return r?.status === 'complete';
  }

  async function storage() {
    const e = await navigator.storage?.estimate?.().catch(() => ({})) || {};
    return { usage: e.usage || 0, quota: e.quota || 0 };
  }

  window.SekaiOffline = { save, list, remove, has, response, remember, storage, chapterPath, titlePath, supported: () => 'caches' in window && window.isSecureContext };
  // The same helper the old Sekai gives the auto-download add-on.
  window.__omOffline = { save: (content, title, detail, onProgress) => save(content, title, detail, onProgress), list, remove };
})();
