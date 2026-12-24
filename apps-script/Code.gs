/**
 * BOXE Gardens website request handler (Google Apps Script).
 *
 * Replaces Marblism's server routes. The website's Netlify functions call this
 * web app, which runs as Xander's Google account and:
 *   - saves each uploaded photo into the website project photos folder
 *   - makes one subfolder per request ("Name, Address, Project"), moves the photos in,
 *     writes request.json (same format the estimate pipeline already reads)
 *   - emails the request to Xander from his own Gmail
 *   - emails the customer a short thank-you with their price range and yard plan
 *
 * Setup (once): see README.md, "Form backend setup".
 * Script property SHARED_SECRET must match the APPS_SCRIPT_SECRET setting in Netlify.
 */

const BASE_FOLDER_ID = '10sAmqxGwCdGwCLiuvKoYeHo7hwL1ZsOI'; // "BOXE website project photos"
const DESTINATION = 'xander@boxegardensllc.com';

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const secret = PropertiesService.getScriptProperties().getProperty('SHARED_SECRET');
    if (!secret || body.secret !== secret) return out_({ error: 'forbidden' });
    if (body.action === 'upload') return out_(uploadPhoto_(body));
    if (body.action === 'request') return out_(handleRequest_(body));
    return out_({ error: 'unknown action' });
  } catch (err) {
    console.warn('BOXE request handler error: ' + (err && err.message ? err.message : err));
    return out_({ error: String(err && err.message ? err.message : err) });
  }
}

function doGet() {
  return out_({ ok: true, service: 'BOXE Gardens request handler' });
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function uploadPhoto_(b) {
  const blob = Utilities.newBlob(Utilities.base64Decode(b.data), b.mimeType, b.name || 'project-photo');
  const file = DriveApp.getFolderById(BASE_FOLDER_ID).createFile(blob);
  if (b.caption) file.setDescription(String(b.caption).slice(0, 300));
  return { success: true, photo: { id: file.getId(), name: file.getName(), webViewLink: 'https://drive.google.com/file/d/' + file.getId() + '/view?usp=drivesdk' } };
}

function folderNamePart_(v) {
  return String(v || '').replace(/[\\/\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

function ballparkShownToCustomer_(summary) {
  const rows = [];
  let project = '';
  String(summary || '').split(/\r?\n/).forEach(function (line) {
    const heading = line.match(/^== (.+) ==$/);
    if (heading) { project = heading[1]; return; }
    if (!project || line.indexOf('Ballpark: ') !== 0) return;
    const range = line.match(/^Ballpark: \$(\d[\d,]*) to \$(\d[\d,]*)$/);
    if (range) rows.push(project + ': $' + Number(range[1].replace(/,/g, '')).toLocaleString('en-US') + ' to $' + Number(range[2].replace(/,/g, '')).toLocaleString('en-US'));
    project = '';
  });
  return rows.length ? rows.join('\n') : null;
}

function inBoxeFolder_(file, requestFolderId) {
  const parents = file.getParents();
  while (parents.hasNext()) {
    const p = parents.next();
    if (p.getId() === BASE_FOLDER_ID || p.getId() === requestFolderId) return true;
    const gp = p.getParents();
    while (gp.hasNext()) if (gp.next().getId() === BASE_FOLDER_ID) return true;
  }
  return false;
}

function archive_(r) {
  const base = DriveApp.getFolderById(BASE_FOLDER_ID);
  const title = [r.name, r.address, r.projects].map(folderNamePart_).filter(String).join(', ').slice(0, 220) || 'Project request';
  // The same request sent twice reuses its folder.
  const existing = base.getFoldersByName(title);
  const folder = existing.hasNext() ? existing.next() : base.createFolder(title);

  (r.photoLinks || []).forEach(function (photo) {
    try {
      const file = DriveApp.getFileById(photo.id);
      if (!inBoxeFolder_(file, folder.getId())) throw new Error('photo is outside the BOXE photo folder');
      file.moveTo(folder);
    } catch (err) {
      console.warn('Could not move a project photo: ' + err.message);
    }
  });

  const record = {
    schemaVersion: 1,
    submittedAt: new Date().toISOString(),
    source: 'BOXE Gardens estimate request',
    contact: { name: r.name, email: r.email || '', phone: r.phone || '' },
    address: r.address,
    projects: r.projects,
    fullRequestDetails: r.summary,
    ballparkShownToCustomer: ballparkShownToCustomer_(r.summary),
    photos: (r.photoLinks || []).map(function (p) { return { id: p.id, name: p.name, caption: p.caption, url: p.link }; }),
  };
  // Replace any earlier request.json so the estimator always reads the latest version.
  const old = folder.getFilesByName('request.json');
  while (old.hasNext()) old.next().setTrashed(true);
  const manifest = folder.createFile('request.json', JSON.stringify(record, null, 2), 'application/json');
  return {
    folder: { id: folder.getId(), name: title, link: folder.getUrl() },
    manifest: { id: manifest.getId(), name: 'request.json', link: manifest.getUrl() },
  };
}

function escapeHtml_(v) {
  return String(v || '').replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
}

function handleRequest_(r) {
  let archive = null, archiveError = '';
  try { archive = archive_(r); } catch (err) { archiveError = err.message; console.warn('Archive failed: ' + archiveError); }

  const h3 = '<h3 style="font:600 17px Arial,sans-serif;color:#2a2618;margin:20px 0 8px">';
  const photos = r.photoLinks || [];
  const html = [
    '<div style="font:15px Arial,sans-serif;color:#2a2618">',
    '<h2 style="font:600 22px Arial,sans-serif;color:#2a2618;margin:0 0 16px">New BOXE Gardens project request</h2>',
    '<p style="margin:0 0 14px"><strong>Name:</strong> ' + escapeHtml_(r.name) + '<br><strong>Email:</strong> ' + escapeHtml_(r.email || 'Not provided') + '<br><strong>Phone:</strong> ' + escapeHtml_(r.phone || 'Not provided') + '<br><strong>Address:</strong> ' + escapeHtml_(r.address || 'Not provided') + '<br><strong>Projects:</strong> ' + escapeHtml_(r.projects || 'Not provided') + '</p>',
    h3 + 'Project details</h3><p style="white-space:pre-wrap;line-height:1.55;margin:0">' + escapeHtml_(r.summary) + '</p>',
    r.ballpark ? h3 + 'Ballpark shown to customer</h3><p style="white-space:pre-wrap;line-height:1.55;margin:0">' + escapeHtml_(r.ballpark) + '</p>' : '',
    archive
      ? h3 + 'Estimate folder</h3><p><a href="' + escapeHtml_(archive.folder.link) + '">Open ' + escapeHtml_(archive.folder.name) + '</a> · <a href="' + escapeHtml_(archive.manifest.link) + '">request.json</a></p>'
      : h3 + 'Estimate folder</h3><p>The request folder and request.json could not be created for this submission (' + escapeHtml_(archiveError) + '). The photos are still in the project photo folder in Drive.</p>',
    photos.length ? h3 + 'Project photos</h3><ul style="line-height:1.7;padding-left:22px">' + photos.map(function (p) { return '<li><a href="' + escapeHtml_(p.link) + '">' + escapeHtml_(p.name || 'View project photo') + '</a>' + (p.caption ? ': ' + escapeHtml_(p.caption) : '') + '</li>'; }).join('') + '</ul>' : '',
    '</div>',
  ].join('\n');

  const opts = { htmlBody: html, name: 'BOXE Gardens website' };
  if (r.email) opts.replyTo = r.email;
  GmailApp.sendEmail(DESTINATION, 'New BOXE Gardens project request from ' + r.name, 'New project request from ' + r.name + '. Open in an HTML email view for details.', opts);

  // The customer's copy comes last, and a problem with it never fails the request.
  let customerCopy = false;
  try { customerCopy = customerCopy_(r, archive ? archive.folder.id : ''); } catch (err) { console.warn('Customer copy failed: ' + err.message); }

  return archive
    ? { success: true, customerCopy: customerCopy, photoCount: photos.length, archived: true, folder: archive.folder, requestFile: archive.manifest }
    : { success: true, customerCopy: customerCopy, photoCount: photos.length, archived: false, archiveError: archiveError };
}

// Anyone can type into a web form, so keep links and odd characters out of mail we send to strangers.
function plainText_(v, max) {
  return String(v || '').replace(/(https?:|www\.)\S*/gi, ' ').replace(/[^\p{L}\p{N} ,&'\u2019()#$:.\/-]/gu, ' ').replace(/\.(?=\S)/g, ' ').replace(/\/\/+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 80);
}

// At most 3 copies a day to one address and 40 a day in all, in case someone plays with the form.
function copyAllowed_(email) {
  const props = PropertiesService.getScriptProperties();
  const today = Utilities.formatDate(new Date(), 'America/Indiana/Indianapolis', 'yyyy-MM-dd');
  let log = {};
  try { log = JSON.parse(props.getProperty('COPY_LOG') || '{}'); } catch (err) { log = {}; }
  if (log.day !== today) log = { day: today, all: 0, to: {} };
  const key = email.toLowerCase();
  if (log.all >= 40 || (log.to[key] || 0) >= 3) return false;
  log.all++; log.to[key] = (log.to[key] || 0) + 1;
  props.setProperty('COPY_LOG', JSON.stringify(log));
  return true;
}

// The file id comes from the web, so only ever attach the plan picture uploaded minutes ago with this same request.
// Without this check, a forged request could have any file in Drive mailed out.
function isThisRequestsPlan_(file, folderId) {
  if (!folderId || file.getName() !== 'yard-plan.jpg' || file.getMimeType() !== 'image/jpeg') return false;
  if (Date.now() - file.getDateCreated().getTime() > 60 * 60 * 1000) return false;
  const parents = file.getParents();
  while (parents.hasNext()) if (parents.next().getId() === folderId) return true;
  return false;
}

/** Thank-you to the customer. Skipped when the crew enters a job themselves ("Owner-Client Name"). */
function customerCopy_(r, folderId) {
  if (!r.email || /^owner\s*-/i.test(r.name || '') || !copyAllowed_(r.email)) return false;
  const first = plainText_(String(r.name || '').trim().split(/\s+/)[0], 30);
  const priced = {};
  String(ballparkShownToCustomer_(r.summary) || '').split('\n').forEach(function (row) {
    const m = row.match(/^(.*): (\$[\d,]+ to \$[\d,]+)$/);
    if (m) priced[plainText_(m[1])] = m[2].replace(/^(\$[\d,]+) to \1$/, 'About $1');
  });
  const jobs = [];
  String(r.summary || '').split(/\r?\n/).forEach(function (line) {
    const m = line.match(/^== (.+) ==$/);
    if (m && jobs.length < 12) jobs.push(plainText_(m[1]));
  });
  if (!jobs.length && r.projects) jobs.push(plainText_(r.projects, 160));
  const rows = jobs.map(function (j) { return [j, priced[j] || 'We\u2019ll price this with you']; });
  const anyPrice = rows.some(function (x) { return x[1].indexOf('$') >= 0; });

  let plan = null;
  (r.photoLinks || []).forEach(function (p) {
    if (plan || p.name !== 'yard-plan.jpg') return;
    try {
      const file = DriveApp.getFileById(p.id);
      if (isThisRequestsPlan_(file, folderId)) plan = file.getBlob().setName('BOXE yard plan.jpg');
    } catch (err) { console.warn('No yard plan to attach: ' + err.message); }
  });

  const hello = 'Hi' + (first ? ' ' + first : '') + ',';
  const thanks = 'Thanks for telling us about your project' + (r.address ? ' at ' + plainText_(r.address, 100) : '') + '. We\u2019ll look it over, usually within two business days, and get back to you with questions or a time to come see it.';
  const range = 'These are rough ranges, not a quote. Slopes, soil and access can change them. Your written estimate comes after we\u2019ve had a good look.';
  const more = 'Want to add something or send more photos? Just reply to this email, or call or text 812-955-0627.';
  const pStyle = '<p style="margin:0 0 16px;line-height:1.55">';
  const html = '<div style="font:16px Georgia,serif;color:#1F241C;max-width:560px">' +
    pStyle + escapeHtml_(hello) + '</p>' + pStyle + escapeHtml_(thanks) + '</p>' +
    (rows.length ? '<p style="margin:0 0 6px;font-weight:bold">What you asked about</p><table style="border-collapse:collapse;width:100%;margin:0 0 16px">' + rows.map(function (x) {
      return '<tr><td style="padding:8px 12px 8px 0;border-top:1px solid #B9B6A6">' + escapeHtml_(x[0]) + '</td><td style="padding:8px 0;border-top:1px solid #B9B6A6;text-align:right">' + escapeHtml_(x[1]) + '</td></tr>';
    }).join('') + '</table>' : '') +
    (anyPrice ? pStyle + escapeHtml_(range) + '</p>' : '') +
    (plan ? pStyle + 'Your yard plan is below and attached, so you can print it or pass it around.</p><p style="margin:0 0 16px"><img src="cid:plan" alt="Your yard plan" style="width:100%;max-width:560px;height:auto;border:1px solid #B9B6A6"></p>' : '') +
    pStyle + escapeHtml_(more) + '</p>' +
    '<p style="margin:0;line-height:1.55">Owen, Xander and Eaamon<br>BOXE Gardens<br><a href="https://boxegardensllc.com" style="color:#C2491B">boxegardensllc.com</a></p></div>';
  const text = [hello, thanks, rows.length ? 'What you asked about:\n' + rows.map(function (x) { return x[0] + ': ' + x[1]; }).join('\n') : '', anyPrice ? range : '', plan ? 'Your yard plan is attached.' : '', more, 'Owen, Xander and Eaamon\nBOXE Gardens\nboxegardensllc.com'].filter(String).join('\n\n');

  const opts = { htmlBody: html, name: 'BOXE Gardens', replyTo: DESTINATION };
  if (plan) { opts.inlineImages = { plan: plan }; opts.attachments = [plan]; }
  GmailApp.sendEmail(r.email, 'We got your request', text, opts);
  return true;
}

/** Run this once from the editor to grant permissions and check the folder is reachable. */
function setupCheck() {
  const folder = DriveApp.getFolderById(BASE_FOLDER_ID);
  console.log('Photo folder OK: ' + folder.getName());
  console.log('Secret set: ' + Boolean(PropertiesService.getScriptProperties().getProperty('SHARED_SECRET')));
}
