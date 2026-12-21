// Jacks-Omnireader: reading lists. A run of comics in order (read somewhere else, such as Marvel's
// own app), with your place in it: tick issues off, save each issue's link once, and see what's next.
// Built-in: Hickman's Avengers to Secret Wars, in Comic Book Herald's issue-by-issue order.
import { Router, type Request } from 'express';
import { z } from 'zod';
import type { DB } from './db';

type Item = { id: string; label: string; section: string; optional?: boolean; note?: string };
type List = { id: string; name: string; about: string; source?: string; items: Item[] };

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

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
  items.push({ id: 'cap-21-22', label: 'Captain America (2013) #21–22', section, optional: true, note: 'Rick Remender: how Cap ended up where he is in Time Runs Out.' });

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
    const items = l.items.map(i => { const m: any = marks.get(i.id); return { ...i, done: !!m?.done_at, doneAt: m?.done_at || null, skipped: !!m?.skipped, link: m?.link || null }; });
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
  router.post('/', (req: Request, res) => {  // your own list: { name, items: [label or "label (optional)"] }
    const uid = req.user!.id;
    const b = z.object({ name: z.string().trim().min(1).max(80), items: z.array(z.string().trim().min(1).max(120)).min(1).max(500) }).parse(req.body);
    const id = `mine-${Date.now().toString(36)}`;
    const list: List = { id, name: b.name, about: 'Your own list.', items: b.items.map((label, i) => {
      const optional = /\(optional\)\s*$/i.test(label);
      return { id: `i${i}`, label: label.replace(/\s*\(optional\)\s*$/i, ''), section: '', optional };
    }) };
    db.prepare('INSERT INTO jacks_readlist_custom(user_id,list_id,json,created_at) VALUES(?,?,?,?)').run(uid, id, JSON.stringify(list), new Date().toISOString());
    res.status(201).json({ id });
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
