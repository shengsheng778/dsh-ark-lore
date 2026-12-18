import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { snapshot } from './dataset.js'

// 网页版：一个自带全部数据和查询逻辑的 index.html，双击就能开，也能直接挂 GitHub Pages。
// 查询用的是和插件同一份 源码/corpus.js（打包进页面），结果和 ark_find 一致。
// 游戏原文默认不进网页；withText=true 时另写 text.js（只给本机用，别上传）。

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/^\uFEFF/, '')

/** 把 text.js + corpus.js + relations.js 和玩法模块拼成一段普通脚本，挂到 window.ArkLore 上。 */
export function bundleCorpus() {
  const strip = (source) => source
    .split('\n')
    .filter((line) => !/^import\s/.test(line))
    .map((line) => line.replace(/^export\s+/, ''))
    .join('\n')
  const code = `${strip(read('./text.js'))}\n${strip(read('./corpus.js'))}\n${strip(read('./relations.js'))}`
  // 玩法模块各包一层函数，免得顶层名字和 corpus.js 撞上；导出的名字摊到外层，后面的模块能直接用
  const modules = []
  const names = []
  for (const file of ['./quiz.js', './persona.js', './daily.js', './gamedata.js']) {
    const source = read(file)
    const exported = [...source.matchAll(/^export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)].map((match) => match[1])
    modules.push(`const { ${exported.join(', ')} } = (function () {\n${strip(source)}\nreturn { ${exported.join(', ')} };\n})();`)
    names.push(...exported)
  }
  return `;(function () {\n${code}\n${modules.join('\n')}\nwindow.ArkLore = { Corpus, norm, Relations: { relationGraph, relationsOf, egoGraph, compareSources, REL_TYPES, CMP_GROUPS }, ${names.join(', ')} };\n})();\n`
}

// 内联进 <script> 时，"</script" 会提前结束标签；代码里本来就不该有，有就报错
const scriptSafe = (text) => {
  if (/<\/script/i.test(text) || /<!--/.test(text)) throw new Error('[ark-lore] 网页脚本里不能出现 </script 或 <!--')
  return text
}
const jsonSafe = (value) => JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029')

/**
 * 生成网页到 outDir。返回 { files, withText, bytes }。
 * withText=true 时把本机已下载的原文写进 outDir/text.js，页面会自动加载。
 */
export function buildWeb(corpus, outDir, { withText = false, version = '' } = {}) {
  const data = snapshot(corpus, { withText: false, version })
  const html = read('../网页/index.html')
    .replace('/*__STYLE__*/', () => `${read('../网页/style.css')}\n${read('../网页/play.css')}`)
    .replace('/*__CORPUS__*/', () => scriptSafe(bundleCorpus()))
    .replace('/*__DATA__*/', () => `window.ARK_DATA = ${jsonSafe(data)};`)
    .replace('/*__STAR__*/', () => scriptSafe(read('../网页/star.js')))
    .replace('/*__NEURAL__*/', () => scriptSafe(read('../网页/neural2d.js')))
    .replace('/*__STAR3D__*/', () => scriptSafe(read('../网页/star3d.js')))
    .replace('/*__APP__*/', () => scriptSafe(read('../网页/app.js')))
    .replace('/*__PLAY__*/', () => scriptSafe(read('../网页/play.js')))
    .replaceAll('__VERSION__', version || '')

  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, 'index.html'), html)
  const files = ['index.html']
  let bytes = Buffer.byteLength(html)

  const textFile = join(outDir, 'text.js')
  if (withText) {
    const full = snapshot(corpus, { withText: true, version })
    const stories = {}
    for (const row of full.stories) if (row.lines) stories[row.id] = row.lines
    const text = `// 本机下载的游戏原文，只供自己用，不要上传或公开。\nwindow.ARK_TEXT = ${jsonSafe({ stories, records: full.records, gamedata: full.gamedata })};\n`
    writeFileSync(textFile, text)
    files.push('text.js')
    bytes += Buffer.byteLength(text)
  } else {
    // 不带原文时写个空壳：页面不会报 404；之前带原文生成过的 text.js 也一并盖掉，免得被传上去
    const stub = '// 这份网页不含游戏原文。\nwindow.ARK_TEXT = null;\n'
    writeFileSync(textFile, stub)
    files.push('text.js')
    bytes += Buffer.byteLength(stub)
  }
  return { files, withText: Boolean(withText), bytes }
}
