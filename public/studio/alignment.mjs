// All coordinates use the full output canvas, independent of viewport zoom.
export function centerPosition(layer, width, height, axis = 'both') {
  return {
    x: axis === 'y' ? layer.x : (width - layer.width) / 2,
    y: axis === 'x' ? layer.y : (height - layer.height) / 2,
  };
}

export function snapToCenter(layer, width, height, viewScale = 1, enabled = true) {
  const target = centerPosition(layer, width, height);
  const threshold = 6 / Math.max(.001, viewScale);
  const x = enabled && Math.abs(layer.x - target.x) <= threshold;
  const y = enabled && Math.abs(layer.y - target.y) <= threshold;
  return {x: x ? target.x : layer.x, y: y ? target.y : layer.y, guides: {x, y}};
}
