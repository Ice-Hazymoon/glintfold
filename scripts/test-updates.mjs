// Exercise the actual built service worker, with two tabs sharing its scope.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { chromium } from "@playwright/test";

const previous = process.argv[2];
const current = (await readFile("dist/index.html", "utf8")).match(/data-release="([^"]+)"/)[1];
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".webp": "image/webp",
};
let upgraded = false;
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname.replace(/\/$/, "/index.html");
  const ext = extname(path);
  try {
    if (!Object.hasOwn(types, ext)) throw Error("Unknown type");
    let data = await readFile((previous && !upgraded ? previous : "dist") + path);
    if (!previous && !upgraded && (path === "/sw.js" || ext === ".html")) {
      data = data.toString().replaceAll(current, "old-release");
    }
    res.writeHead(200, { "content-type": types[ext], "cache-control": "no-cache" }).end(data);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || undefined,
    args: ["--enable-unsafe-swiftshader"],
  });
  const context = await browser.newContext();
  context.setDefaultTimeout(12000);
  const errors = [];
  const version = (p) => p.locator("html").getAttribute("data-release");
  const button = (p, name) => p.getByRole("button", { name, exact: true }).first();
  const open = async () => {
    const p = await context.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto("http://127.0.0.1:" + server.address().port + "/zh/");
    await p.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await p.locator("[data-toolcraft-product-scene] canvas").first().waitFor();
    return p;
  };
  const first = await open();
  const old = await version(first);
  assert.notEqual(old, current);
  const second = await open();
  assert.equal(await version(second), old);
  await button(second, "海鲜").click();
  await second.waitForTimeout(800);
  upgraded = true;
  await second.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update();
  });
  await button(second, "稍后").click();
  assert.equal(await version(second), old);
  // Older builds kept the deferred update action in the language popover.
  if (previous && !(await button(second, "刷新更新").isVisible())) {
    await button(second, "语言").click();
  }
  await button(second, "刷新更新").waitFor();
  await button(second, "刷新更新").click();
  const ready = async (p) => {
    await p.waitForSelector('html[data-release="' + current + '"]');
    await p.locator("[data-toolcraft-product-scene] canvas").first().waitFor();
    await p.waitForLoadState("load");
  };
  await ready(second);
  assert.equal(await version(first), old);
  await button(first, "刷新更新").waitFor();
  assert.equal(await button(second, "海鲜").getAttribute("aria-pressed"), "true");
  await second.waitForTimeout(800);
  await context.setOffline(true);
  await second.reload();
  await ready(second);
  assert.deepEqual(
    await second.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith("glintfold-"))),
    ["glintfold-" + current],
  );
  assert.deepEqual(errors, []);
  console.log(
    "Update passed",
    old,
    "→",
    current,
    "including defer, cross-tab safety, workspace restore and offline reload.",
  );
} finally {
  await browser?.close();
  server.close();
}
