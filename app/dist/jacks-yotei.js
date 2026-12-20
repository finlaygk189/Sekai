// Sekai: a small "Your day" box on Home with what's left today from Yotei (my week planner on the same
// server): shifts, classes, gym and plans, then tomorrow's first few. Sekai's server asks Yotei with
// their shared key (/api/yotei/today), so it only appears where Yotei is linked. It can be hidden on a
// device with the ✕ (anyone who logs into this Sekai would otherwise see it).
(() => {
  const api = (...a) => window.omViews.api(...a);
  const esc = v => window.omViews.esc(v);
  const HIDE = 'sekai:yotei-hidden';
  const hidden = () => { try { return localStorage.getItem(HIDE) === '1'; } catch { return false; } };

  const css = document.createElement('style');
  css.textContent = `
    .om-yotei{margin:0 0 26px}
    .om-yotei .box{border:1px solid var(--border);border-radius:12px;background:var(--surface);padding:12px 14px;display:flex;flex-direction:column;gap:10px}
    .om-yotei .top{display:flex;align-items:center;justify-content:space-between;gap:10px}
    .om-yotei .top b{font-size:15px}
    .om-yotei .top small{color:var(--muted);font-size:12px}
    .om-yotei .acts{display:flex;gap:6px;align-items:center}
    .om-yotei .acts a{color:var(--accent);font-size:13px;font-weight:700;text-decoration:none;padding:6px 4px}
    .om-yotei .acts button{border:none;background:none;color:var(--muted);font:inherit;font-size:16px;cursor:pointer;padding:4px 8px;border-radius:8px}
    .om-yotei .items{display:flex;gap:8px;flex-wrap:wrap}
    .om-yotei .it{display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:10px;background:var(--surface-raised);font-size:13px;line-height:1.3;border-left:4px solid var(--c,#888)}
    .om-yotei .it.now{outline:2px solid var(--c,#888);outline-offset:-2px}
    .om-yotei .it time{font-variant-numeric:tabular-nums;color:var(--muted);white-space:nowrap}
    .om-yotei .sub{font-size:12px;color:var(--muted);font-weight:700;letter-spacing:.06em;text-transform:uppercase}
  `;
  document.head.appendChild(css);

  const COLOURS = { tesco: '#00539F', uni: '#7C3AED', gym: '#C2410C', dad: '#0E7490', sport: '#15803D', study: '#B45309', run: '#BE185D', other: '#6B7280' };
  const chip = i => `<span class="it${i.now ? ' now' : ''}" style="--c:${COLOURS[i.category] || COLOURS.other}">
    <time>${i.now ? 'Now' : esc(i.start)}${i.now ? '' : `–${esc(i.end)}`}</time><span>${esc(i.title)}</span></span>`;

  let cache = null, cacheAt = 0, building = false;
  async function load() {
    if (cache && Date.now() - cacheAt < 60_000) return cache;
    cacheAt = Date.now();
    cache = await api('/api/yotei/today').catch(() => null);
    return cache;
  }

  function render(d) {
    const parts = [];
    if (d.today.length) parts.push(`<div class="items">${d.today.map(chip).join('')}</div>`);
    else parts.push(`<small>${d.working_today ? 'Work\'s done for today.' : 'Nothing else on today.'}</small>`);
    if (d.deadlines.length) parts.push(`<small>📌 Due today: ${d.deadlines.map(esc).join(', ')}</small>`);
    if (d.tomorrow.length) parts.push(`<div class="sub">Tomorrow</div><div class="items">${d.tomorrow.map(chip).join('')}</div>`);
    return `<div class="box"><div class="top"><div><b>Your day</b> <small>from Yotei</small></div>
      <div class="acts"><a href="http://${esc(location.hostname)}:5050" target="_blank" rel="noopener">Open Yotei</a>
      <button type="button" aria-label="Hide on this device" title="Hide on this device (add #show-yotei to the address to bring it back)">✕</button></div></div>${parts.join('')}</div>`;
  }

  window.omViews?.onHome?.(async dash => {
    if (hidden() || location.hash === '#manga') { dash.querySelector('.om-yotei')?.remove(); return; }
    if (dash.querySelector('.om-yotei') || building) return;
    building = true;
    try {
      const d = await load();
      if (!d || !dash.isConnected || dash.querySelector('.om-yotei')) return;
      const box = document.createElement('section');
      box.className = 'om-yotei';
      box.innerHTML = render(d);
      box.querySelector('button').addEventListener('click', () => {
        try { localStorage.setItem(HIDE, '1'); } catch { /* */ }
        box.remove();
        // To bring it back on this device, open Sekai with #show-yotei on the end of the address.
      });
      // Above "Up next", under the banner.
      const anchor = dash.querySelector('.om-hero') || dash.querySelector('.om-switch') || dash.querySelector('.home-search-container');
      if (anchor) anchor.after(box); else dash.prepend(box);
    } finally { building = false; }
  });

  // A way back after hiding it: open Sekai with #show-yotei on the end of the address.
  window.addEventListener('hashchange', () => {
    if (location.hash === '#show-yotei') { try { localStorage.removeItem(HIDE); } catch { /* */ } location.hash = ''; location.reload(); }
  });
})();
