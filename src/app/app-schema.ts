import { t } from "./i18n";
import {
  defineToolcraft,
  defineToolcraftCustomControlType,
  imageExportModule,
  mediaSourceModule,
  type ToolcraftControlApplicabilitySchema,
} from "@/toolcraft/runtime";
import appDefaults from "./app-defaults.json" with { type: "json" };
import { appIdentity, pouchDemo } from "./app-identity";
import { defaults } from "./film";

const always = { mode: "always" } as const;
const hasFilm = { target: "preview.mode", notEquals: "original" };
const withPhoto = {
  mode: "conditional",
  all: [{ target: "preview.mode", notEquals: "texture" }],
} as const;
const film = { mode: "conditional", all: [hasFilm] } as const;
const when = (target: string, equals: string | boolean) =>
  ({ mode: "conditional", all: [{ target, equals }] }) as const;

function dial(
  key: keyof typeof defaults,
  label: string,
  min = 0,
  max = 100,
  unit = "%",
  applicability: ToolcraftControlApplicabilitySchema = film,
) {
  return {
    type: "slider" as const,
    target: "film." + key,
    label: t(label),
    defaultValue: Number(defaults[key]),
    min,
    max,
    step: 1,
    unit,
    applicability,
  };
}

export const canvasSplit = defineToolcraftCustomControlType("canvasSplit");
export const bagBrush = defineToolcraftCustomControlType("bagBrush");
export const gallery = defineToolcraftCustomControlType("filmGallery");
export const sources = defineToolcraftCustomControlType("filmSources");
export const strokeList = defineToolcraftCustomControlType("filmStrokes");
export const appSchema = defineToolcraft({
  defaults: appDefaults,
  base: {
    identity: appIdentity,
    canvas: {
      enabled: true,
      upload: true,
      infinityBackgroundPolicy: "optional",
      size: { width: 1350, height: 1800, unit: "px" },
      sizing: { mode: "editable-output" },
    },
    settingsTransfer: true,
    panels: {
      controls: {
        title: "Glintfold",
        sections: [
          {
            id: "film",
            title: t("材质"),
            controls: {
              mode: {
                type: "tabs",
                target: "preview.mode",
                label: t("预览模式"),
                defaultValue: pouchDemo ? "wrapped" : "split",
                applicability: always,
                options: [
                  { label: t("纯纹理"), value: "texture" },
                  { label: t("覆膜"), value: "wrapped" },
                  { label: t("对比"), value: "split" },
                  { label: t("原图"), value: "original" },
                ],
              },
              source: {
                type: sources,
                target: "art.source",
                label: t("底图"),
                defaultValue: pouchDemo ? "poster" : "magazine",
                applicability: withPhoto,
                keyframeable: false,
              },
              image: {
                type: "fileDrop",
                target: "art.image",
                assetKind: "image",
                label: false,
                accept: "image/*",
                defaultValue: null,
                multiple: false,
                applicability: withPhoto,
              },
              // Studio draws the handle on the canvas. Keep its value in
              // Toolcraft so undo, reset, saved settings and exports agree.
              split: {
                type: canvasSplit,
                target: "preview.split",
                label: false,
                defaultValue: 50,
                keyframeable: false,
                applicability: when("preview.mode", "split"),
              },
              bagBrush: {
                type: bagBrush,
                target: "brush.pouch",
                label: t("画布工具"),
                defaultValue: "pull",
                keyframeable: false,
                applicability: {
                  mode: "conditional",
                  all: [
                    { target: "film.preset", equals: "pouch" },
                    { target: "preview.mode", oneOf: ["wrapped", "texture"] },
                  ],
                },
              },
              brush: {
                type: "segmented",
                label: t("画布工具"),
                target: "brush.mode",
                defaultValue: "pull",
                applicability: {
                  mode: "conditional",
                  all: [
                    { target: "film.preset", notEquals: "pouch" },
                    { target: "preview.mode", oneOf: ["wrapped", "texture"] },
                  ],
                },
                options: [
                  { label: t("拉伸"), value: "pull" },
                  { label: t("扭转"), value: "twist" },
                  { label: t("压痕"), value: "crease" },
                  { label: t("抚平"), value: "smooth" },
                ],
              },
              preset: {
                type: gallery,
                target: "film.preset",
                label: t("纹理预设"),
                defaultValue: pouchDemo ? "pouch" : defaults.preset,
                applicability: film,
                keyframeable: false,
              },
              intensity: dial("intensity", "覆膜强度", 0, 150),
              density: dial("density", "褶皱密度"),
              diffusion: dial("diffusion", "膜下虚化", 0, 100, "%", {
                mode: "conditional",
                all: [
                  { target: "film.preset", equals: "pouch" },
                  { target: "preview.mode", oneOf: ["wrapped", "split"] },
                ],
              }),
            },
          },
          {
            id: "detail",
            title: t("纹理与封边"),
            visibleWhen: hasFilm,
            controls: {
              grain: dial("grain", "表面颗粒", 0, 100, "%", {
                mode: "conditional",
                all: [hasFilm, { target: "film.preset", equals: "pouch" }],
              }),
              tension: dial("tension", "张力"),
              detail: dial("detail", "细褶强度"),
              angle: dial("angle", "纹路方向", -180, 180, "°"),
              edge: dial("edge", "封边宽度", 0, 100, "%", {
                mode: "conditional",
                all: [hasFilm, { target: "film.preset", oneOf: ["sleeve", "zip"] }],
              }),
              seal: dial("seal", "封条粗细", 15, 100, "%", {
                mode: "conditional",
                all: [hasFilm, { target: "film.preset", equals: "zip" }],
              }),
              seed: {
                ...dial("seed", "随机种子", 1, 9999, ""),
                defaultValue: pouchDemo ? 21 : defaults.seed,
              },
              aa: {
                type: "segmented",
                target: "film.aa",
                label: t("导出抗锯齿"),
                defaultValue: "4x",
                applicability: film,
                options: [
                  { label: t("关闭"), value: "off" },
                  { label: "4×", value: "4x" },
                  { label: "16×", value: "16x" },
                ],
              },
            },
          },
          {
            id: "sculpt",
            title: t("局部塑形"),
            visibleWhen: {
              target: "preview.mode",
              oneOf: ["wrapped", "texture"],
            },
            controls: {
              radius: dial("radius", "作用半径", 4, 48),
              strokes: {
                type: strokeList,
                target: "film.pulls",
                label: t("塑形笔画"),
                defaultValue: [],
                applicability: film,
                keyframeable: false,
              },
            },
          },
          {
            id: "light",
            title: t("光照与折射"),
            visibleWhen: hasFilm,
            controls: {
              light: dial("light", "光源方向", -180, 180, "°"),
              gloss: dial("gloss", "光泽度"),
              contact: dial("contact", "贴合底图", 0, 100, "%", {
                mode: "conditional",
                all: [{ target: "preview.mode", oneOf: ["wrapped", "split"] }],
              }),
              refraction: dial("refraction", "折射强度", 0, 100, "%", {
                mode: "conditional",
                all: [{ target: "preview.mode", oneOf: ["wrapped", "split"] }],
              }),
              tint: {
                type: "color",
                target: "film.tint",
                label: t("反光颜色"),
                defaultValue: defaults.tint,
                applicability: film,
              },
            },
          },
          {
            id: "source",
            title: t("底图"),
            visibleWhen: { target: "preview.mode", notEquals: "texture" },
            controls: {
              brightness: dial("brightness", "示例提亮", -25, 35, "%", {
                mode: "conditional",
                all: [{ target: "art.source", notEquals: "upload" }],
              }),
              contrast: dial("contrast", "示例对比度", -30, 30, "%", {
                mode: "conditional",
                all: [{ target: "art.source", notEquals: "upload" }],
              }),
              saturation: dial("saturation", "示例饱和度", -30, 30, "%", {
                mode: "conditional",
                all: [{ target: "art.source", notEquals: "upload" }],
              }),
              fit: {
                type: "segmented",
                target: "art.fit",
                defaultValue: "contain",
                label: t("适配方式"),
                options: [
                  { label: t("完整显示"), value: "contain" },
                  { label: t("裁切填满"), value: "cover" },
                ],
                applicability: withPhoto,
              },
              match: {
                type: "actions",
                target: "art.match",
                label: false,
                defaultValue: null,
                applicability: always,
                actions: [{ value: "match-image", label: t("匹配底图尺寸"), variant: "secondary" }],
              },
            },
          },
          {
            id: "overlay",
            controls: {
              overlay: {
                type: "panelActions",
                target: "film.overlay",
                label: false,
                applicability: always,
                actions: [{ value: "film-only", label: t("透明膜 PNG"), variant: "outline" }],
              },
            },
          },
          {
            id: "background",
            title: "Background",
            controls: {
              include: {
                type: "switch",
                target: "export.includeBackground",
                label: t("背景"),
                defaultValue: true,
                applicability: always,
              },
              color: {
                type: "color",
                target: "appearance.background",
                label: t("背景颜色"),
                defaultValue: "#000000",
                applicability: when("export.includeBackground", true),
              },
            },
          },
        ],
      },
    },
    toolbar: { history: true, radar: true, zoom: true },
  },
  modules: [mediaSourceModule(), imageExportModule()],
});
