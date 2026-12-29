import 'server-only';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { db } from './db';

// Visitors who reach squaberry.co.uk from another website, above all through our logo in the footer of
// clients' sites. Their link is https://squaberry.co.uk/?ref=<code>; the code is the project's slug, or
// that of a site added on the dashboard (tracked_sites). A link without the code still counts when the
// browser says which site it came from. Only daily totals are stored: no IP addresses, no cookies.

type Row<T> = T & RowDataPacket;
export type TrackedSite = { code: string; name: string; url: string; host: string; addedId: number | null };

const OWN_HOST = /(^|\.)squaberry\.co\.uk$/;

export function hostOf(url: string | null | undefined): string {
  try {
    return new URL(url ?? '').hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** Every client site we count: portfolio projects with a web address, then the ones added by hand. */
export async function listTrackedSites(): Promise<TrackedSite[]> {
  const [projects] = await db().query<Row<{ slug: string; title: string; site_url: string }>[]>(
    "SELECT slug, title, site_url FROM portfolio_items WHERE slug IS NOT NULL AND site_url IS NOT NULL AND site_url <> '' ORDER BY sort_order, id",
  );
  const [added] = await db().query<Row<{ id: number; code: string; name: string; url: string }>[]>('SELECT id, code, name, url FROM tracked_sites ORDER BY name');
  const sites = new Map<string, TrackedSite>();
  for (const { slug, title, site_url } of projects) sites.set(slug, { code: slug, name: title, url: site_url, host: hostOf(site_url), addedId: null });
  for (const { id, code, name, url } of added) if (!sites.has(code)) sites.set(code, { code, name, url, host: hostOf(url), addedId: id });
  return [...sites.values()];
}

// The list is looked up on every visit, so keep it for a minute.
let siteCache: { at: number; sites: TrackedSite[] } | null = null;
async function cachedSites(): Promise<TrackedSite[]> {
  if (!siteCache || Date.now() - siteCache.at > 60_000) siteCache = { at: Date.now(), sites: await listTrackedSites() };
  return siteCache.sites;
}

/** Works out where a visit came from; null when it's direct, from our own site, or not a real address. */
async function sourceOf(ref: string, referrer: string): Promise<{ kind: 'client' | 'other'; source: string; tagged: boolean } | null> {
  const sites = await cachedSites();
  const code = ref.trim().toLowerCase();
  if (code && sites.some(site => site.code === code)) return { kind: 'client', source: code, tagged: true };
  const host = hostOf(referrer);
  if (!host || OWN_HOST.test(host) || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || /^[\d.]+$/.test(host)) return null;
  const site = sites.find(item => item.host && (host === item.host || host.endsWith(`.${item.host}`)));
  return site ? { kind: 'client', source: site.code, tagged: false } : { kind: 'other', source: host.slice(0, 100), tagged: false };
}

// One count per visitor, per source, per day, so refreshing or clicking again isn't a new visitor. Who
// has been counted is held in memory for the day only and never written down.
const MAX_SOURCES_PER_VISITOR = 5;
let counted = { day: '', sources: new Map<string, Set<string>>() };

export async function recordVisit(input: { ref: string; referrer: string; visitor: string }): Promise<void> {
  const found = await sourceOf(input.ref, input.referrer);
  if (!found) return;
  const day = londonDay();
  if (counted.day !== day) counted = { day, sources: new Map() };
  const seen = counted.sources.get(input.visitor) ?? new Set<string>();
  const key = `${found.kind}:${found.source}`;
  if (seen.has(key) || seen.size >= MAX_SOURCES_PER_VISITOR) return;
  counted.sources.set(input.visitor, seen.add(key));
  await db().execute(
    `INSERT INTO site_visits (day, kind, source, visits, tagged) VALUES (?, ?, ?, 1, ?)
     ON DUPLICATE KEY UPDATE visits = visits + 1, tagged = tagged + VALUES(tagged), last_at = CURRENT_TIMESTAMP`,
    [day, found.kind, found.source, found.tagged ? 1 : 0],
  );
}

export const londonDay = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(date);
const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86400000).toISOString().slice(0, 10);

export type SiteVisits = TrackedSite & { visits: number; tagged: boolean; lastAt: string | null };
export type VisitReport = {
  days: { day: string; visits: number; top: { name: string; visits: number }[] }[];
  total: number;
  previous: number;
  sites: SiteVisits[];
  others: { host: string; visits: number }[];
};

/** Visits over the last `length` days (today included), and the total for the same stretch before it. */
export async function visitReport(length: number): Promise<VisitReport> {
  const today = londonDay();
  const from = addDays(today, 1 - length);
  const [sites, [rows], [ever], [before]] = await Promise.all([
    listTrackedSites(),
    db().execute<Row<{ day: string; kind: 'client' | 'other'; source: string; visits: number }>[]>(
      "SELECT DATE_FORMAT(day, '%Y-%m-%d') AS day, kind, source, visits FROM site_visits WHERE day >= ? ORDER BY visits DESC", [from],
    ),
    db().query<Row<{ source: string; tagged: number; last_at: Date }>[]>("SELECT source, SUM(tagged) AS tagged, MAX(last_at) AS last_at FROM site_visits WHERE kind = 'client' GROUP BY source"),
    db().execute<Row<{ total: number | null }>[]>("SELECT SUM(visits) AS total FROM site_visits WHERE kind = 'client' AND day >= ? AND day < ?", [addDays(from, -length), from]),
  ]);
  // A site taken off the list keeps its past visits in the totals, under its code.
  const names = new Map(sites.map(site => [site.code, site.name]));
  const known = new Map(ever.map(row => [row.source, row]));
  const client = rows.filter(row => row.kind === 'client');
  const sum = (list: { visits: number }[]) => list.reduce((total, row) => total + Number(row.visits), 0);
  const days = Array.from({ length }, (_, index) => {
    const day = addDays(from, index);
    const list = client.filter(row => row.day === day);
    return { day, visits: sum(list), top: list.slice(0, 4).map(row => ({ name: names.get(row.source) ?? row.source, visits: Number(row.visits) })) };
  });
  const others = new Map<string, number>();
  for (const row of rows) if (row.kind === 'other') others.set(row.source, (others.get(row.source) ?? 0) + Number(row.visits));
  return {
    days,
    total: sum(client),
    previous: Number(before[0]?.total ?? 0),
    sites: sites
      .map(site => ({
        ...site,
        visits: sum(client.filter(row => row.source === site.code)),
        tagged: Number(known.get(site.code)?.tagged ?? 0) > 0,
        lastAt: known.get(site.code)?.last_at.toISOString() ?? null,
      }))
      .sort((a, b) => b.visits - a.visits || Number(Boolean(b.lastAt)) - Number(Boolean(a.lastAt))),
    others: [...others].map(([host, visits]) => ({ host, visits })).sort((a, b) => b.visits - a.visits).slice(0, 6),
  };
}

export async function addTrackedSite(name: string, url: string): Promise<'added' | 'taken'> {
  const code = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || hostOf(url).replace(/\./g, '-');
  const host = hostOf(url);
  if ((await listTrackedSites()).some(site => site.code === code || site.host === host)) return 'taken';
  const [result] = await db().execute<ResultSetHeader>('INSERT IGNORE INTO tracked_sites (code, name, url) VALUES (?, ?, ?)', [code, name, url]);
  siteCache = null;
  return result.affectedRows ? 'added' : 'taken';
}

export async function removeTrackedSite(id: number): Promise<void> {
  await db().execute('DELETE FROM tracked_sites WHERE id = ?', [id]);
  siteCache = null;
}
