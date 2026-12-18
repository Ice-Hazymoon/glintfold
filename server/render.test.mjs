import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { respond, origin } from "./render.mjs";

const template = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const page = (path, headers = {}, method = "GET") =>
  respond(new Request(origin + path, { headers, method }), template);

test("use an explicit locale first, then the saved language, then weighted preferences", async () => {
  const headers = { "accept-language": "fr,zh-CN;q=0.6,ja-JP;q=0.9,en;q=0" };
  assert.equal(page("/", headers).headers.get("content-language"), "ja");
  headers.cookie = "film_lang=es";
  assert.equal(page("/", headers).headers.get("content-language"), "es");
  assert.equal(page("/zh/", headers).headers.get("content-language"), "zh-CN");
  assert.equal(page("/", { cookie: "film_lang=constructor" }).headers.get("content-language"), "en");
  assert.match(page("/", headers).headers.get("cache-control"), /no-store/);
});

test("render accessible, localized documents with canonical URLs and no untrusted data", async () => {
  for (const language of ["zh", "es", "en", "ja"]) {
    const path = "/" + language + "/";
    const res = page(path + "?q=should_not_be_reflected");
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('<link rel="canonical" href="' + origin + path + '"'));
    assert.equal(html.match(/hreflang=/g).length, 9);
    assert.equal(html.match(/<li>/g).length, 3);
    assert.ok(!html.includes("should_not_be_reflected"));
    const data = JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/)[1]);
    const [website, app] = data["@graph"];
    assert.equal(website.url, origin + "/");
    assert.equal(app.isPartOf["@id"], website["@id"]);
    assert.equal(app.inLanguage, res.headers.get("content-language"));
    assert.equal(app.url, origin + path);
    assert.equal(app.screenshot, origin + "/editor.jpg");
    assert.equal(html.match(/<summary/g).length, 3);
    assert.equal(html.match(/property="og:locale:alternate"/g).length, 3);
    assert.equal(html.match(/<h1\b/g).length, 1);
    assert.equal(html.match(/rel="canonical"/g).length, 1);
    assert.ok(!html.includes('content="/glintfold.jpg"'));
  }
});

test("canonicalize supported URLs only and handle non-navigation methods", async () => {
  assert.equal(page("/zh?x=1").headers.get("location"), origin + "/zh/?x=1");
  assert.equal(page("/ja/index.html").status, 308);
  assert.equal(page("/unknown").status, 404);
  assert.equal(page("/es/", {}, "POST").status, 405);
  assert.equal(await page("/en/", {}, "HEAD").text(), "");
});
