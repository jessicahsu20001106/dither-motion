/*
 * gifenc.js — minimal self-contained animated GIF89a encoder (no dependencies).
 *
 * Builds one global palette across every frame with median cut, maps pixels
 * through a flat 12-bit nearest-colour LUT, then LZW-compresses each frame
 * straight into a growable byte buffer. The LZW routine is a light
 * modernisation of Kevin Weiner's public-domain LZWEncoder.java (as used by
 * jsgif / gif.js).
 *
 *   const enc = new GifEncoder(w, h, { loop: 0, palette: 64 });
 *   enc.addFrame(imageData.data, 8);          // delay in 1/100 s
 *   const blob = await enc.render(p => …);    // p: 0..1
 */
(function () {

  // --- growable byte buffer ---------------------------------------------
  function Buf() { this.a = new Uint8Array(1 << 16); this.n = 0; }
  Buf.prototype.ensure = function (k) {
    if (this.n + k <= this.a.length) return;
    let cap = this.a.length;
    while (cap < this.n + k) cap <<= 1;
    const b = new Uint8Array(cap);
    b.set(this.a.subarray(0, this.n));
    this.a = b;
  };
  Buf.prototype.u8 = function (v) { this.ensure(1); this.a[this.n++] = v; };
  Buf.prototype.u16 = function (v) { this.ensure(2); this.a[this.n++] = v & 0xff; this.a[this.n++] = (v >> 8) & 0xff; };
  Buf.prototype.str = function (s) { this.ensure(s.length); for (let i = 0; i < s.length; i++) this.a[this.n++] = s.charCodeAt(i); };
  Buf.prototype.run = function (src, len) { this.ensure(len); for (let i = 0; i < len; i++) this.a[this.n++] = src[i]; };
  Buf.prototype.done = function () { return this.a.subarray(0, this.n); };

  // --- LZW (Kevin Weiner, public domain), writing into a Buf -------------
  function lzwEncode(width, height, pixels, colorDepth, buf) {
    const EOF = -1;
    const BITS = 12;
    const HSIZE = 5003;
    const masks = [0x0000, 0x0001, 0x0003, 0x0007, 0x000F, 0x001F, 0x003F, 0x007F,
      0x00FF, 0x01FF, 0x03FF, 0x07FF, 0x0FFF, 0x1FFF, 0x3FFF, 0x7FFF, 0xFFFF];

    const initCodeSize = Math.max(2, colorDepth);
    let remaining = width * height;
    let curPixel = 0;

    const maxbits = BITS;
    const maxmaxcode = 1 << BITS;
    const htab = new Int32Array(HSIZE);
    const codetab = new Int32Array(HSIZE);
    let nBits, maxcode, freeEnt = 0, clearFlag = false;
    let gInitBits, ClearCode, EOFCode;

    let curAccum = 0, curBits = 0;
    const accum = new Uint8Array(256);
    let aCount = 0;

    const maxCode = (n) => (1 << n) - 1;
    const clHash = (n) => { for (let i = 0; i < n; i++) htab[i] = -1; };

    function flushChar() {
      if (aCount > 0) { buf.u8(aCount); buf.run(accum, aCount); aCount = 0; }
    }
    function charOut(c) { accum[aCount++] = c; if (aCount >= 254) flushChar(); }

    function output(code) {
      curAccum &= masks[curBits];
      curAccum = curBits > 0 ? (curAccum | (code << curBits)) : code;
      curBits += nBits;
      while (curBits >= 8) { charOut(curAccum & 0xff); curAccum >>= 8; curBits -= 8; }
      if (freeEnt > maxcode || clearFlag) {
        if (clearFlag) { maxcode = maxCode(nBits = gInitBits); clearFlag = false; }
        else { nBits++; maxcode = nBits === maxbits ? maxmaxcode : maxCode(nBits); }
      }
      if (code === EOFCode) {
        while (curBits > 0) { charOut(curAccum & 0xff); curAccum >>= 8; curBits -= 8; }
        flushChar();
      }
    }

    function clearBlock() { clHash(HSIZE); freeEnt = ClearCode + 2; clearFlag = true; output(ClearCode); }
    function nextPixel() { if (remaining === 0) return EOF; remaining--; return pixels[curPixel++] & 0xff; }

    function compress(initBits) {
      gInitBits = initBits;
      clearFlag = false;
      nBits = gInitBits;
      maxcode = maxCode(nBits);
      ClearCode = 1 << (initBits - 1);
      EOFCode = ClearCode + 1;
      freeEnt = ClearCode + 2;
      aCount = 0;

      let ent = nextPixel();
      let hshift = 0;
      for (let fcode = HSIZE; fcode < 65536; fcode *= 2) hshift++;
      hshift = 8 - hshift;

      clHash(HSIZE);
      output(ClearCode);

      let c;
      outer:
      while ((c = nextPixel()) !== EOF) {
        const fcode = (c << maxbits) + ent;
        let i = (c << hshift) ^ ent;
        if (htab[i] === fcode) { ent = codetab[i]; continue; }
        if (htab[i] >= 0) {
          let disp = HSIZE - i;
          if (i === 0) disp = 1;
          do {
            if ((i -= disp) < 0) i += HSIZE;
            if (htab[i] === fcode) { ent = codetab[i]; continue outer; }
          } while (htab[i] >= 0);
        }
        output(ent);
        ent = c;
        if (freeEnt < maxmaxcode) { codetab[i] = freeEnt++; htab[i] = fcode; }
        else clearBlock();
      }
      output(ent);
      output(EOFCode);
    }

    buf.u8(initCodeSize);
    compress(initCodeSize + 1);
    buf.u8(0); // block terminator
  }

  // --- median-cut quantiser --------------------------------------------
  function makeBox(pts) {
    let rmin = 255, gmin = 255, bmin = 255, rmax = 0, gmax = 0, bmax = 0;
    for (const p of pts) {
      if (p[0] < rmin) rmin = p[0]; if (p[0] > rmax) rmax = p[0];
      if (p[1] < gmin) gmin = p[1]; if (p[1] > gmax) gmax = p[1];
      if (p[2] < bmin) bmin = p[2]; if (p[2] > bmax) bmax = p[2];
    }
    return {
      pts,
      dr: rmax - rmin, dg: gmax - gmin, db: bmax - bmin,
      range: Math.max(rmax - rmin, gmax - gmin, bmax - bmin),
    };
  }

  function quantize(samples, maxColors) {
    let boxes = [makeBox(samples)];
    while (boxes.length < maxColors) {
      let bi = -1, best = -1;
      for (let i = 0; i < boxes.length; i++) {
        if (boxes[i].pts.length > 1 && boxes[i].range > best) { best = boxes[i].range; bi = i; }
      }
      if (bi < 0) break;
      const b = boxes[bi];
      const ch = b.dr >= b.dg && b.dr >= b.db ? 0 : (b.dg >= b.db ? 1 : 2);
      b.pts.sort((x, y) => x[ch] - y[ch]);
      const mid = b.pts.length >> 1;
      boxes.splice(bi, 1, makeBox(b.pts.slice(0, mid)), makeBox(b.pts.slice(mid)));
    }
    return boxes.map((b) => {
      let r = 0, g = 0, bl = 0;
      for (const p of b.pts) { r += p[0]; g += p[1]; bl += p[2]; }
      const n = b.pts.length || 1;
      return [Math.round(r / n), Math.round(g / n), Math.round(bl / n)];
    });
  }

  // --- encoder --------------------------------------------------------
  function GifEncoder(width, height, opts) {
    opts = opts || {};
    this.width = width | 0;
    this.height = height | 0;
    this.loop = opts.loop == null ? 0 : opts.loop;
    this.maxColors = Math.min(256, opts.palette || 128);
    this.frames = [];
  }

  GifEncoder.prototype.addFrame = function (rgba, delayCs) {
    this.frames.push({ data: rgba, delay: delayCs || 10 });
  };

  GifEncoder.prototype.render = async function (onProgress) {
    const { width, height } = this;
    const px = width * height;

    // 1. sample colours across all frames (4-bit/chan precision shrinks the set)
    const seen = new Set();
    const samples = [];
    const stride = Math.max(1, Math.floor(px / 2500)) * 4;
    for (const f of this.frames) {
      const d = f.data;
      for (let i = 0; i < d.length; i += stride) {
        const r = d[i] & 0xF0, g = d[i + 1] & 0xF0, b = d[i + 2] & 0xF0;
        const key = (r << 16) | (g << 8) | b;
        if (!seen.has(key)) { seen.add(key); samples.push([r, g, b]); }
      }
    }
    let palette = seen.size <= this.maxColors ? samples.slice() : quantize(samples, this.maxColors);
    if (palette.length === 0) palette = [[0, 0, 0]];

    let gctSize = 2;
    while (gctSize < palette.length) gctSize <<= 1;
    const colorDepth = Math.round(Math.log2(gctSize));
    while (palette.length < gctSize) palette.push([0, 0, 0]);

    // 2. flat 12-bit nearest-colour LUT — per-pixel mapping is one array read
    const lut = new Uint8Array(4096);
    const pr = new Uint8Array(palette.length), pg = new Uint8Array(palette.length), pb = new Uint8Array(palette.length);
    for (let i = 0; i < palette.length; i++) { pr[i] = palette[i][0]; pg[i] = palette[i][1]; pb[i] = palette[i][2]; }
    for (let q = 0; q < 4096; q++) {
      const r = (q >> 8 & 0xF) * 17, g = (q >> 4 & 0xF) * 17, b = (q & 0xF) * 17;
      let bi = 0, bd = Infinity;
      for (let i = 0; i < pr.length; i++) {
        const dr = r - pr[i], dg = g - pg[i], db = b - pb[i];
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bd) { bd = dist; bi = i; if (dist === 0) break; }
      }
      lut[q] = bi;
    }

    // 3. assemble the file
    const buf = new Buf();
    buf.str('GIF89a');
    buf.u16(width); buf.u16(height);
    buf.u8(0x80 | 0x70 | (colorDepth - 1)); // GCT flag + colour resolution + GCT size
    buf.u8(0); buf.u8(0);
    for (const c of palette) { buf.u8(c[0]); buf.u8(c[1]); buf.u8(c[2]); }

    buf.u8(0x21); buf.u8(0xFF); buf.u8(0x0B); buf.str('NETSCAPE2.0');
    buf.u8(0x03); buf.u8(0x01); buf.u16(this.loop); buf.u8(0x00);

    const indices = new Uint8Array(px);
    for (let fi = 0; fi < this.frames.length; fi++) {
      const d = this.frames[fi].data;
      for (let p = 0, o = 0; p < px; p++, o += 4) {
        indices[p] = lut[((d[o] >> 4) << 8) | ((d[o + 1] >> 4) << 4) | (d[o + 2] >> 4)];
      }
      buf.u8(0x21); buf.u8(0xF9); buf.u8(0x04); buf.u8(0x04); buf.u16(this.frames[fi].delay); buf.u8(0x00); buf.u8(0x00);
      buf.u8(0x2C); buf.u16(0); buf.u16(0); buf.u16(width); buf.u16(height); buf.u8(0x00);
      lzwEncode(width, height, indices, colorDepth, buf);

      if (onProgress) onProgress((fi + 1) / this.frames.length);
      if (fi % 3 === 2) await new Promise((r) => setTimeout(r, 0));
    }
    buf.u8(0x3B);

    return new Blob([buf.done()], { type: 'image/gif' });
  };

  window.GifEncoder = GifEncoder;
})();
