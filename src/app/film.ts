export const presets = [
  ["sleeve", "唱片封套"],
  ["stretch", "拉伸保鲜膜"],
  ["crinkle", "揉皱薄膜"],
  ["flow", "流动褶纹"],
  ["twist", "旋涡薄膜"],
  ["zip", "自封袋"],
  ["pouch", "包装袋"],
] as const;

// Choose macro geometry independently of the high-frequency noise lattice.
// The same preset and seed must produce the same sheet in every export tile.
export function foldPattern(seed: number, preset: number) {
  // Reserve an independent block of 32 draws for each material.
  let state = seed + Math.imul((preset + 1) * 32, 0x9e3779b9);
  // SplitMix32 produces a stable stream even for consecutive slider values.
  function random() {
    state = (state + 0x9e3779b9) | 0;
    let v = Math.imul(state ^ (state >>> 16), 0x21f0aaad);
    v = Math.imul(v ^ (v >>> 15), 0x735a2d97);
    return ((v ^ (v >>> 15)) >>> 0) / 4294967296;
  }
  const signed = () => 2 * random() - 1;
  // Sealed bags are constrained by the zipper, loose sheets can turn freely.
  const direction = [0.66, 0.84, 1.55, 1.55, 1.55, 0.27, 1.52][preset] * signed();
  const bend = [0.33, 0.57, 0.62, 0.8, 0.27, 0.29, 0.55][preset];
  // A second bend can reinforce the first or reverse into an S curve.
  const gain = random(),
    polarity = random() < 0.5 ? -1 : 1;
  const slope = polarity * bend * (0.36 + 0.89 * gain);
  const center = signed() * 0.51;
  const skew = signed() * 0.48;
  const width = 0.048 + 0.175 * random();
  const branch = random();
  const secondary = slope * (branch < 0.3 ? 0.2 : branch < 0.6 ? -0.44 : -1.21);
  const distance = (0.24 + 0.45 * random()) * (center < 0 ? 1 : -1);
  return {
    variation: [direction, 0.83 + 0.34 * random(), 0.86 + 0.29 * random(), 0.76 + 0.54 * random()],
    primary: [skew, center, slope, width],
    secondary: [signed() * 0.47, center + distance, secondary, 0.052 + 0.19 * random()],
    supports: [0.18 + 0.23 * random(), 0.37 * signed(), -0.15 - 0.26 * random(), 0.38 * signed()],
  };
}

export const samples = [
  { id: "strawberries", title: "草莓", width: 1448, height: 1086 },
  { id: "magazine", title: "杂志", width: 1086, height: 1448 },
  { id: "seafood", title: "海鲜", width: 1448, height: 1086 },
  { id: "poster", title: "海报", width: 1800, height: 2400 },
] as const;

export const defaults = {
  preset: "stretch",
  seed: 217,
  intensity: 65,
  density: 50,
  tension: 55,
  angle: 0,
  brightness: 19,
  contrast: 15,
  saturation: 5,
  contact: 40,
  diffusion: 58,
  grain: 55,
  seal: 55,
  light: 32,
  gloss: 82,
  refraction: 25,
  tint: "#FAFCFF",
  edge: 36,
  radius: 24,
  detail: 55,
} as const;

export const MAX_PULLS = 64;

export function splitPercent(value: unknown) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(99, Math.max(1, Math.round(value)))
    : 50;
}

export type Point = [number, number];
export const MAX_POINTS = 32;
export const brushModes = ["pull", "twist", "smooth", "crease", "press", "lift"] as const;
export type Pull = {
  start: Point;
  end: Point;
  via?: Point[];
  radius: number;
  mode: (typeof brushModes)[number];
};

export function readPulls(value: unknown): Pull[] {
  const point = (v: unknown) =>
    Array.isArray(v) && v.length === 2 && v.every((n) => Number.isFinite(n) && Math.abs(n) < 5);
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (p) =>
        p &&
        point(p.start) &&
        point(p.end) &&
        Number.isFinite(p.radius) &&
        p.radius > 0 &&
        p.radius <= 1 &&
        brushModes.includes(p.mode) &&
        (p.via == null ||
          (Array.isArray(p.via) && p.via.length <= MAX_POINTS - 2 && p.via.every(point))),
    )
    .slice(-MAX_PULLS);
}

// Preserve corners, independent of how many pointer events the device sends.
// When full, evict the knot with the smallest local triangle area.
export function extendStroke(stroke: Pull, next: Point) {
  const last = stroke.via?.at(-1) ?? stroke.start;
  const end = stroke.end;
  if (
    stroke.mode !== "twist" &&
    Math.hypot(end[0] - last[0], end[1] - last[1]) >= 0.009 &&
    Math.hypot(next[0] - end[0], next[1] - end[1]) > 0.0001
  ) {
    const via = (stroke.via ??= []);
    via.push(end);
    if (via.length > MAX_POINTS - 2) {
      let least = Infinity,
        index = 0;
      for (let i = 0; i < via.length; i++) {
        const a = via[i - 1] ?? stroke.start,
          b = via[i],
          c = via[i + 1] ?? next;
        const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
        const penalty = area + 0.004 * Math.hypot(c[0] - a[0], c[1] - a[1]);
        if (penalty < least) {
          index = i;
          least = penalty;
        }
      }
      via.splice(index, 1);
    }
  }
  stroke.end = next;
}

export type Values = Readonly<Record<string, unknown>>;
export type Art = {
  ref: string;
  url?: string;
  angle: number;
  flipX: boolean;
  flipY: boolean;
};

export function getArt(
  values: Values,
  media: readonly {
    assetKind: string;
    resourceRef?: string;
    transform?: { rotationDeg?: number; flipHorizontal?: boolean; flipVertical?: boolean };
  }[],
): Art | null {
  if (values["preview.mode"] === "texture") return null;
  const sample = samples.find((item) => item.id === values["art.source"]);
  if (sample)
    return {
      ref: sample.id,
      url: sample.id === "poster" ? "/samples/poster.svg" : `/samples/${sample.id}.webp`,
      angle: 0,
      flipX: false,
      flipY: false,
    };
  const image = media
    .slice()
    .reverse()
    .find((asset) => asset.assetKind === "image");
  if (!image?.resourceRef) return null;
  const transform = image.transform;
  return {
    ref: image.resourceRef,
    angle: transform?.rotationDeg ?? 0,
    flipX: !!transform?.flipHorizontal,
    flipY: !!transform?.flipVertical,
  };
}

export function sceneRect({ width, height }: { width: number; height: number }) {
  return { x: -width / 2, y: -height / 2, width, height };
}

// All distances are relative to the short side so a round brush stays round.
export function fittedImage(
  shape: [number, number],
  photo: [number, number],
  rotation: number,
  edge: number,
  zip: boolean,
  cover: boolean,
): [number, number] {
  const [w, h] = rotation % 180 === 0 ? photo : [photo[1], photo[0]];
  const sx = (shape[0] - 2 * edge) / w;
  const sy = (shape[1] - (zip ? 5.6 : 2) * edge) / h;
  const scale = cover ? Math.max(sx, sy) : Math.min(sx, sy);
  return [w * scale, h * scale];
}
