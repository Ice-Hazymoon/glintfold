import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { renderPage, origin, routes } from "../server/render.mjs";

const template = await readFile("dist/index.html", "utf8");
await mkdir("build", { recursive: true });

// Keep deployable static fallback pages in dist, but route all production
// HTML to the Worker so request-time language selection is never bypassed.
await writeFile("dist/.assetsignore", "/index.html\n/*/index.html\n/assets/model-import.worker*\n");
await writeFile("dist/robots.txt", "User-agent: *\nAllow: /\nSitemap: " + origin + "/sitemap.xml\n");
await copyFile("docs/editor.jpg", "dist/editor.jpg");
const entries = routes
  .slice(1)
  .map((path) => "<url><loc>" + origin + path + "</loc></url>")
  .join("\n");
await writeFile(
  "dist/sitemap.xml",
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    entries +
    "</urlset>",
);
for (const name of ["LICENSE.md", "NOTICE.md"]) await writeFile("dist/" + name, await readFile(name));

const manifest = JSON.parse(await readFile("dist/.vite/manifest.json", "utf8"));
const files = new Set([
  ...routes,
  "/manifest.webmanifest",
  ...(await readdir("dist/icons")).map((f) => "/icons/" + f),
]);
function collect(key) {
  const chunk = manifest[key];
  if (files.has("/" + chunk.file)) return;
  files.add("/" + chunk.file);
  for (const asset of [...(chunk.css ?? []), ...(chunk.assets ?? [])]) {
    // Toolcraft also ships a 3D model importer that this shader never uses.
    if (
      !asset.includes("model-import.worker") &&
      (!asset.endsWith(".woff2") || asset.includes("inter-latin"))
    )
      files.add("/" + asset);
  }
  for (const dependency of chunk.imports ?? []) collect(dependency);
}
collect("index.html");
for (const f of await readdir("dist/assets"))
  if (f.startsWith("inter-latin") && f.endsWith(".woff2")) files.add("/assets/" + f);
const source = await readFile("scripts/worker.js", "utf8");
const hash = createHash("sha256")
  .update(source)
  .update(template)
  .update(await readFile("server/render.mjs"))
  .update(await readFile("server/worker.mjs"));
for (const path of [...files, ...(await readdir("dist/samples")).map((f) => "/samples/" + f)]) {
  hash
    .update(path)
    .update(
      path.endsWith("/")
        ? renderPage(template, path.split("/")[1] || "en")
        : await readFile("dist" + path),
    );
}
const release = hash.digest("hex").slice(0, 16);
const stamp = (html) => html.replace("<html ", '<html data-release="' + release + '" ');
await writeFile("build/glintfold.html", stamp(template));
for (const path of routes) {
  await mkdir("dist" + path, { recursive: true });
  await writeFile("dist" + path + "index.html", stamp(renderPage(template, path.split("/")[1] || "en")));
}
await writeFile(
  "dist/sw.js",
  source
    .replace("__VERSION__", JSON.stringify(release))
    .replace("__SHELL__", JSON.stringify([...files])),
);
await rm("dist/.vite/manifest.json");
