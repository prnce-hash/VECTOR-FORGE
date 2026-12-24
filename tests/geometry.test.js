const assert = require("node:assert/strict");
const test = require("node:test");
const geometry = require("../client/geometry.js");

test("dragged rectangles normalize reverse direction and clamp corner radius", () => {
  const shape = geometry.primitiveFromDrag("rect", { x: 90, y: 70 }, { x: 10, y: 20 }, 100);
  assert.equal(shape.name, "Rectangle");
  assert.equal(shape.points.length, 8);
  assert.equal(Math.min(...shape.points.map(point => point.x)), 10);
  assert.equal(Math.max(...shape.points.map(point => point.x)), 90);
  assert.equal(Math.min(...shape.points.map(point => point.y)), 20);
  assert.equal(Math.max(...shape.points.map(point => point.y)), 70);
  assert.equal(shape.points[0].x, 35);
  assert.equal(shape.points[0].y, 20);
  assert.equal(shape.points[1].inX, -25 * 0.5522847498);
  assert.equal(shape.points[1].outY, 25 * 0.5522847498);
  assert.equal(shape.points[4].inY, -25 * 0.5522847498);
});

test("ellipse drawing produces a closed smooth path with paired tangents", () => {
  const shape = geometry.primitiveFromDrag("ellipse", { x: 20, y: 30 }, { x: 220, y: 130 }, 0);
  assert.equal(shape.name, "Ellipse");
  assert.equal(shape.points.length, 48);
  assert.ok(shape.points.every(point => Number.isFinite(point.inX) && Number.isFinite(point.outY)));
  assert.notEqual(shape.points[0].outY, 0);
  assert.ok(Math.abs(shape.points[0].outY - 50 * (4 / 3 * Math.tan(Math.PI / 48))) < 1e-10);
});

test("fit size contains portrait and landscape compositions and zoom scales from fit", () => {
  const portrait = geometry.fitSize(1080, 1920, 600, 400, 1);
  assert.ok(portrait.width <= 600 && portrait.height <= 400);
  assert.ok(Math.abs(portrait.width / portrait.height - 1080 / 1920) < .001);
  const zoomed = geometry.fitSize(1920, 1080, 600, 400, 2);
  assert.equal(zoomed.width, 1200);
  assert.equal(zoomed.height, 675);
});
