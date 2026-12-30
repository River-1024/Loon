/*
 * 煮面音声 · 合集订阅管理后台 & SenPlayer 选集（Quantumult X）
 *
 * 核心机制：
 * 1. 在「煮面音声」App 里进入任意合集，自动拉全该合集所有分页，存入圈叉本地缓存并弹通知。
 * 2. 本机管理后台 http://ye.github.io/ ：勾选要同步的合集、改分组名、调顺序、选视频或音频。
 *    点「更新到订阅」后，写入独立的「已发布订阅」存储；可一键同步到 GitHub 私有仓库（River-1024/loon-quanx）备份。
 * 3. 固定订阅地址（SenPlayer 里只需填一次）：
 *    http://ye.github.io/sub.m3u
 *    SenPlayer IPTV 订阅每次读取此地址时，圈叉按「已发布订阅」实时生成带 group-title 分组的 M3U 列表。
 */

const CACHE_KEY = 'ye.circle.cache.v1';
const SUB_KEY = 'ye.sub.published.v1';
const LAST_KEY = 'ye.circle.last.v1';
const NOTICE_TS_KEY = 'ye.circle.notifyts.v1';
const AUTH_KEY = 'ye.auth.v1';
const GH_TOKEN_KEY = 'ye.gh.token.v1';

const GH_REPO = 'River-1024/loon-quanx';
const GH_DATA_PATH = 'data/subscription.json';
const PAGE_BASE = 'http://ye.github.io';
const API_LIST = 'https://gdoy.top/api/v2/circle/circleArticle/queryUserArticleListPageV2';
const API_INFO = 'https://gdoy.top/api/v2/circle/circle/getCircleIntroduceByCircleUidV22?uid=';

/* ---------------- 基础工具 ---------------- */
function getPref(key, fallback) {
  try {
    const v = $prefs.valueForKey(key);
    if (v === undefined || v === null || v === '') return fallback;
    return JSON.parse(v);
  } catch (e) {
    return fallback;
  }
}

function setPref(key, value) {
  try { return $prefs.setValueForKey(JSON.stringify(value), key); } catch (e) { return false; }
}

function getRawPref(key, fallback) {
  try {
    const v = $prefs.valueForKey(key);
    return (v === undefined || v === null) ? (fallback || '') : String(v);
  } catch (e) { return fallback || ''; }
}

function setRawPref(key, val) {
  try { return $prefs.setValueForKey(String(val || ''), key); } catch (e) { return false; }
}

function delPref(key) {
  try { $prefs.removeValueForKey(key); } catch (e) {}
}

function cleanUrl(u) {
  if (!u || typeof u !== 'string') return '';
  return u.split('?')[0];
}

function cleanTitle(s) {
  if (!s) return '未命名';
  return String(s).replace(/\s+/g, ' ').trim().slice(0, 120) || '未命名';
}

function safeThumbUrl(rawPic) {
  const base = cleanUrl(rawPic);
  if (!base) return '';
  // 必须带 imageMogr2 参数：规避 .file 后缀被当作 application/octet-stream 无法显示的问题
  return base + '?imageMogr2/thumbnail/300x/quality/78';
}

function getHeader(headers, name) {
  if (!headers) return '';
  const target = name.toLowerCase();
  for (const k in headers) {
    if (String(k).toLowerCase() === target) return String(headers[k]);
  }
  return '';
}

function extractItems(list) {
  const out = [];
  (list || []).forEach(it => {
    if (!it || !it.uid) return;
    let ml = it.mediaListV2 || [];
    if ((!ml || !ml.length) && it.mediaUrl) {
      try { ml = JSON.parse(it.mediaUrl) || []; } catch (e) { ml = []; }
    }
    const m = ml && ml.length ? ml[0] : {};
    const v = cleanUrl(m.videoUrl || m.transcodeVideoUrl || '');
    const a = cleanUrl(m.audioUrl || '');
    let dur = Number(m.videoDuration || m.audioDuration || m.transcodeVideoDuration || it.videoTimeLength || 0);
    if (!isFinite(dur) || dur < 0) dur = 0;
    out.push({
      uid: String(it.uid),
      t: cleanTitle(it.postTitle || it.content || '未命名'),
      d: Math.round(dur),
      v: v,
      a: a,
      pic: String(it.thumbnail || '').split('?')[0] || String(it.cover || '').split('?')[0] || '',
      cover: String(it.cover || '').split('?')[0] || '',
      top: Number(it.isTop || 0) === 1,
      time: String(it.createTime || '').slice(0, 16)
    });
  });
  return out;
}

function sortRawList(list) {
  return (list || []).slice().sort((a, b) => {
    const ta = Number(a.isTop || 0), tb = Number(b.isTop || 0);
    if (ta !== tb) return tb - ta;
    return String(b.createTime || '').localeCompare(String(a.createTime || ''));
  });
}

/* 纯 JS UTF-8 安全 Base64 编解码（兼容 GitHub 中文内容，不依赖 btoa 编码中文） */
function utf8ToBase64(str) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) {
      bytes.push(c);
    } else if (c < 0x800) {
      bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const c2 = str.charCodeAt(i + 1);
      if (c2 >= 0xdc00 && c2 <= 0xdfff) {
        const cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
        i++;
      } else {
        bytes.push(0xef, 0xbf, 0xbd);
      }
    } else {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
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

function fetchText(url, method, headers, bodyStr) {
  return new Promise((resolve) => {
    const cleanH = {};
    headers = headers || {};
    for (const k in headers) {
      const lk = k.toLowerCase();
      if (lk === 'content-length' || lk === 'host' || lk === 'connection' || lk === 'accept-encoding') continue;
      if (headers[k] !== undefined && headers[k] !== null && headers[k] !== '') cleanH[k] = String(headers[k]);
    }
    const req = { url: url, method: method || 'GET', headers: cleanH, opts: { redirection: true, 'auto-cookie': false } };
    if (bodyStr !== undefined) req.body = bodyStr;
    $task.fetch(req).then(
      res => resolve({ ok: true, status: res.statusCode, body: res.body || '' }),
      err => resolve({ ok: false, status: 0, error: (err && err.error) ? String(err.error) : String(err) })
    );
  });
}

function fetchJSON(url, method, headers, bodyObj) {
  const h = Object.assign({ 'Content-Type': 'application/json' }, headers || {});
  return fetchText(url, method, h, bodyObj !== undefined ? JSON.stringify(bodyObj) : undefined).then(r => {
    if (!r.ok) return { code: -1, message: r.error || '网络请求失败' };
    try { return JSON.parse(r.body); } catch (e) { return { code: -2, message: '解析失败: ' + r.body.slice(0, 80) }; }
  });
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function jsonResponse(obj) {
  return {
    status: 'HTTP/1.1 200 OK',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': '*',
      'Cache-Control': 'no-store',
      'Connection': 'close'
    },
    body: JSON.stringify(obj)
  };
}

/* ---------------- GitHub 私有仓库备份/恢复 ---------------- */
function ghHeaders(token) {
  return {
    'Authorization': 'token ' + token,
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'QuanX-YePlayer'
  };
}

function ghPushBackup(payloadStr) {
  const token = getRawPref(GH_TOKEN_KEY, '');
  if (!token) return Promise.resolve({ ok: false, error: '尚未保存 GitHub Token（下方填入一次即可长期保存）' });
  const base = 'https://api.github.com/repos/' + GH_REPO + '/contents/' + GH_DATA_PATH;
  return fetchJSON(base + '?ref=main', 'GET', ghHeaders(token)).then(info => {
    let sha = undefined;
    if (info && info.sha) sha = info.sha;
    else if (info && info.message && String(info.message).indexOf('Not Found') === -1) {
      // 非 Not Found 的报错（如 Bad credentials）直接报出
      return { ok: false, error: 'GitHub 鉴权/接口错误：' + info.message };
    }
    const body = { message: 'sync sub data from QuanX ' + new Date().toISOString(), content: utf8ToBase64(payloadStr), branch: 'main' };
    if (sha) body.sha = sha;
    return fetchJSON(base, 'PUT', ghHeaders(token), body).then(res => {
      if (res && res.content && res.commit) return { ok: true, commit: res.commit.sha.slice(0, 7) };
      return { ok: false, error: (res && (res.message || res.error)) ? String(res.message || res.error) : JSON.stringify(res).slice(0, 120) };
    });
  });
}

function ghPullBackup() {
  const token = getRawPref(GH_TOKEN_KEY, '');
  if (!token) return Promise.resolve({ ok: false, error: '尚未保存 GitHub Token' });
  const base = 'https://api.github.com/repos/' + GH_REPO + '/contents/' + GH_DATA_PATH + '?ref=main';
  return fetchJSON(base, 'GET', ghHeaders(token)).then(info => {
    if (!info || !info.content) {
      return { ok: false, error: (info && info.message) ? ('GitHub 返回：' + info.message + '（若 404 说明还没推送过备份）') : 'GitHub 读取失败' };
    }
    try {
      const txt = base64ToUtf8(info.content);
      const data = JSON.parse(txt);
      const pubObj = data && data.published && Array.isArray(data.published.groups) ? data.published
        : (data && Array.isArray(data.groups) ? { updatedAt: Date.now(), groups: data.groups } : null);
      if (pubObj) {
        setPref(SUB_KEY, pubObj);
        if (data.cache && typeof data.cache === 'object') setPref(CACHE_KEY, data.cache);
        return { ok: true, groupCount: pubObj.groups.length, cacheCount: data.cache ? Object.keys(data.cache).length : 0 };
      }
      return { ok: false, error: '备份文件格式无法识别' };
    } catch (e) {
      return { ok: false, error: '解析备份失败：' + e };
    }
  });
}

/* ---------------- 拉取合集全量 ---------------- */
function pullAllPages(circleUid, meta, baseHeaders) {
  const pageSize = 100;
  const circleUserId = meta.circleUserId || '';
  const userId = meta.userId || '';
  let merged = [];
  const seen = {};
  const hdrs = Object.assign({}, baseHeaders || {}, { 'Content-Type': 'application/json', 'User-Agent': 'Dart/3.6 (dart:io)', 'x-ye-player-internal': '1' });
  const fetchPage = (p) => fetchJSON(API_LIST, 'POST', hdrs, {
    circleUid: String(circleUid), circleUserId: circleUserId, pageNum: p, pageSize: pageSize, userId: userId, orderByCreateTime: Number(meta.orderByCreateTime || 0)
  });

  return fetchPage(1).then(first => {
    const d = (first && first.data) ? first.data : {};
    const arr = Array.isArray(d.dataList) ? d.dataList : [];
    const total = Number(d.total || arr.length || meta.total || 0);
    arr.forEach(it => { if (it && it.uid && !seen[it.uid]) { seen[it.uid] = true; merged.push(it); } });
    const pages = Math.min(6, Math.max(1, Math.ceil(total / pageSize)));
    let chain = Promise.resolve();
    for (let p = 2; p <= pages; p++) {
      chain = chain.then(() => sleep(150)).then(() => fetchPage(p)).then(res => {
        const a2 = res && res.data && Array.isArray(res.data.dataList) ? res.data.dataList : [];
        a2.forEach(it => { if (it && it.uid && !seen[it.uid]) { seen[it.uid] = true; merged.push(it); } });
      });
    }
    return chain.then(() => merged);
  });
}

function saveCircleCache(circleUid, circleName, isBuy, head, remark, circleUserId, userId, rawItems) {
  const cache = getPref(CACHE_KEY, {});
  const sorted = sortRawList(rawItems);
  cache[circleUid] = {
    name: circleName || '未命名合集',
    isBuy: isBuy,
    head: cleanUrl(head) || cleanUrl(sorted[0] && (sorted[0].thumbnail || sorted[0].cover)) || '',
    remark: remark || '',
    circleUserId: String(circleUserId || ''),
    userId: String(userId || ''),
    updatedAt: Date.now(),
    items: extractItems(sorted)
  };
  const keys = Object.keys(cache).sort((a, b) => (cache[b].updatedAt || 0) - (cache[a].updatedAt || 0));
  while (keys.length > 30) { delete cache[keys.pop()]; }
  setPref(CACHE_KEY, cache);
  setPref(LAST_KEY, circleUid);
  return cache[circleUid].items;
}

async function handleCircleList(doneOnce) {
  const finish = (obj) => doneOnce(obj || {});
  setTimeout(() => finish({}), 9000);
  try {
    if (getHeader($request.headers, 'x-ye-player-internal') === '1') { finish({}); return; }

    const rawBody = ($response && $response.body) ? $response.body : '';
    let json = null;
    try { json = JSON.parse(rawBody); } catch (e) {
      const s = rawBody.indexOf('{'), eIdx = rawBody.lastIndexOf('}');
      if (s !== -1 && eIdx > s) { try { json = JSON.parse(rawBody.slice(s, eIdx + 1)); } catch (e2) {} }
    }
    const data = json && json.data ? json.data : null;
    const list = data && Array.isArray(data.dataList) ? data.dataList : null;
    if (!list || !list.length) { finish({}); return; }

    let reqBody = {};
    try { reqBody = $request.body ? JSON.parse($request.body) : {}; } catch (e) {}
    const circleUid = String(reqBody.circleUid || list[0].circleUid || '');
    if (!circleUid || Number(reqBody.pageNum || 1) > 1) { finish({}); return; }

    const noticeTs = getPref(NOTICE_TS_KEY, {});
    const now = Date.now();
    if ((now - Number(noticeTs[circleUid] || 0)) < 60 * 1000) { finish({}); return; }
    noticeTs[circleUid] = now;
    const tsKeys = Object.keys(noticeTs).sort((a, b) => (noticeTs[b] || 0) - (noticeTs[a] || 0));
    while (tsKeys.length > 30) { delete noticeTs[tsKeys.pop()]; }
    setPref(NOTICE_TS_KEY, noticeTs);

    const auth = getHeader($request.headers, 'authorization');
    if (auth) setRawPref(AUTH_KEY, auth);

    const prev = getPref(CACHE_KEY, {})[circleUid] || {};
    const circleUserId = String(reqBody.circleUserId || prev.circleUserId || list[0].createUserId || '');
    const userId = String(reqBody.userId || prev.userId || '');
    const baseHeaders = {
      'authorization': auth,
      'client-type': getHeader($request.headers, 'client-type') || '3',
      'client-version': getHeader($request.headers, 'client-version') || '',
      'client-code': getHeader($request.headers, 'client-code') || ''
    };

    const infoPromise = fetchJSON(API_INFO + encodeURIComponent(circleUid), 'GET', baseHeaders);
    const listPromise = list.length >= Number(data.total || list.length)
      ? Promise.resolve(list)
      : pullAllPages(circleUid, { total: data.total, circleUserId: circleUserId, userId: userId, orderByCreateTime: reqBody.orderByCreateTime || 0 }, baseHeaders);

    const results = await Promise.all([infoPromise, listPromise]);
    const info = results[0];
    let merged = results[1] && results[1].length ? results[1] : list;

    let circleName = prev.name || (list[0].nickName ? list[0].nickName + ' 的合集' : '未命名合集');
    let isBuy = prev.isBuy !== undefined ? prev.isBuy : null;
    let head = prev.head || '';
    let remark = prev.remark || '';
    if (info && info.code === 200 && info.data) {
      circleName = info.data.circleName || circleName;
      if (info.data.isBuy !== undefined) isBuy = info.data.isBuy;
      head = info.data.circleHead || head;
      remark = info.data.remark || remark;
    }

    const items = saveCircleCache(circleUid, circleName, isBuy, head, remark, circleUserId, userId, merged);
    const lockTag = isBuy === 0 ? ' · 未解锁已可播' : '';
    const opt = { 'open-url': PAGE_BASE + '/?c=' + encodeURIComponent(circleUid) };
    if (head) opt['media-url'] = safeThumbUrl(head);
    $notify('煮面音声 · ' + circleName, '共 ' + items.length + ' 集已抓取' + lockTag, '点这里打开订阅管理后台 / 选集播放', opt);
  } catch (e) {
    console.log('[YePlayer] list error: ' + e);
  } finally {
    finish({});
  }
}

/* ---------------- 后台页面渲染 ---------------- */
function parseQueryString(qs) {
  const obj = {};
  try {
    if (!qs) return obj;
    qs.split('&').forEach(pair => {
      if (!pair) return;
      const eq = pair.indexOf('=');
      const k = decodeURIComponent(eq === -1 ? pair : pair.slice(0, eq));
      const v = eq === -1 ? '' : decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, ' '));
      obj[k] = v;
    });
  } catch (e) {}
  return obj;
}

function htmlResponse(html) {
  return {
    status: 'HTTP/1.1 200 OK',
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, must-revalidate', 'Connection': 'close' },
    body: html
  };
}

async function handlePageRefresh(qObj) {
  const cache = getPref(CACHE_KEY, {});
  const uid = String(qObj.c || '');
  const prev = cache[uid];
  const auth = getRawPref(AUTH_KEY, '');
  if (prev && auth) {
    const baseHeaders = { 'authorization': auth, 'client-type': '3', 'User-Agent': 'Dart/3.6 (dart:io)' };
    const merged = await pullAllPages(uid, { circleUserId: prev.circleUserId, userId: prev.userId, orderByCreateTime: 0 }, baseHeaders);
    if (merged && merged.length) {
      saveCircleCache(uid, prev.name, prev.isBuy, prev.head, prev.remark, prev.circleUserId, prev.userId, merged);
    }
  }
}

function renderAdminPage(qObj) {
  const cache = getPref(CACHE_KEY, {});
  const published = getPref(SUB_KEY, { updatedAt: 0, groups: [] });
  const hasToken = !!getRawPref(GH_TOKEN_KEY, '');
  const lastUid = getPref(LAST_KEY, '');

  // 组装候选列表：已发布的在前，其余按抓取时间新→旧
  const cacheList = [];
  const pubMap = {};
  (published.groups || []).forEach((g, idx) => {
    pubMap[g.uid] = { groupName: g.groupName, type: g.type, order: g.order, pubIdx: idx };
  });

  Object.keys(cache).forEach(uid => {
    const c = cache[uid];
    const pm = pubMap[uid];
    cacheList.push({
      uid: uid,
      name: c.name || uid,
      head: c.head || (c.items[0] && (c.items[0].pic || c.items[0].cover)) || '',
      remark: c.remark || '',
      count: (c.items || []).length,
      isBuy: c.isBuy,
      updatedAt: c.updatedAt || 0,
      inSub: pm !== undefined,
      groupName: pm !== undefined ? pm.groupName : (c.name || uid),
      type: pm !== undefined ? pm.type : 'video',
      order: pm !== undefined ? pm.order : 'asc',
      pubIdx: pm !== undefined ? pm.pubIdx : 9999
    });
  });
  cacheList.sort((a, b) => {
    if (a.inSub !== b.inSub) return a.inSub ? -1 : 1;
    if (a.inSub && b.inSub) return a.pubIdx - b.pubIdx;
    return b.updatedAt - a.updatedAt;
  });

  // 选集单集数据（点某集直接播放时用的明细）
  const itemsMap = {};
  Object.keys(cache).forEach(uid => {
    itemsMap[uid] = (cache[uid].items || []).map((it, idx) => ({
      n: idx + 1, t: it.t, d: it.d, v: it.v, a: it.a, top: !!it.top,
      p: (it.pic || it.cover || '').split('?')[0]
    }));
  });

  const jsonStr = JSON.stringify({ list: cacheList, itemsMap: itemsMap }).replace(/</g, '\\u003c');
  const metaJson = JSON.stringify({
    publishedTime: published.updatedAt || 0,
    publishedGroups: (published.groups || []).length,
    publishedItems: (published.groups || []).reduce((acc, g) => acc + ((g.items || []).length), 0),
    hasToken: hasToken,
    ghRepo: GH_REPO,
    lastUid: lastUid,
    lastPlayedUrl: qObj.lastPlayedUrl || '',
    position: Number(qObj.position || 0) || 0,
    focusUid: qObj.c || ''
  });

  return htmlResponse(buildAdminHtml(jsonStr, metaJson));
}

/* ---------------- 已发布订阅快照与 M3U 生成 ---------------- */
// subState 结构：{ updatedAt, groups: [ { uid, groupName, type:'video'|'audio', order:'asc'|'desc', items:[{t,d,v,a,p}] } ] }
function sortPublishedItems(items, order) {
  const arr = (items || []).slice();
  // 保持置顶项在前；其余按列表序号正反序
  arr.sort((a, b) => {
    if (a.top !== b.top) return a.top ? -1 : 1;
    const na = Number(a.n || 0), nb = Number(b.n || 0);
    return order === 'asc' ? (na - nb) : (nb - na);
  });
  return arr;
}

function buildM3UFromSub(state) {
  const lines = ['#EXTM3U'];
  const groups = (state && Array.isArray(state.groups)) ? state.groups : [];
  groups.forEach(g => {
    const gName = String(g.groupName || '默认分组').replace(/["\r\n]/g, '').slice(0, 40) || '默认分组';
    const items = sortPublishedItems(g.items || [], g.order || 'asc');
    items.forEach(it => {
      const type = g.type || 'video';
      let u = type === 'audio' ? (it.a || it.v || '') : (it.v || '');
      if (!u) return;
      const logo = it.p ? safeThumbUrl(it.p) : '';
      const logoParam = logo ? ' tvg-logo="' + logo + '"' : '';
      const cleanT = String(it.t || '未命名').replace(/"/g, "'").replace(/\s+/g, ' ').slice(0, 120);
      lines.push('#EXTINF:-1' + logoParam + ' group-title="' + gName + '",' + cleanT);
      lines.push(u);
    });
  });
  return lines.join('\n') + '\n';
}

function renderSubM3U() {
  const state = getPref(SUB_KEY, { updatedAt: 0, groups: [] });
  $done({
    status: 'HTTP/1.1 200 OK',
    headers: {
      'Content-Type': 'audio/x-mpegurl; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Pragma': 'no-cache',
      'Connection': 'close'
    },
    body: buildM3UFromSub(state)
  });
}

/* 保存草稿到已发布订阅（供 SenPlayer sub.m3u 读取），返回 Promise 结果 */
function handlePublishSub(reqBodyStr) {
  try {
    const body = JSON.parse(reqBodyStr || '{}');
    const draftGroups = Array.isArray(body.groups) ? body.groups : [];
    const cache = getPref(CACHE_KEY, {});
    const outGroups = [];
    let totalItems = 0;

    draftGroups.forEach(dg => {
      const pack = cache[String(dg.uid || '')];
      if (!pack || !Array.isArray(pack.items)) return;
      const mapped = pack.items.map((it, idx) => ({
        n: idx + 1,
        top: !!it.top,
        t: it.t,
        d: it.d,
        v: it.v,
        a: it.a,
        p: (it.pic || it.cover || '').split('?')[0]
      }));
      totalItems += mapped.length;
      outGroups.push({
        uid: String(dg.uid),
        groupName: String(dg.name || pack.name || '未命名分组').slice(0, 40),
        type: dg.type === 'audio' ? 'audio' : 'video',
        order: dg.order === 'desc' ? 'desc' : 'asc',
        items: mapped
      });
    });

    const prev = getPref(SUB_KEY, null);
    const published = { updatedAt: Date.now(), groups: outGroups };
    setPref(SUB_KEY, published);

    const finishLocal = { ok: true, groupCount: outGroups.length, itemCount: totalItems, time: published.updatedAt, prevTime: prev ? prev.updatedAt : 0 };

    if (body.autoSyncGitHub) {
      return ghPushBackup(buildBackupJson()).then(gh => {
        finishLocal.gh = gh;
        return finishLocal;
      }).catch(e => {
        finishLocal.gh = { ok: false, error: String(e) };
        return finishLocal;
      });
    }
    return Promise.resolve(finishLocal);
  } catch (e) {
    return Promise.resolve({ ok: false, error: String(e) });
  }
}

function buildBackupJson() {
  return JSON.stringify({
    version: 2,
    syncedAt: Date.now(),
    published: getPref(SUB_KEY, { updatedAt: 0, groups: [] }),
    cache: getPref(CACHE_KEY, {})
  }, null, 2);
}

function buildAdminHtml(jsonStr, metaJson) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#F2F2F7">
<title>订阅管理后台 · SenPlayer</title>
<style>
:root{--bg:#F2F2F7;--card:#fff;--text:#1C1C1E;--sub:#6C6C70;--accent:#007AFF;--green:#34C759;--red:#FF3B30;--orange:#FF9500}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;padding-bottom:calc(108px + env(safe-area-inset-bottom))}
.wrap{max-width:36rem;margin:0 auto;padding:0 14px}
.top{padding:calc(16px + env(safe-area-inset-top)) 16px 10px;max-width:38rem;margin:0 auto}
.top h1{margin:0;font-size:25px;font-weight:700;letter-spacing:-.4px}
.top p{margin:4px 0 0;color:var(--sub);font-size:12px}
.card{background:var(--card);border-radius:16px;padding:13px;margin-bottom:12px;box-shadow:0 1px 3px rgba(0,0,0,.04)}
.seg{display:flex;background:rgba(118,118,128,.12);border-radius:10px;padding:2px;margin-bottom:12px}
.seg button{flex:1;border:0;background:transparent;padding:8px 0;font-size:13.5px;font-weight:600;border-radius:8px;color:var(--sub);cursor:pointer}
.seg button.on{background:#fff;color:var(--text);box-shadow:0 1px 3px rgba(0,0,0,.1)}
.sub-addr{font-size:12px;background:rgba(0,122,255,.07);color:var(--accent);border-radius:10px;padding:10px 11px;font-family:ui-monospace,Menlo,monospace;word-break:break-all;line-height:1.45}
.btn-row{display:flex;gap:8px;margin-top:9px}
.btn{height:36px;padding:0 12px;border-radius:10px;border:0;font-size:13px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-decoration:none}
.btn.blue{background:var(--accent);color:#fff}
.btn.soft{background:rgba(0,122,255,.1);color:var(--accent)}
.btn.gray{background:rgba(118,118,128,.12);color:var(--text)}
.btn.danger{background:rgba(255,59,48,.1);color:#D70015}
.btn.grow{flex:1}
.stat-pill{display:inline-block;font-size:11.5px;padding:3px 8px;border-radius:6px;background:rgba(52,199,89,.12);color:#248A3D;font-weight:600}
.stat-pill.warn{background:rgba(255,149,0,.14);color:#B25000}
.acard{background:#fff;border-radius:16px;padding:11px;margin-bottom:10px;box-shadow:0 1px 2px rgba(0,0,0,.03);border:1.5px solid transparent}
.acard.in{border-color:rgba(0,122,255,.35);background:#F9FCFF}
.ac-top{display:flex;gap:11px;align-items:flex-start}
.ac-img{width:66px;height:66px;border-radius:11px;object-fit:cover;background:rgba(118,118,128,.12);flex-shrink:0}
.ac-body{flex:1;min-width:0}
.ac-name{font-size:14px;font-weight:700;line-height:1.35}
.ac-meta{font-size:11.5px;color:var(--sub);margin-top:3px}
.ac-controls{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;align-items:center}
.mini{height:28px;border-radius:7px;border:0;padding:0 8px;font-size:11.5px;font-weight:600;cursor:pointer;background:rgba(118,118,128,.1);color:var(--text)}
.mini.on{background:var(--accent);color:#fff}
.name-input{width:100%;height:32px;border-radius:8px;border:1px solid rgba(0,0,0,.08);background:#fff;padding:0 9px;font-size:13px;margin-top:7px;outline:none}
.switch-btn{height:32px;padding:0 11px;border-radius:9px;border:0;font-size:12px;font-weight:700;cursor:pointer}
.switch-btn.off{background:rgba(0,122,255,.12);color:var(--accent)}
.switch-btn.on{background:var(--green);color:#fff}
.order-btns{display:flex;gap:4px}
.order-btns button{width:32px;height:32px;border-radius:8px;border:0;background:rgba(118,118,128,.1);font-size:14px;cursor:pointer;color:var(--text)}
.footer-bar{position:fixed;left:0;right:0;bottom:0;background:rgba(242,242,247,.94);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);padding:10px 14px calc(10px + env(safe-area-inset-bottom));z-index:40;box-shadow:0 -1px 0 rgba(0,0,0,.06)}
.footer-inner{max-width:36rem;margin:0 auto;display:flex;gap:9px;align-items:center}
.big-btn{height:46px;border-radius:13px;border:0;font-size:15px;font-weight:700;cursor:pointer;flex:1}
.search{width:100%;height:36px;border-radius:10px;border:0;background:rgba(118,118,128,.11);padding:0 12px;font-size:14px;margin-bottom:9px;outline:none}
.chips{display:flex;gap:7px;overflow-x:auto;padding:2px 0 10px;scrollbar-width:none}
.chips::-webkit-scrollbar{display:none}
.chip{flex-shrink:0;border:0;background:rgba(118,118,128,.1);border-radius:999px;padding:7px 12px;font-size:12.5px;font-weight:600;cursor:pointer}
.chip.on{background:var(--accent);color:#fff}
.ep{background:#fff;border-radius:13px;padding:10px 11px;margin-bottom:8px}
.ep-t{font-size:13.5px;font-weight:500;line-height:1.38;word-break:break-word}
.ep-s{font-size:11px;color:var(--sub);margin-top:3px}
.ep-b{display:flex;gap:7px;margin-top:8px}
.ep-b .btn{height:32px;font-size:12.5px;flex:1}
.copy-input{width:100%;border:0;background:rgba(118,118,128,.08);border-radius:9px;padding:9px;font-size:12px;user-select:all;-webkit-user-select:all;margin:6px 0;box-sizing:border-box}
.token-input{width:100%;height:36px;border-radius:9px;border:1px solid rgba(0,0,0,.1);padding:0 10px;font-size:13px;margin-top:7px;box-sizing:border-box}
details.card{padding:12px 13px}
details.card summary{font-weight:700;font-size:13.5px;cursor:pointer}
.toast{position:fixed;left:50%;bottom:calc(80px + env(safe-area-inset-bottom));transform:translateX(-50%) translateY(20px);background:rgba(28,28,30,.92);color:#fff;padding:10px 18px;border-radius:999px;font-size:13px;opacity:0;pointer-events:none;transition:.2s;z-index:100;max-width:90vw;white-space:normal;text-align:center;line-height:1.4}
.toast.show{opacity:1;transform:translateX(-50%) translateY(0)}
.help{font-size:12px;color:var(--sub);line-height:1.65}
.help b{color:var(--text)}
</style>
</head>
<body>
<div class="top">
  <h1>订阅管理后台</h1>
  <p>在 SenPlayer 填一次订阅，之后在这里分组管理、一键更新</p>
</div>
<div class="wrap">
  <div class="seg" id="tabSeg">
    <button class="on" data-tab="sub">订阅分组管理</button>
    <button data-tab="play">单集快播</button>
  </div>

  <div id="tabSub"></div>
  <div id="tabPlay" style="display:none"></div>
</div>

<div class="footer-bar" id="footerBar">
  <div class="footer-inner">
    <button class="big-btn" style="background:var(--accent);color:#fff" id="pubBtn">更新到订阅</button>
    <button class="big-btn" style="background:#fff;color:var(--accent);flex:0 0 9.2em" id="pubAndOpenBtn">更新并打开 SenPlayer</button>
  </div>
</div>
<div class="toast" id="toast"></div>

<script>
const INIT = ${jsonStr};
const META = ${metaJson};
const FIXED_SUB_URL = '${PAGE_BASE}/sub.m3u';
let cards = INIT.list.map(x => Object.assign({}, x));
let itemsMap = INIT.itemsMap || {};
let activeTab = 'sub';
let playUid = META.focusUid || (cards[0] && cards[0].uid) || '';
let playType = 'video';
let dirty = false;

function escHtml(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function fmtDur(s){s=Math.round(s||0);const m=Math.floor(s/60),r=s%60;return m+':'+String(r).padStart(2,'0');}
function fmtTime(ts){
  if(!ts) return '尚未发布';
  const d = new Date(ts);
  return (d.getMonth()+1)+'月'+d.getDate()+'日 '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')+':'+String(d.getSeconds()).padStart(2,'0');
}
function toast(msg, longMs){
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(el._t); el._t = setTimeout(()=>el.classList.remove('show'), longMs || 2000);
}
function copyStr(t){
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(t).then(()=>toast('已复制')).catch(()=>fbCopy(t));
  } else fbCopy(t);
}
function fbCopy(t){
  const ta=document.createElement('textarea');ta.value=t;ta.style.position='fixed';ta.style.opacity='0';
  document.body.appendChild(ta);ta.select();
  try{document.execCommand('copy');toast('已复制');}catch(e){toast('请长按地址复制');}
  document.body.removeChild(ta);
}
async function postJSON(path, obj){
  const r = await fetch(path, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(obj||{}) });
  return await r.json();
}

function thumbUrl(u){ return u ? u + '?imageMogr2/thumbnail/200x/quality/75' : ''; }

function renderSub(){
  const subCards = cards.filter(c => c.inSub);
  const totalEp = subCards.reduce((s,c)=>s+c.count,0);
  let html =
    '<div class="card">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
        '<div style="font-weight:700;font-size:14px">固定订阅地址（只需填进 SenPlayer 一次）</div>' +
      '</div>' +
      '<div class="sub-addr">' + FIXED_SUB_URL + '</div>' +
      '<div class="btn-row">' +
        '<button class="btn soft grow" onclick="copyStr(FIXED_SUB_URL)">复制订阅地址</button>' +
        '<button class="btn gray grow" onclick="window.location.href=FIXED_SUB_URL">预览订阅内容</button>' +
      '</div>' +
      '<div style="margin-top:9px;font-size:12px;color:var(--sub)">' +
        '当前已发布：<span class="stat-pill">' + META.publishedGroups + ' 个分组 · ' + META.publishedItems + ' 集</span>' +
        '<div style="margin-top:4px">上次发布时间：' + fmtTime(META.publishedTime) + '</div>' +
      '</div>' +
    '</div>' +
    '<div class="card" style="padding:11px 13px">' +
      '<div class="help" style="margin:0">' +
        '<b>使用提示</b>：把上面的固定地址填进 SenPlayer 的 <b>IPTV 订阅</b>（名称随便填，如「助眠精选」）。<br>' +
        '以后在下面<b>勾选合集、改分组名、调顺序</b>，点最下面蓝色大按钮「<b>更新到订阅</b>」即可。回 SenPlayer 在订阅页下拉刷新（或重进）就会按新分组显示。' +
      '</div>' +
    '</div>' +
    '<div style="display:flex;justify-content:space-between;align-items:center;margin:6px 2px 9px;font-size:12.5px;color:var(--sub)">' +
      '<span>待同步列表：已选 <b>' + subCards.length + '</b> 个分组 · 共 ' + totalEp + ' 集' + (dirty ? '（有未发布改动）' : '') + '</span>' +
      (dirty ? '<span class="stat-pill warn">未更新</span>' : '<span class="stat-pill">与订阅一致</span>') +
    '</div>';

  if (!cards.length) {
    html += '<div class="card help" style="text-align:center;padding:28px">还没有抓到的合集。<br>去「煮面音声」App 里进一个合集，再回到本页刷新。</div>';
  }

  cards.forEach((c, i) => {
    const inList = cards.filter(x => x.inSub);
    const subIdx = inList.findIndex(x => x.uid === c.uid);
    const isFirst = subIdx === 0, isLast = subIdx === inList.length - 1;
    html +=
      '<div class="acard' + (c.inSub ? ' in' : '') + '" data-uid="' + escHtml(c.uid) + '">' +
        '<div class="ac-top">' +
          (thumbUrl(c.head) ? '<img class="ac-img" src="' + thumbUrl(c.head) + '" alt="">' : '<div class="ac-img"></div>') +
          '<div class="ac-body">' +
            '<div class="ac-name">' + (c.inSub ? '<span class="stat-pill" style="margin-right:5px;padding:1px 6px;font-size:10.5px">分组 ' + (subIdx + 1) + '</span>' : '') + escHtml(c.name) + '</div>' +
            '<div class="ac-meta">' + c.count + ' 集' + (c.isBuy === 0 ? ' · 未解锁可播' : '') + '</div>' +
          '</div>' +
          '<button class="switch-btn ' + (c.inSub ? 'on' : 'off') + '" onclick="toggleIn(' + i + ')">' + (c.inSub ? '已加入 ✓' : '加入订阅') + '</button>' +
        '</div>' +
        '<input class="name-input" data-name-idx="' + i + '" value="' + escHtml(c.groupName) + '" placeholder="在 SenPlayer 里显示的分组名" oninput="renameCard(' + i + ', this.value)">' +
        '<div class="ac-controls">' +
          '<button class="mini ' + (c.type === 'video' ? 'on' : '') + '" onclick="setType(' + i + ',\\'video\\')">视频 MP4</button>' +
          '<button class="mini ' + (c.type === 'audio' ? 'on' : '') + '" onclick="setType(' + i + ',\\'audio\\')">纯音频 MP3</button>' +
          '<button class="mini ' + (c.order === 'asc' ? 'on' : '') + '" onclick="setOrder(' + i + ',\\'asc\\')">正序</button>' +
          '<button class="mini ' + (c.order === 'desc' ? 'on' : '') + '" onclick="setOrder(' + i + ',\\'desc\\')">倒序</button>' +
        '</div>' +
        '<div class="ac-controls" style="justify-content:space-between;margin-top:9px">' +
          '<div style="display:flex;gap:6px;align-items:center">' +
            '<div class="order-btns">' +
              '<button onclick="moveCard(' + i + ',-1)" ' + (( !c.inSub || isFirst ) ? 'disabled style="opacity:.35"' : '') + '>↑</button>' +
              '<button onclick="moveCard(' + i + ',1)" ' + (( !c.inSub || isLast ) ? 'disabled style="opacity:.35"' : '') + '>↓</button>' +
            '</div>' +
            (c.inSub ? '<span style="font-size:11px;color:var(--sub)">调分组顺序</span>' : '') +
          '</div>' +
          '<div style="display:flex;gap:6px">' +
            '<button class="mini" onclick="goPlayOne(\\'' + escHtml(c.uid) + '\\')">选集快播</button>' +
            '<button class="mini" style="color:#D70015" onclick="delLocalCache(' + i + ')">删除缓存</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  });

  html +=
    '<details class="card" style="margin-top:14px">' +
      '<summary>GitHub 私有仓库备份与恢复（' + escHtml(META.ghRepo) + '）</summary>' +
      '<div class="help" style="margin-top:8px">状态：' + (META.hasToken ? '<b>已保存 GitHub Token</b>' : '<b style="color:#B25000">尚未保存 Token</b>') + '。填一次 Token 后保存在圈叉本地，之后点「更新到订阅」会自动同步一份备份到这个私有仓库，换手机可一键恢复。</div>' +
      '<input class="token-input" type="password" id="ghTokenInput" placeholder="' + (META.hasToken ? '已保存（粘贴新 Token 覆盖保存）' : '粘贴你的 GitHub Token（ghp_...）') + '">' +
      '<div class="btn-row">' +
        '<button class="btn blue grow" onclick="saveGhToken()">保存 Token</button>' +
        '<button class="btn soft grow" onclick="manualPushGh()">立即备份到 GitHub</button>' +
        '<button class="btn gray grow" onclick="manualPullGh()">从 GitHub 恢复</button>' +
      '</div>' +
    '</details>' +
    '<div class="card" style="margin-top:12px">' +
      '<div style="display:flex;justify-content:space-between;align-items:center">' +
        '<span style="font-weight:600;font-size:13px">本地数据（共 ' + cards.length + ' 个缓存合集）</span>' +
        '<button class="mini" style="color:#D70015" onclick="clearAllData()">清空全部本地数据与登录态</button>' +
      '</div>' +
    '</div>';

  document.getElementById('tabSub').innerHTML = html;
  updateFooterVisibility();
}

function renderPlay() {
  const wrap = document.getElementById('tabPlay');
  if (!cards.length) {
    wrap.innerHTML = '<div class="card help" style="text-align:center;padding:28px">还没有抓到合集哦，先去 App 里点一个合集。</div>';
    return;
  }
  if (!itemsMap[playUid]) playUid = cards[0].uid;
  const pack = cards.find(x => x.uid === playUid);
  const all = (itemsMap[playUid] || []).filter(it => !window._pq || it.t.toLowerCase().includes(window._pq.toLowerCase()) || String(it.n) === window._pq);
  const sorted = all.slice().sort((a, b) => a.top !== b.top ? (a.top ? -1 : 1) : (window._pAsc !== false ? a.n - b.n : b.n - a.n));
  const lastUrl = (META.lastPlayedUrl || '').split('?')[0];

  let html =
    '<div class="card">' +
      '<div style="display:flex;gap:8px;margin-bottom:10px">' +
        '<button class="mini ' + (playType === 'video' ? 'on' : '') + '" style="height:32px;flex:1" onclick="setPlayType(\\'video\\')">视频 MP4</button>' +
        '<button class="mini ' + (playType === 'audio' ? 'on' : '') + '" style="height:32px;flex:1" onclick="setPlayType(\\'audio\\')">纯音频 MP3</button>' +
      '</div>' +
      '<input class="search" id="pqInput" type="search" placeholder="搜索当前合集标题或序号" value="' + escHtml(window._pq || '') + '" oninput="searchPlay(this.value)">' +
      '<label style="font-size:12px;color:var(--sub);display:flex;align-items:center;gap:6px"><input type="checkbox" ' + (window._pBack !== false ? 'checked' : '') + ' onchange="window._pBack=this.checked" style="accent-color:#007AFF">退出 SenPlayer 自动回到选集</label>' +
    '</div>' +
    '<div class="help" style="padding:0 2px 8px;color:var(--sub);font-size:12px">' + escHtml(pack.name) + ' · 显示 ' + sorted.length + ' 集</div>';

  sorted.forEach(it => {
    const u = playType === 'audio' ? (it.a || it.v || '') : (it.v || '');
    const nm = ('00' + it.n).slice(-3) + '_' + (it.t || '未命名').replace(/[^\\u4e00-\\u9fa5a-zA-Z0-9]+/g, '_').slice(0, 18) + '.' + (playType === 'audio' && it.a ? 'mp3' : 'mp4');
    let sUrl = '';
    if (u) {
      sUrl = 'senplayer://x-callback-url/play?url=' + encodeURIComponent(u) + '&name=' + encodeURIComponent(nm);
      if (window._pBack !== false) sUrl += '&x-success=' + encodeURIComponent('${PAGE_BASE}/');
    }
    let dUrl = u ? 'senplayer://x-callback-url/download?url=' + encodeURIComponent(u) + '&name=' + encodeURIComponent(nm) : '';
    html += '<div class="ep"><div class="ep-t">' + escHtml(it.t) + '</div><div class="ep-s">时长 ' + fmtDur(it.d) + (u ? '' : ' · 纯文字帖') + '</div>' +
      (u ? '<div class="ep-b"><a class="btn blue" href="' + sUrl + '">▶ 播放</a><a class="btn soft" href="' + dUrl + '">下载</a><button class="btn gray" style="flex:0 0 64px" onclick="copyStr(\\'' + u + '\\')">复制</button></div>' : '') +
      '</div>';
  });
  wrap.innerHTML = html;
}

function updateFooterVisibility() {
  document.getElementById('footerBar').style.display = (activeTab === 'sub') ? 'block' : 'none';
}

window.toggleIn = function(i) {
  cards[i].inSub = !cards[i].inSub;
  if (cards[i].inSub) cards[i].groupName = cards[i].groupName || cards[i].name;
  dirty = true; renderSub();
};
window.renameCard = function(i, val) {
  cards[i].groupName = val; dirty = true;
};
window.setType = function(i, t) { cards[i].type = t; dirty = true; renderSub(); };
window.setOrder = function(i, o) { cards[i].order = o; dirty = true; renderSub(); };
window.moveCard = function(i, dir) {
  if (!cards[i].inSub) return;
  // 找出相邻的同 inSub 卡片交换位置
  let j = i + dir;
  while (j >= 0 && j < cards.length && !cards[j].inSub) j += dir;
  if (j < 0 || j >= cards.length) return;
  const tmp = cards[i]; cards[i] = cards[j]; cards[j] = tmp;
  dirty = true; renderSub();
};
window.goPlayOne = function(uid) {
  playUid = uid;
  switchTab('play');
};

window.setPlayType = function(t) { playType = t; renderPlay(); };
window.searchPlay = function(v) {
  window._pq = v;
  const pos = v.length;
  renderPlay();
  const inp = document.getElementById('pqInput');
  if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch(e){} }
};
function switchTab(t) {
  activeTab = t;
  document.querySelectorAll('#tabSeg button').forEach(b => b.classList.toggle('on', b.getAttribute('data-tab') === t));
  document.getElementById('tabSub').style.display = t === 'sub' ? 'block' : 'none';
  document.getElementById('tabPlay').style.display = t === 'play' ? 'block' : 'none';
  if (t === 'sub') renderSub(); else renderPlay();
}
document.querySelectorAll('#tabSeg button').forEach(b => {
  b.addEventListener('click', () => switchTab(b.getAttribute('data-tab')));
});

async function doPublish(openAfter) {
  const pb = document.getElementById('pubBtn');
  const origText = pb.textContent;
  pb.textContent = '正在更新…';
  try {
    // 先把页面输入框里未失焦的最新 groupName 同步进 cards（oninput 已同步）
    const groups = cards.filter(c => c.inSub).map(c => ({ uid: c.uid, name: c.groupName, type: c.type, order: c.order }));
    const wantAutoGh = META.hasToken;
    const res = await postJSON('/api/publish', { groups: groups, autoSyncGitHub: wantAutoGh });
    if (!res || !res.ok) {
      toast('更新失败：' + (res && res.error ? res.error : '网络异常'), 3500);
    } else {
      META.publishedTime = res.time;
      META.publishedGroups = res.groupCount;
      META.publishedItems = res.itemCount;
      dirty = false;
      let msg = '已更新到订阅！' + res.groupCount + ' 个分组 / ' + res.itemCount + ' 集已生效';
      if (res.gh) {
        if (res.gh.ok) msg += '（已备份 GitHub ' + res.gh.commit + '）';
        else msg += '（GitHub 备份失败：' + (res.gh.error || '网络') + '）';
      }
      toast(msg, 3600);
      renderSub();
      if (openAfter) {
        // 给 toast 一点时间显示
        setTimeout(() => { location.href = 'senplayer://'; }, 450);
      }
    }
  } catch (e) {
    toast('请求失败：' + e, 3500);
  }
  pb.textContent = origText;
}
document.getElementById('pubBtn').addEventListener('click', () => doPublish(false));
document.getElementById('pubAndOpenBtn').addEventListener('click', () => doPublish(true));

window.saveGhToken = async function() {
  const inp = document.getElementById('ghTokenInput');
  const val = inp.value.trim();
  if (!val) { toast('请先粘贴 Token'); return; }
  const r = await postJSON('/api/gh/token', { token: val });
  if (r && r.ok) { META.hasToken = true; toast('Token 已保存到圈叉本地'); renderSub(); }
  else toast('保存失败');
};
window.manualPushGh = async function() {
  toast('正在备份到 GitHub 私有仓库…', 6000);
  const r = await postJSON('/api/gh/push', {});
  if (r && r.ok) toast('备份成功！commit ' + r.commit + ' 已推送到 ' + META.ghRepo, 3500);
  else toast('备份失败：' + (r && r.error ? r.error : '未知错误'), 5000);
};
window.manualPullGh = async function() {
  if (!confirm('从 GitHub 私有仓库拉取备份覆盖当前本地订阅与缓存？')) return;
  toast('正在从 GitHub 恢复…', 6000);
  const r = await postJSON('/api/gh/pull', {});
  if (r && r.ok) {
    toast('恢复成功！已恢复 ' + r.groupCount + ' 个订阅分组，正在刷新页面…', 2500);
    setTimeout(() => location.reload(), 1200);
  } else toast('恢复失败：' + (r && r.error ? r.error : '未知错误'), 5000);
};
window.delLocalCache = async function(i) {
  const c = cards[i];
  if (!confirm('从本机缓存中彻底删除「' + c.name + '」的 ' + c.count + ' 集数据？（不影响已加入订阅的内容，但以后无法再从缓存选它）')) return;
  await postJSON('/api/cache/del', { uid: c.uid });
  location.reload();
};
window.clearAllData = async function() {
  if (!confirm('确定清空本地所有缓存合集、已发布订阅和登录态吗？（GitHub 云端备份不受影响）')) return;
  await postJSON('/api/cache/clear', { all: true });
  location.href = '${PAGE_BASE}/';
};

renderSub();
</script>
</body>
</html>`;
}

/* ---------------- 主入口路由 ---------------- */
(async function main() {
  const exec = ($environment && $environment.executor) || '';
  const reqUrl = ($request && $request.url) || '';
  const isYePage = reqUrl.indexOf('://ye.github.io/') !== -1;

  if (exec === 'rewrite-echo-response' || exec === 'rewrite-analyze-echo-response' || isYePage) {
    const pathFull = ($request && $request.path) || '/';
    const qIdx = pathFull.indexOf('?');
    const pathOnly = qIdx !== -1 ? pathFull.slice(0, qIdx) : pathFull;
    const qObj = qIdx !== -1 ? parseQueryString(pathFull.slice(qIdx + 1)) : {};
    const method = String(($request && $request.method) || 'GET').toUpperCase();
    const bodyStr = ($request && typeof $request.body === 'string') ? $request.body : '';

    try {
      // 1) 固定订阅地址：SenPlayer IPTV 每次读取它
      if (pathOnly.indexOf('/sub.m3u') === 0) {
        renderSubM3U();
        return;
      }

      // 2) 旧的单合集 m3u 接口也保留兼容
      if (pathOnly.indexOf('/m3u.m3u') === 0 || pathOnly.indexOf('/playlist.m3u') === 0) {
        const cache = getPref(CACHE_KEY, {});
        const uid = String(qObj.c || getPref(LAST_KEY, '') || '');
        const type = qObj.t === 'audio' ? 'audio' : 'video';
        const pack = cache[uid];
        const state = { groups: pack ? [{ groupName: pack.name, type: type, order: 'asc', items: (pack.items || []).map((it, i) => ({ n: i + 1, top: !!it.top, t: it.t, v: it.v, a: it.a, p: it.pic || it.cover })) }] : [] };
        $done({ status: 'HTTP/1.1 200 OK', headers: { 'Content-Type': 'audio/x-mpegurl; charset=utf-8', 'Cache-Control': 'no-store', 'Connection': 'close' }, body: buildM3UFromSub(state) });
        return;
      }

      // 3) API 接口（POST 请求体）
      if (pathOnly.indexOf('/api/') === 0) {
        const cleanPath = pathOnly.replace('/api/gh-', '/api/gh/').replace('/api/cache-', '/api/cache/');
        if (cleanPath === '/api/publish') {
          const r = await handlePublishSub(bodyStr);
          $done(jsonResponse(r));
          return;
        }
        if (cleanPath === '/api/gh/token') {
          if (method === 'OPTIONS') { $done(jsonResponse({ ok: true })); return; }
          let tk = qObj.t || '';
          try { if (!tk) tk = (JSON.parse(bodyStr || '{}').token || '').trim(); } catch (e) {}
          if (tk) { setRawPref(GH_TOKEN_KEY, tk); $done(jsonResponse({ ok: true })); }
          else $done(jsonResponse({ ok: false, error: '空 Token' }));
          return;
        }
        if (cleanPath === '/api/gh/push') {
          const r = await ghPushBackup(buildBackupJson());
          $done(jsonResponse(r));
          return;
        }
        if (cleanPath === '/api/gh/pull') {
          const r = await ghPullBackup();
          $done(jsonResponse(r));
          return;
        }
        if (cleanPath === '/api/cache/del') {
          let uid = '';
          try { uid = String(JSON.parse(bodyStr || '{}').uid || ''); } catch (e) {}
          const cache = getPref(CACHE_KEY, {});
          if (uid && cache[uid]) { delete cache[uid]; setPref(CACHE_KEY, cache); }
          $done(jsonResponse({ ok: true }));
          return;
        }
        if (cleanPath === '/api/cache/clear') {
          delPref(CACHE_KEY); delPref(SUB_KEY); delPref(LAST_KEY); delPref(NOTICE_TS_KEY); delPref(AUTH_KEY);
          $done(jsonResponse({ ok: true }));
          return;
        }
      }

      // 4) GET 页面动作（如 refresh / clear）
      if (qObj.refresh === '1') {
        await handlePageRefresh({ c: qObj.c || getPref(LAST_KEY, '') });
      }
      $done(renderAdminPage(qObj));
      return;
    } catch (e) {
      console.log('[YePlayer] page err: ' + e);
      $done(jsonResponse({ ok: false, error: String(e) }));
      return;
    }
  }

  if (!$request && !exec) {
    $done(renderAdminPage({}));
    return;
  }

  if (reqUrl.indexOf('/circleArticle/queryUserArticleListPageV2') !== -1 || exec === 'rewrite-response-body') {
    let called = false;
    const once = (obj) => { if (!called) { called = true; $done(obj || {}); } };
    await handleCircleList(once);
    return;
  }

  $done({});
})();
