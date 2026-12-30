/*
 * 煮面音声 · 合集一键选集跳 SenPlayer（Quantumult X 专用）
 *
 * 功能流程：
 * 1. 在「煮面音声」App 里点开任意合集（哪怕未解锁），本脚本在后台自动拉全该合集所有分页（pageSize=100，1 次即可拉全）。
 * 2. 拉取完成后弹出 Quantumult X 通知；点击通知打开本机选集页（http://ye.github.io/ 由脚本本地直接生成，不经过外网）。
 *    不点通知也可以：直接在 Safari 收藏 http://ye.github.io/ ，随时打开选集（底部也有直达链接）。
 * 3. 选集页支持：视频 MP4 / 纯音频 MP3 切换、正序 / 倒序、关键词搜索、一键跳 SenPlayer 播放、一键跳 SenPlayer 下载。
 * 4. 可选开启「退出播放返回选集页」，看完一集关闭 SenPlayer 会自动回到选集页并记住上次播放进度。

 * 手动测试：在 QuanX「调试 → 脚本」中直接运行本脚本，会模拟渲染当前已缓存的选集页。
 */

const STORE_KEY = 'ye.circle.cache.v1';
const LAST_KEY = 'ye.circle.last.v1';
const NOTICE_TS_KEY = 'ye.circle.notifyts.v1';
const PAGE_URL = 'http://ye.github.io/';
const API_LIST = 'https://gdoy.top/api/v2/circle/circleArticle/queryUserArticleListPageV2';
const API_INFO = 'https://gdoy.top/api/v2/circle/circle/getCircleIntroduceByCircleUidV22?uid=';

function getPref(k, fallback) {
  try {
    const v = $prefs.valueForKey(k);
    if (v === undefined || v === null || v === '') return fallback;
    return JSON.parse(v);
  } catch (e) {
    return fallback;
  }
}

function setPref(k, val) {
  try {
    return $prefs.setValueForKey(JSON.stringify(val), k);
  } catch (e) {
    console.log('[YePlayer] setPref error: ' + e);
    return false;
  }
}

function cleanMediaUrl(u) {
  if (!u || typeof u !== 'string') return '';
  // 去掉重复的 ?width=1920.0&height=1080.0?width=... 冗余参数，实测纯路径可直接播放
  return u.split('?')[0];
}

function cleanTitle(s) {
  if (!s) return '未命名';
  return String(s).replace(/\s+/g, ' ').trim().slice(0, 120) || '未命名';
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
    const v = cleanMediaUrl(m.videoUrl || m.transcodeVideoUrl || '');
    const a = cleanMediaUrl(m.audioUrl || '');
    let dur = Number(m.videoDuration || m.audioDuration || m.transcodeVideoDuration || it.videoTimeLength || 0);
    if (!isFinite(dur) || dur < 0) dur = 0;
    const rawThumbUrl = String(it.thumbnail || '');
    const rawCoverUrl = String(it.cover || '');
    const isImg = (u) => /\.(jpe?g|png|webp|gif|heic|file)(\?|$)/i.test(u) || u.indexOf('imageMogr2') !== -1;
    const rawThumb = (isImg(rawThumbUrl) ? rawThumbUrl : '').split('?')[0];
    const rawCover = (isImg(rawCoverUrl) ? rawCoverUrl : '').split('?')[0];
    out.push({
      uid: String(it.uid),
      t: cleanTitle(it.postTitle || it.content || '未命名'),
      d: Math.round(dur),
      v: v,
      a: a,
      pic: rawThumb || rawCover,
      rawPic: rawThumb || rawCover,
      vs: Number(m.audioSize && !m.videoSize ? 0 : (it.videoSize || 0)) || 0,
      as: Number(m.audioSize || 0) || 0,
      top: Number(it.isTop || 0) === 1,
      time: String(it.createTime || '').slice(0, 16)
    });
  });
  return out;
}

function getHeader(headers, name) {
  if (!headers) return '';
  const target = name.toLowerCase();
  for (const k in headers) {
    if (String(k).toLowerCase() === target) return headers[k];
  }
  return '';
}

function fetchJSON(url, method, headers, bodyObj) {
  return new Promise((resolve) => {
    const cleanH = {};
    headers = headers || {};
    for (const k in headers) {
      const lk = k.toLowerCase();
      if (lk === 'content-length' || lk === 'host' || lk === 'connection' || lk === 'accept-encoding') continue;
      if (headers[k] !== undefined && headers[k] !== null && headers[k] !== '') cleanH[k] = String(headers[k]);
    }
    const req = {
      url: url,
      method: method || 'GET',
      headers: cleanH,
      opts: { redirection: true, 'auto-cookie': false }
    };
    if (bodyObj !== undefined) {
      req.body = JSON.stringify(bodyObj);
      if (!getHeader(req.headers, 'content-type')) {
        req.headers['Content-Type'] = 'application/json';
      }
    }
    $task.fetch(req).then(
      res => {
        try {
          const obj = JSON.parse(res.body);
          if (!obj || obj.code !== 200) {
            console.log('[YePlayer] api non-200 status=' + res.statusCode + ' code=' + (obj && obj.code));
          }
          resolve(obj);
        } catch (e) {
          console.log('[YePlayer] JSON parse fail status=' + res.statusCode + ' head=' + String(res.body || '').slice(0, 120));
          resolve(null);
        }
      },
      err => {
        console.log('[YePlayer] fetch err: ' + JSON.stringify(err));
        resolve(null);
      }
    );
  });
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

/* ---------------- 公共：拉取某合集全部集数并写入缓存 ---------------- */
function pullAllPages(circleUid, meta, baseHeaders) {
  const pageSize = 100;
  const circleUserId = meta.circleUserId || '';
  const userId = meta.userId || '';
  let merged = [];
  const seen = {};
  const hdrs = Object.assign({}, baseHeaders || {}, {
    'Content-Type': 'application/json',
    'User-Agent': 'Dart/3.6 (dart:io)',
    'x-ye-player-internal': '1'
  });

  const fetchPage = (p) => fetchJSON(API_LIST, 'POST', hdrs, {
    circleUid: String(circleUid),
    circleUserId: circleUserId,
    pageNum: p,
    pageSize: pageSize,
    userId: userId,
    orderByCreateTime: Number(meta.orderByCreateTime || 0)
  });

  return fetchPage(1).then(first => {
    const d = (first && first.data) ? first.data : {};
    const arr = Array.isArray(d.dataList) ? d.dataList : [];
    const total = Number(d.total || arr.length || meta.total || 0);
    arr.forEach(it => {
      if (it && it.uid && !seen[it.uid]) { seen[it.uid] = true; merged.push(it); }
    });
    const pages = Math.min(6, Math.max(1, Math.ceil(total / pageSize)));
    let chain = Promise.resolve();
    for (let p = 2; p <= pages; p++) {
      chain = chain.then(() => new Promise(r => setTimeout(r, 150))).then(() => fetchPage(p)).then(res => {
        const a2 = res && res.data && Array.isArray(res.data.dataList) ? res.data.dataList : [];
        a2.forEach(it => {
          if (it && it.uid && !seen[it.uid]) { seen[it.uid] = true; merged.push(it); }
        });
      });
    }
    return chain.then(() => merged);
  });
}

function saveCircleToCache(circleUid, circleName, isBuy, avatar, circleUserId, userId, mergedItems, circleHead, remark) {
  const cache = getPref(STORE_KEY, {});
  mergedItems.sort((a, b) => {
    const ta = Number(a.isTop || 0), tb = Number(b.isTop || 0);
    if (ta !== tb) return tb - ta;
    return String(b.createTime || '').localeCompare(String(a.createTime || ''));
  });
  const items = extractItems(mergedItems);
  cache[circleUid] = {
    name: circleName || '未命名合集',
    isBuy: isBuy,
    avatar: avatar || '',
    head: circleHead || (cache[circleUid] && cache[circleUid].head) || avatar || '',
    remark: remark !== undefined ? remark : ((cache[circleUid] && cache[circleUid].remark) || ''),
    circleUserId: String(circleUserId || ''),
    userId: String(userId || ''),
    updatedAt: Date.now(),
    items: items
  };
  const keys = Object.keys(cache).sort((a, b) => (cache[b].updatedAt || 0) - (cache[a].updatedAt || 0));
  while (keys.length > 12) {
    delete cache[keys.pop()];
  }
  setPref(STORE_KEY, cache);
  setPref(LAST_KEY, circleUid);
  return items;
}

/* ---------------- 分支 1：拦截合集列表响应，后台拉全并弹通知 ---------------- */
async function handleCircleList() {
  let doneCalled = false;
  const finish = (obj) => {
    if (doneCalled) return;
    doneCalled = true;
    $done(obj || {});
  };

  // 硬性 9 秒兜底，确保 App 列表一定及时加载，绝不卡住 App
  setTimeout(() => finish({}), 9000);

  try {
    if (getHeader($request.headers, 'x-ye-player-internal') === '1') { finish({}); return; }

    const rawBody = ($response && $response.body) ? $response.body : '';
    let json = null;
    try {
      json = JSON.parse(rawBody);
    } catch (e) {
      const s = rawBody.indexOf('{'), eIdx = rawBody.lastIndexOf('}');
      if (s !== -1 && eIdx > s) {
        try { json = JSON.parse(rawBody.slice(s, eIdx + 1)); } catch (e2) {}
      }
    }

    const data = json && json.data ? json.data : null;
    const list = data && Array.isArray(data.dataList) ? data.dataList : null;
    if (!list || !list.length) { finish({}); return; }

    let reqBody = {};
    try { reqBody = $request.body ? JSON.parse($request.body) : {}; } catch (e) {}
    const circleUid = String(reqBody.circleUid || list[0].circleUid || '');
    if (!circleUid) { finish({}); return; }

    const pageNum = Number(reqBody.pageNum || 1);
    if (pageNum > 1) { finish({}); return; }

    const noticeTs = getPref(NOTICE_TS_KEY, {});
    const now = Date.now();
    const lastNotified = Number(noticeTs[circleUid] || 0);
    if ((now - lastNotified) < 60 * 1000) { finish({}); return; }

    noticeTs[circleUid] = now;
    const tsKeys = Object.keys(noticeTs).sort((a, b) => (noticeTs[b] || 0) - (noticeTs[a] || 0));
    while (tsKeys.length > 30) { delete noticeTs[tsKeys.pop()]; }
    setPref(NOTICE_TS_KEY, noticeTs);

    const auth = getHeader($request.headers, 'authorization');
    try { if (auth) $prefs.setValueForKey(auth, 'ye.auth.v1'); } catch (e) {}

    const prev = (getPref(STORE_KEY, {}))[circleUid] || {};
    const circleUserId = String(reqBody.circleUserId || prev.circleUserId || list[0].createUserId || '');
    const userId = String(reqBody.userId || prev.userId || '');
    const baseHeaders = {
      'authorization': auth,
      'client-type': getHeader($request.headers, 'client-type') || '3',
      'client-version': getHeader($request.headers, 'client-version') || '',
      'client-code': getHeader($request.headers, 'client-code') || ''
    };

    // 标题请求与全量列表拉取并行，总耗时取决于较慢者（约 1~2.5 秒）
    const infoPromise = fetchJSON(API_INFO + encodeURIComponent(circleUid), 'GET', baseHeaders);
    const listPromise = (list.length >= Number(data.total || list.length) && pageSizeNotNeeded(list, data))
      ? Promise.resolve(dedupList(list))
      : pullAllPages(circleUid, { total: data.total, circleUserId: circleUserId, userId: userId, orderByCreateTime: reqBody.orderByCreateTime || 0 }, baseHeaders);

    const results = await Promise.all([infoPromise, listPromise]);
    const info = results[0];
    let merged = results[1] || [];
    if (!merged.length) merged = dedupList(list);

    let circleName = prev.name || (list[0].nickName ? list[0].nickName + ' 的合集' : '未命名合集');
    let isBuy = prev.isBuy !== undefined ? prev.isBuy : null;
    let avatar = prev.avatar || list[0].avatarUrl || '';
    let circleHead = prev.head || '';
    let remark = prev.remark || '';
    if (info && info.code === 200 && info.data) {
      circleName = info.data.circleName || circleName;
      if (info.data.isBuy !== undefined) isBuy = info.data.isBuy;
      avatar = info.data.avatar || avatar;
      circleHead = info.data.circleHead || circleHead;
      remark = info.data.remark || remark;
    }

    const items = saveCircleToCache(circleUid, circleName, isBuy, avatar, circleUserId, userId, merged, circleHead, remark);

    const lockTag = isBuy === 0 ? ' · 未解锁已可播' : '';
    const openUrl = PAGE_URL + '?c=' + encodeURIComponent(circleUid);
    const opt = { 'open-url': openUrl };
    if (avatar) opt['media-url'] = avatar;

    $notify(
      '煮面音声 · ' + circleName,
      '共 ' + items.length + ' 集已就绪' + lockTag,
      '点这里选集播放（可切换 MP4 视频 / MP3 音频）→ SenPlayer',
      opt
    );
  } catch (e) {
    console.log('[YePlayer] handleCircleList error: ' + e);
  } finally {
    finish({});
  }
}

function pageSizeNotNeeded(list, data) {
  return list.length >= Number(data.total || list.length);
}

function dedupList(list) {
  const seen = {}, out = [];
  (list || []).forEach(it => {
    if (it && it.uid && !seen[it.uid]) { seen[it.uid] = true; out.push(it); }
  });
  return out;
}

/* ---------------- 选集页内手动刷新指定合集 ---------------- */
async function handlePageRefresh(queryObj) {
  const cache = getPref(STORE_KEY, {});
  const uid = String(queryObj.c || '');
  const prev = cache[uid];
  let auth = '';
  try { auth = $prefs.valueForKey('ye.auth.v1') || ''; } catch (e) {}
  if (prev && auth) {
    const baseHeaders = { 'authorization': auth, 'client-type': '3', 'User-Agent': 'Dart/3.6 (dart:io)' };
    const merged = await pullAllPages(uid, {
      circleUserId: prev.circleUserId,
      userId: prev.userId,
      orderByCreateTime: 0
    }, baseHeaders);
    if (merged && merged.length) {
      saveCircleToCache(uid, prev.name, prev.isBuy, prev.avatar, prev.circleUserId, prev.userId, merged, prev.head || prev.avatar || '', prev.remark || '');
    }
  }
  renderPage();
}

/* ---------------- 本地 M3U 播放列表（供 SenPlayer IPTV 导入后在播放器内选集） ---------------- */
/* 分组测试专用：把多个合集合并成一个带 group-title 分组的 M3U */
function renderGroupsM3U(queryObj) {
  const cache = getPref(STORE_KEY, {});
  const allKeys = Object.keys(cache).sort((a, b) => (cache[b].updatedAt || 0) - (cache[a].updatedAt || 0));
  let uids = [];
  if (queryObj.c) {
    uids = String(queryObj.c).split(',').filter(u => u && cache[u]);
  } else {
    uids = allKeys.slice(0, 3);
  }
  const type = queryObj.t === 'audio' ? 'audio' : 'video';
  const stamp = new Date().toLocaleString('zh-CN', { hour12: false });
  const lines = ['#EXTM3U', '# 分组订阅测试（生成时间：' + stamp + '）'];

  uids.forEach(uid => {
    const pack = cache[uid];
    if (!pack || !Array.isArray(pack.items)) return;
    const groupName = String(pack.name || uid).replace(/["\r\n]/g, '').slice(0, 30);
    // 每组最多取前 40 集用于快速测试加载
    const items = pack.items.slice(0, 40);
    items.forEach(it => {
      const mediaUrl = type === 'audio' ? (it.a || it.v || '') : (it.v || '');
      if (!mediaUrl) return;
      const logo = (it.pic || it.rawPic || '').split('?')[0];
      const logoParam = logo ? ' tvg-logo="' + logo + '"' : '';
      lines.push('#EXTINF:-1' + logoParam + ' group-title="' + groupName + '",' + String(it.t || '').replace(/\s+/g, ' ').slice(0, 60));
      lines.push(mediaUrl);
    });
  });

  $done({
    status: 'HTTP/1.1 200 OK',
    headers: {
      'Content-Type': 'audio/x-mpegurl; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'Connection': 'close'
    },
    body: lines.join('\n') + '\n'
  });
}

function renderM3U(queryObj) {
  const cache = getPref(STORE_KEY, {});
  const uid = String(queryObj.c || getPref(LAST_KEY, '') || '');
  const type = queryObj.t === 'audio' ? 'audio' : 'video';
  const pack = cache[uid];
  const lines = ['#EXTM3U'];
  if (pack && Array.isArray(pack.items)) {
    pack.items.forEach((it, idx) => {
      const mediaUrl = type === 'audio' ? (it.a || it.v || '') : (it.v || '');
      if (!mediaUrl) return;
      const logo = (it.pic || it.rawPic || '').split('?')[0];
      const logoParam = logo ? ' tvg-logo="' + logo + '"' : '';
      const groupParam = ' group-title="' + String(pack.name || '').replace(/"/g, '') + '"';
      const cleanT = String(it.t || ('第' + (idx + 1) + '集')).replace(/\s+/g, ' ').trim();
      lines.push('#EXTINF:-1' + logoParam + groupParam + ',' + cleanT);
      lines.push(mediaUrl);
    });
  }
  $done({
    status: 'HTTP/1.1 200 OK',
    headers: {
      'Content-Type': 'audio/x-mpegurl; charset=utf-8',
      'Content-Disposition': 'inline; filename="playlist.m3u"',
      'Cache-Control': 'no-store',
      'Connection': 'close'
    },
    body: lines.join('\n') + '\n'
  });
}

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

function handleStorageAction(queryObj) {
  if (queryObj.clear === 'all') {
    try { $prefs.removeValueForKey(STORE_KEY); } catch (e) {}
    try { $prefs.removeValueForKey(LAST_KEY); } catch (e) {}
    try { $prefs.removeValueForKey(NOTICE_TS_KEY); } catch (e) {}
    try { $prefs.removeValueForKey('ye.auth.v1'); } catch (e) {}
  } else if (queryObj.del) {
    const delUid = String(queryObj.del);
    const cache = getPref(STORE_KEY, {});
    delete cache[delUid];
    setPref(STORE_KEY, cache);
    const lastUid = getPref(LAST_KEY, '');
    if (lastUid === delUid) {
      const remain = Object.keys(cache);
      setPref(LAST_KEY, remain.length ? remain[0] : '');
    }
  }
  renderPage({});
}

/* ---------------- 分支 2：本地选集网页 ---------------- */
function esc(s) {
  return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function renderPage(externalQuery) {
  const cache = getPref(STORE_KEY, {});
  const lastUid = getPref(LAST_KEY, '');
  const keys = Object.keys(cache).sort((a, b) => (cache[b].updatedAt || 0) - (cache[a].updatedAt || 0));

  // 从 $request.path 解析 query（如 ?c=xxx）
  let queryObj = externalQuery || {};
  if (!externalQuery) {
    try {
      const path = ($request && $request.path) ? $request.path : '';
      const qIdx = path.indexOf('?');
      if (qIdx !== -1) queryObj = parseQueryString(path.slice(qIdx + 1));
    } catch (e) {}
  }

  let activeUid = queryObj.c && cache[queryObj.c] ? queryObj.c : (lastUid && cache[lastUid] ? lastUid : (keys[0] || ''));

  // 若由 SenPlayer 退出回调进入（带 lastPlayedUrl），自动定位回正在播放的那个合集
  const playedClean = (queryObj.lastPlayedUrl || '').split('?')[0];
  if (playedClean && !queryObj.c) {
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const found = (cache[k].items || []).some(it => it.v && it.v.split('?')[0] === playedClean);
      if (found) { activeUid = k; break; }
    }
  }

  // 精简数据嵌入网页，避免过大
  const compact = {};
  keys.forEach(k => {
    compact[k] = {
      name: cache[k].name,
      head: String(cache[k].head || cache[k].avatar || '').split('?')[0],
      remark: cache[k].remark || '',
      isBuy: cache[k].isBuy,
      updatedAt: cache[k].updatedAt,
      items: (cache[k].items || []).map((it, idx) => ({
        n: idx + 1,
        t: it.t,
        d: it.d,
        v: it.v,
        a: it.a,
        top: it.top,
        p: String(it.pic || it.rawPic || '').split('?')[0]
      }))
    };
  });

  const jsonStr = JSON.stringify(compact).replace(/</g, '\\u003c');
  const html = buildHtml(activeUid, keys.length > 0, jsonStr, queryObj, cache);

  $done({
    status: 'HTTP/1.1 200 OK',
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Connection': 'close'
    },
    body: html
  });
}

function buildHtml(activeUid, hasData, jsonStr, queryObj, rawCache) {
  const initUid = JSON.stringify(activeUid || '');
  const lastUrl = JSON.stringify(queryObj.lastPlayedUrl || '');
  const lastPos = JSON.stringify(Number(queryObj.position || 0) || 0);
  const rawJson = JSON.stringify(rawCache || {});
  const statsJson = JSON.stringify({
    albums: Object.keys(rawCache || {}).length,
    items: Object.values(rawCache || {}).reduce((acc, c) => acc + ((c && c.items) ? c.items.length : 0), 0),
    kb: Math.round(rawJson.length / 1024),
    hasAuth: (function(){ try { return !!$prefs.valueForKey('ye.auth.v1'); } catch(e) { return false; } })()
  });

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#F2F2F7">
<title>合集选集 · SenPlayer</title>
<style>
:root{--bg:#F2F2F7;--card:#fff;--text:#1C1C1E;--sub:#6C6C70;--sep:rgba(60,60,67,.1);--accent:#007AFF;--green:#34C759;--orange:#FF9500}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;padding-bottom:40px}
.wrap{max-width:35rem;margin:0 auto;padding:0 14px}
.top{padding:calc(18px + env(safe-area-inset-top)) 16px 10px;max-width:37rem;margin:0 auto}
.top h1{margin:0;font-size:26px;font-weight:700;letter-spacing:-.4px}
.top p{margin:4px 0 0;color:var(--sub);font-size:12.5px}
.card{background:var(--card);border-radius:16px;padding:12px;margin-bottom:12px;box-shadow:0 1px 3px rgba(0,0,0,.04)}
.chips{display:flex;gap:8px;overflow-x:auto;padding:2px 0 10px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.chips::-webkit-scrollbar{display:none}
.chip{flex-shrink:0;border:0;background:rgba(118,118,128,.1);color:var(--text);border-radius:999px;padding:8px 13px;font-size:13px;font-weight:600;cursor:pointer}
.chip.on{background:var(--accent);color:#fff}
.seg{display:flex;background:rgba(118,118,128,.12);border-radius:10px;padding:2px;margin-bottom:9px}
.seg button{flex:1;border:0;background:transparent;padding:7px 0;font-size:13.5px;font-weight:600;border-radius:8px;color:var(--sub);cursor:pointer}
.seg button.on{background:#fff;color:var(--text);box-shadow:0 1px 3px rgba(0,0,0,.1)}
.row2{display:flex;gap:8px}
.search{flex:1;height:36px;border-radius:10px;border:0;background:rgba(118,118,128,.11);padding:0 12px;font-size:14px;outline:none}
.btn-sm{border:0;border-radius:10px;padding:0 12px;height:36px;background:rgba(0,122,255,.1);color:var(--accent);font-weight:600;font-size:13px;white-space:nowrap;cursor:pointer}
.opt-line{display:flex;align-items:center;justify-content:space-between;margin-top:9px;font-size:12px;color:var(--sub)}
.meta{display:flex;justify-content:space-between;align-items:center;color:var(--sub);font-size:12px;padding:0 2px 8px}
.row{background:#fff;border-radius:14px;padding:11px;margin-bottom:8px;box-shadow:0 1px 2px rgba(0,0,0,.03)}
.hero-album{display:flex;gap:12px;align-items:center}
.h-img{width:78px;height:78px;border-radius:12px;object-fit:cover;flex-shrink:0;background:rgba(118,118,128,.12)}
.h-info{flex:1;min-width:0}
.h-name{font-size:15px;font-weight:700;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.h-remark{font-size:11.5px;color:var(--sub);margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.h-tag{display:inline-block;font-size:10px;font-weight:600;padding:1px 6px;border-radius:5px;margin-top:5px;margin-right:5px}
.thumb-box{position:relative;flex-shrink:0;width:112px;aspect-ratio:16/10;border-radius:10px;overflow:hidden;background:linear-gradient(135deg,#e5e5ea,#d1d1d6);cursor:pointer}
.thumb-box img{width:100%;height:100%;object-fit:cover;display:block}
.t-dur{position:absolute;right:4px;bottom:4px;background:rgba(0,0,0,.68);color:#fff;font-size:10.5px;font-weight:600;padding:1px 5px;border-radius:5px;font-variant-numeric:tabular-nums;line-height:1.4}
.t-play{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:22px;text-shadow:0 1px 4px rgba(0,0,0,.5);background:rgba(0,0,0,.12)}
.no-thumb{width:112px;aspect-ratio:16/10;border-radius:10px;background:rgba(118,118,128,.1);display:flex;align-items:center;justify-content:center;color:var(--sub);font-size:18px;flex-shrink:0}
.row.hl{background:#EBF4FF;box-shadow:inset 0 0 0 1.5px rgba(0,122,255,.35)}
.r-top{display:flex;gap:10px;align-items:flex-start}
.num{flex-shrink:0;min-width:28px;height:26px;padding:0 6px;border-radius:7px;background:rgba(118,118,128,.09);color:var(--sub);font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:center;font-variant-numeric:tabular-nums;margin-top:1px}
.tt{flex:1;min-width:0;font-size:14px;font-weight:500;line-height:1.38;word-break:break-word}
.tinfo{font-size:11.5px;color:var(--sub);margin-top:4px;font-variant-numeric:tabular-nums}
.top-tag{font-size:10px;background:rgba(255,149,0,.13);color:#B25000;padding:1px 5px;border-radius:4px;margin-right:4px;font-weight:600}
.btns{display:flex;gap:8px;margin-top:10px}
.b{flex:1;height:34px;border-radius:9px;font-size:13px;font-weight:600;display:flex;align-items:center;justify-content:center;text-decoration:none;border:0;cursor:pointer}
.b.play{background:var(--accent);color:#fff}
.b.dl{background:rgba(0,122,255,.1);color:var(--accent)}
.b.cp{background:rgba(118,118,128,.09);color:var(--sub);flex:0 0 60px}
.empty{text-align:center;padding:38px 20px;background:#fff;border-radius:16px;color:var(--sub);font-size:14px;line-height:1.8}
.store-card{font-size:12px;color:var(--sub);line-height:1.6}
.store-card summary{font-weight:600;color:var(--text);font-size:13px;cursor:pointer;padding:2px 0}
.store-btns{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}
.st-btn{border:0;border-radius:8px;padding:8px 10px;font-size:12px;font-weight:600;cursor:pointer;background:rgba(0,122,255,.1);color:var(--accent)}
.st-btn.danger{background:rgba(255,59,48,.1);color:#D70015}
.st-btn.gray{background:rgba(118,118,128,.12);color:var(--text)}
.copy-box{width:100%;box-sizing:border-box;font-size:11px;color:var(--text);background:rgba(118,118,128,.08);border:0;border-radius:8px;padding:8px;margin:6px 0;word-break:break-all;user-select:all;-webkit-user-select:all}
.empty code{background:rgba(0,0,0,.06);padding:2px 6px;border-radius:5px;color:var(--text)}
.toast{position:fixed;left:50%;bottom:36px;transform:translateX(-50%) translateY(20px);background:rgba(28,28,30,.9);color:#fff;padding:9px 16px;border-radius:999px;font-size:13px;opacity:0;pointer-events:none;transition:.2s;z-index:99;white-space:nowrap}
.toast.show{opacity:1;transform:translateX(-50%) translateY(0)}
</style>
</head>
<body>
<div class="top">
  <h1>选集播放</h1>
  <p>煮面音声合集 → SenPlayer · 数据由圈叉本机生成</p>
</div>
<div class="wrap" id="app"></div>
<div class="toast" id="toast"></div>
<script>
const DATA = ${jsonStr};
const INIT_UID = ${initUid};
const LAST_URL = ${lastUrl};
const LAST_POS = ${lastPos};
const STATS = ${statsJson};
let cur = INIT_UID || Object.keys(DATA)[0] || '';
let mediaType = localStorage.getItem('ye_mt') || 'video'; // video | audio
let orderAsc = localStorage.getItem('ye_asc') !== '0';
let backToList = localStorage.getItem('ye_back') !== '0';
let addSaveURL = localStorage.getItem('ye_saveurl') === '1';
let q = '';

function fmtDur(s){s=Math.round(s||0);const m=Math.floor(s/60),r=s%60;return m+':'+String(r).padStart(2,'0');}
function fmtHours(s){return (s/3600).toFixed(1)+' 小时';}
function escHtml(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function pickUrl(it){
  if(mediaType==='audio') return it.a || it.v || '';
  return it.v || '';
}
function extOf(u){
  const m = (u||'').split('?')[0].match(/\\.([a-z0-9]{2,4})$/i);
  return m ? m[1].toLowerCase() : (mediaType==='audio' ? 'mp3' : 'mp4');
}
function buildName(it, u){
  let t = String(it.t || '').replace(/[^\u4e00-\u9fa5a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20) || ('第' + it.n + '集');
  return String(it.n).padStart(3,'0') + '_' + t + '.' + extOf(u);
}
function senUrl(action, it, pos){
  const u = pickUrl(it);
  if(!u) return '';
  const nm = buildName(it, u);
  let url = 'senplayer://x-callback-url/' + action + '?url=' + encodeURIComponent(u) + '&name=' + encodeURIComponent(nm);
  if(action==='play'){
    if(pos && pos>0) url += '&position=' + Math.floor(pos);
    if(backToList) url += '&x-success=' + encodeURIComponent('http://ye.github.io/');
    if(addSaveURL) url += '&saveURL';
  }
  return url;
}
function saveOpts(){
  localStorage.setItem('ye_mt', mediaType);
  localStorage.setItem('ye_asc', orderAsc?'1':'0');
  localStorage.setItem('ye_back', backToList?'1':'0');
  localStorage.setItem('ye_saveurl', addSaveURL?'1':'0');
}
function toast(msg){
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(el._t); el._t = setTimeout(()=>el.classList.remove('show'),1600);
}
function copyUrl(u){
  if(!u) return;
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(u).then(()=>toast('链接已复制')).catch(()=>fallbackCopy(u));
  } else fallbackCopy(u);
}
function fallbackCopy(t){
  const ta=document.createElement('textarea');ta.value=t;ta.style.position='fixed';ta.style.opacity='0';
  document.body.appendChild(ta);ta.select();
  try{document.execCommand('copy');toast('链接已复制');}catch(e){toast('复制失败');}
  document.body.removeChild(ta);
}
window.playEp = function(n, resume){
  const list = DATA[cur] ? DATA[cur].items : [];
  const it = list.find(x=>x.n===n);
  if(!it) return;
  let u = senUrl('play', it, resume ? LAST_POS : 0);
  if(!u){ toast('该集暂无对应格式文件'); return; }
  window.location.href = u;
};
window.dlEp = function(n){
  const list = DATA[cur] ? DATA[cur].items : [];
  const it = list.find(x=>x.n===n);
  if(!it) return;
  const u = senUrl('download', it, 0);
  if(!u){ toast('该集暂无对应格式文件'); return; }
  window.location.href = u;
};
window.copyEp = function(n){
  const list = DATA[cur] ? DATA[cur].items : [];
  const it = list.find(x=>x.n===n);
  if(it) copyUrl(pickUrl(it));
};

function render(){
  const app = document.getElementById('app');
  const keys = Object.keys(DATA);
  if(!keys.length){
    app.innerHTML = '<div class="empty">还没有抓到合集哦<br>请先在「煮面音声」App 里打开一个合集页面<br>再回到这里刷新<br><br><button class="btn-sm" onclick="location.reload()">刷新列表</button></div>';
    return;
  }
  if(!DATA[cur]) cur = keys[0];
  const pack = DATA[cur];
  const all = pack.items || [];
  const nv = all.filter(x=>x.v).length, na = all.filter(x=>x.a).length;
  const totalDur = all.reduce((s,x)=>s+(x.d||0),0);

  let arr = all.filter(it => !q || it.t.toLowerCase().includes(q.toLowerCase()) || String(it.n)===q.trim());
  arr.sort((a,b)=>{
    if(a.top!==b.top) return (a.top?-1:1);
    return orderAsc ? (a.n-b.n) : (b.n-a.n);
  });

  let chipsHtml = '<div class="chips">';
  keys.forEach(k=>{
    const c = DATA[k];
    chipsHtml += '<button class="chip'+(k===cur?' on':'')+'" data-c="'+escHtml(k)+'">'+escHtml(c.name)+' ('+c.items.length+')</button>';
  });
  chipsHtml += '</div>';

  const headUrl = pack.head ? pack.head + '?imageMogr2/thumbnail/240x/quality/80' : (all[0] && all[0].p ? all[0].p + '?imageMogr2/thumbnail/240x/quality/80' : '');
  const heroHtml = '<div class="card hero-album">' +
    (headUrl ? '<img class="h-img" src="' + headUrl + '" alt="" referrerpolicy="no-referrer">' : '') +
    '<div class="h-info"><div class="h-name">' + escHtml(pack.name) + '</div>' +
    (pack.remark ? '<div class="h-remark">' + escHtml(pack.remark) + '</div>' : '') +
    '<div><span class="h-tag" style="background:rgba(0,122,255,.1);color:#007AFF">' + all.length + ' 集</span>' +
    (pack.isBuy === 0 ? '<span class="h-tag" style="background:rgba(255,149,0,.14);color:#B25000">未解锁</span>' : '<span class="h-tag" style="background:rgba(52,199,89,.12);color:#248A3D">已解锁</span>') +
    '</div></div></div>';

  app.innerHTML =
    chipsHtml +
    heroHtml +
    '<div class="card">' +
      '<div class="seg">' +
        '<button data-mt="video" class="'+(mediaType==='video'?'on':'')+'">视频 MP4 ('+nv+')</button>' +
        '<button data-mt="audio" class="'+(mediaType==='audio'?'on':'')+'">纯音频 MP3 ('+na+')</button>' +
      '</div>' +
      '<div class="row2">' +
        '<input class="search" id="qInput" type="search" placeholder="搜索标题关键词或序号" value="'+escHtml(q)+'">' +
        '<button class="btn-sm" id="ascBtn">'+(orderAsc?'正序 ↑':'倒序 ↓')+'</button>' +
      '</div>' +
      '<div class="opt-line">' +
        '<label style="display:flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" id="backChk" '+(backToList?'checked':'')+' style="accent-color:#007AFF">退出 SenPlayer 自动返回本页</label>' +
        '<button class="btn-sm" style="height:30px;background:rgba(0,122,255,.1);color:var(--accent)" id="refreshBtn">刷新最新</button>' +
      '</div>' +
      '<div class="opt-line" style="margin-top:7px">' +
        '<label style="display:flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" id="saveUrlChk" '+(addSaveURL?'checked':'')+' style="accent-color:#007AFF">播放时顺手存入 SenPlayer 的 URL 列表</label>' +
        '<button class="btn-sm" style="height:30px;background:rgba(118,118,128,.1);color:var(--text)" id="m3uBtn">在 SenPlayer 内选集</button>' +
      '</div>' +
    '</div>' +
    '<details class="card store-card" style="padding:11px 13px">' +
      '<summary>本地数据与存储管理</summary>' +
      '<div style="margin-top:7px">缓存合集 <b>'+STATS.albums+'</b>/12 个 · 共 <b>'+STATS.items+'</b> 集 · 约占 <b>'+STATS.kb+' KB</b></div>' +
      '<div style="font-size:11.5px;margin-top:2px">存放位置：圈叉自带本地键值库（$prefs），不存 iCloud；登录态 '+(STATS.hasAuth?'已缓存在本机（用于刷新最新）':'未缓存')+'。</div>' +
      '<div class="store-btns">' +
        '<button class="st-btn gray" id="delCurBtn">删除当前合集缓存</button>' +
        '<button class="st-btn danger" id="clearAllBtn">清空全部记录(含登录态)</button>' +
      '</div>' +
    '</details>' +
    '<div class="meta"><span>'+escHtml(pack.name)+' · 显示 '+arr.length+'/'+all.length+' 集</span><span>总时长 '+fmtHours(totalDur)+'</span></div>' +
    (arr.length ? arr.map(it=>{
      const u = pickUrl(it);
      let hl = false;
      if(LAST_URL && it.v && LAST_URL.split('?')[0] === it.v.split('?')[0]) hl = true;
      const posBtn = (hl && LAST_POS > 5) ? '<button class="b dl" style="flex:0 0 88px" onclick="playEp('+it.n+',true)">续播 '+fmtDur(LAST_POS)+'</button>' : '';
      const thumbSrc = it.p ? it.p + '?imageMogr2/thumbnail/240x/quality/75' : '';
      const thumbHtml = thumbSrc
        ? '<div class="thumb-box"' + (u ? ' onclick="playEp(' + it.n + ',false)"' : '') + '><img src="' + thumbSrc + '" alt="" loading="' + (orderAsc ? (it.n <= 10 ? 'eager' : 'lazy') : (all.length - it.n < 10 ? 'eager' : 'lazy')) + '" referrerpolicy="no-referrer">' + '<span class="t-dur">' + fmtDur(it.d) + '</span>' + '</div>'
        : '<div class="no-thumb">♪</div>';
      const mainInfo = '<div class="tt">' + (it.top?'<span class="top-tag">置顶</span>':'') + escHtml(it.t) +
            '<div class="tinfo">第 ' + (orderAsc ? it.n : all.length - it.n + 1) + ' 集' + (u?'':' · 纯文字帖') + (hl && LAST_POS>5?' · 看到 '+fmtDur(LAST_POS):'') + '</div>' +
          '</div>';
      return '<div class="row'+(hl?' hl':'')+'">' +
        '<div class="r-top">' +
          thumbHtml +
          mainInfo +
        '</div>' +
        (u ? '<div class="btns">' +
          posBtn +
          '<button class="b play" onclick="playEp('+it.n+',false)">'+(mediaType==='audio' && !it.a ? '▶ 播视频音轨' : '▶ 播放')+'</button>' +
          '<button class="b dl" onclick="dlEp('+it.n+')">下载</button>' +
          '<button class="b cp" onclick="copyEp('+it.n+')">复制</button>' +
        '</div>' : '') +
      '</div>';
    }).join('') : '<div class="empty">没有找到匹配的集数</div>');

  app.querySelectorAll('.chip').forEach(b=>{
    b.addEventListener('click',()=>{ cur = b.getAttribute('data-c'); q=''; render(); });
  });
  app.querySelectorAll('[data-mt]').forEach(b=>{
    b.addEventListener('click',()=>{ mediaType = b.getAttribute('data-mt'); saveOpts(); render(); });
  });
  document.getElementById('ascBtn').addEventListener('click',()=>{ orderAsc=!orderAsc; saveOpts(); render(); });
  document.getElementById('backChk').addEventListener('change',e=>{ backToList=e.target.checked; saveOpts(); });
  document.getElementById('saveUrlChk').addEventListener('change',e=>{ addSaveURL=e.target.checked; saveOpts(); });
  document.getElementById('m3uBtn').addEventListener('click',()=>{
    const vUrl = 'http://ye.github.io/m3u.m3u?t=video&c=' + encodeURIComponent(cur);
    const aUrl = 'http://ye.github.io/m3u.m3u?t=audio&c=' + encodeURIComponent(cur);
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:80;display:flex;align-items:center;justify-content:center;padding:20px';
    overlay.innerHTML = '<div style="background:#fff;border-radius:18px;padding:18px;max-width:100%;width:360px;max-height:82vh;overflow:auto">' +
      '<div style="font-weight:700;font-size:16px;margin-bottom:6px">导入到 SenPlayer 内选集</div>' +
      '<div style="font-size:12.5px;color:#6C6C70;line-height:1.55">把当前合集作为播放列表导入 SenPlayer（IPTV），之后就能在 SenPlayer 里面直接换集、上下集切换和自动连播。</div>' +

      '<div style="margin-top:12px;padding:12px;background:rgba(0,122,255,.07);border-radius:12px">' +
        '<div style="font-weight:700;font-size:13.5px;margin-bottom:8px">方式 1：视频列表（有声画面）</div>' +
        '<button class="b play" style="width:100%;margin-bottom:8px" data-go="'+vUrl+'">① 复制列表并打开 SenPlayer</button>' +
        '<button class="b cp" style="width:100%;background:#fff;color:var(--text)" data-copy="'+vUrl+'">只复制地址（手动粘贴）</button>' +
      '</div>' +

      '<div style="margin-top:10px;padding:12px;background:rgba(118,118,128,.08);border-radius:12px">' +
        '<div style="font-weight:700;font-size:13.5px;margin-bottom:8px">方式 2：纯音频列表（只听 MP3 更省电）</div>' +
        '<button class="b dl" style="width:100%;margin-bottom:8px" data-go="'+aUrl+'">① 复制音频列表并打开 SenPlayer</button>' +
        '<button class="b cp" style="width:100%;background:#fff;color:var(--text)" data-copy="'+aUrl+'">只复制音频列表地址</button>' +
      '</div>' +

      '<div style="font-size:12.5px;color:#3A3A3C;line-height:1.7;margin-top:12px;background:#F2F2F7;padding:11px 12px;border-radius:10px">' +
        '<b>在 SenPlayer 里粘贴一次即可：</b><br>' +
        '1. 点上面的「复制并打开 SenPlayer」后，地址已进剪贴板。<br>' +
        '2. 在 SenPlayer 首页/底部找到 <b>IPTV</b> 入口。<br>' +
        '3. 点右上角 <b>「+」/ 添加订阅 / 添加播放列表</b>。<br>' +
        '4. 名称填「'+escHtml(pack.name).slice(0,14)+'」，地址长按粘贴，保存。<br>' +
        '5. 点进刚加的这个列表 → 点任意一集播放，之后就能在播放器菜单里直接选集了！' +
        '<div style="color:#B25000;margin-top:6px;font-size:11.5px">注：粘贴订阅的那一瞬间需保持圈叉运行；导入后播放每一集走独立直链，正常使用不依赖列表网页。</div>' +
      '</div>' +
      '<button class="st-btn gray" style="width:100%;margin-top:12px;padding:11px" id="closeM3u">关闭</button>' +
    '</div>';
    document.body.appendChild(overlay);
    overlay.querySelector('#closeM3u').addEventListener('click',()=>overlay.remove());
    overlay.addEventListener('click',(ev)=>{ if(ev.target===overlay) overlay.remove(); });
    overlay.querySelectorAll('[data-copy]').forEach(b=>{
      b.addEventListener('click',()=>copyUrl(b.getAttribute('data-copy')));
    });
    overlay.querySelectorAll('[data-go]').forEach(b=>{
      b.addEventListener('click',()=>{
        const link = b.getAttribute('data-go');
        copyTextSilent(link);
        b.textContent = '已复制！正在打开 SenPlayer…';
        setTimeout(()=>{ location.href = 'senplayer://'; }, 250);
      });
    });
  });
  function copyTextSilent(t){
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t); else fallbackCopy(t); } catch(e) {}
  }
  document.getElementById('delCurBtn').addEventListener('click',()=>{
    if(confirm('确定删除「'+(DATA[cur]?DATA[cur].name:'')+'」在本地的缓存吗？（不影响 App，重新进合集可再拉）')){
      location.href = 'http://ye.github.io/?del=' + encodeURIComponent(cur);
    }
  });
  document.getElementById('clearAllBtn').addEventListener('click',()=>{
    if(confirm('确定清空所有缓存的合集列表，以及本机缓存的登录态吗？')){
      location.href = 'http://ye.github.io/?clear=all';
    }
  });
  document.getElementById('refreshBtn').addEventListener('click',()=>{
    const btn = document.getElementById('refreshBtn');
    btn.textContent = '拉取中…';
    location.href = 'http://ye.github.io/?refresh=1&c=' + encodeURIComponent(cur);
  });
  const qi = document.getElementById('qInput');
  qi.addEventListener('input', e=>{
    const pos = e.target.selectionStart;
    q = e.target.value;
    render();
    const nq = document.getElementById('qInput');
    nq.focus();
    try{ nq.setSelectionRange(pos, pos); }catch(err){}
  });
}
render();
</script>
</body>
</html>`;
}

/* ---------------- 入口路由 ---------------- */
(function main() {
  const exec = ($environment && $environment.executor) || '';
  const reqUrl = ($request && $request.url) || '';

  if (exec === 'rewrite-echo-response' || reqUrl.indexOf('://ye.github.io/') !== -1) {
    try {
      const p = ($request && $request.path) || '';
      const qIdx = p.indexOf('?');
      const qObj = qIdx !== -1 ? parseQueryString(p.slice(qIdx + 1)) : {};

      // 1) M3U 播放列表接口（供 SenPlayer IPTV 订阅拉取）
      if (p.indexOf('/groups.m3u') === 0) {
        renderGroupsM3U(qObj);
        return;
      }
      if (p.indexOf('/m3u.m3u') === 0 || p.indexOf('/playlist.m3u') === 0) {
        renderM3U(qObj);
        return;
      }
      // 2) 存储清理操作
      if (qObj.clear === 'all' || qObj.del) {
        handleStorageAction(qObj);
        return;
      }
      // 3) 在线刷新合集
      if (qObj.refresh === '1' && $task && $task.fetch) {
        handlePageRefresh({ c: qObj.c || getPref(LAST_KEY, '') });
        return;
      }
    } catch (e) { console.log('[YePlayer] echo route err: ' + e); }
    renderPage();
    return;
  }

  // 手动在 QuanX 脚本编辑器里运行时（无 $request），渲染当前缓存的选集页便于预览
  if (!$request && !exec) {
    renderPage();
    return;
  }

  if (reqUrl.indexOf('/circleArticle/queryUserArticleListPageV2') !== -1 || exec === 'rewrite-response-body') {
    handleCircleList();
    return;
  }

  $done({});
})();
