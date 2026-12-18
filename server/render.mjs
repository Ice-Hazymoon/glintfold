// Shared with the static fallback build. Only supported locales and trusted
// product copy enter the document. Request headers never become markup.
import site from "../src/app/site.json" with { type: "json" };
import deployment from "../src/app/deployment.json" with { type: "json" };

export const origin = new URL(deployment.origin).origin;
export const routes = ["/", ...Object.keys(site).map((lang) => "/" + lang + "/")];
const localized = routes.slice(1);
const escape = (s) => s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

function chooseLanguage(request) {
  const cookie = request.headers.get("cookie")?.match(/(?:^|;\s*)film_lang=(\w+)(?:;|$)/)?.[1];
  if (cookie && Object.hasOwn(site, cookie)) return cookie;
  const langs = (request.headers.get("accept-language") || "")
    .slice(0, 512)
    .split(",")
    .map((part) => {
      const [tag, weight = "1"] = part
        .trim()
        .toLowerCase()
        .split(/;\s*q=/);
      return { code: tag.split("-")[0], weight: Number(weight) };
    });
  return (
    langs
      .filter((x) => x.weight > 0 && x.weight <= 1 && Object.hasOwn(site, x.code))
      .sort((a, b) => b.weight - a.weight)[0]?.code ?? "en"
  );
}

export function renderPage(template, lang, base = origin) {
  const meta = site[lang];
  const url = base + "/" + lang + "/";
  const image = base + "/glintfold.jpg";
  const alternate = routes
    .map((path) => {
      const code = path === "/" ? "x-default" : site[path.split("/")[1]].language;
      return '<link rel="alternate" hreflang="' + code + '" href="' + base + path + '" />';
    })
    .join("\n    ");
  const website = {
    "@type": "WebSite",
    "@id": base + "/#website",
    name: "Glintfold",
    url: base + "/",
    inLanguage: Object.values(site).map((item) => item.language),
  };
  const application = {
    "@type": "WebApplication",
    "@id": url + "#app",
    name: "Glintfold",
    isPartOf: { "@id": website["@id"] },
    applicationCategory: "MultimediaApplication",
    applicationSubCategory: meta.heading,
    isAccessibleForFree: true,
    screenshot: base + "/editor.jpg",
    featureList: meta.steps,
    operatingSystem: "Any",
    browserRequirements: "WebGL 2",
    description: meta.description,
    inLanguage: meta.language,
    url,
    image,
    offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
  };
  const data = { "@context": "https://schema.org", "@graph": [website, application] };
  const metadata = [
    '<link rel="canonical" href="' + url + '" />',
    alternate,
    '<meta property="og:locale" content="' + meta.region + '" />',
    ...Object.values(site)
      .filter((other) => other !== meta)
      .map((other) => '<meta property="og:locale:alternate" content="' + other.region + '" />'),
    '<meta property="og:url" content="' + url + '" />',
    '<meta name="twitter:image:alt" content="' + escape(meta.imageAlt) + '" />',
    ...["title", "description"].flatMap((key) => [
      '<meta property="og:' + key + '" content="' + escape(meta[key]) + '" />',
      '<meta name="twitter:' + key + '" content="' + escape(meta[key]) + '" />',
    ]),
    '<script type="application/ld+json">' +
      JSON.stringify(data).replaceAll("<", "\\u003c") +
      "</script>",
  ].join("\n    ");
  const links = localized
    .map((path) => {
      const entry = site[path.split("/")[1]];
      return (
        '<a href="' +
        path +
        '" lang="' +
        entry.language +
        '" hreflang="' +
        entry.language +
        '">' +
        entry.label +
        "</a>"
      );
    })
    .join(" ");
  return template
    .replace(
      'property="og:image:alt" content="Glintfold"',
      'property="og:image:alt" content="' + escape(meta.imageAlt) + '"',
    )
    .replace('lang="en"', 'lang="' + meta.language + '"')
    .replace(/<title>.*?<\/title>/, "<title>" + escape(meta.title) + "</title>")
    .replace(
      /name="description" content="[^"]+"/,
      'name="description" content="' + escape(meta.description) + '"',
    )
    .replaceAll('content="/glintfold.jpg"', 'content="' + image + '"')
    .replace("</head>", metadata + "\n  </head>")
    .replace(/(<h1[^>]*>).*?<\/h1>/, "$1" + escape(meta.heading) + "</h1>")
    .replace(/(<p data-summary[^>]*>).*?<\/p>/, "$1" + escape(meta.description) + "</p>")
    .replace(
      /(<ol[^>]*>)[\s\S]*?<\/ol>/,
      "$1" + meta.steps.map((step) => "<li>" + escape(step) + "</li>").join("") + "</ol>",
    )
    .replace(
      /(<section data-guide[^>]*>).*?<\/section>/,
      '$1<h2 class="font-medium">' +
        escape(meta.guide) +
        "</h2>" +
        meta.faq
          .map(
            ([q, a]) =>
              '<details><summary class="cursor-pointer">' +
              escape(q) +
              '</summary><p class="py-2">' +
              escape(a) +
              "</p></details>",
          )
          .join("") +
        "</section>",
    )
    .replace(/(<nav[^>]*>).*?<\/nav>/, "$1" + links + "</nav>")
    .replace(/<noscript>.*?<\/noscript>/, "<noscript>" + escape(meta.noscript) + "</noscript>");
}

export function respond(request, template) {
  const { pathname, search } = new URL(request.url);
  const head = request.method === "HEAD";
  if (!head && request.method !== "GET")
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  const path = pathname.replace(/\/index\.html$/, "/").replace(/\/?$/, "/");
  if (!routes.includes(path))
    return new Response(head ? null : "Not found", {
      status: 404,
      headers: { "X-Robots-Tag": "noindex" },
    });
  if (path !== pathname) return Response.redirect(origin + path + search, 308);
  const auto = path === "/";
  const lang = auto ? chooseLanguage(request) : path.split("/")[1];
  const headers = new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Content-Language": site[lang].language,
    "Cache-Control": auto ? "private, no-store" : "public, max-age=0, must-revalidate",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy": "base-uri 'self'; object-src 'none'; frame-ancestors 'self'",
  });
  if (auto) headers.set("Vary", "Accept-Language, Cookie");
  const body = head
    ? null
    : renderPage(template, lang).replace("<html ", '<html data-ssr-language="' + lang + '" ');
  return new Response(body, { headers });
}
