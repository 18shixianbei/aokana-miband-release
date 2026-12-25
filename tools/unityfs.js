// UnityFS (format 6) 解包：纯 Node，含 LZ4 block 解压
'use strict'
const fs = require('fs')

// LZ4 block decompress (magic-less, as used by UnityFS block compression)
function lz4Decompress(src, uncompressedSize) {
  const dst = Buffer.alloc(uncompressedSize)
  let ip = 0, op = 0
  while (ip < src.length) {
    const token = src[ip++]
    let litLen = token >> 4
    if (litLen === 15) {
      let b
      do { b = src[ip++]; litLen += b } while (b === 255)
    }
    if (litLen > 0) {
      src.copy(dst, op, ip, ip + litLen)
      ip += litLen; op += litLen
    }
    if (ip >= src.length) break
    const offset = src[ip] | (src[ip + 1] << 8); ip += 2
    let matchLen = token & 0x0f
    if (matchLen === 15) {
      let b
      do { b = src[ip++]; matchLen += b } while (b === 255)
    }
    matchLen += 4
    let ref = op - offset
    for (let i = 0; i < matchLen; i++) {
      dst[op++] = dst[ref++]
    }
  }
  return dst
}

// 解析 UnityFS 头部 + 块表 + 节点表，返回 { version, data, entries:[{offset,size,path}] }
function readBundle(file) {
  const b = fs.readFileSync(file)
  let p = 0
  const rstr = () => {
    const e = b.indexOf(0, p)
    const s = b.slice(p, e).toString('utf8')
    p = e + 1
    return s
  }
  const sig = rstr()
  if (sig !== 'UnityFS') throw new Error('not UnityFS: ' + JSON.stringify(sig))
  const fmt = b.readUInt32BE(p); p += 4
  const uver = rstr()
  const urev = rstr()
  const total = Number(b.readBigInt64BE(p)); p += 8
  const cBlocksInfo = b.readUInt32BE(p); p += 4
  const uBlocksInfo = b.readUInt32BE(p); p += 4
  const flags = b.readUInt32BE(p); p += 4
  // fmt>=7 有对齐字段（本包 fmt=6 无）
  const compType = flags & 0x3f
  const atEnd = !!(flags & 0x80)   // 0x80=blocksInfoAtEnd; 0x40=blocksAndDirCombined

  // 数据区起点（header 之后）
  let dataStart = p
  // 拿 blocksInfo
  let infoRaw
  if (atEnd) {
    const start = total - cBlocksInfo
    infoRaw = b.slice(start, start + cBlocksInfo)
    // 数据区在 header 之后到 blocksInfo 之前
  } else {
    infoRaw = b.slice(dataStart, dataStart + cBlocksInfo)
    dataStart += cBlocksInfo
  }
  // 解压 blocksInfo
  let info
  if (compType === 0) info = infoRaw
  else if (compType === 2) throw new Error('LZMA not supported')
  else if (compType === 3) info = lz4Decompress(infoRaw, uBlocksInfo)
  else throw new Error('unknown comp ' + compType)

  // 解析 blocksInfo
  let q = 0
  const hash = info.slice(0, 16); q += 16
  const blockCount = info.readUInt32BE(q); q += 4
  const blocks = []
  for (let i = 0; i < blockCount; i++) {
    const u = info.readUInt32BE(q); q += 4
    const c = info.readUInt32BE(q); q += 4
    const fl = info.readUInt16BE(q); q += 2
    blocks.push({ u, c, fl })
  }
  const nodeCount = info.readUInt32BE(q); q += 4
  const entries = []
  for (let i = 0; i < nodeCount; i++) {
    const off = Number(info.readBigInt64BE(q)); q += 8
    const size = Number(info.readBigInt64BE(q)); q += 8
    const fl = info.readUInt32BE(q); q += 4
    const e = info.indexOf(0, q)
    const path = info.slice(q, e).toString('utf8'); q = e + 1
    entries.push({ offset: off, size, flags: fl, path })
  }

  // 拼接数据：每块压缩
  const chunks = []
  let off = dataStart
  for (const blk of blocks) {
    const raw = b.slice(off, off + blk.c); off += blk.c
    const blkComp = blk.fl & 0x3f
    let out
    if (blkComp === 0) out = raw
    else if (blkComp === 3) out = lz4Decompress(raw, blk.u)
    else if (blkComp === 2) throw new Error('block LZMA unsupported')
    else throw new Error('block comp ' + blkComp)
    chunks.push(out)
  }
  const data = Buffer.concat(chunks)
  return { fmt, uver, urev, entries, data, flags }
}

module.exports = { readBundle, lz4Decompress }

if (require.main === module) {
  const f = process.argv[2]
  const r = readBundle(f)
  console.log('bundle', f, 'fmt', r.fmt, 'unity', r.uver, r.urev)
  console.log('entries', r.entries.length, 'dataSize', r.data.length)
  for (const e of r.entries.slice(0, 10)) {
    console.log(' ', e.offset, e.size, e.path)
  }
}
