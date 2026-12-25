// 苍之彼方 共通线 .ks → 场景 JSON（正确处理控制流与分支汇合）
'use strict'
const fs = require('fs')
const path = require('path')
const { parseOps } = require('./ks_parse.js')

const SRC = '/tmp'
const OUT = '/sdcard/DSH开发文档/苍之彼方 移植项目/out'
const CHAPTERS = [
  { id: 'b001', ks: '91b0595e', title: '第1话' },
  { id: 'b002', ks: '9a95da5e', title: '第2话' },
  { id: 'b003', ks: '362a59f9', title: '第3话' },
  { id: 'b003a', ks: '23614f65', title: '第3话 After' },
  { id: 'b004', ks: '49e19792', title: '第4话' },
  { id: 'b005', ks: '3f0ff579', title: '第5话' },
  { id: 'b006', ks: '7f995d14', title: '第6话' },
]

function splitBust(name) {
  if (!name || name === 'erase' || name === 'change' || name === 'quake') return null
  if (/^[Xx]:|^[<>@]/.test(name)) return null
  return name.replace(/^\+/, '').split('+').filter(Boolean)
}
function parseArgs(s) {
  const a = {}
  for (const m of s.matchAll(/([A-Z]+):(-?[\d.]+)/g)) a[m[1]] = +m[2]
  return a
}

function buildChapter(ch) {
  const text = fs.readFileSync(path.join(SRC, 'ks_' + ch.ks + '.txt'), 'utf8')
  const ops = parseOps(text)
  const labelPos = {}
  for (let i = 0; i < ops.length; i++) if (ops[i].op === 'label') labelPos[ops[i].name] = i

  const scenes = []
  let curScene = null
  const layerState = {}
  let guard = 0

  function newScene(bg) {
    const s = { background: bg || 'n_black.png', dialogues: [] }
    scenes.push(s); return s
  }
  function ensureScene() { if (!curScene) curScene = newScene(); return curScene }
  function attachBust(scene) {
    const arr = []
    for (const k of Object.keys(layerState).sort((a,b)=>a-b)) {
      const l = layerState[k]
      if (!l || !l.name || l.name === 'erase') continue
      const parts = splitBust(l.name)
      if (parts && parts.length) arr.push(parts.join('+'))
    }
    scene.busts = arr
  }

  /*
    走一段代码，直到：
      - 遇到 jump（返回 {type:'jump', target}）
      - 遇到 select（展开后返回）
      - 走到 ops 末尾（返回 {type:'end'}）
    返回时保留 stopJumps: 当前分支里遇到的跳转目标（用于上层判断汇合）
  */
  function walkFrom(startPc, stopLabel) {
    let pc = startPc
    while (pc < ops.length && guard++ < 500000) {
      const o = ops[pc]
      if (o.op === 'label') {
        if (stopLabel && o.name === stopLabel) return { type: 'hitStop' }
        pc++; continue
      }
      if (o.op === 'cmd' || o.op === 'flag' || o.op === 'voice') { pc++; continue }
      if (o.op === 'if' || o.op === 'else' || o.op === 'endif') { pc++; continue }
      if (o.op === 'scene') {
        if (o.name === 'erase') curScene = null
        else curScene = newScene('n_' + o.name + '.png')
        pc++; continue
      }
      if (o.op === 'bust') {
        if (!curScene) ensureScene()
        layerState[o.slot] = { name: o.name, args: parseArgs(o.args) }
        attachBust(curScene)
        pc++; continue
      }
      if (o.op === 'say') {
        ensureScene()
        curScene.dialogues.push({ character: o.speaker, text: o.text })
        pc++; continue
      }
      if (o.op === 'jump') {
        if (stopLabel && o.target === stopLabel) return { type: 'hitStop' }
        const t = labelPos[o.target]
        if (t === undefined) return { type: 'end' }
        pc = t + 1
        continue
      }
      if (o.op === 'select') {
        expandSelect(o, pc)
        return { type: 'selectDone' }
      }
      pc++
    }
    return { type: 'end' }
  }

  function expandSelect(o, pc) {
    // 找 select 后面的分支标签（if lwrk[0]==N → jump :LABEL 的 LABEL）
    const branchLabels = []
    let i = pc + 1
    while (i < ops.length) {
      const x = ops[i]
      if (x.op === 'if') {
        let j = i + 1
        while (j < ops.length && ops[j].op !== 'jump' && ops[j].op !== 'else' && ops[j].op !== 'endif') j++
        if (j < ops.length && ops[j].op === 'jump') branchLabels.push(ops[j].target)
        i = j + 1; continue
      }
      if (x.op === 'else' || x.op === 'endif') { i++; if (x.op === 'endif') break; continue }
      break
    }
    // 判断汇合点：找分支 labels 后 jump 的目标（多数是共同的 *_END）
    const mergeTarget = (() => {
      for (let k = 0; k < branchLabels.length; k++) {
        const li = labelPos[branchLabels[k]]
        if (li === undefined) continue
        for (let q = li + 1; q < Math.min(li + 200, ops.length); q++) {
          if (ops[q].op === 'label') break
          if (ops[q].op === 'jump') return ops[q].target
        }
      }
      return null
    })()

    if (!curScene) ensureScene()
    const ci = scenes.length
    const choiceScene = newScene(curScene.background)
    choiceScene.background = curScene.background
    choiceScene.choices = []
    if (o.outline) choiceScene.outline = o.outline
    const branchStart = []
    for (let k = 0; k < o.choices.length; k++) {
      branchStart.push(scenes.length)
      const tgt = branchLabels[k]
      curScene = null
      if (tgt && labelPos[tgt] !== undefined) {
        const savedGuard = guard
        const r = walkFrom(labelPos[tgt] + 1, mergeTarget)
        if (r.type === 'jump' && r.target !== mergeTarget) {
          // 分支内跳到别处（罕见）：直接跳过去
          if (labelPos[r.target] !== undefined) {
            walkFrom(labelPos[r.target] + 1, mergeTarget)
          }
        }
      }
    }
    for (let k = 0; k < o.choices.length; k++) {
      choiceScene.choices.push({ text: o.choices[k].text, nextScene: branchStart[k] - ci, top: 150 + k * 70 })
    }
    // 汇合点之后的内容只展开一次（在最后一个分支之后）
    if (mergeTarget && labelPos[mergeTarget] !== undefined) {
      curScene = null
      walkFrom(labelPos[mergeTarget] + 1, null)
    }
  }

  const r = walkFrom(0, null)
  return scenes
}

function main() {
  fs.mkdirSync(OUT, { recursive: true })
  for (const ch of CHAPTERS) {
    const scenes = buildChapter(ch)
    fs.writeFileSync(path.join(OUT, ch.id + '.json'), JSON.stringify(scenes, null, 1))
    const lines = scenes.reduce((a, s) => a + (s.dialogues ? s.dialogues.length : 0), 0)
    const choices = scenes.filter(s => s.choices).length
    console.log(ch.id, ch.title, 'scenes', scenes.length, 'lines', lines, 'choices', choices)
  }
}
main()
