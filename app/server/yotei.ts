// Sekai: a private summary for Yotei (my week planner on the same server), so it can show how much
// of each week went on reading, watching and games. Yotei sends the key from data/yotei-token
// (made on first start); nothing else can read this. Only my own copy has the file Yotei looks for,
// but every copy guards the endpoint with its own key.
import type { Request, Response } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { DB } from './db';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function yoteiSummary(db: DB, dataDir: string, userId: () => string | undefined) {
  const tokenFile = join(dataDir, 'yotei-token');
  if (!existsSync(tokenFile)) writeFileSync(tokenFile, randomBytes(24).toString('base64url') + '\n', { mode: 0o600 });
  const token = () => readFileSync(tokenFile, 'utf8').trim();
  let steamCache: { at: number; games: { appid: number; name: string; minutes: number }[] } | null = null;

  async function steamTotals() {
    let cfg: { apiKey?: string; steamId?: string } = {};
    try { cfg = JSON.parse(readFileSync(join(dataDir, 'steam.json'), 'utf8')); } catch { return null; }
    if (!cfg.apiKey || !cfg.steamId) return null;
    if (steamCache && Date.now() - steamCache.at < 10 * 60_000) return steamCache.games;
    const url = `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?${new URLSearchParams({
      key: cfg.apiKey, steamid: cfg.steamId, include_appinfo: '1', include_played_free_games: '1', format: 'json' })}`;
    const r = await fetch(url, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!r?.ok) return null;
    const games = ((await r.json()).response?.games || []).map((g: any) => ({ appid: g.appid, name: g.name, minutes: g.playtime_forever || 0 }));
    steamCache = { at: Date.now(), games };
    return games;
  }

  return async (req: Request, res: Response) => {
    const given = Buffer.from(String(req.get('authorization') || '').replace(/^Bearer\s+/i, ''));
    const good = Buffer.from(token());
    if (given.length !== good.length || !timingSafeEqual(given, good)) { res.sendStatus(404); return; }
    const uid = userId();
    if (!uid) { res.status(409).json({ error: { message: 'No library chosen yet.' } }); return; }
    const q = z.object({
      from: z.string().regex(DAY), to: z.string().regex(DAY),
      offset: z.coerce.number().int().min(-900).max(900).default(0), // minutes east of UTC
    }).parse(req.query);
    const shift = `${q.offset >= 0 ? '+' : ''}${q.offset} minutes`;

    const days = new Map<string, { readingSeconds: number; chapters: number; episodes: number; watchMinutes: number }>();
    const at = (d: string) => { if (!days.has(d)) days.set(d, { readingSeconds: 0, chapters: 0, episodes: 0, watchMinutes: 0 }); return days.get(d)!; };

    const names = new Map<string, string>();
    for (const r of db.prepare('SELECT title_id,title_json FROM library WHERE user_id=?').all(uid) as any[]) {
      try { names.set(String(r.title_id), JSON.parse(r.title_json).title || 'Unknown title'); } catch { /* */ }
    }
    for (const r of db.prepare('SELECT title_id,name FROM jacks_title_meta WHERE user_id=?').all(uid) as any[]) if (!names.has(String(r.title_id))) names.set(String(r.title_id), String(r.name));

    const reading = new Map<string, number>();
    for (const r of db.prepare('SELECT day,title_id,SUM(seconds) AS s FROM jacks_read_time WHERE user_id=? AND day>=? AND day<=? GROUP BY day,title_id').all(uid, q.from, q.to) as any[]) {
      at(r.day).readingSeconds += Number(r.s);
      const n = names.get(String(r.title_id)) || 'Unknown title';
      reading.set(n, (reading.get(n) || 0) + Number(r.s));
    }
    for (const r of db.prepare(`SELECT date(updated_at,?) AS d,COUNT(*) AS n FROM reading_history WHERE user_id=? AND date(updated_at,?)>=? AND date(updated_at,?)<=? GROUP BY d`)
      .all(shift, uid, shift, q.from, shift, q.to) as any[]) at(r.d).chapters += Number(r.n);

    const watched = new Map<string, number>();
    for (const r of db.prepare(`SELECT w.day,w.episodes,w.minutes,a.title FROM jacks_watch_log w LEFT JOIN jacks_anime_list a ON a.user_id=w.user_id AND a.media_id=w.media_id
      WHERE w.user_id=? AND w.day>=? AND w.day<=?`).all(uid, q.from, q.to) as any[]) {
      const d = at(r.day); d.episodes += Number(r.episodes); d.watchMinutes += Number(r.minutes);
      const t = String(r.title || 'Anime');
      watched.set(t, (watched.get(t) || 0) + Number(r.episodes));
    }

    res.json({
      days: [...days].map(([day, v]) => ({ day, ...v })).sort((a, b) => a.day.localeCompare(b.day)),
      topReading: [...reading].map(([name, seconds]) => ({ name, seconds })).sort((a, b) => b.seconds - a.seconds).slice(0, 5),
      topWatching: [...watched].map(([title, episodes]) => ({ title, episodes })).sort((a, b) => b.episodes - a.episodes).slice(0, 5),
      steam: await steamTotals(), // lifetime minutes per game; Yotei works out each day from daily snapshots
    });
  };
}


// Today's plans from Yotei for the small box on Home. Only the server's owner sees it: Sekai asks Yotei
// server-side with the shared key, at the address Yotei gave it (data/yotei-link.json).
export function yoteiToday(dataDir: string, ownerId: () => string | undefined) {
  let cache: { at: number; body: unknown } | null = null;
  return async (req: Request, res: Response) => {
    const uid = (req as any).user?.id;
    if (!uid || uid !== ownerId()) { res.sendStatus(404); return; }
    let url = '';
    try { url = JSON.parse(readFileSync(join(dataDir, 'yotei-link.json'), 'utf8')).url || ''; } catch { /* not linked */ }
    if (!url) { res.sendStatus(404); return; }
    if (cache && Date.now() - cache.at < 60_000) { res.json(cache.body); return; }
    let token = '';
    try { token = readFileSync(join(dataDir, 'yotei-token'), 'utf8').trim(); } catch { res.sendStatus(404); return; }
    const r = await fetch(`${url}/api/sekai/today`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) }).catch(() => null);
    if (!r?.ok) { res.status(502).json({ error: { message: 'Yotei didn\'t answer.' } }); return; }
    const body = await r.json();
    cache = { at: Date.now(), body };
    res.json(body);
  };
}


// Sekai: what's waiting today, for Yotei's Today page (and the hub). Same key as the summary above.
//   waiting: new chapters you haven't read, per series;  airing: episodes of shows you're watching that air today;
//   lastRead: the series you read most recently, to carry on;  readMinutes: reading so far today.
export function yoteiDay(db: DB, dataDir: string, userId: () => string | undefined, extra: (uid: string) => Record<string, unknown> = () => ({})) {
  const tokenFile = join(dataDir, 'yotei-token');
  let airing: { at: number; day: string; items: { title: string; episode: number; at: number; url: string }[] } | null = null;

  async function airingToday(uid: string, from: number, to: number, day: string) {
    if (airing && airing.day === day && Date.now() - airing.at < 30 * 60_000) return airing.items;
    let ids: number[] = [];
    try { ids = (db.prepare("SELECT media_id FROM jacks_anime_list WHERE user_id=? AND status IN ('CURRENT','REPEATING')").all(uid) as any[]).map(r => Number(r.media_id)); } catch { return []; }
    const items: { title: string; episode: number; at: number; url: string }[] = [];
    for (let i = 0; i < ids.length; i += 50) {
      const r = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ query: 'query($ids:[Int],$a:Int,$b:Int){Page(perPage:50){airingSchedules(mediaId_in:$ids,airingAt_greater:$a,airingAt_lesser:$b,sort:TIME){episode airingAt media{siteUrl title{english userPreferred}}}}}',
          variables: { ids: ids.slice(i, i + 50), a: from, b: to } }) }).catch(() => null);
      const j: any = r?.ok ? await r.json().catch(() => null) : null;
      if (!j) return airing?.day === day ? airing.items : [];
      for (const a of j?.data?.Page?.airingSchedules || []) items.push({ title: a.media.title.english || a.media.title.userPreferred, episode: a.episode, at: a.airingAt, url: a.media.siteUrl });
    }
    items.sort((a, b) => a.at - b.at);
    airing = { at: Date.now(), day, items };
    return items;
  }

  return async (req: Request, res: Response) => {
    let token = '';
    try { token = readFileSync(tokenFile, 'utf8').trim(); } catch { /* */ }
    const given = Buffer.from(String(req.get('authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!token || given.length !== Buffer.byteLength(token) || !timingSafeEqual(given, Buffer.from(token))) { res.sendStatus(404); return; }
    const uid = userId();
    if (!uid) { res.status(409).json({ error: { message: 'No library chosen yet.' } }); return; }
    const q = z.object({ day: z.string().regex(DAY), offset: z.coerce.number().int().min(-900).max(900).default(0) }).parse(req.query);

    const names = new Map<string, string>();
    for (const r of db.prepare('SELECT title_id,title_json FROM library WHERE user_id=?').all(uid) as any[]) {
      try { names.set(String(r.title_id), JSON.parse(r.title_json).title || 'Unknown title'); } catch { /* */ }
    }
    // New chapters you haven't read, counted by chapter number: the same chapter from two groups (or
    // re-uploaded) counts once, and reading any version of it, or a later chapter, counts as read.
    const waiting = new Map<string, number>();
    try {
      const readUpTo = new Map<string, number>();
      const readIds = new Set<string>();
      for (const r of db.prepare('SELECT title_id,chapter_id,data_json FROM reading_history WHERE user_id=?').all(uid) as any[]) {
        readIds.add(String(r.chapter_id));
        let n = NaN; try { n = Number(JSON.parse(r.data_json).chapterNumber); } catch { /* */ }
        if (Number.isFinite(n)) readUpTo.set(String(r.title_id), Math.max(readUpTo.get(String(r.title_id)) ?? -Infinity, n));
      }
      const per = new Map<string, Set<string>>();
      for (const r of db.prepare(`SELECT title_id,chapter_id,chapter_json FROM jacks_updates WHERE user_id=? AND found_at > datetime('now','-30 days') ORDER BY found_at DESC`).all(uid) as any[]) {
        const t = String(r.title_id);
        if (readIds.has(String(r.chapter_id))) continue;
        let n = NaN; try { n = Number(JSON.parse(r.chapter_json).number); } catch { /* */ }
        if (Number.isFinite(n) && n <= (readUpTo.get(t) ?? -Infinity)) continue;
        if (!per.has(t)) per.set(t, new Set());
        per.get(t)!.add(Number.isFinite(n) ? `n${n}` : `id${r.chapter_id}`);
      }
      for (const [t, set] of per) waiting.set(t, set.size);
    } catch { /* updates not set up yet */ }

    const last: any = db.prepare('SELECT title_id FROM reading_history WHERE user_id=? ORDER BY updated_at DESC LIMIT 1').get(uid);
    let readSeconds = 0;
    try { readSeconds = Number((db.prepare('SELECT COALESCE(SUM(seconds),0) AS s FROM jacks_read_time WHERE user_id=? AND day=?').get(uid, q.day) as any).s); } catch { /* */ }

    const start = Math.floor(Date.parse(`${q.day}T00:00:00Z`) / 1000) - q.offset * 60;
    res.json({
      waiting: [...waiting].map(([titleId, count]) => ({ titleId, title: names.get(titleId) || 'Unknown title', count })).slice(0, 8),
      waitingTotal: [...waiting.values()].reduce((a, b) => a + b, 0),
      lastRead: last ? { titleId: String(last.title_id), title: names.get(String(last.title_id)) || 'Unknown title' } : null,
      readMinutes: Math.round(readSeconds / 60),
      airing: await airingToday(uid, start - 1, start + 86400, q.day),
      ...extra(uid),
    });
  };
}
