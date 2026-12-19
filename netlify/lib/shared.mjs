// Helpers shared by the site's Netlify functions.

export function json(obj, status = 200, headers = {}) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

// Only accept form posts from the site itself (same check Marblism's routes used).
export function sameOrigin(req) {
  const origin = req.headers.get('origin');
  return Boolean(origin) && origin === new URL(req.url).origin;
}

// Calls the Google Apps Script web app that saves to Drive and sends the email.
export async function callAppsScript(payload) {
  const url = process.env.APPS_SCRIPT_URL;
  const secret = process.env.APPS_SCRIPT_SECRET;
  if (!url || !secret) throw new Error('not configured');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, secret }),
    redirect: 'follow',
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(`Apps Script returned ${res.status}: ${text.slice(0, 200)}`); }
  if (data.error) throw new Error(`Apps Script: ${data.error}`);
  return data;
}
