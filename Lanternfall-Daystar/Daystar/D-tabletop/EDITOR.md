# Map editor and importer

Use a separate authoring surface and a spoiler-free player view. For a forever GM, the generator must be able to finish a playable map without requiring the player to inspect future rooms.

## Editor workflow

1. Start from a blank grid, a supplied plan or a generated draft. Set scale, snap, north, origin, floor heights, cell dimensions and optional image reference. Store camera transforms independently.
2. Provide paint, select, multi-select, line, rectangle, flood, erase, move, duplicate, rotate, mirror, copy between floors, group, lock, undo and redo. Model floor patches, walls on edges, doors, columns, props, water, hazards, light sources, triggers and spawn areas.
3. Show all constructed floors by default in edit mode. Changing L0 to L1 leaves L0 visible and locked against accidental edits. Offer opacity, cutaway, isolate, ghost and per-floor controls. Save the selected layer separately. A player view enforces discovery.
4. Support modular walls with compatible sockets, straight pieces and 45°, 90° and 135° corners. Prefer complete placeable objects. Preserve contact anchors, mirrored sprite metadata, grid alignment and pivot. Connect vertical surfaces explicitly.
5. Validate traversability, orphan stairs, blocked spawn points, missing doors, light leakage and disconnected objectives. Mark intentional exceptions with a designer note. Use separate preview as player and preview as actor. Keep immutable published revisions for old saves.

## Import a top-down map

Calibrate by selecting two endpoints with a known distance. For a 900 px run spanning 90 feet, the scale is 50 px per five-foot cell. Verify a second perpendicular measurement and offset. A 20 ft stairwell must occupy four by four cells and a 10 ft passage two cells across. Check for a 10 ft source grid before interpreting baked lines.

Store a source image transform and editable collision, elevation and terrain overlays. Trace walls, verify corner placement and manually correct uncertain OCR. Project floor textures onto diamonds and extrude authored edges. A flattened picture cannot specify all heights, concealed geometry or the backs of objects. Offer a clean isometric rebuild from confirmed geometry. Preserve original source scale and produce a separate player-safe texture.

## Asset catalog

Record asset ID, original file, content digest, provenance, usage permission, category, tags, pivot, pixels per square, footprint, orientation, edge sockets, alpha, duration, codec, frame rate and loop intent. Ingest local PNG, WebP, JPEG and WebM. Detect actual decode and alpha by rendering known pixels over two backgrounds. Keep original media. If needed make an explicitly labeled derivative such as transparent PNG frames. Keep still fallback and distinguish one-shot, hold-last and continuous loop.

For Arkenforge interchange support loose assets, scale manifest and an optional VP8 alpha WebM derivative. Test appearance, duration and transparency in the target installation before marking compatible. Do not assume support for proprietary project formats or a particular installed codec. Include an import checklist and report unsupported files individually.
