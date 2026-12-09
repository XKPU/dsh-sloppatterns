#!/usr/bin/env node
// Pre-merge checks for dsh-sloppatterns.
// Run locally:  npm run premerge   (or)   node scripts/pre-merge.mjs
// In CI:        .github/workflows/pre-merge.yml runs the same script (Node 22).
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CJK = /[\p{Script=Han}\u3000-\u303f\uff01-\uff60\uffe0-\uffe6]/u
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8')
const readJSON = (rel) => JSON.parse(read(rel))
const fail = (m) => { throw new Error(m) }
const pkg = readJSON('package.json')
const core = await import(pathToFileURL(path.join(ROOT, 'lib/core.js')).href)
const PATTERNS = readJSON('vendor/slop-patterns/patterns.json')

const results = []
function check(name, fn) {
  try {
    const d = fn()
    results.push({ name: name, ok: true, detail: d == null ? '' : String(d) })
  } catch (e) {
    results.push({ name: name, ok: false, detail: (e && e.message) ? e.message : String(e) })
  }
}

// 1. core test suite (test/core.test.mjs)
check('核心测试套件通过 (node test/core.test.mjs)', () => {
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

// 2. package.json metadata complete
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

// 3. runtime code syntax
check('运行时代码语法正确', () => {
  const files = ['lib/index.js', 'lib/core.js', 'lib/scan.js']
  for (const f of files) {
    if (!existsSync(path.join(ROOT, f))) fail('缺少 ' + f)
    const r = spawnSync(process.execPath, ['--check', path.join(ROOT, f)], { encoding: 'utf8' })
    if (r.status !== 0) fail(f + ' 语法错误:\n' + String(r.stderr || '').trim())
  }
  return files.length + ' 个文件'
})

// 4. tool names, descriptions and returned output all English
check('工具名称/描述/返回全英文', () => {
  const idx = read('lib/index.js')
  const names = [...idx.matchAll(/name:\s*'([^']*)'/g)].map((m) => m[1])
  const descs = [...idx.matchAll(/description:\s*'([^']*)'/g)].map((m) => m[1])
  if (!names.length) fail('未找到工具名称')
  for (const n of names) { const h = n.match(CJK); if (h) fail('工具名含中文: ' + h[0]) }
  for (const d of descs) { const h = d.match(CJK); if (h) fail('工具描述含中文: ' + h[0] + ' @ ' + d.slice(0, 40)) }
  const eh = read('locale/en.json').match(CJK)
  if (eh) fail('locale/en.json 含中文: ' + eh[0])
  const outs = []
  outs.push(['checkDesign.text', core.checkDesignText('<div class="hero" style="background:linear-gradient(135deg,#6366F1,#8B5CF6)"><h1>Ship faster</h1></div>')])
  outs.push(['checkDesign.json', core.checkDesignJson('<h1 class="bg-gradient-to-r from-indigo-500 to-purple-500 bg-clip-text text-transparent">x</h1>')])
  outs.push(['list.text', core.listPatternsText()])
  outs.push(['list.json', core.listPatternsJson()])
  outs.push(['search', core.searchPatternsText('gradient headline')])
  outs.push(['review.text', core.reviewPatternsText('password change email')])
  outs.push(['review.json', core.reviewPatternsJson('password change email')])
  outs.push(['changelog', core.changelogText()])
  for (const p of PATTERNS) { outs.push(['getPattern:' + p.id, core.getPatternText(p.id)]); outs.push(['why:' + p.id, core.whyText(p.id)]) }
  for (const item of outs) { const h = item[1].match(CJK); if (h) fail(item[0] + ' 返回含中文: ' + h[0]) }
  return names.length + ' 个工具名 · ' + descs.length + ' 条描述 · ' + outs.length + ' 项返回'
})

// summary
let failed = 0
for (const r of results) {
  if (!r.ok) failed++
  console.log((r.ok ? '✓' : '✗') + ' ' + r.name + (r.detail ? ' — ' + r.detail : ''))
}
console.log('')
console.log((results.length - failed) + '/' + results.length + ' 项通过')
if (failed) { console.error('合并前检查未通过：' + failed + ' 项失败'); process.exit(1) }
console.log('合并前检查全部通过')
