// Fetches a recipe page someone pasted. The address comes from a person, so it's only ever allowed
// to reach public websites, never this server's own network.
import { FoodError } from './errors.ts';

const MAX_BYTES = 3_000_000;

const privateIp = (ip: string) =>
  /^(0|10|127)\./.test(ip) || /^169\.254\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip) || /^(::|::1|fc|fd|fe80|::ffff:)/i.test(ip);

export function checkUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
  } catch {
    throw new FoodError('bad_request', "That doesn't look like a link.");
  }
  const host = url.hostname.toLowerCase();
  const bad = !/^https?:$/.test(url.protocol) || url.username || url.password || (url.port && !['80', '443'].includes(url.port)) ||
    !host.includes('.') || host.startsWith('[') || /^[\d.]+$/.test(host) || /\.(local|internal|localhost|test|lan|home|arpa)$/.test(host);
  if (bad) throw new FoodError('bad_request', "That link can't be opened. Use a normal web address.");
  return url;
}

async function checkDns(host: string) {
  for (const kind of ['A', 'AAAA'] as const) {
    let ips: string[] = [];
    try {
      ips = await Deno.resolveDns(host, kind);
    } catch {
      continue; // no such record, or lookups aren't available here
    }
    if (ips.some(privateIp)) throw new FoodError('bad_request', "That link can't be opened. Use a normal web address.");
  }
}

async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => {});
  return await new Blob(chunks as BlobPart[]).text();
}

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&rsquo;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');

/** Most recipe sites describe the recipe in a hidden data block; it's shorter and cleaner than the page. */
export function recipeData(html: string): { data: Record<string, unknown> | null; image: string | null } {
  const find = (x: unknown): Record<string, unknown> | null => {
    if (Array.isArray(x)) return x.map(find).find(Boolean) ?? null;
    if (!x || typeof x !== 'object') return null;
    const o = x as Record<string, unknown>;
    if ([o['@type']].flat().includes('Recipe')) return o;
    return find(o['@graph']) ?? find(o.mainEntity);
  };
  let data: Record<string, unknown> | null = null;
  for (const m of html.matchAll(/<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      data = find(JSON.parse(m[1].trim()));
    } catch { /* broken block: try the next one */ }
    if (data) break;
  }
  const first = [data?.image].flat()[0] as string | { url?: string } | undefined;
  const og = /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i.exec(html)?.[1] ?? /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i.exec(html)?.[1];
  const image = (typeof first === 'string' ? first : first?.url) ?? (og ? decode(og) : null);
  return { data, image: image && /^https:\/\//.test(image) ? image : null };
}

export async function fetchRecipePage(raw: string): Promise<{ text: string; image: string | null; url: string; site: string }> {
  let url = checkUrl(raw);
  let res: Response | null = null;
  for (let hop = 0; hop < 5; hop++) {
    await checkDns(url.hostname);
    try {
      res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(12_000), headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 (compatible; RecipeReader/1.0)' } });
    } catch {
      throw new FoodError('unavailable', "That site didn't answer. Take a screenshot of the recipe instead.", 502);
    }
    const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (!next) break;
    await res.body?.cancel().catch(() => {});
    url = checkUrl(new URL(next, url).href);
    res = null;
  }
  if (!res?.ok) throw new FoodError('unavailable', "That site won't let the app read it. Take a screenshot of the recipe instead.", 502);
  const html = await readCapped(res);
  const { data, image } = recipeData(html);
  const text = data
    ? JSON.stringify({ name: data.name, recipeYield: data.recipeYield, totalTime: data.totalTime, nutrition: data.nutrition, recipeIngredient: data.recipeIngredient, recipeInstructions: data.recipeInstructions })
    : decode(html.replace(/<(script|style|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
  return { text: text.slice(0, 40_000), image, url: url.href, site: url.hostname.replace(/^www\./, '') };
}
