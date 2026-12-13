# Loon 插件

自用 Loon 插件与脚本集合，按需取用。

## 云快充充电 去广告

去除云快充（YTC）小程序内的广告、营销入口与推广模块。

| 接口 | 处理 |
| --- | --- |
| `/index/listAds` | 清空首页广告位 |
| `/index/listQuickEntries` | 移除「云换车」「券包商城」快捷入口 |
| `/common/view/fetchPageComponent` | 移除营销活动组件（`type=5` 且 `ext` 含 `activityType`） |
| `/premium-service/tab-bar` | 关闭会员 Tab 红点/角标与跳转 |
| `/user/center` | 清空权益信息、活动，移除「互动活动」「车队合作」「星特互联」 |
| 其余营销接口（企业微信配置、活动引导、成长任务、券包查询） | 清空 `data` |
| `api.ychxing.com/dsp/advertising/` | 直接拒绝请求 |

### 安装

**方式一：添加远程插件**

Loon → 配置 → 插件 → 右上角 `+` → 粘贴插件地址：

```
https://raw.githubusercontent.com/River-1024/Loon/main/plugins/ykc-ykccn.plugin
```

**方式二：写入配置文件**

在 Loon 配置文件的 `[Plugin]` 段加入：

```
[Plugin]
云快充充电去广告 = https://raw.githubusercontent.com/River-1024/Loon/main/plugins/ykc-ykccn.plugin, enabled=true
```

**国内网络加速（可选）**

若 `raw.githubusercontent.com` 拉取缓慢，可改用 jsDelivr：

```
https://cdn.jsdelivr.net/gh/River-1024/Loon@main/plugins/ykc-ykccn.plugin
```

### 说明

- 插件通过 `%APPEND%` 自动向 MITM 主机名追加 `hanguw.ykccn.com`、`api.ychxing.com`，无需手动配置。
- 脚本仅作用于云快充小程序的 API 域名，不影响其他 App。
- 插件启用后若小程序有缓存，建议杀掉小程序重进一次。
- 脚本文件：[`scripts/ykc.js`](scripts/ykc.js)
- 插件图标取自云快充官方 App（App Store 公开图标），版权归江苏云快充新能源科技有限公司所有，仅用于识别插件用途。

## 文件结构

```
Loon/
├── icons/
│   └── ykc.png            # 插件图标
├── plugins/
│   └── ykc-ykccn.plugin   # 云快充充电 去广告
└── scripts/
    └── ykc.js             # 对应脚本
```

## 更新记录

- 2026-12-13：新增「云快充充电 去广告」，由 Quantumult X 重写（`ykc.js` + `url reject` 规则）迁移为 Loon 插件。
