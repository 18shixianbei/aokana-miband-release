// 苍之彼方 共通线 .ks → 场景 JSON（带立绘状态、过滤特效）
'use strict'
const fs = require('fs')
const path = require('path')
const { parseOps } = require('./ks_parse.js')

const SRC = process.env.KS_SRC || path.join(__dirname, 'data')
const OUT = process.env.KS_OUT || path.join(__dirname, '..', 'out')
const CHAPTERS = [
  { id: 'b001', ks: '91b0595e', title: '第1话' },
  { id: 'b002', ks: '9a95da5e', title: '第2话' },
  { id: 'b003', ks: '362a59f9', title: '第3话' },
  { id: 'b003a', ks: '23614f65', title: '第3话 After' },
  { id: 'b004', ks: '49e19792', title: '第4话' },
  { id: 'b005', ks: '3f0ff579', title: '第5话' },
  { id: 'b006', ks: '7f995d14', title: '第6话' },
]

const ROLE_PREFIX = /^(asu|mis|mas|rik|aoi|mad|sio|sat|sir|shion|mnr|bot|iri|ari|maz|miz|sin|sak|fuk|kas|may|jya|min)/

function isRoleBust(name) {
  return name && name.includes('+') && ROLE_PREFIX.test(name.replace(/^\+/, ''))
}
function parseArgs(s) {
  const a = {}
  for (const m of s.matchAll(/([A-Z]+):(-?[\d.]+)/g)) a[m[1]] = +m[2]
  return a
}

// 简化版：把每个场景的立绘槽位提取成角色立绘名（只保留角色立绘，含位置）
function build(ch) {
  const text = fs.readFileSync(path.join(SRC, 'ks_' + ch.ks + '.txt'), 'utf8')
  const ops = parseOps(text)
  const labelPos = {}
  for (let i = 0; i < ops.length; i++) if (ops[i].op === 'label') labelPos[ops[i].name] = i

  const scenes = []
  let curScene = null
  const slotState = {}     // 槽位 -> {name, x, y, ix, iy, t}
  let guard = 0
  let clock = 0            // 槽位设置时间戳：同一角色多槽位时保留最新设置的那个
  // CG/演出图（AKECG*/AKKCG*/AKFC*/VSD*/VCG*/IS*）本身已画有人物，不能叠加立绘
  // AKECG 是天空/风景背景（源 ks 中这些场景带 bustshot 飞行立绘），不算人物 CG
  const CG_RE = /^(AKKKCG|AKKCG|AKFC|VSD|VCG|VCGV|IS)/
  let cgMode = false

  function newScene(bg) {
    const s = { background: bg || 'n_black.jpg', dialogues: [] }
    scenes.push(s); return s
  }
  function ensureScene() { if (!curScene) curScene = newScene(); return curScene }
  function pushRoleState(scene) {
    // 把当前角色立绘写进 scene.busts（精简为 name+x/y）
    const arr = []
    for (const k of Object.keys(slotState).sort((a,b)=>a-b)) {
      const r = slotState[k]
      if (!r || !r.name) continue
      arr.push({ name: r.name, x: r.x, y: r.y, ix: r.ix, iy: r.iy })
    }
    scene.busts = arr
  }

  function walkFrom(startPc, stopLabel) {
    let pc = startPc
    while (pc < ops.length && guard++ < 500000) {
      const o = ops[pc]
      if (o.op === 'label') {
        if (stopLabel && o.name === stopLabel) return { type: 'hitStop' }
        pc++; continue
      }
      // return：分支走到这里就结束（避免串到另一个分支的 label）；主线继续走，保留 END 标记
      if (o.op === 'return') { if (stopLabel) return { type: 'end' }; pc++; continue }
      if (o.op === 'cmd' || o.op === 'flag' || o.op === 'voice') { pc++; continue }
      if (o.op === 'if' || o.op === 'else' || o.op === 'endif') { pc++; continue }
      if (o.op === 'scene') {
        if (o.name === 'erase') {
          curScene = null
          // scene erase 清空所有立绘层（原游戏 erase 会连同 bustshot 一起清掉），
          // 否则旧槽位立绘会残留，导致同一角色在不同槽位重复出现
          for (const k of Object.keys(slotState)) slotState[k] = null
        }
        else {
          curScene = newScene('n_' + o.name + '.jpg')
          cgMode = CG_RE.test(o.name)
          if (cgMode) {
            // 进入 CG 场景：清空所有角色立绘槽位，CG 上不再显示人物立绘
            for (const k of Object.keys(slotState)) slotState[k] = null
          }
        }
        pc++; continue
      }
      if (o.op === 'bust') {
        const args = parseArgs(o.args)
        if (o.name === 'erase') {
          slotState[o.slot] = null
        } else if (cgMode && (isRoleBust(o.name) || o.name.startsWith('+'))) {
          // CG 演出期间忽略角色立绘（原游戏此时是飞行/特写姿态，不是站立立绘）
        } else if (cgMode) {
          // CG 演出期间所有立绘操作（含 change/+换头）都不参与，避免 CG 上冒出站立立绘
        } else if (o.name === 'change' || o.name === 'quake') {
          // change 是替换当前槽位的立绘名（args 里带名字）
          const m = o.args.match(/^\+?(\S+)/)
          if (m && isRoleBust(m[1])) {
            if (!slotState[o.slot]) slotState[o.slot] = { name: m[1], t: ++clock }
            else { slotState[o.slot].name = m[1]; slotState[o.slot].t = ++clock }
            if (args.X !== undefined) slotState[o.slot].x = args.X
            if (args.Y !== undefined) slotState[o.slot].y = args.Y
          }
        } else if (!isRoleBust(o.name)) {
          // 非角色图（CG/特效/FRAME 等）占用槽位：该槽位的角色立绘已被替换，清空
          slotState[o.slot] = null
        } else if (isRoleBust(o.name)) {
          let nm = o.name
          if (nm.startsWith('+')) {
            // 换头：沿用同槽位的身体部分
            const prev = slotState[o.slot]
            const body = prev && prev.name ? prev.name.split('+')[0] : ''
            if (body) nm = body + nm
          }
          // 保留槽位原有坐标：bustshot 换表情/换姿势时通常不带 X/Y，不能覆盖成 undefined
          const prevSlot = slotState[o.slot] || {}
          slotState[o.slot] = {
            name: nm,
            x: args.X !== undefined ? args.X : prevSlot.x,
            y: args.Y !== undefined ? args.Y : prevSlot.y,
            ix: args.IX !== undefined ? args.IX : prevSlot.ix,
            iy: args.IY !== undefined ? args.IY : prevSlot.iy,
            t: ++clock
          }
        }
        if (curScene) pushRoleState(curScene)
        pc++; continue
      }
      if (o.op === 'say') {
        ensureScene()
        // 每句对话带当时的立绘快照
        // 同一角色可能被放进多个槽位（换姿势/小立绘 SS 等），映射后都会变成同一张图，
        // 同屏就会出现"同一个人两个"，因此每个角色只保留最新设置（t 最大）的那个槽位
        const snap = []
        const latest = {}
        for (const k of Object.keys(slotState)) {
          const r = slotState[k]
          if (!r || !r.name) continue
          const role = r.name.replace(/^\+/, '').slice(0, 3)
          if (!latest[role] || (r.t || 0) > (latest[role].t || 0)) latest[role] = r
        }
        for (const role of Object.keys(latest).sort((a,b)=>a<b?-1:a>b?1:0)) {
          const r = latest[role]
          snap.push({ name: r.name, x: r.x, y: r.y, ix: r.ix, iy: r.iy })
        }
        const cleanText = String(o.text || '').replace(/<T\s*\d+>/g, '').trim()
        curScene.dialogues.push({ character: o.speaker, text: cleanText, busts: snap })
        pc++; continue
      }
      if (o.op === 'jump') {
        if (stopLabel && o.target === stopLabel) return { type: 'hitStop' }
        const t = labelPos[o.target]
        if (t === undefined) return { type: 'end' }
        pc = t + 1; continue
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
    let mergeTarget = null
    for (let k = 0; k < branchLabels.length; k++) {
      const li = labelPos[branchLabels[k]]
      if (li === undefined) continue
      for (let q = li + 1; q < Math.min(li + 200, ops.length); q++) {
        if (ops[q].op === 'label') break
        if (ops[q].op === 'jump') { mergeTarget = ops[q].target; break }
      }
      if (mergeTarget) break
    }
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
        const r = walkFrom(labelPos[tgt] + 1, mergeTarget)
        if (r.type === 'jump' && r.target !== mergeTarget) {
          if (labelPos[r.target] !== undefined) walkFrom(labelPos[r.target] + 1, mergeTarget)
        }
      }
    }
    for (let k = 0; k < o.choices.length; k++) {
      choiceScene.choices.push({ text: o.choices[k].text, nextScene: branchStart[k] - ci, top: 150 + k * 70 })
    }
    if (mergeTarget && labelPos[mergeTarget] !== undefined) {
      curScene = null
      walkFrom(labelPos[mergeTarget] + 1, null)
    }
  }

  walkFrom(0, null)
  return dropRepeatedBlocks(scenes)
}

// 合并分支残留的整段重复：若后面出现与前面完全相同的连续场景块（>=4 场景），丢弃后面那一段
// 用 O(n^2) LCP 表找出最长公共前缀，避免 O(n^3) 卡死
function dropRepeatedBlocks(scenes) {
  const sig = s => JSON.stringify((s.dialogues || []).map(d => d.character + '|' + d.text))
  let changed = true
  while (changed) {
    changed = false
    const n = scenes.length
    const sigs = scenes.map(sig)
    const lcp = Array.from({ length: n + 1 }, () => new Int32Array(n + 1))
    for (let i = n - 1; i >= 0; i--) {
      for (let j = n - 1; j > i; j--) {
        if (sigs[i] === sigs[j]) lcp[i][j] = 1 + lcp[i + 1][j + 1]
      }
    }
    let bestI = -1, bestJ = -1, bestLen = 0
    for (let i = 0; i < n; i++) {
      for (let j = i + 4; j < n; j++) {
        const l = lcp[i][j]
        if (l >= 4 && l > bestLen) { bestLen = l; bestI = i; bestJ = j }
      }
    }
    if (bestLen >= 4) {
      // 丢弃后一次出现的整段（避免分支内容重复播放）
      scenes.splice(bestJ, bestLen)
      changed = true
    }
  }
  return scenes
}

function main() {
  fs.mkdirSync(OUT, { recursive: true })
  for (const ch of CHAPTERS) {
    const scenes = build(ch)
    fs.writeFileSync(path.join(OUT, ch.id + '.json'), JSON.stringify(scenes, null, 1))
    const lines = scenes.reduce((a, s) => a + (s.dialogues ? s.dialogues.length : 0), 0)
    const choices = scenes.filter(s => s.choices).length
    console.log(ch.id, ch.title, 'scenes', scenes.length, 'lines', lines, 'choices', choices)
  }
}
main()
