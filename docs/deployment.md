# Running Glintfold

Use Node.js 22.19 or newer. Run `npm ci` at the repository root. The editor runs locally with `npm run dev`. Use `npm run preview:ssr` to test the production build and offline installation on localhost.

## Publish on Cloudflare

1. Set the HTTPS origin in [deployment.json](../src/app/deployment.json). Set the Worker name and custom domain in [wrangler.jsonc](../wrangler.jsonc) to your own values.
2. To enable the GA4 tracking, copy [.env.example](../.env.example) to `.env.production.local` and set the public measurement ID. Leave it empty for a build without analytics. Never put secrets in Vite environment variables.
3. Sign in with `npx wrangler login` and run `npm run deploy`. The build writes both the static assets and the HTML template used by the Worker.
4. Check `/robots.txt` and submit `/sitemap.xml` to your Search Console property.

The Worker renders the localized heading, instructions, links and search metadata at request time. The root path uses a saved language or the request language. Explicit paths `/en/`, `/zh/`, `/ja/` and `/es/` take priority. React mounts the editor in the browser. WebGL renders and exports on the device.

## Offline updates

Serve `/sw.js` from a stable path with revalidation enabled. Only fingerprinted assets receive immutable caching. Each build stamps the documents and worker with the same content hash. A new cache must finish installing before the editor offers a reload. HTML uses the network first with a cached language fallback. The offline shell includes the four language routes. Sample images are cached on demand.

Open tabs check for updates on reconnect, when returning to the foreground and every 15 minutes while visible. A user can defer a reload and apply it from the language menu later. Updating one tab never forces the other tabs to reload.

## Usage metrics

Google Analytics runs by default only on the configured production origin. Visitors can disable it in the language menu. Existing opt-outs are respected. The app records a page view, selected presets, sample or device source, first use of each brush and comparison mode, randomization, completed export renders and supported installation events. A completed render does not confirm a file was saved. See [analytics.ts](../src/app/analytics.ts) for the event schema.

## Checks

```sh
npm test
npx playwright install chromium --only-shell
npm run verify
npm run test:updates
```

The update test uses two local tabs. To exercise two real builds, save an older production directory, build the new version, then run `node scripts/test-updates.mjs /path/to/older/dist`. Run `npm run format` to format the application and delivery code.
