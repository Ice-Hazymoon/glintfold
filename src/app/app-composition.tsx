import { Guide } from "./Guide";
import { track } from "./analytics";
import { t } from "./i18n";
import { exportToolcraftImageArtifact } from "@/toolcraft/runtime/export/image-artifact-export";
import { composeToolcraftApp } from "@/toolcraft/runtime/react";
import { Actions, Button } from "@/toolcraft/ui";
import { ArrowDownToLine, ArrowUpFromLine, Eraser, MoveUpRight, Spline, Tornado } from "lucide-react";
import { appSchema, bagBrush, gallery, sources, strokeList } from "./app-schema";
import { MAX_PULLS, presets, readPulls, samples, sceneRect } from "./film";
import styles from "./Studio.module.css";
import type { Renderer } from "./renderer";
import { Studio } from "./Studio";

// Feature the new material without renumbering shader presets.
const galleryOrder = [...presets].sort((a, b) => Number(b[0] === "pouch") - Number(a[0] === "pouch"));
const pouchTools = [
  ["pull", "拉伸", MoveUpRight],
  ["twist", "扭转", Tornado],
  ["crease", "压痕", Spline],
  ["smooth", "抚平", Eraser],
  ["press", "压贴", ArrowDownToLine],
  ["lift", "鼓起", ArrowUpFromLine],
] as const;

let renderer: Renderer | null = null;
let grid: HTMLDivElement | null = null;
function showPresets() {
  if (renderer && grid) renderer.thumbnails(grid.querySelectorAll("canvas"));
}
function connect(engine: Renderer | null) {
  renderer = engine;
  showPresets();
}
function registerGrid(element: HTMLDivElement | null) {
  grid = element;
  showPresets();
}

export const appComposition = composeToolcraftApp(appSchema, {
  controls: {
    renderers: {
      [sources]: ({ value, state, dispatch }) => {
        const pure = state.values["preview.mode"] === "texture";
        function choose(id: string) {
          const sample = samples.find((item) => item.id === id);
          track("film_source", sample ? "sample" : "device");
          const label = sample ? t("示例") + " · " + t(sample.title) : t("上传底图");
          const values = { "art.source": id, ...(pure ? { "preview.mode": "wrapped" } : {}) };
          const { width, height } = state.canvas.size;
          if (!sample || Math.abs(width / height - sample.width / sample.height) < 0.001) {
            dispatch({ type: "controls.apply", label, values });
            return;
          }
          // Keep a change of orientation and subject together in history.
          const ratio = sample.width / sample.height;
          const side = Math.max(width, height);
          dispatch({
            type: "settings.apply",
            settings: {
              assets: state.mediaAssets,
              timeline: { ...state.timeline, isPlaying: false },
              values: { ...state.values, ...values },
              canvas: {
                mode: state.canvas.mode,
                size: {
                  width: Math.round(side * Math.min(1, ratio)),
                  height: Math.round(side * Math.min(1, 1 / ratio)),
                  unit: "px",
                },
              },
            },
          });
        }
        return (
          <div className={styles.examples}>
            <span>
              {t(pure ? "试用示例底图" : "底图")}
              <small className={styles.touchHint}>{t("双指缩放与移动")}</small>
            </span>
            <div role="group" aria-label={t("底图")}>
              {[...samples, { id: "upload", title: "上传" }].map(({ id, title }) => (
                <Button
                  key={id}
                  type="button"
                  variant="secondary"
                  onClick={() => choose(id)}
                  aria-pressed={!pure && value === id}
                  aria-label={t(title)}
                >
                  {t(title)}
                </Button>
              ))}
            </div>
          </div>
        );
      },
      [bagBrush]: ({ value, setValue }) => (
        <div
          className={styles.tools}
          role="group"
          aria-label={t("画布工具")}
          title={t("压贴让底图变清晰，鼓起让它逐渐虚化。")}
        >
          {pouchTools.map(([key, name, Icon]) => (
            <Button
              variant="secondary"
              type="button"
              key={key}
              aria-pressed={value === key}
              onClick={() => setValue(key)}
            >
              <Icon size={14} aria-hidden="true" />
              {t(name)}
            </Button>
          ))}
        </div>
      ),
      [gallery]: ({ value, setValue }) => (
        <div className={styles.gallery}>
          <div ref={registerGrid} className={styles.grid} role="group" aria-label={t("纹理预设")}>
            {galleryOrder.map(([id, label]) => (
              <Button
                key={id}
                type="button"
                variant="ghost"
                data-material={id}
                className={styles.tile}
                onClick={() => {
                  setValue(id);
                  track("film_preset", id);
                }}
                aria-pressed={id === value}
                aria-label={t(label)}
              >
                <canvas width={224} height={168} data-preset={id} />
                <span>{t(label)}</span>
              </Button>
            ))}
          </div>
          <Guide />
        </div>
      ),
      [strokeList]: ({ value, setValue }) => {
        const strokes = readPulls(value);
        const disabled = strokes.length === 0;
        return (
          <Actions
            name={`${t("塑形笔画")} · ${strokes.length} / ${MAX_PULLS}`}
            actions={[
              { value: "pop", label: t("移除上一笔"), icon: "rotate-ccw" },
              { value: "clear", label: t("清除局部修改"), icon: "eraser" },
            ]}
            actionStates={{ pop: { disabled }, clear: { disabled } }}
            onAction={(action) => setValue(action === "pop" ? strokes.slice(0, -1) : [])}
          />
        );
      },
    },
  },
  actions: {
    onPanelAction({ action, dispatch, state, reportFeedback, reportProgress }) {
      if (action.value === "film-only") {
        const engine = renderer;
        if (!engine) return reportFeedback({ code: "loading", message: t("请等预览加载后再导出。") });
        // A private snapshot keeps the current JPG/PNG choice, comparison
        // mode and history untouched. Keep art for contact normals only.
        const values = {
          ...state.values,
          "export.image.format": "png",
          "export.includeBackground": false,
        };
        return exportToolcraftImageArtifact({
          state: { ...state, values },
          signal: new AbortController().signal,
          visibility: { renderDefaultImages: false, suppressedModelTargets: [] },
          boundsProvider: () => [sceneRect(state.canvas.size)],
          exportRenderer: {
            baseFileName: "glintfold-overlay",
            renderFrame: (request) => engine.exportFrame(request, true),
          },
          rendererPipeline: null,
          renderRuntimeScene: async () => {},
          reportProgress,
        }).catch(() => reportFeedback({ code: "failed", message: t("导出失败，请降低分辨率重试。") }));
      }
      if (action.value === "match-image") {
        const sample = samples.find(({ id }) => id === state.values["art.source"]);
        const image = state.mediaAssets.find((asset) => asset.assetKind === "image");
        const size = sample ?? image?.sourceSize;
        if (!size) return reportFeedback({ code: "missing-image", message: t("请先选择底图。") });
        const { width, height } = size;
        const side = !sample && (image?.transform?.rotationDeg ?? 0) % 180 !== 0;
        dispatch({
          type: "canvas.applySettings",
          label: t("匹配底图尺寸"),
          mode: "finite",
          size: { width: side ? height : width, height: side ? width : height, unit: "px" },
        });
      }
      if (action.value === "shuffle-film") {
        track("film_randomize");
        const seed = Number(state.values["film.seed"]);
        const next = 1 + ((seed + Math.floor(Math.random() * 9998)) % 9999);
        dispatch({ type: "controls.setValue", label: t("随机纹理"), target: "film.seed", value: next });
      }
    },
  },
  scene: {
    canvasContent: <Studio connect={connect} />,
    renderDefaultCanvasMedia: false,
    sceneBoundsProvider: ({ state }) => [sceneRect(state.canvas.size)],
    rasterFrameRenderer: {
      baseFileName: "glintfold",
      renderFrame(request) {
        if (!renderer) throw new Error(t("请等预览加载后再导出。"));
        return renderer.exportFrame(request);
      },
    },
  },
});
