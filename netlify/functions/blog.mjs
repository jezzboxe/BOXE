// /blog and /blog/<slug>: blog pages built from Marblism's Penny posts, inside the site's own header and footer.
import { TOP, BOTTOM } from '../lib/layout.mjs';

const STYLE = `<style>
.blog-wrap{max-width:1080px;margin:auto;padding:36px 24px 68px;color:#2a2618}.blog-intro{max-width:680px;margin-bottom:34px}.kicker{margin:25px 0 0;color:#333f29;font-size:14px;font-weight:600}.blog-wrap h1,.blog-wrap h2,.article h1{font-family:'Archivo Narrow',Arial,sans-serif;font-weight:700}.blog-wrap h1{font-size:clamp(42px,6vw,64px);line-height:1.05;margin:6px 0 12px}.blog-intro>p:last-child{font-size:18px;line-height:1.55;color:#55503f}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}.card{background:#f7f2e4;border:1px solid #cdc2a3;border-radius:6px;overflow:hidden}.card a{display:block;height:100%;color:inherit;text-decoration:none}.card img{display:block;width:100%;height:210px;object-fit:cover}.copy{padding:18px}.copy time{font-size:13px;color:#55503f}.copy h2{font-size:23px;line-height:1.2;margin:9px 0 14px}.copy span{color:#8c6a19;font-size:14px;font-weight:600}.card:hover{box-shadow:0 8px 24px #2a26181a}.empty{padding:28px 0;border-top:1px solid #cdc2a3}.empty h2{font-size:28px;margin:0 0 8px}.empty p{color:#55503f}.empty a{color:#8c6a19}@media(max-width:760px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:520px){.grid{grid-template-columns:1fr}.card img{height:220px}}
.article{max-width:1080px;margin:auto;padding:42px 24px 80px;color:#2a2618}.back{display:inline-block;margin-bottom:26px;color:#8c6a19;font-size:14px;font-weight:600}.article article{max-width:760px;margin:auto}.article header time{font-size:14px;color:#55503f}.article h1{font-size:clamp(38px,6vw,58px);line-height:1.08;margin:10px 0 26px}.body{font-size:18px;line-height:1.6;font-family:'Source Serif 4',Georgia,serif}.body h1,.body h2,.body h3,.body h4{font-family:'Archivo Narrow',Arial,sans-serif;line-height:1.2;margin:1.8em 0 .55em;font-weight:600}.body h2{font-size:1.75em}.body h3{font-size:1.35em}.body p{margin:0 0 1.2em}.body a{color:#8c6a19}.body ul,.body ol{padding-left:1.4em;margin-bottom:1.3em}.body li{margin:.35em 0}.body blockquote{margin:1.5em 0;padding-left:1em;border-left:3px solid #a24f26;color:#55503f}.body img{max-width:100%;height:auto;border-radius:4px}.body hr{border:0;border-top:1px solid #cdc2a3;margin:2em 0}@media(max-width:540px){.body{font-size:17px}}
</style>`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const date = (d) => { try { return new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }); } catch { return ''; } };

function page(title, description, main, status = 200) {
  const top = TOP.replaceAll('{{TITLE}}', esc(title)).replaceAll('{{DESCRIPTION}}', esc(description));
  return new Response(top + STYLE + main + '\n' + BOTTOM, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': status === 200 ? 'public, s-maxage=60, stale-while-revalidate=600' : 'no-store' } });
}

async function penny(slug) {
  const key = process.env.PENNY_API_KEY;
  if (!key) return null;
  const q = slug ? `?slug=${encodeURIComponent(slug)}` : '';
  const res = await fetch(`https://ai.marblism.com/api/penny/blog-posts${q}`, { headers: { 'x-penny-api-key': key } });
  if (!res.ok) throw new Error(`Penny returned ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data?.posts)) throw new Error('Unexpected Penny response');
  return data.posts;
}

export default async (req) => {
  const slug = decodeURIComponent(new URL(req.url).pathname.replace(/^\/blog\/?/, '').replace(/\/$/, ''));
  let posts = null;
  try { posts = await penny(slug); } catch (err) { console.warn('Penny failed:', err.message); }

  if (!slug) {
    const cards = (posts || []).map((p) => `<article class="card"><a href="/blog/${encodeURIComponent(p.slug)}">${p.mediaUrls?.[0] ? `<img src="${esc(p.mediaUrls[0])}" alt="" loading="lazy">` : ''}<div class="copy"><time datetime="${esc(p.dateScheduled)}">${date(p.dateScheduled)}</time><h2>${esc(p.title)}</h2><span>Read article →</span></div></a></article>`).join('');
    const body = cards ? `<section class="grid" aria-label="Published articles">${cards}</section>` : `<section class="empty"><h2>Posts coming soon.</h2><p>Meanwhile, <a href="/work.html">take a look at recent projects</a>.</p></section>`;
    return page('Field Notes | BOXE Gardens', 'Notes from BOXE Gardens on native landscapes, land management, outdoor spaces and building in southern Indiana.',
      `<main class="blog-wrap"><header class="blog-intro"><p class="kicker">From the field</p><h1>Field notes</h1><p>Practical notes from our work around Bloomington and Monroe County, written by the BOXE Gardens crew.</p></header>${body}</main>`);
  }

  const post = posts?.[0];
  if (!post) return page('Page not found | BOXE Gardens', 'This field note is not here.', `<main class="article"><a class="back" href="/blog">← All field notes</a><h1>That post isn't here.</h1></main>`, posts ? 404 : 503);
  return page(`${post.title} | BOXE Gardens`, 'Field notes from BOXE Gardens in Bloomington, Indiana.',
    `<main class="article"><a class="back" href="/blog">← All field notes</a><article><header><time datetime="${esc(post.dateScheduled)}">${date(post.dateScheduled)}</time><h1>${esc(post.title)}</h1></header><div class="body">${post.html || ''}</div></article></main>`);
};

export const config = { path: ['/blog', '/blog/*'] };
