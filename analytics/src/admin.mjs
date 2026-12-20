const day = 86400;
const lifetime = 90 * day;
const now = () => Math.floor(Date.now() / 1000);
const encode = value => new TextEncoder().encode(value);
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
const key = secret => crypto.subtle.importKey("raw", encode(secret), {name:"HMAC", hash:"SHA-256"}, false, ["sign","verify"]);
const message = password => encode("cczh-login-v1|" + password);

// D1 alone cannot verify password guesses. The independent key is never a login credential.
export async function verifier(secret, password) {
  return hex(await crypto.subtle.sign("HMAC", await key(secret), message(password)));
}

function cookieName(url) {
  return url.origin.startsWith("http://127.0.0.1:") ? "cczh-local" : "__Host-cczh";
}
function setCookie(url, token, age) {
  const name = cookieName(url);
  return name+"="+token+"; Path=/; HttpOnly; SameSite=Strict; Max-Age="+age+(name==="cczh-local"?"":"; Secure");
}
function tokenOf(request, url) {
  const prefix = cookieName(url)+"=";
  const token = (request.headers.get("cookie") || "").split(";").map(c=>c.trim())
    .find(c=>c.startsWith(prefix))?.slice(prefix.length);
  return /^[a-f0-9]{64}$/.test(token || "") ? token : null;
}
async function digest(env, url, token) {
  const data = encode("cczh-session-v1|"+url.origin+"|"+token);
  return hex(await crypto.subtle.sign("HMAC", await key(env.ADMIN_TOKEN), data));
}

export async function login(env, url, password) {
  // Reserve before comparing to enforce a single account budget across IPs and concurrent requests.
  const time = now();
  const row = await env.DB.prepare(`UPDATE admin_login
    SET attempts = CASE WHEN retry_at <= ?1 THEN 1 ELSE attempts + 1 END, retry_at = ?1 + 900
    WHERE id = 1 AND (attempts < 5 OR retry_at <= ?1) RETURNING verifier`).bind(time).first();
  if (!row) {
    const state = await env.DB.prepare("SELECT retry_at FROM admin_login WHERE id = 1").first();
    return state ? {status:429, retry:Math.max(1, state.retry_at-time)} : {status:503};
  }
  if (!/^[0-9a-f]{64}$/.test(row.verifier)) return {status:503};
  const signature = Uint8Array.from(row.verifier.match(/../g), s=>parseInt(s,16));
  if (!await crypto.subtle.verify("HMAC", await key(env.ADMIN_TOKEN), signature, message(password))) return {status:401};
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([
    env.DB.prepare("UPDATE admin_login SET attempts=0, retry_at=0 WHERE id=1"),
    env.DB.prepare("INSERT INTO admin_sessions (digest,expires) VALUES (?,?)").bind(await digest(env,url,token), time+lifetime)
  ]);
  return {status:204, cookie:setCookie(url, token, lifetime)};
}

export async function logout(env, url, request) {
  const token = tokenOf(request, url);
  if (token) await env.DB.prepare("DELETE FROM admin_sessions WHERE digest=?").bind(await digest(env,url,token)).run();
  return setCookie(url, "", 0);
}

export async function session(env, url, request) {
  const token = tokenOf(request, url);
  if (!token) return null;
  const id = await digest(env,url,token), time = now();
  const row = await env.DB.prepare("SELECT expires FROM admin_sessions WHERE digest=?").bind(id).first();
  if (!row || row.expires <= time) return null;
  if (row.expires > time + lifetime - day) return {};
  const renewed = await env.DB.prepare("UPDATE admin_sessions SET expires=? WHERE digest=? AND expires>? RETURNING expires")
    .bind(time+lifetime,id,time).first();
  return renewed ? {cookie:setCookie(url,token,lifetime)} : null;
}
