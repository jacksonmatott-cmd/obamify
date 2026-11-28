# Validation notes

Automated checks covered image loading, brightness and color presets, original/edited comparison, undo/redo, reset, crop zoom, square framing, rotation, horizontal flip, cancellation during processing, a complete transformation, timeline scrubbing, result history, real 1024px PNG encoding, invalid-file recovery, and landscape import.

The solver was checked independently for deterministic assignments, one-to-one pixel preservation, a decreasing objective, input validation, cancellation, and worker message serialization/transfer. Original 256px target and importance data match the uploaded source byte-for-byte. All 76 retained original-source files match the upload; only the oversized README demonstration GIF was omitted.

Editor integration checks used an isolated DOM harness with a native canvas image renderer. Full visual browser verification was unavailable in the execution environment. The browser editor has no runtime dependencies or remote asset requirements; Cloudflare deployments use Wrangler as a development dependency.

## Cloudflare deployment validation

- `npm run check` passed (JavaScript syntax and complete static build).
- `wrangler deploy --dry-run` passed with the static assets configuration.
- All deployed editor files, bundled images, and target data match the validated source byte-for-byte.
- Editor integration checks passed again, including transformation, cancellation, undo/redo, and PNG export.
- Live deployment is pending Cloudflare account/project connection.
