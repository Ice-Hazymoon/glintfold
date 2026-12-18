import { MAX_POINTS, MAX_PULLS, readPulls, type Point } from "./film";

// Clamped quadratic B-spline. Adjacent arcs share a midpoint and tangent.
// Integrate over short spans of the curve, with spacing relative to brush size.
export function creaseArcs(path: Point[]) {
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
  if (path.length === 2) return [[path[0], mid(path[0], path[1]), path[1]]];
  return path
    .slice(1, -1)
    .map((b, i) => [
      i ? mid(path[i], b) : path[0],
      b,
      i === path.length - 3 ? path[i + 2] : mid(b, path[i + 2]),
    ]);
}

export function creasePath(points: Point[], radius: number, shape: Point) {
  const path = [points[0]];
  for (const [a, b, c] of creaseArcs(points)) {
    // A quadratic split in half reduces its chord error by a factor of four.
    const curvature = Math.hypot(
      (a[0] - 2 * b[0] + c[0]) * shape[0],
      (a[1] - 2 * b[1] + c[1]) * shape[1],
    );
    const steps = Math.min(16, Math.max(1, Math.ceil(Math.sqrt(curvature / (radius * 0.035)))));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps,
        s = 1 - t;
      path.push([
        s * s * a[0] + 2 * t * s * b[0] + t * t * c[0],
        s * s * a[1] + 2 * t * s * b[1] + t * t * c[1],
      ]);
    }
  }
  return path;
}

const modes = { pull: 0, twist: 1, smooth: 2, crease: 3, press: 4, lift: 5 };

// One row per stroke: bounds, brush parameters, then line segments. The
// rectangle lets the shader reject distant strokes without walking their path.
export function strokeBuffer(gl: WebGL2RenderingContext, unit: number) {
  const texture = gl.createTexture();
  // Pack a bounding box for every eight spans after the path. Most
  // fragments near long strokes need just a handful of kernel evaluations.
  const spans = 16 * (MAX_POINTS - 2);
  const width = spans + Math.ceil(spans / 8) + 2;
  const data = new Float32Array(width * MAX_PULLS * 4);
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, width, MAX_PULLS);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  let last: unknown,
    aspect = 0;
  let count = 0;
  return {
    update(value: unknown, shape: Point) {
      if (last === value && aspect === shape[0] / shape[1]) return count;
      aspect = shape[0] / shape[1];
      const strokes = readPulls(value).reverse();
      last = value;
      count = strokes.length;
      if (!count) return 0;
      let columns = 2;
      strokes.forEach(({ start, end, radius, mode, via }, i) => {
        const raw = [start, ...(via ?? []), end];
        const path = mode === "crease" ? creasePath(raw, radius, shape) : raw;
        const groups = mode === "crease" ? Math.ceil((path.length - 1) / 8) : 0;
        columns = Math.max(columns, path.length + 1 + groups);
        const offset = i * width * 4;
        const xs = path.map((p) => p[0]),
          ys = path.map((p) => p[1]);
        data.set([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], offset);
        data.set([radius, modes[mode], path.length - 1, 0], offset + 4);
        for (let g = 0; g < groups; g++) {
          const x = xs.slice(g * 8, g * 8 + 9),
            y = ys.slice(g * 8, g * 8 + 9);
          data.set(
            [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)],
            offset + 4 * (path.length + 1 + g),
          );
        }
        for (let j = 1; j < path.length; j++) {
          data.set([...path[j - 1], ...path[j]], offset + 4 * (j + 1));
        }
      });
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, width);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, columns, count, gl.RGBA, gl.FLOAT, data);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      return count;
    },
    dispose() {
      gl.deleteTexture(texture);
    },
  };
}
