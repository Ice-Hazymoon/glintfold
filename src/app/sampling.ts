// A large export is split twice: the host receives moderate canvas tiles,
// then the GPU can supersample each tile with bounded scratch memory.
function target(gl: WebGL2RenderingContext) {
  const buffer = gl.createFramebuffer();
  const surface = gl.createRenderbuffer();
  let capacityX = 0,
    capacityY = 0;
  return {
    buffer,
    ensure(width: number, height: number) {
      if (!buffer || !surface) return false;
      if (width <= capacityX && height <= capacityY) return true;
      const w = Math.max(width, capacityX);
      const h = Math.max(height, capacityY);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.bindRenderbuffer(gl.RENDERBUFFER, surface);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, surface);
      const ok =
        gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE &&
        gl.getRenderbufferParameter(gl.RENDERBUFFER, gl.RENDERBUFFER_WIDTH) === w &&
        gl.getRenderbufferParameter(gl.RENDERBUFFER, gl.RENDERBUFFER_HEIGHT) === h;
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      capacityX = ok ? w : 0;
      capacityY = ok ? h : 0;
      return ok;
    },
    release() {
      if (!capacityX || !surface) return;
      gl.bindRenderbuffer(gl.RENDERBUFFER, surface);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      capacityX = capacityY = 0;
    },
    dispose() {
      gl.deleteRenderbuffer(surface);
      gl.deleteFramebuffer(buffer);
    },
  };
}

type RenderRegion = (scale: number, x: number, y: number, width: number, height: number) => void;

export function sampling(gl: WebGL2RenderingContext, budget: number) {
  const high = target(gl);
  const half = target(gl);
  // At most 45 MiB of persistent RGBA8 storage for both targets combined.
  const limit = Math.min(budget, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  function resolve(
    input: WebGLFramebuffer | null,
    output: WebGLFramebuffer | null,
    w: number,
    h: number,
    x = 0,
    y = 0,
  ) {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, input);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, output);
    // Exact 2:1 reduction integrates four premultiplied samples per output pixel.
    gl.blitFramebuffer(0, 0, w * 2, h * 2, x, y, x + w, y + h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
  }
  return {
    draw(width: number, height: number, quality: unknown, render: RenderRegion) {
      let scale = quality === "16x" ? 4 : quality === "off" ? 1 : 2;
      if (scale === 4 && !half.ensure(Math.min(width * 2, limit / 2), Math.min(height * 2, limit / 2))) {
        scale = 2;
      }
      if (scale > 1 && !high.ensure(Math.min(width * scale, limit), Math.min(height * scale, limit))) {
        scale = 1;
      }
      if (scale === 1) {
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        render(1, 0, 0, width, height);
        return;
      }
      const step = Math.floor(limit / scale);
      try {
        for (let y = 0; y < height; y += step) {
          for (let x = 0; x < width; x += step) {
            const w = Math.min(width - x, step),
              h = Math.min(height - y, step);
            gl.bindFramebuffer(gl.FRAMEBUFFER, high.buffer);
            gl.viewport(0, 0, w * scale, h * scale);
            render(scale, x, y, w, h);
            if (scale === 4) resolve(high.buffer, half.buffer, w * 2, h * 2);
            resolve(scale === 4 ? half.buffer : high.buffer, null, w, h, x, height - y - h);
          }
        }
      } finally {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
    },
    release() {
      high.release();
      half.release();
    },
    dispose() {
      high.dispose();
      half.dispose();
    },
  };
}
