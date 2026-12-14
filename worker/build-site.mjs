// 把 dist 里的静态文件打进 Worker，让 app.aiyz.cloud 直接出页面。
//
// 为什么不在 github.io 上放着：那个域名在国内经常打不开（白屏、一直转圈），
// 而 api.aiyz.cloud 是同一个 Cloudflare 账号、同一套边缘节点，家里人那边是通的。
// 页面和接口同一个站点，还省掉一整段跨域。
//
// 用法：在 web 里 node build.mjs，然后 node worker/build-site.mjs。
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(here, '..');
const dist = path.join(app, 'dist');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

// 只打进页面真正要用的那几个文件；照片、模型这些不进 Worker。
const FILES = ['index.html', 'app.js', 'app.css', 'sw.js', 'icon.svg', 'icon.png', 'manifest.webmanifest'];

const map = {};
for (const name of FILES) {
  const ext = path.extname(name);
  const file = path.join(dist, name);
  // 图片是二进制，按 base64 塞进 JS 字符串，Worker 那边再解回来。
  const isBinary = ['.png', '.jpg', '.ico'].includes(ext);
  const body = isBinary ? (await readFile(file)).toString('base64') : await readFile(file, 'utf8');
  map[`/${name}`] = isBinary
    ? [TYPES[ext] || 'application/octet-stream', body, 1]
    : [TYPES[ext] || 'application/octet-stream', body];
}

const html = map['/index.html'][1];
const version = (html.match(/app\.js\?v=([a-z0-9]+)/) || [])[1] || `t${Date.now()}`;

const out = `// 自动生成，别手改。重新生成：在 web 里 node build.mjs，再 node worker/build-site.mjs
export const SITE_VERSION = ${JSON.stringify(version)};

export default ${JSON.stringify(map)};
`;

await writeFile(path.join(here, 'site.js'), out);
console.log(`[site] ${Object.keys(map).length} 个文件，版本 ${version}，${(out.length / 1024).toFixed(0)} KB`);
