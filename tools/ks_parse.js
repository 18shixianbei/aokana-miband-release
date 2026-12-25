// 苍之彼方 共通线 .ks 解析（含控制流：标签/if/else/endif/jump/select）
'use strict'
const fs = require('fs')

const SPEECH_RE = /^【([^】]+)】：?(.*)$/

// 把 .ks 文本解析成一条控制流指令序列
function parseOps(text) {
  const lines = text.split(/\r?\n/)
  const ops = []
  for (let i = 0; i < lines.length; i++) {
    let t = lines[i].trim()
    if (!t) continue
    if (t.startsWith('//')) continue
    // 去行内注释（引号外）
    if (!t.startsWith('select ')) {
      let inQ = false, cut = -1
      for (let k = 0; k < t.length; k++) {
        if (t[k] === '"' && t[k - 1] !== '\\') inQ = !inQ
        if (!inQ && t[k] === '/' && t[k + 1] === '/') { cut = k; break }
      }
      if (cut >= 0) t = t.slice(0, cut).trim()
      if (!t) continue
    }
    let m
    if ((m = t.match(/^([A-Za-z_][A-Za-z0-9_]*):\s*$/))) { ops.push({ op: 'label', name: m[1] }); continue }
    if (t.startsWith('select ')) {
      const choices = []
      const re = /(\d+):"((?:[^"\\]|\\.)*)"/g
      let mm
      while ((mm = re.exec(t))) choices.push({ idx: +mm[1], text: mm[2] })
      let outline = ''
      const om = t.match(/OUTLINE:"((?:[^"\\]|\\.)*)"/)
      if (om) outline = om[1]
      ops.push({ op: 'select', choices, outline })
      continue
    }
    if (/^if\s+/.test(t)) { ops.push({ op: 'if', cond: t.slice(2).trim() }); continue }
    if (/^else\s*$/.test(t)) { ops.push({ op: 'else' }); continue }
    if (/^endif\s*$/.test(t)) { ops.push({ op: 'endif' }); continue }
    if ((m = t.match(/^jump\s+:(\S+)/))) { ops.push({ op: 'jump', target: m[1] }); continue }
    if ((m = t.match(/^scene\s+(\S+)/))) { ops.push({ op: 'scene', name: m[1] }); continue }
    if ((m = t.match(/^\.?bustshot(\d+)\s+(\S+)(.*)$/))) {
      ops.push({ op: 'bust', slot: +m[1], name: m[2], args: m[3].trim() }); continue
    }
    if ((m = t.match(/^voice\d+\s+(\S+)/))) { ops.push({ op: 'voice', id: m[1] }); continue }
    if ((m = t.match(/^bgm\d+\s+(\S+)/))) { ops.push({ op: 'cmd' }); continue }
    if ((m = t.match(/^se\d+\s+(\S+)/))) { ops.push({ op: 'cmd' }); continue }
    if (t.startsWith('@')) { ops.push({ op: 'cmd' }); continue }
    if (/^(gflg|lwrk|lflg)\[/.test(t)) { ops.push({ op: 'flag', raw: t }); continue }
    if (/^return\b/.test(t)) { ops.push({ op: 'return' }); continue }
    if (/^(execute|wait|title|#include|streamse\d+)/.test(t)) { ops.push({ op: 'cmd' }); continue }
    if ((m = t.match(SPEECH_RE))) { ops.push({ op: 'say', speaker: m[1], text: m[2].trim() }); continue }
    if (t.startsWith('★')) { ops.push({ op: 'say', speaker: '', text: t }); continue }
    // 其余：旁白（含日文/中文文本）
    if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(t)) { ops.push({ op: 'say', speaker: '', text: t }); continue }
    ops.push({ op: 'cmd' })
  }
  return ops
}

module.exports = { parseOps }
