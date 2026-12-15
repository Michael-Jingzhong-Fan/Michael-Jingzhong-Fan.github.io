export function cropRectangle(
  width: number,
  height: number,
  ratio: number,
  zoom: number,
  x: number,
  y: number,
) {
  if (
    ![width, height, ratio, zoom, x, y].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0 ||
    ratio <= 0
  )
    throw Error('Invalid crop dimensions');
  const w = Math.min(width, height * ratio) / Math.max(1, Math.min(4, zoom)),
    h = w / ratio;
  return {
    x: ((width - w) * Math.max(0, Math.min(100, x))) / 100,
    y: ((height - h) * Math.max(0, Math.min(100, y))) / 100,
    width: w,
    height: h,
  };
}

/** Quarter turns preserve the complete image before a crop is applied. */
export function rotatedImageSize(width: number, height: number, quarterTurns: number) {
  return Math.abs(quarterTurns % 2) === 1 ? { width: height, height: width } : { width, height };
}

export function cropOutputSize(width: number, height: number) {
  const scale = Math.min(1, 1200 / width, 1200 / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
