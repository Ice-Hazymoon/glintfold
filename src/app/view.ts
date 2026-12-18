type Rect = { x: number; y: number; width: number; height: number };

// Only rasterize the visible window, in full-sheet pixel coordinates. Align
// to even pixels to keep shader derivative quads fixed while the user pans.
export function previewWindow(rect: Rect, view: Rect | null, requested: number, limit: number) {
  const fit = Math.min(requested, limit / Math.max(rect.width, rect.height));
  const whole = {
    width: Math.max(1, Math.round(rect.width * fit)),
    height: Math.max(1, Math.round(rect.height * fit)),
  };
  if (!view) return whole;
  const span = Math.max(view.width, view.height);
  const pad = 0.035 * span;
  const left = Math.max(0, view.x - rect.x - pad);
  const top = Math.max(0, view.y - rect.y - pad);
  const right = Math.min(rect.width, view.x - rect.x + view.width + pad);
  const bottom = Math.min(rect.height, view.y - rect.y + view.height + pad);
  if (right <= left || bottom <= top) return whole;
  const longest = Math.min(Math.max(rect.width, rect.height), span + 2 * pad);
  const scale = Math.min(requested, (limit - 4) / longest);
  const width = Math.max(1, Math.round(rect.width * scale));
  const height = Math.max(1, Math.round(rect.height * scale));
  const x = Math.floor((left * width) / rect.width / 2) * 2;
  const y = Math.floor((top * height) / rect.height / 2) * 2;
  const w = Math.ceil((right * width) / rect.width) - x;
  const h = Math.ceil((bottom * height) / rect.height) - y;
  return { width, height, crop: { x, y, width: w, height: h } };
}

type Size = { width: number; height: number };

// Toolbar and controls float over the full viewport. Keep offsets in CSS px
// relative to Toolcraft's viewport center, even for sub-25% portrait fits.
export function fitSheet(screen: Size, sheet: Size, area: Rect, gap: number) {
  const scale = Math.max(
    0.0001,
    Math.min(4, (area.width - 2 * gap) / sheet.width, (area.height - 2 * gap) / sheet.height),
  );
  const zoom = Math.max(25, Math.floor(scale * 100));
  const offset = {
    x: Math.round(area.x + (area.width - screen.width) / 2),
    y: Math.round(area.y + (area.height - screen.height) / 2),
  };
  return { zoom, offset, sheetScale: Math.min(1, scale * 4) };
}
