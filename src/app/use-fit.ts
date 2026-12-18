import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  useToolcraftCanvasViewportFrame,
  useToolcraftDispatch,
  useToolcraftSelector,
} from "@/toolcraft/runtime/react";
import { fitSheet } from "./view";

const secondary = ["runtime.setup", "detail", "sculpt", "light", "source", "runtime.image-export"];

export function useFit() {
  const viewport = useToolcraftCanvasViewportFrame();
  const size = useToolcraftSelector((s) => s.canvas.size);
  const collapsed = useToolcraftSelector((s) => s.panels.controls.collapsed ?? false);
  const hidden = useToolcraftSelector((s) => s.panels.controls.hidden);
  const position = useToolcraftSelector((s) => s.panels.controls.offset);
  const dispatch = useToolcraftDispatch();
  const [scale, setScale] = useState(1);
  const initialized = useRef(false);
  const latest = useRef({ zoom: viewport.zoom, offset: viewport.offset });
  latest.current = { zoom: viewport.zoom, offset: viewport.offset };
  const { viewport: screen } = viewport;
  const floating =
    !!screen &&
    (screen.width <= 740 || (screen.width <= 1024 && window.matchMedia("(pointer: coarse)").matches));
  // Only a visible desktop panel changes the fit rectangle. In particular,
  // opening the mobile sheet must preserve the user's zoom and pan.
  const reservedPanel = floating || collapsed || hidden ? null : position;
  const desktopCollapsed = useRef<boolean | null>(null);

  useLayoutEffect(() => {
    if (!screen) return;
    if (floating && desktopCollapsed.current === null) {
      desktopCollapsed.current = collapsed;
      dispatch({ type: "panels.update", panelId: "controls", patch: { collapsed: true } });
    } else if (!floating && desktopCollapsed.current !== null) {
      dispatch({
        type: "panels.update",
        panelId: "controls",
        patch: { collapsed: desktopCollapsed.current },
      });
      desktopCollapsed.current = null;
    }
  }, [floating, screen, collapsed, dispatch]);

  useLayoutEffect(() => {
    if (!floating) return;
    // On phones the header is fixed, so the title doubles as a large tap
    // target for the existing Toolcraft toggle. Keep reset independent.
    function toggle(event: MouseEvent) {
      if (!(event.target instanceof Element) || event.target.closest("button")) return;
      if (event.target.closest('[data-slot="properties-panel-header"]'))
        dispatch({ type: "panels.update", panelId: "controls", patch: { collapsed: !collapsed } });
    }
    document.addEventListener("click", toggle);
    return () => document.removeEventListener("click", toggle);
  }, [floating, collapsed, dispatch]);

  useLayoutEffect(() => {
    if (initialized.current || !screen) return;
    initialized.current = true;
    for (const sectionId of secondary) {
      dispatch({ type: "panels.setSectionCollapsed", sectionId, collapsed: true });
    }
  }, [screen, dispatch]);

  useLayoutEffect(() => {
    if (!screen) return;
    const root = document.getElementById("root")!;
    const panel = document.querySelector<HTMLElement>("[data-toolcraft-controls-panel-shell]");
    const toolbar = document.querySelector<HTMLElement>("[data-toolcraft-inspect-toolbar]");
    const shortcuts = document.querySelector<HTMLElement>("[data-quick]");
    const { width, height } = screen;
    let frame = 0,
      previous = "";
    let anchor = { x: 0, y: 0 };
    let sheetScale = 1;
    function sync(force = false) {
      const bounds = reservedPanel && panel?.getBoundingClientRect();
      const gap = width < 740 || height < 550 ? 10 : 24;
      let left = 0,
        right = width;
      if (bounds) {
        if (bounds.left >= width - bounds.right) right = bounds.left;
        else left = bounds.right;
      }
      const mid = (left + right) / 2;
      root.style.setProperty("--tools-x", mid + "px");
      root.style.setProperty("--quick-x", left + "px");
      const top = shortcuts?.getBoundingClientRect().bottom ?? 44;
      const bottom = toolbar?.getBoundingClientRect().top ?? height - 50;
      const key = [left, right, top, bottom].join("/");
      if (!force && previous === key) return;
      previous = key;
      const area = { x: left, y: top, width: right - left, height: bottom - top };
      const fit = fitSheet({ width, height }, size, area, gap);
      anchor = fit.offset;
      sheetScale = fit.sheetScale;
      root.style.setProperty("--sheet-scale", String(fit.sheetScale));
      setScale(fit.sheetScale);
      const v = latest.current;
      if (v.zoom !== fit.zoom || v.offset.x !== fit.offset.x || v.offset.y !== fit.offset.y)
        dispatch({ type: "canvas.setViewport", zoom: fit.zoom, offset: fit.offset });
    }
    function queue() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => sync());
    }
    // Toolcraft's default center command resets offsets to zero and keeps
    // the old zoom. Use the free rectangle for the existing button instead.
    function center(event: MouseEvent) {
      if (!(event.target instanceof Element) || !toolbar?.contains(event.target)) return;
      const target = event.target.closest("button");
      const percent = toolbar.querySelector("span[data-panel-drag-ignore]");
      const reset = event.type === "dblclick" && percent?.contains(event.target);
      if (!reset && (!target || event.type !== "click")) return;
      const direction =
        target === percent?.previousElementSibling ? -1 : target === percent?.nextElementSibling ? 1 : 0;
      if (!reset && !direction && target !== toolbar.lastElementChild) return;
      event.preventDefault();
      event.stopPropagation();
      if (!reset && !direction) return sync(true);
      const v = latest.current;
      const zoom = Math.max(25, Math.min(400, reset ? 100 / sheetScale : v.zoom + 10));
      const ratio = zoom / v.zoom;
      latest.current = {
        zoom,
        offset: {
          x: anchor.x + (v.offset.x - anchor.x) * ratio,
          y: anchor.y + (v.offset.y - anchor.y) * ratio,
        },
      };
      dispatch({ type: "canvas.setViewport", ...latest.current });
    }
    const observer = new ResizeObserver(queue);
    if (reservedPanel && panel) observer.observe(panel);
    if (toolbar) observer.observe(toolbar);
    if (shortcuts) observer.observe(shortcuts);
    document.addEventListener("click", center, true);
    document.addEventListener("dblclick", center, true);
    sync();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener("click", center, true);
      document.removeEventListener("dblclick", center, true);
    };
  }, [screen, size, reservedPanel, dispatch]);

  useLayoutEffect(() => {
    const percent = document.querySelector<HTMLElement>(
      "[data-toolcraft-inspect-toolbar] span[data-panel-drag-ignore]",
    );
    if (!percent) return;
    if (scale < 1) percent.dataset.displayedZoom = Math.round(viewport.zoom * scale) + "%";
    else delete percent.dataset.displayedZoom;
  }, [scale, viewport.zoom]);

  return useMemo(() => {
    const zoom = viewport.zoom * scale;
    const rect = viewport.worldRect;
    const worldRect =
      !rect || scale === 1
        ? rect
        : {
            x: rect.x / scale,
            y: rect.y / scale,
            width: rect.width / scale,
            height: rect.height / scale,
          };
    return { zoom, worldRect };
  }, [viewport, scale]);
}
