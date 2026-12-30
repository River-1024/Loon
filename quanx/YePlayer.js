/*
 * 煮面音声 · 原片订阅管理后台 & SenPlayer 选集（Quantumult X）v7
 *
 * v7 核心升级：视频一律使用【作者上传的原片直链】（COS 原始 MOV/MP4，最高画质原码率），不再使用 MP4-1280 压缩转码流。
 *
 * 核心机制：
 * 1. 在「煮面音声」App 里进入任意合集，自动拉全该合集所有分页，把转码 videoUrl 解析为原片直链后存入本地缓存并弹通知。
 * 2. 管理后台地址（开 QuanX 时显示本机管理后台）：http://sub.102444.best/ （纯 HTTP 本地拦截，无需 MITM 证书） ：勾选要同步的合集、改分组名、调顺序、选原片视频或纯音频。
 *    点「更新到订阅」后，写入独立的「已发布订阅」存储；可一键同步到 GitHub 私有仓库（River-1024/loon-quanx）备份。
 * 3. 固定订阅地址（SenPlayer 里填静态订阅地址，后台顶部可复制）：
 *    静态地址由 $prefs 私有配置读取；同时保留 https://sub.102444.best/sub.m3u 作为本机实时预览地址。
 *    点「更新到订阅」会同时更新本机与服务器上的静态订阅。
 */

const CACHE_KEY = 'ye.circle.cache.v1';
const SUB_KEY = 'ye.sub.published.v1';
const LAST_KEY = 'ye.circle.last.v1';
const NOTICE_TS_KEY = 'ye.circle.notifyts.v1';
const AUTH_KEY = 'ye.auth.v1';
const GH_TOKEN_KEY = 'ye.gh.token.v1';
const STATIC_PUSH_KEY = 'ye.static.push.key.v1';
const STATIC_SUB_URL_PREF = 'ye.static.sub.url.v1';
const ADMIN_SUB_DOMAIN = 'sub.102444.best';
const PUBLIC_STATIC_PUSH_URL = 'https://sub.102444.best/api/ye-push-sub';

function getStaticSubUrl() {
  const u = getRawPref(STATIC_SUB_URL_PREF, '');
  return u || ('https://' + ADMIN_SUB_DOMAIN + '/（尚未配置静态订阅地址，点此同步）');
}
const ORIG_MAP_KEY = 'ye.orig.map.v1';

const GH_REPO = 'River-1024/loon-quanx';
const GH_DATA_PATH = 'data/subscription.json';
const PAGE_BASE = 'http://sub.102444.best';
const API_LIST = 'https://gdoy.top/api/v2/circle/circleArticle/queryUserArticleListPageV2';
const API_INFO = 'https://gdoy.top/api/v2/circle/circle/getCircleIntroduceByCircleUidV22?uid=';

/* 内置已实测验证的原片索引：键为 "<YYYYMM>/<可选作者目录>/<扩展名>"，值为逗号分隔的 UUID 列表 */
const BUILTIN_ORIG_INDEX = {
  "202509/.MOV":"704847b0-9748-11f0-a4b3-b716ab767edd,404935e0-9411-11f0-8cd7-9781ed10579f,9a63f490-91b7-11f0-8a32-e7820d790b1b,0b18adb0-97ef-11f0-8436-61c22fc7012e,5f3cbee0-90f1-11f0-8a32-e7820d790b1b,10cc7490-91b8-11f0-8a32-e7820d790b1b,d52ad0c0-966d-11f0-9272-cd182a69e3bc,2abe0200-9344-11f0-98bc-83a314412263,25d04a60-97f3-11f0-87d8-a59efbca32ba,9e717310-9413-11f0-8cd7-9781ed10579f,1adb92b0-966b-11f0-9272-cd182a69e3bc,3e250950-9340-11f0-98bc-83a314412263,c4a28180-9744-11f0-a4b3-b716ab767edd,13100690-90f5-11f0-8a32-e7820d790b1b,fc704370-90ed-11f0-af59-a5b47405c20f,b2d9aa80-97f0-11f0-8436-61c22fc7012e",
  "202510/.MOV":"123d5740-b2b5-11f0-a9cc-810024b34856,56f29710-a87e-11f0-bdf9-83e90e82c614,bb119270-b51f-11f0-adb1-3f7e5eb6a2f1,bd5e6d10-af97-11f0-a4a5-09ab70d94395,7f5396d0-b1ef-11f0-a0f3-a37466b6719a,7e98bda0-a53e-11f0-9e72-e5b7bc51d8e7,24af6360-af94-11f0-abf0-650586232bc2,d3223a90-a3d6-11f0-87be-27228d0d6bee,8438f090-a61a-11f0-8c51-c16393330285,aa0e6ff0-b51c-11f0-adb1-3f7e5eb6a2f1,bc729cf0-a885-11f0-84b1-5fd9021f2881,ab13f9b0-ab03-11f0-9bb6-27303becd8ed,dc9a90e0-a23c-11f0-bd9b-c942bd104f9f,f80c8cc0-9e36-11f0-9d67-377090ed920d,db1e0a60-a239-11f0-bd9b-c942bd104f9f,6f33f9f0-ac6f-11f0-ac7c-7386ca1068e9,40dd4c20-b519-11f0-adb1-3f7e5eb6a2f1,8bd6ecc0-b061-11f0-94cd-9d2cd5caf843,3f9a0bd0-9f22-11f0-bd56-79e6f2739b22,4099c700-a882-11f0-bdf9-83e90e82c614,a2939ab0-af8c-11f0-bf5d-0732503d2ddf,124cb730-b05d-11f0-8cf2-a50d18dce2c9,cc52c550-a53d-11f0-9e72-e5b7bc51d8e7,822e26b0-b1f2-11f0-8812-0b6e1b9693db,ef596bd0-a61e-11f0-9a01-9dcc5c0c7373,7da65dc0-a161-11f0-8ef9-7b1181c5a1fd,c99c1170-a166-11f0-bbd3-25a378be6ff0,77981ea0-b5ed-11f0-8536-45f5d3143aa6,9b5b5070-9e3a-11f0-9d67-377090ed920d,69870270-ac67-11f0-a92d-af2e3273ea5d,79f8e920-a622-11f0-9a01-9dcc5c0c7373,9de034c0-ac6b-11f0-a92d-af2e3273ea5d,8ad85980-b5e8-11f0-9265-8d9f057c3e91,83850940-9f1c-11f0-bd56-79e6f2739b22,1e725280-a889-11f0-84b1-5fd9021f2881,80c0b0c0-b2b2-11f0-95c7-77d49256fb2d,ea873890-a163-11f0-bbd3-25a378be6ff0,78fbc800-b516-11f0-bca6-05b388696977,228f6d50-a3d2-11f0-87be-27228d0d6bee",
  "202511/.MOV":"62c80890-be90-11f0-b1c4-8b9cf4d7db36,06817810-bceb-11f0-b784-372613a32767,e3376170-cbd7-11f0-b5a9-719b336b6883,07d83320-b6c4-11f0-93b6-075693c4efba,a97cbc30-bcfc-11f0-be30-bbd3644bf9a2,89f0c530-b844-11f0-a0b5-ab2f094c90d2,b01ddb10-b84b-11f0-b490-17e94dedd866,b4c63b50-b6c8-11f0-93b6-075693c4efba,e4acda10-c4ea-11f0-849e-133e43e09631,2f73d900-cb57-11f0-9ed4-77c1aef018cf,042c0b00-baa9-11f0-8d00-a99bbbde85e5,aaaa8080-c8b2-11f0-9b24-6576d8057515,826f5210-bf5e-11f0-8b47-2b11dfcd6bbe,eb333020-bab6-11f0-a459-3fa3da65cf13,b2c51da0-c8af-11f0-9b24-6576d8057515,dce9ce10-b850-11f0-b490-17e94dedd866,95591c40-cb51-11f0-8bb0-6f7575231eb5,845c84b0-bc40-11f0-b28f-4325faba09d3,378646a0-c4ef-11f0-849e-133e43e09631,fa90c2e0-c744-11f0-a7fb-f9674c57a309,2667cfc0-c4f3-11f0-ab84-23bf54fba5e4,428b8d20-c748-11f0-a7fb-f9674c57a309,5abed510-cbcf-11f0-b5a9-719b336b6883,7d1bfe20-c018-11f0-86ff-632a6f05fb75,bc22e670-c288-11f0-8a06-1d95b94fcd39,41f94e80-c282-11f0-93a0-5decce502d8f,906560f0-c038-11f0-a05c-5fac041781cd,68056f30-bc44-11f0-b28f-4325faba09d3,06a2c490-ca45-11f0-b33a-f1975fee64de,99e450a0-bab1-11f0-a459-3fa3da65cf13,64a15b90-baa2-11f0-b09e-a76ca1e80b19,81782920-c285-11f0-93a0-5decce502d8f",
  "202512/.MOV":"e26c8380-e124-11f0-8288-c3f9d46bad2e,0b931f60-d4ac-11f0-8451-d716a8127c10,4b5a85a0-cfd6-11f0-8d18-9fdb3bfeef3d,064cbc90-d31d-11f0-b956-f3c328ad39de,0472c0c0-d4af-11f0-8451-d716a8127c10,42622ea0-e451-11f0-a9ed-fd4630c6a72b,31d43d80-dac9-11f0-83e2-21d51ea7d191,dcb621e0-dec6-11f0-bb42-dbada8085a8e,484c0bd0-d626-11f0-8c0f-a97f76256411,136c4d70-debf-11f0-9ed2-79608fadccaf,e35ec0b0-e03d-11f0-aca0-d578dc726c47,a2649380-d630-11f0-810a-05a9ded11bdc,e29e0240-d317-11f0-b956-f3c328ad39de,0c07bb40-dc90-11f0-9a12-436e5a4ec497,df821ed0-dac3-11f0-839f-db565a97461a,325299b0-dc94-11f0-b0b3-898685fae13a,566843f0-e2bf-11f0-81a9-4342b3cae462,5dd7deb0-dec4-11f0-9ed2-79608fadccaf,44eb5a20-cfcf-11f0-9d96-dd4b582257aa,ff406f20-cfd2-11f0-9d96-dd4b582257aa,4325be10-e122-11f0-8288-c3f9d46bad2e,e4ff7330-ddde-11f0-b272-753821b12ee2,fb74dfd0-cfe0-11f0-8d18-9fdb3bfeef3d,6b9f7310-e44a-11f0-a9ed-fd4630c6a72b,4b5e0b40-cfda-11f0-8d18-9fdb3bfeef3d",
  "202512/.MP4":"933ff120-d9b3-11f0-a407-29207c46b2f7,cff236d0-d59b-11f0-8ce8-eb6f12c651cc,d9404be0-da6f-11f0-9cdd-ebd771528f84,c432ad30-df18-11f0-984c-0727a28f6dec,ef34d330-de4d-11f0-b8c3-abde127e6ebb,2cf40b90-d4d1-11f0-a46e-85b544dbb297,2e8e3360-dbff-11f0-8866-9d3c05eb4184,255d7890-e498-11f0-8b75-31a5f0fd8a65,f096e860-db25-11f0-9c4c-7fa472892949,de81b610-e498-11f0-8b75-31a5f0fd8a65,2e7442f0-d9b3-11f0-a407-29207c46b2f7,50f95d30-da6f-11f0-9ed0-25d86f8c2a65,7a2baef0-e60a-11f0-b05b-ddec15e9c846,06332950-cf68-11f0-becb-6fe2147ab36a,ca52c840-d8d2-11f0-8e89-597e18da73eb,36cba2f0-d476-11f0-a5c0-5dcb89de2251,c4cf9e00-d758-11f0-8bc5-0ba5a71f0d27,40f0bcf0-d81f-11f0-87f7-5b273197596d,2f76a590-d683-11f0-843a-7bbf47545368,76ce06b0-db22-11f0-9c4c-7fa472892949,cbdc8bc0-d4d0-11f0-a46e-85b544dbb297,4df01c60-d820-11f0-87f7-5b273197596d,7c92f700-dd6f-11f0-b3df-e56419cd6c22,dfc87a70-da72-11f0-9cdd-ebd771528f84,6fb33470-d1b0-11f0-8501-91b5288fa471,7f0c77f0-dd6e-11f0-b3df-e56419cd6c22,6ca64360-d8d3-11f0-8e89-597e18da73eb,28ff72a0-d75f-11f0-9e29-47a37c28c37f,14c746f0-dcb9-11f0-aef9-611a92e63c35,f22cd940-df18-11f0-984c-0727a28f6dec,4b0d10c0-d59b-11f0-8ce8-eb6f12c651cc,1c896b40-dbef-11f0-8aa8-23f75f4104c9,ab5c97b0-d682-11f0-843a-7bbf47545368,67dae720-de4e-11f0-b8c3-abde127e6ebb,f7b429e0-dcbb-11f0-aef9-611a92e63c35,c6e16580-dff4-11f0-a8fe-f3783251d428,8f463090-d0e7-11f0-9e2b-f16fcb96c645,34429b40-dff4-11f0-a8fe-f3783251d428,79677f20-e60b-11f0-88fb-8191ae077401",
  "202601/.MOV":"9d545bd0-e8ed-11f0-9da6-3773ac0161ea,16bf6d90-e766-11f0-9f3e-e9deab4624a6,1992b280-f282-11f0-8d1b-71e4b8e1e0f3,c49c0c90-e9bc-11f0-b527-6b0e3e354568,b03f0550-fd70-11f0-a3bf-c7a87f668880,18cea870-f3f1-11f0-b537-27103eeafe1d,3ee7dfd0-f195-11f0-8f7f-ffd1aba765e3,c7fe7e10-eb54-11f0-938c-89b904317744,d8228950-fd6d-11f0-a826-5110afa0218b,efdd54d0-ee8b-11f0-b903-fdb65eec03a8,1db4a010-f662-11f0-b45b-99f0030ee8c0,b5393ae0-f3f1-11f0-b537-27103eeafe1d,21e44130-f19a-11f0-8f7f-ffd1aba765e3,4ad503e0-eb5f-11f0-938c-89b904317744,e5d87090-f283-11f0-8d1b-71e4b8e1e0f3,fefbf710-f669-11f0-b45b-99f0030ee8c0,71e245d0-ed01-11f0-8d25-f77e8d467783,2020ef20-e9bf-11f0-8673-5b24648b8d54,88ce3790-ee91-11f0-a3cf-9717897f337c,370c58c0-e8eb-11f0-b2ad-919b64e19064,19d61d90-f737-11f0-924d-c372997b12a5,2554e860-fe47-11f0-90c2-65bfd632f12f,dc532e80-f197-11f0-8f7f-ffd1aba765e3,a780e920-e762-11f0-a1bd-17e9307f2703,e067d180-f72b-11f0-b7c1-1b193059ca4b,ebfdce30-f732-11f0-924d-c372997b12a5,4a03ec20-f72f-11f0-b7c1-1b193059ca4b,47622bb0-ed09-11f0-8d25-f77e8d467783,b5037420-f19c-11f0-8f7f-ffd1aba765e3,e43159a0-f26a-11f0-bec7-bb112a03259e,7a3e69e0-fe43-11f0-90c2-65bfd632f12f,ed697710-eb48-11f0-938c-89b904317744,c5efbb00-ed04-11f0-8d25-f77e8d467783,1cc95650-f60d-11f0-aedc-2b32916c00f1",
  "202601/.MP4":"acc757b0-f2d0-11f0-99cc-b33a985284e2,f4893e20-ec71-11f0-9789-05ff37c31f32,cb45be50-eecc-11f0-b4d9-ed59acf84f92,3cfd2130-eace-11f0-8d9c-ed0f1e57e464,390ca8e0-eb99-11f0-af0e-2938b613c5c3,526f27a0-f205-11f0-a144-13bf1b2abb84,cd5c73e0-eecd-11f0-b4d9-ed59acf84f92,e55e8c70-ed2f-11f0-9701-e19ddb97756f,ab67a2c0-f132-11f0-bb2f-3d89b9f54ee7,c5d71d90-eacd-11f0-8d9c-ed0f1e57e464,be230850-ec6e-11f0-9232-ab5e09aaa7cc,312d3cd0-eb98-11f0-af0e-2938b613c5c3,84c19880-fd01-11f0-88fe-8d9379c65aef,12b548a0-fdaf-11f0-a842-0fd2bc007e8f,58123fa0-ef92-11f0-a492-49851d0d2240",
  "202602/.MOV":"27342e60-0497-11f1-ac79-7d6a6f8bad0f,0c264c10-090c-11f1-b6bb-61790a290740,85dc92b0-0215-11f1-ba90-cd46d6110dc5,66e35170-02d1-11f1-a906-6b61dd2262a3,305eb350-0912-11f1-b7f2-e7c989522c3d,2d8290e0-ff0b-11f0-9e0b-f74560bb085c,529e9580-0560-11f1-9359-6bc50606be1b,680aa590-ffbf-11f0-bb0e-15f7fccde52a,14b921a0-0212-11f1-9a0e-735e6f3e6e74,94dfd890-008e-11f1-b125-87995586103b,6234e040-0460-11f1-b91a-d7376e93f210,c11478f0-02d5-11f1-ae8a-ab756a420088,46232030-0f30-11f1-adf7-217e8efaf20e,bc5e4410-0f2f-11f1-adf7-217e8efaf20e,f99a6640-ffbe-11f0-8d8d-9f54a80306db",
  "202602/.MP4":"95534540-ff59-11f0-a3ba-63cc39c950f0,ddab9a90-09a9-11f1-a8b6-9b642ead0295,b8900150-03e7-11f1-894b-857d83106508,d5a42ce0-00d0-11f1-a1e5-5963ea6b9a61,1f78a1c0-0298-11f1-aa70-11393897c547,918fd220-031e-11f1-a27b-1ba26ef4d6b1,288a1840-fff3-11f0-9495-431024594702,6dcb3f70-03d5-11f1-b481-259b61ff4b67,0b77d4e0-ff4e-11f0-a3ba-63cc39c950f0",
  "202603/.MOV":"b0e9ae40-2301-11f1-9586-412e4ec09b12,a0a2ebc0-19db-11f1-8f85-a57da7249705,4a41c6d0-2a24-11f1-a46c-110a5e281866,b01ffb50-1ccf-11f1-8304-eb9355e4d8b3,673dfc90-24a7-11f1-8b60-954d2eb89fbf,5f274300-17a4-11f1-8383-733decea6364,36bb99f0-1e4f-11f1-be35-a1511b876a2d,f252af80-1ccb-11f1-8304-eb9355e4d8b3,155ea180-1a5d-11f1-8f85-a57da7249705,4098cb40-2305-11f1-8b03-db8f7791853e,8d249200-1815-11f1-ab0f-3bedd97e5f9e,8702d8d0-2307-11f1-8b03-db8f7791853e,0e6cdc90-20b9-11f1-a456-93a87489d615,e43070b0-1684-11f1-a4e2-d790b8d08037,8de65e40-1e5e-11f1-8bf1-911f96025283,a34ea040-19da-11f1-ac2f-d94129d60abf,013e0540-1ee2-11f1-843a-63e9ad3fe0b3,1ad31f60-2322-11f1-9c3a-176c71dadbdf,263604b0-1c03-11f1-873c-eb20372a7c8b,2b8e8290-1684-11f1-a4e2-d790b8d08037,8e003a50-288f-11f1-8f32-d1845e203ebf,1d3e5630-20b5-11f1-8e45-174c663ced09,24eb8dd0-1cc8-11f1-a0a3-4fca88cacf6a,82912d00-27cc-11f1-8c51-898325af6977,c9dfe640-1c3e-11f1-a841-19eaa4ee4bf7,df3d60c0-1a55-11f1-8f85-a57da7249705,f0923960-24a3-11f1-aba7-c12b46c0db15,19e22e20-1689-11f1-95b8-eb59bdd57e25,c26837c0-2303-11f1-87ad-931a684af903,f554b7c0-1ff3-11f1-bc76-8d30ebc30aa0,3fb66b20-2953-11f1-b91b-1f791ce1f54c",
  "202603/.MP4":"09c0ceb0-2b43-11f1-a51c-eb721d0cd5da,53097fd0-2950-11f1-b91b-1f791ce1f54c,c5c4b490-2a27-11f1-a46c-110a5e281866,12b8c360-2896-11f1-8f32-d1845e203ebf,51e90e80-2c2b-11f1-9d3b-a9af140889dc,523c6a50-2d0a-11f1-9a14-7d786873e5dc",
  "202604/.MOV":"90ac7ef0-345e-11f1-afb5-3d7b859f9e3f,1146c330-2d80-11f1-af71-63dc51a8a0d2,7fa5c230-3f4c-11f1-ae38-2d86d61bccb9,208f8d00-338d-11f1-8816-b920c029b0f8,f06a5f00-345a-11f1-9054-81e8c2c3d77d,fd6bd780-2d9b-11f1-a38a-cd40b6c78413,3998f750-3dbf-11f1-87fb-a518376655a1,f4aa04a0-32d2-11f1-b87b-f364817a025c,70f0e350-3dc6-11f1-bdd6-c99a14776f82,7ad32310-401e-11f1-86dc-4b4e4b248aca,33b209b0-3849-11f1-8c24-cd6eed49b8fa,25984260-32de-11f1-98e6-d58197c3224e,fab8cd50-3b00-11f1-906d-b95fc6035e68,709634a0-3b5f-11f1-9cb7-1b768971da47,2a0097a0-3525-11f1-8580-8551e8ca4c86,b37518a0-345b-11f1-9054-81e8c2c3d77d,afa65a30-3457-11f1-9054-81e8c2c3d77d,bf921b40-42ea-11f1-ac4d-5d203b2cf875,0091aa90-2d86-11f1-97a8-f5574d0f38b1",
  "202604/.MP4":"948306d0-2ed6-11f1-a2bf-ff5b4a5d85d3,ee3952b0-2e0e-11f1-97d1-f38ed503295f,bdd07780-3849-11f1-8c24-cd6eed49b8fa,0b697bf0-3844-11f1-8d27-fb4c051f169a,3ab50ac0-2ece-11f1-b1d4-7d427be0e813,9b1dae30-441d-11f1-bc75-edec159a00fd,03a05540-32d8-11f1-b87b-f364817a025c,2fb15620-3521-11f1-8407-23c0ca01e37a,d23eb2d0-3afc-11f1-906d-b95fc6035e68,e2462660-306e-11f1-a6b2-0f3afaa167f8,c8fa8060-2fa7-11f1-a24c-ad453ed2144a,a3432b60-4357-11f1-b271-b1b5035b16ab,c8843540-3394-11f1-9d87-e3ccd550954d,d537a620-2e88-11f1-992f-89162229b1df,ad2c3890-2dab-11f1-8b5e-cdabd6af4eea,98950c90-40b1-11f1-b6d0-595ad7777b47,2ea8ac40-3e83-11f1-8276-cf2e97e3ac60,05a13470-3fb4-11f1-a74c-8fcd1f02a25a,7d217cc0-3321-11f1-8a3e-f3de89d80063,129adb30-2f25-11f1-b256-61a1c609dba3",
  "202605/.MOV":"dc060d00-4717-11f1-b217-9b8eb0bc7c4f,68801be0-4e5c-11f1-a31a-43c74601a202,5adb22f0-4b00-11f1-8f79-a159c6a0b45b,44020090-4a5a-11f1-88dc-abd18b16da96,c732ed20-5401-11f1-bdba-9ff4f1eb5ed3,3c46e730-4f00-11f1-baeb-27ff8e15c521,716f6a00-48ba-11f1-88ed-2196dd026288,d7f7cc70-5c7b-11f1-9fdb-ff1685947b80,9611c810-5631-11f1-b146-fbc48f5b077b,20ff37e0-5962-11f1-9c71-ad8519ece202,ad14b1b0-5a89-11f1-bbb8-d339daba1e9c,7a545920-44df-11f1-86b1-e59247e26540,c99bccf0-5558-11f1-b928-079eb89ec42f,7cd0e340-5956-11f1-8ef6-bdc164c36360,1cb98890-5a0a-11f1-94f5-632791e18a02,cebd55d0-563b-11f1-b146-fbc48f5b077b,2d8d1770-5179-11f1-a533-31262f028ddb,54ac1850-4ca7-11f1-bb46-af9b7500cc2c,7df73230-5a03-11f1-9353-b396341d2851",
  "202605/.MP4":"0f327580-4f27-11f1-b32f-8d61131ccc65,b7aa5640-54ba-11f1-ba0e-afd85d5161bc,95b31420-4608-11f1-a44c-9b26bb8fe951,3bc9e130-5bf4-11f1-b4f7-6f4149fb6053,46024b00-5cfe-11f1-b1cf-7bb64ef707fd,9a907070-5a65-11f1-adb3-ff701c190201,b07ad5e0-5be3-11f1-8b0a-09fe5936e4e8,d83fc5b0-5b2d-11f1-9b6d-0369875b5938",
  "202606/.MOV":"29f3be50-70d9-11f1-b061-0f5b85f5ed8e,92b511f0-6b4d-11f1-b6b7-274093a994e3,32e47d20-72b8-11f1-b5b7-cf715accf191,db3fd960-6e80-11f1-80e5-ab3a74989286,695b6cc0-6f42-11f1-80f9-c368c84f9009,20a26d00-66b7-11f1-a600-61f415e27d83,8551e100-5d3d-11f1-8bb8-bb80675a1467,2f263210-72b7-11f1-b5b7-cf715accf191,dbb139b0-6d8c-11f1-b398-2de4999b359b,b38e55c0-645a-11f1-94ce-5d4a7bef2d5e,1dc9aa30-6a8b-11f1-8aa8-7f2b3c8cf4e9,b6fcba10-5edf-11f1-9280-bbd45d3f8c53,b2dbc2e0-66b0-11f1-8cce-4fd28f4470d1,ac040170-6b52-11f1-b886-67aa8828587e,6cc21680-68e3-11f1-9368-ad4b0011e2ea,7360bc40-5ebf-11f1-8c69-11acf06d0ee4,8d538870-644c-11f1-80c4-b194a1f2c1fb,6dd2f2a0-7028-11f1-9599-f9b927ab1dd5,b2e7b040-6530-11f1-a0bd-e77cf100dcce,6a5dae80-70d7-11f1-ab75-bdb24d2a9738",
  "202606/.MP4":"c708b5e0-68a7-11f1-bed4-dd00fb26c53a,4e053590-5e68-11f1-a81c-7380d0b99faf,e477c5c0-6a3d-11f1-af14-f99753d0c1d9,a566e380-695b-11f1-bb9e-8bae204cbc37,341a95a0-5d8f-11f1-866c-c9eb8892f8d9,765b5ed0-6b19-11f1-86eb-11a546334a69,0c72b540-67bd-11f1-a1b5-0bf1681c52e4,5898ecf0-63df-11f1-8da1-1d4344faea1a,52765d30-5f2a-11f1-84fc-45ca0e3faf7c,5a6b8c30-6241-11f1-b7e9-c7536c50288d,cbee8ae0-631f-11f1-a497-b71bfecd9013,69e702a0-5fe6-11f1-a769-d1781484d61b,f4c19e00-60b6-11f1-af36-b3543cd9748e,c57510f0-649e-11f1-9aae-87eae4f4a30b",
  "202607/.MOV":"10a56930-82ea-11f1-80f5-35983147e940,9b2b12a0-7fdc-11f1-878f-374c741749e5,9076e100-7bd0-11f1-94a6-d5b723f4a168,fbc1a1d0-827d-11f1-87a7-6744b1b2365f,0efa5ef0-8624-11f1-894b-cbd81802d47b,03731810-8c9b-11f1-9998-a334cde72d32,e1cd8040-866b-11f1-856b-ef48afe74444,afd6acd0-8c9a-11f1-9998-a334cde72d32,c57d6310-7cc0-11f1-afec-fb960bba635a,bafa0340-7ff8-11f1-a83e-05d86a3c32c7,a8a6e050-7661-11f1-86e0-6968267d2bcc,36c19dd0-8620-11f1-ad97-f710a8fc814b,55e70cc0-8433-11f1-88d3-21b76f30fcb9,4f587f30-74d2-11f1-a6fa-b98871909e73,38741190-7bd4-11f1-beb4-156e7a519780,1b138de0-769f-11f1-b646-a9b064eeb30c,6b8e97f0-7a9c-11f1-9394-6790650ef4e8,dc4d8e80-7b26-11f1-adc3-93ba0a48031d,2646c810-8191-11f1-8686-eddc88f1b106,6996fcf0-86ed-11f1-8547-590eab234cb6",
  "202607/.MP4":"aece5110-78b0-11f1-ba5a-e90d35dc6521,f0d2e550-888f-11f1-a25b-5f2550359d2f,802b13d0-8692-11f1-b39d-0dcdc58377d1,8d0b5e80-7ebc-11f1-86e2-058cd380007d,6b406900-81d0-11f1-b89a-a99667d09438,34ac0620-7dce-11f1-ac7e-af707f9c02bd,c40a3a30-85b7-11f1-b3d7-4f13972a9211,8b751d50-7aba-11f1-94e4-dfb08d5a2b77,10b3f7b0-8043-11f1-854c-07b9176f4501,af095dc0-79ee-11f1-990d-9990ce28ba3d,8347b3b0-84fe-11f1-ab09-fb018ae604cd,f84f8680-8754-11f1-80e8-2d78b8948a5c,f96719a0-8436-11f1-a4e3-03ee4d62d32c",
  "202608/.MOV":"93f6a920-a3b5-11f1-99e9-29b6496ee6df,90936070-97ad-11f1-ad69-896898385bd2,1065ff40-99e0-11f1-a031-37901330ba9c,69004a50-a47d-11f1-9e94-b3bbee3663f7,682a86f0-9f9f-11f1-bdb3-8f57a0b321ae,2c662e10-9eb1-11f1-99ea-2920c0b0f6ac,17cab7b0-9c3f-11f1-b130-31809d8240f5,59fe1970-97ac-11f1-ad69-896898385bd2,f94b62c0-a21b-11f1-ba47-e1990f16a1a7,07145c60-97ac-11f1-ad69-896898385bd2,3cfa0480-9944-11f1-9bb1-e3db163cf1f2,277e6b50-9b88-11f1-bd37-6d1aef56d280,818784a0-97ab-11f1-ad69-896898385bd2,860419a0-a14f-11f1-a812-cda32566357d,68414380-97ad-11f1-ad69-896898385bd2,52cf36d0-9ffd-11f1-be71-affb04c73dcf,640fa6f0-a1a1-11f1-9fec-6f93238927c9,05631f50-9fc2-11f1-ae4a-17ccfa8abf5d",
  "202609/.MOV":"88c1b170-a5cd-11f1-aeb1-056a14ff7a14,a02b13c0-ac43-11f1-a800-1d74cfb4e9c7,a291c1b0-b592-11f1-91df-291cb338d3ef,a78d2bb0-aa92-11f1-9420-bd2deb9d5844,71bea050-b7e8-11f1-a572-2113688a0dd6,258333e0-a686-11f1-9195-d183da7cc25b,75c68bb0-b4c1-11f1-97ca-258e91676409,95e15580-b0c3-11f1-b1ef-4566f69730ab,c837ec30-b779-11f1-a1dc-53b1b62bebd6,248593b0-a5ba-11f1-a9c1-35d697587219,9eb42cf0-af3d-11f1-b7b0-47bfb76ae66e,ba550300-bc38-11f1-afaa-31661fa0c537,c0f4bc60-a85f-11f1-92eb-e116b2303d94,c77934a0-ab87-11f1-9876-5dcaa8d4563c,81e9a160-a93c-11f1-ba36-3d232d38bb9a,d9e70470-bb11-11f1-a5cd-39d129a0bf95,80eba6e0-b022-11f1-9da0-8f438b2936dc,54e33240-ae6d-11f1-a0f4-8b1005dff6d9,ce16b4b0-b3f5-11f1-ab8b-ade83fc34257,2e058fd0-ac9f-11f1-accb-11f29ddc170a,b9c85e60-b46c-11f1-b7f8-67f19df68e76,487f67e0-b9e3-11f1-abbe-27f708a47ae8,70254010-ab0d-11f1-a74d-457b5b6dee39,74581380-b9e3-11f1-abbe-27f708a47ae8,09c7f4b0-b85b-11f1-9ddc-b54271f07bdc,959b4060-a581-11f1-af8f-451cbd5373d3,397e6550-afcc-11f1-9f80-8953f1b1c2a6,99aca220-b233-11f1-8cc9-af9c62889e0e,855ae4f0-bbb4-11f1-9506-b5b62c5f9831,1c0a7d10-ab0d-11f1-a74d-457b5b6dee39",
  "202609/.MP4":"e1b31420-b673-11f1-9f98-3130b57411c5,8bc070c0-b8cc-11f1-ada5-b3114a88a1f7,03b064f0-b729-11f1-bf02-d7066b4608f7,ab923fc0-bbd6-11f1-b8fe-01ef107fb46f,d0d75a30-b7f9-11f1-8d34-0378c01f359b",
  "202610/.MOV":"90e1f3f0-d0f8-11f1-86ae-976582fb7451,4ce226d0-cf0d-11f1-b87a-3be24d536020,4f6f56a0-c794-11f1-9560-b92821a705e0,9966a2c0-c65b-11f1-95c8-47701703d52a,2f174b50-ccc7-11f1-8154-05392cff8414,6112c1d0-cfdc-11f1-9789-ef4fce8e7345,e815b4a0-d507-11f1-a010-95ea29ba5e22,0f2b3280-c889-11f1-ab2b-67e706433095,ca64c680-c26a-11f1-a651-ef86e5239357,5c36e230-cc40-11f1-88d3-8f53e7cb2513,534eb220-bfdd-11f1-96c2-e33a227398a3,48c1f230-bde0-11f1-b0b3-93c0e64c5432,fa416d20-c339-11f1-9836-27297eea3a76,7cb3c030-c152-11f1-bebc-c7331d0ab177,64e24380-ce33-11f1-9e06-bfcef2d23ef8,ff7f96f0-c4e6-11f1-a5ed-117c1bca165c,da0d0850-c5ac-11f1-9788-23c6614fa090,5a7a7280-cbfb-11f1-9539-179d67069a46,bd6ad100-cbfb-11f1-9539-179d67069a46,63b9b8d0-d1f3-11f1-b62e-713131ee1256,0c1224f0-cd66-11f1-9be0-8184767f7e34,3d7a75a0-cbb9-11f1-a46b-c722402e69c3,6b6e7cb0-cd65-11f1-9be0-8184767f7e34,7c9ff370-c139-11f1-9cd7-8dcf19e02e1b,0c7b89f0-c8d8-11f1-a5a3-a140da5ca8cd,e5d4a070-c670-11f1-9935-57c7d335b5c7,63631100-d0b9-11f1-8975-3b812212ff1f,7833d580-c9e6-11f1-a0b5-811967c69e9a,b1fd9410-cd8b-11f1-9a13-a1b8218c28a8",
  "202610/.MP4":"9a5eb100-d2d5-11f1-af29-6d5a5843b9fb,22247940-cbb9-11f1-a46b-c722402e69c3,deb229d0-d3b7-11f1-bb7f-894a9f7937d2,0729e350-cbb9-11f1-a46b-c722402e69c3,7dfd0050-cd4b-11f1-8f5a-3715ccfd7e43,a6e6f0c0-c495-11f1-87ad-e938e14689b2,38d76c90-d21e-11f1-bed4-f14f79f154d9,68b2b860-bd5c-11f1-8b00-b385b54704e7,e9037500-c62a-11f1-a49b-b9046c1a9bdf,b8b23a60-d4a0-11f1-9b01-39f31b853295,2ec6ac80-c3c2-11f1-93d4-8d416e6dc95f,66e0d720-c305-11f1-90b8-8fed7116cfbf",
  "202611/.MOV":"4f73f660-e373-11f1-bb6d-abaa0aef371a,223ac3a0-dc10-11f1-9c39-8558613dd942,f5305ec0-e041-11f1-aa13-bb64b4800ed6,e071d0a0-d627-11f1-ae68-f3008677ff38,00474de0-e840-11f1-a9b1-4917c33dbdf7,3bd915f0-df26-11f1-978b-45e3c17dfe13,f3233c80-e0f8-11f1-abff-27b93a482c93,c35804b0-eae2-11f1-9b7d-d98c7a761799,8302b340-daa4-11f1-b7b8-515fbe651d3c,10e9de40-d8f7-11f1-b3d3-411f3d1a4971,80d3d070-e749-11f1-a991-0126883cf35a,8a30ae90-d650-11f1-b706-a39c6adbbbca,10c53ef0-e68f-11f1-941d-814fd53e0407,7d106040-dd0b-11f1-8643-63dcf799b794,988ee0b0-d880-11f1-b5a2-ff2f112f25bb,ed2080d0-e1d5-11f1-9fd7-9986017d2b73,038bc150-e39c-11f1-b26d-b114dbad5418,be093d10-e427-11f1-9200-b927dbdfdbe5,56599540-e489-11f1-90ed-f1a53e2f21e4,8aacce50-e012-11f1-8663-c9cf4c7f7a74,54016f30-e07d-11f1-a19d-cdadaee94afc,5cfc46f0-e1ea-11f1-af04-5101f04ee598,7fed9cd0-de4e-11f1-a5d6-3fb7c638faa3,d6c14fc0-dc55-11f1-ae4f-7b175e7dca9d,80f43d60-e07d-11f1-a19d-cdadaee94afc,ceadd4e0-e527-11f1-94a7-7d31c4ce5412,ad2e0a30-e8e0-11f1-9c50-77a8902db7bc,fa901bf0-e18e-11f1-9222-634684aee62b,406d72f0-e5fc-11f1-874d-e990cacdfeae,f5b5c270-d7dd-11f1-bf1b-dd81f5e906e8,1d460790-e527-11f1-94a7-7d31c4ce5412,2667b2a0-e07d-11f1-a19d-cdadaee94afc,7eb13bf0-ddf0-11f1-ac9d-611e7e61a3e9,a845e440-db2d-11f1-b5a5-25bd642a0fa3,07086300-e07d-11f1-a19d-cdadaee94afc,58898c20-e13d-11f1-b6fb-1dd99e477420,0f980160-e6c2-11f1-bb34-050bd3b25662,a70f1c80-e9d4-11f1-83fb-910ae184bffa,4b2dafc0-e4a8-11f1-b217-fb4043c9ff1a,f06e3910-db2e-11f1-b5a5-25bd642a0fa3,d0bcd9c0-e07c-11f1-a19d-cdadaee94afc,49d61cb0-dbad-11f1-bc73-294874ad3389,88c4d940-d863-11f1-a872-0100cc4c9b27",
  "202611/.MP4":"bdeec4c0-d9f6-11f1-908c-1561ac897fcb,b8ccda30-e81b-11f1-a834-dd0bbdb21e6b,a37ebed0-d6c5-11f1-a4cc-e934b965ce87,d4ef6740-d926-11f1-911d-e7bc4d7aaff7,b011d570-db88-11f1-bb05-f55862c15643,e50488b0-dd39-11f1-9af0-47da182f8619,adbcd3e0-d5e0-11f1-ae7b-2764f971b1d7,fce39530-dc25-11f1-b129-c5f50cdb1fad,93794040-e1c5-11f1-89c5-0743821838dc,c11f4c50-e1da-11f1-89c5-0743821838dc,6dcb92b0-ec76-11f1-a9db-2f8207168302,964de240-daad-11f1-b12f-b75fd47d313b,526eb610-e342-11f1-9aba-c52d1914ccca",
  "202612/.MOV":"fc513880-f1d7-11f1-ba76-dfc8e7bf2a96,fcd2c2f0-efc6-11f1-9808-4572bb544ba1,e72a21d0-f5e5-11f1-b6f9-fbee09a83c42,fa93f4c0-f901-11f1-8997-89cf9bffccc6,0a9fddc0-f51a-11f1-9c0b-4902e98081eb,207e3020-f5e6-11f1-b6f9-fbee09a83c42,270b43d0-eced-11f1-854a-f9fcefede35a,a9849480-f5b5-11f1-bd14-2b84fa6eba3d,35545030-ef31-11f1-b8cc-5f26bf968e09,3b39d970-f021-11f1-8974-b15442b9ef66,403c5260-f024-11f1-9a67-731872eaec1b,8cc2d890-f022-11f1-8974-b15442b9ef66,be893bf0-f2a0-11f1-8a0b-8945c69a8af7,fb760dc0-f748-11f1-9df5-6f0966ef4368,dcaef750-f075-11f1-93a3-87ad867697ef,8acf2a20-f3ec-11f1-9891-5fab6c1246a2,5ea42bf0-ee5e-11f1-a6a2-c1390b22b829",
  "202612/.MP4":"de8b55a0-f0bb-11f1-92ef-cdae70e668cf,da0f2f60-ef26-11f1-9ed5-ed09416739c9,6c249230-f244-11f1-98a9-6b69e6c994c7,4bd9a7e0-efc4-11f1-bf49-973fa4c715fb,dd6ab1c0-f7be-11f1-95a7-a3421de2406a,1e36d5d0-ee5f-11f1-a6a2-c1390b22b829,564f4bf0-f567-11f1-addb-e93befceb41e,9633c840-efae-11f1-bf84-fb2a0ae5acd4,67d25820-f11d-11f1-80ee-bb80114c2e7e,6fe99260-f787-11f1-b06d-759e0e3e986d,e5960d70-ed57-11f1-848e-6d592d5197e8,70f77c30-f232-11f1-8c8c-1316bb25cc4e,db7efc90-eee5-11f1-a092-e9724f66f49b,d1f578e0-f398-11f1-8f9e-bbfaa2433409,c83d02d0-f462-11f1-9da9-13ffa0fbbb16,ce32c560-f897-11f1-8c7f-493f2231a2e6,030b6420-ee18-11f1-91b5-7967e4e8d0dd",
  "202612/1902168150070312962/.MP4":"42b77e60-fcc3-11f1-af39-29ca7ebf5e12,68a950e0-fa15-11f1-af03-2d7b0d44ae52,8d7d2380-011b-11f2-ade2-27f6c1cef3e9,53293fe0-ff43-11f1-a925-537960632647,0ce386d0-013c-11f2-9350-db51fffa3d0e",
  "202612/1915568435786522625/.MOV":"abb33d30-009e-11f2-a71f-7fd32b630b7c,2536e9d0-f9a2-11f1-bccb-bd44d91dd9b4,6fe1d510-ffe9-11f1-acec-a7f241b8321a,b9721d50-fd84-11f1-902c-f77551925f8f",
  "202612/1915568435786522625/.MP4":"8ab741d0-fbee-11f1-b87c-133dadd7d110",
  "202612/1990404777124687873/.MP4":"9db902d0-f925-11f1-8cb7-796134bc8886,d1e1d870-f9fc-11f1-8464-9bc01e6537ce,c7f6ed90-fbbf-11f1-825c-294df4140c6c",
  "202612/2058615317000724481/.MOV":"9ef38530-f952-11f1-a12b-5d1b4e2e4994,06431390-f95d-11f1-833d-b95581b4d9c4,ece94fa0-f94c-11f1-a12b-5d1b4e2e4994",
  "202612/2109061900208828417/.MOV":"1c05d110-fbbd-11f1-8f3e-6785db25a0b9,95785880-fc88-11f1-bf35-8f5a8d13c0f8,046b0c40-fa2e-11f1-aa70-4faaa65c66ea",
  "202612/2109061900208828417/.MP4":"667b0130-fee1-11f1-a97a-6bd02e2f61f1,db378b80-0079-11f2-88b2-df75b17d2460"
};

/* 原片直链解析引擎 v2：HEAD 轻量探测 + 全局有界并发信号量 + 精准候选排序 */

const ORIG_URL_CACHE_MEM = {};
let ORIG_MEM_LOADED = false;

// 全局请求信号量：限制同时发出的 CDN 探测请求不超过 32，防止隧道/网络风暴
let _probeActive = 0;
const _probeQueue = [];
function acquireProbeSlot() {
  return new Promise(resolve => {
    if (_probeActive < 32) { _probeActive++; resolve(); }
    else _probeQueue.push(resolve);
  });
}
function releaseProbeSlot() {
  if (_probeQueue.length) {
    const next = _probeQueue.shift();
    next(); // keep _probeActive count for next holder
  } else {
    _probeActive = Math.max(0, _probeActive - 1);
  }
}

function loadLearnedOrigMap() {
  const saved = getPref(ORIG_MAP_KEY, {});
  const merged = {};
  for (const k in saved) { if (saved[k]) merged[k] = saved[k]; }
  return merged;
}

function getOrigLookupTable() {
  if (!ORIG_MEM_LOADED) {
    for (const k in BUILTIN_ORIG_INDEX) {
      const slashIdx = k.lastIndexOf('/');
      if (slashIdx < 0) continue;
      const dirPart = k.slice(0, slashIdx + 1);
      const extPart = k.slice(slashIdx + 1);
      const uuids = String(BUILTIN_ORIG_INDEX[k]).split(',');
      for (let i = 0; i < uuids.length; i++) {
        const u = (uuids[i] || '').toLowerCase();
        if (u) ORIG_URL_CACHE_MEM[u] = dirPart + u + extPart;
      }
    }
    const learned = loadLearnedOrigMap();
    for (const u in learned) { if (learned[u]) ORIG_URL_CACHE_MEM[String(u).toLowerCase()] = learned[u]; }
    ORIG_MEM_LOADED = true;
  }
  return ORIG_URL_CACHE_MEM;
}

function saveLearnedOrigPaths(pairs) {
  const keys = Object.keys(pairs || {});
  if (!keys.length) return;
  const saved = loadLearnedOrigMap();
  for (const k of keys) { if (pairs[k]) saved[k] = pairs[k]; }
  const allKeys = Object.keys(saved);
  if (allKeys.length > 3000) {
    for (let i = 0; i < allKeys.length - 3000; i++) delete saved[allKeys[i]];
  }
  try { setPref(ORIG_MAP_KEY, saved); } catch (e) {}
  for (const k of keys) { if (pairs[k]) ORIG_URL_CACHE_MEM[String(k).toLowerCase()] = pairs[k]; }
}

function extractMediaUuid(url) {
  const m = String(url || '').match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  return m ? m[1].toLowerCase() : '';
}

function isDirectOriginalUrl(raw) {
  return raw.indexOf('/MP4-1280/') === -1 &&
    /cdn\.gdoy\.top\/\d{6}\/(?:\d+\/)?[0-9a-f-]+\.(mov|mp4)$/i.test(raw);
}

function lookupOriginalSync(v) {
  const raw = cleanUrl(v || '');
  if (!raw) return '';
  if (isDirectOriginalUrl(raw)) return raw;
  const uuid = extractMediaUuid(raw);
  if (!uuid) return '';
  const rel = getOrigLookupTable()[uuid];
  return rel ? ('https://cdn.gdoy.top/' + rel) : '';
}

function uuidV1Months(uuid) {
  const parts = String(uuid || '').split('-');
  if (parts.length < 3) return [];
  const lo = parseInt(parts[0], 16) || 0;
  const mid = parseInt(parts[1], 16) || 0;
  const hi = (parseInt(parts[2], 16) || 0) & 0x0fff;
  const total100ns = hi * 4294967296 + mid * 65536 + lo;
  const ms = (total100ns - 122192928000000000) / 10000;
  const out = [];
  if (isFinite(ms) && ms > 1500000000000 && ms < 2000000000000) {
    const dtCN = new Date(ms + 8 * 3600 * 1000);
    const dtUTC = new Date(ms);
    const ymCN = String(dtCN.getUTCFullYear()) + ('0' + (dtCN.getUTCMonth() + 1)).slice(-2);
    const ymUTC = String(dtUTC.getUTCFullYear()) + ('0' + (dtUTC.getUTCMonth() + 1)).slice(-2);
    if (out.indexOf(ymCN) === -1) out.push(ymCN);
    if (out.indexOf(ymUTC) === -1) out.push(ymUTC);
  }
  return out;
}

function shiftMonthYm(ym, delta) {
  let y = parseInt(ym.slice(0, 4), 10);
  let m = parseInt(ym.slice(4, 6), 10) + delta;
  while (m < 1) { m += 12; y -= 1; }
  while (m > 12) { m -= 12; y += 1; }
  return String(y) + ('0' + m).slice(-2);
}

/* 候选列表按命中概率从高到低排列（实测目录结构 1:1 对应，后缀只有 .MOV / .MP4） */
function buildOriginalCandidates(v, timeStr) {
  const uuid = extractMediaUuid(v);
  if (!uuid) return [];
  const raw = cleanUrl(v);
  // 子目录规律：MP4-1280/<sub>/x.mp4 -> YYYYMM/<sub>/<uuid>.MP4；MP4-1280/x.mp4 -> YYYYMM/<uuid>.MOV
  let sub = '';
  const idx = raw.indexOf('/MP4-1280/');
  if (idx !== -1) {
    const after = raw.slice(idx + '/MP4-1280/'.length);
    const parts = after.split('/');
    if (parts.length > 1 && parts[0]) sub = parts[0] + '/';
  }

  // 月份优先级：UUID v1 北京时间月份 ≈ 上传时间（比文章发布时间更准，实测 UUID 时间恒等于上传时刻）
  const uv = uuidV1Months(uuid);
  const yms = [];
  for (const ym of uv) if (yms.indexOf(ym) === -1) yms.push(ym);
  const t = String(timeStr || '');
  if (/^\d{4}-\d{2}/.test(t)) {
    const ymT = t.slice(0, 7).replace('-', '');
    if (yms.indexOf(ymT) === -1) yms.push(ymT);
  }
  // 邻月：±1、±2
  const baseYms = yms.slice();
  for (const dm of [-1, 1, -2, 2]) {
    for (const ym of baseYms) {
      const m2 = shiftMonthYm(ym, dm);
      if (yms.indexOf(m2) === -1) yms.push(m2);
    }
  }

  // 分批梯队：T0(前2主月份 .MOV/.MP4) -> T1(邻月 .MOV/.MP4) -> T2(小写后缀) -> T3(全2024-2026兜底)
  const t0 = [], t1 = [], t2 = [], t3 = [];
  for (let i = 0; i < yms.length; i++) {
    const ym = yms[i];
    for (const ext of ['.MOV', '.MP4']) {
      const u = 'https://cdn.gdoy.top/' + ym + '/' + sub + uuid + ext;
      if (i < 2) t0.push(u);
      else t1.push(u);
    }
  }
  for (let i = 0; i < Math.min(3, yms.length); i++) {
    for (const ext of ['.mov', '.mp4']) t2.push('https://cdn.gdoy.top/' + yms[i] + '/' + sub + uuid + ext);
  }
  for (let y = 2024; y <= 2026; y++) {
    for (let m = 1; m <= 12; m++) {
      const ym = String(y) + ('0' + m).slice(-2);
      if (yms.indexOf(ym) !== -1) continue;
      for (const ext of ['.MOV', '.MP4']) t3.push('https://cdn.gdoy.top/' + ym + '/' + sub + uuid + ext);
    }
  }
  return [].concat(t0, t1, t2, t3);
}

/* HEAD 轻量探测（带全局并发上限 32 与超时兜底） */
function headProbeUrl(url) {
  return new Promise(resolve => {
    acquireProbeSlot().then(() => {
      let settled = false;
      const done = (obj) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        releaseProbeSlot();
        resolve(obj);
      };
      const timer = setTimeout(() => done({ url: url, ok: false, size: 0 }), 4000);
      try {
        $task.fetch({
          url: url, method: 'HEAD',
          headers: { 'User-Agent': 'QuanX-YePlayer-OrigProbe', 'Connection': 'close', 'x-ye-player-internal': '1' },
          opts: { redirection: true, 'auto-cookie': false }
        }).then(res => {
          const sc = Number(res.statusCode || 0);
          const cl = parseInt(getHeader(res.headers, 'content-length') || '0', 10) || 0;
          done({ url: url, ok: (sc === 200 || sc === 206), size: cl });
        }, () => done({ url: url, ok: false, size: 0 }));
      } catch (e) {
        done({ url: url, ok: false, size: 0 });
      }
    });
  });
}

/* 单个视频：按梯队小批量并行探测，一旦命中立即返回（不再额外试错） */
async function findOriginalUrlForVideo(v, timeStr, budgetMs) {
  const syncHit = lookupOriginalSync(v);
  if (syncHit) return syncHit;
  const cands = buildOriginalCandidates(v, timeStr);
  if (!cands.length) return '';
  const t0 = Date.now();
  const limit = budgetMs || 5000;
  // 批次大小按梯队递增：第一批 4 个（覆盖 ym0 MOV/MP4 + ym1 MOV/MP4），后续每批 6 个
  let i = 0;
  while (i < cands.length) {
    if (Date.now() - t0 > limit) break;
    const batchSize = (i === 0) ? 4 : 6;
    const batch = cands.slice(i, i + batchSize);
    const res = await Promise.all(batch.map(headProbeUrl));
    const hits = res.filter(r => r.ok).sort((a, b) => (b.size || 0) - (a.size || 0));
    if (hits.length) {
      const picked = hits[0].url;
      const u = extractMediaUuid(picked);
      if (u) saveLearnedOrigPaths({ [u]: picked.replace('https://cdn.gdoy.top/', '') });
      return picked;
    }
    i += batchSize;
  }
  return '';
}

function upgradeItemsToOriginalSync(items) {
  let changed = 0;
  (items || []).forEach(it => {
    if (!it) return;
    const hit = lookupOriginalSync(it.v || '');
    if (hit && hit !== it.v) { it.v = hit; changed++; }
  });
  return changed;
}

/* 扫描持久化存储（cache 与 published）里残留的 MP4-1280 转码地址，在线解析为原片并回写 */
async function ensureStoredOriginalsOnline(maxBudgetMs) {
  if (maxBudgetMs !== undefined && maxBudgetMs <= 0) {
    return { changed: 0, remain: -1, uniqueProbed: 0 };
  }
  const budget = maxBudgetMs || 22000;
  const t0 = Date.now();
  const cache = getPref(CACHE_KEY, {});
  const pub = getPref(SUB_KEY, { updatedAt: 0, groups: [] });
  const refMap = {}; // origVideoUrl -> { time }

  const collect = (arr) => {
    (arr || []).forEach(it => {
      if (!it || !it.v) return;
      const sv = lookupOriginalSync(it.v);
      if (sv) { it.v = sv; return; }
      if (it.v.indexOf('/MP4-1280/') !== -1 && !refMap[it.v]) {
        refMap[it.v] = { v: it.v, time: it.time || '' };
      }
    });
  };
  Object.keys(cache).forEach(uid => collect((cache[uid] || {}).items));
  (pub.groups || []).forEach(g => collect(g.items || []));

  const refs = Object.values(refMap);
  if (refs.length) {
    let cursor = 0;
    const workers = [];
    for (let w = 0; w < Math.min(16, refs.length); w++) {
      workers.push((async () => {
        while (cursor < refs.length) {
          const remain = budget - (Date.now() - t0);
          if (remain <= 400) return;
          const rj = refs[cursor++];
          try { await findOriginalUrlForVideo(rj.v, rj.time, remain - 300); } catch (e) {}
        }
      })());
    }
    await Promise.race([
      Promise.all(workers),
      sleep(Math.max(200, budget - (Date.now() - t0) + 1000))
    ]);
  }

  // 再次用查表结果覆盖（刚学习到的映射已写入 ORIG_URL_CACHE_MEM）
  let changed = 0;
  Object.keys(cache).forEach(uid => { changed += upgradeItemsToOriginalSync(cache[uid].items || []); });
  (pub.groups || []).forEach(g => { changed += upgradeItemsToOriginalSync(g.items || []); });
  try { setPref(CACHE_KEY, cache); } catch (e) {}
  try { setPref(SUB_KEY, pub); } catch (e) {}

  // 统计仍然残留的 MP4-1280 条数（极少数冷门文件兜底）
  let remain = 0;
  Object.keys(cache).forEach(uid => {
    ((cache[uid] || {}).items || []).forEach(it => {
      if ((it.v || '').indexOf('/MP4-1280/') !== -1) remain++;
    });
  });
  return { changed: changed, remain: remain, uniqueProbed: refs.length };
}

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
    const rawV = cleanUrl(m.videoUrl || m.transcodeVideoUrl || '');
    const v = lookupOriginalSync(rawV) || rawV;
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
      if (data && data.staticPushKey) setRawPref(STATIC_PUSH_KEY, data.staticPushKey);
      if (data && data.staticSubUrl) setRawPref(STATIC_SUB_URL_PREF, data.staticSubUrl);
      const pubObj = data && data.published && Array.isArray(data.published.groups) ? data.published
        : (data && Array.isArray(data.groups) ? { updatedAt: Date.now(), groups: data.groups } : null);
      if (pubObj) {
        (pubObj.groups || []).forEach(g => { upgradeItemsToOriginalSync(g.items || []); });
        setPref(SUB_KEY, pubObj);
        if (data.cache && typeof data.cache === 'object') {
          Object.keys(data.cache).forEach(uid => {
            upgradeItemsToOriginalSync((data.cache[uid] || {}).items || []);
          });
          setPref(CACHE_KEY, data.cache);
        }
        const pullRes = { ok: true, groupCount: pubObj.groups.length, cacheCount: data.cache ? Object.keys(data.cache).length : 0 };
        // 从备份恢复后，如果备份带静态配置，顺手把当前恢复的订阅也同步到静态文件，保持一致
        return pushStaticSubToServer(buildM3UFromSub(pubObj)).then(sr => { pullRes.staticSub = sr; return pullRes; }).catch(() => pullRes);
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

/* 立即同步写入缓存（先落盘保底，避免在 $done 前超时导致整包丢失） */
function writeCircleCacheNow(circleUid, circleName, isBuy, head, remark, circleUserId, userId, extractedItems, rawSorted) {
  const cache = getPref(CACHE_KEY, {});
  cache[circleUid] = {
    name: circleName || '未命名合集',
    isBuy: isBuy,
    head: cleanUrl(head) || cleanUrl(rawSorted && rawSorted[0] && (rawSorted[0].thumbnail || rawSorted[0].cover)) || '',
    remark: remark || '',
    circleUserId: String(circleUserId || ''),
    userId: String(userId || ''),
    updatedAt: Date.now(),
    items: extractedItems
  };
  const keys = Object.keys(cache).sort((a, b) => (cache[b].updatedAt || 0) - (cache[a].updatedAt || 0));
  while (keys.length > 30) { delete cache[keys.pop()]; }
  try { setPref(CACHE_KEY, cache); } catch (e) {}
  try { setPref(LAST_KEY, circleUid); } catch (e) {}
  return cache[circleUid].items;
}

/* 在指定硬截止时刻前尽量把 items 的转码地址替换为原片；已解析成功的会通过映射表持久化 */
async function upgradeExtractedItemsOnline(items, hardDeadlineTs) {
  const todo = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it || !it.v) continue;
    const syncHit = lookupOriginalSync(it.v);
    if (syncHit) it.v = syncHit;
    else if (it.v.indexOf('/MP4-1280/') !== -1) todo.push(it);
  }
  if (!todo.length) return;
  let cursor = 0;
  const workers = [];
  for (let w = 0; w < Math.min(16, todo.length); w++) {
    workers.push((async () => {
      while (cursor < todo.length) {
        const remain = hardDeadlineTs - Date.now();
        if (remain <= 350) return;
        const target = todo[cursor++];
        try {
          const ou = await findOriginalUrlForVideo(target.v, target.time || '', remain - 250);
          if (ou) target.v = ou;
        } catch (e) {}
      }
    })());
  }
  await Promise.race([
    Promise.all(workers),
    sleep(Math.max(100, hardDeadlineTs - Date.now()))
  ]);
  upgradeItemsToOriginalSync(items);
}

async function handleCircleList(doneOnce) {
  const startTs = Date.now();
  const HARD_LIMIT = 8200; // 9s 兜底超时前留出充足余量，确保 $prefs 全部写完再 $done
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

    const sorted = sortRawList(merged);
    const extracted = extractItems(sorted);
    writeCircleCacheNow(circleUid, circleName, isBuy, head, remark, circleUserId, userId, extracted, sorted);
    await upgradeExtractedItemsOnline(extracted, startTs + HARD_LIMIT);
    writeCircleCacheNow(circleUid, circleName, isBuy, head, remark, circleUserId, userId, extracted, sorted);
    const items = extracted;
    const lockTag = isBuy === 0 ? ' · 未解锁已可播' : '';
    const opt = { 'open-url': PAGE_BASE + '/?c=' + encodeURIComponent(circleUid) };
    if (head) opt['media-url'] = safeThumbUrl(head);
    const origReady = items.filter(x => (x.v || '').indexOf('/MP4-1280/') === -1).length;
    const subTxt = (origReady >= items.filter(x => x.v).length) ? ('共 ' + items.length + ' 集 · 原片高清已就绪' + lockTag) : ('共 ' + items.length + ' 集已抓取' + lockTag);
    $notify('煮面音声 · ' + circleName, subTxt, '点这里打开订阅管理后台 / 选集播放', opt);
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
      const sorted = sortRawList(merged);
      const extracted = extractItems(sorted);
      writeCircleCacheNow(uid, prev.name, prev.isBuy, prev.head, prev.remark, prev.circleUserId, prev.userId, extracted, sorted);
      await upgradeExtractedItemsOnline(extracted, Date.now() + 18000);
      writeCircleCacheNow(uid, prev.name, prev.isBuy, prev.head, prev.remark, prev.circleUserId, prev.userId, extracted, sorted);
    }
  }
}

function renderAdminPage(qObj) {
  const cache = getPref(CACHE_KEY, {});
  Object.keys(cache).forEach(uid => { upgradeItemsToOriginalSync(cache[uid].items || []); });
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
    staticSubUrl: getStaticSubUrl(),
    hasStaticPushKey: !!getRawPref(STATIC_PUSH_KEY, ''),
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

async function renderSubM3U() {
  // 若已发布订阅里还有未解析的转码地址（例如旧缓存刚迁移），在输出前在线补全为原片
  await ensureStoredOriginalsOnline(20000);
  const state = getPref(SUB_KEY, { updatedAt: 0, groups: [] });
  let migrated = false;
  (state.groups || []).forEach(g => {
    if (upgradeItemsToOriginalSync(g.items || []) > 0) migrated = true;
  });
  if (migrated) { try { setPref(SUB_KEY, state); } catch (e) {} }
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
        v: lookupOriginalSync(it.v || '') || it.v,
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

    // 安全保护：绝不把空列表（0 个分组）覆盖到已发布订阅与静态订阅，防止误操作清空
    if (!outGroups.length) {
      return Promise.resolve({ ok: false, error: '没有可发布的分组（本地缓存中未找到已勾选合集的数据），已保留原订阅不被清空。' });
    }

    const prev = getPref(SUB_KEY, null);
    const published = { updatedAt: Date.now(), groups: outGroups };
    setPref(SUB_KEY, published);

    const finishLocal = { ok: true, groupCount: outGroups.length, itemCount: totalItems, time: published.updatedAt, prevTime: prev ? prev.updatedAt : 0 };
    const m3uText = buildM3UFromSub(published);

    const pStatic = body.skipStaticSync ? Promise.resolve({ ok: false, error: '已跳过' }) : pushStaticSubToServer(m3uText);
    const pGh = body.autoSyncGitHub ? ghPushBackup(buildBackupJson()).catch(e => ({ ok: false, error: String(e) })) : Promise.resolve(null);

    return Promise.all([pStatic, pGh]).then(vals => {
      finishLocal.staticSub = vals[0];
      finishLocal.staticUrl = getStaticSubUrl();
      if (vals[1]) finishLocal.gh = vals[1];
      return finishLocal;
    }).catch(e => {
      finishLocal.staticSub = { ok: false, error: String(e) };
      return finishLocal;
    });
  } catch (e) {
    return Promise.resolve({ ok: false, error: String(e) });
  }
}


/* 将最新生成的原片 M3U 推送到阿里云静态订阅文件（服务器同步接口） */

/* 若本地尚未保存静态推送密钥，尝试用已存 GitHub Token 从私有备份仓库拉取配置（不在公开代码硬编码密钥） */
function ensureStaticConfigLoaded() {
  const curKey = getRawPref(STATIC_PUSH_KEY, '');
  const curUrl = getRawPref(STATIC_SUB_URL_PREF, '');
  if (curKey && curUrl) return Promise.resolve({ ok: true });
  const token = getRawPref(GH_TOKEN_KEY, '');
  if (!token) return Promise.resolve({ ok: false });
  const url = 'https://api.github.com/repos/' + GH_REPO + '/contents/' + GH_DATA_PATH + '?ref=main';
  return fetchJSON(url, 'GET', ghHeaders(token)).then(info => {
    if (!info || !info.content) return { ok: false };
    try {
      const data = JSON.parse(base64ToUtf8(info.content));
      if (data.staticPushKey) setRawPref(STATIC_PUSH_KEY, data.staticPushKey);
      if (data.staticSubUrl) setRawPref(STATIC_SUB_URL_PREF, data.staticSubUrl);
      return { ok: !!(data.staticPushKey && data.staticSubUrl) };
    } catch (e) { return { ok: false }; }
  });
}

function pushStaticSubToServer(m3uText) {
  if (!getRawPref(STATIC_PUSH_KEY, '') || !getRawPref(STATIC_SUB_URL_PREF, '')) {
    return ensureStaticConfigLoaded().then(r => {
      if (!r.ok) return { ok: false, error: '未配置静态订阅同步密钥（请在私有仓库备份恢复或后台设置一次）' };
      return doPushStaticBody(m3uText);
    });
  }
  return doPushStaticBody(m3uText);
}

function doPushStaticBody(m3uText) {
  const apiKey = getRawPref(STATIC_PUSH_KEY, '');
  if (!apiKey) return Promise.resolve({ ok: false, error: '未配置静态订阅同步密钥' });
  return new Promise(resolve => {
    let doneCalled = false;
    const finish = obj => { if (!doneCalled) { doneCalled = true; resolve(obj); } };
    const timer = setTimeout(() => finish({ ok: false, error: '推送静态订阅超时' }), 12000);
    try {
      $task.fetch({
        url: PUBLIC_STATIC_PUSH_URL,
        method: 'POST',
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Ye-Key': apiKey },
        body: m3uText,
        opts: { redirection: true, 'auto-cookie': false }
      }).then(res => {
        clearTimeout(timer);
        let j = {};
        try { j = JSON.parse(res.body || '{}'); } catch (e) {}
        if (Number(res.statusCode) === 200 && j.ok) finish({ ok: true, size: j.size });
        else finish({ ok: false, error: (j && j.error) || ('HTTP ' + res.statusCode) });
      }, err => {
        clearTimeout(timer);
        finish({ ok: false, error: (err && err.error) ? String(err.error) : String(err) });
      });
    } catch (e) {
      clearTimeout(timer);
      finish({ ok: false, error: String(e) });
    }
  });
}

function buildBackupJson() {
  return JSON.stringify({
    version: 3,
    mode: 'original',
    syncedAt: Date.now(),
    staticPushKey: getRawPref(STATIC_PUSH_KEY, ''),
    staticSubUrl: getRawPref(STATIC_SUB_URL_PREF, ''),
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
const FIXED_SUB_URL = 'http://sub.102444.best/sub.m3u';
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
        '<div style="font-weight:700;font-size:14px">推荐订阅地址（关 QuanX 也能刷新）</div>' +
      '</div>' +
      '<div class="sub-addr" id="staticSubUrlBox">' + META.staticSubUrl + '</div>' +
      '<div class="btn-row">' +
        '<button class="btn blue grow" onclick="copyStr(META.staticSubUrl)">复制静态订阅地址</button>' +
        '<button class="btn soft grow" onclick="syncStaticNow(this)">立即同步静态订阅</button>' +
      '</div>' +
      '<div style="margin-top:10px;font-weight:600;font-size:12px;color:var(--sub)">本机临时订阅地址（需开 QuanX）：</div>' +
      '<div class="sub-addr" style="margin-top:4px;opacity:.85">' + FIXED_SUB_URL + '</div>' +
      '<div class="btn-row">' +
        '<button class="btn gray grow" onclick="copyStr(FIXED_SUB_URL)">复制本机地址</button>' +
      '</div>' +
      '<div style="margin-top:9px;font-size:12px;color:var(--sub)">' +
        '当前已发布：<span class="stat-pill">' + META.publishedGroups + ' 个分组 · ' + META.publishedItems + ' 集</span>' +
        '<div style="margin-top:4px">上次发布时间：' + fmtTime(META.publishedTime) + '</div>' +
      '</div>' +
    '</div>' +
    '<div class="card" style="padding:11px 13px">' +
      '<div class="help" style="margin:0">' +
        '<b>使用提示</b>：把上面的固定地址填进 SenPlayer 的 <b>IPTV 订阅</b>（名称随便填，如「助眠精选」）。<br>' +
        '在 SenPlayer 的 IPTV 订阅里填上方蓝色的<b>静态订阅地址</b>即可永久使用（关 QuanX 也能刷新）。以后在下面<b>勾选合集、改分组名、调顺序</b>，点最下面蓝色大按钮「<b>更新到订阅</b>」会<b>同时更新本机与服务器上的静态订阅</b>，回 SenPlayer 下拉刷新立即生效。<br><b style="color:#248A3D">当前版本已全量使用作者原片直链（MOV/MP4 原码率最高画质），不再使用 MP4-1280 压缩流。</b>' +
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
          '<button class="mini ' + (c.type === 'video' ? 'on' : '') + '" onclick="setType(' + i + ',\\'video\\')">原片视频</button>' +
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
        '<button class="mini ' + (playType === 'video' ? 'on' : '') + '" style="height:32px;flex:1" onclick="setPlayType(\\'video\\')">原片视频</button>' +
        '<button class="mini ' + (playType === 'audio' ? 'on' : '') + '" style="height:32px;flex:1" onclick="setPlayType(\\'audio\\')">纯音频 MP3</button>' +
      '</div>' +
      '<input class="search" id="pqInput" type="search" placeholder="搜索当前合集标题或序号" value="' + escHtml(window._pq || '') + '" oninput="searchPlay(this.value)">' +
      '<label style="font-size:12px;color:var(--sub);display:flex;align-items:center;gap:6px"><input type="checkbox" ' + (window._pBack !== false ? 'checked' : '') + ' onchange="window._pBack=this.checked" style="accent-color:#007AFF">退出 SenPlayer 自动回到选集</label>' +
    '</div>' +
    '<div class="help" style="padding:0 2px 8px;color:var(--sub);font-size:12px">' + escHtml(pack.name) + ' · 显示 ' + sorted.length + ' 集</div>';

  sorted.forEach(it => {
    const u = playType === 'audio' ? (it.a || it.v || '') : (it.v || '');
    const extM = u ? (u.split('?')[0].match(/\.(mp4|mov|m4v)$/i) || [null, 'mp4'])[1].toLowerCase() : 'mp4';
    const nm = ('00' + it.n).slice(-3) + '_' + (it.t || '未命名').replace(/[^\u4e00-\u9fa5a-zA-Z0-9]+/g, '_').slice(0, 18) + '.' + ((playType === 'audio' && it.a) ? 'mp3' : extM);
    let sUrl = '';
    if (u) {
      sUrl = 'senplayer://x-callback-url/play?url=' + encodeURIComponent(u) + '&name=' + encodeURIComponent(nm);
      if (window._pBack !== false) sUrl += '&x-success=' + encodeURIComponent((location.protocol + '//' + location.host) || '${PAGE_BASE}/');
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
      if (res.staticSub) {
        if (res.staticSub.ok) msg += '\n静态订阅已同步 ✔（SenPlayer 下拉刷新即可）';
        else msg += '\n静态订阅同步失败：' + (res.staticSub.error || '');
      }
      if (res.gh) {
        if (res.gh.ok) msg += '（GitHub 已备份 ' + res.gh.commit + '）';
        else msg += '（GitHub 备份失败：' + (res.gh.error || '网络') + '）';
      }
      toast(msg, 4200);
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
window.syncStaticNow = async function(btn) {
  const orig = btn.textContent;
  btn.textContent = '同步中…';
  try {
    const r = await postJSON('/api/static/sync', {});
    if (r && r.ok) toast('已同步到服务器静态订阅！去 SenPlayer 下拉刷新即可', 3200);
    else toast('同步失败：' + ((r && r.error) || '未知错误'), 3600);
  } catch (e) { toast('同步请求失败：' + e, 3200); }
  btn.textContent = orig;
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
  const exec = (typeof $environment !== 'undefined' && $environment && $environment.executor) || '';
  const reqUrl = (typeof $request !== 'undefined' && $request && $request.url) || '';
  const isSubDomainPage = reqUrl.indexOf('://' + ADMIN_SUB_DOMAIN + '/') !== -1 || reqUrl.indexOf('://' + ADMIN_SUB_DOMAIN + '?') !== -1;

  if (exec === 'rewrite-echo-response' || exec === 'rewrite-analyze-echo-response' || isSubDomainPage) {
    const pathFull = ($request && $request.path) || '/';
    const qIdx = pathFull.indexOf('?');
    const pathOnly = qIdx !== -1 ? pathFull.slice(0, qIdx) : pathFull;
    const qObj = qIdx !== -1 ? parseQueryString(pathFull.slice(qIdx + 1)) : {};
    const method = String(($request && $request.method) || 'GET').toUpperCase();
    const bodyStr = ($request && typeof $request.body === 'string') ? $request.body : '';

    // 安全放行：静态订阅文件（48位十六进制密钥.m3u）与服务器同步写入接口，一律直连服务器 Nginx，不经过本机后台逻辑
    if (isSubDomainPage) {
      if (/^\/[0-9a-f]{48}\.m3u$/i.test(pathOnly) || pathOnly === '/api/ye-push-sub') {
        $done({});
        return;
      }
    }

    try {
      // 1) 本机实时预览订阅地址（sub.m3u）
      if (pathOnly.indexOf('/sub.m3u') === 0) {
        await renderSubM3U();
        return;
      }

      // 2) 旧的单合集 m3u 接口也保留兼容
      if (pathOnly.indexOf('/m3u.m3u') === 0 || pathOnly.indexOf('/playlist.m3u') === 0) {
        const cache = getPref(CACHE_KEY, {});
        const uid = String(qObj.c || getPref(LAST_KEY, '') || '');
        const type = qObj.t === 'audio' ? 'audio' : 'video';
        const pack = cache[uid];
        if (pack) upgradeItemsToOriginalSync(pack.items || []);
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
        if (cleanPath === '/api/static/sync') {
          const st = getPref(SUB_KEY, { updatedAt: 0, groups: [] });
          if (!st.groups || !st.groups.length) { $done(jsonResponse({ ok: false, error: '当前已发布订阅为空，未覆盖静态文件' })); return; }
          const r = await pushStaticSubToServer(buildM3UFromSub(st));
          $done(jsonResponse(r));
          return;
        }
        if (cleanPath === '/api/static/config') {
          try {
            const cfg = JSON.parse(bodyStr || '{}');
            if (cfg.key) setRawPref(STATIC_PUSH_KEY, String(cfg.key).trim());
            if (cfg.url) setRawPref(STATIC_SUB_URL_PREF, String(cfg.url).trim());
            $done(jsonResponse({ ok: true, url: getStaticSubUrl() }));
          } catch (e) { $done(jsonResponse({ ok: false, error: String(e) })); }
          return;
        }
        if (cleanPath === '/api/orig/migrate') {
          const r = await ensureStoredOriginalsOnline(25000);
          $done(jsonResponse({ ok: true, converted: r.changed, remainMp4_1280: r.remain }));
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
      await ensureStoredOriginalsOnline(qObj.nomig === '1' ? 0 : 22000);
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
