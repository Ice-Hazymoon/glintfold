import { UpdateNotice } from "./UpdateNotice";
import { Metrics } from "./Metrics";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDownToLine, Check, Eye, Globe2, Hand, MousePointer2, ScanLine } from "lucide-react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@/toolcraft/ui";
import { lang, languages, t } from "./i18n";
import site from "./site.json";
import css from "./Quick.module.css";

type InstallEvent = Event & { prompt(): Promise<void> };
export function Quick({
  canCompare,
  split,
  onCompare,
}: {
  canCompare: boolean;
  split: boolean;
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
      <UpdateNotice />
      <h1 className={css.accessible}>{site[lang].heading}</h1>
      <Popover>
        <PopoverTrigger aria-label={t("语言")} render={<Button variant="secondary" />}>
          <Globe2 size={15} />
          {lang.toUpperCase()}
        </PopoverTrigger>
        <PopoverContent align="start" className={css.languages}>
          {Object.entries(languages).map(([code, name]) => (
            <a
              key={code}
              lang={code}
              href={"/" + code + "/"}
              hrefLang={code}
              onClick={() => {
                try {
                  document.cookie = "film_lang=" + code + "; Path=/; Max-Age=31536000; SameSite=Lax";
                } catch {
                  /* The link also carries the language. */
                }
              }}
              aria-current={lang === code ? "true" : undefined}
            >
              {name}
              {code === lang && <Check size={15} />}
            </a>
          ))}
          <UpdateNotice settings />
          <Metrics settings />
          {install && (
            <Button
              onClick={() => {
                void install.prompt();
                setInstall(undefined);
              }}
            >
              <ArrowDownToLine size={15} />
              {t("安装应用")}
            </Button>
          )}
        </PopoverContent>
      </Popover>
      <Popover>
        <PopoverTrigger aria-label={t("操作指南")} render={<Button variant="secondary" />}>
          <Hand size={15} className={css.touch} />
          <MousePointer2 size={15} className={css.mouse} />
          <span className={css.hint}>{t(split ? "拖动分界线" : "拖动塑形")}</span>
          <span className={css.short}>{t("操作指南")}</span>
        </PopoverTrigger>
        <PopoverContent align="start" className={css.guide}>
          <b>{t("操作指南")}</b>
          <span>
            <Hand size={15} />
            {t("双指缩放与移动")}
          </span>
          {[
            ["Space", "平移"],
            ["Shift", "抚平"],
            ["Alt / ⌥", "打光"],
            ["B", "按住对比"],
            ["Esc", "取消笔画"],
          ].map(([key, name]) => (
            <span key={key}>
              <kbd>{key}</kbd>
              {t(name)}
            </span>
          ))}
        </PopoverContent>
      </Popover>
      <div className={css.keys} hidden={split}>
        <span>
          <kbd>Shift</kbd>
          {t("抚平")}
        </span>
        <span>
          <kbd>Alt</kbd>
          {t("打光")}
        </span>
        <span>
          <kbd>Space</kbd>
          {t("平移")}
        </span>
      </div>
      <span className={css.pinch}>
        <ScanLine size={15} />
        {t("双指缩放与移动")}
      </span>
      {canCompare && (
        <Button
          variant="secondary"
          className={css.compare}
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
          {t("按住看原图")}
          <kbd>B</kbd>
        </Button>
      )}
    </div>,
    host,
  );
}
