/**
 * parser.js — 解析教务系统复制的课程文本
 * 支持多种块格式混排、多门课首尾相接粘贴、排课段同行逗号分隔或分行出现。
 * 返回：{ courses: [...], skipped: 未识别出行数 }
 */

const DAY_MAP = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
const PARITY_MAP = { 单: 'odd', 双: 'even' };

// 已知的"尾部信息"行（排课之后出现，与排课无关）
const TRAILING_RE = /^(课容量|已选人数|重修课容量|重修已选人数|培养方案|考核方式|是否网络授课|是否项目式教学|是否双语|是否重修|是否允许重修|考试时间|备注|教学班|课程代码|选课号|课序号|上课地点|地点|教室)/;

// 必修/选修标记行（整行基本只有这个标记）
const TYPE_LINE_RE = /^(.*?)(专业必修|公共必修|学科基础必修|通识必修|必修|专业选修|公共选修|通识选修|通识教育选修|公选|限选|任选|选修)$/;
const TYPE_MAP = {
  专业必修: '必修', 公共必修: '必修', 学科基础必修: '必修', 通识必修: '必修', 必修: '必修',
  专业选修: '选修', 公共选修: '选修', 通识选修: '选修', 通识教育选修: '选修',
  公选: '选修', 限选: '选修', 任选: '选修', 选修: '选修',
};

// 排课段（周次在前）：3-14周 星期五 第3节-第4节 地点
const SEG_RE_A = /^[\(\{（]?(\d+)(?:\s*[-~至到]\s*(\d+))?周(?:[\(\{（]?\s*([单双])\s*周?[\)\}）]?)?[\)\}）]?\s*星期?([一二三四五六日天])\s*第\s*(\d+)\s*节\s*(?:[-~至到]\s*第?\s*(\d+)\s*节)?\s*([^,，;；]*)/;
// 排课段（节次在前）：星期一第3-4节{1-16周} 地点
const SEG_RE_B = /^星期?([一二三四五六日天])\s*第\s*(\d+)\s*节\s*(?:[-~至到]\s*第?\s*(\d+)\s*节)?\s*[\(\{（]?(\d+)(?:\s*[-~至到]\s*(\d+))?周(?:[\(\{（]?\s*([单双])\s*周?[\)\}）]?)?[\)\}）]?\s*([^,，;；]*)/;

function hasSchedule(line) {
  return /\d+\s*周/.test(line) && /第\s*\d+\s*节/.test(line);
}

function newCourse(name) {
  return {
    name: name || '',
    teachers: [],
    college: '',
    credit: null,
    type: null, // '必修' | '选修' | null（界面可手动指定）
    segments: [],
  };
}

function stripTeacherPrefix(s) {
  return s.replace(/^\[[^\]]*\]\s*/, '').trim();
}

function parseTeachers(s) {
  const clean = stripTeacherPrefix(s);
  if (!clean) return [];
  return clean.split(/[,，;；、和]/).map((t) => t.trim()).filter(Boolean);
}

function parseSegmentPiece(piece) {
  let m = piece.match(SEG_RE_A);
  if (m) {
    const [, w1, w2, parity, day, p1, p2, loc] = m;
    return {
      weeks: { start: +w1, end: w2 ? +w2 : +w1, parity: PARITY_MAP[parity] || 'all' },
      day: DAY_MAP[day] || 0,
      periodStart: +p1,
      periodEnd: p2 ? +p2 : +p1,
      location: (loc || '').trim(),
    };
  }
  m = piece.match(SEG_RE_B);
  if (m) {
    const [, day, p1, p2, w1, w2, parity, loc] = m;
    return {
      weeks: { start: +w1, end: w2 ? +w2 : +w1, parity: PARITY_MAP[parity] || 'all' },
      day: DAY_MAP[day] || 0,
      periodStart: +p1,
      periodEnd: p2 ? +p2 : +p1,
      location: (loc || '').trim(),
    };
  }
  return null;
}

function parseSegmentsInto(course, line) {
  const pieces = line.split(/[,，;；]/).map((p) => p.trim()).filter(Boolean);
  for (const rawPiece of pieces) {
    // 去掉"上课时间: "之类的标签前缀（如：上课时间: 9周 星期日 第7节-第8节 报告厅）
    const piece = rawPiece.replace(/^(上课时间|上课安排|时间|安排)\s*[:：]?\s*/, '');
    const seg = parseSegmentPiece(piece);
    if (seg && seg.day >= 1 && seg.day <= 7 && seg.periodStart >= 1) {
      course.segments.push(seg);
    }
  }
}

function isBareNumber(line) {
  return /^\d+(\.\d+)?$/.test(line);
}

// 判断一行是否"像课程名"（用于区分课程名与单教师名等短行）
function isCourseNameLike(line) {
  if (line.length > 8) return true;
  if (/[A-Za-z0-9]/.test(line)) return true; // 电路原理A、C语言程序设计
  if (/[与和及的之]/.test(line)) return true; // 形势与政策、经典品鉴与人生智慧
  return /(课|论|学|原理|实验|设计|实习|导论|概论|概览|史|律|术|文|语|数|理|化|物|生|育|艺|美|音|体|心|教|程|析|算|策|略|鉴|慧|维|察|评|讲|述|说|辨|考|试|场|台|堂|坛|境|养|品|电|概|修|原|工|制|控|号|网|图|构|言|态|军|力|械|料|能|源|保|测|建|信)$/.test(line);
}

// 判断是否"像人名"（短、无课程关键字、无标点）
function isPersonNameLike(line) {
  if (line.length > 6 || !line.trim()) return false;
  if (/[,，;；、()（）\s]/.test(line)) return false;
  return !isCourseNameLike(line);
}

/**
 * 解析整段粘贴文本。
 * @param {string} text
 * @returns {{courses: Array, skipped: number}}
 */
function parseScheduleText(text) {
  let t = String(text || '');
  t = t.replace(/\r/g, '').replace(/，/g, ',').replace(/：/g, ':').replace(/（/g, '(').replace(/）/g, ')');
  // 统一各种连接号
  t = t.replace(/[—–－~]/g, '-');
  // 节次简写统一：第5-6节 → 第5节-第6节；第5节-6节 → 第5节-第6节
  t = t.replace(/第\s*(\d+)\s*-\s*(\d+)\s*节/g, '第$1节-第$2节');
  t = t.replace(/第\s*(\d+)\s*节\s*-\s*(\d+)\s*节/g, '第$1节-第$2节');

  // 处理块首尾相接：上一门课"已选人数: 0 人  下一门课名"挤在同一行 → 拆成两行
  t = t.replace(/((?:课容量|已选人数|重修课容量|重修已选人数)\s*:\s*\d+\s*人?)\s{2,}(?=\S)/g, '$1\n');

  const lines = t.split('\n');
  const courses = [];
  let cur = null;
  let skipped = 0;
  let bareNumberSeen = false; // 每门课内部：第一个纯数字行视为序号

  const finishCur = () => {
    if (cur && cur.name && cur.segments.length > 0) {
      if (!cur.type) cur.type = '选修'; // 无标记默认选修，界面可改
      courses.push(cur);
    } else if (cur && cur.name) {
      skipped++;
    }
    cur = null;
    bareNumberSeen = false;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // 1. 排课行（含"上课时间：xxx"这种行，优先按排课解析）
    if (hasSchedule(line)) {
      if (!cur) cur = newCourse();
      parseSegmentsInto(cur, line);
      continue;
    }

    // 2. 已解析出排课的课程，后面的尾部信息行 → 跳过（但地点行保留给最后一段）
    if (cur && cur.segments.length > 0) {
      // 尾部数字与下一门课名挤在一行（如"0  电路原理A"）→ 数字当尾部信息，课名开新课
      const glueM = line.match(/^\d+\s*(?:人)?\s{2,}(\S.*)$/);
      if (glueM) {
        finishCur();
        cur = newCourse(glueM[1]);
        continue;
      }
      if (TRAILING_RE.test(line)) {
        const locM = line.match(/^(上课地点|地点|教室)\s*[:：]?\s*(.+)$/);
        if (locM) {
          const last = cur.segments[cur.segments.length - 1];
          if (last && !last.location) last.location = locM[2].trim();
        }
        continue;
      }
      if (isBareNumber(line)) continue; // 格式二的 160 / 0
      // 其他行 → 新课程开始
      finishCur();
      cur = newCourse(line);
      continue;
    }

    // 3. 必修/选修标记行
    const typeM = line.match(TYPE_LINE_RE);
    if (typeM && line.length <= 12) {
      if (!cur) cur = newCourse();
      cur.type = TYPE_MAP[typeM[2]];
      continue;
    }

    // 4. 纯数字行（排课之前出现：序号忽略，其后为学分）
    if (isBareNumber(line)) {
      if (!cur) cur = newCourse();
      if (!bareNumberSeen) {
        bareNumberSeen = true; // 序号
      } else if (cur.credit == null) {
        cur.credit = parseFloat(line);
      }
      continue;
    }

    // 5. 课程名（首行）或新课程开始
    if (!cur) {
      cur = newCourse(line);
      continue;
    }
    if (!cur.name) {
      cur.name = line;
      continue;
    }

    // 6. 课程名之后的其他信息行（此时该课还没有解析出排课）
    if (line.startsWith('[') || /[,，;；、]/.test(line) || /教授|讲师|副教授|研究员|助教/.test(line)) {
      // 教师行：[02 ]王菲 / 王庆丰,李坤钰,高天驹 / 张教授
      const ts = parseTeachers(line);
      if (ts.length) cur.teachers = cur.teachers.concat(ts);
    } else if (/学院|大学|系$|部$|中心$|研究院/.test(line) && line.length >= 4 && line.length <= 20 && !cur.college) {
      cur.college = line; // 开课学院
    } else if (/课$|类$/.test(line) && line.length <= 12) {
      // 课程类别（如"专业教育课"），不记录
    } else if (isCourseNameLike(line)) {
      // 像课程名 → 下一门课开始；但若当前课只有一个人名且无其他信息，说明是"教师在前"格式 → 交换
      if (isPersonNameLike(cur.name) && !cur.teachers.length && !cur.college && cur.credit == null) {
        cur.teachers = parseTeachers(cur.name);
        cur.name = line;
      } else {
        finishCur();
        cur = newCourse(line);
      }
    } else if (line.length <= 4 && !cur.teachers.length) {
      // 短行且不像课程名 → 单教师名（如"刘博"、"王菲"）
      const ts = parseTeachers(line);
      if (ts.length) cur.teachers = cur.teachers.concat(ts);
    } else if (!cur.college && line.length <= 20) {
      cur.college = line;
    } else {
      // 无法归类 → 视为下一门课的开始
      finishCur();
      cur = newCourse(line);
    }
  }
  finishCur();

  return { courses, skipped };
}

// 段在指定周是否上课
function segmentHasWeek(seg, week) {
  if (week < seg.weeks.start || week > seg.weeks.end) return false;
  if (seg.weeks.parity === 'odd') return week % 2 === 1;
  if (seg.weeks.parity === 'even') return week % 2 === 0;
  return true;
}

function weeksDesc(seg) {
  let s = seg.weeks.start === seg.weeks.end
    ? `${seg.weeks.start}周`
    : `${seg.weeks.start}-${seg.weeks.end}周`;
  if (seg.weeks.parity === 'odd') s += '(单)';
  if (seg.weeks.parity === 'even') s += '(双)';
  return s;
}

function dayName(day) {
  return ['周一', '周二', '周三', '周四', '周五', '周六', '周日'][day - 1] || '';
}

// CommonJS（浏览器 script 标签与 node 测试共用）
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseScheduleText, segmentHasWeek, weeksDesc, dayName, parseSegmentPiece };
}
