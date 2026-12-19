const test = require("node:test");
const assert = require("node:assert/strict");
const { patchAot, collectAotStrings } = require("../scripts/patch-aot.js");
const { AOT_OFFSET } = require("../bun-binary-io.js");
const { patchStringPool } = require("../scripts/patch-bytecode.js");

// 一个直接存储的常量、一个共享子串、一个 UTF-16 常量和机器码边界。
function makeImage(version, fixed) {
  const image = Buffer.alloc(2064);
  const put = (offset, value) => image.writeUInt32LE(value, offset);
  image.write("BUNAOT01");
  put(32, image.length);
  put(40, 2048);
  put(72, version);
  const tail = version === 6 ? 580 : 572;
  put(tail, 1);
  put(tail - 12, 2);
  put(tail - 8, 1);
  let start = 592;
  for (let i = 0; i < (version === 6 ? 28 : 27); i++) {
    const size = ({ 11: 4, 12: 8, 13: 24, 14: 2, 15: 16, 17: fixed ? 48 : 16 })[i] || 0;
    put(112 + 8 * i, start);
    put(116 + 8 * i, size);
    start += Math.ceil(size / 16) * 16;
    if (i === 15) start += 96;
  }
  const at = i => image.readUInt32LE(112 + 8 * i);
  put(at(11), 0x39000000);
  put(at(12), 12 * 256 + 6);
  put(at(12) + 4, 0xfedcba);
  image.write("Output file", at(13));
  image.write("Wait …", at(13) + 12, "utf16le");
  put(at(15), 11);
  put(at(15) + 4, 0x10000001);
  put(at(15) + 8, 0x39000000);
  if (fixed) {
    put(at(17) + 24 + 4, 4);
    put(at(17) + 24 + 8, at(13) + 7);
  } else {
    put(at(17) + 8, 7 * 256 + 4);
    put(at(17) + 12, 0x10000000);
  }
  image.write("Output file", 2048);
  return image;
}

for (const [version, fixed] of [[5, false], [6, false], [6, true]]) {
  test(`AOT ${version} ${fixed ? "fixed" : "relative"} headers preserve aliases, hashes, and code`, () => {
    const image = makeImage(version, fixed), before = Buffer.from(image);
    assert.deepEqual(collectAotStrings(image), ["Output file", "file", "Wait …"]);
    assert.deepEqual(image, before);
    const out = patchAot(image, new Map([["Output file", "输出到指定文件"], ["Wait …", "等待中…"]]));
    assert.equal(out.patched, 2);
    const pool = image.readUInt32LE(216), long = image.readUInt32LE(208), cells = image.readUInt32LE(232);
    for (const [i, expected] of [[0, "输出到指定文件"], [2, "等待中…"]]) {
      const word = image.readUInt32LE(cells + 4 * i);
      assert.equal(word >>> 24, 0x19);
      const range = image.readUInt32LE(long + (word & 0xffffff) * 4);
      const offset = pool + (range >>> 8);
      assert.equal(image.toString("utf16le", offset, offset + 2 * (range & 255)), expected);
    }
    assert.equal(image.readUInt32LE(long + 4), 0xfedcba);
    assert.deepEqual(image.subarray(pool, pool + 24), before.subarray(624, 648));
    assert.equal(image.readUInt32LE(cells + 4), 0x10000001);
    if (fixed) assert.equal(image.readUInt32LE(image.readUInt32LE(248) + 32), pool + 7);
    assert.deepEqual(image.subarray(2048), before.subarray(2048));
  });
}

test("unrecognized or overlapping AOT tables and out-of-space translations fail closed", () => {
  for (const [where, value] of [[72, 99], [216, 592], [216, 4096], [592, 0x39000000]]) {
    const image = makeImage(6, false);
    image.writeUInt32LE(value, where);
    const original = Buffer.from(image);
    assert.throws(() => patchAot(image, new Map([["Output file", "测试".repeat(256)]])), /AOT/);
    assert.deepEqual(image, original);
  }
});

test("AOT label fragments never translate bare JSON keys or shared count words", () => {
  function translate(text, entries = [], options) {
    const image = makeImage(6, false);
    image.write(text, image.readUInt32LE(216), "latin1");
    image.writeUInt32LE(text.length, image.readUInt32LE(232));
    const data = Buffer.concat([Buffer.alloc(AOT_OFFSET), image]);
    const before = Buffer.from(data);
    const { patched } = patchStringPool(data, entries, options);
    if (!patched) assert.deepEqual(data, before);
    return patched;
  }
  for (const word of ["enabled", "disabled", "status", "option", "warning", "warnings", "error", "errors", " found", " to ", "plugin", "manifest", "unknown"]) {
    assert.equal(translate(word), 0, word);
    assert.equal(translate(word, [], { verifiedReports: true }), 0, word);
  }
  for (const en of ["Commit: 123a529f7471", "Commit: c527e08953da"]) {
    assert.equal(translate(en), 0);
    assert.equal(translate(en, [], { verifiedReports: true }), 1);
    assert.equal(translate(en, [], { verifiedReports: true, mainTableOnly: true }), 0);
    assert.equal(translate(en, [{ en, zh: "跳过", skipPatch: true }], { verifiedReports: true }), 0);
  }
  assert.equal(translate("Commit: not-a-hash", [], { verifiedReports: true }), 0);
  assert.equal(translate("Found "), 0);
  assert.equal(translate("Found ", [], { verifiedReports: true }), 1);
  assert.equal(translate("Found ", [], { verifiedReports: true, mainTableOnly: true }), 0);
  assert.equal(translate("Found ", [{ en: "Found ", zh: "发现 ", skipPatch: true }], { verifiedReports: true }), 0);
  assert.equal(translate(" enabled"), 1);
  assert.equal(translate(" disabled"), 1);
  assert.equal(translate(" enabled", [], { mainTableOnly: true }), 0);
  assert.equal(translate(" enabled", [{ en: " enabled", zh: "不可替换", skipPatch: true }]), 0);
});
