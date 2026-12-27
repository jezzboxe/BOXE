// Builds the BOXE Gardens site into dist/. No packages needed: run `node build.mjs`.
//
// Each file in pages/ is one page. It starts with a settings block:
//   <!--
//   title: Page title | BOXE Gardens
//   description: One sentence for Google and link previews.
//   image: /images/some-photo-800.webp        (preview image for shares)
//   service: Name of the service                (optional, adds Google service info)
//   nav: work                                   (optional, highlights a top menu item)
//   mbar: /estimate.html                        (phone bottom bar button link, or none)
//   cta: /estimate.html                         (optional, where the header's Get a price button goes)
//   -->
// Then the page's <main>...</main>, then any page-only <script> tags.
// Optional <head-extra>...</head-extra> right after the settings adds lines to <head>.
// A line like <!-- include: how-it-goes --> drops in partials/how-it-goes.html, for blocks shared by several pages.
// The header, menu and footer come from partials/ and site.json, so every page stays in sync.

import { readFileSync, writeFileSync, mkdirSync, readdirSync, cpSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const root = new URL('.', import.meta.url).pathname;
const site = JSON.parse(readFileSync(join(root, 'site.json'), 'utf8'));
const part = (n) => readFileSync(join(root, 'partials', n), 'utf8');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fill = (tpl, vals) => tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => vals[k] ?? '');
// Adds ?v=... to our own styles and scripts. It changes whenever the file does, so browsers never mix a new page with old styles.
const stamps = {};
const stamp = (h) => h.replace(/((?:href|src)=")\/([\w-]+\.(?:css|js))"/g, (all, a, f) => {
  const file = join(root, 'static', f);
  if (!existsSync(file)) return all;
  stamps[f] ??= createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 8);
  return `${a}/${f}?v=${stamps[f]}"`;
});
const ext = (href) => /^https?:/.test(href) ? ' target="_blank" rel="noopener noreferrer"' : '';

const BUSINESS = `<script type="application/ld+json">{"@context":"https://schema.org","@type":"HomeAndConstructionBusiness","@id":"${site.domain}/#business","name":"BOXE Gardens LLC","url":"${site.domain}/","telephone":"+1-${site.phone}","email":"${site.email}","logo":"${site.domain}/images/boxe-logo.webp","sameAs":["https://www.instagram.com/boxegardens","https://maps.google.com/?cid=9821084615136031849"]}</script>`;

export function chrome({ title, description, image = '/images/hero1-800.webp', path = '/', nav = '', service = '', mbar = '/estimate.html', headExtra = '', scripts = '', businessSchema = 'default', cta = '/estimate.html' }) {
  const url = site.domain + (path === '/index.html' ? '/' : path);
  let schema = businessSchema === 'custom' ? '' : BUSINESS;
  if (service) schema = `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Service', name: service, description, url, serviceType: service, provider: { '@id': site.domain + '/#business' }, areaServed: [{ '@type': 'City', name: 'Bloomington, Indiana' }, { '@type': 'AdministrativeArea', name: 'Monroe County, Indiana' }] })}</script>\n` + schema;
  const current = (href) => href === path || (path === '/index.html' && href === '/');
  const head = fill(part('head.html'), { title: esc(title), description: esc(description), url, imageUrl: site.domain + image, schema, headExtra });
  const header = fill(part('header.html'), {
    cta,
    topNav: site.topNav.map((n) => `<a href="${n.href}"${n.key === nav ? ' aria-current="page"' : ''}>${n.label}</a>`).join(''),
    menu: site.menu.map((n) => `<a href="${n.href}"${current(n.href) ? ' aria-current="page"' : ''}>${n.label}</a>`).join(''),
  });
  const footer = fill(part('footer.html'), {
    footerLinks: [...site.menu, ...site.footerExtra].map((n) => `<a href="${n.href}"${ext(n.href)}>${n.label}</a>`).join(''),
    year: String(new Date().getFullYear()),
    mbar: mbar && mbar !== 'none' ? `<div class="mbar"><a class="call" href="tel:+18129550627">Call</a><a class="btn" href="${mbar}">Get a ballpark price</a></div>` : '',
    scripts,
  });
  return { top: stamp(head + header), bottom: stamp(footer) };
}

function parsePage(text) {
  const m = text.match(/^\s*<!--([\s\S]*?)-->/);
  if (!m) throw new Error('missing settings block');
  const fm = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) fm[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  let rest = text.slice(m[0].length).replace(/<!-- include: ([\w-]+) -->/g, (_, n) => part(n + '.html').trim());
  let headExtra = '';
  const he = rest.match(/^\s*<head-extra>([\s\S]*?)<\/head-extra>/);
  if (he) { headExtra = he[1].trim(); rest = rest.slice(he[0].length); }
  const end = rest.lastIndexOf('</main>');
  if (end < 0) throw new Error('missing </main>');
  return { fm, headExtra, main: rest.slice(0, end + 7).trim(), scripts: rest.slice(end + 7).trim() };
}

export function build() {
  const dist = join(root, 'dist');
  if (existsSync(dist)) rmSync(dist, { recursive: true });
  mkdirSync(dist, { recursive: true });
  cpSync(join(root, 'static'), dist, { recursive: true });
  const pages = readdirSync(join(root, 'pages')).filter((f) => f.endsWith('.html'));
  for (const f of pages) {
    const { fm, headExtra, main, scripts } = parsePage(readFileSync(join(root, 'pages', f), 'utf8'));
    const path = '/' + f;
    const { top, bottom } = chrome({ title: fm.title, description: fm.description, image: fm.image, path, nav: fm.nav, service: fm.service, mbar: fm.mbar ?? '/estimate.html', headExtra, scripts, businessSchema: fm.business_schema, cta: fm.cta || '/estimate.html' });
    writeFileSync(join(dist, f), top + main + '\n' + bottom);
  }
  // sitemap.xml for Google: every page except 404, plus the blog index.
  const today = new Date().toISOString().slice(0, 10);
  const urls = pages.filter((f) => f !== '404.html').map((f) => site.domain + (f === 'index.html' ? '/' : '/' + f)).concat(site.domain + '/blog');
  writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  // Blog pages are built on request from the Penny feed; they reuse this same header and footer.
  const blog = chrome({ title: '{{TITLE}}', description: '{{DESCRIPTION}}', path: '/blog', nav: 'blog' });
  mkdirSync(join(root, 'netlify', 'lib'), { recursive: true });
  writeFileSync(join(root, 'netlify', 'lib', 'layout.mjs'), `export const TOP = ${JSON.stringify(blog.top)};\nexport const BOTTOM = ${JSON.stringify(blog.bottom)};\n`);
  console.log(`Built ${pages.length} pages into dist/`);
}

if (import.meta.url === `file://${process.argv[1]}`) build();
