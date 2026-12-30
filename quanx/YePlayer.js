/*
 * 煮面音声 · 原片采集推送器（Quantumult X 脚本 v8 极简云端版）
 *
 * 职责：只做一件事 —— 在你打开「煮面音声」App 的合集时，自动拉全该合集列表并推送到你的阿里云云端后台。
 * 管理后台（分组、排序、发布、原片转换、静态订阅）全部运行在 https://sub.102444.best/ 上：
 *   - 本脚本不再拦截任何本地网页域名，完全不使用本地虚拟域名页面。
 *   - 推送地址：https://sub.102444.best/api/collect
 *   - 推送密钥：自动从你手机 $prefs 已存的 GitHub Token 读取私有仓库备份中的 staticPushKey（不在公开代码硬编码任何密钥）；
 *              也支持在后台或手动设置 $prefs['ye.static.push.key.v1']。
 */

const PUSH_API = 'http://8.148.76.137/api/collect';
const AUTH_KEY = 'ye.auth.v1';
const STATIC_PUSH_KEY = 'ye.static.push.key.v1';
const GH_TOKEN_KEY = 'ye.gh.token.v1';
const NOTICE_TS_KEY = 'ye.circle.notifyts.v1';
const ADMIN_URL = 'https://sub.102444.best/';

function getRawPref(key, fallback) {
  try {
    const v = $prefs.valueForKey(key);
    return (v === undefined || v === null) ? (fallback || '') : String(v);
  } catch (e) { return fallback || ''; }
}
function setRawPref(key, val) {
  try { return $prefs.setValueForKey(String(val || ''), key); } catch (e) { return false; }
}
function getPref(key, fallback) {
  try {
    const v = $prefs.valueForKey(key);
    if (v === undefined || v === null || v === '') return fallback;
    return JSON.parse(v);
  } catch (e) { return fallback; }
}
function setPref(key, value) {
  try { return $prefs.setValueForKey(JSON.stringify(value), key); } catch (e) { return false; }
}

function getHeader(headers, name) {
  if (!headers) return '';
  const t = name.toLowerCase();
  for (const k in headers) { if (String(k).toLowerCase() === t) return String(headers[k]); }
  return '';
}

function cleanH(h) {
  const out = {};
  h = h || {};
  for (const k in h) {
    const lk = k.toLowerCase();
    if (lk === 'content-length' || lk === 'host' || lk === 'connection' || lk === 'accept-encoding') continue;
    if (h[k] !== undefined && h[k] !== null && h[k] !== '') out[k] = String(h[k]);
  }
  return out;
}

function fetchJSON(url, method, headers, bodyObj) {
  return new Promise(resolve => {
    const h = Object.assign({ 'Content-Type': 'application/json' }, cleanH(headers));
    $task.fetch({ url, method: method || 'GET', headers: h, body: bodyObj !== undefined ? JSON.stringify(bodyObj) : undefined, opts: { redirection: true, 'auto-cookie': false } }).then(
      res => {
        try { resolve({ ok: true, status: res.statusCode, json: JSON.parse(res.body || '{}') }); }
        catch (e) { resolve({ ok: true, status: res.statusCode, json: null }); }
      },
      err => resolve({ ok: false, status: 0, error: String(err) })
    );
  });
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function utf8ToBase64(str) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const c2 = str.charCodeAt(i + 1);
      const cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
      bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      i++;
    } else bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += chars[b0 >> 2] + chars[((b0 & 3) << 4) | (b1 >> 4)] + (i + 1 < bytes.length ? chars[((b1 & 15) << 2) | (b2 >> 6)] : '=') + (i + 2 < bytes.length ? chars[b2 & 63] : '=');
  }
  return out;
}

function base64ToUtf8(b64) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = String(b64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
  const bytes = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = chars.indexOf(clean[i]), c1 = chars.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === '=' ? 0 : chars.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === '=' ? 0 : chars.indexOf(clean[i + 3]);
    if (c0 < 0 || c1 < 0) break;
    bytes.push(((c0 << 2) | (c1 >> 4)) & 0xff);
    if (clean[i + 2] !== '=' && c2 >= 0) bytes.push((((c1 & 15) << 4) | (c2 >> 2)) & 0xff);
    if (clean[i + 3] !== '=' && c3 >= 0) bytes.push((((c2 & 3) << 6) | c3) & 0xff);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b < 0x80) out += String.fromCharCode(b);
    else if (b < 0xe0 && i + 1 < bytes.length) { out += String.fromCharCode(((b & 31) << 6) | (bytes[i + 1] & 63)); i += 1; }
    else if (b < 0xf0 && i + 2 < bytes.length) { out += String.fromCharCode(((b & 15) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63)); i += 2; }
    else if (i + 3 < bytes.length) {
      const cp = (((b & 7) << 18) | ((bytes[i + 1] & 63) << 12) | ((bytes[i + 2] & 63) << 6) | (bytes[i + 3] & 63)) - 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023));
      i += 3;
    }
  }
  return out;
}

async function ensurePushKey() {
  let k = getRawPref(STATIC_PUSH_KEY, '');
  if (k) return k;
  const ghToken = getRawPref(GH_TOKEN_KEY, '');
  if (!ghToken) return '';
  const r = await fetchJSON('https://api.github.com/repos/River-1024/loon-quanx/contents/data/subscription.json?ref=main', 'GET', {
    'Authorization': 'token ' + ghToken,
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'QuanX-YeCollector'
  });
  if (r.ok && r.json && r.json.content) {
    try {
      const data = JSON.parse(base64ToUtf8(r.json.content));
      if (data.staticPushKey) {
        setRawPref(STATIC_PUSH_KEY, data.staticPushKey);
        return data.staticPushKey;
      }
    } catch (e) {}
  }
  return '';
}

async function pullAllPages(circleUid, meta, baseHeaders) {
  const pageSize = 100;
  let merged = [];
  const seen = {};
  const hdrs = Object.assign({}, baseHeaders || {}, { 'Content-Type': 'application/json', 'User-Agent': 'Dart/3.6 (dart:io)', 'x-ye-player-internal': '1' });
  const fetchPage = (p) => {
    const body = { circleUid: String(circleUid), pageNum: p, pageSize: pageSize, userId: meta.userId || '', orderByCreateTime: Number(meta.orderByCreateTime || 0) };
    if (meta.circleUserId) body.circleUserId = meta.circleUserId;
    return fetchJSON('https://gdoy.top/api/v2/circle/circleArticle/queryUserArticleListPageV2', 'POST', hdrs, body);
  };
  const first = await fetchPage(1);
  const d = (first && first.json && first.json.data) ? first.json.data : {};
  const arr = Array.isArray(d.dataList) ? d.dataList : [];
  const total = Number(d.total || arr.length || meta.total || 0);
  arr.forEach(it => { if (it && it.uid && !seen[it.uid]) { seen[it.uid] = true; merged.push(it); } });
  const pages = Math.min(6, Math.max(1, Math.ceil(total / pageSize)));
  for (let p = 2; p <= pages; p++) {
    await sleep(120);
    const r = await fetchPage(p);
    const a2 = (r.json && r.json.data && Array.isArray(r.json.data.dataList)) ? r.json.data.dataList : [];
    a2.forEach(it => { if (it && it.uid && !seen[it.uid]) { seen[it.uid] = true; merged.push(it); } });
  }
  return merged;
}

async function handleCircleList(doneOnce) {
  let finished = false;
  const finish = (obj) => { if (!finished) { finished = true; doneOnce(obj || {}); } };
  setTimeout(() => finish({}), 8500);

  try {
    if (getHeader($request.headers, 'x-ye-player-internal') === '1') { finish({}); return; }
    const rawBody = ($response && $response.body) ? $response.body : '';
    let json = null;
    try { json = JSON.parse(rawBody); } catch (e) {}
    const data = json && json.data ? json.data : null;
    const list = data && Array.isArray(data.dataList) ? data.dataList : null;
    if (!list || !list.length) { finish({}); return; }

    let reqBody = {};
    try { reqBody = $request.body ? JSON.parse($request.body) : {}; } catch (e) {}
    const circleUid = String(reqBody.circleUid || list[0].circleUid || '');
    if (!circleUid || Number(reqBody.pageNum || 1) > 1) { finish({}); return; }

    const noticeTs = getPref(NOTICE_TS_KEY, {});
    const now = Date.now();
    // 仅防止 8 秒内同一请求重入（App 一次进入只触发一次第 1 页请求；手动再进合集间隔 >8 秒必定重新同步）
    if ((now - Number(noticeTs[circleUid] || 0)) < 8 * 1000) { finish({}); return; }
    noticeTs[circleUid] = now;
    setPref(NOTICE_TS_KEY, noticeTs);

    const auth = getHeader($request.headers, 'authorization');
    if (auth) setRawPref(AUTH_KEY, auth);
    const baseHeaders = {
      'authorization': auth,
      'client-type': getHeader($request.headers, 'client-type') || '3',
      'client-version': getHeader($request.headers, 'client-version') || '1.5.0630',
      'client-code': getHeader($request.headers, 'client-code') || '104'
    };

    const circleUserId = String(reqBody.circleUserId || list[0].createUserId || '');
    const userId = String(reqBody.userId || '');

    $notify('煮面音声 · 正在同步合集', 'ID ' + circleUid + '（共 ' + (data.total || list.length) + ' 条）', '正在拉取并上传到云端后台…', { 'open-url': ADMIN_URL });

    // Pull full list & circle info in parallel
    const listP = (list.length >= Number(data.total || list.length))
      ? Promise.resolve(list)
      : pullAllPages(circleUid, { total: data.total, circleUserId, userId }, baseHeaders);
    const infoP = fetchJSON('https://gdoy.top/api/v2/circle/circle/getCircleIntroduceByCircleUidV22?uid=' + encodeURIComponent(circleUid), 'GET', baseHeaders);
    const pushKeyP = ensurePushKey();

    const results = await Promise.all([listP, infoP, pushKeyP]);
    const merged = (results[0] && results[0].length) ? results[0] : list;
    const infoData = Object.assign({ circleName: '', privilegeUid: list[0].privilegeUid || '' }, (results[1] && results[1].json && results[1].json.data) ? results[1].json.data : {});
    const pushKey = results[2];

    if (!pushKey) {
      finish({});
      $notify('煮面音声采集器 · 未配置推送密钥', '', '点这里打开云端后台 https://sub.102444.best/', { 'open-url': ADMIN_URL });
      return;
    }

    // 裸 IP HTTP 推送通常 0.1～0.3 秒即可完成；若超 4 秒未返回也立即给出提示不静默
    const pushTimeoutP = new Promise(resolve => setTimeout(() => resolve({ ok: false, timeout: true, error: '推送超过4秒未响应' }), 4000));
    const pushRealP = fetchJSON(PUSH_API, 'POST', { 'X-Ye-Key': pushKey, 'x-ye-player-internal': '1' }, {
      auth: auth || '',
      circleUid: circleUid,
      circleUserId: circleUserId,
      info: infoData,
      items: merged
    });
    const pushRes = await Promise.race([pushRealP, pushTimeoutP]);

    // Push asynchronously or return promptly without holding App UI (finish immediately; server does orig conversion)
    finish({});
    const ok = pushRes.ok && pushRes.json && pushRes.json.ok;
    const name = infoData.circleName || ('合集 ' + circleUid);
    if (ok) {
      const shortInfo = infoData.privilegeUid ? ('短ID ' + infoData.privilegeUid + ' · ') : '';
      $notify('煮面音声 · 已同步到云端后台', shortInfo + name + '（' + merged.length + ' 条已推送）', '点这里打开云端管理后台分组 / 刷新订阅', { 'open-url': ADMIN_URL });
    } else {
      $notify('煮面音声 · 推送到云端失败', name + '：' + ((pushRes.json && pushRes.json.error) || pushRes.error || ('HTTP ' + pushRes.status)), '点这里检查云端后台网络', { 'open-url': ADMIN_URL });
    }
  } catch (e) {
    finish({});
  } finally {
    finish({});
  }
}

(async function main() {
  const reqUrl = ($request && $request.url) || '';
  // 自检探针：收到自定义请求头 x-ye-probe 时返回明确标记响应，用于验证规则与 MITM 是否生效（无任何副作用）
  if (getHeader($request.headers, 'x-ye-probe') === 'ping') {
    $done({
      status: 'HTTP/1.1 200 OK',
      headers: { 'Content-Type': 'application/json', 'X-Ye-Script-Hit': 'v8-collector-alive' },
      body: JSON.stringify({ hit: true, version: 'v8-collector', hasPushKey: !!getRawPref(STATIC_PUSH_KEY, ''), hasGhToken: !!getRawPref(GH_TOKEN_KEY, ''), hasAuth: !!getRawPref(AUTH_KEY, ''), ts: Date.now() })
    });
    return;
  }
  if (!$request || reqUrl.indexOf('/circleArticle/queryUserArticleListPageV2') === -1) {
    $done({});
    return;
  }
  let called = false;
  await handleCircleList((obj) => { if (!called) { called = true; $done(obj || {}); } });
})();
