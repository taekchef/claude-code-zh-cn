"use strict";

const fs = require("node:fs");
const path = require("node:path");

const oldId = "claude-code-zh-cn@claude-code-zh-cn";
const id = "cc-zh-cn@claude-code-zh-cn";

function read(file) {
  if (!fs.existsSync(file)) return {};
  const target = fs.realpathSync(file);
  const raw = fs.readFileSync(target, "utf8");
  if (!raw.includes(oldId)) return {};
  return { target, raw, data: JSON.parse(raw.replace(/^\uFEFF/, "")) };
}

function replace({ target, raw }, content) {
  const dir = fs.mkdtempSync(path.join(path.dirname(target), ".cc-zh-cn-"));
  const staged = path.join(dir, "staged");
  const original = path.join(dir, "original");
  const windows = process.platform === "win32";
  let keepBackup = false;
  try {
    fs.writeFileSync(staged, content, { mode: fs.statSync(target).mode & 0o777 });
    if (windows) fs.copyFileSync(target, original);
    if (fs.readFileSync(target, "utf8") !== raw) throw new Error("Claude Code 配置已变化，请重新运行安装脚本");
    // NTFS 上先腾出目标路径。写入失败时只在路径仍为空时还原，否则保留备份。
    if (windows) fs.unlinkSync(target);
    try {
      fs.renameSync(staged, target);
    } catch (error) {
      if (windows) {
        try {
          fs.copyFileSync(original, target, fs.constants.COPYFILE_EXCL);
        } catch (restoreError) {
          keepBackup = true;
          throw new Error(`无法还原 ${target}，原文件保存在 ${original}`, { cause: restoreError });
        }
      }
      throw error;
    }
  } finally {
    if (!keepBackup) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

// 在调用任何 plugin 命令前迁移。部分版本会在首次 list 时只移走已启用
// 插件的设置并删除安装记录，停用的插件则完全不迁移。
function migrate(settingsPath) {
  const settings = read(settingsPath);
  const registry = read(path.join(path.dirname(settingsPath), "plugins", "installed_plugins.json"));
  const plugins = registry.data?.plugins;
  const entries = plugins?.[oldId];
  const movesUser = Array.isArray(entries) && entries.some(e => e.scope === "user");
  if (movesUser) {
    if (registry.data.version !== 2 || (plugins[id] != null && !Array.isArray(plugins[id]))) {
      throw new Error("无法识别插件安装记录，已停止迁移");
    }
    const current = plugins[id] || [];
    // 只移动原有 user 记录，缓存路径、版本和安装时间均由后续 plugin update 刷新。
    if (!current.some(e => e.scope === "user")) plugins[id] = [...current, entries.find(e => e.scope === "user")];
    plugins[oldId] = entries.filter(e => e.scope !== "user");
    if (!plugins[oldId].length) delete plugins[oldId];
  }

  let changed = false;
  for (const key of ["enabledPlugins", "pluginConfigs"]) {
    const map = settings.data?.[key];
    if (!map || !Object.hasOwn(map, oldId)) continue;
    if (!Object.hasOwn(map, id)) map[id] = map[oldId];
    else if (key === "pluginConfigs") {
      const prev = map[oldId], next = map[id];
      map[id] = { ...prev, ...next };
      if (prev?.options && next?.options) map[id].options = { ...prev.options, ...next.options };
    }
    delete map[oldId];
    changed = true;
  }

  if (movesUser) replace(registry, JSON.stringify(registry.data, null, 2) + "\n");
  try {
    if (changed) replace(settings, JSON.stringify(settings.data, null, 2) + "\n");
  } catch (error) {
    if (movesUser) replace({ ...registry, raw: JSON.stringify(registry.data, null, 2) + "\n" }, registry.raw);
    throw error;
  }
}

if (require.main === module) migrate(process.argv[2]);
module.exports = { migrate };
