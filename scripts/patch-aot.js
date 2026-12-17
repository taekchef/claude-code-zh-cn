"use strict";

// Bun 的 AOTImageFormat.h 和 AOTImageText.h 定义了这些表。仅重排数据区，
// 保留原文池和所有子串引用，代码、标识符、其他资源和文件长度不变。
const align16 = n => Math.ceil(n / 16) * 16;
const HAS_LISTED_HASH = 0x20000000;
const LISTED_LATIN1 = 0x18000000;
const LISTED_UTF16 = 0x19000000;
const SHORT = 0x40000000;

function check(ok) {
  if (!ok) throw new Error("无法验证 Bun AOT 文字表，未改动文件");
}

function patchAot(image, table, onString) {
  const read = offset => image.readUInt32LE(offset);
  const write = (offset, value) => image.writeUInt32LE(value, offset);
  check(image.length >= 592 && image.toString("ascii", 0, 8) === "BUNAOT01");
  const version = read(72);
  check(version === 5 || version === 6);
  const tail = version === 6 ? 580 : 572; // ImageNumberRanges.numberOfPlacedConstants
  const codeOffset = Number(image.readBigUInt64LE(40));
  check(codeOffset <= image.length && image.readBigUInt64LE(32) <= BigInt(image.length));
  const sections = [];
  let end = tail + 4;
  for (let i = 0; i < (version === 6 ? 28 : 27); i++) {
    const base = 112 + i * 8, start = read(base), size = read(base + 4);
    check(start % 16 === 0 && start >= end && start + size <= codeOffset);
    sections.push({ base, start, size, data: image.subarray(start, start + size) });
    end = start + size;
  }
  const [strings, listed, text, identifiers, constants, names, headers] = sections.slice(11, 18);
  const placed = read(tail), cells = constants.size / 4 - placed;
  const headerCount = read(tail - 12), headerSize = headers.size / headerCount;
  const address = Number(image.readBigUInt64LE(56)) + text.start;
  const wordCount = read(tail - 8);
  check([8, 24].includes(headerSize) && wordCount * 4 <= strings.size);
  check(Number.isInteger(cells) && placed <= cells && listed.size % 4 === 0);
  check(Number.isSafeInteger(address) && text.size % 2 === 0);

  // 压缩头使用相对偏移，Linux 固定地址头保存字符地址。
  function listedRange(index) {
    const word = listed.data.readUInt32LE(index * 4);
    if (word & 255) return [word >>> 8, word & 255];
    check(word === 0);
    return [listed.data.readUInt32LE(index * 4 + 4), listed.data.readUInt32LE(index * 4 + 8)];
  }
  function headerRange(index) {
    check(index < headerCount);
    const pos = headers.start + index * headerSize;
    if (headerSize === 24) return [Number(image.readBigUInt64LE(pos + 8)) - address, read(pos + 4)];
    const word = read(pos);
    return word & 255 ? [word >>> 8, word & 255] : listedRange(word >>> 8);
  }

  // 直接编码的常量仅支持 Latin-1。转换为普通索引后由运行时计算哈希。
  // 只回收常量独占的预计算哈希槽，Strings 引用的共享条目原样保留。
  const shared = new Set();
  for (let i = 0; i < wordCount; i++) {
    const word = read(strings.start + i * 4);
    if (word & 0x08000000) shared.add(word & 0xffffff);
  }
  const rows = [], free = [], seen = new Set(), translated = new Map(), extra = [];
  let size = text.size, patched = 0;
  for (let i = 0; i < cells; i++) {
    const word = read(constants.start + i * 4), flags = word >>> 24, index = word & 0xffffff;
    let range;
    if (i < placed) {
      range = [word >>> 7, word & 127];
    } else if ([16, 17, 18, 19, 22, 23].includes(flags)) {
      range = headerRange(index);
    } else if (flags === 56 || flags === 57) {
      const location = listedRange(index);
      if (!shared.has(index)) {
        const hash = index + (listed.data.readUInt32LE(index * 4) ? 1 : 3);
        check(hash < listed.size / 4);
        free.push([i, hash]);
      }
      range = location;
    }
    if (!range) continue;
    const [start, length] = range;
    const wide = i >= placed && (flags & 1);
    const stop = start + length * (wide ? 2 : 1);
    check(start >= 0 && stop <= text.size);
    const en = text.data.toString(wide ? "utf16le" : "latin1", start, stop);
    if (onString) onString(en);
    const zh = table.get(en);
    if (zh) seen.add(en);
    if (!zh || zh === en) {
      if (i < placed) rows.push([i, start, length, LISTED_LATIN1]);
      continue;
    }
    if (!translated.has(zh)) {
      translated.set(zh, size);
      extra.push(Buffer.from(zh, "utf16le"));
      size += zh.length * 2;
    }
    rows.push([i, translated.get(zh), zh.length, LISTED_UTF16]);
    patched++;
  }
  const summary = { patched, notFound: table.size - seen.size, tooLong: 0, aotFormat: version };
  if (!patched) return summary;

  const pool = Buffer.concat([text.data, ...extra]);
  const ids = Buffer.from(identifiers.data);
  const words = Buffer.from(constants.data.subarray(0, cells * 4));
  const locations = Array.from({ length: listed.size / 4 }, (_, i) => listed.data.readUInt32LE(i * 4));
  for (const [i, off, length, type] of rows) {
    const packed = off <= 0xffffff && length <= 255 ? off * 256 + length : 0;
    let index = locations.length;
    if (packed && free.length) {
      const [owner, slot] = free.pop();
      words.writeUInt32LE(words.readUInt32LE(owner * 4) & ~HAS_LISTED_HASH, owner * 4);
      index = slot;
      locations[index] = packed;
    } else if (packed) locations.push(packed);
    else locations.push(0, off, length);
    check(index <= 0xffffff && length > 0);
    words.writeUInt32LE(type + index + (length < 2 ? SHORT : 0), i * 4);
  }

  const textStart = align16(listed.start + locations.length * 4);
  const idStart = align16(textStart + pool.length);
  const cellStart = align16(idStart + ids.length);
  check(cellStart + words.length <= names.start);
  if (headerSize === 24) {
    for (let i = 0; i < headerCount; i++) {
      const pos = headers.start + i * 24;
      if (!read(pos + 4)) continue;
      const [offset, length] = headerRange(i);
      check(offset >= 0 && offset + length <= text.size);
      image.writeBigUInt64LE(BigInt(address + offset + textStart - text.start), pos + 8);
    }
  }
  write(tail, 0);
  write(listed.base + 4, locations.length * 4);
  write(text.base, textStart);
  write(text.base + 4, pool.length);
  write(identifiers.base, idStart);
  write(constants.base, cellStart);
  write(constants.base + 4, words.length);
  image.fill(0, listed.start, names.start);
  for (let i = 0; i < locations.length; i++) write(listed.start + i * 4, locations[i]);
  pool.copy(image, textStart);
  ids.copy(image, idStart);
  words.copy(image, cellStart);
  return summary;
}

// 审计和实际翻译共用同一套索引读取逻辑，空翻译表不会写入镜像。
function collectAotStrings(image) {
  const strings = new Set();
  patchAot(image, new Map(), text => strings.add(text));
  return [...strings];
}

module.exports = { patchAot, collectAotStrings };
