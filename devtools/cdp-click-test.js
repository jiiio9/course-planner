/**
 * cdp-click-test.js — 用真实鼠标事件逐个点击按钮，检查"点一次后是否冻结"
 * 用法：node cdp-click-test.js <port>
 */
const PORT = process.argv[2] || '9222';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const listRes = await fetch(`http://127.0.0.1:${PORT}/json`);
  const targets = await listRes.json();
  const page = targets.find((t) => t.type === 'page');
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
    }
  };
  await new Promise((r) => (ws.onopen = r));
  await send('Runtime.enable');

  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return { ERROR: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
    return r.result.value;
  };

  const getCenter = async (selector) => {
    const rect = await evalJs(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    return rect;
  };

  const realClick = async (selector) => {
    const c = await getCenter(selector);
    if (!c) { console.log(`  无法定位 ${selector}`); return false; }
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', clickCount: 1 });
    return true;
  };

  const alive = async (label) => {
    // 页面是否还能响应：检测 hover 效果/事件响应（用脚本点击按钮看效果变化）
    const ok = await evalJs(`(() => { document.getElementById('parseBtn').click(); return document.getElementById('parseMsg').textContent; })()`);
    console.log(`  [${label}] 页面脚本仍可执行，识别按钮点击提示="${ok}"`);
  };

  console.log('== 测试1：点设置后页面是否还能点其他按钮 ==');
  await realClick('#btnSettings');
  await sleep(600);
  console.log('  设置对话框状态:', await evalJs(`({ open: document.getElementById('settingsDlg').open })`));
  // 尝试真实点击"识别添加"（在模态背景上）
  const parseCenter = await getCenter('#parseBtn');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: parseCenter.x, y: parseCenter.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: parseCenter.x, y: parseCenter.y, button: 'left', clickCount: 1 });
  await sleep(400);
  console.log('  模态开启时点识别添加后:', await evalJs(`({ dlgOpen: document.getElementById('settingsDlg').open, msg: document.getElementById('parseMsg').textContent })`));
  // 点取消关闭
  await realClick('#setCancel');
  await sleep(300);
  await alive('关闭设置后');

  console.log('== 测试2：点打印 ==');
  await realClick('#btnPrint');
  await sleep(1200);
  await alive('点打印后');

  console.log('== 测试3：点导出 ==');
  await realClick('#btnExport');
  await sleep(1200);
  await alive('点导出后');

  console.log('== 测试4：点导入 ==');
  await realClick('#btnImport');
  await sleep(1200);
  await alive('点导入后');

  console.log('== 测试5：点添加方案 ==');
  await realClick('.scheme-add');
  await sleep(500);
  console.log('  方案标签:', await evalJs(`[...document.querySelectorAll('.scheme-tab')].map(t => t.textContent)`));
  await alive('点添加方案后');

  console.log('== 测试6：截图当前状态 ==');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync(__dirname + '/click-test-shot.png', Buffer.from(shot.data, 'base64'));
  console.log('  已保存 click-test-shot.png');
  process.exit(0);
}

main().catch((e) => { console.log('失败:', e.message); process.exit(1); });
