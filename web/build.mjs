// 把 Mini App 的源码打成自包含的静态站点：dist/index.html + app.js + app.css。
// 用 Rollup（纯 JS）而不是 esbuild，因为 iOS 上跑不了原生二进制；这样本机和 GitHub Actions 都能构建。
import { rollup } from 'rollup';
import commonjs from '@rollup/plugin-commonjs';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import replace from '@rollup/plugin-replace';
import Babel from '@babel/standalone';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(here, '..');
const dist = path.resolve(app, 'dist');
const styles = [];

// 源码是 JSX，且 .css 只能在 App 里 import，浏览器和 Rollup 都不直接认，这里一起转掉。
const jsx = {
  name: 'app-jsx',
  async transform(code, id) {
    if (!id.startsWith(app)) return null;
    if (id.endsWith('.css')) return null;
    const stripped = code.replace(/^import\s+['"](\.[^'"]+\.css)['"];?[ \t]*$/gm, (line, spec) => {
      styles.push(spec.replace(/^\.\//, ''));
      return '';
    });
    const out = Babel.transform(stripped, {
      filename: id,
      presets: [['react', { runtime: 'automatic' }]],
      sourceType: 'module',
    });
    return { code: out.code, map: null };
  },
  load(id) {
    if (id.endsWith('.css')) return 'export default "";';
    return null;
  },
};

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

const bundle = await rollup({
  input: path.join(here, 'main.jsx'),
  plugins: [
    jsx,
    nodeResolve({ browser: true, extensions: ['.js', '.jsx'], modulePaths: [path.join(here, 'node_modules')] }),
    replace({ preventAssignment: true, values: { 'process.env.NODE_ENV': JSON.stringify('production') } }),
    commonjs(),
  ],
  onwarn(warning, warn) {
    if (warning.code === 'CIRCULAR_DEPENDENCY') return;
    warn(warning);
  },
});

await bundle.write({
  file: path.join(dist, 'app.js'),
  format: 'es',
  sourcemap: false,
});
await bundle.close();

// 两个样式表按 App 里的 import 顺序拼成一个文件。
let css = '';
for (const file of styles) css += `\n/* ${file} */\n` + (await readFile(path.join(app, file), 'utf8'));
await writeFile(path.join(dist, 'app.css'), css);

// 识别资源跟站点放在一起；相对路径这样挂在 GitHub Pages 的 /仓库名/ 下面也能找到。
for (const asset of [
  'tesseract-worker.min.js',
  'tesseract.min.js',
  'tesseract-core-simd-lstm.wasm.js',
  'chi_sim.traineddata.gz',
]) {
  try {
    await cp(path.join(app, asset), path.join(dist, asset));
  } catch {
    console.warn('[build] 缺少', asset, '，识别会退回 CDN 上的资源');
  }
}
// index.html 里给 app.js / app.css 带上内容指纹：GitHub Pages 对这两个文件
// 有 10 分钟缓存，不带指纹的话推完代码用户要看旧版最多十分钟。
const indexHtml = await readFile(path.join(here, 'index.html'), 'utf8');
const fingerprint = (await readFile(path.join(dist, 'app.js'))).length.toString(36) +
  (await readFile(path.join(dist, 'app.css'))).length.toString(36);
await writeFile(
  path.join(dist, 'index.html'),
  indexHtml
    .replace('./app.css', `./app.css?v=${fingerprint}`)
    .replace('./app.js', `./app.js?v=${fingerprint}`),
);
await cp(path.join(here, 'manifest.webmanifest'), path.join(dist, 'manifest.webmanifest'));

console.log('[build] 好了：', path.relative(app, dist));
