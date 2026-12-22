// Jacks-Omnireader: reading lists. A run of comics in order (read somewhere else, such as Marvel's
// own app), with your place in it: tick issues off, save each issue's link once, and see what's next.
// Built-in: Hickman's Avengers to Secret Wars, in Comic Book Herald's issue-by-issue order.
import { Router, type Request } from 'express';
import { z } from 'zod';
import type { DB } from './db';

type Item = { id: string; label: string; section: string; optional?: boolean; note?: string; link?: string };
type List = { id: string; name: string; about: string; source?: string; items: Item[] };

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// Marvel Comics app (marvelcomicsapp.com) issue numbers, from its public catalogue.
// Multi-issue entries point at their first issue. A link the user saves still wins.
const MARVEL_IDS: Record<string, number> = {
  'av12-1': 16899,
  'av12-2': 16902,
  'av12-3': 16903,
  'av12-4': 16904,
  'av12-5': 16905,
  'av12-6': 16909,
  'av12-7': 16911,
  'av12-8': 16907,
  'av12-9': 16917,
  'av12-10': 16919,
  'av12-11': 16914,
  'av12-12': 16916,
  'av12-13': 16921,
  'av12-14': 16920,
  'av12-15': 16929,
  'av12-16': 16927,
  'av12-17': 16930,
  'av12-18': 16933,
  'av12-19': 16935,
  'av12-20': 16932,
  'av12-21': 16937,
  'av12-22': 16943,
  'av12-23': 16940,
  'av12-24': 16942,
  'av12-25': 16945,
  'av12-26': 16948,
  'av12-27': 16946,
  'av12-28': 16953,
  'av12-29': 16956,
  'av12-30': 16954,
  'av12-31': 16955,
  'av12-32': 16958,
  'av12-33': 16962,
  'av12-34': 16961,
  'av12-34.1': 11827,
  'av12-34.2': 11828,
  'av12-35': 16967,
  'av12-36': 16966,
  'av12-37': 16971,
  'av12-38': 16972,
  'av12-39': 16968,
  'av12-40': 16970,
  'av12-41': 16974,
  'av12-42': 16976,
  'av12-43': 16979,
  'av12-44': 16975,
  'na13-1': 17023,
  'na13-2': 17025,
  'na13-3': 17021,
  'na13-4': 17026,
  'na13-5': 17027,
  'na13-6': 17031,
  'na13-7': 17037,
  'na13-8': 17032,
  'na13-9': 17034,
  'na13-10': 17036,
  'na13-11': 17039,
  'na13-12': 17042,
  'na13-13': 17043,
  'na13-14': 17048,
  'na13-15': 17052,
  'na13-16': 17046,
  'na13-17': 17047,
  'na13-18': 17058,
  'na13-19': 17056,
  'na13-20': 17059,
  'na13-21': 17060,
  'na13-22': 17061,
  'na13-23': 17065,
  'na13-24': 17067,
  'na13-25': 11832,
  'na13-26': 11833,
  'na13-27': 11835,
  'na13-28': 11836,
  'na13-29': 11834,
  'na13-30': 11837,
  'na13-31': 11839,
  'na13-32': 11840,
  'na13-33': 11838,
  'na13-annual-1': 17948,
  'inf-1': 17397,
  'inf-2': 17395,
  'inf-3': 17396,
  'inf-4': 17400,
  'inf-5': 17402,
  'inf-6': 17404,
  'aw-17': 36579,
  'aw-18': 11941,
  'aw-19': 11942,
  'aw-20': 36580,
  'aw-21': 11943,
  'sw15-0': 12467,
  'sw15-1': 12474,
  'sw15-2': 12475,
  'sw15-3': 12472,
  'sw15-4': 12480,
  'sw15-5': 12482,
  'sw15-6': 12483,
  'sw15-7': 12486,
  'sw15-8': 12488,
  'sw15-9': 12485,
  'original-sin': 17868,
  'cap-21-22': 16869,
  'ultimates-hickman': 15983,
};
const marvelLink = (id: string) => MARVEL_IDS[id] ? `https://www.marvelcomicsapp.com/viewer/${MARVEL_IDS[id]}` : null;

function hickman(): List {
  const items: Item[] = [];
  let section = '';
  const AV = (n: number | string, extra: Partial<Item> = {}) => items.push({ id: `av12-${n}`, label: `Avengers (2012) #${n}`, section, ...extra });
  const NA = (n: number | string, extra: Partial<Item> = {}) => items.push({ id: `na13-${n}`, label: `New Avengers (2013) #${n}`, section, ...extra });
  const INF = (n: number) => items.push({ id: `inf-${n}`, label: `Infinity (2013) #${n}`, section });
  const AW = (n: number) => items.push({ id: `aw-${n}`, label: `Avengers World (2014) #${n}`, section, optional: true, note: 'Lead-in to Time Runs Out; not required reading.' });

  section = 'The start';
  range(1, 3).forEach(n => NA(n)); range(1, 6).forEach(n => AV(n)); range(4, 6).forEach(n => NA(n)); range(7, 13).forEach(n => AV(n)); NA(7);

  section = 'Infinity';
  range(14, 17).forEach(n => AV(n)); INF(1); NA(8); AV(18); NA(9); INF(2); NA(10); AV(19); INF(3); AV(20); INF(4); AV(21); NA(11); INF(5);
  AV(22); AV(23); INF(6); NA(12);
  NA(13, { note: 'Not in Comic Book Herald\'s list, but it\'s Hickman\'s and sits here, after Infinity.' });

  section = 'After Infinity';
  AV(24); NA(14); NA(15);
  items.push({ id: 'na13-annual-1', label: 'New Avengers Annual (2014) #1', section });
  range(25, 34).forEach(n => AV(n));
  items.push({ id: 'original-sin', label: 'Original Sin (2014) #1–8', section, optional: true, note: 'The summer event Avengers #29–34 sit alongside. Not needed for Hickman\'s story.' });
  range(16, 23).forEach(n => NA(n));
  items.push({ id: 'cap-21-22', label: 'Captain America (2012) #21–22', section, optional: true, note: 'Rick Remender: how Cap ended up where he is in Time Runs Out.' });

  section = 'Time Runs Out';
  AW(17);
  AV('34.1', { optional: true, note: 'Prelude one-shot.' }); AV('34.2', { optional: true, note: 'Prelude one-shot.' });
  AV(35); NA(24); AW(18); AW(19); AV(36); NA(25); AV(37); NA(26); AV(38); AW(20); AW(21); NA(27); AV(39); NA(28); AV(40); NA(29);
  items.push({ id: 'ultimates-hickman', label: 'Ultimate Comics Ultimates (2011) #1–12', section, optional: true,
    note: 'Background on the Ultimate universe and its Reed Richards, who matters from Avengers #41. Hickman\'s own run, the short way in.' });
  AV(41); NA(30); AV(42); NA(31); NA(32); AV(43); NA(33); AV(44);

  section = 'Secret Wars';
  items.push({ id: 'sw15-0', label: 'Secret Wars (2015) #0', section, optional: true, note: 'Free Comic Book Day prologue.' });
  range(1, 9).forEach(n => items.push({ id: `sw15-${n}`, label: `Secret Wars (2015) #${n}`, section }));

  return {
    id: 'hickman-secret-wars', name: 'Hickman\'s Avengers to Secret Wars',
    about: 'Avengers and New Avengers by Jonathan Hickman, read together, through Infinity and Time Runs Out to Secret Wars. Optional issues can be skipped.',
    source: 'https://www.comicbookherald.com/the-complete-marvel-reading-order-guide/secret-wars-reading-order/', items,
  };
}

const BUILT_IN = [hickman()];
const LINK = z.string().url().max(500).refine(u => /^https:\/\//.test(u), 'Use an https:// link.');

export function readlistRoutes(db: DB) {
  db.exec(`CREATE TABLE IF NOT EXISTS jacks_readlist_items(user_id TEXT NOT NULL, list_id TEXT NOT NULL, item_id TEXT NOT NULL,
    done_at TEXT, skipped INTEGER NOT NULL DEFAULT 0, link TEXT, PRIMARY KEY(user_id,list_id,item_id));
  CREATE TABLE IF NOT EXISTS jacks_readlist_custom(user_id TEXT NOT NULL, list_id TEXT NOT NULL, json TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(user_id,list_id));
  CREATE TABLE IF NOT EXISTS jacks_readlist_state(user_id TEXT NOT NULL, list_id TEXT NOT NULL, skip_optional INTEGER NOT NULL DEFAULT 0, started_at TEXT, PRIMARY KEY(user_id,list_id));`);

  const lists = (uid: string): List[] => [...BUILT_IN,
    ...(db.prepare('SELECT json FROM jacks_readlist_custom WHERE user_id=? ORDER BY created_at').all(uid) as any[]).map(r => JSON.parse(String(r.json)))];

  function view(uid: string, l: List) {
    const marks = new Map((db.prepare('SELECT * FROM jacks_readlist_items WHERE user_id=? AND list_id=?').all(uid, l.id) as any[]).map(r => [String(r.item_id), r]));
    const st: any = db.prepare('SELECT * FROM jacks_readlist_state WHERE user_id=? AND list_id=?').get(uid, l.id) || {};
    const skipOpt = !!st.skip_optional;
    const items = l.items.map(i => { const m: any = marks.get(i.id); return { ...i, done: !!m?.done_at, doneAt: m?.done_at || null, skipped: !!m?.skipped, link: m?.link || i.link || marvelLink(i.id), ownLink: !!m?.link }; });
    const counted = items.filter(i => !(skipOpt && i.optional) && !i.skipped);
    const next = counted.find(i => !i.done) || null;
    return { id: l.id, name: l.name, about: l.about, source: l.source, custom: !BUILT_IN.some(b => b.id === l.id), skipOptional: skipOpt, started: !!st.started_at,
      done: counted.filter(i => i.done).length, total: counted.length, next, items };
  }

  const router = Router();
  router.get('/', (req: Request, res) => {
    const uid = req.user!.id;
    res.json({ lists: lists(uid).map(l => { const v = view(uid, l); return { ...v, items: undefined }; }) });
  });
  router.get('/next', (req: Request, res) => {  // for Home and the hub: the lists you've started, and what's next in each
    const uid = req.user!.id;
    res.json({ next: lists(uid).map(l => view(uid, l)).filter(v => v.started && v.next).map(v => ({ list: v.id, name: v.name, done: v.done, total: v.total, item: v.next })) });
  });
  router.get('/:list', (req: Request, res) => {
    const l = lists(req.user!.id).find(x => x.id === req.params.list);
    if (!l) { res.status(404).json({ error: { message: 'That list isn\'t here.' } }); return; }
    res.json(view(req.user!.id, l));
  });
  router.put('/:list', (req: Request, res) => {  // { skipOptional?, started? }
    const uid = req.user!.id;
    const b = z.object({ skipOptional: z.boolean().optional(), started: z.boolean().optional() }).parse(req.body);
    db.prepare(`INSERT INTO jacks_readlist_state(user_id,list_id,skip_optional,started_at) VALUES(?,?,?,?)
      ON CONFLICT(user_id,list_id) DO UPDATE SET skip_optional=COALESCE(?,skip_optional), started_at=CASE WHEN ? IS NULL THEN started_at WHEN ? THEN COALESCE(started_at,?) ELSE NULL END`)
      .run(uid, req.params.list, b.skipOptional ? 1 : 0, b.started ? new Date().toISOString() : null,
        b.skipOptional === undefined ? null : (b.skipOptional ? 1 : 0), b.started === undefined ? null : 1, b.started ? 1 : 0, new Date().toISOString());
    res.json({ ok: true });
  });
  router.put('/:list/items/:item', (req: Request, res) => {  // { done?, skipped?, link? }
    const uid = req.user!.id;
    const l = lists(uid).find(x => x.id === req.params.list);
    if (!l || !l.items.some(i => i.id === req.params.item)) { res.status(404).json({ error: { message: 'That issue isn\'t on the list.' } }); return; }
    const b = z.object({ done: z.boolean().optional(), skipped: z.boolean().optional(), link: z.union([LINK, z.literal(''), z.null()]).optional() }).parse(req.body);
    const old: any = db.prepare('SELECT * FROM jacks_readlist_items WHERE user_id=? AND list_id=? AND item_id=?').get(uid, l.id, req.params.item) || {};
    const done = b.done === undefined ? old.done_at || null : (b.done ? (old.done_at || new Date().toISOString()) : null);
    const skipped = b.skipped === undefined ? (old.skipped || 0) : (b.skipped ? 1 : 0);
    const link = b.link === undefined ? old.link || null : (b.link || null);
    db.prepare(`INSERT INTO jacks_readlist_items(user_id,list_id,item_id,done_at,skipped,link) VALUES(?,?,?,?,?,?)
      ON CONFLICT(user_id,list_id,item_id) DO UPDATE SET done_at=excluded.done_at, skipped=excluded.skipped, link=excluded.link`)
      .run(uid, l.id, req.params.item, done, skipped, link);
    db.prepare(`INSERT INTO jacks_readlist_state(user_id,list_id,started_at) VALUES(?,?,?) ON CONFLICT(user_id,list_id) DO UPDATE SET started_at=COALESCE(started_at,excluded.started_at)`)
      .run(uid, l.id, new Date().toISOString());
    res.json(view(uid, l));
  });
  // Your own lists. Each line is an issue: a name ("Fantastic Four (2008) #570"), a Marvel link (its name is looked up),
  // or "name | link". "(optional)" at the end marks it optional.
  const LINES = z.array(z.string().trim().min(1).max(400)).min(1).max(300);
  async function itemsFrom(lines: string[], start: number): Promise<Item[]> {
    const parsed = lines.map(raw => {
      const optional = /\(optional\)\s*$/i.test(raw);
      const line = raw.replace(/\s*\(optional\)\s*$/i, '').trim();
      const bar = line.lastIndexOf('|');
      const [label, url] = bar > 0 ? [line.slice(0, bar).trim(), line.slice(bar + 1).trim()] : [line, line];
      const id = marvelId(url);
      const link = id ? `${MARVEL_SITE}/viewer/${id}` : (/^https:\/\/\S+$/.test(url) && url !== label ? url : undefined);
      return { optional, label: id && label === url ? '' : label, id, link };
    });
    const names = await marvelTitles(parsed.filter(p => !p.label && p.id).map(p => p.id!));
    return parsed.map((p, i) => ({ id: `i${start + i}`, section: '', optional: p.optional, link: p.link,
      label: (p.label || names.get(p.id!) || `Marvel issue ${p.id}`).slice(0, 120) }));
  }
  const MARVEL_SITE = 'https://www.marvelcomicsapp.com';
  const marvelId = (s: string) => s.match(/^https?:\/\/(?:www\.)?marvelcomicsapp\.com\/(?:viewer|issues)\/(\d{1,9})\b/i)?.[1] || null;
  db.exec('CREATE TABLE IF NOT EXISTS jacks_marvel_titles(id TEXT PRIMARY KEY, title TEXT NOT NULL)');
  const unescape = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  async function marvelTitles(ids: string[]) {  // issue names from Marvel's public catalogue page (its page title), remembered
    const out = new Map<string, string>(), want = [...new Set(ids)];
    for (const id of want) { const r: any = db.prepare('SELECT title FROM jacks_marvel_titles WHERE id=?').get(id); if (r) out.set(id, String(r.title)); }
    const todo = want.filter(id => !out.has(id));
    const base = process.env.SEKAI_MARVEL_BASE || MARVEL_SITE;
    for (let i = 0; i < todo.length; i += 4) {  // a few at a time, to be gentle on their site
      await Promise.all(todo.slice(i, i + 4).map(async id => {
        try {
          const r = await fetch(`${base}/issues/${id}`, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Sekai reading list (personal use)' } });
          if (!r.ok) return;
          const html = (await r.text()).slice(0, 200000);
          const m = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) || html.match(/<title>([^<]+?)(?:\s+-\s+Marvel Comics App)?<\/title>/i);
          const title = m && unescape(m[1]).trim();
          if (title && !/^(Marvel Comics App|Viewer)/i.test(title)) {
            out.set(id, title.slice(0, 120));
            db.prepare('INSERT OR REPLACE INTO jacks_marvel_titles(id,title) VALUES(?,?)').run(id, title.slice(0, 120));
          }
        } catch { /* offline or blocked: the line gets a plain name and can be renamed later */ }
      }));
    }
    return out;
  }
  router.post('/', async (req: Request, res) => {  // { name, items: [lines] }
    const uid = req.user!.id;
    const b = z.object({ name: z.string().trim().min(1).max(80), items: LINES }).parse(req.body);
    const id = `mine-${Date.now().toString(36)}`;
    const list: List = { id, name: b.name, about: 'Your own list.', items: await itemsFrom(b.items, 0) };
    db.prepare('INSERT INTO jacks_readlist_custom(user_id,list_id,json,created_at) VALUES(?,?,?,?)').run(uid, id, JSON.stringify(list), new Date().toISOString());
    res.status(201).json({ id, unnamed: list.items.filter(i => /^Marvel issue \d+$/.test(i.label)).length });
  });
  router.post('/:list/add', async (req: Request, res) => {  // more issues on the end of one of your own lists
    const uid = req.user!.id;
    const row: any = db.prepare('SELECT json FROM jacks_readlist_custom WHERE user_id=? AND list_id=?').get(uid, req.params.list);
    if (!row) return res.status(404).json({ error: { message: 'Only your own lists can have issues added.' } });
    const b = z.object({ items: LINES }).parse(req.body);
    const list: List = JSON.parse(String(row.json));
    const next = list.items.reduce((n, i) => Math.max(n, Number(i.id.slice(1)) + 1 || 0), list.items.length);
    if (list.items.length + b.items.length > 500) return res.status(400).json({ error: { message: 'A list can have 500 issues at most.' } });
    const added = await itemsFrom(b.items, next);
    list.items.push(...added);
    db.prepare('UPDATE jacks_readlist_custom SET json=? WHERE user_id=? AND list_id=?').run(JSON.stringify(list), uid, list.id);
    res.json({ added: added.length, unnamed: added.filter(i => /^Marvel issue \d+$/.test(i.label)).length });
  });
  router.delete('/:list', (req: Request, res) => {
    const uid = req.user!.id;
    db.prepare('DELETE FROM jacks_readlist_custom WHERE user_id=? AND list_id=?').run(uid, req.params.list);
    db.prepare('DELETE FROM jacks_readlist_items WHERE user_id=? AND list_id=?').run(uid, req.params.list);
    db.prepare('DELETE FROM jacks_readlist_state WHERE user_id=? AND list_id=?').run(uid, req.params.list);
    res.json({ ok: true });
  });

  // For Yotei's Today (and the hub): what's next in the lists you've started.
  function nextFor(uid: string) {
    return lists(uid).map(l => view(uid, l)).filter(v => v.started && v.next).map(v => ({ list: v.id, name: v.name, done: v.done, total: v.total, item: v.next!.label, link: v.next!.link }));
  }
  return { router, nextFor };
}
