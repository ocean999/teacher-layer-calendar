# 教师双图层时间轴桌面日历 v2.0.0（Windows 独立版 + 安卓 APK · iOS 18 HIG 重构）

专为教师与班主任设计的 **iOS 18 / iPadOS HIG 风格** 双图层时间轴桌面日历：

### v2.0.0 主要升级
- **iOS 18 / iPadOS 视觉重构**：全面移除按钮、菜单、页签上的彩色 Emoji，统一替换为 71 枚 SF Symbols 风格单色线性 SVG 图标（`1.75px` 描边）；顶栏采用一体化毛玻璃导航栏与滑动白色底块分段控制器；「今天」在月视图与周/日视图统一使用实心红圆白字徽章；网格线弱化为 `0.5px` 极细分割线；日程块改为 **左侧 3.5px 饱和色竖条 + 半透明同色柔光底 + 8px 圆角**；右侧「待办通览」对齐 iOS「提醒事项」；设置页重构为 Inset Grouped 分组卡片 + 彩色圆角图标块 + `44×26` iOS 绿色开关。
- **防误删、全天事项与提醒升级**：新增 **`Ctrl+Z` 撤销栈 + Toast「撤销」按钮 + 操作时间轴与回收站**；新增**全天 / 截止事项行**（周/日顶部固定条与月视图横幅）；提醒卡片新增**延后 10/30 分钟**、**重要事项每 10 分钟重复追问**、开机逾期补报与 **Bark / 钉钉 / 企微 Webhook** 推送。
- **富待办、完整重复与右键菜单**：重复周期扩展至 9 种（含**法定工作日跳过放假含补班**与**每年农历生日/纪念日**）并支持重复截止日与法定节假日在线同步；待办新增**分类标签**、**子任务清单（Checklist）**、备注区 **`Ctrl+V` 粘贴并压缩图片附件**；全界面接入原生 iOS 毛玻璃右键菜单（完成 / 重要 / 顺延 / 推迟一周 / 单独云游便签 / 编辑 / 删除）。
- **桌面形态、`.ics` 互通、统计与安全**：新增**云游迷你小窗**（拖近屏幕右缘自动贴边隐藏、下一节课、内置 **25:00 专注番茄钟**）、**`Ctrl+Alt+Q` Spotlight 全局随手速记**、**`Ctrl+Alt+M` 鼠标穿透桌面模式**、**`.ics` (RFC 5545) 标准日历导入与导出**、**可视化周报图表**（完成率环形图与分类/课时柱图）、**4 位隐私锁屏密码**（默认 `1234`）、**WebDAV ETag 校验**、**局域网 6 位动态配对码**与 **14 天本地快照自动备份回滚**。
- **修复在线检查更新 HTTP 403**：`desktop/updater.js` 全面规范化各类 GitHub URL，新增 `releases/latest`、`releases.atom`、`tags.atom`、`raw.githubusercontent.com`、`cdn.jsdelivr.net` 多通道直连及 10 分钟内存缓存与 ETag，触发匿名频率保护时给出友好提示。
- **保留全部原有核心能力**：月视图默认隐藏课表开关、鼠标滚轮上下切月、单击进周视图 / 双击留月视图添加待办、锁定沉底防 `Win+D` 且可增删待办、班级课表叠加（最多 3 个班级）与调课范围双向同步、作息节次磁吸与批量排作息、Excel/Word/OCR 三合一智能导入、倒数日与连堂课识别、红顶双环撕页日历图标。

---

## 一、直接下载与使用

- 最新正式版下载：https://github.com/ocean999/teacher-layer-calendar/releases/latest
- **Windows 绿色独立版**：解压 `TeacherLayerCalendar-v2.0.0-Windows-x64.zip`（或打开 `dist\TeacherLayerCalendar-win-x64\`），双击 **`教师双图层日历.exe`** 即可运行。
  > 若电脑之前运行着旧版本，请先在右下角系统托盘右键旧版 →「彻底退出桌面日历」，再启动新版。
- **Android 安装包**：下载安装 `TeacherLayerCalendar-v2.0.0-Android.apk`（支持 4×2 桌面小组件与坚果云无跨域直连同步）。

## 二、一键上传到 GitHub（自动云端编译 Windows + Android APK）

```powershell
node scripts/upload-to-github.js <你的GITHUB_TOKEN> teacher-layer-calendar
```

脚本会同步更新仓库简介、推送源码并更新 `v2.0.0` 标签，触发 GitHub Actions 自动编译并发布 Windows 与 Android 安装包。
