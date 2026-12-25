# 夸克猎手 · Quark Hunter

[项目仓库](https://github.com/wangzichang333/quark-hunter) · [下载发布包](https://github.com/wangzichang333/quark-hunter/releases/latest) · [MIT License](LICENSE)

一个本地运行的夸克网盘资源搜索小工具：**多源并行搜索 → 中文相似度排序 → 链接存活校验 → 一键转存 / 复制链接**。

它既可以作为完整页面使用，也可以收成一个**始终置顶的浮窗**；在 Windows 上还能以**桌面悬浮组件**的形式贴在屏幕右侧。在任意网页选中文字，通过书签直接带着关键词打开浮窗；也可以粘贴标题，自动清洗后搜索。

不托管、不存储、不传播任何文件，只把公开分享链接整理好放到你面前。

> **v1.6.0**：信源扩到 **15 个**，新增 QLF 盘搜镜像、小宝网盘、谷哥搜；Melost 深翻到 8 页、PanSou 改取全量结果本地去重。桌面组件接入真正的 Windows Acrylic 实时模糊（不是 CSS 假模糊），重做玻璃材质、字号与对比度、最近搜索芯片、来源合并入口和结果分页加载，结果上限提升到 240 条。

![Windows 桌面悬浮组件](docs/widget-idle.png)

*桌面组件界面：真实 Acrylic 模糊、无外层灰框，首页直接选影视 / 游戏。*

![综合搜索结果](docs/widget-results.png)

*15 个来源的搜索示例：最佳匹配、来源标签、大小与有效性，可继续展开更多；未配置夸克 Cookie 时以「复制链接」为主操作。*

![首页](docs/screenshot-home.png)

![搜索结果](docs/screenshot-results.png)

![设置](docs/screenshot-settings.png)

## 为什么做它

公开的夸克搜索站很多，但普遍有三个问题：

1. 域名经常换、关停，或者突然加人机验证；
2. 同一个资源在不同站重复出现，标题还各写各的；
3. 搜到之后还要自己打开、复制提取码、再转存，步骤很碎。

这个工具把还能程序化访问的入口并起来，统一去重和排序，并把“转存”做成一个按钮。

## 功能

- **Windows 桌面悬浮组件**：独立窗口贴在桌面右侧、始终置顶，真实 Windows Acrylic 模糊 + 原生圆角，网页直接铺满窗口，不再套一层灰色外框；右上角可固定、隐藏，托盘常驻。
- **浏览器浮窗**：Chrome / Edge 支持 Document Picture-in-Picture，点「浮窗」得到一个始终置顶的小窗口；其他浏览器自动降级为弹窗。
- **划词搜索**：设置里把「划词搜索」按钮拖到书签栏，任意网页选中文字点一下，直接打开带关键词的浮窗。
- **粘贴即搜**：桌面组件和浮窗里的粘贴按钮会读取剪贴板，自动去掉 `4K`、`高清`、`完整版` 等噪声词再搜索。
- **15 个实时入口并行遍历**：影盘社 Melost、Meitizy、小云、爱看、海豚、小悠家 KKV、热门夸克、阿木资源、PanShare 复古游戏、盘小子、盘搜 PanSou、QLF 盘搜镜像、小宝网盘、谷哥搜、海搜。
- **影视 / 游戏双模式**：桌面组件提供「全部 / 影视 / 游戏」切换，按类型只调用对应来源；影视 13 个源，游戏 8 个源。阿木资源补足 PC / Switch 游戏；PanShare 接入 53 个复古游戏资源包、2 万+ 游戏名索引；小悠家、PanSou、QLF 镜像、小宝网盘、谷哥搜、海搜提供跨类型补充。
- **自动多页聚合**：Melost 拉 8 页 × 30 条，Meitizy 最多 4 页 × 10 条，小云新接口 30 条再叠旧版双页，PanSou 取全量 `res=all` 后本地去重。前几版约 120–155 条原始结果，现在顺利时可到 **600–760 条原始结果**；上游限流或超时时会回落到几百条。
- **最多 240 条去重结果**：完整页分页展示，桌面组件默认展示最佳匹配 + 40 条，底部可点「显示更多」每次追加 40 条；结果上限从 120 提升到 240。
- **中文标题相似度**：二元分词、关键词覆盖率、Dice 系数、编辑距离、年份 / 季数一起打分。
- **同资源折叠**：相同分享 ID 合并来源；同名资源折叠为“副本”，不刷屏。
- **链接存活校验**：匿名读取夸克分享元数据，拿到真实标题、体积、文件数和失效状态。
- **一键转存**：配置一次夸克 Cookie，自动在 `/QuarkHunter/<资源名>/` 下建目录并保存。
- **一键复制**：复制链接，自动带上提取码。
- **本机优先**：Node 零依赖，配置只写本地 `data/config.json`，不上传任何服务器。

## 快速开始

### 环境

- Node.js **18.17+**（推荐 20 / 22 / 24）
- Windows 10/11、macOS 或 Linux
- 不需要 `npm install`，项目零第三方依赖
- Windows 桌面组件额外需要 Edge WebView2 Runtime 与 Python 3.12（依赖已随项目放在 `desktop/pydeps/`）

### Windows 桌面组件（推荐）

双击 **`启动桌面组件.cmd`**；想完全静默启动，就双击 **`启动桌面组件.vbs`**。

- 窗口会自动贴到主屏幕右侧并始终置顶，右上角可切换主题、固定/取消固定、隐藏。
- 顶部「全部 / 影视 / 游戏」分段按钮会切换当前模式的来源；选择会被记住，之后搜索只在对应来源里进行。
- 关闭窗口会尝试隐藏到托盘，而不是结束进程；托盘菜单提供「显示 / 隐藏」「贴到桌面右侧」「始终置顶」「打开完整页面」「退出」。
- 启动时如果 `3232` 端口已经有服务会直接复用；没有服务时会自动用 DSH 自带 Node（或系统 Node）启动本地服务。
- 已经有一个组件在运行时，再次启动会把它带回前台，不会打开第二个窗口。
- 设置、Cookie、完整页面仍然使用 `http://127.0.0.1:3232`，点击组件底部按钮会用默认浏览器打开。
- 这是本地 Python + WebView2 外壳，不是单独发行的安装包；`desktop/pydeps/` 已包含 Python 依赖，不需要再执行 `pip install`。

### Windows 完整页面

双击 **`start.cmd`**。

脚本会优先使用系统 PATH 里的 Node；如果找不到，会尝试使用 DeepSeek Harness 自带的 Node 运行时。启动后自动打开：

```text
http://127.0.0.1:3232
```

关闭命令行窗口即可停止服务。

### macOS / Linux

```bash
cd quark-hunter
node src/server.mjs
```

可选参数：

```bash
node src/server.mjs --no-open     # 不自动打开浏览器
PORT=3300 node src/server.mjs     # 指定端口
HOST=0.0.0.0 node src/server.mjs  # 允许局域网访问（默认只监听本机）
```

## 浮窗与划词搜索

### Windows 桌面悬浮组件

桌面组件本体是 `/widget` 页面，由 `desktop/widget.py` 用 WebView2 包成独立窗口：

- 窗口使用真实 Windows Acrylic 模糊（由 DWM 合成）与原生圆角，网页直接铺满窗口；Windows 11 默认的灰色 DWM 轮廓已关闭，不会出现第二层灰框。切到浅色 / 深色主题时，Acrylic 底色跟随切换。
- 最近搜索、主题偏好和当前分类保存在 WebView2 本地存储里；主题在浅色与深色间切换。
- 首页有影视 / 游戏资源库卡片和分类型关键词建议；资源库会显示当前模式实际启用的来源数。
- 单个关键词会先展示「最佳匹配」，再依次列出候选；来源状态点可展开查看每个源的结果数和耗时。最近搜索用芯片展示，结果超出 40 条时可继续展开。
- `Ctrl/Cmd + K` 聚焦搜索框，`Esc` 清空当前关键词。
- 转存需要先在完整页面里配置夸克 Cookie；点击组件底部设置按钮会打开浏览器设置页。
- 不需要常驻浏览器标签页；如果启动后窗口被其他窗口挡住，可以点托盘里的「显示 / 隐藏」或重新运行启动器。

### 浏览器浮动窗口（Document Picture-in-Picture）

点网页右上角的 **浮窗**。

- Chrome / Edge 116+ 会使用 **Document Picture-in-Picture**，窗口浮在其他应用上方；
- 其他浏览器自动打开 446 × 716 的普通弹窗；
- 浮窗里可以搜索、复制链接、直接转存，也可以点右上角打开完整版；
- `Cmd/Ctrl + K` 聚焦搜索框。

浏览器浮窗页面本身是 `/mini`，也可以直接用浏览器打开。它和完整版、桌面组件共用同一套 API、Cookie 与排序逻辑。

### 划词搜索

1. 打开 **设置** → **划词搜索**。
2. 把「划词搜索」按钮拖到浏览器书签栏（Chrome / Edge / Firefox 都支持）。
3. 在任意网页选中片名或关键词，点一下书签。
4. 会自动打开浮窗并搜索选中的文字。

> 有些网站的内容安全策略（CSP）会拦截 `javascript:` 书签。遇到拦截时，复制文字，在浮窗里点粘贴按钮即可。

### 粘贴即搜

浮窗输入框右侧的剪贴板按钮会读取当前剪贴板，并自动清洗：

```text
【流浪地球2】4K高清完整版 → 流浪地球2
三体 电视剧 全30集 → 三体 电视剧
```

## 配置夸克 Cookie（转存必需）

搜索和复制链接**不需要** Cookie；只有“一键转存”需要。

1. 浏览器打开 <https://pan.quark.cn> 并登录。
2. 按 `F12` 打开开发者工具 → **网络 / Network**。
3. 刷新页面，点任意一个发往 `drive-pc.quark.cn` 的请求。
4. 在 **请求标头 / Request Headers** 找到 `Cookie`，复制整行值。
5. 回到工具 → **设置** → 粘贴 → **测试连接** → **保存**。

Cookie 会保存在本机：

```text
data/config.json
```

它只会发往 `pan.quark.cn` / `drive-pc.quark.cn`，不会发给任何搜索源。Cookie 会过期，失效后按同样步骤重新复制即可。

## 搜索源

2026-12-25 实测，本工具默认接入 15 个入口：

| 入口 | 夸克结果量 | 延迟 | 说明 |
|---|---:|---:|---|
| 影盘社 Melost | 239–240 | 1.0–1.6s | 深度索引，8 页 × 30 条，直接返回夸克直链 |
| Meitizy 资源 | 18–35 | 2–3.5s | 10 条/页，最多自动翻 4 页；高频会 429，稍后恢复 |
| 小云搜索 | 8–28 | 1.3–6.5s | 新接口 `limit=30` + 旧接口双页；偶发超时 |
| 爱看搜索 | 1–6 | 0.4s | 公共聚合接口，夸克结果稳定 |
| 海豚搜索 | 0–6 | 0.3s | 页面内嵌 JSON，标题、日期、直链直接可取 |
| 小悠家 KKV | 1–2 | 0.4–1.2s | WordPress 搜索页 + 详情页直链；偶发 500 |
| 热门夸克资源 | 0–1 | 1–12s | 公开夸克库接口，链接带实时校验；偶尔 fetch failed |
| 阿木资源 | 0–10 | 0.8–2s | WordPress REST；PC / Switch 游戏为主，直链来自正文 |
| PanShare 复古游戏 | 0–16 | 首次 3–12s；缓存后即时 | 53 个资源包、21,758 个游戏名；静态索引偶尔取不到 |
| 盘小子 | 0–12 | 3–10s | 需要详情页直链；上游偶尔超时 |
| 盘搜 PanSou | 0–240 | 4–12s | 公共实例 `so.252035.xyz`，取 `res=all` 全量结果后本地去重；可换成自建地址 |
| QLF 盘搜镜像 | 0–91 | 0.4–10s | `so.qlf.net.cn`，87 插件 / 127 频道；与主实例互补 |
| 小宝网盘 | 0–117 | 15–21s | `pan.xbkjz.icu`，6 个 PanHub 插件聚合；直链多但响应慢 |
| 谷哥搜 | 0–10 | 3–7s | SSE 搜索 + 批量解密，每轮约 10 条；偶尔超时 |
| 海搜 | 0 | 0.8s | 共享出口经常 429；保留为可选源 |

PanShare 的数据来自其公开静态索引；适配器优先走 jsDelivr 镜像，失败时回退到官网，并在服务端缓存 6 小时。桌面组件的每次搜索只调用当前分类启用的来源，所以「影视」模式不会带上游戏源；新加入的 QLF 镜像、小宝、谷哥搜均为跨类型源。

同一关键词会并发请求多个入口，**先返回的结果先展示**，最后统一去重、折叠同名副本、按相似度排序：

| 查询 | 15 源原始结果 | 去重 + 折叠后可展示 |
|---|---:|---:|
| 流浪地球 | 约 700–740 | 约 100–125 |
| 三体 | 约 590–760 | 约 125–140 |
| 黑神话 | 约 590–705 | 约 170–200 |

> 原始结果数会随上游限流波动。2026-12-25 复测时海搜持续 429，小云、盘小子、PanSou、PanShare、谷哥搜偶发超时或 fetch failed；新增的 QLF 镜像、小宝、谷哥搜在多个关键词上补到了结果。当前版本实测游戏模式「塞尔达传说」：8 个游戏来源，单次约 100 条原始结果、67 条去重结果（当轮 PanShare 没取到数据；正常情况下会再多一批）。完整调研见 [docs/信源调研-2026.md](docs/信源调研-2026.md)。

研究过、但当前没有接入的站点：

| 站点 | 原因 |
|---|---|
| 电影云集 `bbs.dyyjv.com` / `bbs.dyyjmax.org` | Flarum 接口可通，但 2026-12-24 复测 5 个关键词全部 429/超时；适配代码保留为可选，没有放进默认入口 |
| 追剧吧 `zhuiju.us`、KK 网盘搜、kkso.net | 同类多网盘聚合站；KK 的原生解密接口 404，只能依赖 gugeso 跨站解密；不重复接入 |
| 谷哥搜家族（panso.xin / goupan.top） | 资源与谷哥搜同族且更大，但原生解密接口 404，需要跨站依赖 gugeso；未单独接入 |
| 2fun.live / s.2fun.live | 文档称公开搜索，实测接口返回 402 DEPLOYMENT_DISABLED，服务已停 |
| pansou.de | Next.js 前端可打开，但搜索后端 502、健康检查 Redis 失败；待恢复 |
| pansou.app | `/api/health` 可用，但搜索阶段 Worker exceeded resource limits，暂不可用 |
| 混合盘 hunhepan.com | 开放 API 已改为付费 Token，公开搜索返回 403；不接入 |
| Misoso | 域名 DNS 解析失败，站点不可用 |
| 小宝网盘之外的 PanHub 分支、pansou 公共实例 | 多与现有 PanSou / 小宝插件重合；只保留覆盖互补的 so.qlf.net.cn |
| pan.365wp.top | 搜索返回 70 条，但换链会执行“转存并分享”，存在 WAF / 42901 风险；不作为默认源 |
| susuifa.com | 公开搜索页无结果，后续请求 ECONNRESET；暂不接入 |
| 夸克盘盘 `quarkpanpan.com` | 自建 forum 前端，搜索接口需要单独抓包；优先度低于 KKV 与热门夸克 |
| Switch520 / Gamer520 | WordPress 搜索接口可通，但正文没有明文夸克链接，需要按钮 / 站内接口 |
| 机地 `jidiyouxi.com`、资源避难所 `flysheep6.com` | 候选游戏站；页面结构 / 链接形态尚未完整验证 |
| Steamdownload `steamdownload.cn` | 游戏 / 影视 API 可通，但详情页的夸克字段多为空，未找到稳定的公开直链接口 |
| 泽索搜 `zreso.cn` | API 返回 Turnstile 验证 / 429；不绕过验证码 |
| 鹰搜 `yingso.fun` | 接口 401，需要“安全核验”；不绕过 |
| Miosou | 页面使用 Anubis 工作量证明挑战 |
| Pan666 | Cloudflare 520 |
| 极客盘、sdso、panta、sousou | 本机连接失败、567 挑战页或无法稳定直连 |
| 乐搜视界、5266ys | 站内搜索/详情页结构不稳定，未优先接入 |
| Quark4K | Flarum 接口可通，但搜索相关性不可用（搜“流浪地球”返回《吞噬星空》） |

更完整的调研过程、PanSou 113 个插件枚举结果和每个源的数量/延迟，见 [docs/信源调研-2026.md](docs/信源调研-2026.md)。

游戏资源、游戏引擎/平台、影视论坛等后续扩展候选，见 [docs/扩展信源候选-2026.md](docs/扩展信源候选-2026.md)。

> 公开搜索站没有权威总数。本轮能从 PanSou 仓库枚举到 113 个插件，本机构建后 75 个可加载；2026-12-25 新增 QLF 镜像、小宝、谷哥搜三个源，并把 Melost 拉深到 8 页、PanSou 改成全量结果本地去重，默认接入共 15 个。所有新源均为公开访问，不绕过 Turnstile / Anubis / 登录墙，也不自动执行“转存并分享”来换取链接。

## 排序是怎么打的

`src/rank.mjs` 对每个结果计算 1–99 的相似度：

```text
基础分 = 100 × (0.55 × 关键词覆盖率 + 0.30 × Dice 系数 + 0.15 × 编辑距离相似度)
```

再加/减：

- 标题精确包含查询词：`+12`
- 年份一致 / 冲突：`+4 / -5`
- 季数或续作序号一致 / 冲突：`+10 / -15`
- 4K、原盘、REMUX：`+0.8 ~ +2`
- 链接校验有效：`+3`
- 扫码、公众号、防失联等垃圾词：`-18`
- 已确认失效：沉底
- 关键词覆盖过低：最高只给 38 分，避免“流浪”和“地球”硬凑

去重分两层：

1. 按夸克分享 ID 合并，多个来源记为同一资源；
2. 按去噪音后的标题折叠同名副本，主卡片右侧显示“N 个副本”。

## 转存是怎么做的

`src/quark.mjs` 使用夸克网页端的私有接口（不是官方开放 API）：

1. `POST /share/sharepage/token` 用分享 ID 和提取码换 `stoken`；
2. `GET /share/sharepage/detail` 读根目录文件列表；
3. 查询/创建 `/QuarkHunter` 目录；
4. 在目录下按资源标题建子目录；
5. `POST /share/sharepage/save` 提交 `fid_list` + `fid_token_list`；
6. 轮询 `/task` 直到任务完成。

这套接口来自夸克网页端，**可能随官方改版失效**。如果转存突然全部失败，先重新复制 Cookie；仍然失败再提 issue。

## 目录结构

```text
quark-hunter/
├─ src/
│  ├─ server.mjs          # HTTP 服务、API、静态文件
│  ├─ config.mjs          # 本地配置读写
│  ├─ query.mjs           # 关键词变体（中文去空格 / 去修饰词）
│  ├─ quark.mjs           # 夸克分享校验 / 目录 / 转存
│  ├─ rank.mjs            # 中文相似度、去重、排序
│  ├─ util.mjs            # URL / 日期 / 并发工具
│  └─ engines/
│     ├─ index.mjs        # 搜索引擎注册表
│     ├─ melost.mjs       # 影盘社
│     ├─ meitizy.mjs      # Meitizy
│     ├─ yunso.mjs        # 小云（新旧接口）
│     ├─ ikantv.mjs       # 爱看
│     ├─ haitunsou.mjs    # 海豚
│     ├─ kkv.mjs          # 小悠家 KKV
│     ├─ quarkres.mjs     # 热门夸克资源
│     ├─ amu.mjs          # 阿木资源
│     ├─ panshare.mjs     # PanShare 复古游戏索引
│     ├─ pansou.mjs
│     ├─ panxiaozi.mjs
│     ├─ haisou.mjs
│     └─ dyyj.mjs         # 电影云集适配（可选，默认未启用）
├─ public/
│  ├─ index.html           # 完整页面
│  ├─ styles.css
│  ├─ app.js
│  ├─ mini.html            # 浏览器浮窗
│  ├─ mini.css
│  ├─ mini.js
│  ├─ widget.html          # Windows 桌面组件页面
│  ├─ widget.css
│  ├─ widget.js
│  └─ favicon.svg
├─ desktop/                # Windows 桌面悬浮组件（pywebview + WebView2）
│  ├─ widget.py            # 窗口、托盘、单实例、剪贴板与 JS 桥
│  ├─ pydeps/              # 随项目附带的 Python 依赖
│  └─ assets/              # 图标
├─ test/                   # node:test 单元测试
├─ scripts/smoke.mjs       # 命令行冒烟测试
├─ docs/                   # 截图与调研
├─ data/                   # 运行时生成，存 Cookie；已 gitignore
├─ start.cmd
├─ 启动桌面组件.cmd
├─ 启动桌面组件.vbs
└─ package.json
```

## API

本地服务只监听 `127.0.0.1`，默认端口 `3232`。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/mini` | 浏览器浮窗页面（独立静态页，共用 API） |
| GET | `/widget` | Windows 桌面组件页面（独立静态页，共用 API） |
| GET | `/api/health` | 服务状态、搜索源列表 |
| GET | `/api/config` | 公开配置（不含 Cookie） |
| POST | `/api/config` | 保存设置；带 Cookie 时先校验 |
| POST | `/api/quark/test` | 测试 Cookie |
| GET | `/api/quark/me` | 当前账号信息 |
| POST | `/api/search` | `{engine, q}`，单源搜索 |
| POST | `/api/rank` | `{q, results}`，去重 + 排序 |
| POST | `/api/verify` | `{items}`，最多 12 条链接存活校验 |
| POST | `/api/quark/save` | `{url, passcode, title}`，一键转存 |

所有 POST 接口校验同源 `Origin`，并做了简单的本机速率限制。

## 测试

```bash
node --test test/*.test.mjs
```

覆盖：

- 中文季数 / 续作数字识别
- 相似度排序与失效沉底
- 同分享 ID 合并、同名副本折叠
- 夸克 URL / 提取码解析
- 夸克转存请求序列（mock fetch，验证目录创建、广告过滤、任务轮询）
- 新信源解析（Melost、Meitizy、海豚、爱看、小云、小悠家、热门夸克、阿木、PanShare、PanSou、QLF、小宝、谷哥搜，mock fetch）

命令行冒烟：

```bash
node scripts/smoke.mjs 流浪地球2
```

## 已知限制

- 公开搜索源随时可能限流、改接口或关站；单个源失败不会影响其他源。
- Melost 单源可返回约 240 条；Meitizy 高频时会 429，稍后自动恢复；海搜共享出口长期 429；小云、盘小子、PanSou、热门夸克、小悠家、PanShare、谷哥搜会间歇性超时 / 500 / fetch failed，面板会逐源显示状态。
- PanShare 首次加载约 1 MB 索引时可能较慢，服务启动后会在后台预取，成功加载后缓存 6 小时；它主要是复古 / 掌机合集，现代 3A 游戏更多依赖阿木资源。
- 盘小子和公共 PanSou 偶尔超时；工具会先展示已返回的结果，并在慢源最长约 30 秒后结束等待（小宝网盘通常需要 15–21 秒）。
- 桌面组件需要 Windows 10/11、Edge WebView2、Python 3.12 与 Node.js；它不是独立 `.exe`，随项目附带 `desktop/pydeps/`。隐藏后从托盘恢复；托盘菜单被系统折叠时，重新运行启动器也会把已有组件带回前台。
- 浏览器浮窗置顶依赖 Document Picture-in-Picture（Chromium 116+）；Safari / Firefox 会降级为普通弹窗。部分网站会拦截 `javascript:` 书签，此时用粘贴按钮。
- 夸克私有接口可能失效；转存属于“尽力而为”，重要资源建议同时复制链接。
- 只搜索公开分享，不绕过提取码、不破解、不抓取私有内容；也不绕过 Turnstile / Anubis / 登录核验。
- 结果版权归原作者 / 版权方所有，请支持正版。

## 隐私

- 配置（包括 Cookie）只写入本机 `data/config.json`。
- Cookie 只用于 `pan.quark.cn` / `drive-pc.quark.cn`。
- 搜索关键词会发送给所选公开搜索源（影盘社、Meitizy、小云、爱看、海豚、小悠家、热门夸克、阿木资源、PanShare、盘小子、PanSou、QLF 镜像、小宝网盘、谷哥搜、海搜）。
- 没有统计、没有遥测、没有远程日志。

## 发布到 GitHub

仓库地址：[github.com/wangzichang333/quark-hunter](https://github.com/wangzichang333/quark-hunter)。

- **更新代码**：双击项目根目录的 `发布到GitHub.cmd`。脚本会暂存所有已跟踪文件的改动，有变更时自动创建 commit 并推送到 `origin`。
- **下载发布包**：在 [Releases](https://github.com/wangzichang333/quark-hunter/releases) 下载 Windows 桌面组件压缩包（包含 `desktop/pydeps/`）。
- **换一台机器**：安装 Git 与 GitHub CLI 后执行 `gh auth login --hostname github.com --git-protocol https --web`，再 `git clone` 仓库即可继续使用同一套流程。
- **不会上传**：`data/`（可能包含 Cookie）、`research4/`（第三方调研源码）、`node_modules/`、日志、Python 缓存和 zip 包；这些都已写入 [`.gitignore`](.gitignore)。

## 许可证

本项目采用 [MIT License](LICENSE)。`desktop/pydeps/` 中的第三方 Python 依赖保留各自原许可证；使用或再分发时请一并遵守。

## 免责声明

本项目仅用于学习、研究与个人技术交流，不存储、不托管、不传播任何资源文件。所有搜索结果均来自第三方公开站点，与本项目无关。请遵守当地法律法规与各平台服务条款；因使用本项目产生的任何后果由使用者自行承担。