/**
 * app.js — 选课助手核心逻辑
 * 状态管理（localStorage 持久化）、多方案、冲突检测、课表渲染、导入导出。
 * 兼容浏览器（script 标签加载，依赖 parser.js 的全局函数）与 node（require 测试）。
 */
if (typeof module !== 'undefined' && module.exports) {
  var P = require('./parser.js');
} else {
  // 浏览器环境：parser.js 的顶层 function 声明已是 window 全局
  var P = { parseScheduleText, segmentHasWeek, weeksDesc, dayName };
}

// ============ 常量 ============
const DAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const STORAGE_KEY = 'xuanke-helper-state-v1';

// 课表配色：每门课一个固定颜色（按课程名哈希取色，同一门课永远同色）
const CHIP_PALETTE = [
  { bg: '#eef1fe', border: '#4f6ef7' },
  { bg: '#e7f7ee', border: '#2f9e63' },
  { bg: '#fdf3e3', border: '#d97b1f' },
  { bg: '#f3effe', border: '#8b5cf6' },
  { bg: '#e4f7fa', border: '#0e9aa7' },
  { bg: '#fdeef5', border: '#d6458c' },
  { bg: '#fdf8e0', border: '#b79a1e' },
  { bg: '#e2f6ef', border: '#128a6e' },
  { bg: '#f7ede2', border: '#9c6b3f' },
  { bg: '#eef2f7', border: '#5b7ba6' },
  { bg: '#f0f8e2', border: '#6a9c1d' },
  { bg: '#e8ecfd', border: '#3a56c4' },
];

function courseColor(course) {
  let h = 0;
  for (let i = 0; i < course.name.length; i++) h = (h * 31 + course.name.charCodeAt(i)) >>> 0;
  return CHIP_PALETTE[h % CHIP_PALETTE.length];
}

const DEFAULT_PERIOD_TIMES = {
  1: { start: '08:00', end: '08:45' },
  2: { start: '08:55', end: '09:40' },
  3: { start: '10:00', end: '10:45' },
  4: { start: '10:55', end: '11:40' },
  5: { start: '13:30', end: '14:15' },
  6: { start: '14:25', end: '15:10' },
  7: { start: '15:30', end: '16:15' },
  8: { start: '16:25', end: '17:10' },
  9: { start: '18:30', end: '19:15' },
  10: { start: '19:25', end: '20:10' },
  11: { start: '20:20', end: '21:05' },
  12: { start: '21:15', end: '22:00' },
};

// ============ 冲突检测 ============
// 两段周次是否重叠（考虑单双周）
function weeksOverlap(w1, w2) {
  const s = Math.max(w1.start, w2.start);
  const e = Math.min(w1.end, w2.end);
  if (s > e) return false;
  const hasWeekWithParity = (parity) => {
    if (parity === 'odd') { const first = s % 2 === 1 ? s : s + 1; return first <= e; }
    if (parity === 'even') { const first = s % 2 === 0 ? s : s + 1; return first <= e; }
    return true;
  };
  const p1 = w1.parity, p2 = w2.parity;
  if (p1 === 'all' || p2 === 'all') return p1 === 'all' ? hasWeekWithParity(p2) : hasWeekWithParity(p1);
  if (p1 !== p2) return false; // 单周 vs 双周永不冲突
  return hasWeekWithParity(p1);
}

/**
 * 检测一组课程之间的冲突（课程两两比较排课段）。
 * @param {Array} courses
 * @returns {Array<{aId,bId,aName,bName,day,periodStart,periodEnd,aDesc,bDesc,segA,segB}>}
 */
function detectConflicts(courses) {
  const conflicts = [];
  for (let i = 0; i < courses.length; i++) {
    for (let j = i + 1; j < courses.length; j++) {
      const A = courses[i], B = courses[j];
      for (const sa of A.segments) {
        for (const sb of B.segments) {
          if (sa.day !== sb.day) continue;
          if (sa.periodEnd < sb.periodStart || sb.periodEnd < sa.periodStart) continue;
          if (!weeksOverlap(sa.weeks, sb.weeks)) continue;
          conflicts.push({
            aId: A.id, bId: B.id, aName: A.name, bName: B.name,
            day: sa.day,
            periodStart: Math.max(sa.periodStart, sb.periodStart),
            periodEnd: Math.min(sa.periodEnd, sb.periodEnd),
            aDesc: P.weeksDesc(sa), bDesc: P.weeksDesc(sb),
            segA: sa, segB: sb,
          });
        }
      }
    }
  }
  return conflicts;
}

// ============ 状态 ============
let state = null;

function defaultState() {
  return {
    settings: {
      semesterName: '本学期',
      totalWeeks: 20,
      periodTimes: JSON.parse(JSON.stringify(DEFAULT_PERIOD_TIMES)),
    },
    courses: [], // {id,name,teachers[],college,credit,type,segments[]}
    schemes: [{ id: 's1', name: '方案A', selected: {} }],
    activeSchemeId: 's1',
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const s = JSON.parse(raw);
    // 补默认值，防旧数据缺字段
    const d = defaultState();
    s.settings = Object.assign({}, d.settings, s.settings || {});
    s.settings.periodTimes = Object.assign({}, d.settings.periodTimes, s.settings.periodTimes || {});
    s.courses = (s.courses || []).map((c) => Object.assign({ teachers: [], college: '', credit: null }, c));
    s.schemes = (s.schemes && s.schemes.length) ? s.schemes : d.schemes;
    if (!s.schemes.find((x) => x.id === s.activeSchemeId)) s.activeSchemeId = s.schemes[0].id;
    return s;
  } catch (e) {
    return defaultState();
  }
}

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* 存储满等情况忽略 */ }
}

function uid() {
  return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function activeScheme() {
  return state.schemes.find((s) => s.id === state.activeSchemeId) || state.schemes[0];
}

// 当前方案下参与排课/冲突检测的课程：全部必修 + 勾选的选修
function activeCourses() {
  const sel = activeScheme().selected;
  return state.courses.filter((c) => c.type === '必修' || sel[c.id]);
}

function currentWeekView() {
  const el = document.getElementById('weekSelect');
  if (!el || !el.value || el.value === 'all') return 'all';
  return parseInt(el.value, 10);
}

// 当前视图（总表/第N周）下的冲突列表 + 每门课涉及的冲突
function viewConflicts(weekN) {
  const entries = detectConflicts(activeCourses());
  const filtered = weekN
    ? entries.filter((e) => P.segmentHasWeek(e.segA, weekN) && P.segmentHasWeek(e.segB, weekN))
    : entries;
  const byCourse = {};
  for (const e of filtered) {
    (byCourse[e.aId] = byCourse[e.aId] || []).push(e);
    (byCourse[e.bId] = byCourse[e.bId] || []).push(e);
  }
  return { entries: filtered, byCourse };
}

function courseInConflict(courseId) {
  const { byCourse } = viewConflicts(currentWeekView() === 'all' ? null : currentWeekView());
  return !!(byCourse[courseId] && byCourse[courseId].length);
}

// ============ 显示用合并 ============
// 合并周次区间（同奇偶才合并，相邻或相交的区间并起来）
function mergeWeekRanges(weeks) {
  const byParity = { all: [], odd: [], even: [] };
  for (const w of weeks) byParity[w.parity].push([w.start, w.end]);
  const out = [];
  for (const p of ['all', 'odd', 'even']) {
    const rs = byParity[p].sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const [s, e] of rs) {
      const last = merged[merged.length - 1];
      if (last && s <= last[1] + 1) last[1] = Math.max(last[1], e);
      else merged.push([s, e]);
    }
    for (const [s, e] of merged) out.push({ start: s, end: e, parity: p });
  }
  return out;
}

function weeksRangesDesc(weeks) {
  return mergeWeekRanges(weeks).map((r) => P.weeksDesc({ weeks: r })).join('、');
}

// 合并同一门课在同一时段（同天同节次）的多个排课段（用于课表与清单显示）
function mergeSameSlotSegments(course) {
  const groups = [];
  for (const seg of course.segments) {
    let g = groups.find((x) => x.day === seg.day && x.periodStart === seg.periodStart && x.periodEnd === seg.periodEnd);
    if (!g) { g = { day: seg.day, periodStart: seg.periodStart, periodEnd: seg.periodEnd, weeks: [], locations: [], segs: [] }; groups.push(g); }
    g.weeks.push(seg.weeks);
    g.locations.push(seg.location || '');
    g.segs.push(seg);
  }
  return groups.map((g) => {
    const locs = [...new Set(g.locations.filter(Boolean))];
    return {
      course,
      segs: g.segs,
      day: g.day,
      periodStart: g.periodStart,
      periodEnd: g.periodEnd,
      weeksDesc: weeksRangesDesc(g.weeks),
      location: locs.join(' · '),
    };
  });
}

// ============ 渲染 ============
function renderAll() {
  renderWeekSelect(); // 先建周次选项，renderSchemeTabs 的冲突徽标要用
  renderSchemeTabs();
  renderCourseList();
  renderTimetable();
  renderConflictPanel();
  const semEl = document.getElementById('semesterName');
  if (semEl) semEl.textContent = state.settings.semesterName;
}

function renderSchemeTabs() {
  const wrap = document.getElementById('schemeTabs');
  const weekN = currentWeekView();
  const { entries } = viewConflicts(weekN === 'all' ? null : weekN);
  wrap.innerHTML = '';
  for (const sch of state.schemes) {
    const btn = document.createElement('button');
    btn.className = 'scheme-tab' + (sch.id === state.activeSchemeId ? ' active' : '');
    btn.textContent = sch.name;
    btn.onclick = () => { state.activeSchemeId = sch.id; saveState(); renderAll(); };
    if (state.schemes.length > 1) {
      const close = document.createElement('span');
      close.className = 'scheme-del';
      close.textContent = ' ×';
      close.title = '删除该方案';
      close.onclick = (ev) => {
        ev.stopPropagation();
        if (!confirm(`确定删除「${sch.name}」吗？（课程不会被删除）`)) return;
        state.schemes = state.schemes.filter((x) => x.id !== sch.id);
        if (state.activeSchemeId === sch.id) state.activeSchemeId = state.schemes[0].id;
        saveState(); renderAll();
      };
      btn.appendChild(close);
    }
    wrap.appendChild(btn);
  }
  const add = document.createElement('button');
  add.className = 'scheme-add';
  add.textContent = '+ 添加方案';
  add.onclick = () => {
    const n = state.schemes.length + 1;
    // 新方案以当前方案的勾选为起点，方便微调对比
    const clone = JSON.parse(JSON.stringify(activeScheme().selected));
    const sch = { id: uid(), name: '方案' + 'ABCDEFGH'[n - 1] || ('方案' + n), selected: clone };
    state.schemes.push(sch);
    state.activeSchemeId = sch.id;
    saveState(); renderAll();
  };
  wrap.appendChild(add);

  const badge = document.getElementById('conflictBadge');
  badge.innerHTML = entries.length
    ? `<span class="badge red">⚠ ${weekN === 'all' ? '总课表' : '第' + weekN + '周'}：${entries.length} 处冲突</span>`
    : `<span class="badge green">✓ ${weekN === 'all' ? '总课表' : '第' + weekN + '周'}：无冲突</span>`;
}

function renderWeekSelect() {
  const el = document.getElementById('weekSelect');
  const prev = el.value;
  el.innerHTML = '';
  const optAll = document.createElement('option');
  optAll.value = 'all';
  optAll.textContent = '总课表（全部周次）';
  el.appendChild(optAll);
  for (let w = 1; w <= state.settings.totalWeeks; w++) {
    const opt = document.createElement('option');
    opt.value = String(w);
    opt.textContent = '第' + w + '周';
    el.appendChild(opt);
  }
  if (prev && [...el.options].some((o) => o.value === prev)) el.value = prev;
  else el.value = 'all';
}

function renderCourseList() {
  const ul = document.getElementById('courseList');
  ul.innerHTML = '';
  const sch = activeScheme();

  if (!state.courses.length) {
    ul.innerHTML = '<li class="empty-hint">还没有课程<br>请从教务系统复制课程信息，粘贴到上方框内</li>';
    return;
  }

  for (const c of state.courses) {
    const li = document.createElement('li');
    li.className = 'course-item';

    const head = document.createElement('div');
    head.className = 'course-head';
    const isSel = c.type === '选修';

    const name = document.createElement('span');
    name.className = 'course-name';
    name.textContent = c.name;
    name.title = '点击修改课程名';
    name.style.cursor = 'pointer';
    name.onclick = () => {
      const nn = prompt('修改课程名：', c.name);
      if (!nn || !nn.trim()) return;
      c.name = nn.trim();
      saveState(); renderAll();
    };
    if (courseInConflict(c.id)) {
      const warn = document.createElement('span');
      warn.className = 'warn-icon';
      warn.textContent = '⚠';
      warn.title = '该课程存在时间冲突';
      name.appendChild(warn);
    }
    head.appendChild(name);

    const typeBadge = document.createElement('button');
    typeBadge.className = 'type-badge ' + (c.type === '必修' ? 'bixiu' : 'xuanxiu');
    typeBadge.textContent = c.type;
    typeBadge.title = '点击切换必修/选修';
    typeBadge.onclick = () => {
      c.type = c.type === '必修' ? '选修' : '必修';
      saveState(); renderAll();
    };
    head.appendChild(typeBadge);

    const del = document.createElement('button');
    del.className = 'del-btn';
    del.textContent = '✕';
    del.title = '删除该课程';
    del.onclick = () => {
      if (!confirm(`确定删除「${c.name}」吗？`)) return;
      state.courses = state.courses.filter((x) => x.id !== c.id);
      for (const s of state.schemes) delete s.selected[c.id];
      saveState(); renderAll();
    };
    head.appendChild(del);
    li.appendChild(head);

    const meta = document.createElement('div');
    meta.className = 'course-meta';
    const bits = [];
    if (c.teachers.length) bits.push(c.teachers.join('、'));
    if (c.college) bits.push(c.college);
    if (c.credit != null) bits.push(c.credit + ' 学分');
    meta.textContent = bits.join(' · ');
    li.appendChild(meta);

    // 选修课：加入当前方案的勾选框
    if (isSel) {
      const opt = document.createElement('label');
      opt.className = 'scheme-check';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!sch.selected[c.id];
      cb.onchange = () => { sch.selected[c.id] = cb.checked; saveState(); renderAll(); };
      opt.appendChild(cb);
      opt.appendChild(document.createTextNode('加入「' + sch.name + '」参与排课'));
      li.appendChild(opt);
    }

    // 排课摘要（同时段多周次的段合并成一行）
    const segs = document.createElement('div');
    segs.className = 'course-segs';
    for (const m of mergeSameSlotSegments(c)) {
      const d = document.createElement('div');
      d.textContent = `${P.dayName(m.day)} 第${m.periodStart}${m.periodEnd !== m.periodStart ? '-' + m.periodEnd : ''}节 ${m.weeksDesc}${m.location ? ' · ' + m.location : ''}`;
      segs.appendChild(d);
    }
    li.appendChild(segs);

    ul.appendChild(li);
  }
}

function renderTimetable() {
  const table = document.getElementById('timetable');
  const view = currentWeekView();
  const weekN = view === 'all' ? null : view;
  const active = activeCourses();
  const { byCourse } = viewConflicts(weekN);

  // 每门课的段是否与冲突有关（按当前视图）
  const segHasConflict = (courseId, seg) => {
    const list = byCourse[courseId];
    if (!list) return false;
    return list.some((e) => e.segA === seg || e.segB === seg);
  };

  // 收集当前视图下的所有排课段（同门课同时段的周次段先合并）
  const entries = []; // {course, segs, day, periodStart, periodEnd, weeksDesc, location, conflict}
  let maxPeriod = Object.keys(state.settings.periodTimes).length || 12;
  for (const c of active) {
    for (const m of mergeSameSlotSegments(c)) {
      if (weekN && !m.segs.some((s) => P.segmentHasWeek(s, weekN))) continue;
      if (m.periodEnd > maxPeriod) maxPeriod = m.periodEnd;
      entries.push(Object.assign({}, m, { conflict: m.segs.some((s) => segHasConflict(c.id, s)) }));
    }
  }

  // cellChips[day][period] = [entry, ...]
  const cellChips = {};
  for (let d = 1; d <= 7; d++) cellChips[d] = {};
  for (const en of entries) {
    for (let p = en.periodStart; p <= en.periodEnd; p++) {
      (cellChips[en.day][p] = cellChips[en.day][p] || []).push(en);
    }
  }

  // 独占段（它的每个格子只有它自己）→ 渲染成整块（grid 跨行）
  const exclusive = new Set();
  for (const en of entries) {
    let ok = true;
    for (let p = en.periodStart; p <= en.periodEnd; p++) {
      if (cellChips[en.day][p].length > 1) { ok = false; break; }
    }
    if (ok) exclusive.add(en);
  }

  const pt = state.settings.periodTimes;
  let html = `<div class="tt-grid" style="grid-template-rows:38px repeat(${maxPeriod}, 58px)">`;

  // 表头行
  html += '<div class="tt-corner">节次</div>';
  for (let d = 1; d <= 7; d++) html += `<div class="tt-day">${DAY_NAMES[d - 1]}</div>`;

  // 节次标签列
  for (let p = 1; p <= maxPeriod; p++) {
    const t = pt[p];
    html += `<div class="tt-period">第${p}节${t ? `<span class="tt-time">${t.start}-${t.end}</span>` : ''}</div>`;
  }

  // 独占段 → 整块
  for (const en of entries) {
    if (!exclusive.has(en)) continue;
    const c = courseColor(en.course);
    const style = `grid-column:${en.day + 1};grid-row:${en.periodStart + 1} / ${en.periodEnd + 2}` +
      (en.conflict ? '' : `;--c-bg:${c.bg};--c-border:${c.border}`);
    html += `<div class="chip${en.conflict ? ' conflict' : ''}" style="${style}">` +
      `<div class="chip-name">${en.course.name}${en.conflict ? ' ⚠' : ''}</div>` +
      (en.location ? `<div class="chip-loc" title="${en.location}">${en.location}</div>` : '') +
      (!weekN ? `<div class="chip-weeks">${en.weeksDesc}</div>` : '') +
      '</div>';
  }

  // 其余格子：空白 / 冲突并排 / 非独占单块
  for (let d = 1; d <= 7; d++) {
    for (let p = 1; p <= maxPeriod; p++) {
      const list = cellChips[d][p] || [];
      if (!list.length) {
        html += `<div class="tt-cell" style="grid-column:${d + 1};grid-row:${p + 1}"></div>`;
      } else if (list.some((en) => exclusive.has(en))) {
        // 该格已由独占整块覆盖
        continue;
      } else {
        // 冲突格：多门课左右并排，永不互相覆盖
        html += `<div class="tt-cell has-course" style="grid-column:${d + 1};grid-row:${p + 1}">`;
        for (const en of list) {
          const c = courseColor(en.course);
          const style = en.conflict ? '' : `--c-bg:${c.bg};--c-border:${c.border}`;
          html += `<div class="chip chip-row${en.conflict ? ' conflict' : ''}"${style ? ` style="${style}"` : ''}>` +
            `<div class="chip-name">${en.course.name}${en.conflict ? ' ⚠' : ''}</div>` +
            (en.location ? `<div class="chip-loc" title="${en.location}">${en.location}</div>` : '') +
            '</div>';
        }
        html += '</div>';
      }
    }
  }

  html += '</div>';
  table.innerHTML = html;

  const hint = document.getElementById('emptyHint');
  if (hint) hint.style.display = active.length ? 'none' : 'flex';
}

function renderConflictPanel() {
  const panel = document.getElementById('conflictPanel');
  const view = currentWeekView();
  const weekN = view === 'all' ? null : view;
  const { entries } = viewConflicts(weekN);
  if (!entries.length) {
    panel.innerHTML = '<div class="conflict-ok">✓ 当前方案没有时间冲突</div>';
    return;
  }
  const scope = weekN ? '第' + weekN + '周' : '总课表';
  let html = `<div class="conflict-title">⚠ ${scope}：发现 ${entries.length} 处时间冲突</div>`;
  for (const e of entries) {
    html += `<div class="conflict-item">` +
      `<b>${e.aName}</b> ↔ <b>${e.bName}</b>` +
      `：${P.dayName(e.day)} 第${e.periodStart}-${e.periodEnd}节` +
      `<span class="conflict-desc">（${e.aName}：${e.aDesc}；${e.bName}：${e.bDesc}）</span>` +
      '</div>';
  }
  panel.innerHTML = html;
}

// ============ 设置弹窗 ============
function openSettings() {
  const dlg = document.getElementById('settingsDlg');
  document.getElementById('setSemester').value = state.settings.semesterName;
  document.getElementById('setWeeks').value = state.settings.totalWeeks;
  const rows = document.getElementById('setPeriodRows');
  rows.innerHTML = '';
  const pt = state.settings.periodTimes;
  const maxPeriod = Object.keys(pt).length || 12;
  for (let p = 1; p <= maxPeriod; p++) {
    const t = pt[p] || { start: '', end: '' };
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>第${p}节</td>` +
      `<td><input type="time" id="ptStart${p}" value="${t.start}"></td>` +
      `<td><input type="time" id="ptEnd${p}" value="${t.end}"></td>`;
    rows.appendChild(tr);
  }
  dlg.showModal ? dlg.showModal() : dlg.setAttribute('open', '');
}

function saveSettings() {
  state.settings.semesterName = document.getElementById('setSemester').value.trim() || '本学期';
  const weeks = parseInt(document.getElementById('setWeeks').value, 10);
  state.settings.totalWeeks = (weeks >= 1 && weeks <= 40) ? weeks : 20;
  const pt = {};
  const maxPeriod = document.querySelectorAll('#setPeriodRows tr').length || 12;
  for (let p = 1; p <= maxPeriod; p++) {
    const s = document.getElementById('ptStart' + p).value;
    const e = document.getElementById('ptEnd' + p).value;
    if (s || e) pt[p] = { start: s, end: e };
  }
  state.settings.periodTimes = pt;
  saveState(); renderAll();
  const dlg = document.getElementById('settingsDlg');
  dlg.close ? dlg.close() : dlg.removeAttribute('open');
}

// ============ 导入/导出 ============
async function exportBackup() {
  const json = JSON.stringify(state, null, 2);
  if (window.xk && window.xk.saveJSON) {
    const r = await window.xk.saveJSON(json);
    if (r.ok) alert('已导出备份：\n' + r.path);
    return;
  }
  // 浏览器兜底：下载文件
  const blob = new Blob([json], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '选课助手备份.json';
  a.click();
  URL.revokeObjectURL(a.href);
}

async function importBackup() {
  let text = null;
  if (window.xk && window.xk.loadJSON) {
    const r = await window.xk.loadJSON();
    if (!r.ok) return;
    text = r.data;
  } else {
    // 浏览器兜底：手动粘贴 JSON
    text = prompt('请粘贴备份 JSON 内容：');
    if (!text) return;
  }
  try {
    const s = JSON.parse(text);
    if (!s || !Array.isArray(s.courses)) throw new Error('bad shape');
    state = loadState();
    state.courses = s.courses;
    state.schemes = s.schemes && s.schemes.length ? s.schemes : state.schemes;
    state.settings = Object.assign(state.settings, s.settings || {});
    state.activeSchemeId = state.schemes[0].id;
    saveState(); renderAll();
    alert('导入成功！共 ' + state.courses.length + ' 门课程');
  } catch (e) {
    alert('导入失败：文件内容不是有效的备份');
  }
}

// ============ 事件绑定 ============
function initApp() {
  state = loadState();
  renderAll();

  // 全局错误提示条：脚本出错时直接显示在界面上，方便排查
  window.addEventListener('error', (ev) => {
    const banner = document.getElementById('errorBanner');
    if (banner && ev.message) {
      banner.style.display = 'block';
      banner.textContent = '⚠ 出错了：' + ev.message + (ev.filename ? '（' + ev.filename.split(/[\\/]/).pop() + ':' + ev.lineno + '）' : '');
    }
  });

  // 一键粘贴：直接读取剪贴板填入文本框
  document.getElementById('pasteBtn').onclick = async () => {
    const input = document.getElementById('pasteInput');
    const msg = document.getElementById('parseMsg');
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        msg.className = 'parse-msg warn';
        msg.textContent = '剪贴板里没有内容，请先在教务系统复制课程信息';
        input.focus();
        return;
      }
      input.value = text;
      msg.className = 'parse-msg ok';
      msg.textContent = '已粘贴，检查无误后点击「识别添加」';
    } catch (e) {
      // 剪贴板读取被拒绝时，退回手动粘贴
      msg.className = 'parse-msg warn';
      msg.textContent = '无法自动读取剪贴板，请在框内按 Ctrl+V 粘贴';
      input.focus();
    }
  };

  document.getElementById('parseBtn').onclick = () => {
    const text = document.getElementById('pasteInput').value;
    const msg = document.getElementById('parseMsg');
    if (!text.trim()) { msg.className = 'parse-msg warn'; msg.textContent = '请先粘贴课程信息'; return; }
    const { courses } = P.parseScheduleText(text);
    if (!courses.length) {
      msg.className = 'parse-msg warn';
      msg.textContent = '未能识别出课程，请检查复制的内容是否完整';
      return;
    }
    let added = 0;
    const names = [];
    for (const c of courses) {
      if (state.courses.some((x) => x.name === c.name)) continue; // 同名跳过
      const nc = Object.assign({ id: uid() }, c);
      state.courses.push(nc);
      // 选修课默认加入所有方案，可自行取消勾选
      if (nc.type === '选修') for (const s of state.schemes) s.selected[nc.id] = true;
      added++; names.push(c.name);
    }
    saveState(); renderAll();
    if (added) {
      msg.className = 'parse-msg ok';
      msg.textContent = `成功识别 ${added} 门课程：${names.join('、')}`;
      document.getElementById('pasteInput').value = '';
    } else {
      msg.className = 'parse-msg warn';
      msg.textContent = '这些课程已存在，未重复添加';
    }
  };

  document.getElementById('weekSelect').onchange = renderAll;
  document.getElementById('btnClearAll').onclick = () => {
    if (!state.courses.length) return;
    if (!confirm(`确定清空全部 ${state.courses.length} 门课程吗？\n（建议先点「导出」备份）`)) return;
    state.courses = [];
    for (const s of state.schemes) s.selected = {};
    saveState(); renderAll();
  };
  document.getElementById('btnSettings').onclick = openSettings;
  document.getElementById('btnExport').onclick = exportBackup;
  document.getElementById('btnImport').onclick = importBackup;
  document.getElementById('btnPrint').onclick = () => window.print();
  document.getElementById('setSave').onclick = saveSettings;
  document.getElementById('setCancel').onclick = () => {
    const dlg = document.getElementById('settingsDlg');
    dlg.close ? dlg.close() : dlg.removeAttribute('open');
  };
  document.getElementById('setReset').onclick = () => {
    state.settings.periodTimes = JSON.parse(JSON.stringify(DEFAULT_PERIOD_TIMES));
    openSettings();
  };

  // 顶部学期名显示
  const semEl = document.getElementById('semesterName');
  if (semEl) semEl.textContent = state.settings.semesterName;
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', initApp);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { detectConflicts, weeksOverlap, defaultState, DEFAULT_PERIOD_TIMES, weeksRangesDesc, mergeSameSlotSegments };
}
