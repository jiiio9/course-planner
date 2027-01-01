/**
 * smoke-main.js — 端到端冒烟测试（真实 Electron 环境）
 * 流程：加载界面 → 模拟粘贴真实课表文本 → 点击识别 → 检查课表/冲突渲染 → 验证持久化
 * 运行：env -u ELECTRON_RUN_AS_NODE npx electron smoke-main.js
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');

const SAMPLE = `电路原理A
1
专业教育课
必修
电子科学与工程学院
3
[02 ]王菲
3-14周 星期五 第3节-第4节 前卫-敬信教学楼-F区第一阶梯,3-14周 星期三 第7节-第8节 前卫-逸夫楼-第十二阶梯
课容量:140人
已选人数： 0
重修课容量: 0 人
重修已选人数: 0 人  信号与系统
02
专业教育课
选修
电子科学与工程学院
2
[05 ]赵六
1-16周 星期三 第8节-第9节 前卫-逸夫楼-第五阶梯
课容量:140人
已选人数： 0`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  const errors = [];
  win.webContents.on('console-message', (e, level, message) => {
    if (level >= 2) errors.push(message); // 2=warning 3=error
  });
  await win.loadFile('index.html');
  await new Promise((r) => setTimeout(r, 600));

  const r1 = await win.webContents.executeJavaScript(`({
    courseItems: document.querySelectorAll('.course-item').length,
    emptyHintVisible: getComputedStyle(document.getElementById('emptyHint')).display !== 'none',
    badge: document.getElementById('conflictBadge').textContent.trim()
  })`);
  console.log('1.空状态:', JSON.stringify(r1));

  await win.webContents.executeJavaScript(`
    document.getElementById('pasteInput').value = ${JSON.stringify(SAMPLE)};
    document.getElementById('parseBtn').click();
  `);
  await new Promise((r) => setTimeout(r, 600));

  const r2 = await win.webContents.executeJavaScript(`({
    courseItems: document.querySelectorAll('.course-item').length,
    msg: document.getElementById('parseMsg').textContent.trim(),
    chips: document.querySelectorAll('.chip').length,
    conflictChips: document.querySelectorAll('.chip.conflict').length,
    conflictItems: document.querySelectorAll('.conflict-item').length,
    conflictPanelText: document.getElementById('conflictPanel').textContent.trim().slice(0, 120),
    badge: document.getElementById('conflictBadge').textContent.trim(),
    typeBadges: [...document.querySelectorAll('.type-badge')].map(b => b.textContent),
    schemeChecks: document.querySelectorAll('.scheme-check').length
  })`);
  console.log('2.粘贴识别后:', JSON.stringify(r2, null, 1));

  // 周视图：第7周（两门课都上课的周）冲突应存在
  await win.webContents.executeJavaScript(`
    (() => { const sel = document.getElementById('weekSelect');
    sel.value = '7'; sel.onchange(); })();
  `);
  await new Promise((r) => setTimeout(r, 400));
  const r3 = await win.webContents.executeJavaScript(`({
    conflictItems: document.querySelectorAll('.conflict-item').length,
    badge: document.getElementById('conflictBadge').textContent.trim()
  })`);
  console.log('3.第7周视图:', JSON.stringify(r3));

  // 周视图：第15周（信号与系统在1-16周，电路原理3-14周 → 第15周只有信号与系统，无冲突）
  await win.webContents.executeJavaScript(`
    (() => { const sel = document.getElementById('weekSelect');
    sel.value = '15'; sel.onchange(); })();
  `);
  await new Promise((r) => setTimeout(r, 400));
  const r4 = await win.webContents.executeJavaScript(`({
    conflictItems: document.querySelectorAll('.conflict-item').length,
    badge: document.getElementById('conflictBadge').textContent.trim(),
    chips: document.querySelectorAll('.chip').length
  })`);
  console.log('4.第15周视图:', JSON.stringify(r4));

  // 持久化：重载页面后课程应还在
  await win.webContents.reload();
  await new Promise((r) => setTimeout(r, 600));
  const r5 = await win.webContents.executeJavaScript(`({
    courseItems: document.querySelectorAll('.course-item').length,
    chips: document.querySelectorAll('.chip').length
  })`);
  console.log('5.重载后持久化:', JSON.stringify(r5));

  // 方案功能：新建方案（新方案继承勾选，冲突应一致）
  await win.webContents.executeJavaScript(`document.querySelector('.scheme-add').click();`);
  await new Promise((r) => setTimeout(r, 400));
  const r6 = await win.webContents.executeJavaScript(`({
    tabs: [...document.querySelectorAll('.scheme-tab')].map(t => t.textContent),
    conflictItems: document.querySelectorAll('.conflict-item').length
  })`);
  console.log('6.添加方案:', JSON.stringify(r6));

  console.log('7.渲染器警告/错误:', JSON.stringify(errors));
  process.exit(0);
});
