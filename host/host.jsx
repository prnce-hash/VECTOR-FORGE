#target aftereffects

if (typeof JSON !== "object" || !JSON) {
    var JSON = {};
}
(function() {
    var escapable = /[\\\"\x00-\x1f]/g;
    var meta = {
        "\b": "\\b",
        "\t": "\\t",
        "\n": "\\n",
        "\f": "\\f",
        "\r": "\\r",
        "\"": "\\\"",
        "\\": "\\\\"
    };

    function quoteString(value) {
        return "\"" + String(value).replace(escapable, function(ch) {
            var mapped = meta[ch];
            if (typeof mapped === "string") return mapped;
            var hex = ch.charCodeAt(0).toString(16);
            while (hex.length < 4) hex = "0" + hex;
            return "\\u" + hex;
        }) + "\"";
    }

    function stringifyValue(value) {
        var type = typeof value;
        if (value === null) return "null";
        if (type === "boolean") return value ? "true" : "false";
        if (type === "number") return isFinite(value) ? String(value) : "null";
        if (type === "string") return quoteString(value);
        if (type === "undefined" || type === "function") return undefined;
        if (Object.prototype.toString.call(value) === "[object Array]") {
            var arrParts = [];
            for (var i = 0; i < value.length; i++) {
                var item = stringifyValue(value[i]);
                arrParts.push(item === undefined ? "null" : item);
            }
            return "[" + arrParts.join(",") + "]";
        }
        var objParts = [];
        for (var key in value) {
            if (Object.prototype.hasOwnProperty.call(value, key)) {
                var prop = stringifyValue(value[key]);
                if (prop !== undefined) {
                    objParts.push(quoteString(key) + ":" + prop);
                }
            }
        }
        return "{" + objParts.join(",") + "}";
    }

    if (typeof JSON.stringify !== "function") {
        JSON.stringify = function(value) {
            return stringifyValue(value);
        };
    }

    if (typeof JSON.parse !== "function") {
        JSON.parse = function(source) {
            var text = String(source);
            var index = 0;
            var length = text.length;

            function fail(message) {
                throw new Error("JSON.parse: " + message + " at position " + index);
            }

            function skipWhitespace() {
                while (index < length) {
                    var ch = text.charAt(index);
                    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
                        index++;
                    } else {
                        break;
                    }
                }
            }

            function parseString() {
                if (text.charAt(index) !== "\"") fail("expected '\"'");
                index++;
                var result = "";
                while (index < length) {
                    var ch = text.charAt(index++);
                    if (ch === "\"") return result;
                    if (ch === "\\") {
                        if (index >= length) fail("unterminated escape sequence");
                        var esc = text.charAt(index++);
                        if (esc === "\"" || esc === "\\" || esc === "/") result += esc;
                        else if (esc === "b") result += "\b";
                        else if (esc === "f") result += "\f";
                        else if (esc === "n") result += "\n";
                        else if (esc === "r") result += "\r";
                        else if (esc === "t") result += "\t";
                        else if (esc === "u") {
                            var hex = text.substr(index, 4);
                            if (hex.length !== 4 || !/^[0-9a-fA-F]{4}$/.test(hex)) {
                                fail("invalid unicode escape");
                            }
                            result += String.fromCharCode(parseInt(hex, 16));
                            index += 4;
                        } else {
                            fail("invalid escape character");
                        }
                    } else if (ch.charCodeAt(0) < 0x20) {
                        fail("unescaped control character");
                    } else {
                        result += ch;
                    }
                }
                fail("unterminated string");
            }

            function parseNumber() {
                var start = index;
                if (text.charAt(index) === "-") index++;
                if (index >= length) fail("invalid number");
                if (text.charAt(index) === "0") {
                    index++;
                } else if (text.charAt(index) >= "1" && text.charAt(index) <= "9") {
                    while (index < length && text.charAt(index) >= "0" && text.charAt(index) <= "9") index++;
                } else {
                    fail("invalid number");
                }
                if (index < length && text.charAt(index) === ".") {
                    index++;
                    if (index >= length || text.charAt(index) < "0" || text.charAt(index) > "9") fail("invalid fraction");
                    while (index < length && text.charAt(index) >= "0" && text.charAt(index) <= "9") index++;
                }
                if (index < length && (text.charAt(index) === "e" || text.charAt(index) === "E")) {
                    index++;
                    if (index < length && (text.charAt(index) === "+" || text.charAt(index) === "-")) index++;
                    if (index >= length || text.charAt(index) < "0" || text.charAt(index) > "9") fail("invalid exponent");
                    while (index < length && text.charAt(index) >= "0" && text.charAt(index) <= "9") index++;
                }
                var num = Number(text.substring(start, index));
                if (!isFinite(num)) fail("number out of range");
                return num;
            }

            function parseArray() {
                index++;
                var result = [];
                skipWhitespace();
                if (index < length && text.charAt(index) === "]") {
                    index++;
                    return result;
                }
                while (index < length) {
                    result.push(parseValue());
                    skipWhitespace();
                    var ch = text.charAt(index);
                    if (ch === "]") {
                        index++;
                        return result;
                    }
                    if (ch !== ",") fail("expected ',' or ']'");
                    index++;
                    skipWhitespace();
                }
                fail("unterminated array");
            }

            function parseObject() {
                index++;
                var result = {};
                skipWhitespace();
                if (index < length && text.charAt(index) === "}") {
                    index++;
                    return result;
                }
                while (index < length) {
                    skipWhitespace();
                    var key = parseString();
                    skipWhitespace();
                    if (text.charAt(index) !== ":") fail("expected ':'");
                    index++;
                    result[key] = parseValue();
                    skipWhitespace();
                    var ch = text.charAt(index);
                    if (ch === "}") {
                        index++;
                        return result;
                    }
                    if (ch !== ",") fail("expected ',' or '}'");
                    index++;
                }
                fail("unterminated object");
            }

            function parseLiteral(word, value) {
                if (text.substr(index, word.length) === word) {
                    index += word.length;
                    return value;
                }
                fail("unexpected token");
            }

            function parseValue() {
                skipWhitespace();
                if (index >= length) fail("unexpected end of input");
                var ch = text.charAt(index);
                if (ch === "{") return parseObject();
                if (ch === "[") return parseArray();
                if (ch === "\"") return parseString();
                if (ch === "t") return parseLiteral("true", true);
                if (ch === "f") return parseLiteral("false", false);
                if (ch === "n") return parseLiteral("null", null);
                if (ch === "-" || (ch >= "0" && ch <= "9")) return parseNumber();
                fail("unexpected character '" + ch + "'");
            }

            var value = parseValue();
            skipWhitespace();
            if (index < length) fail("unexpected trailing content");
            return value;
        };
    }
})();

function VF_getCompInfo() {
    var comp = app.project ? app.project.activeItem : null;
    if (!(comp instanceof CompItem)) return '{"error":"Select an active composition in After Effects first."}';
    var bg = comp.bgColor;
    return JSON.stringify({
        id: VF_compId(comp),
        name: comp.name,
        width: comp.width,
        height: comp.height,
        frameRate: comp.frameRate,
        background: VF_rgbHex(bg)
    });
}

function VF_sync(payload) {
    var undoOpen = false;
    try {
        var data = VF_validateSyncPayload(payload);
        var comp = app.project ? app.project.activeItem : null;
        if (!(comp instanceof CompItem)) return "Select an active composition before syncing.";
        if (data.mode === "update") {
            return "Update mode is not enabled in this starter: add a persistent VF layer ID and keyframe-preservation policy before overwriting layers.";
        }

        app.beginUndoGroup("VectorForge AE - Sync vectors");
        undoOpen = true;
        var layerById = {};
        var warnings = [];
        if (data.flatten) {
            var flat = comp.layers.addShape();
            flat.name = "VectorForge AE - Artwork";
            VF_addItemsToLayer(flat, data.items, comp, data, warnings);
            for (var f = 0; f < data.items.length; f++) layerById[data.items[f].id] = flat;
        } else {
            for (var i = 0; i < data.items.length; i++) {
                var item = data.items[i];
                var layer = comp.layers.addShape();
                layer.name = item.name || "VectorForge Shape";
                layerById[item.id] = layer;
                VF_addItemsToLayer(layer, [item], comp, data, warnings);
            }
            if (data.preserveHierarchy) {
                for (var p = 0; p < data.items.length; p++) {
                    var child = data.items[p];
                    if (child.parent && layerById[child.parent] && layerById[child.parent] !== layerById[child.id]) {
                        layerById[child.id].parent = layerById[child.parent];
                    }
                }
            }
        }
        app.endUndoGroup();
        undoOpen = false;
        var result = "Created " + (data.flatten ? "1 shape layer" : data.items.length + " shape layer(s)") + ".";
        if (warnings.length) result += " Fallbacks: " + warnings.join("; ");
        return result;
    } catch (e) {
        var message = e.toString();
        if (undoOpen) {
            try { app.endUndoGroup(); } catch (endError) { message += "; could not close the undo group: " + endError.toString(); }
        }
        return "VectorForge sync error: " + message;
    }
}

function VF_importSelected() {
    try {
        var comp = app.project ? app.project.activeItem : null;
        if (!(comp instanceof CompItem)) return '{"error":"Select an active composition first."}';
        var selected = comp.selectedLayers, items = [], warnings = [];
        for (var i = 0; i < selected.length; i++) {
            var layer = selected[i];
            var root = layer.property("ADBE Root Vectors Group");
            if (!root) { warnings.push(layer.name + ": not an AE shape layer"); continue; }
            VF_collectPaths(root, layer, comp, items, warnings);
        }
        return JSON.stringify({ items: items, warnings: warnings });
    } catch (e) {
        return JSON.stringify({ error: "Import failed: " + e.toString() });
    }
}

function VF_collectPaths(group, layer, comp, items, warnings) {
    for (var i = 1; i <= group.numProperties; i++) {
        var property = group.property(i);
        if (property.matchName === "ADBE Vector Shape - Group") {
            var shape = property.property("ADBE Vector Shape").value;
            var position = layer.property("ADBE Transform Group").property("ADBE Position").value;
            var points = [];
            for (var n = 0; n < shape.vertices.length; n++) {
                points.push({
                    x: shape.vertices[n][0] + position[0],
                    y: shape.vertices[n][1] + position[1],
                    inX: shape.inTangents[n][0], inY: shape.inTangents[n][1],
                    outX: shape.outTangents[n][0], outY: shape.outTangents[n][1]
                });
            }
            items.push({ id: "import-" + layer.index + "-" + items.length, name: layer.name,
                kind: "path", points: points, closed: shape.closed, fill: "#6c63ff",
                stroke: "#20202a", strokeWidth: 2, opacity: 1, fillType: "solid",
                gradientEnd: "#ff9f43", rotation: 0, parent: null });
            warnings.push(layer.name + ": imported path geometry only; group transforms/styles/effects/expressions were not evaluated");
        } else if (property.matchName === "ADBE Vector Group" || property.matchName === "ADBE Vectors Group") {
            VF_collectPaths(property.property("ADBE Vectors Group") || property, layer, comp, items, warnings);
        }
    }
}

function VF_addItemsToLayer(layer, items, comp, options, warnings) {
    var root = layer.property("ADBE Root Vectors Group");
    for (var i = 0; i < items.length; i++) {
        var item = items[i];
        var group = root.addProperty("ADBE Vector Group");
        group.name = item.name || "Vector Shape";
        var contents = group.property("ADBE Vectors Group");
        var path = contents.addProperty("ADBE Vector Shape - Group");
        var shape = new Shape();
        shape.vertices = [];
        shape.inTangents = [];
        shape.outTangents = [];
        shape.closed = !!item.closed;
        var bounds = VF_bounds(item.points);
        var centerX = (bounds.minX + bounds.maxX) / 2;
        var centerY = (bounds.minY + bounds.maxY) / 2;
        var radians = (Number(item.rotation) || 0) * Math.PI / 180;
        var cosine = Math.cos(radians), sine = Math.sin(radians);
        for (var n = 0; n < item.points.length; n++) {
            var point = item.points[n];
            var dx = Number(point.x) - centerX, dy = Number(point.y) - centerY;
            var canvasX = centerX + dx * cosine - dy * sine;
            var canvasY = centerY + dx * sine + dy * cosine;
            shape.vertices.push([canvasX - comp.width / 2, canvasY - comp.height / 2]);
            shape.inTangents.push(VF_rotateTangent(point.inX, point.inY, cosine, sine));
            shape.outTangents.push(VF_rotateTangent(point.outX, point.outY, cosine, sine));
        }
        path.property("ADBE Vector Shape").setValue(shape);

        if (item.fill && item.fill !== "none" && item.closed) {
            if (item.fillType && item.fillType !== "solid") {
                warnings.push("gradient '" + (item.name || "shape") + "' rendered using its first-stop solid fallback");
            }
            var fill = contents.addProperty("ADBE Vector Graphic - Fill");
            fill.property("ADBE Vector Fill Color").setValue(VF_hexColor(item.fill));
            fill.property("ADBE Vector Fill Opacity").setValue(Math.max(0, Math.min(100, Number(item.opacity) * 100)));
        }
        if (item.stroke && item.stroke !== "none" && Number(item.strokeWidth) > 0) {
            var stroke = contents.addProperty("ADBE Vector Graphic - Stroke");
            stroke.property("ADBE Vector Stroke Color").setValue(VF_hexColor(item.stroke));
            stroke.property("ADBE Vector Stroke Width").setValue(Number(item.strokeWidth));
            stroke.property("ADBE Vector Stroke Opacity").setValue(Math.max(0, Math.min(100, Number(item.opacity) * 100)));
        }
    }
}

function VF_bounds(points) {
    var bounds = { minX: points[0].x, maxX: points[0].x, minY: points[0].y, maxY: points[0].y };
    for (var i = 1; i < points.length; i++) {
        bounds.minX = Math.min(bounds.minX, points[i].x);
        bounds.maxX = Math.max(bounds.maxX, points[i].x);
        bounds.minY = Math.min(bounds.minY, points[i].y);
        bounds.maxY = Math.max(bounds.maxY, points[i].y);
    }
    return bounds;
}

function VF_rotateTangent(x, y, cosine, sine) {
    var tx = Number(x) || 0, ty = Number(y) || 0;
    return [tx * cosine - ty * sine, tx * sine + ty * cosine];
}

function VF_hexColor(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex || "")) return [0, 0, 0];
    return [parseInt(hex.substr(1, 2), 16) / 255, parseInt(hex.substr(3, 2), 16) / 255, parseInt(hex.substr(5, 2), 16) / 255];
}

function VF_rgbHex(rgb) {
    var parts = [];
    for (var i = 0; i < 3; i++) {
        var value = Math.max(0, Math.min(255, Math.round(rgb[i] * 255))).toString(16);
        parts.push(value.length < 2 ? "0" + value : value);
    }
    return "#" + parts.join("");
}

function VF_isArray(value) {
    return Object.prototype.toString.call(value) === "[object Array]";
}

function VF_parsePayload(payload) {
    var data = typeof payload === "string" ? JSON.parse(payload) : payload;
    if (!data || typeof data !== "object" || VF_isArray(data)) throw new Error("Expected a JSON object.");
    return data;
}

function VF_trim(value) {
    return String(value).replace(/^\s+|\s+$/g, "");
}

function VF_number(value, name, minimum, maximum, integer) {
    var number = Number(value);
    if (!isFinite(number) || number < minimum || number > maximum || (integer && Math.floor(number) !== number)) {
        throw new Error(name + " must be " + (integer ? "an integer " : "") + "from " + minimum + " to " + maximum + ".");
    }
    return number;
}

function VF_requireComp() {
    var comp = app.project ? app.project.activeItem : null;
    if (!(comp instanceof CompItem)) throw new Error("Select an active composition in After Effects first.");
    return comp;
}

function VF_compId(comp) {
    try { return typeof comp.id === "undefined" ? null : comp.id; }
    catch (e) { return null; }
}

function VF_compInfo(comp) {
    return {
        id: VF_compId(comp),
        name: comp.name,
        width: comp.width,
        height: comp.height,
        frameRate: comp.frameRate,
        background: VF_rgbHex(comp.bgColor)
    };
}

function VF_responseError(prefix, error) {
    return JSON.stringify({ error: prefix + error.toString() });
}

function VF_withUndo(label, action) {
    var opened = false, result = null, failure = null;
    try {
        app.beginUndoGroup(label);
        opened = true;
        result = action();
    } catch (e) {
        failure = e.toString();
    }
    if (opened) {
        try { app.endUndoGroup(); }
        catch (endError) {
            failure = failure ? failure + "; could not close undo group: " + endError.toString() :
                "Could not close undo group: " + endError.toString();
        }
    }
    if (failure) throw new Error(failure);
    return result;
}

function VF_validColor(color) {
    return typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color);
}

function VF_validateSyncPayload(payload) {
    var data = VF_parsePayload(payload);
    var maxPoints = 50000, totalPoints = 0, itemIds = {};
    if (!VF_isArray(data.items) || data.items.length < 1 || data.items.length > 500) {
        throw new Error("Artwork must contain between 1 and 500 vector items.");
    }
    if (data.mode !== undefined && data.mode !== "create" && data.mode !== "update") throw new Error("Unknown sync mode.");
    if (data.flatten !== undefined && typeof data.flatten !== "boolean") throw new Error("Flatten must be a boolean.");
    if (data.preserveHierarchy !== undefined && typeof data.preserveHierarchy !== "boolean") throw new Error("Preserve hierarchy must be a boolean.");
    for (var idIndex = 0; idIndex < data.items.length; idIndex++) {
        var idItem = data.items[idIndex];
        if (!idItem || typeof idItem.id !== "string" || !idItem.id || idItem.id.length > 128) {
            throw new Error("Every vector item must have a unique ID up to 128 characters.");
        }
        if (itemIds["$" + idItem.id]) throw new Error("Vector item IDs must be unique.");
        itemIds["$" + idItem.id] = true;
    }
    for (var i = 0; i < data.items.length; i++) {
        var item = data.items[i];
        if (!item || typeof item !== "object" || !VF_isArray(item.points)) throw new Error("Vector item " + (i + 1) + " has no point list.");
        if (item.closed !== undefined && typeof item.closed !== "boolean") throw new Error("Vector item " + (i + 1) + " has an invalid closed-path flag.");
        if (item.parent !== undefined && item.parent !== null && typeof item.parent !== "string") throw new Error("Vector item " + (i + 1) + " has an invalid parent ID.");
        if (item.parent && item.parent === item.id) throw new Error("A vector item cannot be its own parent.");
        if (item.parent && data.preserveHierarchy && !data.flatten && !itemIds["$" + item.parent]) {
            throw new Error("Vector item " + (i + 1) + " refers to a parent that is not part of this sync.");
        }
        var minimumPoints = item.closed ? 3 : 2;
        if (item.points.length < minimumPoints || item.points.length > 10000) throw new Error("Vector item " + (i + 1) + " has an invalid point count.");
        totalPoints += item.points.length;
        if (totalPoints > maxPoints) throw new Error("Artwork exceeds the 50,000 point transfer limit.");
        if (item.name !== undefined && (typeof item.name !== "string" || item.name.length > 128)) throw new Error("Vector item names must be at most 128 characters.");
        if (item.fill !== "none" && !VF_validColor(item.fill)) throw new Error("Vector item " + (i + 1) + " has an invalid fill color.");
        if (item.stroke !== "none" && !VF_validColor(item.stroke)) throw new Error("Vector item " + (i + 1) + " has an invalid stroke color.");
        if (item.fillType !== undefined && item.fillType !== "solid" && item.fillType !== "linear" && item.fillType !== "radial") {
            throw new Error("Vector item " + (i + 1) + " has an unsupported fill type.");
        }
        if (item.fillType && item.fillType !== "solid" && !VF_validColor(item.gradientEnd)) throw new Error("Vector item " + (i + 1) + " has an invalid gradient end color.");
        VF_number(item.strokeWidth === undefined ? 0 : item.strokeWidth, "Stroke width", 0, 500, false);
        VF_number(item.opacity === undefined ? 1 : item.opacity, "Opacity", 0, 1, false);
        VF_number(item.rotation === undefined ? 0 : item.rotation, "Rotation", -36000, 36000, false);
        for (var n = 0; n < item.points.length; n++) {
            var point = item.points[n];
            if (!point || typeof point !== "object") throw new Error("Vector item " + (i + 1) + " contains an invalid point.");
            VF_number(point.x, "Point x", -50000, 50000, false);
            VF_number(point.y, "Point y", -50000, 50000, false);
            VF_number(point.inX === undefined ? 0 : point.inX, "Incoming tangent x", -50000, 50000, false);
            VF_number(point.inY === undefined ? 0 : point.inY, "Incoming tangent y", -50000, 50000, false);
            VF_number(point.outX === undefined ? 0 : point.outX, "Outgoing tangent x", -50000, 50000, false);
            VF_number(point.outY === undefined ? 0 : point.outY, "Outgoing tangent y", -50000, 50000, false);
        }
    }
    return data;
}

function VF_openProject() {
    try {
        var file = File.openDialog("Open After Effects project", "*.aep*", false);
        if (!file) return JSON.stringify({ cancelled: true });
        if (!file.exists || !/\.(aep|aepx)$/i.test(file.name)) throw new Error("Choose an existing .aep or .aepx project file.");
        app.open(file);
        return JSON.stringify({ success: true, message: "Opened " + file.name + "." });
    } catch (e) { return VF_responseError("Could not open project: ", e); }
}

function VF_importAsset() {
    try {
        if (!app.project) throw new Error("There is no open After Effects project.");
        var file = File.openDialog("Import footage into the project", "*.*", false);
        if (!file) return JSON.stringify({ cancelled: true });
        if (!file.exists) throw new Error("The selected file no longer exists.");
        var imported = VF_withUndo("VectorForge AE - Import footage", function() {
            var options = new ImportOptions(file);
            return app.project.importFile(options);
        });
        return JSON.stringify({ success: true, message: "Imported " + file.name + ".", itemName: imported.name });
    } catch (e) { return VF_responseError("Could not import footage: ", e); }
}

function VF_createComp(payload) {
    try {
        var data = VF_parsePayload(payload);
        if (typeof data.name !== "string") throw new Error("Composition name is required.");
        var name = VF_trim(data.name);
        if (!name || name.length > 64) throw new Error("Composition name must be between 1 and 64 characters.");
        var width = VF_number(data.width, "Width", 16, 30000, true);
        var height = VF_number(data.height, "Height", 16, 30000, true);
        var frameRate = VF_number(data.frameRate, "Frame rate", 1, 120, false);
        var duration = VF_number(data.duration, "Duration", 0.1, 10800, false);
        if (!app.project) throw new Error("There is no open After Effects project.");
        var comp = VF_withUndo("VectorForge AE - Create composition", function() {
            return app.project.items.addComp(name, width, height, 1, duration, frameRate);
        });
        var viewerOpened = false, warning = null;
        try {
            comp.openInViewer();
            viewerOpened = true;
        } catch (viewerError) {
            warning = "Composition was created, but After Effects could not open it in the Composition viewer: " + viewerError.toString();
        }
        return JSON.stringify({
            success: true,
            message: viewerOpened ? "Created " + name + " and opened it in the Composition viewer." : "Created " + name + ".",
            viewerOpened: viewerOpened,
            warning: warning,
            comp: VF_compInfo(comp)
        });
    } catch (e) { return VF_responseError("Could not create composition: ", e); }
}

function VF_activateComp(payload) {
    try {
        var data = VF_parsePayload(payload), project = app.project, match = null, matches = [];
        if (!project) throw new Error("There is no open After Effects project.");
        for (var i = 1; i <= project.numItems; i++) {
            var item = project.item(i);
            if (!(item instanceof CompItem)) continue;
            if (data.id !== undefined && data.id !== null && VF_compId(item) !== null &&
                String(VF_compId(item)) === String(data.id)) { match = item; break; }
            if (data.name && item.name === data.name) matches.push(item);
        }
        if (!match && matches.length === 1) match = matches[0];
        if (!match && matches.length > 1) throw new Error("More than one composition has that name; open it in After Effects instead.");
        if (!match) throw new Error("The recent composition is no longer in this project.");
        match.openInViewer();
        return JSON.stringify(VF_compInfo(match));
    } catch (e) { return VF_responseError("Could not activate composition: ", e); }
}

function VF_createShapeLayer(payload) {
    try {
        var data = VF_parsePayload(payload), comp = VF_requireComp();
        var kind = data.kind || "rectangle";
        if (kind !== "rectangle") throw new Error("Only rectangle shape layers are supported by this quick action.");
        var width = VF_number(data.width, "Shape width", 1, 30000, false);
        var height = VF_number(data.height, "Shape height", 1, 30000, false);
        var fillHex = data.fill || "#7668f5";
        if (!VF_validColor(fillHex)) throw new Error("Fill must be a six-digit hex color.");
        if (data.name !== undefined && typeof data.name !== "string") throw new Error("Layer name must be text.");
        var name = VF_trim(data.name === undefined ? "VectorForge Rectangle" : data.name);
        if (!name || name.length > 128) throw new Error("Layer name must be between 1 and 128 characters.");
        var layer = VF_withUndo("VectorForge AE - Create shape layer", function() {
            var created = comp.layers.addShape();
            created.name = name;
            var root = created.property("ADBE Root Vectors Group");
            var group = root.addProperty("ADBE Vector Group");
            group.name = "Rectangle";
            var contents = group.property("ADBE Vectors Group");
            var path = contents.addProperty("ADBE Vector Shape - Group");
            var shape = new Shape();
            shape.vertices = [[-width / 2, -height / 2], [width / 2, -height / 2], [width / 2, height / 2], [-width / 2, height / 2]];
            shape.inTangents = [[0, 0], [0, 0], [0, 0], [0, 0]];
            shape.outTangents = [[0, 0], [0, 0], [0, 0], [0, 0]];
            shape.closed = true;
            path.property("ADBE Vector Shape").setValue(shape);
            var fill = contents.addProperty("ADBE Vector Graphic - Fill");
            fill.property("ADBE Vector Fill Color").setValue(VF_hexColor(fillHex));
            fill.property("ADBE Vector Fill Opacity").setValue(100);
            created.property("ADBE Transform Group").property("ADBE Position").setValue([comp.width / 2, comp.height / 2]);
            return created;
        });
        return JSON.stringify({ success: true, message: "Created " + layer.name + ".", layer: VF_layerInfo(layer) });
    } catch (e) { return VF_responseError("Could not create shape layer: ", e); }
}

function VF_createTextLayer(payload) {
    try {
        var data = VF_parsePayload(payload), comp = VF_requireComp();
        if (typeof data.text !== "string") throw new Error("Text content is required.");
        var text = data.text.replace(/^\s+|\s+$/g, "");
        if (!text || text.length > 500) throw new Error("Text must contain 1 to 500 characters.");
        var fontSize = VF_number(data.fontSize, "Font size", 1, 1296, false);
        var fillHex = data.fill || "#ffffff";
        if (!VF_validColor(fillHex)) throw new Error("Text fill must be a six-digit hex color.");
        var layer = VF_withUndo("VectorForge AE - Create text layer", function() {
            var created = comp.layers.addText(text);
            var sourceText = created.property("ADBE Text Properties").property("ADBE Text Document");
            var documentValue = sourceText.value;
            documentValue.fontSize = fontSize;
            documentValue.applyFill = true;
            documentValue.fillColor = VF_hexColor(fillHex);
            sourceText.setValue(documentValue);
            created.name = data.name && typeof data.name === "string" ? data.name.substr(0, 128) : text.substr(0, 40);
            created.property("ADBE Transform Group").property("ADBE Position").setValue([comp.width / 2, comp.height / 2]);
            return created;
        });
        return JSON.stringify({ success: true, message: "Created text layer " + layer.name + ".", layer: VF_layerInfo(layer) });
    } catch (e) { return VF_responseError("Could not create text layer: ", e); }
}

function VF_layerInfo(layer) {
    var transform = layer.property("ADBE Transform Group");
    var position = transform ? transform.property("ADBE Position") : null;
    var scale = transform ? transform.property("ADBE Scale") : null;
    var rotation = transform ? transform.property("ADBE Rotate Z") : null;
    var opacity = transform ? transform.property("ADBE Opacity") : null;
    return {
        index: layer.index,
        name: layer.name,
        enabled: layer.enabled,
        locked: layer.locked,
        selected: layer.selected,
        parent: layer.parent ? layer.parent.name : null,
        threeD: !!layer.threeDLayer,
        transform: position && scale && rotation && opacity ? {
            position: position.value,
            scale: scale.value,
            rotation: rotation.value,
            opacity: opacity.value
        } : null
    };
}

function VF_getLayerByIndex(comp, value) {
    var index = VF_number(value, "Layer index", 1, comp.numLayers, true);
    var layer = comp.layers.byIndex(index);
    if (!layer) throw new Error("The selected layer no longer exists.");
    return layer;
}

function VF_listLayers() {
    try {
        var comp = VF_requireComp(), layers = [];
        for (var i = 1; i <= comp.numLayers; i++) layers.push(VF_layerInfo(comp.layer(i)));
        return JSON.stringify({ layers: layers });
    } catch (e) { return VF_responseError("", e); }
}

function VF_selectLayer(payload) {
    try {
        var data = VF_parsePayload(payload), comp = VF_requireComp(), layer = VF_getLayerByIndex(comp, data.index);
        for (var i = 1; i <= comp.numLayers; i++) comp.layer(i).selected = false;
        layer.selected = true;
        return JSON.stringify({ success: true, message: "Selected " + layer.name + ".", layer: VF_layerInfo(layer) });
    } catch (e) { return VF_responseError("Could not select layer: ", e); }
}

function VF_duplicateLayer(payload) {
    try {
        var data = VF_parsePayload(payload), comp = VF_requireComp(), layer = VF_getLayerByIndex(comp, data.index);
        var duplicate = VF_withUndo("VectorForge AE - Duplicate layer", function() { return layer.duplicate(); });
        return JSON.stringify({ success: true, message: "Duplicated " + layer.name + ".", layer: VF_layerInfo(duplicate) });
    } catch (e) { return VF_responseError("Could not duplicate layer: ", e); }
}

function VF_renameLayer(payload) {
    try {
        var data = VF_parsePayload(payload), comp = VF_requireComp(), layer = VF_getLayerByIndex(comp, data.index);
        if (typeof data.name !== "string") throw new Error("Layer name is required.");
        var name = VF_trim(data.name);
        if (!name || name.length > 128) throw new Error("Layer name must be between 1 and 128 characters.");
        VF_withUndo("VectorForge AE - Rename layer", function() { layer.name = name; });
        return JSON.stringify({ success: true, message: "Renamed layer to " + name + ".", layer: VF_layerInfo(layer) });
    } catch (e) { return VF_responseError("Could not rename layer: ", e); }
}

function VF_deleteLayer(payload) {
    try {
        var data = VF_parsePayload(payload), comp = VF_requireComp(), layer = VF_getLayerByIndex(comp, data.index);
        var name = layer.name;
        VF_withUndo("VectorForge AE - Delete layer", function() { layer.remove(); });
        return JSON.stringify({ success: true, message: "Deleted " + name + "." });
    } catch (e) { return VF_responseError("Could not delete layer: ", e); }
}

function VF_toggleLayer(payload) {
    try {
        var data = VF_parsePayload(payload), comp = VF_requireComp(), layer = VF_getLayerByIndex(comp, data.index);
        if (data.action !== "visibility" && data.action !== "lock") throw new Error("Choose visibility or lock.");
        VF_withUndo("VectorForge AE - Change layer state", function() {
            if (data.action === "visibility") layer.enabled = !layer.enabled;
            else layer.locked = !layer.locked;
        });
        return JSON.stringify({ success: true, message: (data.action === "visibility" ? "Visibility changed for " : "Lock changed for ") + layer.name + ".", layer: VF_layerInfo(layer) });
    } catch (e) { return VF_responseError("Could not change layer: ", e); }
}

function VF_alignSelected(payload) {
    try {
        var data = VF_parsePayload(payload), comp = VF_requireComp();
        if (data.alignment !== "center") throw new Error("Only centering selected layers in the composition is supported.");
        var selected = comp.selectedLayers, targets = [];
        if (!selected || !selected.length) throw new Error("Select one or more layers in After Effects first.");
        for (var i = 0; i < selected.length; i++) {
            if (selected[i].threeDLayer || selected[i].parent) {
                throw new Error("Centering supports unparented 2D layers only: " + selected[i].name + ".");
            }
            var position = selected[i].property("ADBE Transform Group").property("ADBE Position");
            if (!position || position.numKeys > 0 || position.dimensionsSeparated || position.expressionEnabled) {
                throw new Error("Centering cannot change animated, expression-driven, or separated position dimensions: " + selected[i].name + ".");
            }
            var current = position.value;
            if (!current || current.length < 2) throw new Error("Could not read position for " + selected[i].name + ".");
            var next = [comp.width / 2, comp.height / 2];
            if (current.length > 2) next.push(current[2]);
            targets.push({ property: position, value: next });
        }
        VF_withUndo("VectorForge AE - Center selected layers", function() {
            for (var n = 0; n < targets.length; n++) targets[n].property.setValue(targets[n].value);
        });
        return JSON.stringify({ success: true, message: "Centered the position anchors of " + targets.length + " selected layer(s)." });
    } catch (e) { return VF_responseError("Could not center layers: ", e); }
}

function VF_requireStaticProperty(property, name) {
    if (!property) throw new Error(name + " is not available on this layer.");
    if (property.numKeys > 0) throw new Error(name + " is animated; animated values are not changed by this action.");
    if (property.expressionEnabled) throw new Error(name + " is expression-driven; disable the expression before changing it.");
}

function VF_setLayerTransform(payload) {
    try {
        var data = VF_parsePayload(payload), comp = VF_requireComp(), layer = VF_getLayerByIndex(comp, data.index);
        if (layer.threeDLayer || layer.parent) throw new Error("Transform editing supports unparented 2D layers only.");
        var transform = layer.property("ADBE Transform Group");
        var position = transform ? transform.property("ADBE Position") : null;
        var scale = transform ? transform.property("ADBE Scale") : null;
        var rotation = transform ? transform.property("ADBE Rotate Z") : null;
        var opacity = transform ? transform.property("ADBE Opacity") : null;
        var changes = [], positionValue, scaleValue, rotationValue, opacityValue;

        if (data.position !== undefined) {
            if (!VF_isArray(data.position) || data.position.length !== 2) throw new Error("Position must contain x and y values.");
            VF_requireStaticProperty(position, "Position");
            if (position.dimensionsSeparated) throw new Error("Position dimensions are separated; combine them before editing.");
            var oldPosition = position.value;
            positionValue = [
                VF_number(data.position[0], "Position x", -50000, 50000, false),
                VF_number(data.position[1], "Position y", -50000, 50000, false)
            ];
            if (oldPosition && oldPosition.length > 2) positionValue.push(oldPosition[2]);
            changes.push({ property: position, value: positionValue });
        }
        if (data.scale !== undefined) {
            if (!VF_isArray(data.scale) || data.scale.length !== 2) throw new Error("Scale must contain x and y percentages.");
            VF_requireStaticProperty(scale, "Scale");
            var oldScale = scale.value;
            scaleValue = [
                VF_number(data.scale[0], "Scale x", -10000, 10000, false),
                VF_number(data.scale[1], "Scale y", -10000, 10000, false)
            ];
            if (oldScale.length > 2) scaleValue.push(oldScale[2]);
            changes.push({ property: scale, value: scaleValue });
        }
        if (data.rotation !== undefined) {
            VF_requireStaticProperty(rotation, "Rotation");
            rotationValue = VF_number(data.rotation, "Rotation", -36000, 36000, false);
            changes.push({ property: rotation, value: rotationValue });
        }
        if (data.opacity !== undefined) {
            VF_requireStaticProperty(opacity, "Opacity");
            opacityValue = VF_number(data.opacity, "Opacity", 0, 100, false);
            changes.push({ property: opacity, value: opacityValue });
        }
        if (!changes.length) throw new Error("No transform values were supplied.");
        VF_withUndo("VectorForge AE - Set layer transform", function() {
            for (var i = 0; i < changes.length; i++) changes[i].property.setValue(changes[i].value);
        });
        return JSON.stringify({ success: true, message: "Updated transform for " + layer.name + ".", layer: VF_layerInfo(layer) });
    } catch (e) { return VF_responseError("Could not update transform: ", e); }
}
