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
    const vectorContent = {
      addProperty() {
        return { property() { return { setValue() {} }; } };
      }
    };
    const vectorGroup = { property() { return vectorContent; } };
    const rootVectors = { addProperty() { return vectorGroup; } };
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
    JSON,
    Number,
    Math,
    Object,
    String,
    parseInt,
    isFinite
  };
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
