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

## 本机开发服务回环

为需要 LocalDevVPN 式回环机制的本机开发工具提供 `10.7.0.1` 回环：把发往 `10.7.0.1` 的流量收进 Loon 的 TUN，交换源、目的 IP 后回注本机协议栈。

| 配置 | 作用 |
| --- | --- |
| `[General] include-tun = 10.7.0.1/32` | 让 `10.7.0.1` 进入 Loon 的 TUN（与 `bypass-tun` 作用相反） |
| `[General] ipv6-vif = off` | 关闭 TUN 的 IPv6 虚拟接口（启用期间对整个 TUN 生效） |
| `[IP Rewrite] 10.7.0.1 = reflect` | 命中后交换源、目的 IP 回注本机，不再进入规则、策略、脚本或代理 |

### 安装

**方式一：添加远程插件**

Loon → 配置 → 插件 → 右上角 `+` → 粘贴插件地址：

```
https://raw.githubusercontent.com/River-1024/Loon/main/plugins/dev-loopback.plugin
```

**方式二：写入配置文件**

在 Loon 配置文件的 `[Plugin]` 段加入：

```
[Plugin]
本机开发服务回环 = https://raw.githubusercontent.com/River-1024/Loon/main/plugins/dev-loopback.plugin, enabled=true
```

**国内网络加速（可选）**

若 `raw.githubusercontent.com` 拉取缓慢，可改用 jsDelivr：

```
https://cdn.jsdelivr.net/gh/River-1024/Loon@main/plugins/dev-loopback.plugin
```

### 说明

- 需要 Loon 3.5.3 (1007) 及以上版本：`include-tun`、`ipv6-vif` 的插件级声明和 `[IP Rewrite]` 模块均从 Build 1007 起支持。
- 本机工具的目标地址填 `10.7.0.1`，对应服务需要真实监听端口；插件只负责回环，不会创建服务，也不会把地址映射为 `127.0.0.1`。
- `[IP Rewrite]` 只能在插件中声明（主配置不支持）；命中后先于规则、策略、脚本和代理执行，且不会自动添加路由，所以 `include-tun` 与 `IP Rewrite` 需同时存在。
- `ipv6-vif = off` 在插件启用期间对整个 TUN 生效：任一启用插件声明 `off`，最终就关闭 IPv6 VIF；停用插件后恢复主配置的设置。需要 IPv6 VIF 时删掉该行即可。
- 主配置里已有的 `include-tun = 10.7.0.1/32` 会与插件条目合并去重，不冲突；也可以删掉，交给插件统一开关。
- 重写自原「本机开发服务回环」插件（原作者 bb，原链接已失效）；插件图标为本仓库自绘。

## Emby 分流规则

所有 17 条域名规则统一交给 `Emby` 策略。使用前请确保 Loon 中已存在 `Emby` 策略。

规则文件：[`rules/Emby.list`](rules/Emby.list)

在配置文件的 `[Remote Rule]` 段加入：

```
[Remote Rule]
https://raw.githubusercontent.com/River-1024/Loon/main/rules/Emby.list, tag=Emby, enabled=true
```

## 煮面音声 · 合集一键选集跳 SenPlayer（Quantumult X）

在「煮面音声」App 里点开任意合集（含未解锁），QuanX 自动在后台拉全所有集数并弹出通知；点击通知打开本机选集页，支持 **视频 MP4 / 纯音频 MP3** 切换、搜索、正倒序，一键跳转 **SenPlayer** 播放或下载。

- 脚本：[`quanx/YePlayer.js`](quanx/YePlayer.js)
- 重写订阅：[`quanx/YePlayer.snippet`](quanx/YePlayer.snippet)

Raw 订阅地址：

```
https://raw.githubusercontent.com/River-1024/Loon/main/quanx/YePlayer.snippet
```

安装后点「煮面音声」进任意合集，看到圈叉通知点进去即可选集；也可在 Safari 收藏 `http://ye.github.io/` 作为直达书签（需保持 Quantumult X 隧道运行）。

## 文件结构

```
Loon/
├── icons/
│   ├── dev-loopback.png   # 本机开发服务回环 插件图标
│   └── ykc.png            # 云快充插件图标
├── plugins/
│   ├── dev-loopback.plugin    # 本机开发服务回环
│   └── ykc-ykccn.plugin       # 云快充充电 去广告
├── rules/
│   └── Emby.list          # Emby 单策略分流规则
└── scripts/
    └── ykc.js             # 对应脚本
```

## 更新记录

- 2026-12-20：新增 Emby 单策略分流规则，17 条域名统一交给 `Emby` 策略。

- 2026-12-17：新增「本机开发服务回环」（重写自原作者 bb 的同名插件），为需要 `10.7.0.1` 回环的本机开发工具提供 `include-tun` + `IP Rewrite reflect`。
- 2026-12-13：新增「云快充充电 去广告」，由 Quantumult X 重写（`ykc.js` + `url reject` 规则）迁移为 Loon 插件。
