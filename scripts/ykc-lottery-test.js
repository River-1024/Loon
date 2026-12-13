/*
 * 云快充充电（YTC）小程序去广告
 * 原始规则：Quantumult X 重写，改写为 Loon 插件脚本
 * 仓库：https://github.com/River-1024/Loon
 */

var ykcPath = $request.url.split("?")[0];

try {
  var ykcObj = JSON.parse($response.body);
  var ykcData = ykcObj.data;

  if (ykcPath.indexOf("/index/listAds") !== -1) {
    // 首页广告位
    ykcObj.data = [];
  } else if (ykcPath === "https://hanguw.ykccn.com/api/guz/app/index/queryEnterpriseWeChatConfig" &&
      ykcData && ykcData.templateType === "lottery") {
    // 测试：保留原对象和类型，让前端收到明确的零次数及空图片地址。
    ykcData.remainLotteryCount = 0;
    ykcData.activityEntryImg = "";
  } else if (ykcPath.indexOf("/index/listQuickEntries") !== -1) {
    // 首页快捷入口：移除云换车、券包商城
    if (Array.isArray(ykcData)) {
      ykcObj.data = ykcData.filter(function (item) {
        return ["云换车", "券包商城"].indexOf(item.name) === -1;
      });
    }
  } else if (ykcPath.indexOf("/common/view/fetchPageComponent") !== -1) {
    // 页面组件：移除营销活动组件（type=5 且 ext 含 activityType）
    if (Array.isArray(ykcData)) {
      ykcObj.data = ykcData.filter(function (item) {
        return !(item.type === 5 && String(item.ext || "").indexOf("activityType") !== -1);
      });
    }
  } else if (ykcPath.indexOf("/premium-service/tab-bar") !== -1) {
    // 会员服务 Tab：关闭红点/角标与跳转
    if (ykcData && typeof ykcData === "object") {
      Object.keys(ykcData).forEach(function (key) {
        if (/Show$/.test(key)) ykcData[key] = false;
        if (/JumpUrl$/i.test(key)) ykcData[key] = "";
      });
    }
  } else if (ykcPath.indexOf("/user/center") !== -1) {
    // 个人中心：移除权益、活动、车队合作、星特互联等模块
    if (ykcData && typeof ykcData === "object") {
      ykcData.benefitInfo = null;
      ykcData.activities = [];
      if (Array.isArray(ykcData.layouts)) {
        ykcData.layouts = ykcData.layouts.filter(function (layout) {
          return layout.name !== "互动活动";
        });
        ykcData.layouts.forEach(function (layout) {
          if (Array.isArray(layout.items)) {
            layout.items = layout.items.filter(function (item) {
              return ["车队合作", "星特互联"].indexOf(item.name) === -1;
            });
          }
        });
      }
    }
  } else {
    // 其余营销类接口（企业微信配置、活动引导、成长任务、券包查询等）：清空 data
    ykcObj.data = null;
  }

  $done({ body: JSON.stringify(ykcObj) });
} catch (e) {
  // 解析失败时不修改响应
  $done({});
}
