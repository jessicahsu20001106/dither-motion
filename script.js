const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('fileInput');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const downloadBtn = document.getElementById('downloadBtn');
const resetBtn = document.getElementById('resetBtn');

const cellSizeInput = document.getElementById('cellSize');
const cellSizeOut = document.getElementById('cellSizeOut');
const contrastInput = document.getElementById('contrast');
const contrastOut = document.getElementById('contrastOut');
const noiseInput = document.getElementById('noiseAmount');
const noiseOut = document.getElementById('noiseOut');
const speedInput = document.getElementById('speed');
const speedOut = document.getElementById('speedOut');
const animToggle = document.getElementById('animToggle');
const segButtons = document.querySelectorAll('.seg-btn[data-mode]');
const colorSwatches = document.querySelectorAll('.color-swatch');
const themeToggle = document.getElementById('themeToggle');

const bayer4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5]
].map(row => row.map(v => v / 16));

const asciiChars = [' ', '.', ':', '-', '=', '+', '*', '#', '%', '@'];

let state = {
  mode: 'block',
  cellSize: 2,
  contrast: 36,
  noiseAmount: 30,
  speed: 2,
  animating: true,
  color: '#5BACEA',
  format: 'png'
};

function getThemeColors() {
  const isDark = document.documentElement.dataset.theme === 'dark';
  return isDark
    ? { bg: '#0b0b0d', fg: '#f2f2f3' }
    : { bg: '#ffffff', fg: '#131316' };
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const isDark = theme === 'dark';
  themeToggle.setAttribute('aria-checked', String(isDark));
  themeToggle.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
  localStorage.setItem('dm-theme', theme);
}

(function initTheme() {
  const saved = localStorage.getItem('dm-theme');
  const preferred = saved || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(preferred);
})();

themeToggle.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  applyTheme(next);
});

let lumGrid = null;
let gridCols = 0;
let gridRows = 0;
let rafId = null;
let startTime = performance.now();
let hasImage = false;
let sourceImg = null;

function loadImageFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    sourceImg = img;
    setupCanvas(img);
    URL.revokeObjectURL(url);
  };
  img.src = url;
}

function setupCanvas(img) {
  const rect = dropzone.getBoundingClientRect();
  const maxW = Math.max(1, Math.floor(rect.width));
  const maxH = Math.max(1, Math.floor(rect.height));

  // Contain: size the canvas to the image's own aspect ratio, bounded by the
  // available space, so the whole image is shown and nothing is cropped.
  const imgRatio = img.width / img.height;
  let w = maxW;
  let h = Math.round(w / imgRatio);
  if (h > maxH) {
    h = maxH;
    w = Math.round(h * imgRatio);
  }

  canvas.width = w;
  canvas.height = h;
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';

  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d');
  octx.drawImage(img, 0, 0, w, h);

  buildLumGrid(octx, w, h);

  dropzone.classList.add('has-image');
  hasImage = true;
  downloadBtn.disabled = false;

  if (rafId) cancelAnimationFrame(rafId);
  startTime = performance.now();
  loop();
}

function buildLumGrid(octx, w, h) {
  gridCols = Math.ceil(w / state.cellSize);
  gridRows = Math.ceil(h / state.cellSize);
  const imgData = octx.getImageData(0, 0, w, h).data;
  lumGrid = new Float32Array(gridCols * gridRows);

  for (let gy = 0; gy < gridRows; gy++) {
    for (let gx = 0; gx < gridCols; gx++) {
      const px = Math.min(w - 1, gx * state.cellSize + Math.floor(state.cellSize / 2));
      const py = Math.min(h - 1, gy * state.cellSize + Math.floor(state.cellSize / 2));
      const idx = (py * w + px) * 4;
      const r = imgData[idx], g = imgData[idx + 1], b = imgData[idx + 2];
      let lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      lum = Math.max(0, Math.min(1, lum + state.contrast / 100));
      lumGrid[gy * gridCols + gx] = lum;
    }
  }
}

function noise2D(x, y, t) {
  return (Math.sin(x * 0.15 + t) * Math.cos(y * 0.17 - t * 0.7) +
          Math.sin((x + y) * 0.1 + t * 1.3)) * 0.5;
}

function render(t) {
  const w = canvas.width, h = canvas.height;
  const theme = getThemeColors();
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = state.color === 'auto' ? theme.fg : state.color;

  const cell = state.cellSize;
  const noiseFactor = state.noiseAmount / 100;

  if (state.mode === 'ascii') {
    ctx.font = `${cell}px monospace`;
    ctx.textBaseline = 'top';
  }

  for (let gy = 0; gy < gridRows; gy++) {
    for (let gx = 0; gx < gridCols; gx++) {
      let lum = lumGrid[gy * gridCols + gx];
      if (noiseFactor > 0) {
        const n = noise2D(gx, gy, t) * noiseFactor * 0.35;
        lum = Math.max(0, Math.min(1, lum + n));
      }
      const bx = gx % 4, by = gy % 4;
      const threshold = bayer4[by][bx];
      const x = gx * cell, y = gy * cell;

      if (state.mode === 'dot') {
        if (lum > threshold) {
          const r = Math.max(0.4, (lum - threshold) * cell * 0.55);
          ctx.beginPath();
          ctx.arc(x + cell / 2, y + cell / 2, r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (state.mode === 'block') {
        if (lum > threshold) {
          const size = Math.max(1, (lum - threshold) * cell);
          const off = (cell - size) / 2;
          ctx.fillRect(x + off, y + off, size, size);
        }
      } else {
        const idx = Math.min(asciiChars.length - 1, Math.floor(lum * asciiChars.length));
        if (idx > 0) {
          ctx.fillText(asciiChars[idx], x, y);
        }
      }
    }
  }
}

function loop() {
  const now = performance.now();
  const t = state.animating
    ? ((now - startTime) / 1000) * (0.2 + state.speed * 0.25)
    : 0;
  render(t);
  rafId = requestAnimationFrame(loop);
}

// --- events ---

dropzone.addEventListener('click', () => {
  if (!hasImage) fileInput.click();
});

fileInput.addEventListener('change', (e) => {
  if (e.target.files[0]) loadImageFile(e.target.files[0]);
});

dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('drag-over');
});

dropzone.addEventListener('dragleave', () => {
  dropzone.classList.remove('drag-over');
});

dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('drag-over');
  if (e.dataTransfer.files[0]) loadImageFile(e.dataTransfer.files[0]);
});

cellSizeInput.addEventListener('input', (e) => {
  state.cellSize = +e.target.value;
  cellSizeOut.textContent = state.cellSize;
  if (hasImage) rebuildFromCurrentCanvas();
});

contrastInput.addEventListener('input', (e) => {
  state.contrast = +e.target.value;
  contrastOut.textContent = state.contrast;
  if (hasImage) rebuildFromCurrentCanvas();
});

noiseInput.addEventListener('input', (e) => {
  state.noiseAmount = +e.target.value;
  noiseOut.textContent = state.noiseAmount;
});

speedInput.addEventListener('input', (e) => {
  state.speed = +e.target.value;
  speedOut.textContent = state.speed;
});

animToggle.addEventListener('change', (e) => {
  state.animating = e.target.checked;
  if (state.animating) startTime = performance.now();
});

segButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    segButtons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.mode = btn.dataset.mode;
  });
});

function selectSwatch(sw) {
  colorSwatches.forEach(s => s.classList.remove('active'));
  sw.classList.add('active');
}

colorSwatches.forEach(sw => {
  sw.addEventListener('click', () => {
    if (sw.classList.contains('custom-swatch')) return; // manages its own state
    selectSwatch(sw);
    // design-system palette is the source of truth: take the rendered token colour
    state.color = sw.dataset.color === 'auto'
      ? 'auto'
      : getComputedStyle(sw).backgroundColor;
  });
});

// Custom color: native picker wrapped in a swatch.
const customColor = document.getElementById('customColor');
const customSwatch = customColor.closest('.color-swatch');

function applyCustomColor() {
  const val = customColor.value;
  customSwatch.style.background = val;
  customSwatch.classList.add('has-value');
  selectSwatch(customSwatch);
  state.color = val;
}

customColor.addEventListener('input', applyCustomColor);
// Re-selecting the swatch when the picked value doesn't change (no 'input' event).
customSwatch.addEventListener('click', () => {
  if (customSwatch.classList.contains('has-value')) applyCustomColor();
});

const withPress = window.pressThen || ((el, fn) => fn());

// --- save format (PNG frame / animated GIF) ---
const fmtButtons = document.querySelectorAll('.fmt-btn');

function syncDownloadLabel() {
  if (downloadBtn.dataset.busy) return;
  downloadBtn.textContent = state.format === 'gif' ? 'Download GIF' : 'Download PNG';
}

fmtButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    fmtButtons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.format = btn.dataset.fmt;
    syncDownloadLabel();
  });
});

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = filename;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadPng() {
  canvas.toBlob(blob => saveBlob(blob, 'dither-frame.png'), 'image/png');
}

// Capture the animation and encode a seamless ping-pong GIF.
async function downloadGif() {
  if (!hasImage || !window.GifEncoder) return;

  const GIF_MAX = 320;          // longest edge, px
  const FRAMES = 14;            // forward frames (ping-pong ~doubles this)
  const FPS = 12.5;
  const delayCs = Math.round(100 / FPS);
  const timeScale = 0.2 + state.speed * 0.25;

  const scale = Math.min(1, GIF_MAX / Math.max(canvas.width, canvas.height));
  const gw = Math.max(1, Math.round(canvas.width * scale));
  const gh = Math.max(1, Math.round(canvas.height * scale));

  const tmp = document.createElement('canvas');
  tmp.width = gw;
  tmp.height = gh;
  const tctx = tmp.getContext('2d', { willReadFrequently: true });

  downloadBtn.dataset.busy = '1';
  downloadBtn.disabled = true;

  if (rafId) cancelAnimationFrame(rafId);

  // sample the loop, downscaling each frame into the temp canvas
  const forward = [];
  for (let i = 0; i < FRAMES; i++) {
    render((i / FPS) * timeScale);
    tctx.drawImage(canvas, 0, 0, gw, gh);
    forward.push(tctx.getImageData(0, 0, gw, gh).data);
  }

  const enc = new window.GifEncoder(gw, gh, { loop: 0, palette: 64 });
  forward.forEach(f => enc.addFrame(f, delayCs));
  for (let i = FRAMES - 2; i >= 1; i--) enc.addFrame(forward[i], delayCs); // ping-pong tail

  try {
    const blob = await enc.render(p => {
      downloadBtn.textContent = `Rendering GIF… ${Math.round(p * 100)}%`;
    });
    saveBlob(blob, 'dither.gif');
  } catch (err) {
    console.error('GIF export failed', err);
    downloadBtn.textContent = 'GIF failed — try again';
    await new Promise(r => setTimeout(r, 1600));
  } finally {
    delete downloadBtn.dataset.busy;
    downloadBtn.disabled = false;
    syncDownloadLabel();
    startTime = performance.now();
    loop();
  }
}

downloadBtn.addEventListener('click', () => {
  if (downloadBtn.disabled) return;
  if (state.format === 'gif') {
    withPress(downloadBtn, downloadGif);
  } else {
    withPress(downloadBtn, downloadPng);
  }
});

resetBtn.addEventListener('click', () => {
  withPress(resetBtn, () => {
    if (rafId) cancelAnimationFrame(rafId);
    hasImage = false;
    lumGrid = null;
    dropzone.classList.remove('has-image');
    downloadBtn.disabled = true;
    fileInput.value = '';
  });
});

function rebuildFromCurrentCanvas() {
  if (sourceImg) setupCanvas(sourceImg);
}

let resizeTimer = null;
window.addEventListener('resize', () => {
  if (!hasImage || !sourceImg) return;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => setupCanvas(sourceImg), 150);
});
