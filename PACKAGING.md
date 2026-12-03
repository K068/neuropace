# NeuroPace 三端原生打包指南

NeuroPace 采用 **同一套 React + TypeScript + Vite 前端代码**（`src/core/` 纯 TS 底层引擎 + `src/app/` 双端自适应壳层），通过以下三套原生壳封装输出安装包：

- **Windows 桌面端**：Tauri 2.0（`src-tauri/`），输出 `.exe`（NSIS 安装包）与 `.msi`。
- **Android 手机端**：Capacitor 7（`android/`），输出 `.apk`。
- **iOS 手机端**：Capacitor 7 Swift Package Manager（`ios/`），输出 `.ipa`。

---

## 1. Windows 桌面端打包（Tauri 2.0）

在 Windows 10/11 环境下准备好以下依赖：
1. **Node.js 20+**
2. **Rust 工具链**（[rustup.rs](https://rustup.rs/)，默认 MSVC 工具链 `x86_64-pc-windows-msvc`）
3. **Microsoft C++ Build Tools**（Visual Studio Build Tools 中的“使用 C++ 的桌面开发”）
4. **WebView2 Runtime**（Windows 11 已自带）

执行构建命令：
```bash
npm install
npm test
npm run tauri:build
```

产物输出路径：
- `src-tauri/target/release/bundle/nsis/NeuroPace_1.0.0_x64-setup.exe`
- `src-tauri/target/release/bundle/msi/NeuroPace_1.0.0_x64_en-US.msi`

本地开发调试桌面端：
```bash
npm run tauri:dev
```

---

## 2. Android 手机端打包（Capacitor 7）

需要 **JDK 21** 与 **Android SDK**（`ANDROID_HOME` 已配置）：

```bash
npm install
npm test
npm run android:apk
```

产物输出路径：
- `android/app/build/outputs/apk/debug/app-debug.apk`

如需构建正式签名 Release APK，可在 `android/app/build.gradle` 配置 `signingConfigs` 后执行：
```bash
npm run cap:sync
cd android && ./gradlew assembleRelease
```

---

## 3. iOS 手机端封装（Capacitor 7 → `.ipa`）

> **环境说明**：iOS `.ipa` 必须使用 macOS + Xcode SDK（`iphoneos`）编译，Linux 服务器无法直接产出可执行的 ARM64 `.ipa` 二进制包。仓库已将 `ios/` 原生工程（SPM 免 CocoaPods 依赖）、AppIcon 图标、`Info.plist` 与一键构建脚本全部配置就绪。

### 方式 A：零 Mac 云端构建 `.ipa`（推荐，GitHub Actions）

1. 将代码推送到 GitHub 仓库的 `main` 或 `feat/app-shell` 分支（或在 GitHub → Actions 手动点击 `workflow_dispatch`）。
2. Workflow（`.github/workflows/build-native.yml`）会在 `macos-15` 上自动运行 `scripts/build-ios-ipa.sh`。
3. 构建完成后在 Artifacts 中下载 **`NeuroPace-iOS-IPA`**，解压得到 `NeuroPace-v1.0.0-ios-unsigned.ipa`。

### 方式 B：在本地 Mac 编译 `.ipa`

在安装了 Xcode 的 macOS 终端中执行：

```bash
npm install
npm test
npm run ios:ipa
```

产物输出路径：
- `ios/build/NeuroPace-v1.0.0-ios-unsigned.ipa`

也可运行 `npx cap open ios` 在 Xcode 中选择已连接的 iPhone，登录 Apple ID 后直接点击 Run 真机调试安装。

### 如何安装未签名 `.ipa` 到 iPhone 测试

由于未配置付费开发者企业签名，`NeuroPace-v1.0.0-ios-unsigned.ipa` 为未签名测试包，可使用**免费个人 Apple ID** 通过以下任一工具自签装入 iPhone：

1. **Sideloadly**（Windows / macOS 通用）：USB 连接 iPhone，拖入 `.ipa`，填入个人 Apple ID 完成本地重签安装。
2. **爱思助手 / AltStore / SideStore**：同样支持导入 `.ipa` 并用个人 Apple ID 签名安装到真机。
3. 首次安装后，在 iPhone 上前往 **「设置 → 通用 → VPN 与设备管理」**，信任对应开发者账号即可正常打开使用（有效期 7 天，随时重签即可）。

---

## 4. GitHub Actions 自动三端打包

仓库内置 `.github/workflows/build-native.yml`：在 GitHub 推送 `main` / `feat/app-shell` 或手动触发 `workflow_dispatch` 时，会自动在 `windows-latest`、`ubuntu-latest` 与 `macos-15` 上并发打出 Windows `.exe/.msi`、Android `.apk` 与 iOS `.ipa` 产物。
