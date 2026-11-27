// 照片处理：存一份大图（最长边 1600）和一份缩略图（640）。

const FULL_EDGE = 1600;
const THUMB_EDGE = 640;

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
        const base64 = data.split(',')[1];
        const binary = atob(base64);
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
