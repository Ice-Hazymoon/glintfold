import { monitorUpdates } from "./app/updates";
import { lang } from "./app/i18n";
import { localizeShell } from "./app/shell-language";
import site from "./app/site.json";
import layout from "./app/Layout.module.css";
import "./app-bootstrap";

const root = document.getElementById("root")!;
root.classList.add(layout.root);
document.documentElement.lang = site[lang].language;
document.title = site[lang].title;
document.querySelector('meta[name="description"]')?.setAttribute("content", site[lang].description);
const dispose = localizeShell();
if (dispose && import.meta.hot) import.meta.hot.dispose(dispose);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", monitorUpdates, { once: true });
}
