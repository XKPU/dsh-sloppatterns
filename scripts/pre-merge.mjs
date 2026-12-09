#!/usr/bin/env node
// Pre-merge checks for dsh-sloppatterns.
// Run locally:  npm run premerge   (or)   node scripts/pre-merge.mjs
// In CI:        .github/workflows/pre-merge.yml runs the same script on PR and push.
import { readFileSync, existsSync, statSync, mkdtempSync, rmSync, readdirSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CJK = /[\p{Script=Han}\u3000-\u303f\uff01-\uff60\uffe0-\uffe6]/u
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8')
const readJSON = (rel) => JSON.parse(read(rel))
const exists = (rel) => existsSync(path.join(ROOT, rel))
const fail = (m) => { throw new Error(m) }

const pkg = readJSON('package.json')
const core = await import(pathToFileURL(path.join(ROOT, 'lib/core.js')).href)

const results = []
function check(name, fn) {
  try {
    const detail = fn()
    results.push({ name: name, ok: true, detail: detail == null ? '' : String(detail) })
  } catch (e) {
    results.push({ name: name, ok: false, detail: (e && e.message) ? e.message : String(e) })
  }
}

// 1. package.json metadata
check('package.json 元数据完整', () => {
  for (const k of ['name', 'version', 'type', 'main', 'exports', 'files', 'scripts', 'license', 'repository']) {
    if (!(k in pkg)) fail('缺少字段 ' + k)
  }
  if (pkg.type !== 'module') fail('type 必须为 module')
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(pkg.version)) fail('version 非法: ' + pkg.version)
  if (!pkg.scripts || !pkg.scripts.test) fail('缺少 scripts.test')
  if (!pkg.repository || !String(pkg.repository.url || '').includes('/' + pkg.name)) fail('repository 与包名不一致')
  return pkg.name + '@' + pkg.version
})

// 2. runtime + test + self syntax
check('运行时代码语法正确', () => {
  const files = ['lib/index.js', 'lib/core.js', 'lib/scan.js', 'test/core.test.mjs', 'scripts/pre-merge.mjs']
  for (const f of files) {
    if (!exists(f)) fail('缺少文件 ' + f)
    const r = spawnSync(process.execPath, ['--check', path.join(ROOT, f)], { encoding: 'utf8' })
    if (r.status !== 0) fail(f + ' 语法错误:\n' + String(r.stderr || '').trim())
  }
  return files.length + ' 个文件'
})

// 3. vendored data integrity (via the real code path in lib/core.js)
check('内置数据一致性 (vendor + core.meta)', () => {
  const lib = readJSON('vendor/slop-patterns/library.json')
  const pats = readJSON('vendor/slop-patterns/patterns.json')
  if (!Array.isArray(pats)) fail('patterns.json 不是数组')
  if (pats.length !== lib.counts.patterns) fail('patterns.json ' + pats.length + ' != library.counts.patterns ' + lib.counts.patterns)
  if (core.meta.patterns !== pats.length) fail('core.meta.patterns 与 patterns.json 不一致')
  if (core.meta.version !== lib.version) fail('core.meta.version 与 library.version 不一致')
  const ids = new Set(), codes = new Set()
  for (const p of pats) {
    for (const k of ['code', 'id', 'name', 'track', 'oneLiner', 'detect']) if (!p[k]) fail('模式 ' + (p.id || '?') + ' 缺字段 ' + k)
    if (ids.has(p.id)) fail('重复 id ' + p.id)
    if (codes.has(p.code)) fail('重复 code ' + p.code)
    ids.add(p.id); codes.add(p.code)
  }
  if (!(core.meta.rules > 0)) fail('规则数异常: ' + core.meta.rules)
  if (!(core.meta.checked > 0 && core.meta.checked <= pats.length)) fail('checked 异常: ' + core.meta.checked)
  for (const g of core.GRADED) if (!codes.has(g)) fail('graded ' + g + ' 不在模式库')
  if (core.GRADED.length !== 5) fail('graded 数量应为 5')
  return 'v' + lib.version + ' · ' + pats.length + ' 模式 · ' + core.meta.rules + ' 规则 · ' + core.meta.checked + ' 可检'
})

// 4. test suite passes
check('测试套件通过 (node test/core.test.mjs)', () => {
  let tmp = null
  const env = { ...process.env }
  try {
    try { tmp = mkdtempSync(path.join(os.tmpdir(), 'dsh-slop-premerge-')) }
    catch (_) { tmp = mkdtempSync(path.join(ROOT, '.premerge-tmp-')) }
    env.TMPDIR = tmp; env.TMP = tmp; env.TEMP = tmp
  } catch (_) {}
  try {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'test/core.test.mjs')], { encoding: 'utf8', env: env, cwd: ROOT })
    if (r.status !== 0) fail('测试未通过:\n' + String(r.stdout || '') + String(r.stderr || ''))
    return 'core tests passed'
  } finally {
    if (tmp) { try { rmSync(tmp, { recursive: true, force: true }) } catch (_) {} }
  }
})

// 5. English-only model-facing strings (tool descriptions + en locale)
check('模型面向文本无中文 (工具描述 / en locale)', () => {
  const idx = read('lib/index.js')
  const descs = [...idx.matchAll(/description:\s*'([^']*)'/g)].map((m) => m[1])
  if (!descs.length) fail('未找到工具描述')
  for (const d of descs) { const h = d.match(CJK); if (h) fail('工具描述含中文: ' + h[0] + ' @ ' + d.slice(0, 40)) }
  const en = read('locale/en.json')
  const eh = en.match(CJK); if (eh) fail('locale/en.json 含中文: ' + eh[0])
  return descs.length + ' 条描述 + en locale'
})

// 6. packaging targets exist
check('打包清单与入口文件存在', () => {
  const miss = []
  for (const f of pkg.files) {
    const p = path.join(ROOT, String(f).replace(/\/+$/, ''))
    if (!existsSync(p)) miss.push(f)
  }
  if (miss.length) fail('files 中不存在: ' + miss.join(', '))
  if (!existsSync(path.join(ROOT, pkg.main))) fail('main 不存在: ' + pkg.main)
  for (const [k, v] of Object.entries(pkg.exports)) {
    if (typeof v !== 'string' || v.includes('*')) continue
    if (!existsSync(path.join(ROOT, v))) fail('exports ' + k + ' 指向不存在: ' + v)
  }
  return pkg.files.length + ' 项'
})

// 7. changelog/version consistency + markdown links resolve
check('变更日志与版本一致 + 文档链接有效', () => {
  const ver = pkg.version
  const cl = read('CHANGELOG.md')
  const m = cl.match(/##\s*\[?v(\d+\.\d+\.\d+)/)
  if (!m) fail('CHANGELOG.md 无版本标题')
  if (m[1] !== ver) fail('CHANGELOG.md 顶部版本 ' + m[1] + ' != package ' + ver)
  const docCl = read('docs/CHANGELOG.md')
  const idx = docCl.match(/\|\s*v(\d+\.\d+\.\d+)\s*\|/)
  if (!idx) fail('docs/CHANGELOG.md 无索引行')
  if (idx[1] !== ver) fail('docs/CHANGELOG.md 首个版本 ' + idx[1] + ' != ' + ver)
  const shard = 'docs/CHANGELOG/v' + ver + '.md'
  if (!exists(shard)) fail('缺少版本分片 ' + shard)
  const broken = []
  const scan = (rel) => {
    const txt = read(rel)
    const base = path.dirname(path.join(ROOT, rel))
    for (const mm of txt.matchAll(/\]\(([^)]+)\)/g)) {
      let t = mm[1].trim().replace(/^<|>$/g, '')
      if (/^(https?:|#|mailto:|data:)/i.test(t)) continue
      const target = t.split('#')[0]
      if (!target) continue
      if (!existsSync(path.resolve(base, target))) broken.push(rel + ' -> ' + t)
    }
  }
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (e.name.endsWith('.md')) scan(path.relative(ROOT, p))
    }
  }
  scan('README.md')
  walk(path.join(ROOT, 'docs'))
  if (broken.length) fail('断链:\n' + broken.join('\n'))
  return 'v' + ver + ' 一致，链接有效'
})

// 8. NOTICE.md matches vendored library
check('NOTICE.md 与内置库版本一致', () => {
  const n = read('vendor/slop-patterns/NOTICE.md')
  const lib = readJSON('vendor/slop-patterns/library.json')
  const vm = n.match(/Library version:\s*([0-9.]+)/)
  if (!vm) fail('NOTICE.md 缺 Library version')
  if (vm[1] !== lib.version) fail('NOTICE 版本 ' + vm[1] + ' != library ' + lib.version)
  const cm = n.match(/Commit:\s*([0-9a-f]{40})/i)
  if (!cm) fail('NOTICE.md 缺 40 位 commit')
  return 'v' + lib.version + ' @ ' + cm[1].slice(0, 7)
})

// 9. icon is a valid SVG
check('icon.svg 有效', () => {
  const svg = read('icon.svg')
  const t = svg.trim()
  if (!/^<svg[\s>]/i.test(t)) fail('icon.svg 开头不是 <svg')
  if (!/viewBox=/.test(svg)) fail('icon.svg 缺 viewBox')
  if (!/xmlns=/.test(svg)) fail('icon.svg 缺 xmlns')
  return svg.length + ' 字节'
})

// 10. hygiene: no merge-conflict markers; no debugger in lib
check('无合并冲突标记 / debugger', () => {
  const files = []
  const walk = (rel) => {
    const abs = path.join(ROOT, rel)
    if (!existsSync(abs)) return
    if (statSync(abs).isDirectory()) {
      for (const e of readdirSync(abs, { withFileTypes: true })) walk(path.join(rel, e.name))
    } else if (/\.(m?js|md|json|yml)$/.test(rel) && !rel.includes('vendor')) {
      files.push(rel)
    }
  }
  for (const t of ['lib', 'test', 'docs', 'scripts']) walk(t)
  for (const f of ['README.md', 'CHANGELOG.md', 'package.json']) if (exists(f)) files.push(f)
  const bad = []
  for (const f of files) {
    const txt = read(f)
    if (/^(<{7}|>{7}|\|{7})( |$)/m.test(txt)) bad.push(f + ': 冲突标记')
    if (f.startsWith('lib') && /\bdebugger\b/.test(txt)) bad.push(f + ': debugger')
  }
  if (bad.length) fail(bad.join('\n'))
  return files.length + ' 个文件'
})

// summary
let failed = 0
for (const r of results) {
  if (!r.ok) failed++
  console.log((r.ok ? '✓' : '✗') + ' ' + r.name + (r.detail ? ' — ' + r.detail : ''))
}
console.log('')
console.log((results.length - failed) + '/' + results.length + ' 项通过')
if (failed) {
  console.error('合并前检查未通过：' + failed + ' 项失败')
  process.exit(1)
}
console.log('合并前检查全部通过')
