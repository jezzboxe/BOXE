// GET /api/penny/posts: list of blog posts from Marblism's Penny, for the home page and menu.
import { json, pennyPosts } from '../lib/shared.mjs';

export default async () => {
  try {
    const posts = await pennyPosts();
    if (!posts) return json({ error: 'Blog feed not configured.' }, 503, { 'Cache-Control': 'no-store' });
    return json({ posts }, 200, { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=600' });
  } catch (err) {
    console.warn('Penny feed failed:', err.message);
    return json({ error: 'The blog feed is temporarily unavailable.' }, 503, { 'Cache-Control': 'no-store', 'Retry-After': '60' });
  }
};

export const config = { path: '/api/penny/posts' };
