// Prepare a fresh Worker key and a separate D1 verifier without putting the password in argv.
import {randomBytes} from "node:crypto";
import {mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {verifier} from "./src/admin.mjs";

const directory = process.argv[2];
if (!directory || process.stdin.isTTY) throw Error("请通过标准输入传入密码，并指定一个新的临时目录。");
const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
if (!password || /[\r\n]/.test(password) || Buffer.byteLength(JSON.stringify({password})) > 1024) {
  throw Error("密码必须为非空单行，并符合登录请求大小限制。");
}
const key = randomBytes(32).toString("hex");
const value = await verifier(key,password);
mkdirSync(directory,{mode:0o700});
writeFileSync(join(directory,"secret.json"),JSON.stringify({ADMIN_TOKEN:key}),{mode:0o600,flag:"wx"});
writeFileSync(join(directory,"login.sql"),
  "INSERT OR REPLACE INTO admin_login (id,verifier) VALUES (1,'"+value+"');\nDELETE FROM admin_sessions;\n",
  {mode:0o600,flag:"wx"});
