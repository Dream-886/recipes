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

// index.html 里给 app.js / app.css 带上内容指纹：GitHub Pages 对这两个文件
// 有 10 分钟缓存，不带指纹的话推完代码用户要看旧版最多十分钟。
const indexHtml = await readFile(path.join(here, 'index.html'), 'utf8');
const fingerprint = (await readFile(path.join(dist, 'app.js'))).length.toString(36) +
  (await readFile(path.join(dist, 'app.css'))).length.toString(36);
await writeFile(
  path.join(dist, 'index.html'),
  indexHtml
    .replace('./app.css', `./app.css?v=${fingerprint}`)
    // 先把 script 的地址补上指纹，再插 modulepreload，顺序反了会把两处都吃掉。
    .replace('./app.js', `./app.js?v=${fingerprint}`)
    // 把主包的预加载提到 head、样式表之前：JS 和 CSS 同时开始下载，
    // 不用等样式表解析到 body 尾部才开始下 JS。
    .replace(
      '<link rel="stylesheet" href="./app.css',
      `<link rel="modulepreload" href="./app.js?v=${fingerprint}" />\n    <link rel="stylesheet" href="./app.css`,
    ),
);
await cp(path.join(here, 'manifest.webmanifest'), path.join(dist, 'manifest.webmanifest'));
await cp(path.join(here, 'icon.svg'), path.join(dist, 'icon.svg'));
await cp(path.join(here, 'icon.png'), path.join(dist, 'icon.png'));

// Service Worker 的缓存名要跟着这一版走：换了资源就把版本号换掉，
// 旧缓存会在 activate 里被删干净。用和 index.html 同一个指纹，两边不会错位。
const swSource = await readFile(path.join(here, 'sw.js'), 'utf8');
await writeFile(path.join(dist, 'sw.js'), swSource.replace('__BUILD_VERSION__', fingerprint));

console.log('[build] 好了：', path.relative(app, dist));
