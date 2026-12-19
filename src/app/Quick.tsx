import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDownToLine, Check, Eye, Globe2 } from "lucide-react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@/toolcraft/ui";
import { lang, languages, rememberLanguage, t } from "./i18n";
import { pouchDemo } from "./app-identity";
import { UpdateNotice } from "./UpdateNotice";
import site from "./site.json";
import css from "./Quick.module.css";

type InstallEvent = Event & { prompt(): Promise<void> };
export function Quick({
  canCompare,
  onCompare,
}: {
  canCompare: boolean;
  onCompare: (value: boolean) => void;
}) {
  const [install, setInstall] = useState<InstallEvent>();
  useEffect(() => {
    const ready = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallEvent);
    };
    const done = () => setInstall(undefined);
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  const host =
    document.querySelector('[data-slot="toolcraft-runtime-app"]') ?? document.getElementById("root")!;
  return createPortal(
    <div data-quick="" className={css.quick}>
      <h1 className={css.accessible}>{site[lang].heading}</h1>
      <Popover>
        <PopoverTrigger
          aria-label={t("语言")}
          title={t("语言")}
          render={<Button variant="ghost" size="icon" />}
        >
          <Globe2 size={16} />
        </PopoverTrigger>
        <PopoverContent align="start" className={css.languages}>
          {Object.entries(languages).map(([code, name]) => (
            <a
              key={code}
              lang={code}
              href={"/" + code + "/" + (pouchDemo ? "?demo=pouch" : "")}
              hrefLang={code}
              onClick={() => rememberLanguage(code)}
              aria-current={lang === code ? "page" : undefined}
            >
              {name}
              {code === lang && <Check size={15} />}
            </a>
          ))}
        </PopoverContent>
      </Popover>
      {canCompare && (
        <Button
          variant="ghost"
          size="icon"
          className={css.compare}
          title={t("按住看原图") + " (B)"}
          aria-label={t("按住看原图")}
          aria-keyshortcuts="B"
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            if (e.button || !e.isPrimary) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            onCompare(true);
          }}
          onPointerUp={() => onCompare(false)}
          onLostPointerCapture={() => onCompare(false)}
          onPointerCancel={() => onCompare(false)}
          onBlur={() => onCompare(false)}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              onCompare(true);
            }
          }}
          onKeyUp={(e) => {
            if (e.key === " " || e.key === "Enter") onCompare(false);
          }}
        >
          <Eye size={16} />
        </Button>
      )}
      {install && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("安装应用")}
          title={t("安装应用")}
          onClick={() => {
            void install.prompt();
            setInstall(undefined);
          }}
        >
          <ArrowDownToLine size={16} />
        </Button>
      )}
      <UpdateNotice />
    </div>,
    host,
  );
}
