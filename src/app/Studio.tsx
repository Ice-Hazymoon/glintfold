import { track } from "./analytics";
import { Quick } from "./Quick";
import { t } from "./i18n";
import { previewWindow } from "./view";
import { useFit } from "./use-fit";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import {
  useToolcraftDispatch,
  useToolcraftMediaPresentationUrls,
  useToolcraftProductSceneFrame,
  useToolcraftSelector,
  useToolcraftViewportInteractionActive,
} from "@/toolcraft/runtime/react";
import { brushModes, defaults, extendStroke, getArt, readPulls, splitPercent, type Pull } from "./film";
import { makeRenderer, type Renderer } from "./renderer";
import styles from "./Studio.module.css";

type CanvasEvent = PointerEvent<HTMLCanvasElement>;
function point(e: CanvasEvent): [number, number] {
  const rect = e.currentTarget.parentElement!.getBoundingClientRect();
  return [(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height];
}

export function Studio({ connect }: { connect: (renderer: Renderer | null) => void }) {
  const dispatch = useToolcraftDispatch();
  const { zoom, worldRect } = useFit();
  const frame = useToolcraftProductSceneFrame();
  const values = useToolcraftSelector((s) => s.values);
  const assets = useToolcraftSelector((s) => s.mediaAssets);
  const urls = useToolcraftMediaPresentationUrls(assets);

  const overview = useRef(false);
  const moving = useToolcraftViewportInteractionActive();
  const canvas = useRef<HTMLCanvasElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const engine = useRef<Renderer | null>(null);
  const [error, setError] = useState("");
  const [network, setNetwork] = useState(0);
  const [version, setVersion] = useState(0);
  const active = useRef<{ pointer: number; stroke: Pull } | null>(null);
  const light = useRef<number | null>(null);
  const indicator = useRef<HTMLDivElement>(null);
  const divider = useRef<HTMLDivElement>(null);
  const splitAt = useRef<number | null>(null);
  const split = values["preview.mode"] === "split";
  const cut = splitPercent(values["preview.split"]);
  const compare = useRef(false);
  const pressed = useRef(false);
  const draft = useRef(false);
  const pace = useRef({ time: 0, quality: 1, slow: 0, fast: 0 });
  const refresh = useRef<() => void>(() => {});
  const raf = useRef<number>(0);
  const render = useCallback(() => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      refresh.current();
    });
  }, []);

  useEffect(() => {
    const target = canvas.current!;
    let renderer: Renderer;
    try {
      renderer = makeRenderer(target);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      return;
    }
    engine.current = renderer;
    connect(renderer);
    function lost(e: Event) {
      e.preventDefault();
      setError(t("正在恢复图形上下文…"));
    }
    function restored() {
      setVersion((v) => v + 1);
    }
    function keyDown(e: KeyboardEvent) {
      if (
        e.code === "Escape" &&
        (active.current || light.current !== null || splitAt.current !== null)
      ) {
        cancel();
        render();
      }
      if (
        e.code !== "KeyB" ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target instanceof HTMLElement && e.target.closest("input,textarea,[contenteditable]"))
      )
        return;
      showOriginal(true);
    }
    function release(e?: KeyboardEvent | Event) {
      if (e instanceof KeyboardEvent && e.code !== "KeyB") return;
      if (compare.current) {
        compare.current = false;
        render();
      }
    }
    function begin(e: globalThis.PointerEvent) {
      if (e.isPrimary) pressed.current = true;
    }
    function finish() {
      pressed.current = false;
      if (draft.current) render();
    }
    function retry() {
      setNetwork((n) => n + 1);
    }
    window.addEventListener("online", retry);
    window.addEventListener("pointerdown", begin, true);
    window.addEventListener("pointerup", finish, true);
    window.addEventListener("pointercancel", finish, true);
    window.addEventListener("blur", finish);
    target.addEventListener("webglcontextlost", lost);
    target.addEventListener("webglcontextrestored", restored);
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", release);
    window.addEventListener("blur", release);
    return () => {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", release);
      window.removeEventListener("blur", release);
      window.removeEventListener("online", retry);
      window.removeEventListener("pointerdown", begin, true);
      window.removeEventListener("pointerup", finish, true);
      window.removeEventListener("pointercancel", finish, true);
      window.removeEventListener("blur", finish);
      target.removeEventListener("webglcontextlost", lost);
      target.removeEventListener("webglcontextrestored", restored);
      connect(null);
      renderer.dispose();
      engine.current = null;
    };
  }, [connect, version, render]);

  const art = getArt(values, assets);
  const canCompare = !!art && values["preview.mode"] !== "original";
  function showOriginal(value: boolean) {
    if (compare.current === value) return;
    if (value) track("film_compare", "hold");
    compare.current = value;
    if (ring.current) ring.current.style.display = "none";
    render();
  }
  useEffect(() => {
    if (!canCompare) showOriginal(false);
  }, [canCompare]);
  const photo = assets.find((a) => a.assetKind === "image" && a.resourceRef === art?.ref);
  const url = art?.url ?? (photo && urls.get(photo.id));
  const ref = art?.ref;
  useEffect(() => {
    const renderer = engine.current;
    if (!renderer || (ref && !url)) return;
    let alive = true;
    void renderer.loadArt(ref ?? "", url).then(
      () => {
        if (!alive) return;
        setError("");
        render();
      },
      () => {
        if (alive) setError(t("无法读取图片，请重新选择文件。"));
      },
    );
    return () => {
      alive = false;
    };
  }, [ref, url, version, network, render]);

  const original = values["preview.mode"] === "original";
  const brush = values[values["film.preset"] === "pouch" ? "brush.pouch" : "brush.mode"];
  const tool = brushModes.find((mode) => mode === brush) ?? "pull";
  const radius = Number(values["film.radius"] ?? defaults.radius) / 100;
  useEffect(() => {
    if (frame.kind !== "ready") return;
    const { width, height } = frame.rect;
    const requested =
      (zoom / 100) * Math.min(window.devicePixelRatio, Number(values["canvas.renderScale"] ?? 2));
    refresh.current = () => {
      if (!engine.current) return;
      draft.current = (pressed.current && !compare.current) || moving;
      const perf = pace.current;
      const now = performance.now(),
        elapsed = now - perf.time;
      if (draft.current && elapsed < 160) {
        perf.slow = elapsed > 36 ? perf.slow + 1 : 0;
        perf.fast = elapsed < 21 ? perf.fast + 1 : 0;
        if (perf.slow === 4 || perf.fast === 16) {
          perf.quality = Math.min(1, Math.max(0.55, perf.quality * (perf.slow ? 0.8 : 1.15)));
          perf.fast = perf.slow = 0;
        }
      }
      perf.time = draft.current ? now : -Infinity;
      const limit = draft.current
        ? Math.round(engine.current.liveLimit * perf.quality)
        : engine.current.previewLimit;
      if (
        !moving &&
        worldRect &&
        (worldRect.x + worldRect.width < frame.rect.x ||
          worldRect.x > frame.rect.x + width ||
          worldRect.y + worldRect.height < frame.rect.y ||
          worldRect.y > frame.rect.y + height)
      )
        return;
      const pixels = previewWindow(frame.rect, moving ? null : worldRect, requested, limit);
      const stroke = active.current?.stroke;
      const position = splitAt.current ?? cut;
      if (divider.current) {
        divider.current.style.left = position + "%";
        divider.current.style.visibility = compare.current ? "hidden" : "visible";
      }
      if (indicator.current) {
        indicator.current.hidden = light.current === null;
        indicator.current.style.transform = "rotate(" + light.current + "deg) scale(" + 100 / zoom + ")";
        indicator.current.textContent = light.current + "°";
      }
      const override =
        light.current !== null
          ? { ...values, "film.light": light.current }
          : split
            ? { ...values, "preview.split": position }
            : stroke
              ? {
                  ...values,
                  "film.pulls": [...readPulls(values["film.pulls"]), stroke],
                }
              : values;
      engine.current.preview({
        art: getArt(values, assets),
        aspect: width / height,
        values:
          compare.current && values["preview.mode"] !== "texture"
            ? { ...values, "preview.mode": "original" }
            : override,
        ...pixels,
      });
    };
    // A lightweight full-sheet pass covers areas exposed during panning.
    // Only draw it once, then rebuild the visible window at rest.
    if (!moving || !overview.current) render();
    overview.current = moving;
  }, [assets, frame, moving, values, zoom, worldRect, render, version, split, cut]);

  function splitPosition(e: CanvasEvent) {
    return splitPercent(point(e)[0] * 100);
  }
  function commitSplit(value: number) {
    track("film_compare", "split");
    dispatch({
      type: "controls.setValue",
      target: "preview.split",
      value: splitPercent(value),
      label: t("调整分界线"),
    });
  }
  function lightPosition(e: CanvasEvent) {
    const rect = e.currentTarget.parentElement!.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width * 0.5,
      y = e.clientY - rect.top - rect.height * 0.5;
    return Math.round((Math.atan2(y, x) * 180) / Math.PI);
  }
  function down(e: CanvasEvent) {
    if (e.button || !e.isPrimary || original || compare.current) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (split) {
      splitAt.current = splitPosition(e);
      render();
      return;
    }
    if (e.altKey) {
      light.current = lightPosition(e);
      if (ring.current) ring.current.style.display = "none";
      render();
      return;
    }
    const start = point(e);
    const mode = e.shiftKey ? "smooth" : tool;
    active.current = { pointer: e.pointerId, stroke: { start, end: start, radius, mode } };
    render();
  }
  function move(e: CanvasEvent) {
    if (split) {
      if (splitAt.current !== null && e.isPrimary) {
        splitAt.current = splitPosition(e);
        render();
      }
      return;
    }
    if (light.current !== null) {
      light.current = lightPosition(e);
      render();
      return;
    }
    const stroke = active.current?.stroke;
    const [x, y] = stroke?.mode === "twist" ? stroke.start : point(e);
    if (ring.current && frame.kind === "ready") {
      const { width, height } = frame.rect;
      const size = 2 * radius * Math.min(width, height);
      Object.assign(ring.current.style, {
        display: original || compare.current || e.altKey || e.pointerType === "touch" ? "none" : "block",
        borderStyle: e.shiftKey || tool === "smooth" ? "dashed" : "solid",
        left: x * 100 + "%",
        top: y * 100 + "%",
        width: size + "px",
        height: size + "px",
        borderWidth: Math.max(1, 100 / zoom) + "px",
      });
    }
    if (active.current?.pointer !== e.pointerId) return;
    extendStroke(active.current.stroke, point(e));
    render();
  }
  function cancel() {
    active.current = null;
    light.current = null;
    splitAt.current = null;
    render();
  }
  function up(e: CanvasEvent) {
    if (light.current !== null && e.isPrimary) {
      light.current = null;
      dispatch({
        type: "controls.setValue",
        target: "film.light",
        value: lightPosition(e),
        label: t("调整光源"),
      });
      render();
      return;
    }
    if (splitAt.current !== null && e.isPrimary) {
      splitAt.current = null;
      commitSplit(splitPosition(e));
      render();
      return;
    }
    if (active.current?.pointer !== e.pointerId) return;
    const stroke = { ...active.current.stroke, end: point(e) };
    active.current = null;
    if (
      stroke.mode === "smooth" ||
      stroke.mode === "press" ||
      stroke.mode === "lift" ||
      stroke.via?.length ||
      Math.hypot(stroke.start[0] - stroke.end[0], stroke.start[1] - stroke.end[1]) > 0.002
    ) {
      track("film_sculpt", stroke.mode);
      const pulls = readPulls([...readPulls(values["film.pulls"]), stroke]);
      dispatch({ type: "controls.apply", label: t("局部塑形"), values: { "film.pulls": pulls } });
    }
    render();
  }
  return (
    <div className={styles.surface}>
      <Quick canCompare={canCompare} onCompare={showOriginal} />
      <canvas
        ref={canvas}
        className={styles.canvas}
        data-original={original}
        data-split={split}
        aria-label={t("塑料膜预览")}
        onDropCapture={(event) => {
          if (values["preview.mode"] === "texture" || values["art.source"] === "upload") return;
          if (event.dataTransfer.files[0]?.type.startsWith("image/")) {
            dispatch({
              type: "controls.apply",
              label: t("上传底图"),
              values: { "art.source": "upload" },
            });
          }
        }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={() => {
          if (ring.current) ring.current.style.display = "none";
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
      />
      <div hidden ref={indicator} className={styles.light} aria-hidden="true" />
      <div ref={ring} className={styles.ring} />
      {split && (
        <div
          ref={divider}
          className={styles.divider}
          role="slider"
          tabIndex={0}
          aria-label={t("调整分界线")}
          aria-valuemin={1}
          aria-valuemax={99}
          aria-valuenow={cut}
          aria-valuetext={cut + "%"}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 10 : 1;
            const positions: Record<string, number> = {
              ArrowLeft: cut - step,
              ArrowDown: cut - step,
              ArrowRight: cut + step,
              ArrowUp: cut + step,
              Home: 1,
              End: 99,
            };
            if (!Object.hasOwn(positions, e.key)) return;
            e.preventDefault();
            e.stopPropagation();
            commitSplit(positions[e.key]);
          }}
          style={{ left: cut + "%", transform: "scale(" + 100 / zoom + ", 1)" }}
        >
          <span style={{ transform: "translate(-50%, -50%) scaleY(" + 100 / zoom + ")" }}>‹ ›</span>
        </div>
      )}
      {error && (
        <div role="alert" className={styles.error} style={{ fontSize: 1400 / zoom }}>
          {error}
        </div>
      )}
    </div>
  );
}
