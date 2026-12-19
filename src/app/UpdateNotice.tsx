import { useState, useSyncExternalStore } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/toolcraft/ui";
import { t } from "./i18n";
import { getUpdate, reloadWithUpdate, subscribeUpdates } from "./updates";
import css from "./Quick.module.css";

export function UpdateNotice() {
  const worker = useSyncExternalStore(subscribeUpdates, getUpdate);
  const [deferred, setDeferred] = useState<ServiceWorker>();
  if (!worker) return null;
  if (deferred === worker) {
    return (
      <Button
        variant="ghost"
        size="icon"
        aria-label={t("刷新更新")}
        title={t("刷新更新")}
        onClick={reloadWithUpdate}
      >
        <RefreshCw size={16} />
      </Button>
    );
  }
  return (
    <div role="status" className={css.update}>
      <Button variant="secondary" onClick={reloadWithUpdate}>
        {t("刷新更新")}
      </Button>
      <Button variant="ghost" onClick={() => setDeferred(worker)}>
        {t("稍后")}
      </Button>
    </div>
  );
}
