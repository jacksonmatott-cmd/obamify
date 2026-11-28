# Transformation implementation

The browser editor adapts `original-source/src/app/calculate/mod.rs::process_genetic`.
It does not replace the result with a target-image overlay or a face-swap API.

The target image and importance map come from the uploaded project's
`src/app/calculate/target256.png` and `weights256.png`. They are bundled locally
in `assets/editor-data.js` at the three supported resolutions. Their channel
values are decoded before solving; the target is never shown in the editor.

For a source pixel `s` and destination cell `d`, the retained cost is:

```text
color = (source.r - target.r)^2
      + (source.g - target.g)^2
      + (source.b - target.b)^2
spatial = (source.x - destination.x)^2
        + (source.y - destination.y)^2
cost = color * importance[d] + (spatial * proximity)^2
```

The solver starts with identity assignments. Each generation tries 128 swaps
per cell. It swaps a pair only when their combined cost decreases, caches
the new costs, then shrinks the search radius using the original f32 decay
and integer truncation. It finishes when the radius is below 4 and the
generation makes fewer than 10 swaps. Proximity is normalized by resolution
as in the original UI. The default is 128 × 128 cells and proximity 13.

The output is a permutation of the prepared source cells: each appears once,
with no target colors copied into the final image. Different source palettes
and higher Structure values can make the resulting face less obvious.

## Browser-specific differences

- JavaScript uses a deterministic Mulberry32 generator seeded with 12345,
  instead of Rust's `frand` generator. The same algorithmic method is used,
  but the individual swap sequence and exact result are different.
- The bundled target maps are resized with Pillow's Lanczos implementation.
  Source photos use the browser's high-quality canvas resampling, instead of
  Rust `image`'s Lanczos3 implementation. These can produce small differences.
- Source preparation includes the editor's adjustments and crop, and flattens
  transparency onto white for the solver. Other editor exports can keep alpha.
- The animation interpolates the assigned source cells on a 2D canvas. It
  does not run the original GPU Voronoi renderer and particle simulation.
- The browser build offers the original default genetic solver, rather than
  the optional cubic-cost optimal assignment solver.
- Processing uses a Blob Web Worker when allowed. A yielding fallback keeps
  the controls usable when a browser blocks workers for local files.

All original Rust transformation and rendering files are preserved without
modification in `original-source/` for reference and native builds. Only the
large `example.gif` README demonstration is omitted from this copy.
