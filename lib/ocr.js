// 图片识字：tesseract.js 在手机本地跑，照片不会离开这台手机。
//
// 中文模型随 App 一起带着（约 20 MB）；识别引擎约 5 MB，第一次用时从网络加载。
//
// 这台设备上 jsdelivr 有时连不上（国内网络常见），所以引擎、模型、核心 wasm
// 都准备了两条路：优先同源的本地文件，其次 unpkg，最后才 jsdelivr。
// 哪条先通用哪条，后面几次就跟着走哪条，不再每张图都从头试。

const LANG = 'chi_sim';

// 同源资源（识别脚本、worker、模型）都放在 App 自己的目录下。
// 用相对地址解析：放在 fishapp://recipes/ 下、还是网页版 /recipes/ 下都能找对。
const BASE = (() => {
  try {
    return new URL('.', document.baseURI || 'file:///');
  } catch {
    return new URL('./', 'file:///');
  }
})();

const localUrl = (name) => new URL(name, BASE).href;

const SCRIPT_URLS = [
  'https://unpkg.com/tesseract.js@5.1.1/dist/tesseract.min.js',
  'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
];

// 识别核心（wasm，约 4 MB）。worker 默认从 jsdelivr 取，这里显式指定。
const CORE_PATHS = [
  'https://unpkg.com/tesseract.js-core@v5.1.1',
  'https://cdn.jsdelivr.net/npm/tesseract.js-core@v5.1.1',
];

// 语言模型：本地完整模型 → unpkg 量化模型 → unpkg 完整模型 → jsdelivr 兜底。
const LANG_PATHS = [
  { langPath: localUrl(''), label: '本地模型' },
  { langPath: 'https://unpkg.com/@tesseract.js-data/chi_sim@1.0.0/4.0.0_best_int', label: 'unpkg 量化模型' },
  { langPath: 'https://unpkg.com/@tesseract.js-data/chi_sim@1.0.0/4.0.0', label: 'unpkg 完整模型' },
  { langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/chi_sim@1.0.0/4.0.0_best_int', label: 'jsdelivr 量化模型' },
  { langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/chi_sim@1.0.0/4.0.0', label: 'jsdelivr 完整模型' },
];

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
// 上一次成功的组合，后面就先用它，省得每次都从头试一遍网络。
let preferred = { core: 0, lang: 0 };

function loadEngine() {
  if (window.Tesseract) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = (async () => {
      let lastError = null;
      for (const url of SCRIPT_URLS) {
        try {
          await new Promise((resolve, reject) => {
            const tag = document.createElement('script');
            tag.src = url;
            tag.async = true;
            tag.onload = resolve;
            tag.onerror = () => {
              tag.remove();
              reject(new Error(`识别引擎加载失败（${url}）`));
            };
            document.head.appendChild(tag);
          });
          return;
        } catch (error) {
          lastError = error;
        }
      }
      scriptPromise = null;
      throw lastError || new Error('识别引擎加载失败，请检查网络后重试');
    })();
  }
  return scriptPromise;
}

/// 工作线程还要 importScripts 远端的识别核心；网络一断，WebKit 除了让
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

/// 某个模型地址是否真的能拿到。网页版（GitHub Pages）里本地模型可能没随站发布，
/// 这时 worker 会在取模型时一直挂着、既不成功也不报错——只能先自己探一下。
async function probeModel(url, timeout = 4000) {
  const tryGet = async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(url, { headers: { Range: 'bytes=0-0' }, signal: controller.signal, cache: 'no-store' });
      return response.ok || response.status === 206;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    let response;
    try {
      response = await fetch(url, { method: 'HEAD', signal: controller.signal, cache: 'no-store' });
    } finally {
      clearTimeout(timer);
    }
    // 明确没有 = 不用试了；有内容长度 = 肯定能下。
    if (response.status === 404 || response.status === 403) return false;
    if (response.ok) {
      const size = Number(response.headers.get('content-length') || '0');
      if (size > 0) return true;
    }
    // 有些服务器不支持 HEAD，退回读一个字节确认。
    return await tryGet();
  } catch {
    // HEAD 本身不支持（比如 App 内的 file: 协议）时，试试 GET。
    return await tryGet();
  }
}

/// 单次尝试加个超时：模型地址存在但下不动时，别让整次识别一直转圈。
function withTimeout(promise, timeout, message) {
  let timer = null;
  const guard = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeout);
  });
  return Promise.race([promise, guard]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/// 依次尝试各个「核心 + 模型」的组合，成功的那个记下来，下次先用。
async function spawnWorker(baseOptions) {
  // 先探一遍各个模型地址：拿不到的直接剔掉，省得在它上面白等。
  const usable = [];
  for (let index = 0; index < LANG_PATHS.length; index += 1) {
    const entry = LANG_PATHS[index];
    const ok = await probeModel(`${entry.langPath.replace(/\/$/, '')}/${LANG}.traineddata.gz`);
    if (ok) usable.push({ ...entry, index });
  }
  if (!usable.length) throw new Error('中文模型下载不到，检查一下网络再试一次');

  const order = [];
  for (let i = 0; i < usable.length; i += 1) {
    for (let core = 0; core < CORE_PATHS.length; core += 1) {
      order.push({ core, lang: usable[i].index });
    }
  }
  // 把「上次成功的组合」提到最前，其余保持原有顺序。
  const best = order.findIndex((item) => item.core === preferred.core && item.lang === preferred.lang);
  if (best > 0) order.unshift(order.splice(best, 1)[0]);

  let lastError = null;
  for (const attempt of order) {
    if (cancelled) throw new Error('已取消');
    try {
      const created = await withTimeout(
        createWorkerQuietly({
          ...baseOptions,
          corePath: CORE_PATHS[attempt.core],
          langPath: LANG_PATHS[attempt.lang].langPath,
          workerPath: localUrl('tesseract-worker.min.js'),
          workerBlobURL: false,
        }),
        45000,
        '识别引擎启动超时，检查一下网络再试一次',
      );
      preferred = attempt;
      return created;
    } catch (error) {
      console.warn('[ocr]', CORE_PATHS[attempt.core], LANG_PATHS[attempt.lang].label, error);
      lastError = error;
    }
  }
  throw lastError || new Error('识别引擎没加载成功');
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

    let created = null;
    try {
      created = await spawnWorker(options);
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
