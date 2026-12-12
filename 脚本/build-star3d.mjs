// 把 网页/star3d.src.js 连同 three.js 打包成网页里内嵌的 网页/star3d.js（一个 IIFE，挂 window.ArkStar3D）。
// 平时不用跑：打包产物已经提交在仓库里。改了 star3d.src.js 才需要：
//   npm i --no-save three@0.187.0 esbuild && node 脚本/build-star3d.mjs
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
// three.js 是 MIT 许可，打包进来要带上它的许可证原文
const threeDir = path.dirname(createRequire(import.meta.url).resolve('three'))
const license = readFileSync(path.join(threeDir, '..', 'LICENSE'), 'utf8').trim().replace(/\*\//g, '* /')
await build({
  entryPoints: [path.join(root, '网页/star3d.src.js')],
  outfile: path.join(root, '网页/star3d.js'),
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  legalComments: 'none',
  banner: { js: `/* 方舟记忆库 · 首页全景星图。由 网页/star3d.src.js 打包（node 脚本/build-star3d.mjs），内含 three.js r187。\n\nthree.js 许可证：\n${license}\n*/` },
})
console.log('打包好了：网页/star3d.js')
