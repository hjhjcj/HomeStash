# 寻物记 HomeStash

离线优先（Local-First）的 iOS / Android 家庭物品收纳分布登记 App。

## 核心特性
- **纯本地离线 SQLite + FTS5**：断网毫秒级找物，支持别名/同义词、位置路径与保质期倒计时检索（内置降级分词匹配，确保所有设备可用）。
- **树形空间目录**：支持 `房屋 → 房间 → 家具/区域 → 收纳容器` 嵌套与位置移动（内置防成环保护）。
- **扫码贴纸 & 矢量 PDF 打印**：每个容器生成 `homestash://c/<id>` 二维码；支持导出 `40×30mm` / `50×30mm` 热敏贴纸及 `A4 24格` PDF，并支持预印空白贴纸扫码建箱。
- **WebDAV 跨平台同步 & iCloud 备份**：支持坚果云、群晖/威联通 NAS、Nextcloud、AList；按设备分离写入增量记录并按时间戳/设备号确定性合并，图片按 SHA-256 哈希去重；iOS 支持通过系统文件导出/恢复 `.homestash.json` 归档至 iCloud 云盘。
- **BYOK 大模型接入**：支持自配阿里百炼（通义千问 VL）、Google Gemini、OpenAI 兼容接口或局域网 Ollama 实现拍照批量识物与隐私友好的自然语言找物（仅发问题不传全库）。

## 方式一：本机快速真机体验（Expo Go）

1. 手机安装 **Expo Go**，并确保与 Mac 在同一 Wi-Fi 下。
2. 启动开发服务并扫码：

```bash
npm start
```

## 方式二：打独立安装包（Android 直接出 `.apk` + iOS 个人 Apple ID 7 天签名）

因本机为 8GB 内存设备且未安装重型原生编译环境，推荐通过 **云端编译** 出包：

### A. Android 独立 `.apk`（两条路任选）
1. **最省事（Expo EAS 云端，无需 GitHub）**：
   ```bash
   npx eas-cli login
   npx eas-cli build -p android --profile preview
   ```
   编译完成后终端会输出 `.apk` 下载链接和二维码，发到 Android 手机即可直接安装。
2. **免 Expo 账号（GitHub Actions 直接出，支持自动发 Releases）**：
   - **自动发双端 Releases**：在本机推送版本标签 `git tag v1.0.0 && git push origin v1.0.0`，GitHub Actions 会自动编译 Android `.apk` 与 iOS `.ipa`，并自动创建对应版本的 **GitHub Release** 挂载下载包。
   - **手动触发**：打开仓库 **Actions** → **Check & Build Standalone Packages** → **Run workflow**，选择 `target`（`android` / `ios` / `both`）；若同时填写 `release_tag`（如 `v1.0.0`），编译完也会自动发布到 **Releases**。

### B. iOS 独立安装包（个人 Apple ID 免费 7 天签名）
苹果对个人免费 Apple ID 的 7 天签名不开放 EAS 云端自动签发，标准流程为：**云端生成未签名 `.ipa` → 本机免 Xcode 用个人 Apple ID 签名装入 iPhone**：
1. 在 GitHub Actions 运行 **Check & Build Standalone Packages**（`target` 选 `ios` 或 `both`），下载产物 `HomeStash-ios-unsigned-ipa` 解压得到 `HomeStash-ios-unsigned.ipa`。
2. 在 Mac 上打开免费的 **Sideloadly** 或 **AltStore**：
   - 用数据线连接 iPhone，拖入 `HomeStash-ios-unsigned.ipa`；
   - 输入你的**个人 Apple ID** 点击 Start/Install；
   - 首次安装后在 iPhone「设置 → 通用 → VPN 与设备管理」信任该 Apple ID 开发者证书即可独立运行（每 7 天续签一次；使用 AltStore 可同 Wi-Fi 自动续签）。

## 常用脚本

```bash
npm run typecheck   # TypeScript 类型检查
npm test            # 运行单元测试
```
