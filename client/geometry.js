(function (root, factory) {
  const geometry = factory();
  if (typeof module === 'object' && module.exports) module.exports = geometry;
  else root.VectorForgeGeometry = geometry;
})(this, function () {
  'use strict';

  function emptyPoint(x, y) {
    return { x, y, inX: 0, inY: 0, outX: 0, outY: 0 };
  }

  function roundedRect(x, y, width, height, radius) {
    const w = Math.abs(width), h = Math.abs(height);
    const left = width < 0 ? x + width : x, top = height < 0 ? y + height : y;
    const r = Math.min(Math.max(0, Number(radius) || 0), w / 2, h / 2);
    if (!r) return [emptyPoint(left, top), emptyPoint(left + w, top), emptyPoint(left + w, top + h), emptyPoint(left, top + h)];
    const k = .5522847498;
    return [
      { x: left + r, y: top, inX: -r * k, inY: 0, outX: r * k, outY: 0 },
      { x: left + w - r, y: top, inX: -r * k, inY: 0, outX: 0, outY: r * k },
      { x: left + w, y: top + r, inX: -r * k, inY: 0, outX: 0, outY: r * k },
      { x: left + w, y: top + h - r, inX: 0, inY: -r * k, outX: -r * k, outY: 0 },
      { x: left + w - r, y: top + h, inX: 0, inY: -r * k, outX: -r * k, outY: 0 },
      { x: left + r, y: top + h, inX: r * k, inY: 0, outX: 0, outY: -r * k },
      { x: left, y: top + h - r, inX: r * k, inY: 0, outX: 0, outY: -r * k },
      { x: left, y: top + r, inX: 0, inY: r * k, outX: r * k, outY: 0 }
    ];
  }

  function regularPolygon(cx, cy, rx, ry, count, star) {
    const vertices = [], sides = Math.max(3, Math.floor(Number(count) || 3));
    const total = sides * (star ? 2 : 1);
    for (let i = 0; i < total; i++) {
      const angle = -Math.PI / 2 + i * Math.PI * 2 / total;
      const scale = star && i % 2 ? .42 : 1;
      vertices.push(emptyPoint(cx + Math.cos(angle) * rx * scale, cy + Math.sin(angle) * ry * scale));
    }
    return vertices;
  }

  function primitiveFromDrag(tool, start, end, radius) {
    const x = Math.min(start.x, end.x), y = Math.min(start.y, end.y);
    const width = Math.abs(end.x - start.x), height = Math.abs(end.y - start.y);
    if (tool === 'rect') return { points: roundedRect(x, y, width, height, radius), name: 'Rectangle' };
    if (tool === 'ellipse') {
      const points = [];
      for (let i = 0; i < 48; i++) {
        const angle = i * Math.PI * 2 / 48;
        const rx = width / 2, ry = height / 2, k = 4 / 3 * Math.tan(Math.PI / 48);
        const px = x + rx + Math.cos(angle) * rx, py = y + ry + Math.sin(angle) * ry;
        const tx = -Math.sin(angle) * rx * k, ty = Math.cos(angle) * ry * k;
        points.push({ x: px, y: py, inX: -tx, inY: -ty, outX: tx, outY: ty });
      }
      return { points, name: 'Ellipse' };
    }
    return { points: regularPolygon(x + width / 2, y + height / 2, width / 2, height / 2, 5, true), name: 'Star' };
  }

  function fitSize(width, height, availableWidth, availableHeight, zoom) {
    const aspect = width / height;
    const fitWidth = availableWidth / availableHeight > aspect ? availableHeight * aspect : availableWidth;
    const fitHeight = fitWidth / aspect;
    const scale = Number(zoom) || 1;
    return { width: fitWidth * scale, height: fitHeight * scale, fitWidth, fitHeight };
  }

  return { roundedRect, regularPolygon, primitiveFromDrag, fitSize };
});
