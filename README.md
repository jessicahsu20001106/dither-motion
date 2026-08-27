# dither / motion

Upload a photo and turn it into an animated dithered, ASCII, or block-pixel
effect, live in the browser. Plain vanilla JS + canvas — no build step, no
dependencies.

**Live:** https://dither-motion-chi.vercel.app/

## Features

- Drag-and-drop or click to upload a photo — fits any aspect ratio, never cropped
- Three render modes: dots / ASCII / blocks
- Adjustable cell size, contrast / threshold, noise amount, and animation speed
- Colour: a six-swatch palette, a "match theme" auto option, or a custom colour picker
- Light / dark theme toggle
- Export the current frame as a **PNG**, or the animation as a seamless looping **GIF**
- Subtle press feedback on buttons; respects `prefers-reduced-motion`

## Run it locally

Static site — no `npm install`. Serve it with any local server:

```bash
cd dither-motion
python3 -m http.server 8000
```

Then open http://localhost:8000.

(Don't just double-click `index.html` — the browser blocks image reads over the
`file://` protocol, so you need a local server.)

## Deploy

It's a static site, so any static host works. This copy runs on Vercel with the
GitHub repo connected: every push to `main` redeploys automatically, and
branches / pull requests get their own preview URLs.

To deploy your own fork:

1. Push the repo to GitHub.
2. Import it at [vercel.com/new](https://vercel.com/new) — Framework Preset
   **Other**, no build command, output directory `.`.
3. Deploy.

## How it works

- The photo is drawn to an offscreen canvas and the brightness at the centre of
  each grid cell is sampled into a luminance grid.
- A 4×4 Bayer matrix (an ordered-dither threshold table) decides whether each
  cell paints a dot / character / block.
- A combination of sine waves adds per-cell noise that drifts over time, which is
  what gives the image its motion.
- Changing cell size or contrast re-samples the photo; changing noise or speed
  only affects the animation loop, no re-sampling needed.
- **GIF export** steps the animation frame by frame, captures each one into a
  downscaled buffer, then plays them forward-then-reversed for a seamless loop.
  Encoding (median-cut palette + LZW) lives in `gifenc.js`, a small
  self-contained module — no external library.

## Files

| File | |
|---|---|
| `index.html` | markup |
| `style.css` | styling and theme tokens |
| `script.js` | upload, render loop, controls, PNG / GIF export |
| `gifenc.js` | minimal animated-GIF encoder (median cut + LZW) |
| `press.js` | shared button press-feedback interaction |
