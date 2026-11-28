# Forma — Image editor

A polished, local image editor with the Obamify transformation behind **Transform**.

## Open it

Extract the ZIP, then double-click **index.html**. No installation, account, API key, or build step is required. Keep the files together.

Open a photo or use the sample. Adjust light and color, change the square framing if you like, then press **Transform**. Replay the transformation or explore it with the timeline, then export a PNG, JPG, or WebP image.

The main interface uses neutral image-editor branding. It does not preview the target before you transform. Original credits remain available under Help → About & credits and in LICENSE.

## Deploy on Cloudflare

This repository supports Cloudflare Workers static assets. The transform runs in each visitor's browser; no database, AI API, or image-upload backend is needed.

Connect `jacksonmatott-cmd/obamify` in Cloudflare Workers & Pages and use:

| Setting | Value |
| --- | --- |
| Worker name | `obamify` |
| Production branch | `main` |
| Root directory | Repository root |
| Build command | `npm run build` |
| Deploy command | `npm run deploy` |

The build copies the editor and all bundled assets to `dist/`. `wrangler.jsonc` deploys that directory. The deploy script also builds so it works when the separate build command is empty. After connecting the repository, pushes to the production branch can trigger Cloudflare deployments. An existing Cloudflare project can keep its domain.

For Cloudflare Pages instead, use build command `npm run build` and build output directory `dist`. For direct upload, build locally and upload the **contents of `dist/`**. Do not upload the original Rust project as the website.

Local development and command-line deployment (Node.js 22+):

```sh
npm ci
npm run dev
# After signing in to your own Cloudflare account:
npm run deploy
```

Cloudflare account authorization is required for a real deployment; these files do not embed credentials.

Official references: [Workers static assets](https://developers.cloudflare.com/workers/static-assets/get-started/), [Workers Git builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/), [Pages static HTML](https://developers.cloudflare.com/pages/framework-guides/deploy-anything/).

## Included

- `index.html`, `styles.css`, `app.js`: the new editor.
- `engine.js`: browser adaptation of the original genetic pixel assignment.
- `assets/`: bundled sample, neutral icon, and original target/importance data. There are no remote fonts, CDN libraries, analytics, or image-upload requests.
- The original Rust source remains in the separate downloadable Forma archive. This deployment repository runs the browser editor and does not need Rust.
- `LICENSE`: Spu7Nix's original MIT license.
- `ALGORITHM.md`: what is retained and how the browser adaptation differs.

## Controls

| Action | Shortcut |
| --- | --- |
| Open image | Ctrl / Command + O |
| Transform | T |
| Compare with original | Hold Space |
| Undo | Ctrl / Command + Z |
| Redo | Ctrl / Command + Shift + Z |
| Export | Ctrl / Command + S |
| Cancel processing | Escape or Cancel |

Brightness, contrast, saturation, temperature, quick looks, crop position, crop zoom, rotation, and horizontal flip all work. Editing after a transformation returns to your source so you can transform again. Undo can restore a previous result. Reset all also supports Undo.

## Practical notes

- Standard detail is the original 128 × 128 cell grid with structure 13. Fine detail uses 256 × 256 cells and takes longer. Quick mode uses 64 × 64 cells.
- The transformation always uses a square crop and an opaque white background for transparent pixels. Ordinary editing and PNG/WebP export retain transparency.
- Large exports are capped at 4096 pixels on the longest edge. Images over 25 MB or 40 megapixels are rejected with an explanation.
- GIF import uses the first frame. Exports are still images, including the current transformation timeline frame. This browser editor does not include the Rust app's GIF recorder or mathematically optimal solver.
- A transformed image's native detail is its cell grid. Larger export sizes upscale those cells; they do not invent detail.
- Images and edits live in memory for this session. Export your work before reloading or closing the tab.
- Use a current desktop Chrome, Edge, Firefox, or Safari. Browsers that block local background workers use a cooperative local fallback; Cancel remains available. The layout also adapts to narrow screens.

Original project: Spu7Nix / Obamify. Copyright © 2025 Spu7Nix, MIT licensed. The original license is included; original Rust sources are in the separate downloadable archive.
