// The sheet repeats over 32 x 32 material cells. Motion and magnification
// query the same curves, independently of the screen grid and export tiles.
const cells = 32;
const cellSize = 0.1;
const period = cells * cellSize;
const bin = (i: number, j: number) => (j & (cells - 1)) * cells + (i & (cells - 1));

type Spine = {
  x: number;
  y: number;
  tx: number;
  ty: number;
  length: number;
  width: number;
  bow: number;
  skew: number;
  strength: number;
};

// Same curved centreline and rounded apex as pleats() in packaging.glsl.
function deflection(s: Spine, t: number) {
  const bias = 0.5 + 0.405 * s.skew;
  const a = t / bias,
    b = (1 - t) / (1 - bias);
  const k = 0.16 + (4.35 * Math.abs(s.bow)) / s.length;
  const taper = Math.min(a, b) - 0.25 * k * Math.max(0, 1 - Math.abs(a - b) / k) ** 2;
  const arc = 4 * t * (1 - t);
  return s.bow * (arc + (taper - arc) * (0.81 + 0.21 * s.skew));
}

function nearest(delta: number) {
  return delta - period * Math.round(delta / period);
}

// Refine a chord intersection on the two bent spines. Only use stable
// crossings away from the ends, where the existing fans already meet.
function crossing(a: Spine, b: Spine) {
  const dx = nearest(b.x - a.x),
    dy = nearest(b.y - a.y);
  if (dx * dx + dy * dy > (a.length + b.length) ** 2) return;
  const det = a.tx * b.ty - a.ty * b.tx;
  if (Math.abs(det) < 0.26) return;
  const cos = a.tx * b.tx + a.ty * b.ty;
  const d1 = dx * b.ty - dy * b.tx,
    d2 = dx * a.ty - dy * a.tx;
  let u = 0,
    v = 0;
  for (let step = 0; step < 5; step++) {
    const t = (d1 + u * cos - v) / (det * a.length);
    const s = (d2 + u - v * cos) / (det * b.length);
    if (t < 0.06 || t > 0.94 || s < 0.06 || s > 0.94) return;
    const nextU = deflection(a, t),
      nextV = deflection(b, s);
    if (Math.abs(u - nextU) + Math.abs(v - nextV) < 0.00045) {
      return {
        x: a.x + a.tx * t * a.length - a.ty * u,
        y: a.y + a.ty * t * a.length + a.tx * u,
        angle: Math.atan2(det, cos),
      };
    }
    u = nextU;
    v = nextV;
  }
}

export function creaseGrid(seed: number) {
  let state = seed ^ 0x54a27f35;
  const random = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
  const signed = () => 2 * random() - 1;
  const bins = Array.from({ length: cells * cells }, () => [] as number[]);
  const mainSpines: Spine[] = [];
  let collectSpines = true;
  const knots: { x: number; y: number; angle: number; size: number; gain: number }[] = [];
  function pleat(x: number, y: number, angle: number, length: number, width: number, strength: number) {
    const tx = Math.cos(angle),
      ty = Math.sin(angle);
    const bow = signed() * length * 0.066;
    const skew = signed() * 0.74;
    if (collectSpines && length > 0.16 && width > 0.022 && Math.abs(strength) > 0.29)
      mainSpines.push({ x, y, tx, ty, length, width, bow, skew, strength });
    const dx = tx * length,
      dy = ty * length;
    // Enclose the curved spine plus the widest asymmetric shoulder.
    const radius = width * 1.75 + Math.abs(bow);
    const left = Math.floor((x + Math.min(0, dx) - radius) / cellSize);
    const top = Math.floor((y + Math.min(0, dy) - radius) / cellSize);
    const right = Math.floor((x + Math.max(0, dx) + radius) / cellSize);
    const bottom = Math.floor((y + Math.max(0, dy) + radius) / cellSize);
    for (let j = top; j <= bottom; j++) {
      for (let i = left; i <= right; i++) {
        const cx = (i + 0.5) * cellSize - x,
          cy = (j + 0.5) * cellSize - y;
        const along = cx * tx + cy * ty;
        const diagonal = cellSize * Math.SQRT1_2;
        if (
          along < -diagonal ||
          along > length + diagonal ||
          Math.abs(cx * ty - cy * tx) > radius + diagonal
        )
          continue;
        const row = bins[bin(i, j)];
        // All nearby cells use identical coordinates, including across the seam.
        row.push(
          x - period * Math.floor(i / cells),
          y - period * Math.floor(j / cells),
          dx,
          dy,
          width,
          bow,
          strength,
          skew,
        );
      }
    }
  }

  // A long load-bearing fold, its continuation, and shorter buckles share
  // a pinch point. Their opposing signs model ridges and inward valleys.
  for (let i = 0; i < 137; i++) {
    const x = random() * period,
      y = random() * period;
    const side = random() < 0.5 ? -1 : 1;
    const angle = Math.PI * (random() < 0.5 ? 0 : 1) + signed() * (i % 4 === 0 ? 1.56 : 0.58);
    const length = 0.27 + 0.57 * random();
    const width = length * (0.085 + 0.172 * random());
    const strength = (0.38 + 0.59 * random()) * (random() < 0.32 ? -1 : 1);
    knots.push({ x, y, angle, size: width, gain: strength });
    pleat(x, y, angle, length, width, strength);
    pleat(
      x,
      y,
      angle + side * (0.18 + 0.63 * random()),
      length * (0.25 + 0.5 * random()),
      width * (0.18 + 0.49 * random()),
      -strength * 0.81,
    );
    pleat(
      x,
      y,
      angle + Math.PI + signed() * 0.81,
      length * (0.24 + 0.6 * random()),
      width * (0.25 + 0.66 * random()),
      strength * 0.84,
    );
    if (random() < 0.73)
      pleat(x, y, angle - side * (0.53 + random()), length * 0.38, width * 0.27, strength * 0.69);
    if (random() < 0.49)
      pleat(
        x + Math.cos(angle) * length,
        y + Math.sin(angle) * length,
        angle + Math.PI + side * (0.23 + random()),
        length * 0.4,
        width * 0.34,
        -strength * 0.65,
      );
  }
  // Only the main structure bears enough tension to create new folds.
  collectSpines = false;
  // Short kinks and hairline creases fill the quiet space between pleats.
  for (let i = 0; i < 235; i++) {
    const x = random() * period,
      y = random() * period;
    const angle = signed() * Math.PI;
    const length = 0.05 + 0.23 * random(),
      width = length * (0.018 + 0.102 * random());
    const gain = 0.11 + 0.225 * random();
    pleat(x, y, angle, length, width, gain);
    if (i % 2) pleat(x, y, angle + 0.33 * signed(), length * 0.76, width * 0.38, -gain);
  }
  // Short reverse folds form a crushed pocket where several pleats meet.
  // Keep these details local so the taut spans between pockets stay clear.
  for (const { x, y, angle, size, gain } of knots) {
    if (random() < 0.26) continue;
    const direction = angle + signed() * 1.18;
    const reach = 0.033 + size * 0.56;
    const tx = Math.cos(direction) * reach,
      ty = Math.sin(direction) * reach;
    const count = 2 + Math.floor(4 * random());
    for (let i = 0; i < count; i++) {
      const t = signed() * 0.55;
      const span = reach * (0.49 + random());
      const axis = direction + (i % 2 ? Math.PI : 0) + signed() * 1.34;
      pleat(
        x + tx * t,
        y + ty * t,
        axis,
        span,
        span * (0.09 + 0.15 * random()),
        gain * (i % 2 ? -0.57 : 0.68),
      );
    }
  }
  // Trap a small wedge of film on one side of each crossing. Generate
  // these last so changing the fine creases never moves the primary folds.
  const nodes = bins.map(() => [] as number[]);
  for (let i = 0; i < mainSpines.length; i++) {
    const a = mainSpines[i];
    for (let j = 0; j < i; j++) {
      const b = mainSpines[j];
      const hit = crossing(a, b);
      if (!hit) continue;
      const x = hit.x - period * Math.floor(hit.x / period);
      const y = hit.y - period * Math.floor(hit.y / period);
      const local = nodes[bin(Math.floor(x / cellSize), Math.floor(y / cellSize))];
      // Merge tightly packed collisions into one buckle.
      let crowded = false;
      for (let k = 0; k < local.length; k += 4) {
        const distance = (x - local[k]) ** 2 + (y - local[k + 1]) ** 2;
        if (distance < local[k + 2] ** 2 + local[k + 3] ** 2) crowded = true;
      }
      if (crowded) continue;
      const primary = a.width * Math.abs(a.strength) > b.width * Math.abs(b.strength) ? a : b;
      const r = Math.min(0.081, 0.038 + 0.38 * primary.width);
      for (let m = Math.floor((y - r) / cellSize); m <= Math.floor((y + r) / cellSize); m++) {
        for (let n = Math.floor((x - r) / cellSize); n <= Math.floor((x + r) / cellSize); n++) {
          nodes[bin(n, m)].push(
            x - period * Math.floor(n / cells),
            y - period * Math.floor(m / cells),
            -r * primary.ty,
            r * primary.tx,
          );
        }
      }
      const turn = hit.angle - Math.round(hit.angle / Math.PI) * Math.PI;
      const heading = Math.atan2(a.ty, a.tx) + (random() < 0.5 ? Math.PI : 0);
      const length = (0.034 + Math.min(a.width, b.width) * 0.81) * (0.58 + random() * 0.93);
      const axis = heading + turn * (0.23 + random() * 0.47);
      const strength = (Math.abs(a.strength) + Math.abs(b.strength)) * 0.43;
      pleat(x, y, axis, length, length * 0.14, -strength);
      if (random() < 0.69)
        pleat(
          x,
          y,
          axis + turn * (0.09 + 0.26 * random()),
          length * (0.45 + 0.56 * random()),
          length * 0.047,
          strength * 0.89,
        );
    }
  }
  // A header, two RGBA texels per fold, then one per crossing.
  const columns = 1 + Math.max(...bins.map((row, i) => (row.length + nodes[i].length) / 4));
  const pixels = new Float32Array(columns * bins.length * 4);
  bins.forEach((row, index) => {
    const base = index * columns * 4;
    pixels[base] = row.length / 8;
    pixels[base + 1] = nodes[index].length / 4;
    pixels.set(row, base + 4);
    pixels.set(nodes[index], base + 4 + row.length);
  });
  return { columns, rows: bins.length, pixels };
}

export function packagingBuffer(gl: WebGL2RenderingContext, unit: number) {
  let last = -1;
  let capacity = 0;
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1, 1, 0, gl.RGBA, gl.FLOAT, null);
  return {
    update(seed: number) {
      if (seed === last) return;
      const grid = creaseGrid(seed);
      gl.activeTexture(gl.TEXTURE0 + unit);
      // Only grow storage when a seed needs more columns. The per-cell
      // count in column zero bounds every read on subsequent smaller grids.
      if (grid.columns > capacity) {
        capacity = 2 ** Math.ceil(Math.log2(grid.columns));
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, capacity, grid.rows, 0, gl.RGBA, gl.FLOAT, null);
      }
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, grid.columns, grid.rows, gl.RGBA, gl.FLOAT, grid.pixels);
      last = seed;
    },
    dispose() {
      gl.deleteTexture(texture);
    },
  };
}
