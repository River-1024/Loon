// 煮面音声：只上报合集内部 ID。请从自己的管理后台复制带专用密钥的本地规则。
const admin = 'https://sub.102444.best/';
(async () => {
  let timer;
  try {
    const request = typeof $request === 'undefined' ? null : $request;
    if (!request || !/^https:\/\/gdoy\.top\/api\/v2\/circle\/circleArticle\/queryUserArticleListPageV2(?:\?|$)/.test(request.url)) return;
    const key = String(($environment.variables || {}).reportKey || '');
    if (!/^[0-9a-f]{48}$/.test(key)) return;
    // Extract the digits as text, even when the JSON field is not quoted.
    const text = typeof request.body === 'string' ? request.body : '';
    const m = /"circleUid"\s*:\s*(?:"([0-9]{18,22})"|([0-9]{18,22})(?=\s*[,}]))/.exec(text);
    if (!m) return;
    const uid = m[1] || m[2];
    const pref = 'ye.id.report.last.v1';
    try {
      const last = JSON.parse($prefs.valueForKey(pref) || '{}');
      if (last.uid === uid && Date.now() - last.time < 10000) return;
    } catch (_) {}
    const reply = await Promise.race([
      $task.fetch({url: 'http://8.148.76.137/api/id-report', method:'POST', headers:{'Content-Type':'application/json','X-Ye-Report-Key':key}, body:JSON.stringify({id:uid}), opts:{redirection:false}}),
      new Promise(resolve => {timer = setTimeout(() => resolve(null), 3000);})
    ]);
    if (!reply || Number(reply.statusCode) !== 200 || !JSON.parse(reply.body || '{}').ok) throw new Error('upload');
    try { $prefs.setValueForKey(JSON.stringify({uid,time:Date.now()}),pref); } catch (_) {}
    $notify('煮面音声 · 已上报合集 ID',uid,'打开管理后台',{'open-url':admin});
  } catch (_) {
    try { $notify('煮面音声 · ID 上报失败','','原 App 请求不受影响',{'open-url':admin}); } catch (_) {}
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    $done({});
  }
})();
