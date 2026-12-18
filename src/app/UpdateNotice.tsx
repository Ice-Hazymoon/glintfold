import { useState, useSyncExternalStore } from "react";
import { Button } from "@/toolcraft/ui";
import { t } from "./i18n";
import { getUpdate, reloadWithUpdate, subscribeUpdates } from "./updates";
import css from "./Quick.module.css";

export function UpdateNotice({ settings = false }: { settings?: boolean }) {
  const worker = useSyncExternalStore(subscribeUpdates, getUpdate);
  const [deferred, setDeferred] = useState<ServiceWorker>();
  if (!worker || (!settings && deferred === worker)) return null;
  return (
    <div role="status" className={settings ? css.inlineUpdate : css.update}>
      {t("有新版本")}
      <Button variant="secondary" onClick={reloadWithUpdate}>
        {t("刷新更新")}
      </Button>
      {!settings && (
        <Button variant="secondary" onClick={() => setDeferred(worker)}>
          {t("稍后")}
        </Button>
      )}
    </div>
  );
}
