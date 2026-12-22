// Jacks-Omnireader: reading lists. A comic run in order, read in another app (Marvel's), tracked here:
// tick issues off, save each issue's link once, and see what's next on Home.
(() => {
  const api = (...a) => window.omViews.api(...a);
  const esc = v => window.omViews.esc(v);
  const MARVEL = 'https://www.marvelcomicsapp.com';

  const css = document.createElement('style');
  css.textContent = `
    .om-rl{display:flex;flex-direction:column;gap:18px;max-width:900px}
    .om-rl .card{border:1px solid var(--border);border-radius:16px;background:var(--surface);padding:16px;display:flex;flex-direction:column;gap:10px}
    .om-rl .muted{color:var(--muted);font-size:13px;line-height:1.5}
    .om-rl .meter{height:8px;border-radius:99px;background:var(--surface-raised);overflow:hidden}
    .om-rl .meter span{display:block;height:100%;background:var(--accent);border-radius:99px}
    .om-rl .row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
    .om-rl .grow{flex:1;min-width:0}
    .om-rl .next-row .grow{flex:1 1 100%}
    .om-rl .next-row .btn{flex:1 1 0;justify-content:center}
    .om-rl .btn{min-height:42px;padding:0 16px;border-radius:12px;border:1px solid var(--border);background:var(--surface);color:var(--text);font:700 14px inherit;cursor:pointer;display:inline-flex;align-items:center;gap:6px;text-decoration:none}
    .om-rl .btn.main{background:var(--accent);color:var(--accent-ink, #000);border-color:transparent}
    .om-rl .big{font-size:20px;font-weight:800;letter-spacing:-.01em}
    .om-rl h3{margin:14px 2px 2px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
    .om-rl .issue{display:grid;grid-template-columns:30px 1fr auto;gap:4px 10px;align-items:center;padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:var(--surface)}
    .om-rl .issue.next{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}
    .om-rl .issue.done .lab{color:var(--muted);text-decoration:line-through}
    .om-rl .issue.skip{opacity:.5}
    .om-rl .issue .tick{width:26px;height:26px;border-radius:8px;border:2px solid var(--border);background:none;cursor:pointer;display:flex;align-items:center;justify-content:center;color:var(--accent-ink,#000);font-weight:900}
    .om-rl .issue.done .tick{background:var(--accent);border-color:var(--accent)}
    .om-rl .lab{font-weight:600;font-size:14.5px;min-width:0}
    .om-rl .opt{font-size:11px;font-weight:700;padding:2px 7px;border-radius:99px;background:var(--surface-raised);color:var(--muted);margin-left:6px;vertical-align:1px}
    .om-rl .note{grid-column:2/-1;font-size:12.5px;color:var(--muted)}
    .om-rl .acts{display:flex;gap:6px}
    .om-rl .acts button,.om-rl .acts a{min-height:34px;padding:0 10px;border-radius:9px;border:1px solid var(--border);background:var(--surface-raised);color:var(--text);font:600 12.5px inherit;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
    .om-rl .linkbox{grid-column:2/-1;display:flex;gap:6px}
    .om-rl .linkbox input{flex:1;min-width:0;height:38px;border-radius:9px;border:1px solid var(--border);background:var(--surface-raised);color:var(--text);padding:0 10px;font-size:13px}
    .om-rl label.sw{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600}
    .om-rl-home{margin:0 0 20px}
    .om-rl-home a.card{display:flex;align-items:center;gap:12px;border:1px solid var(--border);border-radius:14px;background:var(--surface);padding:12px 14px;color:inherit;text-decoration:none}
    .om-rl-home b{display:block;font-size:15px}
    .om-rl-home span{font-size:12.5px;color:var(--muted)}
  `;
  document.head.appendChild(css);

  const toast = (t) => { const el = document.getElementById('toast'); if (!el) return; el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2800); };
  // Open the issue in Marvel's reader. Without a saved link: Marvel's Explore page, with the issue's name copied to paste into their search.
  async function openIssue(it) {
    if (it.link) { window.open(it.link, '_blank', 'noopener'); return; }
    try { await navigator.clipboard.writeText(it.label); toast(`Copied "${it.label}". Paste it into Marvel's search.`); } catch { toast(`Search Marvel for "${it.label}".`); }
    window.open(`${MARVEL}/explore`, '_blank', 'noopener');
  }

  async function listPage(root, id) {
    root.innerHTML = '<p class="muted">Loading…</p>';
    let l;
    try { l = await api(`/api/readlists/${encodeURIComponent(id)}`); } catch (e) { root.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
    const openLinkFor = new Set();
    const save = async (item, body) => { l = await api(`/api/readlists/${encodeURIComponent(l.id)}/items/${encodeURIComponent(item.id)}`, { method: 'PUT', body }); draw(); };
    const draw = () => {
      const pct = l.total ? Math.round((100 * l.done) / l.total) : 0;
      const next = l.next;
      let section = null;
      const rows = [];
      for (const it of l.items) {
        if (it.section && it.section !== section) { section = it.section; rows.push(`<h3>${esc(section)}</h3>`); }
        const hidden = l.skipOptional && it.optional && !it.done;
        if (hidden) continue;
        const cls = ['issue', it.done ? 'done' : '', it.skipped ? 'skip' : '', next && next.id === it.id ? 'next' : ''].join(' ');
        rows.push(`<div class="${cls}" data-id="${esc(it.id)}">
          <button type="button" class="tick" data-act="tick" aria-label="${it.done ? 'Not read yet' : 'Mark as read'}: ${esc(it.label)}">${it.done ? '✓' : ''}</button>
          <div class="lab">${esc(it.label)}${it.optional ? '<span class="opt">optional</span>' : ''}</div>
          <div class="acts"><button type="button" data-act="open">${it.link ? 'Read' : 'Find'}</button><button type="button" data-act="more" aria-label="More for ${esc(it.label)}">⋯</button></div>
          ${it.note ? `<div class="note">${esc(it.note)}</div>` : ''}
          ${openLinkFor.has(it.id) ? `<div class="linkbox"><input type="url" placeholder="${it.link ? 'Already linked. Paste a different Marvel link to change it' : `Paste its link from Marvel, like ${MARVEL}/viewer/594`}" value="${esc(it.ownLink ? it.link : '')}"><button type="button" class="btn" data-act="savelink">Save</button></div>
            <div class="note">${it.optional ? `<a href="#" data-act="skip">${it.skipped ? 'Count this one again' : 'Skip this one'}</a>` : ''}</div>` : ''}
        </div>`);
      }
      root.innerHTML = `<div class="om-rl">
        <div class="card">
          <div class="big">${esc(l.name)}</div>
          <p class="muted">${esc(l.about)}${l.source ? ` Order from <a href="${esc(l.source)}" target="_blank" rel="noopener" style="color:var(--accent)">Comic Book Herald</a>.` : ''}</p>
          <div class="row"><div class="grow muted">${l.done} of ${l.total} read · ${pct}%</div></div>
          <div class="meter"><span style="width:${pct}%"></span></div>
          ${next ? `<div class="row next-row"><div class="grow"><div class="muted">Next</div><b>${esc(next.label)}</b></div>
            <button type="button" class="btn main" data-act="read-next">${next.link ? 'Read in Marvel' : 'Find in Marvel'}</button>
            <button type="button" class="btn" data-act="done-next">Done, next issue</button></div>` : `<p class="big">All read. Nice.</p>`}
          <label class="sw"><input type="checkbox" data-act="skipopt" ${l.skipOptional ? 'checked' : ''}> Skip the optional issues</label>
          <p class="muted">The pages open in Marvel's app; tick each one off here when you've read it. ${l.items.every(i => i.link) ? 'Every issue links straight to its page in Marvel\'s reader. If one\'s wrong, tap ⋯ to paste a different link.' : 'Tap ⋯ on an issue to save its Marvel link, so Read goes straight to it.'}</p>
        </div>
        <div>${rows.join('')}</div>
        ${l.custom ? `<details class="card"><summary style="font-weight:700;cursor:pointer">Add more issues</summary>
          <p class="muted">One per line, added to the end. Paste Marvel links and their names are filled in.</p>
          <textarea data-more rows="5" placeholder="https://www.marvelcomicsapp.com/viewer/594" style="border-radius:10px;border:1px solid var(--border);background:var(--surface-raised);color:var(--text);padding:10px;font:inherit"></textarea>
          <button type="button" class="btn main" data-act="addmore" style="align-self:flex-start">Add them</button></details>
          <button type="button" class="btn" data-act="delete" style="align-self:flex-start;color:var(--danger,#d33)">Delete this list</button>` : ''}
      </div>`;
    };
    draw();
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act;
      const row = b.closest('.issue');
      const it = row ? l.items.find(x => x.id === row.dataset.id) : null;
      try {
        if (act === 'tick') await save(it, { done: !it.done });
        else if (act === 'open') openIssue(it);
        else if (act === 'more') { openLinkFor.has(it.id) ? openLinkFor.delete(it.id) : openLinkFor.add(it.id); draw(); root.querySelector(`.issue[data-id="${CSS.escape(it.id)}"] input`)?.focus(); }
        else if (act === 'savelink') { const v = row.querySelector('input').value.trim(); openLinkFor.delete(it.id); await save(it, { link: v }); toast(v ? 'Link saved. Read goes straight there now.' : (it.ownLink ? 'Back to the built-in link.' : 'Nothing to save.')); }
        else if (act === 'skip') { e.preventDefault(); openLinkFor.delete(it.id); await save(it, { skipped: !it.skipped }); }
        else if (act === 'read-next') { await api(`/api/readlists/${encodeURIComponent(l.id)}`, { method: 'PUT', body: { started: true } }); openIssue(l.next); }
        else if (act === 'done-next') { const was = l.next; await save(was, { done: true }); toast(l.next ? `Next: ${l.next.label}` : 'That\'s the whole list.'); }
        else if (act === 'addmore') {
          const lines = root.querySelector('[data-more]').value.split('\n').map(x => x.trim()).filter(Boolean);
          if (!lines.length) { toast('Paste or type at least one issue.'); return; }
          b.disabled = true; b.textContent = lines.some(x => /marvelcomicsapp\.com/i.test(x)) ? 'Looking up names…' : 'Adding…';
          try {
            const r = await api(`/api/readlists/${encodeURIComponent(l.id)}/add`, { method: 'POST', body: { items: lines } });
            toast(`Added ${r.added} issue${r.added === 1 ? '' : 's'}.${r.unnamed ? ` ${r.unnamed} listed by number (couldn't find the name).` : ''}`);
            l = await api(`/api/readlists/${encodeURIComponent(l.id)}`); draw();
          } finally { b.disabled = false; b.textContent = 'Add them'; }
        }
        else if (act === 'delete') { if (confirm(`Delete ${l.name}?`)) { await api(`/api/readlists/${encodeURIComponent(l.id)}`, { method: 'DELETE' }); window.omViews.go('#/readlists'); } }
      } catch (err) { toast(err.message); }
    });
    root.addEventListener('change', async (e) => {
      if (e.target.dataset.act !== 'skipopt') return;
      await api(`/api/readlists/${encodeURIComponent(l.id)}`, { method: 'PUT', body: { skipOptional: e.target.checked } });
      l = await api(`/api/readlists/${encodeURIComponent(l.id)}`); draw();
    });
    root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.linkbox input')) e.target.closest('.issue').querySelector('[data-act="savelink"]').click(); });
  }

  async function indexPage(root) {
    root.innerHTML = '<p class="muted">Loading…</p>';
    let d;
    try { d = await api('/api/readlists'); } catch (e) { root.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
    root.innerHTML = `<div class="om-rl">
      <p class="muted">Runs of comics in order, read in Marvel's app and tracked here: what's next, and how far you are.</p>
      ${d.lists.map(l => `<a class="card" href="#/readlists/${encodeURIComponent(l.id)}" style="color:inherit;text-decoration:none">
        <div class="big">${esc(l.name)}</div>
        <div class="muted">${l.done} of ${l.total} read${l.next ? ` · next: ${esc(l.next.label)}` : ''}</div>
        <div class="meter"><span style="width:${l.total ? Math.round(100 * l.done / l.total) : 0}%"></span></div></a>`).join('')}
      <details class="card"><summary style="font-weight:700;cursor:pointer">Make your own list</summary>
        <p class="muted">One issue per line, in reading order. Paste links from Marvel's app or site (the reader or the issue page) and each name is filled in for you; or type a name, or "name | link". Add "(optional)" to the end of a line to mark it optional.</p>
        <input type="text" data-name placeholder="Name, e.g. Hickman's Fantastic Four" style="height:42px;border-radius:10px;border:1px solid var(--border);background:var(--surface-raised);color:var(--text);padding:0 10px">
        <textarea data-items rows="8" placeholder="https://www.marvelcomicsapp.com/viewer/8009&#10;https://www.marvelcomicsapp.com/issues/8010&#10;Fantastic Four (2008) #572" style="border-radius:10px;border:1px solid var(--border);background:var(--surface-raised);color:var(--text);padding:10px;font:inherit"></textarea>
        <button type="button" class="btn main" data-make style="align-self:flex-start">Make the list</button>
      </details></div>`;
    root.querySelector('[data-make]').addEventListener('click', async () => {
      const name = root.querySelector('[data-name]').value.trim();
      const items = root.querySelector('[data-items]').value.split('\n').map(s => s.trim()).filter(Boolean);
      if (!name || !items.length) { toast('Give it a name and at least one issue.'); return; }
      const btn = root.querySelector('[data-make]'); btn.disabled = true; btn.textContent = items.some(x => /marvelcomicsapp\.com/i.test(x)) ? 'Looking up names…' : 'Making it…';
      try {
        const r = await api('/api/readlists', { method: 'POST', body: { name, items } });
        if (r.unnamed) toast(`Couldn't find the name of ${r.unnamed} issue${r.unnamed === 1 ? '' : 's'}; they're listed by number.`);
        window.omViews.go(`#/readlists/${encodeURIComponent(r.id)}`);
      } catch (e) { toast(e.message); btn.disabled = false; btn.textContent = 'Make the list'; }
    });
  }

  function mount(host, rest) {
    const root = document.createElement('div');
    host.append(root);
    if (rest) listPage(root, decodeURIComponent(rest)); else indexPage(root);
  }

  // Home: what's next in the lists you've started
  let building = false;
  window.omViews?.onHome?.(async dash => {
    if (building || dash.querySelector('.om-rl-home')) return;
    building = true;
    try {
      const d = await api('/api/readlists/next');
      if (!d.next.length || !dash.isConnected || dash.querySelector('.om-rl-home')) return;
      const box = document.createElement('section');
      box.className = 'om-rl-home';
      box.innerHTML = `<h2 class="sec">Reading lists</h2>${d.next.map(n => `<a class="card" href="#/readlists/${encodeURIComponent(n.list)}">
        <div style="flex:1;min-width:0"><b>${esc(n.item.label)}</b><span>${esc(n.name)} · ${n.done} of ${n.total} read</span></div><span>›</span></a>`).join('')}`;
      (dash.querySelector('.om-upnext') || dash.firstElementChild)?.after(box);
    } catch { /* offline with nothing saved */ } finally { building = false; }
  });

  const register = () => window.omViews.register({ id: 'readlists', prefix: '/readlists', title: 'Reading lists', mount });
  if (window.omViews) register(); else addEventListener('DOMContentLoaded', register);
})();
