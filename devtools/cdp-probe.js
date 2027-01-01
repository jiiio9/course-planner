/**
 * cdp-probe.js — 连接运行中的打包 exe（--remote-debugging-port），检查界面状态
 */
const WS_URL_BASE = 'http://127.0.0.1:' + (process.argv[2] || '9222');

async function main() {
  // 1. 列出可调试页面
  const listRes = await fetch(WS_URL_BASE + '/json');
  const targets = await listRes.json();
  const page = targets.find((t) => t.type === 'page');
  if (!page) { console.log('未找到页面目标:', JSON.stringify(targets)); process.exit(1); }
  console.log('页面:', page.title, page.url);

  // 2. WebSocket 连接（Node 22+ 内置 WebSocket）
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (msg.method === 'Runtime.consoleAPICalled') {
      console.log('[console]', msg.params.type, msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    } else if (msg.method === 'Runtime.exceptionThrown') {
      console.log('[exception]', JSON.stringify(msg.params.exceptionDetails, null, 1).slice(0, 800));
    }
  };
  await new Promise((r) => (ws.onopen = r));

  await send('Runtime.enable');

  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return { ERROR: r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || '') };
    return r.result.value;
  };

  console.log('--- 检查 ---');
  console.log('scripts 加载:', await evalJs(`({ parser: typeof parseScheduleText, app: typeof initApp, P: typeof (window.parseSegmentPiece) })`));
  console.log('按钮事件:', await evalJs(`({
    parseBtn: typeof document.getElementById('parseBtn').onclick,
    btnSettings: typeof document.getElementById('btnSettings').onclick,
    weekSelect: typeof document.getElementById('weekSelect').onchange,
    schemeTabsChildren: document.getElementById('schemeTabs').children.length
  })`));
  console.log('界面元素:', await evalJs(`({
    timetableHtmlLen: document.getElementById('timetable').innerHTML.length,
    courseListHtml: document.getElementById('courseList').innerHTML.slice(0, 100),
    conflictBadge: document.getElementById('conflictBadge').textContent
  })`));
  console.log('localStorage:', await evalJs(`({ len: localStorage.length, keys: Object.keys(localStorage) })`));
  console.log('脚本标签:', await evalJs(`[...document.scripts].map(s => s.src)`));

  // 模拟点击"设置"按钮看是否有反应
  await evalJs(`document.getElementById('btnSettings').click(); true`);
  await new Promise((r) => setTimeout(r, 400));
  console.log('点击设置后 dialog 状态:', await evalJs(`({
    open: document.getElementById('settingsDlg').open,
    rows: document.querySelectorAll('#setPeriodRows tr').length
  })`));
  await evalJs(`document.getElementById('setCancel').click(); true`);

  // 一键粘贴按钮 + 完整解析流程
  console.log('粘贴按钮:', await evalJs(`typeof document.getElementById('pasteBtn').onclick`));
  const SAMPLE = '电路原理A\n1\n专业教育课\n必修\n电子科学与工程学院\n3\n[02 ]王菲\n3-14周 星期五 第3节-第4节 前卫-敬信教学楼-F区第一阶梯,3-14周 星期三 第7节-第8节 前卫-逸夫楼-第十二阶梯\n课容量:140人\n已选人数： 0';
  await evalJs(`document.getElementById('pasteInput').value = ${JSON.stringify(SAMPLE)}; document.getElementById('parseBtn').click(); true`);
  await new Promise((r) => setTimeout(r, 400));
  console.log('解析后:', await evalJs(`({
    courses: document.querySelectorAll('.course-item').length,
    msg: document.getElementById('parseMsg').textContent.trim(),
    chips: document.querySelectorAll('.chip').length
  })`));

  process.exit(0);
}

main().catch((e) => { console.log('失败:', e.message); process.exit(1); });
