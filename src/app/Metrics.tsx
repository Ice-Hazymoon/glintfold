import { useSyncExternalStore } from "react";
import { Button } from "@/toolcraft/ui";
import { available, consent, decide, subscribe } from "./analytics";
import { t } from "./i18n";
import css from "./Metrics.module.css";

export function Metrics({ settings = false }: { settings?: boolean }) {
  const choice = useSyncExternalStore(subscribe, consent);
  if (!available || (!settings && choice !== "ask")) return null;
  return (
    <aside className={css.note} aria-label={t("使用统计")}>
      <p>{t("允许 Google Analytics 使用 Cookie 统计访问和工具使用情况？照片和文件名留在本机。")}</p>
      <div>
        <Button
          variant="secondary"
          type="button"
          aria-pressed={choice === "no"}
          onClick={() => decide("no")}
        >
          {t("拒绝")}
        </Button>
        <Button
          variant="secondary"
          type="button"
          aria-pressed={choice === "yes"}
          onClick={() => decide("yes")}
        >
          {t("允许")}
        </Button>
      </div>
    </aside>
  );
}
