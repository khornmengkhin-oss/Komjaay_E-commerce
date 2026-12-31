function clamp(value, minimum, maximum, fallback) {
  const number = Number(value);
  return Number.isFinite(number)
    ? Math.max(minimum, Math.min(maximum, Math.round(number)))
    : fallback;
}

export function getProductImageFraming(product) {
  return {
    x: clamp(product?.image_position_x, 0, 100, 50),
    y: clamp(product?.image_position_y, 0, 100, 50),
    zoom: clamp(product?.image_zoom, 100, 200, 100),
  };
}

export function getProductImageFramingStyle(product, objectFit) {
  const { x, y, zoom } = getProductImageFraming(product);
  const translationX = ((50 - x) * (zoom - 100)) / 100;
  const translationY = ((50 - y) * (zoom - 100)) / 100;

  return {
    objectFit: objectFit ?? (product?.image_url ? "cover" : "contain"),
    objectPosition: `${x}% ${y}%`,
    transform: `translate(${translationX}%, ${translationY}%) scale(${zoom / 100})`,
  };
}
