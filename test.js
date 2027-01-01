/**
 * test.js — 解析器与冲突算法测试（node test.js）
 */
const { parseScheduleText, segmentHasWeek, weeksDesc } = require('./parser.js');

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${extra ? ' — ' + extra : ''}`); }
}

// ---- 真实样例1（必修，多行块）----
const sample1 = `电路原理A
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
重修已选人数: 0 人`;

// ---- 真实样例2（选修）----
const sample2 = `理论思维品鉴
王庆丰,李坤钰,高天驹
3-4周 星期三 第9节-第11节 前卫-逸夫楼-第四阶梯,5-9周 星期三 第9节-第11节 前卫-逸夫楼-第四阶梯,10-13周 星期三 第9节-第11节 前卫-逸夫楼-第四阶梯
160
0`;

// ---- 两门课首尾相接粘贴（块间无空行，边界挤在同一行）----
const sample3 = sample1 + '  理论思维品鉴\n王庆丰,李坤钰,高天驹\n3-4周 星期三 第9节-第11节 前卫-逸夫楼-第四阶梯,5-9周 星期三 第9节-第11节 前卫-逸夫楼-第四阶梯,10-13周 星期三 第9节-第11节 前卫-逸夫楼-第四阶梯\n160\n0';

console.log('== 样例1（必修课）==');
{
  const { courses } = parseScheduleText(sample1);
  check('识别出1门课', courses.length === 1, JSON.stringify(courses.length));
  const c = courses[0];
  if (c) {
    check('课程名=电路原理A', c.name === '电路原理A', c.name);
    check('类型=必修', c.type === '必修', c.type);
    check('学院=电子科学与工程学院', c.college === '电子科学与工程学院', c.college);
    check('学分=3', c.credit === 3, String(c.credit));
    check('教师剥离[02 ]前缀=王菲', c.teachers.length === 1 && c.teachers[0] === '王菲', JSON.stringify(c.teachers));
    check('解析出2个排课段', c.segments.length === 2, JSON.stringify(c.segments.map(s => [s.day, s.periodStart, s.periodEnd])));
    const [s1, s2] = c.segments;
    if (s1 && s2) {
      check('段1: 周五 3-4节 3-14周', s1.day === 5 && s1.periodStart === 3 && s1.periodEnd === 4 && s1.weeks.start === 3 && s1.weeks.end === 14, JSON.stringify(s1));
      check('段1地点=前卫-敬信教学楼-F区第一阶梯', s1.location === '前卫-敬信教学楼-F区第一阶梯', s1.location);
      check('段2: 周三 7-8节', s2.day === 3 && s2.periodStart === 7 && s2.periodEnd === 8, JSON.stringify(s2));
    }
  }
}

console.log('== 样例2（选修课）==');
{
  const { courses } = parseScheduleText(sample2);
  check('识别出1门课', courses.length === 1, JSON.stringify(courses.length));
  const c = courses[0];
  if (c) {
    check('课程名=理论思维品鉴', c.name === '理论思维品鉴', c.name);
    check('无标记默认选修', c.type === '选修', c.type);
    check('3位教师', c.teachers.length === 3 && c.teachers[0] === '王庆丰', JSON.stringify(c.teachers));
    check('解析出3个排课段', c.segments.length === 3, String(c.segments.length));
    if (c.segments.length === 3) {
      check('段1: 3-4周 第9-11节', c.segments[0].weeks.start === 3 && c.segments[0].weeks.end === 4 && c.segments[0].periodStart === 9 && c.segments[0].periodEnd === 11, JSON.stringify(c.segments[0]));
      check('段3: 10-13周', c.segments[2].weeks.start === 10 && c.segments[2].weeks.end === 13, JSON.stringify(c.segments[2].weeks));
    }
  }
}

console.log('== 样例3（两门课首尾相接粘贴）==');
{
  const { courses } = parseScheduleText(sample3);
  check('识别出2门课', courses.length === 2, JSON.stringify(courses.map(c => c.name)));
  if (courses.length === 2) {
    check('第1门=电路原理A（必修）', courses[0].name === '电路原理A' && courses[0].type === '必修', courses[0].name + '/' + courses[0].type);
    check('第2门=理论思维品鉴（选修）', courses[1].name === '理论思维品鉴' && courses[1].type === '选修', courses[1].name + '/' + courses[1].type);
    check('第2门不受第1门尾部行污染', courses[1].segments.length === 3 && courses[1].teachers.length === 3, JSON.stringify(courses[1].segments.length));
  }
}

console.log('== 用户真实格式（单教师名 + 尾部数字粘课名）==');
{
  const r = parseScheduleText(`基础电工电子测量实验
1
专业教育课
必修
电子科学与工程学院
2
刘博
1-12周 星期三 第5节-第6节 前卫-物理楼-103
课容量:140人
已选人数：
0  电路原理A
1
专业教育课
必修
电子科学与工程学院
3
王菲
3-14周 星期五 第3节-第4节 前卫-敬信教学楼-F区第一阶梯`);
  check('识别出2门课', r.courses.length === 2, JSON.stringify(r.courses.map(c => c.name)));
  if (r.courses.length === 2) {
    check('第1门名正确（未被教师名顶替）', r.courses[0].name === '基础电工电子测量实验', r.courses[0].name);
    check('第1门教师=刘博', r.courses[0].teachers.length === 1 && r.courses[0].teachers[0] === '刘博', JSON.stringify(r.courses[0].teachers));
    check('第2门名正确（数字未粘入）', r.courses[1].name === '电路原理A', r.courses[1].name);
    check('第2门教师=王菲', r.courses[1].teachers.length === 1 && r.courses[1].teachers[0] === '王菲', JSON.stringify(r.courses[1].teachers));
    check('第2门排课段完整', r.courses[1].segments.length === 1 && r.courses[1].segments[0].day === 5, JSON.stringify(r.courses[1].segments.length));
  }
}

console.log('== 教师在前格式 ==');
{
  const r = parseScheduleText(`王菲
电路原理A
1
专业教育课
必修
电子科学与工程学院
3
3-14周 星期五 第3节-第4节 前卫-敬信教学楼-F区第一阶梯,3-14周 星期三 第7节-第8节 前卫-逸夫楼-第十二阶梯`);
  check('1门课且名为电路原理A', r.courses.length === 1 && r.courses[0].name === '电路原理A', JSON.stringify(r.courses.map(c => c.name)));
  if (r.courses[0]) {
    check('教师正确=王菲', r.courses[0].teachers.length === 1 && r.courses[0].teachers[0] === '王菲', JSON.stringify(r.courses[0].teachers));
    check('学院/学分/类型保留', r.courses[0].college === '电子科学与工程学院' && r.courses[0].credit === 3 && r.courses[0].type === '必修', JSON.stringify([r.courses[0].college, r.courses[0].credit, r.courses[0].type]));
  }
  const r2 = parseScheduleText(`刘博
模电
1-12周 星期三 第5节-第6节 前卫-物理楼-103`);
  check('短课名+教师在前', r2.courses.length === 1 && r2.courses[0].name === '模电' && r2.courses[0].teachers[0] === '刘博', JSON.stringify(r2.courses.map(c => [c.name, c.teachers])));
}

console.log('== 变体格式 ==');
{
  // 单双周、单周、节次在前+花括号、上课时间行
  const r = parseScheduleText(`大学英语
必修
1-16周(单) 星期二 第1节-第2节 外语楼201
体育
选修
星期一第5-6节{2-14周(双)} 体育馆
形势与政策
上课时间: 9周 星期日 第7节-第8节 报告厅`);
  check('3门课全部识别', r.courses.length === 3, JSON.stringify(r.courses.map(c => c.name)));
  const [a, b, c] = r.courses;
  if (a && b && c) {
    check('单周: 1-16周(单)', a.segments[0].weeks.start === 1 && a.segments[0].weeks.end === 16 && a.segments[0].weeks.parity === 'odd', JSON.stringify(a.segments[0].weeks));
    check('花括号双周格式', b.segments[0].weeks.start === 2 && b.segments[0].weeks.end === 14 && b.segments[0].weeks.parity === 'even' && b.segments[0].periodStart === 5 && b.segments[0].periodEnd === 6, JSON.stringify(b.segments[0]));
    check('单周9周 + 上课时间行', c.segments[0].weeks.start === 9 && c.segments[0].weeks.end === 9 && c.segments[0].day === 7, JSON.stringify(c.segments[0].weeks));
  }
  // 周次奇偶过滤
  check('1-16周(单)第2周不上课', !segmentHasWeek(a.segments[0], 2));
  check('1-16周(单)第3周上课', segmentHasWeek(a.segments[0], 3));
  check('2-14周(双)第4周上课', segmentHasWeek(b.segments[0], 4));
  check('2-14周(双)第5周不上课', !segmentHasWeek(b.segments[0], 5));
}

console.log('== 周次合并显示 ==');
{
  const { weeksRangesDesc, mergeSameSlotSegments } = require('./app.js');
  check('10-11/12/13-14 → 10-14周', weeksRangesDesc([
    { start: 10, end: 11, parity: 'all' }, { start: 12, end: 12, parity: 'all' }, { start: 13, end: 14, parity: 'all' },
  ]) === '10-14周', weeksRangesDesc([{ start: 10, end: 11, parity: 'all' }, { start: 12, end: 12, parity: 'all' }, { start: 13, end: 14, parity: 'all' }]));
  check('不连续 → 1-4周、8-12周', weeksRangesDesc([
    { start: 1, end: 4, parity: 'all' }, { start: 8, end: 12, parity: 'all' },
  ]) === '1-4周、8-12周');
  check('奇偶分开 → 1-16周(单)、2-14周(双)', weeksRangesDesc([
    { start: 1, end: 16, parity: 'odd' }, { start: 2, end: 14, parity: 'even' },
  ]) === '1-16周(单)、2-14周(双)');
  // 用户真实数据：形势与政策 6 段（两个时段各3个周次段）→ 合并成 2 组
  const xz = {
    name: '形势与政策', segments: [
      { weeks: { start: 12, end: 12, parity: 'all' }, day: 5, periodStart: 9, periodEnd: 10, location: '前卫-萃文教学楼-第十阶梯' },
      { weeks: { start: 10, end: 11, parity: 'all' }, day: 5, periodStart: 9, periodEnd: 10, location: '前卫-萃文教学楼-第十阶梯' },
      { weeks: { start: 13, end: 14, parity: 'all' }, day: 5, periodStart: 9, periodEnd: 10, location: '线上教学-前卫' },
      { weeks: { start: 12, end: 12, parity: 'all' }, day: 2, periodStart: 11, periodEnd: 12, location: '前卫-第三教学楼-第十一阶梯' },
      { weeks: { start: 10, end: 11, parity: 'all' }, day: 2, periodStart: 11, periodEnd: 12, location: '前卫-第三教学楼-第十一阶梯' },
      { weeks: { start: 13, end: 14, parity: 'all' }, day: 2, periodStart: 11, periodEnd: 12, location: '线上教学-前卫' },
    ],
  };
  const groups = mergeSameSlotSegments(xz);
  check('6段合并为2组', groups.length === 2, String(groups.length));
  if (groups.length === 2) {
    const friday = groups.find((g) => g.day === 5);
    check('周五组: 9-10节 10-14周', friday && friday.periodStart === 9 && friday.periodEnd === 10 && friday.weeksDesc === '10-14周', JSON.stringify(friday && friday.weeksDesc));
    check('周五组地点合并', friday && friday.location === '前卫-萃文教学楼-第十阶梯 · 线上教学-前卫', friday && friday.location);
  }
}

console.log('== 冲突算法 ==');
const { detectConflicts } = require('./app.js');
{
  const mk = (name, type, segs) => ({ id: name, name, type, segments: segs });
  // A: 周三3-4节 1-16周全周；B: 周三3-4节 1-16周全周 → 冲突
  const A = mk('A', '必修', [{ weeks: { start: 1, end: 16, parity: 'all' }, day: 3, periodStart: 3, periodEnd: 4, location: '' }]);
  const B = mk('B', '选修', [{ weeks: { start: 1, end: 16, parity: 'all' }, day: 3, periodStart: 3, periodEnd: 4, location: '' }]);
  // C: 周三1-2节（相邻不重叠）→ 不冲突
  const C = mk('C', '选修', [{ weeks: { start: 1, end: 16, parity: 'all' }, day: 3, periodStart: 1, periodEnd: 2, location: '' }]);
  // D: 周三3-4节 但单周 → 与B(全周)冲突；与E(双周)不冲突
  const D = mk('D', '选修', [{ weeks: { start: 1, end: 16, parity: 'odd' }, day: 3, periodStart: 3, periodEnd: 4, location: '' }]);
  const E = mk('E', '选修', [{ weeks: { start: 1, end: 16, parity: 'even' }, day: 3, periodStart: 3, periodEnd: 4, location: '' }]);
  // F: 周四3-4节 → 与A不同天不冲突
  const F = mk('F', '选修', [{ weeks: { start: 1, end: 16, parity: 'all' }, day: 4, periodStart: 3, periodEnd: 4, location: '' }]);
  // G: 周三3-4节 17-18周 → 周次错开不冲突
  const G = mk('G', '选修', [{ weeks: { start: 17, end: 18, parity: 'all' }, day: 3, periodStart: 3, periodEnd: 4, location: '' }]);
  // H: 周三第4节-第5节（部分重叠）→ 与A冲突
  const H = mk('H', '选修', [{ weeks: { start: 1, end: 16, parity: 'all' }, day: 3, periodStart: 4, periodEnd: 5, location: '' }]);

  const r1 = detectConflicts([A, B]);
  check('A∩B 冲突', r1.length === 1, JSON.stringify(r1));
  const r2 = detectConflicts([A, C]);
  check('A∩C 相邻不冲突', r2.length === 0, JSON.stringify(r2));
  const r3 = detectConflicts([B, D]);
  check('全周∩单周 冲突', r3.length === 1, JSON.stringify(r3));
  const r4 = detectConflicts([D, E]);
  check('单周∩双周 不冲突', r4.length === 0, JSON.stringify(r4));
  const r5 = detectConflicts([A, F]);
  check('不同天不冲突', r5.length === 0, JSON.stringify(r5));
  const r6 = detectConflicts([A, G]);
  check('周次错开不冲突', r6.length === 0, JSON.stringify(r6));
  const r7 = detectConflicts([A, H]);
  check('部分节次重叠 冲突', r7.length === 1, JSON.stringify(r7));
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
