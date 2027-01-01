/**
 * cdp-geom-check.js — 课表几何校验：检查课程块无越界、无跨格重叠
 * 用法：node cdp-geom-check.js <port>
 */
const PORT = process.argv[2] || '9222';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SAMPLE = `形势与政策
刘姝,刘雨佳,李静
12周 星期五 第9节-第10节 前卫-萃文教学楼-第十阶梯,10-11周 星期五 第9节-第10节 前卫-萃文教学楼-第十阶梯,13-14周 星期五 第9节-第10节 线上教学-前卫
12周 星期二 第11节-第12节 前卫-第三教学楼-第十一阶梯,10-11周 星期二 第11节-第12节 前卫-第三教学楼-第十一阶梯,13-14周 星期二 第11节-第12节 线上教学-前卫
160
0  电路原理A
1
专业教育课
必修
电子科学与工程学院
3
[02 ]王菲
3-14周 星期五 第3节-第4节 前卫-敬信教学楼-F区第一阶梯,3-14周 星期三 第7节-第8节 前卫-逸夫楼-第十二阶梯
课容量:140人
已选人数： 0  信号与系统
02
专业教育课
选修
电子科学与工程学院
2
[05 ]赵六
1-16周 星期三 第8节-第9节 前卫-逸夫楼-第五阶梯
课容量:140人
已选人数： 0`;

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

  // 灌入数据并渲染
  await evalJs(`document.getElementById('pasteInput').value = ${JSON.stringify(SAMPLE)}; document.getElementById('parseBtn').click(); true`);
  await sleep(600);
  console.log('课程数:', await evalJs(`document.querySelectorAll('.course-item').length`));
  console.log('冲突面板:', await evalJs(`document.getElementById('conflictPanel').textContent.trim().slice(0, 80)`));

  const checkGeom = async (label) => {
    const r = await evalJs(`(() => {
      const grid = document.querySelector('.tt-grid');
      const gb = grid.getBoundingClientRect();
      const chips = [...document.querySelectorAll('.chip')];
      const outOfBounds = [];
      const crossCellOverlaps = [];
      const sameCellOverlaps = [];
      chips.forEach((c, i) => {
        const r = c.getBoundingClientRect();
        if (r.x < gb.x - 1 || r.y < gb.y - 1 || r.right > gb.right + 1 || r.bottom > gb.bottom + 1) {
          outOfBounds.push(c.querySelector('.chip-name')?.textContent);
        }
        for (let j = i + 1; j < chips.length; j++) {
          const o = chips[j].getBoundingClientRect();
          const ix = Math.max(0, Math.min(r.right, o.right) - Math.max(r.left, o.left));
          const iy = Math.max(0, Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top));
          if (ix > 2 && iy > 2) {
            const pair = [c.querySelector('.chip-name')?.textContent, chips[j].querySelector('.chip-name')?.textContent];
            if (c.parentElement !== chips[j].parentElement) crossCellOverlaps.push(pair);
            else sameCellOverlaps.push(pair);
          }
        }
      });
      return {
        total: chips.length,
        blockChips: chips.filter(c => !c.classList.contains('chip-row')).length,
        rowChips: chips.filter(c => c.classList.contains('chip-row')).length,
        outOfBounds,
        crossCellOverlaps,
        sameCellOverlaps,
        gridW: Math.round(gb.width), gridH: Math.round(gb.height),
      };
    })()`);
    console.log(`[${label}]`, JSON.stringify(r));
  };

  await checkGeom('总课表');
  // 周视图：第3周（三课都在，冲突同总表）
  await evalJs(`(() => { const sel = document.getElementById('weekSelect'); sel.value = '3'; sel.onchange(); })()`);
  await sleep(400);
  await checkGeom('第3周');
  // 第15周：信号与系统(1-16)独占周三8-9节 → 应为整块
  await evalJs(`(() => { const sel = document.getElementById('weekSelect'); sel.value = '15'; sel.onchange(); })()`);
  await sleep(400);
  await checkGeom('第15周');

  process.exit(0);
}

main().catch((e) => { console.log('失败:', e.message); process.exit(1); });
