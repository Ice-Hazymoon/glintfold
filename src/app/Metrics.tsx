import { useSyncExternalStore } from "react";
import { Button } from "@/toolcraft/ui";
import { available, consent, decide, subscribe } from "./analytics";
import { t } from "./i18n";
import css from "./Metrics.module.css";

export function Metrics() {
  const choice = useSyncExternalStore(subscribe, consent);
  if (!available) return null;
  return (
    <aside className={css.note} aria-label={t("使用统计")}>
      <p>{t("使用统计")}</p>
      <div>
        <Button
          variant="secondary"
          type="button"
          aria-pressed={choice === "no"}
          onClick={() => decide("no")}
        >
          {t("停用统计")}
        </Button>
        <Button
          variant="secondary"
          type="button"
          aria-pressed={choice === "yes"}
          onClick={() => decide("yes")}
        >
          {t("启用统计")}
        </Button>
      </div>
    </aside>
  );
}
