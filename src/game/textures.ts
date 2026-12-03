import * as THREE from 'three';

function createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeColorTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function finalizeDataTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a realistic knitted waffle/cable sweater texture matching Hero reference photo:
 * Dusty slate-blue & deep navy interwoven yarn loops.
 */
export function createBlueSweaterTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const [colorCanvas, cCtx] = createCanvas(size, size);
  const [bumpCanvas, bCtx] = createCanvas(size, size);

  cCtx.fillStyle = '#3b5c7d';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#606060';
  bCtx.fillRect(0, 0, size, size);

  const cellW = 16;
  const cellH = 16;

  for (let y = 0; y < size; y += cellH) {
    for (let x = 0; x < size; x += cellW) {
      const alt = ((x / cellW + y / cellH) % 2) === 0;
      // Yarn V-stitch loops
      cCtx.fillStyle = alt ? '#4d7396' : '#263c54';
      cCtx.beginPath();
      cCtx.ellipse(x + 5, y + 8, 3.6, 6.4, 0.25, 0, Math.PI * 2);
      cCtx.fill();

      cCtx.fillStyle = alt ? '#5e88ad' : '#1c2d40';
      cCtx.beginPath();
      cCtx.ellipse(x + 11, y + 8, 3.6, 6.4, -0.25, 0, Math.PI * 2);
      cCtx.fill();

      // Subtle dark horizontal rib seam
      cCtx.fillStyle = 'rgba(14, 22, 34, 0.45)';
      cCtx.fillRect(x, y + cellH - 2, cellW, 2);

      // Matching knit depth bump
      bCtx.fillStyle = alt ? '#d6d6d6' : '#a8a8a8';
      bCtx.beginPath();
      bCtx.ellipse(x + 5, y + 8, 3.5, 6, 0.25, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.beginPath();
      bCtx.ellipse(x + 11, y + 8, 3.5, 6, -0.25, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.fillStyle = '#262626';
      bCtx.fillRect(x, y + cellH - 2, cellW, 2);
    }
  }

  return {
    map: finalizeColorTexture(colorCanvas, maxAnisotropy, 3, 3),
    bumpMap: finalizeDataTexture(bumpCanvas, maxAnisotropy, 3, 3),
  };
}

/**
 * Generates crimson-red Henley T-shirt weave & subtle chest placket texture matching Rival reference photo.
 */
export function createRedHenleyTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size, size);

  ctx.fillStyle = '#b92622';
  ctx.fillRect(0, 0, size, size);

  // Fine cotton jersey weave lines
  for (let y = 0; y < size; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 4) {
    ctx.fillStyle = 'rgba(0,0,0,0.035)';
    ctx.fillRect(x, 0, 1, size);
  }

  return finalizeColorTexture(canvas, maxAnisotropy, 2, 2);
}

/**
 * Generates stone-beige chino trouser twill texture matching Rival reference photo.
 */
export function createBeigeTrousersTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size, size);
  ctx.fillStyle = '#c4b8a6';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(90, 78, 62, 0.09)';
  ctx.lineWidth = 1;
  for (let i = -size; i < size * 2; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
  }

  return finalizeColorTexture(canvas, maxAnisotropy, 2, 2);
}

/**
 * Generates dark slate athletic pant texture for Hero.
 */
export function createDarkPantsTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size, size);
  ctx.fillStyle = '#1b2029';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 4) {
    ctx.fillStyle = 'rgba(255,255,255,0.025)';
    ctx.fillRect(0, y, size, 1);
  }

  return finalizeColorTexture(canvas, maxAnisotropy, 2, 2);
}

/**
 * Generates facial UV albedo texture tailored to either Hero or Rival reference portraits.
 * Sphere UV mapping puts front face around u = 0.25 or u = 0.5 depending on rotation;
 * we center the facial features cleanly at u = 0.5 (center of canvas, x = 256).
 */
export function createFaceTexture(
  variant: 'hero' | 'rival',
  maxAnisotropy: number
): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const [canvas, ctx] = createCanvas(w, h);

  // Warm medium-tan skin base tuned to each portrait
  const baseSkin = variant === 'hero' ? '#cda080' : '#bc8763';
  const shadowSkin = variant === 'hero' ? '#a97759' : '#946243';
  const lipColor = variant === 'hero' ? '#b07162' : '#965c4e';

  ctx.fillStyle = baseSkin;
  ctx.fillRect(0, 0, w, h);

  // Subtle cheekbone & temple contour shading
  const cheekGrad = ctx.createRadialGradient(256, 265, 36, 256, 265, 175);
  cheekGrad.addColorStop(0, 'rgba(255,228,205,0.16)');
  cheekGrad.addColorStop(0.68, 'rgba(0,0,0,0)');
  cheekGrad.addColorStop(1, 'rgba(56,28,16,0.26)');
  ctx.fillStyle = cheekGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle under-cheekbone sculpting
  ctx.fillStyle = variant === 'hero' ? 'rgba(72, 38, 24, 0.07)' : 'rgba(64, 32, 18, 0.11)';
  ctx.beginPath();
  ctx.ellipse(194, 296, 28, 12, 0.35, 0, Math.PI * 2);
  ctx.ellipse(318, 296, 28, 12, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // Eyebrows (expressive natural arch)
  ctx.fillStyle = '#181210';
  ctx.beginPath();
  ctx.ellipse(216, 212, 24, 5.2, -0.07, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(296, 212, 24, 5.2, 0.07, 0, Math.PI * 2);
  ctx.fill();

  // Eyes (natural expressive almond eyes)
  const drawEye = (cx: number, cy: number) => {
    ctx.fillStyle = shadowSkin;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 3, 17, 8.5, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f3ede9';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 13.8, 6.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = variant === 'hero' ? '#2c1910' : '#1f130d';
    ctx.beginPath();
    ctx.arc(cx, cy, 5.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - 1.8, cy - 1.8, 1.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#160f0c';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 14.2, 6.5, 0, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
  };

  drawEye(218, 236);
  drawEye(294, 236);

  // Nose bridge highlight & nostril shadow
  ctx.fillStyle = 'rgba(255, 228, 206, 0.24)';
  ctx.beginPath();
  ctx.ellipse(256, 266, 5.8, 23, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = shadowSkin;
  ctx.beginPath();
  ctx.ellipse(247, 290, 4.8, 2.8, 0.2, 0, Math.PI * 2);
  ctx.ellipse(265, 290, 4.8, 2.8, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Facial hair stubble (light mustache & chin/jaw stubble matching both photos)
  ctx.fillStyle = variant === 'hero' ? 'rgba(26, 20, 18, 0.42)' : 'rgba(24, 18, 16, 0.48)';
  ctx.beginPath();
  ctx.ellipse(242, 311, 14.5, 3.8, -0.1, 0, Math.PI * 2);
  ctx.ellipse(270, 311, 14.5, 3.8, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Refined chin & jaw stubble stipple
  for (let i = 0; i < 320; i++) {
    const angle = (i * 2.39996) % (Math.PI * 2);
    const rx = Math.sin(i * 1.7) * 0.5 + 0.5;
    const px = 256 + Math.cos(angle) * (8 + rx * 48);
    const py = 352 + Math.sin(angle) * (6 + rx * 26);
    if (py > 332 && py < 396) {
      ctx.fillStyle = variant === 'hero' ? 'rgba(24, 18, 16, 0.34)' : 'rgba(22, 16, 14, 0.40)';
      ctx.fillRect(px, py, 1.7, 1.7);
    }
  }

  // Mouth / Lips
  ctx.fillStyle = lipColor;
  ctx.beginPath();
  ctx.ellipse(256, 326, 20.5, 5.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(70, 35, 28, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(234, 326);
  ctx.quadraticCurveTo(256, 329.5, 278, 326);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates dark basalt martial arts arena floor with carved gold/bronze ring emblem.
 */
export function createArenaFloorTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const [canvas, ctx] = createCanvas(size, size);
  const [roughCanvas, rCtx] = createCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  // Deep slate stone radial base
  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.5);
  bg.addColorStop(0, '#242934');
  bg.addColorStop(0.65, '#191d25');
  bg.addColorStop(1, '#101319');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#999999';
  rCtx.fillRect(0, 0, size, size);

  // Radial stone slab joints
  ctx.strokeStyle = 'rgba(8, 10, 14, 0.65)';
  ctx.lineWidth = 4;
  rCtx.strokeStyle = '#dcdcdc';
  rCtx.lineWidth = 5;

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 110, cy + Math.sin(a) * 110);
    ctx.lineTo(cx + Math.cos(a) * 490, cy + Math.sin(a) * 490);
    ctx.stroke();

    rCtx.beginPath();
    rCtx.moveTo(cx + Math.cos(a) * 110, cy + Math.sin(a) * 110);
    rCtx.lineTo(cx + Math.cos(a) * 490, cy + Math.sin(a) * 490);
    rCtx.stroke();
  }

  // Concentric carved stone circles
  [120, 240, 360, 445, 478].forEach((r, idx) => {
    ctx.strokeStyle = idx >= 3 ? 'rgba(218, 165, 68, 0.72)' : 'rgba(8, 10, 14, 0.55)';
    ctx.lineWidth = idx >= 3 ? 6 : 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    rCtx.strokeStyle = idx >= 3 ? '#484848' : '#d0d0d0';
    rCtx.lineWidth = idx >= 3 ? 6 : 4;
    rCtx.beginPath();
    rCtx.arc(cx, cy, r, 0, Math.PI * 2);
    rCtx.stroke();
  });

  // Center martial arts Yin/Shadow Clash crest
  ctx.strokeStyle = 'rgba(218, 165, 68, 0.55)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 86, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle scuff marks & stone grain
  for (let i = 0; i < 1800; i++) {
    const px = Math.random() * size;
    const py = Math.random() * size;
    const v = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillStyle = v;
    ctx.fillRect(px, py, 3, 3);
  }

  return {
    map: finalizeColorTexture(canvas, maxAnisotropy, 1, 1),
    roughnessMap: finalizeDataTexture(roughCanvas, maxAnisotropy, 1, 1),
  };
}

/**
 * Generates a soft radial contact shadow texture for grounding fighters on the arena floor.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = createCanvas(size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
