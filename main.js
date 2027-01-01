/**
 * main.js — Electron 主进程：创建窗口 + 备份文件的保存/打开对话框
 */
const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const fs = require('fs');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 680,
    title: '选课助手',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile('index.html');

  // 右键菜单：提供剪切/复制/粘贴
  win.webContents.on('context-menu', () => {
    Menu.buildFromTemplate([
      { role: 'cut', label: '剪切' },
      { role: 'copy', label: '复制' },
      { role: 'paste', label: '粘贴' },
      { type: 'separator' },
      { role: 'selectAll', label: '全选' },
    ]).popup();
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// 导出备份：保存文件对话框
ipcMain.handle('xk:save-json', async (event, json) => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: '导出备份',
    defaultPath: '选课助手备份.json',
    filters: [{ name: 'JSON 备份文件', extensions: ['json'] }],
  });
  if (canceled || !filePath) return { ok: false };
  try {
    fs.writeFileSync(filePath, json, 'utf8');
    return { ok: true, path: filePath };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
});

// 导入备份：打开文件对话框
ipcMain.handle('xk:load-json', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: '导入备份',
    filters: [{ name: 'JSON 备份文件', extensions: ['json'] }],
    properties: ['openFile'],
  });
  if (canceled || !filePaths.length) return { ok: false };
  try {
    return { ok: true, data: fs.readFileSync(filePaths[0], 'utf8') };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
});
