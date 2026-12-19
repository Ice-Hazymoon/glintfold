import { track } from "./analytics";
import { t } from "./i18n";
import { strokeBuffer } from "./strokes";
import { sampling } from "./sampling";
import type { ToolcraftProductExportFrameContext } from "@/toolcraft/runtime";
import {
  defaults,
  fittedImage,
  foldPattern,
  getArt,
  presets,
  splitPercent,
  type Art,
  type Values,
} from "./film";
import { packagingBuffer } from "./packaging";
import plastic from "./plastic.frag?raw";
import packaging from "./packaging.glsl?raw";

const fragment = plastic + "\n" + packaging;

const vertex = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  gl_Position = vec4(p, 0., 1.);
}`;

function compile(gl: WebGL2RenderingContext) {
  const program = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) ?? t("着色器无法编译"));
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? t("着色器无法链接"));
  }
  gl.useProgram(program);
  return program;
}

function randomGrid() {
  const bytes = new Uint8Array(256 * 256 * 2);
  let state = 16548912;
  for (let i = 0; i < bytes.length; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    bytes[i] = state >>> 24;
  }
  return bytes;
}

async function loadImage(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

type Frame = {
  values: Values;
  art: Art | null;
  exporting?: boolean;
  layer?: boolean;
  crop?: { x: number; y: number; width: number; height: number };
  width: number;
  height: number;
  aspect: number;
};
const RAD = Math.PI / 180;

export function makeRenderer(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    depth: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
  });
  if (!context) throw new Error(t("请开启浏览器硬件加速，或使用支持 WebGL 2 的浏览器。"));
  const gl = context;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const software =
    info && /swiftshader|llvmpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const limited = (memory ?? 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4;
  const mobile = matchMedia("(pointer: coarse)").matches;
  const small = limited || mobile;
  const program = compile(gl);
  const loc = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!loc.has(name)) loc.set(name, gl.getUniformLocation(program, "u" + name));
    return loc.get(name)!;
  };
  const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  let disposed = false;
  const textures = ["Art", "Noise"].map((name, i) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(u(name), i);
    const wrap = i === 0 ? gl.CLAMP_TO_EDGE : gl.REPEAT;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (i === 1) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, 256, 256, 0, gl.RG, gl.UNSIGNED_BYTE, randomGrid());
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    return texture;
  });

  async function upload(image: HTMLImageElement, index: number, current: () => boolean) {
    if (disposed) return;
    let source: HTMLImageElement | ImageBitmap = image;
    const factor = maxSize / Math.max(image.width, image.height);
    if (factor < 1) {
      source = await createImageBitmap(image, {
        resizeWidth: Math.max(1, Math.round(image.width * factor)),
        resizeHeight: Math.max(1, Math.round(image.height * factor)),
      });
    }
    if (!disposed && current()) {
      gl.activeTexture(gl.TEXTURE0 + index);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    if (source instanceof ImageBitmap) source.close();
  }

  const pouch = packagingBuffer(gl, 3);
  gl.uniform1i(u("Pleats"), 3);
  const strokes = strokeBuffer(gl, 2);
  gl.uniform1i(u("Strokes"), 2);
  let photo: [number, number] = [1, 1];
  let preview: Frame | null = null;

  function slot(index: number) {
    let pending: Promise<void> = Promise.resolve();
    let generation = 0;
    let loaded = "",
      expected = "",
      source: string | undefined;
    return {
      get loaded() {
        return loaded;
      },
      get pending() {
        return pending;
      },
      load(ref: string, url?: string) {
        if (ref === expected && (ref === loaded || url === source)) return pending;
        expected = ref;
        source = url;
        const revision = ++generation;
        loaded = "";
        if (!ref || !url) return (pending = Promise.resolve());
        return (pending = loadImage(url)
          .then(async (img) => {
            if (disposed || revision !== generation) return;
            await upload(img, index, () => revision === generation);
            if (disposed || revision !== generation) return;
            if (index === 0) photo = [img.naturalWidth, img.naturalHeight];
            loaded = ref;
          })
          .catch((reason: unknown) => {
            if (revision === generation) expected = "";
            throw reason;
          }));
      },
    };
  }
  const image = slot(0);

  const aa = sampling(gl, small ? 1536 : 3072);
  let thumbnailStrip: HTMLCanvasElement | null = null;

  let layoutSeed = -1,
    layoutPreset = -1;
  function draw(
    frame: Frame,
    x = frame.crop?.x ?? 0,
    y = frame.crop?.y ?? 0,
    w = frame.crop?.width ?? frame.width,
    h = frame.crop?.height ?? frame.height,
    thumbnailOffset?: number,
  ) {
    const { width, height, values, art, aspect } = frame;
    if (disposed || gl.isContextLost()) throw new Error(t("图形上下文已中断，请刷新页面。"));
    // Shrink before growing: switching between portrait and landscape tiles
    // must not briefly allocate the larger of both dimensions.
    if (canvas.width > w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    if (canvas.width !== w) canvas.width = w;
    const shape: [number, number] = [Math.max(aspect, 1), Math.max(1, 1 / aspect)];
    const param = (key: keyof typeof defaults) => Number(values["film." + key] ?? defaults[key]);
    const mode = values["preview.mode"];
    const preset = Math.max(
      0,
      presets.findIndex(([key]) => key === values["film.preset"]),
    );
    const edge = preset === 0 || preset === 5 ? param("edge") / 100 : 0;
    const angle = art?.angle ?? 0;
    const fit = fittedImage(
      shape,
      photo,
      angle,
      edge * 0.066,
      preset === 5,
      values["art.fit"] === "cover",
    );
    gl.uniform2f(u("Shape"), ...shape);
    gl.uniform2f(u("ImageScale"), ...fit);
    gl.uniform1i(u("HasArt"), art && art.ref === image.loaded ? 1 : 0);
    gl.uniform2f(u("Flip"), art?.flipX ? -1 : 1, art?.flipY ? -1 : 1);
    gl.uniform1f(u("Rotation"), angle * RAD);
    gl.uniform1i(u("Layer"), frame.layer ? 1 : 0);
    gl.uniform1i(u("Mode"), mode === "texture" ? 1 : mode === "original" ? 2 : 0);
    gl.uniform1f(u("Split"), mode === "split" ? splitPercent(values["preview.split"]) / 100 : 1);
    gl.uniform1i(u("Preset"), preset);
    const seed = param("seed");
    if (values["film.preset"] === "pouch") {
      pouch.update(seed);
      gl.uniform2f(u("Pouch"), param("diffusion") / 100, param("grain") / 100);
    }
    if (seed !== layoutSeed || preset !== layoutPreset) {
      layoutSeed = seed;
      layoutPreset = preset;
      const folds = foldPattern(seed, preset);
      gl.uniform4fv(u("Variation"), folds.variation);
      gl.uniform4fv(u("Primary"), folds.primary);
      gl.uniform4fv(u("Secondary"), folds.secondary);
      gl.uniform4fv(u("Supports"), folds.supports);
      gl.uniform2f(
        u("Seed"),
        (seed * 1.7183 + preset * 37.41) % 211,
        (seed * 5.9281 + preset * 21.13) % 239,
      );
    }
    gl.uniform1f(u("Angle"), param("angle") * RAD);
    gl.uniform1f(u("Light"), param("light") * RAD);
    gl.uniform1f(u("Tension"), param("tension") / 100);
    gl.uniform1f(u("Detail"), param("detail") / 100);
    gl.uniform1f(u("Density"), param("density") / 100);
    gl.uniform1f(u("Amount"), param("intensity") / 100);
    gl.uniform1f(u("Gloss"), param("gloss") / 100);
    gl.uniform1f(u("Refract"), param("refraction") / 100);
    gl.uniform1f(u("Edge"), edge);
    gl.uniform1f(u("Seal"), param("seal") / 100);
    gl.uniform1f(u("Contact"), param("contact") / 100);
    gl.uniform3f(
      u("Grade"),
      art?.url ? param("brightness") / 100 : 0,
      art?.url ? param("saturation") / 100 : 0,
      art?.url ? param("contrast") / 100 : 0,
    );
    const tint = parseInt(String(values["film.tint"] ?? defaults.tint).slice(1), 16);
    gl.uniform3f(u("Tint"), (tint >> 16) / 255, ((tint >> 8) & 255) / 255, (tint & 255) / 255);
    gl.uniform1i(u("PullCount"), strokes.update(values["film.pulls"], shape));
    const quality = !frame.exporting || mode === "original" ? "off" : values["film.aa"];
    aa.draw(w, h, quality, (scale, dx, dy, tw, th) => {
      if (thumbnailOffset !== undefined) gl.viewport(thumbnailOffset, 0, width, height);
      gl.uniform2f(u("Resolution"), width * scale, height * scale);
      gl.uniform2f(u("Origin"), (x + dx) * scale, (y + dy) * scale);
      gl.uniform2f(u("Tile"), tw * scale, th * scale);
      gl.uniform1f(u("Filter"), scale === 4 ? 0.98 : scale === 2 ? 0.68 : 0.49);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
  }

  return {
    liveLimit: software ? 480 : limited ? 640 : mobile ? 800 : 1152,
    previewLimit: Math.min(maxSize, limited ? 1440 : mobile ? 1920 : software ? 2048 : 2880),
    loadArt: image.load,
    thumbnails(targets: NodeListOf<HTMLCanvasElement>) {
      if (!targets.length) return;
      const { width, height } = targets[0];
      const stripWidth = width * presets.length;
      if (!thumbnailStrip || thumbnailStrip.width !== stripWidth || thumbnailStrip.height !== height) {
        // Queue all preset viewports before copying back to a single 2D surface.
        // Subtract each viewport's left edge from gl_FragCoord in uOrigin.
        const strip = document.createElement("canvas");
        strip.width = stripWidth;
        strip.height = height;
        const context = strip.getContext("2d");
        if (!context) return;
        try {
          presets.forEach(([key], index) => {
            const offset = width * index;
            draw(
              {
                width,
                height,
                aspect: width / height,
                art: null,
                values: { "preview.mode": "texture", "film.preset": key },
              },
              -offset,
              0,
              stripWidth,
              height,
              offset,
            );
          });
          context.drawImage(canvas, 0, 0);
          thumbnailStrip = strip;
        } finally {
          if (preview) draw(preview);
          else gl.clear(gl.COLOR_BUFFER_BIT);
        }
      }
      for (const target of targets) {
        const index = presets.findIndex(([key]) => key === target.dataset.preset);
        const context = target.getContext("2d");
        if (index < 0 || !context) continue;
        context.clearRect(0, 0, width, height);
        context.drawImage(thumbnailStrip, index * width, 0, width, height, 0, 0, width, height);
      }
    },
    preview(frame: Frame) {
      preview = frame;
      const { width, height, crop } = frame;
      Object.assign(canvas.style, {
        left: (crop ? (100 * crop.x) / width : 0) + "%",
        top: (crop ? (100 * crop.y) / height : 0) + "%",
        width: (crop ? (100 * crop.width) / width : 100) + "%",
        height: (crop ? (100 * crop.height) / height : 100) + "%",
      });
      draw(frame);
    },
    async exportFrame(
      { context, frame, state, pixelRatio, signal }: ToolcraftProductExportFrameContext,
      layer = false,
    ) {
      await image.pending;
      signal.throwIfAborted();
      const { values } = state;
      const art = getArt(values, state.mediaAssets);
      if (art && art.ref !== image.loaded) {
        throw new Error(t("请等预览加载后再导出。"));
      }
      const width = Math.max(1, Math.round(frame.width * pixelRatio));
      const height = Math.max(1, Math.round(frame.height * pixelRatio));
      const output = {
        width,
        height,
        aspect: frame.width / frame.height,
        art,
        values,
        layer,
        exporting: true,
      };
      const tile = Math.min(small ? 768 : 1536, maxSize);
      // The shader works in full-frame coordinates. Large exports never depend
      // on the zoom level or the maximum size of a single WebGL framebuffer.
      context.save();
      try {
        context.translate(frame.x, frame.y);
        context.scale(frame.width / width, frame.height / height);
        for (let y = 0; y < height; y += tile) {
          for (let x = 0; x < width; x += tile) {
            signal.throwIfAborted();
            draw(output, x, y, Math.min(tile, width - x), Math.min(tile, height - y));
            context.drawImage(canvas, x, y);
          }
        }
      } finally {
        context.restore();
        aa.release();
        if (preview && !disposed) draw(preview);
      }
      track(
        "film_export_rendered",
        layer ? "overlay" : values["export.image.format"] === "jpg" ? "jpg" : "png",
      );
    },
    dispose() {
      disposed = true;
      textures.forEach((texture) => gl.deleteTexture(texture));
      thumbnailStrip = null;
      aa.dispose();
      strokes.dispose();
      pouch.dispose();
      gl.deleteProgram(program);
    },
  };
}

export type Renderer = ReturnType<typeof makeRenderer>;
