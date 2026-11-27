// 图片识字：tesseract.js 在手机本地跑，照片不会离开这台手机。
// 中文模型随 App 一起带着（约 20 MB）；识别引擎约 5 MB，第一次用时从网络加载。

const SCRIPT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
// 工作线程的脚本放在 App 自己的文件夹里：blob: 工作线程在 WKWebView 里容易被掐掉，
// 而且它 importScripts 的地址必须能加载，本地同源最稳。
const WORKER_URL = '/tesseract-worker.min.js';
// 量化过的中文模型只有 1.7 MB；完整的 best 模型约 20 MB，准得多，放在 App 根目录。
const LANG_PATH = '/';
// 发布包里万一漏了模型文件，先用 CDN 上的完整模型兜底，最后才用小的量化模型。
const LANG_PATH_FULL = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/chi_sim@1.0.0/4.0.0';
const LANG_PATH_FALLBACK = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/chi_sim@1.0.0/4.0.0_best_int';
const LANG = 'chi_sim';

const STAGE_LABEL = {
  'loading tesseract core': '加载识别引擎',
  'initializing tesseract': '启动识别引擎',
  'loading language traineddata': '加载中文模型',
  'initializing api': '准备识别',
  'recognizing text': '正在识别文字',
};

export function describeStage(status) {
  return STAGE_LABEL[status] || '正在识别';
}

let scriptPromise = null;
let worker = null;
let progressSink = null;
let cancelled = false;

function loadEngine() {
  if (window.Tesseract) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = SCRIPT_URL;
      tag.async = true;
      tag.onload = () => resolve();
      tag.onerror = () => {
        scriptPromise = null;
        reject(new Error('识别引擎加载失败，请检查网络后重试'));
      };
      document.head.appendChild(tag);
    });
  }
  return scriptPromise;
}

/// 工作线程还要 importScripts 远端的识别引擎；网络一断，WebKit 除了让
/// createWorker reject，还会把这个 worker 的加载失败再往全局抛一次
/// （NetworkError: Load failed），App 外层会把它当成崩溃。
/// 这里给临时创建的工作线程加一个 error 监听并 preventDefault：
/// tesseract 自己仍会收到错误并 reject，但不会再冒出全局错误。
async function createWorkerQuietly(options) {
  const NativeWorker = window.Worker;
  if (!NativeWorker) return window.Tesseract.createWorker(LANG, 1, options);

  const quiet = (event) => {
    try {
      event.preventDefault();
    } catch {}
  };
  const spawned = [];
  const GuardedWorker = class extends NativeWorker {
    constructor(...args) {
      super(...args);
      spawned.push(this);
      try {
        this.addEventListener('error', quiet);
      } catch {}
    }
  };

  window.Worker = GuardedWorker;
  try {
    return await window.Tesseract.createWorker(LANG, 1, options);
  } catch (error) {
    // 启动失败的 worker 不要留着后台继续下载。
    for (const instance of spawned) {
      try {
        instance.terminate();
      } catch {}
    }
    throw error;
  } finally {
    window.Worker = NativeWorker;
  }
}

function imageToCanvas(image) {
  if (typeof HTMLCanvasElement !== 'undefined' && image instanceof HTMLCanvasElement) return Promise.resolve(image);
  return new Promise((resolve, reject) => {
    const generated = typeof image !== 'string';
    const url = generated ? URL.createObjectURL(image) : image;
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      if (generated) URL.revokeObjectURL(url);
      resolve(canvas);
    };
    img.onerror = () => {
      if (generated) URL.revokeObjectURL(url);
      reject(new Error('这张图片读不出来，换一张试试'));
    };
    img.src = url;
  });
}

/// 整页识别时，最大的那行菜名容易被当成装饰/混进旁边的字。单独把顶部一条
/// 按「单行文字」再认一次，只留高置信度的汉字，菜名会稳很多。
async function readTitle(target, canvas) {
  const height = Math.max(1, Math.round(canvas.height * 0.22));
  const strip = document.createElement('canvas');
  strip.width = canvas.width;
  strip.height = height;
  const context = strip.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, strip.width, strip.height);
  context.drawImage(canvas, 0, 0, canvas.width, height, 0, 0, strip.width, strip.height);

  const sink = progressSink;
  progressSink = null;
  try {
    await target.setParameters({ tessedit_pageseg_mode: '7' });
    const { data } = await target.recognize(strip);
    const words = (data && data.words ? data.words : []).filter(
      (word) => word && word.confidence >= 60 && /[\u4e00-\u9fff]/.test(word.text || ''),
    );
    const title = words
      .map((word) => String(word.text).replace(/[^\u4e00-\u9fff]/g, ''))
      .join('')
      .slice(0, 20);
    return title.length >= 2 ? title : '';
  } finally {
    progressSink = sink;
    try {
      await target.setParameters({ tessedit_pageseg_mode: '3' });
    } catch {}
  }
}

/// 一次识别：onProgress({stage, label, progress})，返回 { text, title }
export async function recognize(image, onProgress) {
  cancelled = false;
  progressSink = onProgress || null;
  await loadEngine();
  if (cancelled) throw new Error('已取消');

  if (!worker) {
    const options = {
      // 模型已经是本地文件，不需要 tesseract 再往 IndexedDB 里缓存一份。
      cacheMethod: 'none',
      logger: (message) => {
        if (!progressSink) return;
        progressSink({
          stage: message.status,
          label: describeStage(message.status),
          progress: typeof message.progress === 'number' ? message.progress : 0,
        });
      },
      errorHandler: (error) => console.warn('[ocr]', error && error.message ? error.message : error),
    };

    // 依次尝试：本机完整模型 → CDN 完整模型 → CDN 量化模型。
    // 发布包正常时第一次就成功，后两次只是兜底。
    const attempts = [
      { langPath: LANG_PATH, workerPath: WORKER_URL, workerBlobURL: false },
      { langPath: LANG_PATH_FULL },
      { langPath: LANG_PATH_FALLBACK },
    ];
    let created = null;
    try {
      for (const attempt of attempts) {
        if (cancelled) throw new Error('已取消');
        try {
          created = await createWorkerQuietly({ ...options, ...attempt });
          break;
        } catch (error) {
          console.warn('[ocr]', attempt.langPath, error);
        }
      }
      if (!created) throw new Error('识别引擎没加载成功');
    } catch (error) {
      if (cancelled) throw new Error('已取消');
      console.warn('[ocr]', error);
      throw new Error('识别引擎没加载成功，检查一下网络再试一次');
    }
    if (cancelled) {
      try {
        await created.terminate();
      } catch {}
      throw new Error('已取消');
    }
    worker = created;
  }

  let canvas;
  try {
    canvas = await imageToCanvas(image);
  } catch (error) {
    progressSink = null;
    throw error;
  }
  if (cancelled) throw new Error('已取消');

  try {
    const { data } = await worker.recognize(canvas);
    if (cancelled) throw new Error('已取消');
    const text = (data && data.text) || '';
    let title = '';
    try {
      title = await readTitle(worker, canvas);
    } catch (error) {
      console.warn('[ocr] title', error);
    }
    return { text, title };
  } catch (error) {
    if (cancelled) throw new Error('已取消');
    // 引擎坏了就丢掉，下次重新来过
    const broken = worker;
    worker = null;
    try {
      await broken.terminate();
    } catch {}
    throw new Error(error && error.message ? error.message : '识别失败');
  } finally {
    progressSink = null;
  }
}

export async function cancel() {
  cancelled = true;
  progressSink = null;
  const current = worker;
  worker = null;
  if (current) {
    try {
      await current.terminate();
    } catch {}
  }
}

export function warmUp() {
  loadEngine().catch(() => {});
}
