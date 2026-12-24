# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

After Effects motion designers who create or adjust vector artwork and layers directly in an AE project.

## Product Purpose

VectorForge AE is a dockable CEP panel for starting compositions, creating and editing vector artwork, and organizing layers without leaving After Effects. Success means a designer can move from a composition preset to an editable vector shape and an explicit, understandable AE sync workflow in one workspace.

## Positioning

The panel combines a quick-start composition workflow with a local vector-editing canvas and direct, user-triggered After Effects shape-layer import/export.

## Operating Context

Used inside Adobe After Effects as a dockable CEP/CEF panel. The panel must remain useful at narrow dock widths and may also be undocked by After Effects. Canvas editing is local to the panel until the user explicitly synchronizes it with an active composition.

## Capabilities and Constraints

- The existing editor supports vector selection and drawing, path-node editing, appearance controls, gradients, swatches, local undo/redo, supported SVG and VectorCraft import, and explicit AE shape-path import/export.
- The extension is a starter, not a replacement for After Effects or Illustrator. Boolean path operations, full fidelity AE style/transform import, linked-layer overwrite, and text outlining are not represented as complete capabilities.
- Composition and layer mutations must validate their inputs, return explicit errors, and be undoable in After Effects.
- The panel uses CEP and ExtendScript; host scripts must remain compatible with After Effects' ExtendScript runtime.
- ZXP signing requires an external signing tool and certificate. Certificates, passwords, and private keys are never part of the extension payload.

## Brand Commitments

Keep the VectorForge AE name and existing charcoal/slate workspace identity with its violet action accent. The requested quick-start and inspector UI follows the supplied written brief; no screenshot reference was available in this task.

## Evidence on Hand

The current workspace contains the VectorForge AE client, CEP manifest, ExtendScript host bridge, and ZXP build script. No separate screenshot or product asset was provided for this request. Do not invent support for deferred geometry or import features.

## Product Principles

- Keep editing responsive and local to the client canvas.
- Make After Effects project changes explicit and undoable.
- Distinguish available actions from prototype or unsupported operations.
- Prefer a clear quick-start path without taking away the existing vector workflow.
