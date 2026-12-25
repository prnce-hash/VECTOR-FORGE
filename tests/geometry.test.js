const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const geometry = require("../client/geometry.js");

test("dragged rectangles normalize reverse direction and clamp corner radius", () => {
  const shape = geometry.primitiveFromDrag("rect", { x: 90, y: 70 }, { x: 10, y: 20 }, 100);
  assert.equal(shape.name, "Rectangle");
  assert.equal(shape.points.length, 8);
  assert.equal(Math.min(...shape.points.map(point => point.x)), 10);
  assert.equal(Math.max(...shape.points.map(point => point.x)), 90);
  assert.equal(Math.min(...shape.points.map(point => point.y)), 20);
  assert.equal(Math.max(...shape.points.map(point => point.y)), 70);
  const k = 0.5522847498;
  const r = 25;
  assert.deepEqual(shape.points, [
    { x: 35, y: 20, inX: -r * k, inY: 0, outX: 0, outY: 0 },
    { x: 65, y: 20, inX: 0, inY: 0, outX: r * k, outY: 0 },
    { x: 90, y: 45, inX: 0, inY: -r * k, outX: 0, outY: 0 },
    { x: 90, y: 45, inX: 0, inY: 0, outX: 0, outY: r * k },
    { x: 65, y: 70, inX: r * k, inY: 0, outX: 0, outY: 0 },
    { x: 35, y: 70, inX: 0, inY: 0, outX: -r * k, outY: 0 },
    { x: 10, y: 45, inX: 0, inY: r * k, outX: 0, outY: 0 },
    { x: 10, y: 45, inX: 0, inY: 0, outX: 0, outY: -r * k }
  ]);
});

test("UMD wrapper assigns root.VectorForgeGeometry even when module.exports is present", () => {
  const source = fs.readFileSync(path.join(__dirname, "../client/geometry.js"), "utf8");
  const mod = { exports: {} };
  const sandbox = { module: mod, exports: mod.exports };
  vm.runInNewContext(source, sandbox);
  assert.ok(mod.exports);
  assert.equal(typeof mod.exports.roundedRect, "function");
  assert.equal(sandbox.VectorForgeGeometry, mod.exports);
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
