/**
 * 版本一致性校验（`npm run check:version`）。
 *
 * 为什么需要它：`docs/versioning.md` 定了规则，但规则不会自己执行。
 * 本项目第一轮开发就出过这个问题 —— 六个 commit 里有一次用户可见的
 * 配色重做（按规则该升 MINOR），`package.json` 却一路停在 1.0.0，
 * 也一个 tag 都没打。文档写了却没人照着做，等于没写。
 *
 * 这个脚本把「文档里的规则」变成「CI 会失败的断言」：
 *   1. package.json 的 version 必须是合法 SemVer（且不带 v 前缀）
 *   2. 最新 tag（如果有）必须与 package.json 的 version 一致
 *   3. 源码里不许硬编码版本号（唯一真相是 package.json）
 *   4. 构建期常量 __APP_VERSION__ 必须真的被注入
 *
 * 断言 2 是「有 tag 才检查」：允许在开发过程中先改 package.json、
 * 发布时再打 tag，但不允许两者长期不一致。
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let failed = 0
const pass = (msg) => console.log(`PASS  ${msg}`)
const fail = (msg) => {
  failed++
  console.log(`FAIL  ${msg}`)
}

const pkgPath = resolve(root, 'package.json')
let pkg
try {
  // 去掉可能存在的 BOM：Windows 上用某些编辑器 / PowerShell 回写
  // 会带上 U+FEFF，JSON.parse 直接抛 "Unexpected token '﻿'"，
  // 而报错信息里的 BOM 是不可见字符，排查起来极其费劲。
  const raw = readFileSync(pkgPath, 'utf8').replace(/^\uFEFF/, '')
  pkg = JSON.parse(raw)
} catch (err) {
  console.error(`FAIL  无法解析 package.json：${err.message}`)
  console.error('      如果是 BOM 导致，用不带 BOM 的 UTF-8 保存（PowerShell 用 -Encoding utf8NoBOM）')
  process.exit(1)
}
const version = String(pkg.version ?? '')

// —— 1. 合法 SemVer ——
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
if (SEMVER.test(version)) pass(`package.json version = ${version}（合法 SemVer）`)
else fail(`package.json version = "${version}" 不是合法 SemVer（应为 X.Y.Z，不带 v 前缀）`)

// —— 2. 最新 tag 与 version 一致 ——
function gitSafe(args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return null
  }
}

const tagList = gitSafe(['tag', '-l', 'v*', '--sort=-v:refname'])
if (tagList === null) {
  // 不是 git 仓库（例如只拿到 dist 的场景），跳过而不是失败
  console.log('SKIP  不是 git 仓库，跳过 tag 比对')
} else {
  const tags = tagList ? tagList.split(/\r?\n/).filter(Boolean) : []
  if (!tags.length) {
    console.log('SKIP  还没有任何 tag（首次发版前是正常的）')
  } else {
    const latest = tags[0]
    const latestBare = latest.replace(/^v/, '')
    // tag 允许指向「已完成发版」的提交，package.json 可能已经先行 +1，
    // 所以只在 version 落后于 tag 时报错（回退版本号几乎总是笔误）。
    if (latestBare === version) {
      pass(`最新 tag ${latest} 与 version 一致`)
    } else if (compareSemver(version, latestBare) > 0) {
      console.log(`SKIP  version ${version} 已高于最新 tag ${latest}，说明是待发版改动`)
    } else {
      fail(`version ${version} 低于最新 tag ${latest}（版本号不应回退，检查是否写错）`)
    }
  }
}

function compareSemver(a, b) {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i]
  }
  return 0
}

// —— 3. 源码不许硬编码版本号 ——
// 只看 src，排除 env.d.ts 里的声明（那不是值，是类型）。
const srcDir = resolve(root, 'src')
const offenders = []
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) {
      walk(p)
      continue
    }
    if (!/\.(ts|vue|js)$/.test(name)) continue
    if (name === 'env.d.ts') continue
    const text = readFileSync(p, 'utf8')
    // 匹配形如 'v1.1.0' / "1.1.0" 的字符串字面量
    const re = /['"`]v?\d+\.\d+\.\d+['"`]/g
    const hits = text.match(re)
    if (hits) offenders.push(`${p.replace(root, '').replace(/\\/g, '/')} → ${[...new Set(hits)].join(', ')}`)
  }
}
if (existsSync(srcDir)) {
  walk(srcDir)
  if (!offenders.length) pass('源码里没有硬编码版本号（唯一真相是 package.json）')
  else fail(`源码里硬编码了版本号：\n        ${offenders.join('\n        ')}`)
}

// —— 4. 构建期常量确实被注入到产物里 ——
const assets = resolve(root, 'dist', 'assets')
if (!existsSync(assets)) {
  console.log('SKIP  没有 dist/，先跑 npm run build 再验证注入')
} else {
  const chunks = readdirSync(assets).filter((f) => f.endsWith('.js'))
  const injected = chunks.some((f) => readFileSync(join(assets, f), 'utf8').includes(version))
  if (!injected) {
    fail(`构建产物里找不到版本号 ${version}，__APP_VERSION__ 可能没注入`)
  } else {
    pass(`构建产物里含版本号 ${version}（__APP_VERSION__ 注入生效）`)
  }
}

// —— 5. versioning.md 必须提到打 tag ——
// 这一条是给文档自身的：上一轮就是因为发布流程里漏了「打 tag」，
// 照着文档做自然不会有 tag。
const versioningDoc = resolve(root, 'docs', 'versioning.md')
if (existsSync(versioningDoc)) {
  const doc = readFileSync(versioningDoc, 'utf8')
  if (/git tag -a/.test(doc)) pass('versioning.md 的发布流程包含打 tag 步骤')
  else fail('docs/versioning.md 的发布流程缺少「git tag -a」步骤（文档漏了一步就没人会做）')
} else {
  fail('缺少 docs/versioning.md')
}

if (failed) {
  console.log('')
  console.error(`版本校验未通过（${failed} 项）`)
  process.exitCode = 1
} else {
  console.log('')
  console.log(`版本校验通过：${version}`)
}
