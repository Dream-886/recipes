// 照片处理：存一份大图（最长边 1600）和一份缩略图（640）。
//
// 另外还有给 OCR 用的预处理：手机拍的配方纸常见三个毛病——歪、光不匀（有阴影/反光）、
// 字和背景对比不够。这里在本地用 canvas 全部解决，照片不出这台设备：
//   1. 纠偏：投影法估出歪斜角度，转正；
//   2. 提对比：按 2%/98% 分位拉直灰度，纸白字黑；
//   3. 去阴影：背景明暗不匀时，用局部背景估计做除法归一化，阴影就被抹平；
//   4. 兜底：对比仍然不足时再上 Otsu 二值化。

const FULL_EDGE = 1600;
const THUMB_EDGE = 640;
const OCR_MAX_EDGE = 1800; // OCR 甜点区：1500–2000，太大反而慢
const SKEW_LIMIT = 8.5; // 只纠正 ±8.5 度，再歪就不是拍照歪，是纸本身斜
const SKEW_STEP = 0.5;
// 小角度不用转：tesseract 自己会做行基线纠偏，而旋转会带来重采样模糊，
// 白白把字认糊。只有歪得明显时才值得动手。
const SKEW_APPLY = 4;

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(source);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('这张图片读不出来，换一张试试'));
    };
    img.decoding = 'async';
    img.src = url;
  });
}

function fit(img, edge) {
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  const scale = Math.min(1, edge / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function encode(canvas, quality) {
  return new Promise((resolve, reject) => {
    if (!canvas.toBlob) {
      try {
        const data = canvas.toDataURL('image/jpeg', quality);
        const b64 = data.split(',')[1];
        const binary = atob(b64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        resolve(new Blob([bytes], { type: 'image/jpeg' }));
      } catch (error) {
        reject(error);
      }
      return;
    }
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('图片压缩失败'))), 'image/jpeg', quality);
  });
}

export async function preparePhoto(file) {
  const { img, url } = await loadImage(file);
  try {
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    const [blob, thumb] = await Promise.all([encode(fit(img, FULL_EDGE), 0.85), encode(fit(img, THUMB_EDGE), 0.7)]);
    return { blob, thumb, width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ── OCR 预处理 ─────────────────────────────────────────────

function pixelsOf(canvas) {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
  const { width, height, data } = imageData;
  const gray = new Uint8ClampedArray(width * height);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    gray[p] = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) | 0;
  }
  return { width, height, gray };
}

/// 2%/98% 分位拉伸：把最暗和最亮的两个百分位拉到纯黑纯白，中间线性重映射。
function stretch(gray) {
  const histogram = new Uint32Array(256);
  for (let i = 0; i < gray.length; i += 1) histogram[gray[i]] += 1;
  const total = gray.length;
  let sum = 0;
  let low = 0;
  for (let v = 0; v < 256; v += 1) {
    sum += histogram[v];
    if (sum >= total * 0.02) {
      low = v;
      break;
    }
  }
  sum = 0;
  let high = 255;
  for (let v = 0; v < 256; v += 1) {
    sum += histogram[v];
    if (sum >= total * 0.98) {
      high = v;
      break;
    }
  }
  if (high - low < 24) return { gray, span: high - low };
  const table = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v += 1) {
    const t = ((v - low) * 255) / (high - low);
    table[v] = t < 0 ? 0 : t > 255 ? 255 : t;
  }
  const out = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i += 1) out[i] = table[gray[i]];
  return { gray: out, span: high - low };
}

/// 光线均匀度：切成 8×8 块，看各块平均亮度的差别。差别大＝有阴影。
function lightingSpread(gray, width, height) {
  const blocks = 8;
  const bw = Math.floor(width / blocks);
  const bh = Math.floor(height / blocks);
  if (bw < 4 || bh < 4) return 0;
  const means = [];
  for (let by = 0; by < blocks; by += 1) {
    for (let bx = 0; bx < blocks; bx += 1) {
      let sum = 0;
      let count = 0;
      for (let y = by * bh; y < (by + 1) * bh; y += 1) {
        for (let x = bx * bw; x < (bx + 1) * bw; x += 1) {
          sum += gray[y * width + x];
          count += 1;
        }
      }
      if (count) means.push(sum / count);
    }
  }
  if (means.length < 4) return 0;
  const average = means.reduce((a, b) => a + b, 0) / means.length;
  const variance = means.reduce((a, b) => a + (b - average) ** 2, 0) / means.length;
  return Math.sqrt(variance);
}

/// 积分图 + 局部均值阈值（Bradley 式）：背景明暗不匀时把阴影去掉。
function adaptiveBinary(gray, width, height) {
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let rowSum = 0;
    for (let x = 0; x < width; x += 1) {
      rowSum += gray[y * width + x];
      integral[(y + 1) * (width + 1) + (x + 1)] = integral[y * (width + 1) + (x + 1)] + rowSum;
    }
  }
  const half = Math.max(8, Math.round(Math.min(width, height) / 24));
  const out = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - half);
    const y1 = Math.min(height - 1, y + half);
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - half);
      const x1 = Math.min(width - 1, x + half);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[(y1 + 1) * (width + 1) + (x1 + 1)] -
        integral[y0 * (width + 1) + (x1 + 1)] -
        integral[(y1 + 1) * (width + 1) + x0] +
        integral[y0 * (width + 1) + x0];
      const localMean = sum / area;
      const value = gray[y * width + x];
      out[y * width + x] = value < localMean - 12 ? 0 : 255;
    }
  }
  return out;
}

/// 投影法估歪斜角：图按不同角度斜切时，行与行对齐的那一行像素和的起伏最大。
///
/// `shadowed` 为真时（有阴影/反光），全局阈值会把阴影当成纸、纸当成墨，
/// 判断整个反了——实测带阴影的图 3°、5° 一律估成 0°。
/// 这时改用局部自适应阈值找墨迹（Bradley），它天生扛阴影。
function estimateSkew(gray, width, height, shadowed = false) {
  const scale = Math.min(1, 600 / width);
  const sw = Math.max(40, Math.round(width * scale));
  const sh = Math.max(40, Math.round(height * scale));

  const small = new Uint8Array(sw * sh);
  let sum = 0;
  for (let y = 0; y < sh; y += 1) {
    const sy = Math.min(height - 1, Math.round(y / scale));
    for (let x = 0; x < sw; x += 1) {
      const sx = Math.min(width - 1, Math.round(x / scale));
      const value = gray[sy * width + sx];
      small[y * sw + x] = value;
      sum += value;
    }
  }
  const mean = sum / small.length;
  const inkIsDark = mean >= 127;

  // 阴影场景：先把整张图按局部亮度二值化（0=墨，255=纸），再用它找墨迹。
  let mask = null;
  if (shadowed) {
    try {
      mask = adaptiveBinary(gray, width, height);
    } catch {
      mask = null;
    }
  }

  const ink = new Uint8Array(sw * sh);
  let inkCount = 0;
  for (let i = 0; i < small.length; i += 1) {
    let isInk;
    if (mask) {
      const my = Math.min(height - 1, Math.round(Math.floor(i / sw) / scale));
      const mx = Math.min(width - 1, Math.round((i % sw) / scale));
      isInk = mask[my * width + mx] === 0;
    } else {
      const dark = small[i] < mean;
      isInk = inkIsDark ? dark : !dark;
    }
    if (isInk) {
      ink[i] = 1;
      inkCount += 1;
    }
  }
  // 整幅图几乎没有明暗差，多半不是文字照片，别乱纠。
  if (inkCount < small.length * 0.002 || inkCount > small.length * 0.6) return 0;

  const step = Math.tan((SKEW_STEP * Math.PI) / 180);
  const maxSlope = Math.tan((SKEW_LIMIT * Math.PI) / 180);
  const rows = Math.ceil(sh + Math.abs(maxSlope) * sw) + 3;
  let bestSlope = 0;
  let bestScore = -1;

  for (let slope = -maxSlope; slope <= maxSlope + 1e-9; slope += step) {
    const counts = new Float32Array(rows);
    for (let y = 0; y < sh; y += 1) {
      for (let x = 0; x < sw; x += 1) {
        if (!ink[y * sw + x]) continue;
        const shifted = Math.round(y - slope * x) + 1;
        if (shifted >= 0 && shifted < rows) counts[shifted] += 1;
      }
    }
    let total = 0;
    let sumSq = 0;
    for (let i = 0; i < rows; i += 1) {
      total += counts[i];
      sumSq += counts[i] * counts[i];
    }
    const score = sumSq / (total || 1);
    if (score > bestScore) {
      bestScore = score;
      bestSlope = slope;
    }
  }

  const degrees = (Math.atan(bestSlope) * 180) / Math.PI;
  return Math.abs(degrees) < SKEW_STEP / 2 ? 0 : degrees;
}

/// 旋转纠偏。
function rotate(canvas, degrees) {
  if (!degrees) return canvas;
  const radian = (-degrees * Math.PI) / 180;
  const { width, height } = canvas;
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const context = out.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, out.width, out.height);
  context.translate(width / 2, height / 2);
  context.rotate(radian);
  context.imageSmoothingQuality = 'high';
  context.drawImage(canvas, -width / 2, -height / 2);
  context.setTransform(1, 0, 0, 1, 0, 0);
  return out;
}

function putGray(canvas, gray) {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const imageData = context.createImageData(canvas.width, canvas.height);
  for (let p = 0; p < gray.length; p += 1) {
    const value = gray[p];
    const at = p * 4;
    imageData.data[at] = value;
    imageData.data[at + 1] = value;
    imageData.data[at + 2] = value;
    imageData.data[at + 3] = 255;
  }
  context.putImageData(imageData, 0, 0);
  return canvas;
}

/// 主入口：给一张照片，返回处理好的 canvas 和诊断数字。
export async function preprocessForOcr(source) {
  const { img, url } = await loadImage(source);
  try {
    const scale = Math.min(1, OCR_MAX_EDGE / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
    canvas.height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.imageSmoothingQuality = 'high';
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(img, 0, 0, canvas.width, canvas.height);

    const before = pixelsOf(canvas);
    // 先拉对比、测光照——这决定歪斜角能不能估准（带阴影时要用局部阈值找墨迹）。
    const pre = stretch(before.gray);
    const preSpread = lightingSpread(pre.gray, before.width, before.height);
    const detected = estimateSkew(pre.gray, before.width, before.height, preSpread > 14);
    // 小角度不转：tesseract 自己会纠行基线，旋转反而把字认糊。
    const skew = Math.abs(detected) >= SKEW_APPLY ? detected : 0;
    const straight = rotate(canvas, skew);
    const { width, height, gray } = pixelsOf(straight);
    const stretched = stretch(gray);
    const spread = lightingSpread(stretched.gray, width, height);
    const contrast = stretched.span;
    // 光线不匀或对比太弱就二值化；否则保留灰度，字迹更完整。
    const binarize = spread > 14 || contrast < 70;
    const finalGray = binarize ? adaptiveBinary(stretched.gray, width, height) : stretched.gray;
    const result = putGray(straight, finalGray);
    return {
      canvas: result,
      stats: {
        skew: Math.round(skew * 10) / 10,
        detectedSkew: Math.round(detected * 10) / 10,
        contrast: Math.round(contrast),
        lighting: Math.round(spread),
        binarized: binarize,
        width,
        height,
      },
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/// 诊断文字：给用户一句人话建议。
export function ocrAdvice(stats) {
  if (!stats) return '';
  const notes = [];
  if (Math.abs(stats.skew) >= 0.5) notes.push(`已自动转正 ${Math.abs(stats.skew)}°`);
  if (stats.lighting > 14) notes.push('已去掉阴影和反光');
  if (stats.contrast < 70) notes.push('对比度偏低，已提亮');
  if (!notes.length) return '照片清晰，已按原样识别';
  return notes.join('，');
}
