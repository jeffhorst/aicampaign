# Isometric tabletop

## Player view

Make the conversation usable before drawing a map. Keep a scrollable transcript with separate speaker names, expandable mechanical receipts and an always-reachable input. A persistent pending-action strip shows the requested die, modifier and target. Voice, typing and map clicks feed one command queue. Never discard a typed draft because speech began.

On a full screen give the central stage to the map. Use a collapsible journal on the left and an inspector for the selected creature or point on the right. Anchor party status, attacks, items, spells, conditions and remaining actions along the bottom. Surface the next decision without opening several panels. Keyboard navigation, readable text, captions, reduced motion and a nonvisual list of reachable targets are required. In exploration emphasize the current scene. In combat expose initiative and distance. During an unresolved interrupt freeze only the contested action.

## Geometry and rendering

Adopt React for the controls and PixiJS for an independent 2D canvas with original isometric sprites, modular terrain and height extrusion. Render at a fixed isometric angle, rotate around the selected tile in quarter turns. Keep a world-space tile grid independent of pixel resolution and artwork. Five feet per square is the default. Use world x,y as integer square coordinates and zFeet as physical elevation. An illustrative projection for a 128 by 64 diamond after camera rotation is

```text
screenX = originX + (x - y) * 64 * zoom
screenY = originY + ((x + y) * 32 - zFeet / 5 * 64) * zoom
```

For inverse selection test candidate surfaces in reverse visible depth, add back their height offset, undo zoom and rotation, then test the diamond and footprint. Provide a layer chooser for overlap. Test negative coordinates, tall objects, walls and overhangs. Split occluding geometry where necessary. Render exposed faces, contact shadows and edge cues. Fade intervening walls without changing cover. Use actor silhouette highlights that cannot expose a hidden enemy.

## Graph and visibility

A surface ID is unique even when x and y match another floor. Select edges by explicit source and destination. Model doors, ramps, stairs, ladders, bridge spans, falls, flight and teleportation separately. Validate headroom, footprint, ledges and clearance. Keep movement, sight, sound, light and effect propagation as separate queries. Use a path search over position, movement mode and diagonal parity. Recompute server-side at each trigger. A changed hidden obstacle must not be identifiable by hovering a preview.

Represent burst, spread, cone, emanation, line, radius and vertical effect volumes as tested cell masks with rule-specific origins. Show proposed path, cost, target AC when relevant, known threats and occupied squares. Dragging or clicking a token previews an intent. Only a committed legal action moves it. AI-controlled allies accept orders via the same interface. Provide zoom, pan, center, undo preview and a highlighted current surface.

## Acceptance scene

Build a 4×4 landing connected to a 2-wide walk. A bridge at +15 ft crosses the walk with a stair from the west. Place an ally below and a second actor on the bridge at the same x,y. Click each reliably at four rotations and three zoom levels. Confirm ground movement does not spontaneously reach the bridge. Compare threatened cells before and after rotation. A closed door blocks the appropriate rays. A player client receives no unrevealed room polygons or hidden-token coordinates.
