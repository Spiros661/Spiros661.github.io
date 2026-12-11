/**
 * Live Codeforces profile numbers from the public API, cached in the browser
 * for a few hours so repeat visits are instant and the API isn't hammered.
 */
export interface CfInfo {
  rating: number | null;
  maxRating: number | null;
  rank: string | null;
  maxRank: string | null;
}

const TTL = 6 * 60 * 60 * 1000;
const key = (handle: string) => `cf-info:${handle.toLowerCase()}`;

function cached(handle: string): { at: number; info: CfInfo } | null {
  try {
    const raw = localStorage.getItem(key(handle));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function fetchCodeforces(handle: string): Promise<CfInfo> {
  const c = cached(handle);
  if (c && Date.now() - c.at < TTL) return c.info;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch(`https://codeforces.com/api/user.info?handles=${encodeURIComponent(handle)}`, { signal: ctl.signal });
    clearTimeout(timer);
    const body = await res.json();
    if (body.status !== 'OK' || !body.result?.[0]) throw new Error(body.comment ?? 'Codeforces API error');
    const u = body.result[0];
    const info: CfInfo = {
      rating: u.rating ?? null,
      maxRating: u.maxRating ?? null,
      rank: u.rank ?? null,
      maxRank: u.maxRank ?? null,
    };
    try {
      localStorage.setItem(key(handle), JSON.stringify({ at: Date.now(), info }));
    } catch {
      /* ignore */
    }
    return info;
  } catch (e) {
    // API down: fall back to the last snapshot, however old.
    if (c) return c.info;
    throw e;
  }
}
