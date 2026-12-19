import { describe, expect, it } from "vitest";
import { createToolcraftState, toolcraftReducer } from "@/toolcraft/runtime";
import { appSchema } from "./app-schema";
import {
  extendStroke,
  fittedImage,
  foldPattern,
  getArt,
  MAX_POINTS,
  MAX_PULLS,
  presets,
  readPulls,
  sceneRect,
  splitPercent,
  type Pull,
} from "./film";

import { creaseGrid } from "./packaging";
import { creaseArcs, creasePath } from "./strokes";
import { fitSheet, previewWindow } from "./view";

describe("Procedural material", () => {
  it("reproduces the large folds per seed and varies their location and handedness", () => {
    const patterns = presets.map((_, index) => foldPattern(217, index));
    expect(new Set(patterns.map((p) => p.primary.join(","))).size).toBe(presets.length);
    presets.forEach((_, index) => {
      expect(foldPattern(217, index)).toEqual(patterns[index]);
      const sheets = Array.from({ length: 64 }, (_, n) => foldPattern(n + 1, index));
      const signs = (values: number[]) => new Set(values.map(Math.sign));
      expect(signs(sheets.map((p) => p.primary[1]))).toEqual(new Set([-1, 1]));
      expect(signs(sheets.map((p) => p.primary[2]))).toEqual(new Set([-1, 1]));
      expect(signs(sheets.map((p) => p.primary[2] * p.secondary[2]))).toEqual(new Set([-1, 1]));
    });
  });

  it("keeps the canvas divider bounded and undoable without a panel slider", () => {
    expect([undefined, NaN, 0, 72.8, 101].map(splitPercent)).toEqual([50, 50, 1, 73, 99]);
    const edited = toolcraftReducer(createToolcraftState(appSchema), {
      type: "controls.setValue",
      target: "preview.split",
      value: 73,
      label: "Move divider",
    });
    expect(edited.values["preview.split"]).toBe(73);
    expect(toolcraftReducer(edited, { type: "history.undo" }).values["preview.split"]).toBe(50);
    expect(toolcraftReducer(edited, { type: "controls.reset" }).values["preview.split"]).toBe(50);
  });

  it("starts in magazine comparison and skips sample loading in texture mode", () => {
    const state = createToolcraftState(appSchema);
    expect(state.mediaAssets).toHaveLength(0);
    expect(state.values).toMatchObject({
      "preview.mode": "split",
      "preview.split": 50,
      "film.preset": "stretch",
      "film.intensity": 65,
      "film.brightness": 19,
      "film.contrast": 15,
    });
    expect(getArt(state.values, state.mediaAssets)?.url).toBe("/samples/magazine.webp");
    expect(getArt({ ...state.values, "preview.mode": "texture" }, [])).toBeNull();
    const sample = getArt({ ...state.values, "preview.mode": "split", "art.source": "seafood" }, []);
    expect(sample?.url).toBe("/samples/seafood.webp");
    expect(getArt({ "art.source": "poster" }, [])?.url).toBe("/samples/poster.svg");
    expect(
      getArt({ ...state.values, "preview.mode": "wrapped", "art.source": "upload" }, []),
    ).toBeNull();
  });
});

describe("Loose packaging", () => {
  it("reproduces all folds for a given seed and keeps every cell within the GPU row", () => {
    const { columns, rows, pixels } = creaseGrid(217);
    expect(rows).toBe(32 * 32);
    expect(pixels.every(Number.isFinite)).toBe(true);
    const sizes = Array.from({ length: rows }, (_, i) => {
      const start = i * columns * 4;
      return 1 + 2 * pixels[start] + pixels[start + 1];
    });
    expect(Math.max(...sizes)).toBe(columns);
    const again = creaseGrid(217);
    expect(again.pixels.length).toBe(pixels.length);
    expect(again.pixels.every((v, i) => v === pixels[i])).toBe(true);
    expect(creaseGrid(218).pixels.some((v, i) => v !== pixels[i])).toBe(true);
  });

  it("keeps the same crossing and direction on either side of cell boundaries", () => {
    const { columns, pixels } = creaseGrid(84);
    const nodes = (cell: number) => {
      const offset = cell * columns * 4;
      const start = offset + 4 + 8 * pixels[offset];
      return Array.from({ length: pixels[offset + 1] }, (_, i) =>
        pixels.subarray(start + 4 * i, start + 4 * i + 4),
      );
    };
    let shared = 0;
    for (let cell = 0; cell < 1024; cell++) {
      const col = cell % 32;
      const row = Math.floor(cell / 32);
      for (const [x, y, nx, ny] of nodes(cell)) {
        const r = Math.hypot(nx, ny);
        if (x + r > (col + 1) / 10) {
          const adjacent = nodes(row * 32 + ((col + 1) % 32));
          const shifted = x - (col === 31 ? 3.2 : 0);
          expect(
            adjacent.some(
              ([u, v, a, b]) => Math.abs(u - shifted) < 1e-6 && v === y && a === nx && b === ny,
            ),
          ).toBe(true);
          shared++;
        }
        if (y + r > (row + 1) / 10) {
          const adjacent = nodes(((row + 1) % 32) * 32 + col);
          const shifted = y - (row === 31 ? 3.2 : 0);
          expect(
            adjacent.some(
              ([u, v, a, b]) => Math.abs(v - shifted) < 1e-6 && u === x && a === nx && b === ny,
            ),
          ).toBe(true);
          shared++;
        }
      }
    }
    expect(shared).toBeGreaterThan(0);
  });

  it("continues folds across the periodic seam in the adjacent cell's coordinates", () => {
    const { columns, pixels } = creaseGrid(217);
    const spans = (cell: number) => {
      const offset = cell * columns * 4;
      return Array.from({ length: pixels[offset] }, (_, i) =>
        pixels.subarray(offset + 4 + i * 8, offset + 12 + i * 8),
      );
    };
    // Any spine crossing the left edge should be visible in the last column.
    let crossings = 0;
    for (let row = 0; row < 32; row++) {
      const adjacent = spans(row * 32 + 31);
      for (const [x, y, dx, dy] of spans(row * 32)) {
        const t = -x / dx;
        if (t > 0 && t < 1 && Math.floor((y + dy * t) * 10) === row) {
          expect(
            adjacent.some(
              ([u, v, a, b]) => Math.abs(u - x - 3.2) < 1e-6 && v === y && a === dx && b === dy,
            ),
          ).toBe(true);
          crossings++;
        }
      }
    }
    expect(crossings).toBeGreaterThan(0);
  });
});

describe("Preview at 400% zoom", () => {
  it("retains full-image coordinates and rasterizes only a bounded, quad-aligned window", () => {
    const rect = sceneRect({ width: 1800, height: 1350 });
    const view = { x: -72, y: -114, width: 360, height: 235 };
    const frame = previewWindow(rect, view, 8, 3840);
    expect(frame.width).toBe(14400);
    expect(frame.height).toBe(10800);
    if (!("crop" in frame) || !frame.crop) throw Error("expected window");
    const { x, y, width, height } = frame.crop;
    expect(width).toBeLessThanOrEqual(3840);
    expect(height).toBeLessThanOrEqual(3840);
    expect((x % 2) + (y % 2)).toBe(0);
    expect(x).toBeLessThanOrEqual((view.x - rect.x) * 8);
    expect(y + height).toBeGreaterThanOrEqual((view.y - rect.y + view.height) * 8);
    expect(previewWindow(rect, { ...view, x: 70 }, 8, 3840).width).toBe(frame.width);
  });
});

describe("Artwork geometry", () => {
  it("fits or crops a portrait without distorting its proportions", () => {
    expect(fittedImage([1, 1], [500, 1000], 0, 0, false, false)).toEqual([0.5, 1]);
    expect(fittedImage([1, 1], [500, 1000], 0, 0, false, true)).toEqual([1, 2]);
    expect(fittedImage([1, 1], [500, 1000], 90, 0, false, false)).toEqual([1, 0.5]);
  });
  it("reserves space for the zipper and centers the whole export", () => {
    expect(fittedImage([1, 1], [100, 100], 0, 0.05, true, false)[1]).toBeCloseTo(0.72);
    expect(sceneRect({ width: 1800, height: 1360 })).toEqual({
      x: -900,
      y: -680,
      width: 1800,
      height: 1360,
    });
  });
});

describe("Local sculpting", () => {
  const stroke: Pull = { start: [0.2, 0.5], end: [0.8, 0.5], radius: 0.18, mode: "pull" };
  it("preserves the pressure order and single taps in saved strokes", () => {
    const taps = ["press", "lift", "press"].map((mode) => ({ ...stroke, end: stroke.start, mode }));
    expect(readPulls(taps)).toEqual(taps);
  });
  it("ignores invalid settings and limits GPU input to the most recent strokes", () => {
    const last = { ...stroke, mode: "twist" };
    const valid = readPulls([
      ...Array(MAX_PULLS).fill(stroke),
      last,
      { ...stroke, start: [NaN, 0] },
      { ...stroke, radius: 0 },
      { ...stroke, mode: "unknown" },
      null,
    ]);
    expect(valid).toHaveLength(MAX_PULLS);
    expect(valid.at(-1)).toEqual(last);
    expect(readPulls({})).toEqual([]);
  });
  it("retains bends and exact endpoints even for densely sampled input", () => {
    const curve: Pull = { ...stroke, start: [0, 0.5], end: [0, 0.5], mode: "crease" };
    for (let i = 1; i <= 800; i++)
      extendStroke(curve, [i / 800, 0.5 + 0.2 * Math.sin((i * Math.PI) / 400)]);
    expect(curve.start).toEqual([0, 0.5]);
    expect(curve.end[0]).toBe(1);
    expect(curve.via?.length).toBeLessThanOrEqual(MAX_POINTS - 2);
    expect(curve.via?.some(([, y]) => y < 0.31)).toBe(true);
    expect(curve.via?.some(([, y]) => y > 0.69)).toBe(true);
    expect(readPulls([curve, { ...curve, via: [[NaN, 0]] }])).toHaveLength(1);
  });
  it("commits a stroke as one undoable edit and clears it on reset", () => {
    const state = createToolcraftState(appSchema);
    const edited = toolcraftReducer(state, {
      type: "controls.apply",
      values: { "film.pulls": [stroke] },
      label: "局部塑形",
    });
    expect(edited.values["film.pulls"]).toEqual([stroke]);
    const undone = toolcraftReducer(edited, { type: "history.undo" });
    expect(undone.values["film.pulls"]).toEqual([]);
    expect(toolcraftReducer(undone, { type: "history.redo" }).values["film.pulls"]).toEqual([stroke]);
    expect(toolcraftReducer(edited, { type: "controls.reset" }).values["film.pulls"]).toEqual([]);
  });
});

describe("Continuous brush and viewport", () => {
  it("keeps matching tangents across arc joins, even on a return stroke", () => {
    const arcs = creaseArcs([
      [0.1, 0.2],
      [0.7, 0.2],
      [0.23, 0.51],
      [0.85, 0.27],
      [0.22, 0.19],
    ]);
    expect(arcs[0][0]).toEqual([0.1, 0.2]);
    expect(arcs.at(-1)![2]).toEqual([0.22, 0.19]);
    for (let i = 1; i < arcs.length; i++) {
      const [, b, c] = arcs[i - 1],
        [a, next] = arcs[i];
      expect(a).toEqual(c);
      for (const d of [0, 1]) expect(c[d] - b[d]).toBeCloseTo(next[d] - a[d], 10);
    }
  });
  it("limits the largest self-crossing path to the allocated GPU row", () => {
    const points = Array.from({ length: MAX_POINTS }, (_, i): [number, number] => [i % 2, (i % 3) / 2]);
    const path = creasePath(points, 0.04, [2, 1]);
    expect(path.length + 1).toBeLessThanOrEqual(16 * (MAX_POINTS - 2) + 2);
    expect(path.at(-1)).toEqual(points.at(-1));
  });
  it("fits just the available pane, including narrow screens below 25%", () => {
    const sheet = { width: 1800, height: 1350 };
    for (const [w, h, right, bottom] of [
      [390, 844, 390, 367],
      [1440, 900, 1080, 840],
      [1440, 900, 1440, 840],
      [320, 568, 320, 225],
    ]) {
      const { zoom, sheetScale, offset } = fitSheet(
        { width: w, height: h },
        sheet,
        { x: 0, y: 44, width: right, height: bottom - 44 },
        10,
      );
      expect(w / 2 + offset.x).toBeCloseTo(right / 2);
      expect(Math.abs(h / 2 + offset.y - (bottom + 44) / 2)).toBeLessThanOrEqual(0.5);
      expect((sheet.width * sheetScale * zoom) / 100).toBeLessThanOrEqual(right - 19.99);
      expect((sheet.height * sheetScale * zoom) / 100).toBeLessThanOrEqual(bottom - 63.99);
    }
  });
});
