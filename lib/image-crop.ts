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
