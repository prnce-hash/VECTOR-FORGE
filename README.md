# VectorForge AE

VectorForge AE is a dockable CEP starter for After Effects motion designers. Its Home view offers composition presets, custom settings, recent compositions, project open/import actions, and short guides. The Vector workspace keeps the existing SVG editor for local vector drawing and offers explicit, undoable AE composition and layer actions.

> This is a working starter, not a production Illustrator replacement. Boolean clipping, compound path construction, text outlining, live width profiles, full style import, and selected-layer overwrite are documented extension points and are not represented as finished features.

## Project layout

```text
CSXS/manifest.xml      CEP AEFT registration and dockable panel geometry
CSInterface.js         Adobe CEP bridge
client/index.html      Home, vector workspace, inspector, and Learn views
client/styles.css     Dark responsive panel styles
client/app.js          SVG scene, editing interactions, host bridge, history, and swatches
host/host.jsx          ExtendScript comp setup, project import, layer actions, vector sync
tests/host.test.js     Dependency-free host validation/undo smoke tests
build-zxp.ps1          External-certificate ZXP staging and signing
.gitignore             Signing-material and local-build exclusions
```

### Launch/window behavior

The manifest registers an AEFT CEP **Panel**. After Effects can dock it or undock it into a floating panel window; CEP does not give a panel extension an independent native popup window merely by setting a manifest flag. Launch from **Window → Extensions (Legacy) → VectorForge AE**. `CSInterface` invokes the ExtendScript host; canvas editing remains in the CEP/CEF client and does not call `evalScript` per frame.

The panel opens on Home. Create a composition from a preset or custom dimensions, open an `.aep`/`.aepx` project, or import footage through After Effects' file dialogs. Composition creation asks After Effects to open the new comp in its Composition viewer; AE may reuse the existing viewer rather than create a separate floating window, and the panel reports if the viewer could not be opened. The Vector workspace reads active-comp dimensions, frame rate, name, and background. It provides grid snapping (20 px), fit/zoom, scroll/pan with Space-drag, and Ctrl/Cmd/Alt-wheel zoom. Resizing the panel recalculates the fit scale, while oversized artwork remains scrollable. Rulers show scale labels; they are not a full tick-marking ruler or smart-guide engine.

## Implemented starter interactions

- Selection, multi-select with Ctrl/Cmd-click, basic move and rotate; Direct Selection edits anchors and visible Bezier handles.
- Pen click-to-place path points with Enter/double-click completion and near-start close-path detection; Rectangle (including rounded corners), Ellipse, and five-point Star show a live highlighted preview while dragging.
- Fill/stroke/opacity, two-stop linear/radial SVG gradients, persistent solid-color swatches with add/apply/remove and JSON import/export.
- Keyboard tool shortcuts, Space-drag pan, snapping, fit, undo/redo and an object list.
- Home composition presets (square, landscape, portrait, and UHD), custom dimensions, a local recent-composition list, project open/import actions, and Learn guides.
- Properties/Layers/Libraries inspector tabs with local canvas artwork and active-comp AE layer lists. Libraries currently stores local color swatches only.
- Direct AE actions for creating rectangle shape/text layers, listing/selecting/renaming/duplicating/deleting layers, toggling visibility/lock, editing static 2D position/scale/rotation/opacity, and centering selected 2D layer positions in the comp.
- Selected AE Shape Layer path import and vector-path export to new Shape Layers. Sync is an explicit user action; no continuous host polling or evaluation loop.
- Workspace grouping and layer parenting are distinct: current grouping is a source hierarchy scaffold; export's Preserve hierarchy option maps parent IDs to AE `layer.parent` when separate layers are created.

## Composition and layer actions

The Home view creates a composition from one of four presets or custom settings. Opening a project and importing footage use After Effects file dialogs. Recent compositions are a local panel history and are activated by ID where the installed AE version exposes it, falling back to an unambiguous exact name.

The Layers inspector reads the active comp and exposes explicit select, rename, duplicate, delete, visibility, and lock actions. Project mutations are wrapped in named After Effects undo groups. The rectangle and text quick actions create native AE layers. “Center anchors” sets selected unparented 2D layer positions to the composition center; animated positions, separated dimensions, parented layers, and 3D layers are rejected with an explicit message. This does not compute visual-bounds alignment.

The host bridge bounds vector sync to 500 items and 50,000 total points, validates coordinates/styles/IDs before opening an undo group, and reports sync errors instead of silently substituting invalid input. Linked-layer overwrite remains unavailable.

## Product specification / feature boundaries

The following defines the intended production behavior; only items in the implemented list above should be treated as available in this starter.

- **Floating workspace:** open from the CEP extension menu; panel can be undocked/floated by AE. The client owns a resolution-matched artboard, rulers, smart-guide layer, grid/snap settings, zoom, and pan. Smart guides should compute alignment/intersection candidates from visible scene bounds and anchors without calling ExtendScript.
- **Path tools:** Pen supports click corners, drag-smoothed points, close-path detection, add/delete/convert-anchor commands; Direct Selection edits vertices and both tangents. Rotation uses an editable pivot and optional angle increments. Pencil/freehand samples pointer input and applies configurable curve simplification tolerance.
- **Shapes and construction:** Rectangle with live radius, Ellipse, Polygon/Star; a geometry-kernel interface handles Unite, Subtract, Intersect, Exclude, Divide, Trim, Outline, Merge, reverse winding, simplify/smooth. Shape Builder classifies faces in overlapping selected paths and merges/erases dragged regions. A visual approximation must never be serialized as if it were the exact boolean result.
- **Width and typography:** Width Tool stores width stations along path arc length and expands variable-width strokes to closed outline geometry for deterministic AE output; optional AE taper mapping is capability-gated. Text remains a text object with font family, size, tracking and leading metadata until explicit Convert to Outlines; outlining should report missing-font and unsupported-glyph cases.
- **Color and hierarchy:** Gradient editing exposes draggable start/end/focal handles, arbitrary color/opacity stops and midpoints. Swatches support solid, gradient and imported comp palettes with explicit JSON import/export. Workspace groups keep local transforms and pivots; separate Shape Layers parent with AE layer parenting, while flattened exports nest vector groups and preserve local transforms.

## Layer synchronization contract

### Composition to canvas

`VF_getCompInfo()` reads the active `CompItem` dimensions, frame rate, name, and `bgColor`. `VF_importSelected()` accepts selected AE Shape Layers and recursively collects `ADBE Vector Shape - Group` paths. It maps shape vertices and tangent vectors into top-left-origin canvas pixels, then reverses the y axis on export.

Current import deliberately reports a warning for every imported path: it imports path geometry only and does **not** evaluate nested shape-group transforms, layer scale/rotation/anchor, fills/strokes, gradients, masks, expressions, effects, or text. Non-shape selected layers are skipped with a warning. A production importer should walk the complete property tree, compose each layer/group transform matrix, preserve animated values as time-sampled/static metadata, and attach explicit unsupported-property flags rather than silently dropping them. Mask paths should import with mask mode/feather/expansion metadata; text should remain editable text metadata unless the user explicitly requests conversion to outlines; footage/vector sources should carry their source identity and unsupported effects. Outlining requires a glyph-to-vector conversion path and font availability policy.

### Canvas to composition

1. **Create new Shape Layers (default):** creates editable native shape layers inside an undo group. This is the safe, repeatable workflow; existing layers are not touched.
2. **Update / overwrite linked layer:** the UI surfaces the choice but the starter intentionally refuses the operation. Production implementation should use a persistent `VF_ID` layer comment/marker, require explicit selection/confirmation, retain the original layer name, timing, transform, parent and non-vector effects, then replace only designated vector contents. Existing keyframes should be preserved by updating static path values only when the target path is unanimated; otherwise offer a keyframe-aware update/replace choice. Never infer identity from a layer name.
3. **Flatten vs preserve:** Flatten creates one Shape Layer with one vector group per artwork item. Preserve creates one Shape Layer per item and connects `parent` IDs using AE layer parenting; native nested workspace groups should map to nested `ADBE Vector Graphic - Group` containers when flattening. Group transforms must be baked or represented at the nested group transform, never applied twice.

The starter serializes a complete scene once and sends one `evalScript` call per import/sync. Artboard coordinates use (0,0) at top-left; AE shape vertices are local to the layer, centered around the comp, with y-up coordinates. A generated layer is placed at the comp center, so the vertex mapping is `(x - compWidth/2, compHeight/2 - y)`. Parent transforms and non-default anchors need composed matrix conversion in a production bridge.

### Appearance and geometry translation

- Solid fills and strokes map to `ADBE Vector Graphic - Fill` / `ADBE Vector Graphic - Stroke`.
- SVG gradient state is preserved in the workspace; this starter currently reports a deterministic gradient fallback and exports the first-stop solid color. Production mapping should create `ADBE Vector Graphic - G-Fill`, set linear/radial type and map start/end points, stop colors/positions/midpoints and opacity where supported by the installed AE version.
- Shape Builder and Pathfinder (Unite, Subtract, Intersect, Exclude, Divide, Trim, Outline, Merge) must resolve to explicit closed Bezier geometry before host transfer. The current Shape Builder selects source paths for grouping, and Unite/Merge group source objects; none perform exact curve-region merging. Other Pathfinder operations report that geometry-kernel work is pending.
- Variable-width strokes should be expanded to a closed filled outline before export for deterministic appearance. Where supported, a future exporter may map widths to AE Stroke taper properties, but must retain an expanded-shape fallback.
- Reverse winding and simplify/smooth operations belong in the geometry adapter and should preserve open/closed state and tangent continuity.

### Production architecture

Keep the client document model authoritative during editing. Suggested boundaries:

1. `SceneModel`: paths, transforms, styles, groups, parent IDs, text metadata, unsupported flags.
2. `GeometryKernel`: boolean operations, shape-builder regions, path cleanup, width expansion and text outlines; isolate it from CEP/ExtendScript.
3. `SvgRenderer`: 60fps pointer/render loop, hit testing, handles, guides and zoom; no host calls in render handlers.
4. `HostBridge`: versioned JSON messages, comp import/export, capability checks, one undo group per user sync.
5. `AEAdapter`: matchName-based Shape Layer creation/update and AE-version fallbacks; validate all payload values before mutating a project.

## Development and packaging (Windows)

1. Copy the extension folder to `%APPDATA%\Adobe\CEP\extensions\VectorForgeAE` (or install the signed ZXP).
2. For unsigned local development, create `PlayerDebugMode` as a **String** with value `1` under the registry key matching the installed CEP runtime, for example `HKEY_CURRENT_USER\Software\Adobe\CSXS.11`. Restart After Effects and use Window → Extensions (Legacy).
3. `CSXS/manifest.xml` targets `AEFT`; confirm the supported AE and CSXS runtime versions with the target workstation before release.
4. Run the focused host bridge tests:

   ```powershell
   node --test .\tests\host.test.js
   ```

5. Obtain `ZXPSignCmd` from Adobe's CEP resources distribution and keep the signing certificate in a protected location outside this source folder. Build and enter its password at the secure prompt:

   ```powershell
   .\build-zxp.ps1 `
     -ZXPSignCmd 'C:\tools\ZXPSignCmd.exe' `
     -CertificatePath 'D:\secure\publisher.p12' `
     -OutputPath 'D:\releases\VectorForgeAE.zxp'
   ```

   The script stages only `CSXS`, `client`, `host`, and `CSInterface.js`, refuses a certificate inside the extension source folder, does not overwrite existing packages, and never creates or copies signing material. It prompts for the password as a `SecureString` and frees its temporary buffer; `ZXPSignCmd` requires a plaintext process argument while signing, so build on a trusted local machine. Use a publisher certificate trusted for the intended distribution; a self-signed development certificate is not an Adobe-trusted publisher certificate. The generated ZXP contains the signed extension payload, not the private key.

The local `dist\` folder is ignored by source control. Keep certificates, private keys, and passwords out of source control and out of the ZXP payload. This script creates a local package; it does not publish it.

## Edge cases and practical limits

- Keep editing, selection, and repaint entirely in CEF; call ExtendScript only for explicit import/sync or metadata refresh. Serialize bounded JSON and avoid sending giant per-frame path updates.
- Validate comp existence, empty/invalid paths, missing layers and AE property availability before opening an undo group. Always close the undo group on error.
- ExtendScript is an older JS runtime with slow property-tree traversal and version-specific matchNames. Use `var`/ES3-compatible host code; avoid APIs requiring modern browser JavaScript in JSX.
- Large point counts, many effects, complex expressions, 3D layers, masks, animated paths, text, and shape-layer operators need warning/unsupported metadata and an opt-in bake/flatten decision. Never claim these were preserved when only geometry was transferred.
- Gradient stop fidelity, compound-path holes/winding, and variable-width outlines need geometry and AE-version tests; a solid/outline fallback should be explicit and deterministic.
# VECTOR-FORGE
