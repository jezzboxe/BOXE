// POST /api/sendEmail: the finished estimator request. Files it in Drive and emails Xander.
import { json, sameOrigin, callAppsScript } from '../lib/shared.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    if (!sameOrigin(req)) return json({ error: 'This form request is not allowed.' }, 403);
    if (Number(req.headers.get('content-length') ?? 0) > 100_000) return json({ error: 'The request is too large. Please reduce the project details and try again.' }, 413);
    const form = await req.json();
    if (!form || typeof form !== 'object' || Array.isArray(form)) return json({ error: 'Please check the project details and try again.' }, 400);
    if (String(form.company_website ?? '').trim()) return json({ success: true }); // spam trap

    const s = (k) => String(form[k] ?? '').trim();
    const name = s('name'), email = s('email'), phone = s('phone'), summary = s('summary');
    const photoLinks = Array.isArray(form.photoLinks) ? form.photoLinks.slice(0, 10).flatMap((p) => {
      if (!p || typeof p !== 'object') return [];
      const id = String(p.id ?? '').trim();
      const link = String(p.webViewLink ?? '').trim();
      try {
        const url = new URL(link);
        const m = url.protocol === 'https:' && url.hostname === 'drive.google.com' ? url.pathname.match(/^\/file\/d\/([^/]+)/) : null;
        if (!m || (id && id !== m[1])) return [];
        return [{ id: m[1], name: String(p.name ?? '').trim().slice(0, 180), caption: String(p.caption ?? '').trim().slice(0, 300), link }];
      } catch { return []; }
    }) : [];

    if (!name || (!email && !phone) || !summary) return json({ error: 'Please check the required contact and project details.' }, 400);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Please check the email address.' }, 400);

    const result = await callAppsScript({ action: 'request', name, email, phone, address: s('address'), projects: s('projects'), summary, ballpark: s('ballpark'), photoLinks });
    if (!result.success) throw new Error('not confirmed');
    return json(result);
  } catch (err) {
    console.warn('Request send failed:', err.message);
    return json({ error: 'Your request could not be sent right now. Please try again or call us at 812-955-0627.' }, 503);
  }
};

export const config = { path: '/api/sendEmail' };
