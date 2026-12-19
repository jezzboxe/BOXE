// GET /api/penny/posts: list of blog posts from Marblism's Penny, for the home page and menu.
import { json } from '../lib/shared.mjs';

export default async () => {
  const key = process.env.PENNY_API_KEY;
  if (!key) return json({ error: 'Blog feed not configured.' }, 503, { 'Cache-Control': 'no-store' });
  try {
    const res = await fetch('https://ai.marblism.com/api/penny/blog-posts', { headers: { 'x-penny-api-key': key } });
    if (!res.ok) throw new Error(`Penny returned ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data?.posts)) throw new Error('Unexpected Penny response');
    return json({ posts: data.posts }, 200, { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=600' });
  } catch (err) {
    console.warn('Penny feed failed:', err.message);
    return json({ error: 'The blog feed is temporarily unavailable.' }, 503, { 'Cache-Control': 'no-store', 'Retry-After': '60' });
  }
};

export const config = { path: '/api/penny/posts' };
