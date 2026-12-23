// /blog and /blog/<slug>: blog pages built from Marblism's Penny posts, inside the site's own header and footer.
import { TOP, BOTTOM } from '../lib/layout.mjs';
import { pennyPosts } from '../lib/shared.mjs';

const SITE = 'https://boxegardensllc.com';

const STYLE = `<style>
.blog-wrap{max-width:1080px;margin:auto;padding:36px 24px 68px;color:#2a2618}.blog-intro{max-width:680px;margin-bottom:34px}.kicker{margin:25px 0 0;color:#333f29;font-size:14px;font-weight:600}.blog-wrap h1,.blog-wrap h2,.article h1{font-family:'Archivo Narrow',Arial,sans-serif;font-weight:700}.blog-wrap h1{font-size:clamp(42px,6vw,64px);line-height:1.05;margin:6px 0 12px}.blog-intro>p:last-child{font-size:18px;line-height:1.55;color:#55503f}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}.card{background:#f7f2e4;border:1px solid #cdc2a3;border-radius:6px;overflow:hidden}.card a{display:block;height:100%;color:inherit;text-decoration:none}.card img{display:block;width:100%;height:210px;object-fit:cover}.copy{padding:18px}.copy time{font-size:13px;color:#55503f}.copy h2{font-size:23px;line-height:1.2;margin:9px 0 14px}.copy span{color:#8c6a19;font-size:14px;font-weight:600}.card:hover{box-shadow:0 8px 24px #2a26181a}.empty{padding:28px 0;border-top:1px solid #cdc2a3}.empty h2{font-size:28px;margin:0 0 8px}.empty p{color:#55503f}.empty a{color:#8c6a19}@media(max-width:760px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:520px){.grid{grid-template-columns:1fr}.card img{height:220px}}
.article{max-width:1080px;margin:auto;padding:42px 24px 80px;color:#2a2618}.back{display:inline-block;margin-bottom:26px;color:#8c6a19;font-size:14px;font-weight:600}.article article{max-width:760px;margin:auto}.article header time{font-size:14px;color:#55503f}.article h1{font-size:clamp(38px,6vw,58px);line-height:1.08;margin:10px 0 26px}.body{font-size:18px;line-height:1.6;font-family:'Source Serif 4',Georgia,serif}.body h1,.body h2,.body h3,.body h4{font-family:'Archivo Narrow',Arial,sans-serif;line-height:1.2;margin:1.8em 0 .55em;font-weight:600}.body h2{font-size:1.75em}.body h3{font-size:1.35em}.body p{margin:0 0 1.2em}.body a{color:#8c6a19}.body ul,.body ol{padding-left:1.4em;margin-bottom:1.3em}.body li{margin:.35em 0}.body blockquote{margin:1.5em 0;padding-left:1em;border-left:3px solid #a24f26;color:#55503f}.body img{max-width:100%;height:auto;border-radius:4px}.body hr{border:0;border-top:1px solid #cdc2a3;margin:2em 0}@media(max-width:540px){.body{font-size:17px}}
.after{margin-top:44px;border-top:2px solid #1F241C;padding-top:22px}.after h2{font-family:'Archivo Narrow',Arial,sans-serif;font-size:30px;margin:0 0 8px}.after p{margin:0 0 16px}.after ul{list-style:none;padding:0;margin:20px 0 0}.after li{padding:10px 0;border-top:1px dashed #B9B6A6}
</style>`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const date = (d) => { try { return new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }); } catch { return ''; } };

const plain = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&(?:#39|rsquo|#8217|#x27);/g, '\u2019').replace(/&(?:quot|ldquo|rdquo);/g, '"').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').replace(/ ([.,;:!?])/g, '$1').trim();

// A one or two sentence summary for Google, taken from the start of the post.
export function summary(html) {
  const first = [...String(html ?? '').matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => plain(m[1])).find((t) => t.length > 60) || '';
  if (first.length <= 158) return first;
  const cut = first.slice(0, 158), stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '));
  return stop > 80 ? cut.slice(0, stop + 1) : cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:]$/, '') + '\u2026';
}

// The post repeats its own title as a heading. The page already shows it, so drop that one and step any others down.
export const body = (html) => String(html ?? '').replace(/<h1[^>]*>[\s\S]*?<\/h1>/i, '').replace(/<(\/?)h1\b/gi, '<$1h2');

const NEXT = [
  [/rain|creek|drain|water/i, ['/where-water-goes.html', 'See where rain runs in your own yard'], ['/water-and-stone.html', 'Rain gardens, dry creeks and stonework']],
  [/honeysuckle|invasive|woods/i, ['/land-and-trails.html', 'Clearing, trails and land work'], ['/native-plantings.html', 'What to plant once it\u2019s gone']],
  [/./, ['/native-plantings.html', 'Native plantings and lawn conversions'], ['/shade-garden-job.html', 'One job, start to finish: a shade garden']],
];
const after = (title) => {
  const links = NEXT.find(([re]) => re.test(title)).slice(1);
  return `<aside class="after"><h2>Thinking about your own yard?</h2><p>Outline it on an aerial photo and see a rough price as you go.</p><a class="btn" href="/estimate.html?draw=1">Draw my yard</a><ul>${links.map(([h, t]) => `<li><a href="${h}">${t}</a></li>`).join('')}</ul></aside>`;
};

function page({ title, description, main, status = 200, path = '/blog', image = '', schema = null }) {
  // Each post needs its own address in the canonical tag, or Google files them all as copies of /blog.
  let top = TOP.replaceAll(`${SITE}/blog"`, `${SITE}${path}"`).replaceAll('{{TITLE}}', () => esc(title)).replaceAll('{{DESCRIPTION}}', () => esc(description));
  if (image) top = top.replace(/(<meta property="og:image" content=")[^"]*/, (_, a) => a + esc(image));
  if (schema) top = top.replace('</head>', () => `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>\n</head>`);
  return new Response(top + STYLE + main + '\n' + BOTTOM, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': status === 200 ? 'public, s-maxage=60, stale-while-revalidate=600' : 'no-store' } });
}

function sitemap(posts) {
  const day = (d) => { try { return new Date(d).toISOString().slice(0, 10); } catch { return ''; } };
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${(posts || []).map((p) => `  <url><loc>${SITE}/blog/${encodeURIComponent(p.slug)}</loc>${day(p.updatedAt || p.dateScheduled) ? `<lastmod>${day(p.updatedAt || p.dateScheduled)}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`,
    { status: posts ? 200 : 503, headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': posts ? 'public, s-maxage=600' : 'no-store' } });
}

export default async (req) => {
  if (new URL(req.url).pathname === '/blog-sitemap.xml') {
    let all = null;
    try { all = await pennyPosts(); } catch (err) { console.warn('Penny failed:', err.message); }
    return sitemap(all);
  }
  const slug = decodeURIComponent(new URL(req.url).pathname.replace(/^\/blog\/?/, '').replace(/\/$/, ''));
  let posts = null;
  try { posts = await pennyPosts(slug); } catch (err) { console.warn('Penny failed:', err.message); }

  if (!slug) {
    const cards = (posts || []).map((p) => `<article class="card"><a href="/blog/${encodeURIComponent(p.slug)}">${p.mediaUrls?.[0] ? `<img src="${esc(p.mediaUrls[0])}" alt="" loading="lazy">` : ''}<div class="copy"><time datetime="${esc(p.dateScheduled)}">${date(p.dateScheduled)}</time><h2>${esc(p.title)}</h2><span>Read article →</span></div></a></article>`).join('');
    const body_ = cards ? `<section class="grid" aria-label="Published articles">${cards}</section>` : `<section class="empty"><h2>Posts coming soon.</h2><p>Meanwhile, <a href="/work.html">take a look at recent projects</a>.</p></section>`;
    return page({ title: 'Field Notes | BOXE Gardens', description: 'Notes from BOXE Gardens on native landscapes, land management, outdoor spaces and building in southern Indiana.',
      main: `<main class="blog-wrap"><header class="blog-intro"><p class="kicker">From the field</p><h1>Field notes</h1><p>Practical notes from our work around Bloomington and Monroe County, written by the BOXE Gardens crew.</p></header>${body_}</main>` });
  }

  const post = posts?.[0];
  if (!post) return page({ title: 'Page not found | BOXE Gardens', description: 'This field note is not here.', status: posts ? 404 : 503,
    main: `<main class="article"><a class="back" href="/blog">← All field notes</a><h1>That post isn't here.</h1></main>` });
  const path = `/blog/${encodeURIComponent(post.slug)}`, image = post.mediaUrls?.[0] || '', description = summary(post.html) || 'Field notes from BOXE Gardens in Bloomington, Indiana.';
  return page({ title: `${post.title} | BOXE Gardens`, description, path, image,
    schema: { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title, description, datePublished: post.dateScheduled, dateModified: post.updatedAt || post.dateScheduled, ...(image ? { image } : {}), mainEntityOfPage: SITE + path, author: { '@id': `${SITE}/#business` }, publisher: { '@id': `${SITE}/#business` } },
    main: `<main class="article"><a class="back" href="/blog">← All field notes</a><article><header><time datetime="${esc(post.dateScheduled)}">${date(post.dateScheduled)}</time><h1>${esc(post.title)}</h1></header><div class="body">${body(post.html)}</div>${after(post.title)}</article></main>` });
};

export const config = { path: ['/blog', '/blog/*', '/blog-sitemap.xml'] };
