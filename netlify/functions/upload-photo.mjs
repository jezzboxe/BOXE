// POST /api/uploadPhoto: one photo from the estimator, saved to the Drive photo folder.
import { json, sameOrigin, callAppsScript } from '../lib/shared.mjs';

const MAX_FILE_BYTES = 1_500_000;
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']);
const safeFilename = (v) => ((v.split(/[\\/]/).pop() || '').replace(/[\u0000-\u001f\u007f]/g, '').trim() || 'project-photo').slice(0, 180);

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    if (!sameOrigin(req)) return json({ error: 'This photo upload is not allowed.' }, 403);
    const len = Number(req.headers.get('content-length') ?? 0);
    if (len > MAX_FILE_BYTES + 100_000) return json({ error: 'That photo is too large. Please choose a smaller image.' }, 413);
    const data = await req.formData();
    const upload = data.get('file');
    if (!upload || typeof upload === 'string' || upload.size === 0) return json({ error: 'Choose an image to upload.' }, 400);
    if (upload.size > MAX_FILE_BYTES) return json({ error: 'That photo is too large. Please choose a smaller image.' }, 413);
    if (!imageTypes.has(upload.type)) return json({ error: 'Please upload a JPEG, PNG, WebP, GIF, or HEIC photo.' }, 400);
    const buf = Buffer.from(await upload.arrayBuffer());
    const result = await callAppsScript({
      action: 'upload',
      name: safeFilename(upload.name || ''),
      mimeType: upload.type,
      caption: String(data.get('caption') ?? '').trim().slice(0, 300),
      data: buf.toString('base64'),
    });
    if (!result.success || !result.photo?.id) throw new Error('upload not confirmed');
    return json({ success: true, photo: result.photo });
  } catch (err) {
    console.warn('Photo upload failed:', err.message);
    const msg = err.message === 'not configured' ? 'Photo storage is not configured. Please try again later.' : 'We could not upload the photo right now. Please try again.';
    return json({ error: msg }, 503);
  }
};

export const config = { path: '/api/uploadPhoto' };
