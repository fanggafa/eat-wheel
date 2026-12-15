#!/usr/bin/env node
/**
 * 生成「标题已填、正文交给模板」的 GitHub 新建 PR 链接。
 *
 * ## 为什么只预填 title
 *
 * GitHub 的 `compare/...?expand=1`：
 *   - 不带 `&body=` → 自动把 `.github/pull_request_template.md` 填进正文
 *   - 带 `&body=`   → **整段覆盖模板**，板块和勾选项全没了
 *
 * 模板约 400 字，`encodeURIComponent` 后必然 2000+ 字符。
 * 链接是拿来点的，不是拿来读的 —— 所以默认输出短链接，
 * 改动说明单独打印成可直接复制的文本块。
 *
 * `--with-body` 留给「必须一条链接带走全部内容」的场合（例如发给别人）。
 *
 * 模板从文件实时读取，脚本里不留副本 —— 否则模板一改副本就悄悄过时。
 *
 * ## 用法
 *
 *   node scripts/pr-url.mjs --title "docs: 修 xxx" --desc "一句话说明"
 *   node scripts/pr-url.mjs --title "..." --desc-file 说明.txt
 *   node scripts/pr-url.mjs --title "..." --desc "..." --branch docs/xxx
 */
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TEMPLATE = resolve(ROOT, '.github/pull_request_template.md')
const REPO = 'https://github.com/fanggafa/what-to-eat'

const argv = process.argv.slice(2)
function arg(name) {
  const i = argv.indexOf('--' + name)
  return i !== -1 && argv[i + 1] ? argv[i + 1] : null
}

const title = arg('title')
if (!title) {
  console.error('缺少 --title')
  process.exit(1)
}

let desc = arg('desc')
if (!desc) {
  const f = arg('desc-file')
  if (f) desc = readFileSync(resolve(process.cwd(), f), 'utf8').trim()
}
if (!desc) {
  console.error('缺少 --desc 或 --desc-file')
  process.exit(1)
}

const branch =
  arg('branch') ||
  execSync('git rev-parse --abbrev-ref HEAD', { cwd: ROOT, encoding: 'utf8' }).trim()

/**
 * 把改动说明填进模板的「改动说明」板块，并剥掉占位注释。
 *
 * 按**板块标题**定位而不是字面量注释：标题是结构标识，本应稳定；
 * 注释只是给人看的提示，文案随时会改。
 *
 * @param {string} template 模板原文
 * @param {string} description 改动说明
 * @returns {string}
 */
function fillDesc(template, description) {
  const HEAD = /^##\s*改动说明\s*$/m
  const m = template.match(HEAD)
  if (!m) {
    console.error('模板里找不到 `## 改动说明` 板块，请检查 ' + TEMPLATE)
    process.exit(1)
  }

  const startOfBody = m.index + m[0].length
  const rest = template.slice(startOfBody)
  const nextHead = rest.search(/^##\s/m)
  const tail = nextHead < 0 ? '' : rest.slice(nextHead)

  let body =
    template.slice(0, startOfBody) + '\n\n' + description.trim() + '\n\n' + tail

  body = body.replace(/<!--[\s\S]*?-->\n?/g, '').replace(/\n{3,}/g, '\n\n').trim()
  return body
}

const withBody = argv.includes('--with-body')

let url = `${REPO}/compare/main...${encodeURIComponent(branch)}?expand=1&title=${encodeURIComponent(title)}`

if (withBody) {
  const template = readFileSync(TEMPLATE, 'utf8')
  url += `&body=${encodeURIComponent(fillDesc(template, desc))}`
}

console.log(url)
console.error(`\n分支: ${branch}`)
console.error(`URL 长度: ${url.length}`)

if (!withBody) {
  console.error('\n--- 改动说明（复制后贴到 PR 正文的「改动说明」节）---')
  console.error(desc.trim())
  console.error('--- 结束 ---')
  console.error('\n正文其余板块由 GitHub 自动填模板，勾选项自己勾。')
}
