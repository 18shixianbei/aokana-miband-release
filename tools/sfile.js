// Unity SerializedFile (2017.3, format v17) 最小解析
'use strict'

function parseSerialized(buf) {
  let p = 0
  // 前 4 个字段大端
  const u32be = () => { const v = buf.readUInt32BE(p); p += 4; return v }
  const metadataSize = u32be()
  const fileSize = u32be()
  const version = u32be()
  const dataOffset = u32be()
  const endian = buf[p++]
  p += 3
  const le = endian === 0   // 0=little, 1=big

  // 读取 unityVersion (null-terminated)
  const e = buf.indexOf(0, p)
  const unityVersion = buf.slice(p, e).toString('utf8')
  p = e + 1

  // 之后按文件端序
  const rd = le
    ? { u32: () => { const v = buf.readUInt32LE(p); p += 4; return v },
        i32: () => { const v = buf.readInt32LE(p); p += 4; return v },
        u16: () => { const v = buf.readUInt16LE(p); p += 2; return v },
        i64: () => { const v = Number(buf.readBigInt64LE(p)); p += 8; return v } }
    : { u32: () => { const v = buf.readUInt32BE(p); p += 4; return v },
        i32: () => { const v = buf.readInt32BE(p); p += 4; return v },
        u16: () => { const v = buf.readUInt16BE(p); p += 2; return v },
        i64: () => { const v = Number(buf.readBigInt64BE(p)); p += 8; return v } }
  const u8 = () => buf[p++]
  const align = n => { p = Math.ceil(p / n) * n }

  const targetPlatform = rd.u32()
  const enableTypeTree = u8()
  const typeCount = rd.u32()
  const types = []
  for (let i = 0; i < typeCount; i++) {
    const classId = rd.i32()
    const isStripped = u8()
    const scriptTypeIndex = rd.u16()
    let scriptId = null
    if (classId === 114) { scriptId = buf.slice(p, p + 16); p += 16 }
    p += 16  // oldHash
    const ttSize = rd.u32()
    const ttStart = p
    if (enableTypeTree) p += ttSize
    types.push({ classId, scriptTypeIndex, ttSize, ttStart })
  }
  const objCount = rd.i32()
  const objects = []
  for (let i = 0; i < objCount; i++) {
    align(4)
    const pathId = rd.i64()
    const byteStart = rd.u32()
    const byteSize = rd.u32()
    const typeId = rd.i32()
    objects.push({ pathId, byteStart, byteSize, typeId })
  }
  return { metadataSize, fileSize, version, dataOffset, unityVersion, targetPlatform, enableTypeTree, types, objects, le }
}
module.exports = { parseSerialized }
