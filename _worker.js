// A read-only adapter for one public publication. Works on Pages and Workers.
const FEED = new URL('https://jeff452026.substack.com/feed');
const API = '/api/stories';
const COVER = '/api/covers/';
const SLUG = /^[a-z0-9][a-z0-9_-]{0,199}$/i;
const HEADERS = {
  'X-Frame-Options':'DENY', 'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; sandbox",
  'Referrer-Policy':'no-referrer', 'Cross-Origin-Resource-Policy':'same-origin',
  'Cross-Origin-Opener-Policy':'same-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Strict-Transport-Security':'max-age=15552000'
};
function reply(status, body = null, type = 'text/plain; charset=utf-8', extra = {}) {
  return new Response(body,{status,headers:{...HEADERS,'Content-Type':type,
    'Cache-Control':status === 200 ? 'public, max-age=900' : 'no-store',...extra}});
}

// Only these two upstream URL shapes can be read, and only from the configured feed.
function coverURL(value) {
  if (!value || value.length > 2048) return '';
  try {
    const u = new URL(value);
    if (u.username || u.password || u.search || u.hash) return '';
    if (u.origin === 'https://substackcdn.com' && u.pathname.startsWith('/image/')) return u.href;
    if (u.origin === 'https://substack-post-media.s3.amazonaws.com' &&
        /^\/public\/images\/[\w.-]+\.(?:jpg|jpeg|webp|png)$/i.test(u.pathname)) return u.href;
  } catch {}
  return '';
}

async function retrieve(url, accept, limit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4800);
  try {
    // Start a new request. Never copy the visitor's headers, URL parameters or cookies.
    const response = await fetch(url, {
      headers:{Accept:accept,'User-Agent':'JeffreyAligulaSite/1.1 (public RSS reader)'},
      signal:controller.signal, redirect:'error', credentials:'omit', referrerPolicy:'no-referrer'
    });
    if (response.status !== 200 || !response.body || Number(response.headers.get('content-length')) > limit) {
      await response.body?.cancel();
      throw Error('Upstream unavailable');
    }
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw Error('Limit reached'); }
      chunks.push(value);
    }
    const data = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { data.set(chunk,offset); offset += chunk.length; }
    return {data, type:(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()};
  } finally { clearTimeout(timeout); }
}

const ENTITIES = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',rsquo:'’',lsquo:'‘',ldquo:'“',rdquo:'”',mdash:'—',ndash:'–',hellip:'…'};
function text(value) {
  return value.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{1,10});/gi,(all,code) => {
    if (code[0] !== '#') return Object.hasOwn(ENTITIES,code) ? ENTITIES[code] : all;
    const n = Number('0' + code.slice(1));
    return n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  }).replace(/<[^<>]{0,2048}>/g,' ').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim();
}

// Read just the limited RSS fields we display. Keep CDATA out of the markup
// search and drop article bodies. Unknown structures fall back to archive links.
export function parseFeed(xml) {
  if (!/<rss[\s>]/i.test(xml.slice(0,2048)) || !/<channel[\s>]/i.test(xml) ||
      !xml.includes('</rss>') || /<!(?:DOCTYPE|ENTITY)/i.test(xml)) throw Error('Invalid feed');
  const chunks = [];
  let start = 0, parts = 0;
  for (;;) {
    const i = xml.indexOf('<![CDATA[',start);
    if (i < 0) { chunks.push(xml.slice(start)); break; }
    const j = xml.indexOf(']]>',i+9);
    if (j < 0 || ++parts > 1500) throw Error('Invalid CDATA');
    chunks.push(xml.slice(start,i),xml.slice(i+9,Math.min(i+9+4096,j)).replaceAll('<','&lt;').replaceAll('>','&gt;'));
    start = j+3;
  }
  const clean = chunks.join('');
  const output = new Map();
  let cursor = 0;
  for (let count = 0; count < 30; count++) {
    const open = clean.indexOf('<item>',cursor);
    if (open < 0) break;
    const end = clean.indexOf('</item>',open+6);
    if (end < 0) break;
    cursor = end + 7;
    const item = clean.slice(open+6,Math.min(end,open+65536));
    function field(tag) {
      const i = item.indexOf('<'+tag+'>');
      if (i < 0) return '';
      const from = i + tag.length + 2;
      const j = item.indexOf('</'+tag+'>',from);
      return j < 0 ? '' : text(item.slice(from,Math.min(from+4096,j)));
    }
    let article;
    try { article = new URL(field('link')); } catch { continue; }
    if (article.origin !== FEED.origin || article.username || article.password) continue;
    const slug = article.pathname.match(/^\/p\/([^/]+)\/?$/)?.[1];
    if (!slug || !SLUG.test(slug) || output.has(slug)) continue;
    const title = field('title').slice(0,240);
    const date = new Date(field('pubDate'));
    if (!title || !Number.isFinite(date.getTime())) continue;
    const intro = field('description') || field('content:encoded');
    const excerpt = intro.length <= 166 ? intro : intro.slice(0,164).replace(/\s+\S*$/,'') + '…';
    let cover = '';
    for (const match of item.matchAll(/<(?:enclosure|media:content|media:thumbnail)\s[^<>]{0,3000}>/gi)) {
      if (/\btype\s*=\s*["'](?:video|audio)/i.test(match[0])) continue;
      const src = match[0].match(/\surl\s*=\s*["']([^"']{1,2048})["']/i)?.[1];
      cover = coverURL(src?.replaceAll('&amp;','&'));
      if (cover) break;
    }
    output.set(slug,{slug,title,date:date.toISOString(),excerpt,cover});
  }
  return [...output.values()].sort((a,b)=> b.date.localeCompare(a.date)).slice(0,3);
}

function remember(cache, key, response, ctx) {
  if (cache && ctx?.waitUntil) ctx.waitUntil(cache.put(key,response).catch(()=>{}));
}
async function recent(origin, ctx) {
  const cache = globalThis.caches?.default;
  const key = new Request(origin + API + '?internal=v11');
  try {
    const hit = await cache?.match(key);
    if (hit) return await hit.json();
  } catch {}
  let result = null;
  try {
    const {data} = await retrieve(FEED.href,'application/rss+xml, application/xml, text/xml',6*1024*1024);
    result = parseFeed(new TextDecoder('utf-8',{fatal:true}).decode(data));
  } catch {}
  remember(cache,key,Response.json(result,{headers:{'Cache-Control':'public, max-age=' + (result ? 900 : 120)}}),ctx);
  return result;
}

function isRaster(data,type) {
  const starts = (...bytes) => bytes.every((v,i) => data[i] === v);
  if (data.length < 16) return false;
  if (type === 'image/jpeg') return starts(255,216,255);
  if (type === 'image/png') return starts(137,80,78,71,13,10,26,10);
  if (type === 'image/webp') return starts(82,73,70,70) && data[8] === 87 && data[9] === 69 && data[10] === 66 && data[11] === 80;
  return false;
}
async function getCover(origin, post, ctx) {
  if (!post?.cover || coverURL(post.cover) !== post.cover) return reply(404);
  const cache = globalThis.caches?.default;
  const key = new Request(origin + COVER + post.slug);
  try { const hit = await cache?.match(key); if (hit) return hit; } catch {}
  try {
    const {data,type} = await retrieve(post.cover,'image/webp, image/jpeg, image/png',2500000);
    if (isRaster(data,type)) {
      const image = reply(200,data,type);
      if (cache && ctx?.waitUntil) remember(cache,key,image.clone(),ctx);
      return image;
    }
  } catch {}
  const missing = reply(404,null,'text/plain',{'Cache-Control':'public, max-age=120'});
  remember(cache,key,missing.clone(),ctx);
  return missing;
}

export default {
  async fetch(request,env,ctx) {
    const {origin,pathname,search} = new URL(request.url);
    if (pathname !== API && !pathname.startsWith(COVER)) return env.ASSETS.fetch(request);
    if (!['GET','HEAD'].includes(request.method)) return reply(405,null,'text/plain',{Allow:'GET, HEAD'});
    const site = request.headers.get('Sec-Fetch-Site');
    if (site && site !== 'same-origin' && site !== 'none') return reply(403);
    const slug = pathname.slice(COVER.length);
    if (search || (pathname !== API && !SLUG.test(slug))) return reply(404);
    const posts = await recent(origin,ctx);
    let out;
    if (pathname === API) {
      out = posts ? reply(200,JSON.stringify(posts.map(p=>({...p,cover:!!p.cover}))), 'application/json; charset=utf-8') : reply(204);
    } else {
      out = await getCover(origin, posts?.find(p=>p.slug === slug), ctx);
    }
    return request.method === 'HEAD' ? new Response(null,{status:out.status,headers:out.headers}) : out;
  }
};
