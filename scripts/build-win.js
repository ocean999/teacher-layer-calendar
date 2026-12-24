// 打包生成 Windows 独立绿色免安装版（教师双图层日历.exe + 压缩包）并同步安卓前端资源
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PKG = require(path.join(ROOT, 'package.json'));
const ELECTRON_DIST = path.join(ROOT, 'node_modules', 'electron', 'dist');
const DIST_DIR = path.join(ROOT, 'dist');
const OUT_DIR = path.join(DIST_DIR, 'TeacherLayerCalendar-win-x64');
const APP_DIR = path.join(OUT_DIR, 'resources', 'app');
const ANDROID_WEB = path.join(ROOT, 'android', 'app', 'src', 'main', 'assets', 'web');
const ZIP_OUT = path.join(DIST_DIR, `TeacherLayerCalendar-v${PKG.version}-Windows-x64.zip`);

function copyDir(src, dst, filterFn = null) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (filterFn && !filterFn(s, entry.name, entry.isDirectory())) continue;
    if (entry.isDirectory()) copyDir(s, d, filterFn);
    else fs.copyFileSync(s, d);
  }
}

console.log(`[1/4] 同步 shared/web -> android/app/src/main/assets/web ...`);
fs.rmSync(ANDROID_WEB, { recursive: true, force: true });
copyDir(path.join(ROOT, 'shared', 'web'), ANDROID_WEB);

if (!fs.existsSync(path.join(ELECTRON_DIST, 'electron.exe'))) {
  throw new Error('未找到 node_modules/electron/dist/electron.exe，请先执行 npm install。');
}

console.log(`[2/4] 复制 Electron 运行时到 ${OUT_DIR} ...`);
fs.rmSync(OUT_DIR, { recursive: true, force: true });
copyDir(ELECTRON_DIST, OUT_DIR);

// 移除默认示例包，写入我们的应用代码
const defaultAsar = path.join(OUT_DIR, 'resources', 'default_app.asar');
if (fs.existsSync(defaultAsar)) fs.rmSync(defaultAsar, { force: true });

// 重命名主可执行文件
const EXE_OUT = path.join(OUT_DIR, '教师双图层日历.exe');
fs.renameSync(path.join(OUT_DIR, 'electron.exe'), EXE_OUT);

// 若桌面图标尚未生成，自动调用纯 Node 图标生成器生成全平台日历图标
const ICO_PATH = path.join(ROOT, 'desktop', 'assets', 'app-icon.ico');
if (!fs.existsSync(ICO_PATH)) {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'generate-icons.js')], { stdio: 'inherit' });
}

// 在 Windows 上直接把多分辨率日历 .ico 写入 教师双图层日历.exe 的 PE 图标资源（替换 Electron 默认原子图标）
if (process.platform === 'win32' && fs.existsSync(ICO_PATH)) {
  console.log(`[2.5/4] 写入 Windows 可执行文件日历图标 -> ${EXE_OUT} ...`);
  const patchScript = path.join(os.tmpdir(), `tlc_patch_ico_${Date.now()}.ps1`);
  const psContent = `
param([string]$ExePath, [string]$IcoPath)
$ErrorActionPreference = 'Stop'
$cs = @'
using System;
using System.IO;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class PeIconPatcher {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern IntPtr BeginUpdateResourceW(string pFileName, bool bDeleteExistingResources);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool UpdateResourceW(IntPtr hUpdate, IntPtr lpType, IntPtr lpName, ushort wLanguage, byte[] lpData, uint cbData);
  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern bool EndUpdateResourceW(IntPtr hUpdate, bool fDiscard);
  [DllImport("shell32.dll")]
  public static extern void SHChangeNotify(uint wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);

  public static void Patch(string exePath, string icoPath) {
    byte[] ico = File.ReadAllBytes(icoPath);
    if (ico.Length < 6) throw new Exception("Invalid ICO file");
    int count = BitConverter.ToUInt16(ico, 4);
    if (count <= 0) throw new Exception("ICO has no images");

    // Remove existing Electron icon entries (#1..#4) so Windows Explorer always picks our calendar icon group
    IntPtr hUpd = BeginUpdateResourceW(exePath, false);
    if (hUpd == IntPtr.Zero) throw new Exception("BeginUpdateResourceW failed: " + Marshal.GetLastWin32Error());
    bool ok = false;
    try {
      byte[] grp = new byte[6 + count * 14];
      BitConverter.GetBytes((ushort)0).CopyTo(grp, 0);
      BitConverter.GetBytes((ushort)1).CopyTo(grp, 2);
      BitConverter.GetBytes((ushort)count).CopyTo(grp, 4);

      for (int i = 0; i < count; i++) {
        int dirOff = 6 + i * 16;
        int imgSize = BitConverter.ToInt32(ico, dirOff + 8);
        int imgOff = BitConverter.ToInt32(ico, dirOff + 12);
        byte[] imgData = new byte[imgSize];
        Buffer.BlockCopy(ico, imgOff, imgData, 0, imgSize);
        ushort iconId = (ushort)(i + 1);
        if (!UpdateResourceW(hUpd, (IntPtr)3, (IntPtr)iconId, 1033, imgData, (uint)imgSize)) {
          throw new Exception("UpdateResourceW RT_ICON failed: " + Marshal.GetLastWin32Error());
        }
        int gOff = 6 + i * 14;
        grp[gOff + 0] = ico[dirOff + 0];
        grp[gOff + 1] = ico[dirOff + 1];
        grp[gOff + 2] = ico[dirOff + 2];
        grp[gOff + 3] = 0;
        Buffer.BlockCopy(ico, dirOff + 4, grp, gOff + 4, 8);
        BitConverter.GetBytes(iconId).CopyTo(grp, gOff + 12);
      }
      if (!UpdateResourceW(hUpd, (IntPtr)14, (IntPtr)1, 1033, grp, (uint)grp.Length)) {
        throw new Exception("UpdateResourceW RT_GROUP_ICON failed: " + Marshal.GetLastWin32Error());
      }
      ok = true;
    } finally {
      if (!EndUpdateResourceW(hUpd, !ok)) {
        throw new Exception("EndUpdateResourceW failed: " + Marshal.GetLastWin32Error());
      }
    }
    try { SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero); } catch {}
  }
}
'@
Add-Type -TypeDefinition $cs -Language CSharp
[PeIconPatcher]::Patch($ExePath, $IcoPath)
Write-Output 'EXE_ICON_PATCHED=True'
`;
  fs.writeFileSync(patchScript, psContent, 'utf8');
  try {
    execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', patchScript, '-ExePath', EXE_OUT, '-IcoPath', ICO_PATH], { stdio: 'inherit' });
  } finally {
    try { fs.rmSync(patchScript, { force: true }); } catch {}
  }
}

console.log(`[3/4] 写入应用代码与运行时依赖 ...`);
fs.mkdirSync(APP_DIR, { recursive: true });
fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(APP_DIR, 'package.json'));
copyDir(path.join(ROOT, 'desktop'), path.join(APP_DIR, 'desktop'));
copyDir(path.join(ROOT, 'shared', 'web'), path.join(APP_DIR, 'shared', 'web'));

// 复制运行时所需的 node_modules（排除体积庞大的 electron/@electron）
const excludeTop = new Set(['electron', '@electron', '.bin', '.cache']);
copyDir(path.join(ROOT, 'node_modules'), path.join(APP_DIR, 'node_modules'), (full, name) => {
  const rel = path.relative(path.join(ROOT, 'node_modules'), full);
  const top = rel.split(path.sep)[0];
  return !excludeTop.has(top);
});

// 附带双格式课表模板与说明文档到绿色版根目录，方便用户开箱即用
['教师课表导入模板.xlsx', '教师课表导入模板.docx', 'README.md'].forEach((f) => {
  const src = path.join(ROOT, f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(OUT_DIR, f));
});

console.log(`[4/4] 打包 Windows 便携压缩包 -> ${ZIP_OUT} ...`);
if (fs.existsSync(ZIP_OUT)) fs.rmSync(ZIP_OUT, { force: true });
execFileSync('powershell', [
  '-NoProfile',
  '-Command',
  `Compress-Archive -Path '${OUT_DIR}\\*' -DestinationPath '${ZIP_OUT}' -Force`,
], { stdio: 'inherit' });

const stat = fs.statSync(ZIP_OUT);
console.log(`\n✅ Windows 绿色独立版打包完成！`);
console.log(`   可执行程序: ${path.join(OUT_DIR, '教师双图层日历.exe')}`);
console.log(`   压缩发布包: ${ZIP_OUT} (${(stat.size / 1024 / 1024).toFixed(1)} MB)`);
