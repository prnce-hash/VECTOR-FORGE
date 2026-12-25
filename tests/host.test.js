const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const hostSource = fs.readFileSync(path.join(__dirname, "..", "host", "host.jsx"), "utf8")
  .replace(/^#target.*[\r\n]+/, "");

function createEnvironment(options) {
  const stats = {
    began: 0, ended: 0, failShape: !!(options && options.failShape),
    failViewerOpen: !!(options && options.failViewerOpen), viewerOpenCount: 0, comps: []
  };
  let project;
  let nextCompId = 1;

  function makeLayer(index) {
    function staticProperty(value) {
      return {
        value,
        numKeys: 0,
        dimensionsSeparated: false,
        expressionEnabled: false,
        setValue(next) { this.value = next; }
      };
    }
    const shapes = [];
    const vectorContent = {
      numProperties: 0,
      items: [],
      property(index) { return this.items[index - 1] || null; },
      addProperty(matchName) {
        const prop = {
          matchName,
          value: null,
          property() {
            return {
              setValue(next) {
                prop.value = next;
                if (matchName === "ADBE Vector Shape - Group") shapes.push(next);
              }
            };
          }
        };
        this.items.push(prop);
        this.numProperties = this.items.length;
        return prop;
      }
    };
    const vectorGroup = {
      matchName: "ADBE Vector Group",
      property(matchName) { return matchName === "ADBE Vectors Group" ? vectorContent : null; }
    };
    const rootVectors = {
      numProperties: 0,
      items: [],
      property(index) { return this.items[index - 1] || null; },
      addProperty() {
        this.items.push(vectorGroup);
        this.numProperties = this.items.length;
        return vectorGroup;
      }
    };
    const transformProperties = {
      "ADBE Position": staticProperty([0, 0]),
      "ADBE Scale": staticProperty([100, 100]),
      "ADBE Rotate Z": staticProperty(0),
      "ADBE Opacity": staticProperty(100)
    };
    const textDocument = staticProperty({ fontSize: 36, applyFill: true, fillColor: [1, 1, 1], text: "" });
    const textProperties = {
      property(matchName) {
        return matchName === "ADBE Text Document" ? textDocument : null;
      }
    };
    const transform = {
      property(matchName) {
        return transformProperties[matchName] || null;
      }
    };
    return {
      index,
      name: "Layer " + index,
      enabled: true,
      locked: false,
      selected: false,
      parent: null,
      _shapes: shapes,
      property(matchName) {
        if (matchName === "ADBE Root Vectors Group") return rootVectors;
        if (matchName === "ADBE Transform Group") return transform;
        if (matchName === "ADBE Text Properties") return textProperties;
        return null;
      }
    };
  }

  function CompItem(name, width, height, frameRate) {
    this.name = name || "Test Comp";
    this.id = nextCompId++;
    this.width = width || 1920;
    this.height = height || 1080;
    this.frameRate = frameRate || 30;
    this.bgColor = [0, 0, 0];
    this.layers = {
      items: [],
      addShape() {
        if (stats.failShape) throw new Error("mock shape failure");
        const layer = makeLayer(this.items.length + 1);
        this.items.push(layer);
        this._owner.numLayers = this.items.length;
        return layer;
      },
      addText(text) {
        const layer = makeLayer(this.items.length + 1);
        const documentProperty = layer.property("ADBE Text Properties").property("ADBE Text Document");
        documentProperty.value.text = text;
        this.items.push(layer);
        this._owner.numLayers = this.items.length;
        return layer;
      },
      byIndex(index) { return this.items[index - 1] || null; },
      _owner: this
    };
    this.numLayers = 0;
    this.layer = index => this.layers.byIndex(index);
    this.selectedLayers = [];
    this.openInViewer = () => {
      if (stats.failViewerOpen) throw new Error("mock viewer failure");
      project.activeItem = this;
      stats.viewerOpenCount++;
    };
  }

  const initialComp = new CompItem("Test Comp", 1920, 1080, 30);
  stats.comps.push(initialComp);
  project = {
    activeItem: initialComp,
    numItems: 1,
    item(index) { return stats.comps[index - 1] || null; },
    items: {
      addComp(name, width, height, pixelAspect, duration, frameRate) {
        const comp = new CompItem(name, width, height, frameRate);
        comp.duration = duration;
        comp.pixelAspect = pixelAspect;
        stats.comps.push(comp);
        project.numItems = stats.comps.length;
        return comp;
      }
    }
  };
  const context = {
    app: {
      project,
      beginUndoGroup() { stats.began++; },
      endUndoGroup() { stats.ended++; }
    },
    CompItem,
    Shape: function Shape() {},
    Number,
    Math,
    Object,
    String,
    parseInt,
    isFinite
  };
  if (options && options.omitJSON) {
    context.JSON = undefined;
  } else {
    context.JSON = JSON;
  }
  vm.createContext(context);
  vm.runInContext(hostSource, context);
  return { context, stats };
}

test("sync rejects empty artwork before opening an undo group", () => {
  const env = createEnvironment();
  const message = env.context.VF_sync(JSON.stringify({ items: [] }));
  assert.match(message, /VectorForge sync error: Error: Artwork must contain/);
  assert.equal(env.stats.began, 0);
  assert.equal(env.stats.ended, 0);
});

test("shape creation validates data and closes its undo group", () => {
  const env = createEnvironment();
  const response = JSON.parse(env.context.VF_createShapeLayer(JSON.stringify({
    kind: "rectangle", width: 320, height: 180, fill: "#7668f5", name: "Test Rectangle"
  })));
  assert.equal(response.success, true);
  assert.equal(response.layer.name, "Test Rectangle");
  assert.equal(env.stats.began, 1);
  assert.equal(env.stats.ended, 1);
});

test("shape creation reports host failure and still closes its undo group", () => {
  const env = createEnvironment({ failShape: true });
  const response = JSON.parse(env.context.VF_createShapeLayer(JSON.stringify({
    kind: "rectangle", width: 100, height: 80, fill: "#ffffff"
  })));
  assert.match(response.error, /mock shape failure/);
  assert.equal(env.stats.began, 1);
  assert.equal(env.stats.ended, 1);
});

test("text creation preserves Unicode content, applies requested style, and centers layer", () => {
  const env = createEnvironment();
  const response = JSON.parse(env.context.VF_createTextLayer(JSON.stringify({
    text: "Motion 测试 ✨", fontSize: 84, fill: "#abcdef"
  })));
  assert.equal(response.success, true);
  assert.equal(response.layer.name, "Motion 测试 ✨");
  assert.deepEqual(response.layer.transform.position, [960, 540]);
  assert.equal(env.stats.began, 1);
  assert.equal(env.stats.ended, 1);
});

test("invalid composition dimensions fail before any project mutation", () => {
  const env = createEnvironment();
  const response = JSON.parse(env.context.VF_createComp(JSON.stringify({
    name: "Invalid", width: 0, height: 1080, frameRate: 30, duration: 10
  })));
  assert.match(response.error, /Width must be/);
  assert.equal(env.stats.began, 0);
  assert.equal(env.stats.ended, 0);
});

test("composition creation opens the new comp in the AE viewer", () => {
  const env = createEnvironment();
  const response = JSON.parse(env.context.VF_createComp(JSON.stringify({
    name: "New Motion Comp", width: 1080, height: 1920, frameRate: 30, duration: 10
  })));
  assert.equal(response.success, true);
  assert.equal(response.viewerOpened, true);
  assert.equal(response.comp.name, "New Motion Comp");
  assert.equal(response.comp.width, 1080);
  assert.equal(env.context.app.project.activeItem.name, "New Motion Comp");
  assert.equal(env.stats.viewerOpenCount, 1);
  assert.equal(env.stats.began, 1);
  assert.equal(env.stats.ended, 1);
});

test("composition creation reports viewer failure without claiming it opened", () => {
  const env = createEnvironment({ failViewerOpen: true });
  const response = JSON.parse(env.context.VF_createComp(JSON.stringify({
    name: "Viewer Failure", width: 1080, height: 1080, frameRate: 30, duration: 10
  })));
  assert.equal(response.success, true);
  assert.equal(response.viewerOpened, false);
  assert.match(response.warning, /could not open it in the Composition viewer/);
  assert.equal(response.comp.name, "Viewer Failure");
  assert.equal(env.stats.began, 1);
  assert.equal(env.stats.ended, 1);
});

test("AE transform updates are undoable and reject invalid opacity", () => {
  const env = createEnvironment();
  const created = JSON.parse(env.context.VF_createShapeLayer(JSON.stringify({
    kind: "rectangle", width: 100, height: 80, fill: "#ffffff"
  })));
  assert.equal(created.success, true);
  const response = JSON.parse(env.context.VF_setLayerTransform(JSON.stringify({
    index: 1, position: [500, 300], scale: [125, 125], rotation: 12, opacity: 80
  })));
  assert.equal(response.success, true);
  assert.deepEqual(response.layer.transform.position, [500, 300]);
  assert.deepEqual(response.layer.transform.scale, [125, 125]);
  assert.equal(response.layer.transform.rotation, 12);
  assert.equal(response.layer.transform.opacity, 80);
  assert.equal(env.stats.began, 2);
  assert.equal(env.stats.ended, 2);

  const invalid = JSON.parse(env.context.VF_setLayerTransform(JSON.stringify({
    index: 1, opacity: 150
  })));
  assert.match(invalid.error, /Opacity must be/);
  assert.equal(env.stats.began, 2);
  assert.equal(env.stats.ended, 2);
});

test("ES3 JSON polyfill supports comp and layer actions when global JSON is absent", () => {
  const env = createEnvironment({ omitJSON: true });
  assert.equal(typeof env.context.JSON, "object");
  assert.equal(typeof env.context.JSON.parse, "function");
  assert.equal(typeof env.context.JSON.stringify, "function");
  assert.notEqual(env.context.JSON, JSON);

  const compInfo = JSON.parse(env.context.VF_getCompInfo());
  assert.equal(compInfo.name, "Test Comp");
  assert.equal(compInfo.width, 1920);
  assert.equal(compInfo.height, 1080);

  const createdComp = JSON.parse(env.context.VF_createComp(JSON.stringify({
    name: "ES3 \"Comp\"\nTest", width: 1280, height: 720, frameRate: 24, duration: 5
  })));
  assert.equal(createdComp.success, true);
  assert.equal(createdComp.comp.name, "ES3 \"Comp\"\nTest");

  const createdShape = JSON.parse(env.context.VF_createShapeLayer(JSON.stringify({
    kind: "rectangle", width: 200, height: 100, fill: "#ff8800", name: "ES3 Rect"
  })));
  assert.equal(createdShape.success, true);
  assert.equal(createdShape.layer.name, "ES3 Rect");

  const listed = JSON.parse(env.context.VF_listLayers());
  assert.equal(listed.layers.length, 1);
  assert.equal(listed.layers[0].name, "ES3 Rect");
  assert.deepEqual(listed.layers[0].transform.position, [640, 360]);

  // Verify undefined omission in objects and null conversion in arrays / non-finite numbers
  assert.equal(env.context.JSON.stringify({ a: 1, b: undefined, c: [1, undefined, NaN, Infinity, null, true, false] }),
    '{"a":1,"c":[1,null,null,null,null,true,false]}');
  assert.deepEqual(JSON.parse(JSON.stringify(env.context.JSON.parse('{"unicode":"\\u0041\\u00e9","escaped":"a\\nb\\t\\\\\\""}'))),
    { unicode: "A\u00e9", escaped: "a\nb\t\\\"" });
});

test("VF_collectPaths imports a moved layer's shape vertices at y-down canvas coordinates", () => {
  const env = createEnvironment();
  const comp = env.context.app.project.activeItem;
  const shape = {
    vertices: [[-50, -40], [50, -40], [50, 40]],
    inTangents: [[0, -10], [5, 0], [0, 10]],
    outTangents: [[0, 10], [-5, 0], [0, -10]],
    closed: true
  };
  const position = { value: [300, 200] };
  const shapeGroup = {
    matchName: "ADBE Vector Shape - Group",
    property(name) { return name === "ADBE Vector Shape" ? { value: shape } : null; }
  };
  const vectorsGroup = {
    matchName: "ADBE Vectors Group",
    numProperties: 1,
    property(i) { return i === 1 ? shapeGroup : null; }
  };
  const rootGroup = {
    numProperties: 1,
    property(i) { return i === 1 ? vectorsGroup : null; }
  };
  const layer = {
    index: 1,
    name: "Moved Shape",
    property(name) {
      if (name === "ADBE Root Vectors Group") return rootGroup;
      if (name === "ADBE Transform Group") {
        return { property(p) { return p === "ADBE Position" ? position : null; } };
      }
      return null;
    }
  };
  comp.selectedLayers = [layer];

  const result = JSON.parse(env.context.VF_importSelected());
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.items[0].points, [
    { x: 250, y: 160, inX: 0, inY: -10, outX: 0, outY: 10 },
    { x: 350, y: 160, inX: 5, inY: 0, outX: -5, outY: 0 },
    { x: 350, y: 240, inX: 0, inY: 10, outX: 0, outY: -10 }
  ]);
});

test("VF_addItemsToLayer exports top-left canvas points to negative-Y AE shape vertices", () => {
  const env = createEnvironment();
  const comp = env.context.app.project.activeItem; // 1920x1080
  const layer = comp.layers.addShape();
  env.context.VF_addItemsToLayer(layer, [{
    id: "top-left",
    name: "Top Left Box",
    closed: true,
    fill: "#6c63ff",
    stroke: "none",
    strokeWidth: 0,
    opacity: 1,
    rotation: 0,
    points: [
      { x: 100, y: 80, inX: 0, inY: 0, outX: 10, outY: 20 },
      { x: 200, y: 80, inX: -10, inY: -20, outX: 0, outY: 0 },
      { x: 200, y: 180, inX: 0, inY: 0, outX: 0, outY: 0 }
    ]
  }], comp, {}, []);

  assert.equal(layer._shapes.length, 1);
  const shape = layer._shapes[0];
  assert.deepEqual(JSON.parse(JSON.stringify(shape.vertices)), [
    [100 - 960, 80 - 540],
    [200 - 960, 80 - 540],
    [200 - 960, 180 - 540]
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(shape.outTangents[0])), [10, 20]);
  assert.deepEqual(JSON.parse(JSON.stringify(shape.inTangents[1])), [-10, -20]);
});

test("VF_alignSelected rejects expression-driven position properties", () => {
  const env = createEnvironment();
  const comp = env.context.app.project.activeItem;
  const layer = comp.layers.addShape();
  layer.name = "Expr Layer";
  const pos = layer.property("ADBE Transform Group").property("ADBE Position");
  pos.expressionEnabled = true;
  comp.selectedLayers = [layer];

  const response = JSON.parse(env.context.VF_alignSelected(JSON.stringify({ alignment: "center" })));
  assert.match(response.error, /expression-driven/);
  assert.equal(env.stats.began, 0);
  assert.equal(env.stats.ended, 0);
});
