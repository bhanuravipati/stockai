# Zoom and friends on the Map

**Asked for:** zoom in and out on the Explorer's map (one metric across, one up), and other things that make it friendlier.

**Before:** one fixed view for up to 2,000 bubbles, names for 12, and dragging always drew a box that filters.

## What the person sees
- **Zoom:** plus and minus, double-click, pinch, Ctrl and wheel (the plain wheel scrolls the page). Axis figures get finer and more names appear. Zooming out goes past the first view until both axes show zero and everybody at their own figure (**All values** goes there at once). Reset goes back to the first view.
- **Select or Move** says what dragging does. Until one is chosen: Select on the whole map, Move once zoomed.
- **Find a company:** the map goes to it and it glows. Says so when it has no figure for one of the two metrics.
- **Zoom to my picks**, when a group is picked.
- **Middle lines:** the middle company on each axis, and plain words in the corners, such as "Cheaper, earns more".

## Rules
- Zooming never changes the list or the filters. Only Select does.
- The first view looks as before: the most extreme 2% at each end stand on the edge. Closer or further out, they leave it and stand at their own figures; nothing is squeezed, so one extreme company can make the widest view look empty.
- Zero is a solid line wherever it is in view. An axis that multiplies runs evenly through zero.
- Corners compare with the middle company shown, so "cheaper", never "cheap". They are not advice. Metrics without words of their own use their name.
- The part shown is in the link (`zoom`), in the metrics' own figures.
- On the board: the switch and zoom buttons only.

- A pick never shuts the rest out: faded companies can still be pointed at and opened, a box that holds nobody changes nothing, and a box holding only faded ones starts anew. A click on an empty spot, Escape or "Clear selection" (always in sight) lets go.

## Ways considered
1. **Magnify the picture.** Simple, but text and bubbles grow too and crowded companies stay on one another.
2. **A chart library with zoom.** Would replace a canvas that already handles 2,000 bubbles, the box and the travelling.
3. **Draw the same canvas for a part of the axes (chosen).** The sums are in `lib/screener/zoom.ts`, the corner words in `corners.ts`.

## Not in this
A small overview map, and zoom on the Heatmap (click an industry to fill the space).
