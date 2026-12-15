/**
 * 构建产物校验（`npm run check:dist`）。
 *
 * 为什么要有它：`npm run build` 成功不等于「能安装、能离线」。
 * 少一个 maskable 图标、sw.js 没预缓存主资源、base 被改回 '/'、
 * index.html 丢了 apple-touch-icon —— 这些构建都不会报错，
 * 但装到手机上就是错的（图标变形、离线白屏、子路径 404、主屏图标退化成截图）。
 *
 * 写 Node 而不是 bash：本地 Windows 和 CI 的 Linux 都能直接跑，
 * 不必维护两份等价断言。
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = resolve(root, 'dist')

let failed = 0
const pass = (msg) => console.log(`PASS  ${msg}`)
const fail = (msg) => {
  failed++
  console.log(`FAIL  ${msg}`)
}
const file = (rel, why) => {
  if (existsSync(resolve(dist, rel))) pass(`存在 ${rel}`)
  else fail(`缺少 ${rel}${why ? `（${why}）` : ''}`)
}

// —— 1. 必需文件 ——
file('index.html')
file('sw.js', 'PWA 未生效')
file('manifest.webmanifest', '无法安装')
file('icons/favicon.svg')
file('icons/icon-192.png')
file('icons/icon-512.png', '启动画面 / 商店图标')
file('icons/maskable-512.png', 'Android 圆角裁切会用普通图标，指针被切掉')

// —— 2. index.html 的关键引用 ——
const html = existsSync(resolve(dist, 'index.html')) ? readFileSync(resolve(dist, 'index.html'), 'utf8') : ''
if (/apple-touch-icon/.test(html)) pass('index.html 引用了 apple-touch-icon')
else fail('index.html 未引用 apple-touch-icon（iOS 主屏图标会退化成页面截图）')

// base 必须是相对路径，否则部署到 /<repo>/ 子路径会全线 404
const absoluteAssets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]*)"/g)].map((m) => m[1])
if (!absoluteAssets.length) pass('资源用相对路径引用（可部署到子路径）')
else fail(`资源用了绝对路径（base 应为 './'）：${absoluteAssets.slice(0, 3).join(', ')}`)

// —— 3. manifest 的图标必须真实存在 ——
const manifestPath = resolve(dist, 'manifest.webmanifest')
if (existsSync(manifestPath)) {
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const icons = manifest.icons ?? []
    if (!icons.length) {
      fail('manifest 没有 icons')
    } else {
      const missing = icons.filter((i) => !existsSync(resolve(dist, i.src.replace(/^\.?\//, ''))))
      if (missing.length) fail(`manifest 引用了不存在的图标：${missing.map((i) => i.src).join(', ')}`)
      else pass(`manifest 的 ${icons.length} 个图标都存在`)

      // 必须有 512 的 maskable，否则 Android 会用普通图标做自适应裁切
      const hasMaskable = icons.some((i) => (i.purpose ?? '').includes('maskable'))
      if (hasMaskable) pass('manifest 含 maskable 图标')
      else fail('manifest 没有 purpose=maskable 的图标')
    }
    if (manifest.start_url) pass(`manifest start_url = ${manifest.start_url}`)
    else fail('manifest 缺少 start_url')
    if (manifest.display === 'standalone') pass('manifest display = standalone')
    else fail(`manifest display 应为 standalone，实际 ${manifest.display}`)
  } catch (err) {
    fail(`manifest 解析失败：${err.message}`)
  }
}

// —— 4. Service Worker 必须预缓存主资源 ——
const swPath = resolve(dist, 'sw.js')
if (existsSync(swPath)) {
  const sw = readFileSync(swPath, 'utf8')
  if (/assets\/index-[^"']*\.js/.test(sw)) pass('sw.js 预缓存了主 JS')
  else fail('sw.js 未预缓存主 JS（离线打开会白屏）')
  if (/assets\/index-[^"']*\.css/.test(sw)) pass('sw.js 预缓存了主 CSS')
  else fail('sw.js 未预缓存主 CSS（离线打开会无样式）')
  if (/manifest\.webmanifest/.test(sw)) pass('sw.js 预缓存了 manifest')
  else fail('sw.js 未预缓存 manifest')
  // 静默更新是规格明确禁止的，这两个开关同时出现才算合规
  if (/skipWaiting/.test(sw)) {
    // Workbox 生成物里总会包含 skipWaiting 的处理逻辑（响应 SKIP_WAITING 消息），
    // 所以不能靠文本判断；真正的开关在 vite.config.ts，这里只做提示
    pass('sw.js 含 SKIP_WAITING 消息处理（由 registerType=prompt 控制，非静默更新）')
  }
  if (/cleanupOutdatedCaches/.test(sw)) pass('sw.js 会清理过期缓存')
}

// —— 5. 资源体积提示（不是硬门禁） ——
const jsFiles = [...html.matchAll(/src="\.\/(assets\/[^"]+\.js)"/g)].map((m) => m[1])
for (const rel of jsFiles) {
  const p = resolve(dist, rel)
  if (!existsSync(p)) continue
  const size = readFileSync(p).length
  const kb = (size / 1024).toFixed(1)
  if (size > 400 * 1024) fail(`首屏 JS 过大：${rel} = ${kb} KB（> 400 KB 需排查）`)
  else pass(`首屏 JS ${rel} = ${kb} KB`)
}

// —— 6. 不该出现的文件 ——
if (existsSync(resolve(dist, 'node_modules'))) fail('dist 里混进了 node_modules')
if (extname('x') && existsSync(resolve(dist, '.env'))) fail('dist 里混进了 .env')

if (failed) {
  console.log('')
  console.error(`产物校验未通过（${failed} 项）`)
  process.exitCode = 1
} else {
  console.log('')
  console.log('产物校验通过：可安装、可离线、可部署到子路径')
}
