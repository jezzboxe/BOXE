# Notes for Claude: BOXE Gardens website

The live site for BOXE Gardens LLC (boxegardensllc.com), owned by Xander. See README.md for how the site is built and how to add a page.

## Workflow
- Work on the `site-rebuild` branch. It is Netlify's production branch: every push goes live in about a minute.
- Commit as yourself. The repo is public so Netlify's free plan builds commits from any author. Never rewrite history or force push.
- Run `node build.mjs` before pushing and open the changed pages in a local browser (Playwright) at desktop and phone widths.
- Never commit secrets. Keys live in Netlify (APPS_SCRIPT_URL, APPS_SCRIPT_SECRET, PENNY_API_KEY) and in the Apps Script's script properties.

## Pending
- Netlify build credits ran out for December 2026. Unpublished changes wait on the `january-update` branch: commit there with `[skip netlify]` in every message, and merge into `site-rebuild` in January to publish them as one deploy.
- Phone testing: the `phone-test` branch is a built copy of `january-update` for GitHub Pages, with relative links, noindex, and `/api/` calls faked so no bid is ever sent. It is not merged anywhere. Delete the branch and turn Pages off once the January update is live.

## How the site works
- Pages: `pages/*.html` (settings block + `<main>`), shared header/footer in `partials/`, menus in `site.json`.
- Estimate form: `static/estimator.js`. It posts to `/api/uploadPhoto` and `/api/sendEmail` (Netlify functions), which call the Google Apps Script in `apps-script/Code.gs`. That script files each request in the Drive folder "BOXE website project photos" as a subfolder with `request.json`; Xander's estimate pipeline reads that format, so don't change it.
- Draw my yard: `static/yard-map.js` and `yard-map.css`, opened from the form's Details step and loaded only on the first tap (Leaflet is self-hosted in `static/vendor/`). It uses the state's free aerial photos and address points, no keys. The photo server returns a solid black picture about one time in four, so the script checks and asks again. The drawing goes to Drive as `yard-drawing.jpg`; areas and corner points ([lat, lng]) go in the request text as `Yard drawing:` and `Yard drawing points:`. Garden cards: `GARDENS` in yard-map.js (photos in `static/images/plans/`); prices come from `RATE`, `MEADOW` and `BED` in estimator.js, shared with the form. Meadows on open field or pasture use `FIELD` ($2,500 to $7,500 an acre) instead of the lawn price. Food gardens pick a package from `FOOD` by drawn size. Planted beds step down in price past 100 and 500 sq ft (wider plant spacing, wood chips for walking) and can add a chip path. The rain garden card is a drawing until there is a photo. The dashed lot outline comes from the state's parcel service (outline only, never ask for owner fields) and always carries the "approximate, not a survey" note; `Lot size:` and `Lot line points:` go in the request text. A sunny bed over `MEADOW_OVER` (2,000 sq ft) gets a seeded meadow suggestion with its price; shade gardens don't, since meadows need sun. One planted area over `HAND_MAX` (half an acre) shows "Let's talk" instead of a price. Every measurable job can be drawn: `TOOL_TYPE` and `TOOL_PICK` in estimator.js link the map's tools to form jobs, `CHOICES` in yard-map.js holds the fence, trail, deck, etc. options, and `LINE`/`jobPrice()` in estimator.js price them for both the form and the map. `static/yard-ground.js` reads the state's 2016-2020 bare-ground lidar (feet, fast, sometimes has holes so it asks again) for contour lines, trail grades and slope notes; trail footage on hillsides of 20% or more uses the hand-built price. The crew's version goes in the request text as `Ground (state lidar):`. `BoxeGround.water()` traces runoff and low spots for "Show water" (`/estimate.html?draw=water`, linked from the home and Water pages) and `advise()` picks a rain garden and dry creek spot. It only sees bare ground, so keep the note about gutters, drains and pipes. Links like `/estimate.html?draw=trail` (or fence, creek, any tool name) open the map ready for that job. After sending, `BoxeYard.plan()` draws a one-page yard plan (JPG) in the browser for the customer to save; a copy is filed in Drive as `yard-plan.jpg`. `/estimate.html?draw=1` opens the map first; the home and Native Plantings buttons use it.
- Blog: `/blog` is built by a Netlify function from Marblism's Penny feed.
- Coop drawings: `static/images/coops/*.svg`, from the coop mockup canvas.

## Writing and design
- No em dashes. Plain, short copy. Xander dislikes text that sounds AI-written.
- Dark mode lives in `static/dark.css` (loaded only for devices set to dark). New colors, especially inline ones, need a dark override there. Check new pages with Playwright `color_scheme="dark"` too.
- Keep the existing "field notebook" look (cream grid paper, Archivo Narrow headings, IBM Plex Mono labels, rust buttons). No gradients, emoji or generic stock looks.
- Prices on service pages are general ranges; note that site conditions can add cost.
