#!/usr/bin/env node
/* 检查内容文件：结构写错的块会被引擎整块丢掉，缺字的字会退回系统字体。

   用法：node scripts/check_glyphs.js <content.js> [--engine engine]
   结构有问题时退出码为 1，缺字只提示（按打印的命令补就行）。
   （用动态 import，CommonJS 和 ESM 项目里都能跑。） */
(async function () {
  'use strict';
  const fs = await import('node:fs');
  const path = await import('node:path');
  const vm = await import('node:vm');

  const argv = process.argv.slice(2);
  const file = argv.find(function (a) { return a && a[0] !== '-'; });
  const ei = argv.indexOf('--engine');
  const engine = ei >= 0 ? argv[ei + 1] : 'engine';
  if (!file) {
    console.error('用法：node scripts/check_glyphs.js <content.js> [--engine engine]');
    process.exit(2);
  }

  const box = { window: {} };
  vm.createContext(box);
  ['glyphs.js', 'medians.js', 'medians-extra.js', 'medians-custom.js'].forEach(function (f) {
    const p = path.join(engine, f);
    if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, 'utf8'), box, { filename: p });
  });
  vm.runInContext(fs.readFileSync(file, 'utf8'), box, { filename: file });

  const G = box.window.HW_GLYPHS || {};
  const M = box.window.HW_MEDIANS || {};
  const CONTENT = box.window.HW_CONTENT || [];
  const ALIAS = { '＋': '+', '＝': '=', '～': '~', '×': 'x' };

  /* ── 结构校验：块类型和字段写错时引擎不报错，内容直接消失 ── */
  const SHAPES = {
    title: ['h'], sub: ['h'], h2: ['h'], h: ['n', 'h'], p: ['h'],
    cases: ['l', 'rows'], table: ['head', 'rows'], gap: []
  };
  const problems = [];

  function closedAt(s, open) {
    let depth = 0;
    for (let i = open; i < s.length; i++) {
      if (s[i] === '{') depth++;
      else if (s[i] === '}') { depth--; if (depth === 0) return i; }
    }
    return -1;
  }

  /* 行内标记没闭合、分数少了 | ：引擎不报错，版面会莫名其妙 */
  function markProblems(s) {
    const out = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if ((c === '^' || c === '_') && s[i + 1] === '{') {
        const e = closedAt(s, i + 1);
        if (e < 0) { out.push('「' + c + '{」没有闭合'); break; }
        i = e + 1;
      } else if (s.substr(i, 3) === '{u:') {
        const e = closedAt(s, i);
        if (e < 0) { out.push('「{u:」没有闭合'); break; }
        i = e + 1;
      } else if (c === '[' && s[i + 1] === '[') {
        const close = s.indexOf(']]', i + 2);
        if (close < 0) { out.push('「[[」没有闭合'); break; }
        if (s.slice(i + 2, close).indexOf('|') < 0) {
          out.push('分数「[[' + s.slice(i + 2, close) + ']]」少了 |');
        }
        i = close + 2;
      } else i++;
    }
    return out;
  }

  /* 剥掉行内标记，只留真正会画出来的字 */
  function plain(s) {
    return s
      .replace(/\[\[([^\]]*)\]\]/g, function (m, body) { return body.replace(/\|/g, ''); })
      .replace(/[\^_]\{([^}]*)\}/g, '$1')
      .replace(/\{u:([^}]*)\}/g, '$1');
  }

  function collect(v, out) {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(function (x) { collect(x, out); });
    else if (v && typeof v === 'object') {
      Object.keys(v).forEach(function (k) { if (k !== 'k') collect(v[k], out); });
    }
  }

  const texts = [];
  CONTENT.forEach(function (b, i) {
    const at = '第 ' + (i + 1) + ' 块';
    const own = [];
    if (b && typeof b === 'object') collect(b, own);
    own.forEach(function (t) {
      texts.push(t);
      markProblems(t).forEach(function (p) { problems.push(at + '：' + p); });
    });

    if (!b || typeof b !== 'object') { problems.push(at + '不是对象'); return; }
    if (!(b.k in SHAPES)) {
      problems.push(at + '的 k 是「' + b.k + '」，不在 ' + Object.keys(SHAPES).join(' / ') +
                    ' 里，整块不会画出来');
      return;
    }
    SHAPES[b.k].forEach(function (f) {
      if (b[f] === undefined || b[f] === null || b[f] === '') {
        problems.push(at + '（' + b.k + '）缺字段 ' + f);
      }
    });
    if (b.k === 'p' && b.lv !== undefined && !(b.lv >= 1 && b.lv <= 4)) {
      problems.push(at + '的 lv 只能是 1–4');
    }
    if (b.k === 'table') {
      if (b.head && !Array.isArray(b.head)) problems.push(at + '的 head 要写成数组');
      if (Array.isArray(b.rows)) b.rows.forEach(function (r, ri) {
        if (!Array.isArray(r)) problems.push(at + '第 ' + (ri + 1) + ' 行不是数组');
      });
    }
    if (b.k === 'cases' && Array.isArray(b.rows)) b.rows.forEach(function (r, ri) {
      if (!Array.isArray(r) || r.length < 2) {
        problems.push(at + '第 ' + (ri + 1) + ' 行要写成 [值, 条件]');
      }
    });
  });

  const miss = new Set();
  texts.forEach(function (t) {
    for (const ch of plain(t)) {
      if (ch === ' ' || ch === '\u3000' || ch === '\n') continue;
      const key = ALIAS[ch] || ch;
      if (!(key in G) && !(key in M)) miss.add(ch);
    }
  });

  const all = Array.from(miss).sort();
  const hanzi = all.filter(function (c) { return /[\u4e00-\u9fff]/.test(c); }).join('');
  const other = all.filter(function (c) { return !/[\u4e00-\u9fff]/.test(c); }).join(' ');

  console.log('内容块 ' + CONTENT.length + ' 个，字形库 ' + Object.keys(G).length +
              ' 字，笔画中线 ' + Object.keys(M).length + ' 字');
  if (problems.length) {
    console.log('结构问题 ' + problems.length + ' 个（先改这些，否则内容不会画出来）：');
    problems.forEach(function (p) { console.log('  ' + p); });
  }
  if (!all.length) {
    console.log('全部字都有笔迹，可以直接渲染。');
  } else {
    console.log('缺 ' + all.length + ' 个字（会退回系统字体）：');
    if (hanzi) {
      const here = path.dirname(fs.realpathSync(process.argv[1]));
      console.log('  汉字：' + hanzi);
      console.log('  补法：python3 ' + path.join(here, 'build_medians.py') + ' ' + hanzi +
                  (ei >= 0 ? ' --engine ' + engine : ''));
    }
    if (other) {
      console.log('  字母/符号：' + other);
      console.log('  这些不在 hanzi-writer-data 里，需要手工补笔画或换写法。');
    }
  }
  if (problems.length) process.exitCode = 1;
})();
