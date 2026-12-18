// A tab editing a photo must never reload because another tab updated.
let pending: ServiceWorker | null = null;
const listeners = new Set<() => void>();
export const getUpdate = () => pending;
export function subscribeUpdates(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function offer(worker: ServiceWorker | null) {
  pending = worker;
  listeners.forEach((listener) => listener());
}

let reloading = false;
export function reloadWithUpdate() {
  if (reloading || !pending) return;
  reloading = true;
  if (pending.state === "installed") {
    pending.postMessage("ACTIVATE");
    // The waiting worker can be replaced by a newer release during this click.
    window.setTimeout(() => location.reload(), 5000);
  } else location.reload();
}

export async function monitorUpdates() {
  const container = navigator.serviceWorker;
  const release = document.documentElement.dataset.release;
  if (!container || !release) return;
  try {
    const registration = await container.register("/sw.js", { updateViaCache: "none" });
    function inspect() {
      (registration.waiting ?? container.controller)?.postMessage("GET_RELEASE");
    }
    container.addEventListener("message", (event) => {
      const worker = event.source;
      if (
        !worker ||
        (worker !== registration.waiting && worker !== container.controller) ||
        event.data?.type !== "RELEASE"
      )
        return;
      if (event.data.release !== release) {
        offer(worker);
      } else {
        // A network navigation may already be running the new editor.
        offer(null);
        if (worker === registration.waiting) worker.postMessage("ACTIVATE");
      }
    });
    container.addEventListener("controllerchange", () => {
      if (reloading) location.reload();
      else inspect();
    });
    function watch() {
      const worker = registration.installing;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed" || worker.state === "redundant") inspect();
      });
      inspect();
    }
    registration.addEventListener("updatefound", watch);
    watch();

    let last = Date.now();
    function check(force = false) {
      if (document.hidden || !navigator.onLine || registration.installing) return;
      if (!force && Date.now() - last < 60_000) return;
      last = Date.now();
      void registration
        .update()
        .then(inspect)
        .catch(() => {
          /* Retry on focus or reconnect. */
        });
    }
    window.addEventListener("online", () => check(true));
    document.addEventListener("visibilitychange", () => check());
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) check(true);
    });
    window.setInterval(() => check(), 15 * 60_000);
  } catch {
    console.warn("Offline installation unavailable");
  }
}
