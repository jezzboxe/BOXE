# BOXE Gardens website

The site at boxegardensllc.com, hosted on Netlify. Every push to GitHub rebuilds it automatically.

## How it's organized

| Folder or file | What it holds |
| --- | --- |
| `pages/` | One file per page. Only the page's own content lives here1. |
| `partials/` | The shared head, header and footer used by every page. |
| `site.json` | Phone, email, the top menu, the phone menu and footer links. |
| `static/` | Styles, scripts, images and icons, copied to the site as is. |
| `netlify/functions/` | The estimator's photo upload and request sender, and the blog. |
| `apps-script/Code.gs` | The Google script that files requests in Drive and emails Xander. |
| `build.mjs` | Puts it all together into `dist/`. No packages to install. |

## Add a page

1. Copy any file in `pages/` (for example `property-care.html`) to a new name such as `food-forests.html`.
2. Edit the settings block at the top: `title`, `description`, `image` (a photo in `static/images/` for link previews), and `service` if it's a service page.
3. Replace everything between `<main>` and `</main>` with the new content.
4. To list it in the menus, add a line to `menu` in `site.json`, for example `{"label": "Food forests and gardens", "href": "/food-forests.html"}`. The phone menu and footer update on every page at once.
5. Push. Netlify rebuilds in about a minute. Every push to a branch other than `main` gets its own preview link first.

Preview on your own computer: `node build.mjs`, then open `dist/index.html` (the form and blog only work on Netlify).

## Form backend setup (once)

The estimator posts to `/api/uploadPhoto` and `/api/sendEmail`. These Netlify functions pass the request to a Google Apps Script running as your Google account. That script saves photos and `request.json` into the `BOXE website project photos` Drive folder, in the same format as before, so the estimate pipeline keeps working. It also emails you the request from your own Gmail.

1. Signed in as xander@boxegardensllc.com, go to script.google.com and make a new project named "BOXE website requests".
2. Paste in `apps-script/Code.gs`.
3. Project Settings → Script properties → add `SHARED_SECRET` with a long random value (a password generator works).
4. Run `setupCheck` once and approve the permissions it asks for (Drive and Gmail).
5. Deploy → New deployment → Web app. Execute as: Me. Who has access: Anyone. Copy the web app URL.
6. In Netlify → Site configuration → Environment variables, add:
   - `APPS_SCRIPT_URL`: the web app URL
   - `APPS_SCRIPT_SECRET`: the same value as `SHARED_SECRET`
   - `PENNY_API_KEY`: the blog key from Marblism (optional; without it the blog shows "Posts coming soon")
7. Redeploy the site, then send a test from `/estimate.html?src=test`.

When you change `Code.gs` later, use Deploy → Manage deployments → edit → New version, so the URL stays the same.

## Going live

1. Test everything on the Netlify preview address.
2. In Netlify → Domain management, add `boxegardensllc.com` and `www.boxegardensllc.com`.
3. In GoDaddy DNS, point the domain at Netlify as Netlify shows you (an A record for the bare domain, a CNAME for www).
4. Netlify sets up HTTPS on its own within an hour.
