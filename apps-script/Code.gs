/**
 * BOXE Gardens website request handler (Google Apps Script).
 *
 * Replaces Marblism's server routes. The website's Netlify functions call this
 * web app, which runs as Xander's Google account and:
 *   - saves each uploaded photo into the website project photos folder
 *   - makes one subfolder per request ("Name, Address, Project"), moves the photos in,
 *     writes request.json (same format the estimate pipeline already reads)
 *   - emails the request to Xander from his own Gmail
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

  return archive
    ? { success: true, photoCount: photos.length, archived: true, folder: archive.folder, requestFile: archive.manifest }
    : { success: true, photoCount: photos.length, archived: false, archiveError: archiveError };
}

/** Run this once from the editor to grant permissions and check the folder is reachable. */
function setupCheck() {
  const folder = DriveApp.getFolderById(BASE_FOLDER_ID);
  console.log('Photo folder OK: ' + folder.getName());
  console.log('Secret set: ' + Boolean(PropertiesService.getScriptProperties().getProperty('SHARED_SECRET')));
}
