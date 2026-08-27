# dither / motion

Upload a photo and turn it into an animated dithered, ASCII, or block-pixel effect, live in the browser. Plain vanilla JS + canvas, no build tools, no dependencies.

## Features

- Drag-and-drop or click to upload a photo
- Three render modes: dots / ASCII / blocks
- Adjustable cell size, contrast, noise amount, and animation speed
- Five preset colors
- Download the current frame as a PNG

## Run it locally

This is a static site, no `npm install` needed. Serve it with any local server, for example:

```
cd dither-motion
python3 -m http.server 8000
```

Then open http://localhost:8000 in your browser.

(Don't just double-click index.html — the browser blocks image reads over the `file://` protocol. You need a local server.)

## Deploy to Vercel

1. Create a new repository on GitHub and push this folder's contents:
   ```
   git init
   git add .
   git commit -m "init"
   git branch -M main
   git remote add origin https://github.com/your-username/repo-name.git
   git push -u origin main
   ```
2. Go to vercel.com and sign in with GitHub
3. Click "Add New Project" and select this repo
4. Set Framework Preset to "Other" (it's a static site, no build command needed)
5. Click Deploy — you'll get a `.vercel.app` URL within seconds

Every push to `main` after that triggers an automatic redeploy.

## How it works

- The uploaded photo is drawn onto a hidden canvas, and the brightness at the center of each grid cell is sampled
- A 4x4 Bayer matrix (an ordered dithering threshold table) decides whether each cell draws a dot/character or not
- A simple combination of sine waves simulates noise, shifting the brightness values over time so the image keeps a subtle motion
- Adjusting cell size or contrast re-samples the photo; adjusting noise or speed only affects the animation, no re-sampling needed
