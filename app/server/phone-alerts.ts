// Sekai: phone notifications (through the free ntfy app) when a manga you're reading gets a new
// chapter, or a show you're watching airs a new episode. Yotei, on the same server, hands over its
// ntfy topic and your on/off choices (PUT /api/yotei/alerts with the key in data/yotei-token), so the
// alerts arrive in the same ntfy subscription as Yotei's reminders. Only the server owner's library and
// anime list are used. Chapter names are left out, as they can give the story away.
import type { Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { DB } from './db';

type Cfg = { topic?: string; chapters?: boolean; episodes?: boolean };
const TOPIC = /^[A-Za-z0-9_-]{8,64}$/;

export function createPhoneAlerts(db: DB, dataDir: string, owner: () => string | undefined) {
  const file = join(dataDir, 'phone-alerts.json');
  const read = (): Cfg => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return {}; } };

  async function send(title: string, message: string, click?: string | null, tags = 'books') {
    const { topic } = read();
    if (!topic || !TOPIC.test(topic)) return false;
    // Headers must be plain ASCII, so titles with accents or Japanese go in encoded (ntfy decodes this).
    const headers: Record<string, string> = { Title: /^[\x20-\x7e]*$/.test(title) ? title : `=?UTF-8?B?${Buffer.from(title).toString('base64')}?=`, Tags: tags };
    if (click) headers.Click = click;
    const r = await fetch(`https://ntfy.sh/${topic}`, { method: 'POST', body: message, headers, signal: AbortSignal.timeout(10_000) }).catch(() => null);
    return !!r?.ok;
  }

  async function newChapters(uid: string, titleId: string, chapters: { number?: number }[]) {
    const cfg = read();
    if (!cfg.topic || cfg.chapters === false || !chapters.length || uid !== owner()) return;
    const row: any = db.prepare('SELECT title_json FROM library WHERE user_id=? AND title_id=?').get(uid, titleId);
    let t: any = {}; try { t = JSON.parse(row?.title_json || '{}'); } catch { /* */ }
    const nums = [...new Set(chapters.map(c => c.number).filter(n => n != null).map(Number))].sort((a, b) => a - b);  // two groups' versions count once
    const what = nums.length > 1 ? `Chapters ${nums[0]}–${nums[nums.length - 1]} are out` : nums.length ? `Chapter ${nums[0]} is out` : 'A new chapter is out';
    await send(t.title || 'New chapter', `${what}. Open Sekai to read.`, null, 'books');
  }

  // New episodes of shows on the owner's watching list, from AniList's airing times, every 15 minutes.
  let last = Math.floor(Date.now() / 1000);
  const timer = setInterval(async () => {
    const now = Math.floor(Date.now() / 1000), from = last;
    last = now;
    const cfg = read(), uid = owner();
    if (!cfg.topic || cfg.episodes === false || !uid) return;
    let ids: number[] = [];
    try { ids = (db.prepare("SELECT media_id FROM jacks_anime_list WHERE user_id=? AND status IN ('CURRENT','REPEATING')").all(uid) as any[]).map(r => Number(r.media_id)); } catch { return; }
    for (let i = 0; i < ids.length; i += 50) {
      const r = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ query: 'query($ids:[Int],$a:Int,$b:Int){Page(perPage:50){airingSchedules(mediaId_in:$ids,airingAt_greater:$a,airingAt_lesser:$b){episode media{siteUrl episodes title{english userPreferred}}}}}',
          variables: { ids: ids.slice(i, i + 50), a: from, b: now + 1 } }) }).catch(() => null);
      const j: any = r?.ok ? await r.json().catch(() => null) : null;
      for (const a of j?.data?.Page?.airingSchedules || []) {
        await send(a.media.title.english || a.media.title.userPreferred,
          `Episode ${a.episode}${a.media.episodes ? ` of ${a.media.episodes}` : ''} is out. It can take a little while to reach streaming services.`,
          a.media.siteUrl, 'tv');
      }
    }
  }, 15 * 60_000);
  timer.unref();

  // Yotei sets the topic and switches, using the same private key as its weekly summary.
  function settingsRoute(tokenFile: string) {
    return (req: Request, res: Response) => {
      let good: Buffer;
      try { good = Buffer.from(readFileSync(tokenFile, 'utf8').trim()); } catch { res.sendStatus(404); return; }
      const given = Buffer.from(String(req.get('authorization') || '').replace(/^Bearer\s+/i, ''));
      if (given.length !== good.length || !timingSafeEqual(given, good)) { res.sendStatus(404); return; }
      const parsed = z.object({ topic: z.string().regex(TOPIC).or(z.literal('')), chapters: z.boolean(), episodes: z.boolean(),
        yoteiUrl: z.string().regex(/^http:\/\/(\d{1,3}\.){3}\d{1,3}:\d{2,5}$/).or(z.literal('')).optional() }).strict().safeParse(req.body);
      if (!parsed.success) { res.status(400).json({ error: { message: 'Bad alert settings.' } }); return; }
      const { yoteiUrl, ...cfg } = parsed.data;
      const tmp = `${file}.tmp`;
      writeFileSync(tmp, JSON.stringify(cfg), { mode: 0o600 });
      renameSync(tmp, file);
      // Yotei's own address on this server, so Sekai's Home can show today's plans (server/yotei.ts).
      if (yoteiUrl !== undefined) writeFileSync(join(dataDir, 'yotei-link.json'), JSON.stringify({ url: yoteiUrl }), { mode: 0o600 });
      res.json({ ok: true });
    };
  }

  return { newChapters, settingsRoute, send };
}
