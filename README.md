# 苍之彼方的四重奏 · 小米手环移植版

将 PC 视觉小说《苍之彼方的四重奏》**共通线（第 1～6 话 + 第 3 话 After）**移植到小米手环 Pro 系列（336×480，Xiaomi Vela 快应用）的横屏视觉小说引擎工程。

> 「有了这个，你就可以飞到任何地方了。」
> 「因为我们在同一片天空下啊。」

- 包名：`com.18sxb.aokana`（单包全量）/ `com.18sxb.aokana1`、`com.18sxb.aokana2`（上下分包）
- 名称：苍之彼方的四重奏
- 构建工具：`aiot-toolkit 2.0.5`（`aiot build` / `aiot release`）
- 设备：小米手环 8 Pro / 9 Pro（336×480）等 Pro 系列
- 完全免费，仅供学习交流，禁止二次配布与售卖；原作版权归 sprite 所有。

---

## 一、安装

下载 `dist/release/` 中的正式版 rpk：

| 文件 | 内容 | 约大小 |
| --- | --- | --- |
| `com.18sxb.aokana.release.1.0.0.rpk` | 单包全量版（共通线全部章节） | 19 MB |
| `com.18sxb.aokana1.release.1.0.0.rpk` | 上部包（b001/b002/b003/b003a） | 11 MB |
| `com.18sxb.aokana2.release.1.0.0.rpk` | 下部包（b004/b005/b006_1/b006_2） | 12 MB |

单包与分包二选一。用 AstroBox / 小米手环快应用安装工具推送即可。
开发版（debug 签名）与正式版（release 签名）不可混装覆盖，需先卸载旧包。

---

## 二、功能一览

- **伪横屏阅读**：手环物理屏为 336×480 竖屏，背景铺满，文字/按钮/立绘/对话框通过 `rotate(90deg)` 在页面内旋转，侧握手腕时即为正向横屏。
- **剧情引擎**：逐字显示、点击/滑动推进、自动播放、回看 LOG、选项分支、5 个存档槽、快捷菜单。
- **立绘系统**：普通立绘按剧本 X/Y 与 alpha 内容包围盒定位，脚底贴底；飞行立绘按 X 排序分屏、多立绘缩小居中；飞行与普通同屏时左右分半，全部快照出屏数为 0。
- **设置与实验室**：显示速度、字号、LOG、自动存档、沉浸式阅读、保持常亮、自动播放按钮、长按隐藏界面、信息胶囊（时间 + 电量）。
- **信息胶囊**：横屏左上角 190×50 半透明圆角胶囊，显示 `HH:MM` 与电量；电量通过 `@system.event` 订阅 `usual.event.BATTERY_CHANGED` 获取（避免 Pro 系列不支持 `system.battery` 的问题），默认开启。
- **覆盖存档确认弹窗**：覆盖已有存档或空槽时二次确认；自动存档与空槽不弹窗。
- **收集页**：章节完成记录（共通线无个人线结局）。
- **首次启动**：首次打开进入「性能」页，可开关 LOG 与自动存档。

---

## 三、移植过程详解

### 1. 资源解包与剧本提取

原始游戏是 Unity 打包的 Windows 版。用 `tools/unityfs.js`、`tools/sfile.js` 解析 UnityFS/SFile，
从资源包中解出 `.ks` 剧本与立绘/背景纹理。共提取 7 份共通线剧本保存到 `tools/data/ks_*.txt`：

| 章节 | 剧本文件 | 内容 |
| --- | --- | --- |
| b001 | `ks_91b0595e.txt` | 第 1 话 |
| b002 | `ks_9a95da5e.txt` | 第 2 话 |
| b003 | `ks_362a59f9.txt` | 第 3 话 |
| b003a | `ks_23614f65.txt` | 第 3 话 After |
| b004 | `ks_49e19792.txt` | 第 4 话 |
| b005 | `ks_3f0ff579.txt` | 第 5 话 |
| b006 | `ks_7f995d14.txt` | 第 6 话 |

### 2. `.ks` 剧本解析

`tools/ks_parse.js` 把 `.ks` 逐行转为控制流指令：
- 台词 `【角色】：正文`
- 标签 `label:`、条件 `if / else / endif`、跳转 `jump :label`
- 选项 `select 1:"..." 2:"..." OUTLINE:"..."`
- 场景 `scene`、立绘 `bustshotN 名字 X:... Y:...`、`voice`、`bgm`、`se`、flag 操作

`tools/ks_to_scene2.js` 进一步把指令流按场景展开，处理立绘槽位状态（含 `scene erase`、
同角色多槽位去重、非角色图占位清理），输出中间场景 JSON 到 `out/`。

### 3. 背景去重与压缩

原图数量多、体积大，手环存储与内存有限：
- 按像素差异阈值（TH=8）聚类合并近似背景（例如仅表情不同的 `n_VCG05_11..16` 合并为 1 张），
  md5 相同的也合并。
- 逐张自适应 PNG 量化：按 128/96/64/48/32/24/16/12/8 色依次尝试，直到单张 ≤45 KB。
  653 张 → 435 张，平均约 37 KB。
- Vela `<image>` 不支持 JPG，背景统一保留 PNG；映射表见 `tools/data/bg_*.json`。

### 4. 立绘处理与旋转

- 角色立绘通过 `tools/data/cang_bust_map_final.json` 映射到最终文件名，共 79 张。
- 立绘与背景同向存储：顺时针旋转 90° 存为横图，显示尺寸按原游戏 1280×720 → 横屏 480×336 缩放（`SCALE = 336/720`）。
- 原生尺寸表 `BUST_INFO` 与 alpha 内容包围盒表 `ALPHA_BBOX`（各 79 项）内嵌在 `detail.ux`，
  由 `tools/data/bust_alpha.json` 生成。包围盒用于消除透明底边造成的“飘起来”。

### 5. 剧情数据格式与分片

`tools/rebuild_build.py` 将中间场景 JSON 重建为引擎直接读取的紧凑格式：

```json
{
  "snaps": [ [ {"s":"asuA03S_asuH01Sa.png","x":0,"y":180} ], ... ],
  "scenes": [ { "background":"n_BG00K_s01.png", "dialogues":[ {"character":"晶也","text":"...","b":3} ], "choices":[...] } ]
}
```

- 同一立绘组合只存一份快照表 `snaps`，对话里只保存下标 `b`，显著减小体积。
- 共 **1829 个场景、14605 句对话**。
- 为避免手环读取大文件卡死，单片限制 ≤350 KB；b003、b006 按场景边界拆片，
  最终 8 个分片：`b001, b002, b003, b003a, b004, b005, b006_1, b006_2`。

### 6. 天空/飞行场景清理

对 `n_AKECG*` / `flyBG*` / `AKFC*` 等 677 个天空/飞行背景场景，
在快照中过滤掉普通立绘（共移除 938 条），只保留 `BUST_INFO` 名第 4 位为 `F`/`I` 的 12 张飞行立绘。

### 7. 引擎实现（Vela 快应用）

- `build/src/pages/index/index.ux`：主菜单、存档读取、设置、性能、实验室、收集、关于。
- `build/src/pages/detail/detail.ux`：剧情引擎，主要逻辑：
  - `loadChapter`：按 `fileList` 读取分片，按 `snaps` 下标还原立绘快照。
  - `updateSpriteLayers`：核心立绘定位算法。
    - 普通立绘：`centerX = 240 + X * SCALE`，过近时左右错开；脚底贴屏幕底边，按 `ALPHA_BBOX` 计算可见高度并统一缩放到 296px 内。
    - 飞行立绘：按 X 排序分屏，多立绘时缩小，居中限屏。
    - 飞行与普通同屏时左右分半，避免互相遮挡。
    - 最终换算为竖屏 `left/top`，确保所有快照出屏数为 0。
  - `saveRecoveryData` / `loadRecoveryData`：5 槽存档，存 `storage` 的 `recoveryData` 键，记录章节、场景、对话下标、速度与选项序列。
  - `markChapterDone` / `getFin`：章节完成记录与收集页点亮。
  - `refreshInfo` / `subscribeBattery`：30 秒刷新时间，订阅 `usual.event.BATTERY_CHANGED` 更新电量胶囊。

### 8. 分包构建

三个工程共享同一套 `index.ux`，`detail.ux` 仅 `fileList` 与 `PACK_END` 不同：

| 工程 | 分片 | `PACK_END` |
| --- | --- | --- |
| `build/`（单包） | 全部 8 片 | 7 |
| `packs/pack1/` | b001/b002/b003/b003a | 3 |
| `packs/pack2/` | b004/b005/b006_1/b006_2 | 3 |

每个包只携带自己的分片数据与图片资源，减少单包体积。两包共用 `recoveryData` 存档键。

### 9. 构建与签名

`/sdcard` 是 FUSE，不支持软链接，因此所有构建都同步到 ext4 工作区 `/root/vela-build/` 再执行：

```sh
sh build.sh                 # 单包开发版
sh packs/pack1/build.sh     # 上部包开发版
sh packs/pack2/build.sh     # 下部包开发版

sh build.sh release         # 正式版（需 sign/release/ 证书）
sh packs/pack1/build.sh release
sh packs/pack2/build.sh release
```

正式版证书为自签 RSA 2048（10 年，`/C=CN/O=18sxb/CN=com.18sxb.aokana`），
**私钥不入库**（`.gitignore` 排除 `sign/` 与 `*.pem`）。

---

## 四、数据规模汇总

| 项目 | 数量 |
| --- | --- |
| 章节分片 | 8（b001…b006_2） |
| 场景 | 1829 |
| 对话 | 14605 句 / 约 26 万字 |
| 立绘 | 79 张（含 12 张飞行立绘） |
| 背景 | 435 张（336×480 PNG，单张 ≤45 KB） |
| 天空/飞行场景 | 677（只保留飞行立绘） |
| 存档槽 | 5 |

---

## 五、目录结构

```
build/src/                 单包全量工程源码
  pages/index/index.ux     主菜单、设置、性能、实验室、收集、关于
  pages/detail/detail.ux   剧情引擎、立绘定位、选项、存档
  common/*.txt             8 个剧情分片
  common/*.png             79 立绘 + 435 背景 + logo/cover/tutorial
packs/pack1|pack2/         上下分包工程（fileList / PACK_END 不同）
tools/                     .ks 解析、场景重建、资源映射脚本
tools/data/                转译输入：ks 文本、映射表、alpha 包围盒
dist/release/              三份正式版 rpk
preview/                   渲染预览图
简介.md                    发布用游戏简介
项目摘要.md                迁移用关键事实摘要
```

---

## 六、已知限制

- 本移植仅包含**共通线**，不含各角色个人线与分支结局；收集页为章节完成记录。
- 电量依赖系统事件 `usual.event.BATTERY_CHANGED`，仅在电量变化时推送，胶囊初始显示 `--`，收到事件后更新为百分比。
- 两个分包共用 `recoveryData` 存档键，跨包进度不自动衔接。
- 静态/编译验证已通过，真机 UI 表现需自行确认。

---

## 七、版权与免责

原作《苍之彼方的四重奏》版权归 **sprite** 所有。本移植仅供学习交流，
**禁止二次配布和售卖**，请在合法拥有原作的前提下使用。
