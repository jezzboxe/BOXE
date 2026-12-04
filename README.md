# BOXE Gardens website

The original uploaded BOXE Gardens static site is preserved in `public/` with its supplied copy, CSS, estimate tool, and project photos. Astro adds the Penny blog routes and a small server-side proxy for the published-post list used by the original site's Blog navigation.

## Netlify

Build command: `npm run build`. Publish directory: `dist`. This repo uses the Astro Netlify adapter for the `/blog` routes. Configure the `PENNY_API_KEY` environment variable in Netlify so the blog can fetch Penny's published posts.
