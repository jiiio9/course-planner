/**
 * cdp-click-diag.js — 诊断真实点击落在哪个元素上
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

  console.log('视口信息:', await evalJs(`({ innerW: innerWidth, innerH: innerHeight, dpr: devicePixelRatio, screenX, screenY, outerW: outerWidth, outerH: outerHeight })`));
  console.log('设置按钮位置:', await evalJs(`(() => { const r = document.getElementById('btnSettings').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width/2, cy: r.y + r.height/2 }; })()`));
  console.log('该坐标上的元素:', await evalJs(`(() => { const r = document.getElementById('btnSettings').getBoundingClientRect(); const el = document.elementFromPoint(r.x + r.width/2, r.y + r.height/2); return el ? (el.tagName + '#' + el.id + '.' + el.className) : 'null'; })()`));

  // 安装全局点击捕获
  await evalJs(`window.__clicks = []; document.addEventListener('click', (e) => {
    window.__clicks.push({ tag: e.target.tagName, id: e.target.id, cls: String(e.target.className).slice(0, 30), x: e.clientX, y: e.clientY });
  }, true); true`);

  const rect = await evalJs(`(() => { const r = document.getElementById('btnSettings').getBoundingClientRect(); return { cx: r.x + r.width/2, cy: r.y + r.height/2 }; })()`);
  console.log('CDP 点击坐标:', rect);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.cx, y: rect.cy, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.cx, y: rect.cy, button: 'left', clickCount: 1 });
  await sleep(500);
  console.log('点击捕获结果:', await evalJs(`window.__clicks`));
  console.log('设置弹窗状态:', await evalJs(`document.getElementById('settingsDlg').open`));

  process.exit(0);
}

main().catch((e) => { console.log('失败:', e.message); process.exit(1); });
