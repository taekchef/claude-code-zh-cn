#!/usr/bin/env node
/**
 * bun-binary-io.js — Bun 原生二进制 I/O 工具
 *
 * 从 tweakcc (Piebald-AI/tweakcc) 的 nativeInstallation.ts 精简移植。
 * 支持 macOS (Mach-O)、Linux (ELF) 与 Windows (PE)，仍按平台版本窗口开放。
 *
 * CLI 子命令：
 *   detect <claude-cmd>     → 输出 npm:、native-bun:、clawgod: 加路径，或 unknown
 *   extract <binary> <out>  → 提取内嵌 JS 到 <out>
 *   repack <binary> <js>    → 将修改后的 JS 写回二进制（macOS 含 codesign）
 *   version <binary>        → 输出二进制内嵌的版本号
 *   resolve <path>          → 输出 realpath（跨平台 symlink 解析）
 *   probe <binary>          → 输出容器形态："source-js" / "bytecode" / "unknown"
 *   check-deps              → 检查 node-lief 是否可用
 */

"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const os = require("os");
const { execSync, execFileSync } = require("child_process");

// ============================================================================
// 常量
// ============================================================================

const BUN_TRAILER = Buffer.from("\n---- Bun! ----\n");
const SIZEOF_OFFSETS = 32;
const SIZEOF_STRING_POINTER = 8;
const SIZEOF_MODULE_OLD = 4 * SIZEOF_STRING_POINTER + 4; // 36
const SIZEOF_MODULE_NEW = 6 * SIZEOF_STRING_POINTER + 4; // 52
const JS_SOURCE_ENCODING_UTF8 = 0;
const BYTECODE_STUB_MARKER = "// @bun";
// bytecode 容器不能提取/重打包源码；独立退出码引导上层改用 patch-bytecode.js。
const UNSUPPORTED_BYTECODE_EXIT_CODE = 3;
// Bun 编译的 claude bundle 一律以 "// @bun ..." 横幅开头（实测 2.1.220 的完整
// 源码 ~21MB 也带 "// @bun @bytecode @bun-cjs"），横幅本身不是 stub 特征；
// 区别在体量：bytecode 编译构建（Windows 2.1.24x 起）的入口模块只剩几十 KB
// 的 stub，真实 UI 文案在编译后的 bytecode chunk 里，重打包必然产出损坏二进制。
const BYTECODE_STUB_MAX_BYTES = 1024 * 1024;

// ============================================================================
// node-lief 加载
// ============================================================================

function loadNodeLief() {
  // 1. 直接 require
  try { return require("node-lief"); } catch {}
  // 2. npm root -g
  try {
    const globalRoot = execSync("npm root -g", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return require(path.join(globalRoot, "node-lief"));
  } catch {}
  return null;
}

// ============================================================================
// 二进制格式检测
// ============================================================================

function hasBunTrailer(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size < BUN_TRAILER.length) return false;
    const fd = fs.openSync(filePath, "r");
    const chunkSize = 1024 * 1024;
    const overlap = BUN_TRAILER.length - 1;
    const buf = Buffer.alloc(chunkSize + overlap);
    let carry = 0;
    let position = 0;

    try {
      while (position < stat.size) {
        const bytesRead = fs.readSync(fd, buf, carry, chunkSize, position);
        if (bytesRead <= 0) break;
        const searchLength = carry + bytesRead;
        if (buf.subarray(0, searchLength).includes(BUN_TRAILER)) return true;
        if (searchLength > overlap) {
          buf.copyWithin(0, searchLength - overlap, searchLength);
          carry = overlap;
        } else {
          carry = searchLength;
        }
        position += bytesRead;
      }
      return false;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

function detectBinaryFormat(filePath) {
  try {
    const magic = Buffer.alloc(4);
    const fd = fs.openSync(filePath, "r");
    fs.readSync(fd, magic, 0, 4, 0);
    fs.closeSync(fd);
    // Mach-O 64-bit little-endian
    if (magic[0] === 0xCF && magic[1] === 0xFA && magic[2] === 0xED && magic[3] === 0xFE) return "MachO64";
    // Mach-O 32-bit little-endian
    if (magic[0] === 0xCE && magic[1] === 0xFA && magic[2] === 0xED && magic[3] === 0xFE) return "MachO32";
    // ELF
    if (magic[0] === 0x7F && magic[1] === 0x45 && magic[2] === 0x4C && magic[3] === 0x46) return "ELF";
    // PE (Windows)
    if (magic[0] === 0x4D && magic[1] === 0x5A) return "PE";
    return "unknown";
  } catch {
    return "unknown";
  }
}

// ============================================================================
// 安装检测
// ============================================================================

function detectInstallation(claudeCmd) {
  // 1. 解析 symlink → realpath
  let realPath;
  try { realPath = fs.realpathSync(claudeCmd); } catch { return "unknown"; }

  // ClawGod 的 Windows 启动脚本运行自己的副本，PATH 附近的 npm 安装并非实际入口。
  if (/\.cmd$/i.test(realPath)) {
    try {
      if (/[\\/]\.clawgod[\\/]cli\.cjs\b/i.test(fs.readFileSync(realPath, "utf8"))) {
        return "clawgod:" + realPath;
      }
    } catch { return "unknown"; }
  }

  // 2. 先判真实目标本身是不是 Bun 二进制（Codex 二审 #1）
  const format = detectBinaryFormat(realPath);
  if ((format === "MachO64" || format === "MachO32" || format === "ELF" || format === "PE") && hasBunTrailer(realPath)) {
    return "native-bun:" + realPath;
  }

  // 3. 不是二进制 → 检查是否在 npm 布局中 (Unix: ../lib/node_modules/, Windows: node_modules/)
  const npmCli = path.resolve(path.dirname(realPath),
    "../lib/node_modules/@anthropic-ai/claude-code/cli.js");
  if (fs.existsSync(npmCli)) return "npm:" + npmCli;

  const npmCliWin = path.resolve(path.dirname(realPath),
    "node_modules/@anthropic-ai/claude-code/cli.js");
  if (fs.existsSync(npmCliWin)) return "npm:" + npmCliWin;

  // 4. npm 安装的原生二进制 (v2.x+)
  const npmExe = path.resolve(path.dirname(realPath),
    "node_modules/@anthropic-ai/claude-code/bin/claude.exe");
  if (fs.existsSync(npmExe)) {
    const exeFormat = detectBinaryFormat(npmExe);
    if ((exeFormat === "PE" || exeFormat === "ELF" || exeFormat === "MachO64" || exeFormat === "MachO32") && hasBunTrailer(npmExe)) {
      return "native-bun:" + npmExe;
    }
  }

  // 5. npm root -g 兜底
  try {
    const globalRoot = execSync("npm root -g", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

    const npmCli2 = path.join(globalRoot, "@anthropic-ai/claude-code/cli.js");
    if (fs.existsSync(npmCli2)) return "npm:" + npmCli2;

    const npmExe2 = path.join(globalRoot, "@anthropic-ai/claude-code/bin/claude.exe");
    if (fs.existsSync(npmExe2)) {
      const exeFormat2 = detectBinaryFormat(npmExe2);
      if ((exeFormat2 === "PE" || exeFormat2 === "ELF" || exeFormat2 === "MachO64" || exeFormat2 === "MachO32") && hasBunTrailer(npmExe2)) {
        return "native-bun:" + npmExe2;
      }
    }
  } catch {}

  return "unknown";
}

// ============================================================================
// Bun 数据解析（纯 Buffer 操作，基于 tweakcc）
// ============================================================================

function parseStringPointer(buffer, offset) {
  return {
    offset: buffer.readUInt32LE(offset),
    length: buffer.readUInt32LE(offset + 4),
  };
}

function getStringPointerContent(buffer, sp) {
  return buffer.subarray(sp.offset, sp.offset + sp.length);
}

function parseOffsets(buffer) {
  let pos = 0;
  const byteCount = buffer.readBigUInt64LE(pos);
  pos += 8;
  const modulesPtr = parseStringPointer(buffer, pos);
  pos += 8;
  const entryPointId = buffer.readUInt32LE(pos);
  pos += 4;
  const compileExecArgvPtr = parseStringPointer(buffer, pos);
  pos += 8;
  const flags = buffer.readUInt32LE(pos);
  return { byteCount, modulesPtr, entryPointId, compileExecArgvPtr, flags };
}

function detectModuleStructSize(modulesListLength) {
  const fitsNew = modulesListLength % SIZEOF_MODULE_NEW === 0;
  const fitsOld = modulesListLength % SIZEOF_MODULE_OLD === 0;
  if (fitsNew && !fitsOld) return SIZEOF_MODULE_NEW;
  if (fitsOld && !fitsNew) return SIZEOF_MODULE_OLD;
  // 歧义时优先新格式
  return SIZEOF_MODULE_NEW;
}

function isClaudeModule(moduleName) {
  // 2.1.227+ 的 Bun 入口模块从 /claude（或 src/entrypoints/cli.js）改名为
  // /cli（PE 下为 B:/~BUN/root/cli，Mach-O 下为 /$bunfs/root/cli）。
  return moduleName.endsWith("/claude") ||
    moduleName === "claude" ||
    moduleName.endsWith("/cli") ||
    moduleName === "cli" ||
    moduleName.endsWith("/src/entrypoints/cli.js") ||
    moduleName === "src/entrypoints/cli.js";
}

function parseCompiledModule(buffer, offset, moduleStructSize) {
  let pos = offset;
  const name = parseStringPointer(buffer, pos); pos += 8;
  const contents = parseStringPointer(buffer, pos); pos += 8;
  const sourcemap = parseStringPointer(buffer, pos); pos += 8;
  const bytecode = parseStringPointer(buffer, pos); pos += 8;

  let moduleInfo, bytecodeOriginPath;
  if (moduleStructSize === SIZEOF_MODULE_NEW) {
    moduleInfo = parseStringPointer(buffer, pos); pos += 8;
    bytecodeOriginPath = parseStringPointer(buffer, pos); pos += 8;
  } else {
    moduleInfo = { offset: 0, length: 0 };
    bytecodeOriginPath = { offset: 0, length: 0 };
  }

  const encoding = buffer.readUInt8(pos); pos += 1;
  const loader = buffer.readUInt8(pos); pos += 1;
  const moduleFormat = buffer.readUInt8(pos); pos += 1;
  const side = buffer.readUInt8(pos);

  return { name, contents, sourcemap, bytecode, moduleInfo, bytecodeOriginPath, encoding, loader, moduleFormat, side };
}

function parseBunDataBlob(bunDataContent) {
  if (bunDataContent.length < SIZEOF_OFFSETS + BUN_TRAILER.length) {
    throw new Error("BUN data is too small");
  }

  // 验证 trailer
  const trailerStart = bunDataContent.length - BUN_TRAILER.length;
  if (!bunDataContent.subarray(trailerStart).equals(BUN_TRAILER)) {
    throw new Error("BUN trailer mismatch");
  }

  // 解析 Offsets
  const offsetsStart = bunDataContent.length - SIZEOF_OFFSETS - BUN_TRAILER.length;
  const bunOffsets = parseOffsets(bunDataContent.subarray(offsetsStart, offsetsStart + SIZEOF_OFFSETS));
  const moduleStructSize = detectModuleStructSize(bunOffsets.modulesPtr.length);

  return { bunOffsets, bunData: bunDataContent, moduleStructSize };
}

// Section format: [u32/u64 size header][bun data blob...]
function extractBunDataFromSection(sectionData) {
  if (sectionData.length < 4) throw new Error("Section data too small");

  // 尝试 u32 header（旧格式）
  const bunDataSizeU32 = sectionData.readUInt32LE(0);
  const expectedLengthU32 = 4 + bunDataSizeU32;

  // 尝试 u64 header（新格式）
  const bunDataSizeU64 = sectionData.length >= 8 ? Number(sectionData.readBigUInt64LE(0)) : 0;
  const expectedLengthU64 = 8 + bunDataSizeU64;

  let headerSize, bunDataSize;

  if (sectionData.length >= 8 && expectedLengthU64 <= sectionData.length && expectedLengthU64 >= sectionData.length - 4096) {
    headerSize = 8;
    bunDataSize = bunDataSizeU64;
  } else if (expectedLengthU32 <= sectionData.length && expectedLengthU32 >= sectionData.length - 4096) {
    headerSize = 4;
    bunDataSize = bunDataSizeU32;
  } else {
    throw new Error("Cannot determine section header format");
  }

  const bunDataContent = sectionData.subarray(headerSize, headerSize + bunDataSize);
  const parsed = parseBunDataBlob(bunDataContent);
  return { ...parsed, sectionHeaderSize: headerSize };
}

// ============================================================================
// 使用 node-lief 的提取/重打包
// ============================================================================

function extractFromMachO(LIEF, binaryPath) {
  LIEF.logging.disable();
  const binary = LIEF.parse(binaryPath);

  const bunSegment = binary.getSegment("__BUN");
  if (!bunSegment) throw new Error("__BUN segment not found");
  const bunSection = bunSegment.getSection("__bun");
  if (!bunSection) throw new Error("__bun section not found");

  return extractBunDataFromSection(bunSection.content);
}

function extractFromPE(LIEF, binaryPath) {
  LIEF.logging.disable();
  const binary = LIEF.parse(binaryPath);

  for (const section of binary.sections()) {
    try {
      const parsed = extractBunDataFromSection(section.content);
      return { ...parsed, section, binary };
    } catch {}
  }

  throw new Error("Bun section not found in PE binary");
}

// 新版 Bun 将 AOT 镜像分成连续的数据、代码、数据三段；外层仍是
// 一个带 8 字节长度和 Bun trailer 的完整容器。只接受已知的连续布局。
const AOT_OFFSET = 0x4000 - 8;
function isAot(bunData) {
  return bunData.toString("latin1", AOT_OFFSET, AOT_OFFSET + 8) === "BUNAOT01";
}

// 官方签名清单的 SHA-256 对应构建版本及经各平台节表核对的 Bun 段起点。
// 直接从已验证的副本读取，无需 Marketplace 用户另外安装 node-lief。
// 不能搜索第一个 BUNAOT01 来猜起点，运行时自身也包含这个字符串。
const verifiedAotBuilds = new Map([
  ["366bea1a9845844a54b928f99fb746a1c1924c3eaceac684b9f601e7a65d5148", ["MachO", 65339392, "2.1.352"]],
  ["8bc94a846d365351c589c3e249b3c15de0f4fa7b17e32b903ad137d9cfdfa2fa", ["ELF", 85831680, "2.1.352"]],
  ["4302cbd6697cfa9e0d91c268092968c0b1b0b4e4a3865000d87e0d8c8381a7e7", ["PE", 91975168, "2.1.352"]],
  ["c4b5965ddbc5a048f030e4a4ffc7afe572c85de113ecaf26f1ed1dbe2b125de5", ["MachO", 65339392, "2.1.353"]],
  ["6c8bbf41f69362e84ab62bfc261cd6d191de8c8c004fe4c4a93774e4c08df399", ["ELF", 85835776, "2.1.353"]],
  ["133e0a0bcd1da2ce0184474e050d8976e76b8697e499b46b537adb4af905c9db", ["PE", 91975680, "2.1.353"]],
]);

function readVerifiedAot(bytes, version) {
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  const build = verifiedAotBuilds.get(sha256);
  if (!build) return null;
  const [format, start, expectedVersion] = build;
  if (version !== undefined && version !== expectedVersion) throw new Error("程序版本与官方指纹不符，未改动文件");
  const end = start + 8 + Number(bytes.readBigUInt64LE(start));
  if (!Number.isSafeInteger(end) || end > bytes.length) throw new Error("无效的 Bun 文字区长度");
  const parsed = extractBunDataFromSection(bytes.subarray(start, end));
  const entry = findClaudeModule(parsed.bunData, parsed.bunOffsets, parsed.moduleStructSize);
  if (parsed.sectionHeaderSize !== 8 || !entry?.aot) throw new Error("无法验证 Claude Code 入口");
  return { ...parsed, format, sourceHash: sha256 };
}

function readSplitAot(binary, binaryPath) {
  if (typeof binary.sections !== "function") return null;
  const names = binary.format === "MachO" ? ["__bun_data", "__bun_code"] : [".bundata", ".buncode"];
  const parts = [...binary.sections()].filter(s => names.includes(s.name));
  if (!parts.length) return null;
  const [first, code, last] = parts;
  if (parts.length !== 3 || first.name !== names[0] || code.name !== names[1] || last.name !== names[0] ||
      Number(first.offset) + Number(first.size) !== Number(code.offset) ||
      Number(code.offset) + Number(code.size) !== Number(last.offset)) {
    throw new Error("Unexpected split Bun section layout");
  }
  const begin = Number(first.offset), end = Number(last.offset) + Number(last.size);
  const data = fs.readFileSync(binaryPath).subarray(begin, end);
  const size = Number(data.readBigUInt64LE(0));
  if (size + 8 > data.length || size + 8 <= Number(last.offset) - begin) throw new Error("Invalid Bun payload length");
  const parsed = extractBunDataFromSection(data.subarray(0, size + 8));
  if (!isAot(parsed.bunData) || parsed.sectionHeaderSize !== 8) throw new Error("Unknown split Bun container");
  return { ...parsed, format: binary.format, binary, section: first };
}

function extractNativeBun(LIEF, binaryPath) {
  LIEF.logging.disable();
  const binary = LIEF.parse(binaryPath);

  if (binary.format === "MachO" || binary.format === "PE") {
    const split = readSplitAot(binary, binaryPath);
    if (split) return split;
  }
  switch (binary.format) {
    case "MachO": {
      const bunSegment = binary.getSegment("__BUN");
      if (!bunSegment) throw new Error("__BUN segment not found");
      const section = bunSegment.getSection("__bun");
      if (!section) throw new Error("__bun section not found");
      const parsed = extractBunDataFromSection(section.content);
      return { ...parsed, format: "MachO", binary, section, segment: bunSegment };
    }
    case "PE": {
      for (const section of binary.sections()) {
        try {
          const parsed = extractBunDataFromSection(section.content);
          return { ...parsed, format: "PE", binary, section };
        } catch {}
      }
      throw new Error("Bun section not found in PE binary");
    }
    case "ELF": {
      const section = binary.getSection(".bun");
      if (!section) throw new Error(".bun section not found in ELF binary");
      const parsed = extractBunDataFromSection(section.content);
      return { ...parsed, format: "ELF", binary, section };
    }
    default:
      throw new Error(`Unsupported native binary format: ${binary.format || "unknown"}`);
  }
}

function findClaudeModule(bunData, bunOffsets, moduleStructSize) {
  const modulesListBytes = getStringPointerContent(bunData, bunOffsets.modulesPtr);
  const count = Math.floor(modulesListBytes.length / moduleStructSize);

  for (let i = 0; i < count; i++) {
    const mod = parseCompiledModule(modulesListBytes, i * moduleStructSize, moduleStructSize);
    const moduleName = getStringPointerContent(bunData, mod.name).toString("utf-8");
    if (isClaudeModule(moduleName)) {
      return {
        module: mod,
        moduleName,
        aot: isAot(bunData) && i === bunOffsets.entryPointId,
        contents: getStringPointerContent(bunData, mod.contents),
      };
    }
  }
  return null;
}

// 2.1.24x 起 Windows 构建改用 Bun bytecode 编译 + 模块 chunk 拆分：入口模块的
// contents 只剩几十 KB 的 "// @bun" stub，UI 文案搬进了编译后的 bytecode。
// 对这种容器做 extract→patch→repack 会产出体积缩水、启动即 segfault 的二进制，
// 必须在写盘前拒绝。判据只看「带 Bun 横幅但体量远小于任何真实 bundle」，
// 不能看横幅本身——横幅在可正常 patch 的历史版本里同样存在。
function claudeBytecodeGuardReason(found) {
  if (found.aot) return "Bun AOT image without bundled JS source";
  const head = found.contents.subarray(0, 32).toString("utf-8").trimStart();
  if (!head.startsWith(BYTECODE_STUB_MARKER)) return "";
  if (found.contents.length >= BYTECODE_STUB_MAX_BYTES) return "";
  return `entry module source is only a ${found.contents.length}-byte "${BYTECODE_STUB_MARKER}" stub instead of the bundled JS payload`;
}

function refuseBytecodeContainer(reason) {
  process.stderr.write(
    `Error: unsupported Bun bytecode container (${reason}); the UI strings are no longer present as JS source\n` +
    "Refusing to extract/patch this build because repacking it would corrupt the executable.\n"
  );
  process.exit(UNSUPPORTED_BYTECODE_EXIT_CODE);
}

function rebuildBunData(bunData, bunOffsets, modifiedClaudeJs, moduleStructSize) {
  const modulesListBytes = getStringPointerContent(bunData, bunOffsets.modulesPtr);
  const count = Math.floor(modulesListBytes.length / moduleStructSize);

  // Phase 1: 收集所有模块数据
  const stringsData = [];
  const modulesMetadata = [];

  for (let i = 0; i < count; i++) {
    const mod = parseCompiledModule(modulesListBytes, i * moduleStructSize, moduleStructSize);
    const nameBytes = getStringPointerContent(bunData, mod.name);
    const moduleName = nameBytes.toString("utf-8");

    const isModifiedClaudeModule = Boolean(modifiedClaudeJs && isClaudeModule(moduleName));
    const contentsBytes = isModifiedClaudeModule
      ? modifiedClaudeJs
      : getStringPointerContent(bunData, mod.contents);
    const sourcemapBytes = getStringPointerContent(bunData, mod.sourcemap);
    const bytecodeBytes = getStringPointerContent(bunData, mod.bytecode);
    const moduleInfoBytes = getStringPointerContent(bunData, mod.moduleInfo);
    const bytecodeOriginPathBytes = getStringPointerContent(bunData, mod.bytecodeOriginPath);

    modulesMetadata.push({
      name: nameBytes, contents: contentsBytes, sourcemap: sourcemapBytes,
      bytecode: bytecodeBytes, moduleInfo: moduleInfoBytes, bytecodeOriginPath: bytecodeOriginPathBytes,
      encoding: isModifiedClaudeModule ? JS_SOURCE_ENCODING_UTF8 : mod.encoding,
      loader: mod.loader, moduleFormat: mod.moduleFormat, side: mod.side,
    });

    if (moduleStructSize === SIZEOF_MODULE_NEW) {
      stringsData.push(nameBytes, contentsBytes, sourcemapBytes, bytecodeBytes, moduleInfoBytes, bytecodeOriginPathBytes);
    } else {
      stringsData.push(nameBytes, contentsBytes, sourcemapBytes, bytecodeBytes);
    }
  }

  const stringsPerModule = moduleStructSize === SIZEOF_MODULE_NEW ? 6 : 4;

  // Phase 2: 计算布局
  let currentOffset = 0;
  const stringOffsets = [];
  for (const s of stringsData) {
    stringOffsets.push({ offset: currentOffset, length: s.length });
    currentOffset += s.length + 1; // +1 null terminator
  }

  const modulesListOffset = currentOffset;
  const modulesListSize = modulesMetadata.length * moduleStructSize;
  currentOffset += modulesListSize;

  const compileExecArgvBytes = getStringPointerContent(bunData, bunOffsets.compileExecArgvPtr);
  const compileExecArgvOffset = currentOffset;
  const compileExecArgvLength = compileExecArgvBytes.length;
  currentOffset += compileExecArgvLength + 1;

  const offsetsOffset = currentOffset;
  currentOffset += SIZEOF_OFFSETS;
  const trailerOffset = currentOffset;
  currentOffset += BUN_TRAILER.length;

  // Phase 3: 写入
  const newBuf = Buffer.allocUnsafe(currentOffset);
  newBuf.fill(0);

  let stringIdx = 0;
  for (const { offset, length } of stringOffsets) {
    if (length > 0) stringsData[stringIdx].copy(newBuf, offset, 0, length);
    newBuf[offset + length] = 0;
    stringIdx++;
  }

  if (compileExecArgvLength > 0) {
    compileExecArgvBytes.copy(newBuf, compileExecArgvOffset, 0, compileExecArgvLength);
    newBuf[compileExecArgvOffset + compileExecArgvLength] = 0;
  }

  for (let i = 0; i < modulesMetadata.length; i++) {
    const meta = modulesMetadata[i];
    const base = i * stringsPerModule;
    const modStruct = {
      name: stringOffsets[base], contents: stringOffsets[base + 1],
      sourcemap: stringOffsets[base + 2], bytecode: stringOffsets[base + 3],
      moduleInfo: moduleStructSize === SIZEOF_MODULE_NEW ? stringOffsets[base + 4] : { offset: 0, length: 0 },
      bytecodeOriginPath: moduleStructSize === SIZEOF_MODULE_NEW ? stringOffsets[base + 5] : { offset: 0, length: 0 },
      encoding: meta.encoding, loader: meta.loader, moduleFormat: meta.moduleFormat, side: meta.side,
    };

    const modOffset = modulesListOffset + i * moduleStructSize;
    let pos = modOffset;
    newBuf.writeUInt32LE(modStruct.name.offset, pos); newBuf.writeUInt32LE(modStruct.name.length, pos + 4); pos += 8;
    newBuf.writeUInt32LE(modStruct.contents.offset, pos); newBuf.writeUInt32LE(modStruct.contents.length, pos + 4); pos += 8;
    newBuf.writeUInt32LE(modStruct.sourcemap.offset, pos); newBuf.writeUInt32LE(modStruct.sourcemap.length, pos + 4); pos += 8;
    newBuf.writeUInt32LE(modStruct.bytecode.offset, pos); newBuf.writeUInt32LE(modStruct.bytecode.length, pos + 4); pos += 8;
    if (moduleStructSize === SIZEOF_MODULE_NEW) {
      newBuf.writeUInt32LE(modStruct.moduleInfo.offset, pos); newBuf.writeUInt32LE(modStruct.moduleInfo.length, pos + 4); pos += 8;
      newBuf.writeUInt32LE(modStruct.bytecodeOriginPath.offset, pos); newBuf.writeUInt32LE(modStruct.bytecodeOriginPath.length, pos + 4); pos += 8;
    }
    newBuf.writeUInt8(modStruct.encoding, pos); newBuf.writeUInt8(modStruct.loader, pos + 1);
    newBuf.writeUInt8(modStruct.moduleFormat, pos + 2); newBuf.writeUInt8(modStruct.side, pos + 3);
  }

  // 写入 Offsets
  let op = offsetsOffset;
  newBuf.writeBigUInt64LE(BigInt(offsetsOffset), op); op += 8;
  newBuf.writeUInt32LE(modulesListOffset, op); newBuf.writeUInt32LE(modulesListSize, op + 4); op += 8;
  newBuf.writeUInt32LE(bunOffsets.entryPointId, op); op += 4;
  newBuf.writeUInt32LE(compileExecArgvOffset, op); newBuf.writeUInt32LE(compileExecArgvLength, op + 4); op += 8;
  newBuf.writeUInt32LE(bunOffsets.flags, op);

  // 写入 trailer
  BUN_TRAILER.copy(newBuf, trailerOffset);

  return newBuf;
}

function buildSectionData(bunBuffer, headerSize) {
  const sectionData = Buffer.allocUnsafe(headerSize + bunBuffer.length);
  if (headerSize === 8) {
    sectionData.writeBigUInt64LE(BigInt(bunBuffer.length), 0);
  } else {
    sectionData.writeUInt32LE(bunBuffer.length, 0);
  }
  bunBuffer.copy(sectionData, headerSize);
  return sectionData;
}

function withWindowsFileRetry(operation) {
  for (let attempt = 0; ; attempt++) {
    try {
      return operation();
    } catch (error) {
      // Windows background processes can retain image handles for several seconds.
      // Keep the original file intact if the lock does not clear.
      if (process.platform !== "win32" || attempt === 39 || !["EPERM", "EBUSY", "EACCES"].includes(error.code)) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
}

function atomicWriteBinary(LIEF, binary, outputPath, originalPath) {
  const tempPath = outputPath + ".tmp";
  binary.write(tempPath);
  try {
    const origStat = fs.statSync(originalPath);
    fs.chmodSync(tempPath, origStat.mode);
  } catch {}
  try {
    withWindowsFileRetry(() => fs.renameSync(tempPath, outputPath));
  } catch (error) {
    try { if (fs.existsSync(tempPath)) withWindowsFileRetry(() => fs.unlinkSync(tempPath)); } catch {}
    if (error && (error.code === "ETXTBSY" || error.code === "EBUSY" || error.code === "EPERM")) {
      throw new Error("Cannot update the Claude executable while it is running. Please close all Claude instances and try again.");
    }
    throw error;
  }
}

function runCodesign(args, action) {
  try {
    execFileSync("codesign", args, { stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    const stderr = Buffer.isBuffer(error.stderr) ? error.stderr.toString("utf8").trim() : "";
    const detail = stderr ? `: ${stderr}` : "";
    throw new Error(`codesign ${action} failed${detail}`);
  }
}

function signAndVerifyMachO(outputPath) {
  runCodesign(["-s", "-", "-f", outputPath], "sign");
  runCodesign(["--verify", "--strict", "--verbose=4", outputPath], "verify");
}

function verifyNativeRepack(LIEF, outputPath, expectedBunBuffer, format) {
  const { bunData } = extractNativeBun(LIEF, outputPath);
  if (!bunData.equals(expectedBunBuffer)) {
    throw new Error(`${format} repack verification failed: embedded Bun data did not round-trip`);
  }
}

function repackMachO(LIEF, machoBinary, binPath, newBunBuffer, outputPath, sectionHeaderSize) {
  // 移除旧签名
  if (machoBinary.hasCodeSignature) {
    machoBinary.removeSignature();
  }

  const bunSegment = machoBinary.getSegment("__BUN");
  if (!bunSegment) throw new Error("__BUN segment not found");
  const bunSection = bunSegment.getSection("__bun");
  if (!bunSection) throw new Error("__bun section not found");

  const newSectionData = buildSectionData(newBunBuffer, sectionHeaderSize);
  const sizeDiff = newSectionData.length - Number(bunSection.size);

  if (sizeDiff > 0) {
    const isARM64 = machoBinary.header.cpuType === LIEF.MachO.Header.CPU_TYPE.ARM64;
    const PAGE_SIZE = isARM64 ? 16384 : 4096;
    const alignedSizeDiff = Math.ceil(sizeDiff / PAGE_SIZE) * PAGE_SIZE;
    const success = machoBinary.extendSegment(bunSegment, alignedSizeDiff);
    if (!success) throw new Error("Failed to extend __BUN segment");
  }

  bunSection.content = newSectionData;
  bunSection.size = BigInt(newSectionData.length);

  atomicWriteBinary(LIEF, machoBinary, outputPath, binPath);

  // macOS 必须重签并通过校验；否则运行时会被系统直接 kill。
  signAndVerifyMachO(outputPath);
}

function repackPE(LIEF, peBinary, binPath, newBunBuffer, outputPath, sectionHeaderSize, section) {
  const newSectionData = buildSectionData(newBunBuffer, sectionHeaderSize);
  section.content = newSectionData;
  section.size = BigInt(newSectionData.length);
  if ("virtualSize" in section) {
    section.virtualSize = BigInt(newSectionData.length);
  }

  atomicWriteBinary(LIEF, peBinary, outputPath, binPath);
  verifyNativeRepack(LIEF, outputPath, newBunBuffer, "PE");
}

function repackELF(LIEF, elfBinary, binPath, newBunBuffer, outputPath, sectionHeaderSize, section) {
  const newSectionData = buildSectionData(newBunBuffer, sectionHeaderSize);
  const sizeDiff = newSectionData.length - Number(section.size);

  if (sizeDiff > 0) {
    if (typeof elfBinary.pageSize !== "function" || typeof elfBinary.extend !== "function") {
      throw new Error("Growing an ELF Bun section requires node-lief 1.3.0 or newer");
    }
    const sectionName = section.name;
    const sectionStart = BigInt(section.fileOffset);
    const sectionEnd = sectionStart + BigInt(section.size);
    const loadSegment = elfBinary.segments().find((candidate) => {
      const segmentStart = BigInt(candidate.fileOffset);
      const segmentEnd = segmentStart + BigInt(candidate.fileSize);
      return candidate.type === "LOAD" && segmentStart <= sectionStart && sectionEnd <= segmentEnd;
    });
    if (!loadSegment) throw new Error("ELF LOAD segment containing Bun section not found");

    const pageSize = BigInt(elfBinary.pageSize());
    const alignedSizeDiff = ((BigInt(sizeDiff) + pageSize - 1n) / pageSize) * pageSize;
    if (!elfBinary.extend(loadSegment, alignedSizeDiff)) {
      throw new Error("Failed to extend ELF LOAD segment");
    }

    section = elfBinary.getSection(sectionName);
    if (!section) throw new Error("Bun section not found after extending ELF LOAD segment");
  }

  section.content = newSectionData;
  section.size = BigInt(newSectionData.length);
  atomicWriteBinary(LIEF, elfBinary, outputPath, binPath);
  verifyNativeRepack(LIEF, outputPath, newBunBuffer, "ELF");
}

// ============================================================================
// CLI 子命令实现
// ============================================================================

function cmdDetect() {
  const claudeCmd = process.argv[3];
  if (!claudeCmd) { process.stdout.write("unknown"); return; }
  const result = detectInstallation(claudeCmd);
  process.stdout.write(result);
}

function cmdExtract() {
  const binaryPath = process.argv[3];
  const outputPath = process.argv[4];
  if (!binaryPath || !outputPath) {
    process.stderr.write("Usage: bun-binary-io.js extract <binary> <output>\n");
    process.exit(1);
  }

  const LIEF = loadNodeLief();
  if (!LIEF) {
    process.stderr.write("Error: node-lief not found. Install with: npm install -g node-lief\n");
    process.exit(1);
  }

  const { bunData, bunOffsets, moduleStructSize } = extractNativeBun(LIEF, binaryPath);
  const found = findClaudeModule(bunData, bunOffsets, moduleStructSize);
  if (!found || found.contents.length === 0) {
    process.stderr.write("Error: claude module not found in binary\n");
    process.exit(1);
  }

  const bytecodeReason = claudeBytecodeGuardReason(found);
  if (bytecodeReason) {
    refuseBytecodeContainer(bytecodeReason);
  }

  if (fs.existsSync(outputPath) && fs.lstatSync(outputPath).isSymbolicLink()) {
    process.stderr.write("Error: refusing to write through symbolic link output path\n");
    process.exit(1);
  }

  const flags = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_TRUNC |
    (fs.constants.O_NOFOLLOW || 0);
  const output = fs.openSync(outputPath, flags, 0o600);
  try {
    fs.writeFileSync(output, found.contents);
  } finally {
    fs.closeSync(output);
  }
  process.stdout.write("ok");
}

// 仅供文案差异审计：字节码构建里的 chunk 源码是调试副本，不用于重打包。
function cmdSources() {
  const [, , , binaryPath, outputPath] = process.argv;
  if (!binaryPath || !outputPath) throw new Error("Usage: bun-binary-io.js sources <binary> <out>");
  const lief = loadNodeLief();
  if (!lief) throw new Error("node-lief dependency missing");
  const { bunData, bunOffsets, moduleStructSize } = extractNativeBun(lief, binaryPath);
  const modules = getStringPointerContent(bunData, bunOffsets.modulesPtr);
  if (isAot(bunData)) {
    const { collectAotStrings } = require("./scripts/patch-aot.js");
    const literals = collectAotStrings(bunData.subarray(AOT_OFFSET));
    if (!literals.length) throw new Error("No AOT string constants found");
    fs.writeFileSync(outputPath, literals.map(value => JSON.stringify(value)).join("\n"));
    return;
  }
  const sources = [];
  for (let offset = 0; offset < modules.length; offset += moduleStructSize) {
    const mod = parseCompiledModule(modules, offset, moduleStructSize);
    const name = getStringPointerContent(bunData, mod.name).toString("utf8");
    if (isClaudeModule(name) || name.endsWith(".js")) sources.push(getStringPointerContent(bunData, mod.contents).toString("utf8"));
  }
  if (!sources.length) throw new Error("No JavaScript display-audit sources found");
  fs.writeFileSync(outputPath, sources.join("\n"));
}

function cmdRepack() {
  const binaryPath = process.argv[3];
  const jsPath = process.argv[4];
  if (!binaryPath || !jsPath) {
    process.stderr.write("Usage: bun-binary-io.js repack <binary> <js-file>\n");
    process.exit(1);
  }

  const LIEF = loadNodeLief();
  if (!LIEF) {
    process.stderr.write("Error: node-lief not found. Install with: npm install -g node-lief\n");
    process.exit(1);
  }

  LIEF.logging.disable();
  const modifiedJs = fs.readFileSync(jsPath);
  const { format, binary, section, segment, bunOffsets, bunData, sectionHeaderSize, moduleStructSize } = extractNativeBun(LIEF, binaryPath);

  const currentModule = findClaudeModule(bunData, bunOffsets, moduleStructSize);
  if (currentModule) {
    const bytecodeReason = claudeBytecodeGuardReason(currentModule);
    if (bytecodeReason) {
      refuseBytecodeContainer(bytecodeReason);
    }
  }

  const newBuffer = rebuildBunData(bunData, bunOffsets, modifiedJs, moduleStructSize);

  switch (format) {
    case "MachO":
      repackMachO(LIEF, binary, binaryPath, newBuffer, binaryPath, sectionHeaderSize, segment);
      break;
    case "PE":
      repackPE(LIEF, binary, binaryPath, newBuffer, binaryPath, sectionHeaderSize, section);
      break;
    case "ELF":
      repackELF(LIEF, binary, binaryPath, newBuffer, binaryPath, sectionHeaderSize, section);
      break;
    default:
      process.stderr.write(`Error: unsupported native binary format ${format || "unknown"}\n`);
      process.exit(1);
  }
  process.stdout.write("ok");
}

function isClaudePackageName(name) {
  return name === "@anthropic-ai/claude-code" ||
    name === "@anthropic-ai/claude-code-darwin-arm64" ||
    name === "@anthropic-ai/claude-code-linux-x64" ||
    name === "@anthropic-ai/claude-code-linux-arm64" ||
    name === "@anthropic-ai/claude-code-linux-x64-musl" ||
    name === "@anthropic-ai/claude-code-linux-arm64-musl" ||
    name === "@anthropic-ai/claude-code-win32-x64";
}

function normalizeSemver(value) {
  const match = String(value || "").match(/\b\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?\b/);
  return match ? match[0] : "";
}

function readPackageVersionNearBinary(binaryPath) {
  let dir;
  try {
    dir = path.dirname(fs.realpathSync(binaryPath));
  } catch {
    dir = path.dirname(path.resolve(binaryPath));
  }

  for (let depth = 0; depth < 6; depth++) {
    const packageJson = path.join(dir, "package.json");
    try {
      const pkg = JSON.parse(fs.readFileSync(packageJson, "utf8"));
      const version = normalizeSemver(pkg.version);
      if (version && isClaudePackageName(pkg.name)) return version;
    } catch {}

    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  return "";
}

function readExecutableVersion(binaryPath) {
  let tempHome = "";
  try {
    tempHome = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-version-home-"));
    const output = execFileSync(binaryPath, ["--version"], {
      encoding: "utf8",
      timeout: 10000,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        HOME: tempHome,
        USERPROFILE: tempHome,
        XDG_CONFIG_HOME: path.join(tempHome, ".config"),
        XDG_CACHE_HOME: path.join(tempHome, ".cache"),
        XDG_DATA_HOME: path.join(tempHome, ".local", "share"),
      },
    });
    return normalizeSemver(output);
  } catch {
    return "";
  } finally {
    if (tempHome) {
      try { fs.rmSync(tempHome, { recursive: true, force: true }); } catch {}
    }
  }
}

function cmdVersion() {
  const binaryPath = process.argv[3];
  if (!binaryPath) {
    process.stderr.write("Usage: bun-binary-io.js version <binary>\n");
    process.exit(1);
  }

  const LIEF = loadNodeLief();

  try {
    if (LIEF) {
      const { bunData, bunOffsets, moduleStructSize } = extractNativeBun(LIEF, binaryPath);
      const found = findClaudeModule(bunData, bunOffsets, moduleStructSize);
      if (found && found.contents.length > 0) {
        // 从 JS 内容头部提取版本号（匹配 "// Version: X.Y.Z" 格式）
        const header = found.contents.subarray(0, 200).toString("utf-8");
        const match = header.match(/\/\/ Version: (\S+)/);
        if (match) {
          process.stdout.write(match[1]);
          return;
        }
      }
    }
  } catch {
    // 继续走下面的安装包/可执行文件回退识别。
  }

  process.stdout.write(readPackageVersionNearBinary(binaryPath) || readExecutableVersion(binaryPath) || "");
}

function cmdProbe() {
  const binaryPath = process.argv[3];
  if (!binaryPath) {
    process.stderr.write("Usage: bun-binary-io.js probe <binary>\n");
    process.exit(1);
  }

  const LIEF = loadNodeLief();
  if (!LIEF) {
    if (readVerifiedAot(fs.readFileSync(binaryPath))) {
      process.stdout.write("bytecode");
      return;
    }
    process.stderr.write("Error: node-lief not found. Install with: npm install -g node-lief\n");
    process.exit(1);
  }

  try {
    LIEF.logging.disable();
    const { bunData, bunOffsets, moduleStructSize } = extractNativeBun(LIEF, binaryPath);
    const found = findClaudeModule(bunData, bunOffsets, moduleStructSize);
    if (!found || (!found.aot && found.contents.length === 0)) {
      process.stdout.write("unknown");
      return;
    }
    process.stdout.write(claudeBytecodeGuardReason(found) ? "bytecode" : "source-js");
  } catch {
    // 解析失败时无法判定容器形态；具体错误由 extract/repack 自己给出。
    process.stdout.write("unknown");
  }
}

function cmdResolve() {
  const inputPath = process.argv[3];
  if (!inputPath) {
    process.stderr.write("Usage: bun-binary-io.js resolve <path>\n");
    process.exit(1);
  }
  try {
    process.stdout.write(fs.realpathSync(inputPath));
  } catch {
    process.stdout.write(inputPath);
  }
}

function cmdCheckDeps() {
  const LIEF = loadNodeLief();
  process.stdout.write(LIEF ? "ok" : "missing");
}

function cmdHash() {
  const binaryPath = process.argv[3];
  if (!binaryPath) {
    process.stderr.write("Usage: bun-binary-io.js hash <binary>\n");
    process.exit(1);
  }

  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(binaryPath, "r");
  const buffer = Buffer.alloc(1024 * 1024);
  try {
    let bytesRead = 0;
    do {
      bytesRead = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (bytesRead > 0) {
        hash.update(buffer.subarray(0, bytesRead));
      }
    } while (bytesRead > 0);
  } finally {
    fs.closeSync(fd);
  }

  process.stdout.write(hash.digest("hex"));
}

// ============================================================================
// CLI 入口
// ============================================================================

module.exports = { AOT_OFFSET, isAot, readVerifiedAot, loadNodeLief, extractNativeBun, findClaudeModule, claudeBytecodeGuardReason, signAndVerifyMachO, readExecutableVersion, withWindowsFileRetry };

if (require.main === module) {
const command = process.argv[2];
switch (command) {
  case "detect": cmdDetect(); break;
  case "extract": cmdExtract(); break;
  case "sources": cmdSources(); break;
  case "repack": cmdRepack(); break;
  case "version": cmdVersion(); break;
  case "resolve": cmdResolve(); break;
  case "probe": cmdProbe(); break;
  case "check-deps": cmdCheckDeps(); break;
  case "hash": cmdHash(); break;
  default:
    process.stderr.write(
      "Usage: bun-binary-io.js <command> [args...]\n" +
      "Commands: detect, extract, sources, repack, version, resolve, probe, check-deps, hash\n"
    );
    process.exit(1);
}
}
