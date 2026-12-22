/* 手写笔记渲染器
   文字不使用字体：每个字取自手写 PDF 提取的真实笔迹实例（js/glyphs.js），
   缺字用笔画中线现场合成（js/medians.js）。每次出现都换实例并加随机形变。 */
(function () {
  'use strict';

  var CONTENT = window.HW_CONTENT || [];
  var GLYPHS = window.HW_GLYPHS || {};
  var MEDIANS = window.HW_MEDIANS || {};
  /* 乘号按字母 x 的笔迹写：小叉号在纸上又小又像星号，容易读成 * */
  var ALIAS = { '＋': '+', '＝': '=', '～': '~', '×': 'x' };
  var NS = 'http://www.w3.org/2000/svg';
  var CJK_RE = /[\u3007\u3400-\u9FFF\uF900-\uFAFF]/;
  var CLOSE_PUNCT = '，。、；：？！）】」』》”’)]}';
  var BOND = '=≈→⇒';
  var PEN_W = 0.074;          /* 笔画粗细（em），对齐真实笔迹的中位粗细 */
  var DEFS = null;
  var lastUsed = {};

  /* ── 行内标记解析 ── */
  function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function matchBrace(src, open) {
    var depth = 0;
    for (var i = open; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) return i; }
    }
    return src.length - 1;
  }

  function parseInline(src) {
    var out = '';
    var i = 0;
    while (i < src.length) {
      var c = src[i];
      if ((c === '^' || c === '_') && src[i + 1] === '{') {
        var end = matchBrace(src, i + 1);
        var inner = src.slice(i + 2, end);
        var pair = c === '^' ? '_' : '^';
        if (src[end + 1] === pair && src[end + 2] === '{') {
          var end2 = matchBrace(src, end + 2);
          var inner2 = src.slice(end + 3, end2);
          out += '<span class="ss">' + (c === '^'
            ? '<sup>' + parseInline(inner) + '</sup><sub>' + parseInline(inner2) + '</sub>'
            : '<sub>' + parseInline(inner) + '</sub><sup>' + parseInline(inner2) + '</sup>') + '</span>';
          i = end2 + 1;
          continue;
        }
        out += (c === '^' ? '<sup>' : '<sub>') + parseInline(inner) + (c === '^' ? '</sup>' : '</sub>');
        i = end + 1;
        continue;
      }
      if (c === '[' && src[i + 1] === '[') {
        var close = src.indexOf(']]', i + 2);
        if (close > 0) {
          var body = src.slice(i + 2, close);
          var bar = body.indexOf('|');
          out += '<span class="fr"><span class="nu">' + parseInline(body.slice(0, bar)) +
            '</span><span class="de">' + parseInline(body.slice(bar + 1)) + '</span></span>';
          i = close + 2;
          continue;
        }
      }
      if (src.substr(i, 3) === '{u:') {
        var uEnd = matchBrace(src, i);
        out += '<span class="ul">' + parseInline(src.slice(i + 3, uEnd)) + '</span>';
        i = uEnd + 1;
        continue;
      }
      out += esc(c);
      i++;
    }
    return out;
  }

  /* ── 确定性随机：重排后同一个字落在同一个实例上 ── */
  function makeRng(seed) {
    var s = (seed * 2654435761) % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
  }

  /* ── 字形实例定义：每个实例只存一份路径，出现时用 <use> 引用 ── */
  function buildDefs() {
    var host = document.getElementById('glyphdefs');
    var map = {};
    var id = 0;
    Object.keys(GLYPHS).forEach(function (ch) {
      map[ch] = GLYPHS[ch].map(function (inst) {
        var p = document.createElementNS(NS, 'path');
        p.setAttribute('id', 'gi' + (id++));
        p.setAttribute('d', inst[1]);
        host.appendChild(p);
        return { id: p.id, adv: inst[0] };
      });
    });
    return map;
  }

  /* ── 笔画中线 → 变宽笔迹（起笔顿、收笔出锋，折角保持尖锐，带手抖） ── */
  function resample(m, steps) {
    var n = m.length;
    if (n < 3) return m.slice();
    // 转折角越大，切线越短：折角处不被样条抹圆
    var tan = [];
    for (var i = 0; i < n; i++) {
      var p0 = m[Math.max(0, i - 1)], p1 = m[i], p2 = m[Math.min(n - 1, i + 1)];
      var ax = p1[0] - p0[0], ay = p1[1] - p0[1], bx = p2[0] - p1[0], by = p2[1] - p1[1];
      var cos = (ax * bx + ay * by) / ((Math.sqrt(ax * ax + ay * ay) || 1) * (Math.sqrt(bx * bx + by * by) || 1));
      var sharp = Math.max(0, Math.min(1, (0.82 - cos) / 0.5));
      var k = (1 - 0.92 * sharp) * 0.5;
      tan.push([(p2[0] - p0[0]) * k, (p2[1] - p0[1]) * k]);
    }
    var out = [];
    for (i = 0; i < n - 1; i++) {
      var a = m[i], b = m[i + 1], ta = tan[i], tb = tan[i + 1];
      for (var s = 0; s < steps; s++) {
        var t = s / steps, t2 = t * t, t3 = t2 * t;
        var h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
        out.push([
          h00 * a[0] + h10 * ta[0] + h01 * b[0] + h11 * tb[0],
          h00 * a[1] + h10 * ta[1] + h01 * b[1] + h11 * tb[1]
        ]);
      }
    }
    out.push(m[n - 1]);
    return out;
  }

  /* ── 书写风格：全部从真实笔迹实测，套到合成的骨架上 ──
     真实墨迹 0.807 × 0.986 em，骨架 0.969 × 1.087 em → 缩放 0.833 / 0.908 并对齐中心
     横画右上翘 3.8°、竖画右倾 1.5°、笔画带弧度、起笔顿收笔轻 */
  var STYLE = { sx: 0.833, sy: 0.908, cx: 0.404, cy: 0.497, rise: 0.066, lean: 0.026 };

  function styleStrokes(strokes, rng) {
    var n = 0, cx = 0, cy = 0, s, i;
    for (s = 0; s < strokes.length; s++) {
      for (i = 0; i < strokes[s].length; i++) { cx += strokes[s][i][0]; cy += strokes[s][i][1]; n++; }
    }
    cx /= n || 1; cy /= n || 1;
    var rot = (rng() - 0.5) * 0.045, sc = 0.96 + rng() * 0.08;
    var cr = Math.cos(rot), sr = Math.sin(rot);
    var out = [];
    for (s = 0; s < strokes.length; s++) {
      var m = strokes[s], len = m.length;
      var mx = 0, my = 0;
      for (i = 0; i < len; i++) { mx += m[i][0]; my += m[i][1]; }
      mx /= len; my /= len;
      // 每笔各有一点弧度、微转、微错位，打散印刷体的规整感（幅度收着，不拆结构）
      var a = (rng() - 0.5) * 0.03, ca = Math.cos(a), sa = Math.sin(a);
      var ox = (rng() - 0.5) * 0.012, oy = (rng() - 0.5) * 0.012;
      var bow = (rng() - 0.5) * 0.028;
      var ex = m[len - 1][0] - m[0][0], ey = m[len - 1][1] - m[0][1];
      var el = Math.sqrt(ex * ex + ey * ey) || 1;
      var nx = -ey / el, ny = ex / el;
      var p = [];
      for (i = 0; i < len; i++) {
        var t = len > 1 ? i / (len - 1) : 0;
        var k = bow * Math.sin(Math.PI * t);
        var x = m[i][0] - mx + nx * k, y = m[i][1] - my + ny * k;
        var rx = x * ca - y * sa + mx + ox, ry = x * sa + y * ca + my + oy;
        // 整体：缩到真实笔迹的墨迹尺寸、对齐中心，再加横画上翘与竖画右倾
        var gx = (rx - cx) * STYLE.sx, gy = (ry - cy) * STYLE.sy;
        gx += STYLE.lean * gy;
        gy += STYLE.rise * gx;
        gx *= sc; gy *= sc;
        p.push([STYLE.cx + gx * cr - gy * sr, STYLE.cy + gx * sr + gy * cr]);
      }
      out.push(p);
    }
    return out;
  }

  function penPath(strokes, rng, wscale) {
    var out = [];
    for (var s = 0; s < strokes.length; s++) {
      var pts = resample(strokes[s], 5);
      var n = pts.length;
      if (n < 2) continue;
      var dx = 0, dy = 0, i;
      var wk = (0.82 + rng() * 0.36) * (wscale || 1);   /* 每笔粗细各有出入，笔画密的字整体收细 */
      for (i = 0; i < n; i++) {
        // 有界随机游走：手抖但不会越走越偏
        dx = dx * 0.88 + (rng() - 0.5) * 0.011;
        dy = dy * 0.88 + (rng() - 0.5) * 0.011;
        pts[i] = [pts[i][0] + dx + (rng() - 0.5) * 0.004, pts[i][1] + dy + (rng() - 0.5) * 0.004];
      }
      var L = [], R = [];
      for (i = 0; i < n; i++) {
        var t = n > 1 ? i / (n - 1) : 0;
        // 起笔顿（1.42）→ 中段匀（0.95）→ 收笔出锋（0.33），对齐真迹 0.03~0.09 em 的粗细变化
        var f = t < 0.14 ? 1.42 - t / 0.14 * 0.47
              : t < 0.72 ? 0.95
              : 0.95 - (t - 0.72) / 0.28 * 0.62;
        var w = PEN_W * wk * f * (0.93 + rng() * 0.14);
        var a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
        var ex = b[0] - a[0], ey = b[1] - a[1];
        var len = Math.sqrt(ex * ex + ey * ey) || 1;
        var nx = -ey / len, ny = ex / len;
        // 起笔斜切：一侧靠前、一侧靠后，像笔尖落纸
        var cut = i === 0 ? w * 0.32 : 0;
        L.push([pts[i][0] + nx * w / 2 + ex / len * cut, pts[i][1] + ny * w / 2 + ey / len * cut]);
        R.push([pts[i][0] - nx * w / 2 - ex / len * cut, pts[i][1] - ny * w / 2 - ey / len * cut]);
      }
      var ring = L.concat(R.reverse());
      var d = '';
      for (i = 0; i < ring.length; i++) {
        d += (i === 0 ? 'M' : 'L') + Math.round(ring[i][0] * 1000) + ' ' + Math.round(-ring[i][1] * 1000);
      }
      out.push(d + 'Z');
    }
    return out.join('');
  }

  /* ── 一个字 → 一枚内联 SVG ── */
  function makeGlyph(ch, rng) {
    var key = ALIAS[ch] || ch;
    var list = DEFS[key];
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'g j' + Math.floor(rng() * 12));
    svg.setAttribute('aria-hidden', 'true');
    var adv;
    if (list && list.length) {
      var k = Math.floor(rng() * list.length);
      if (list.length > 1 && k === lastUsed[key]) k = (k + 1) % list.length;
      lastUsed[key] = k;
      adv = list[k].adv;
      var use = document.createElementNS(NS, 'use');
      use.setAttribute('href', '#' + list[k].id);
      svg.appendChild(use);
    } else if (MEDIANS[key]) {
      adv = MEDIANS[key].adv;
      var p = document.createElementNS(NS, 'path');
      p.setAttribute('class', 'pen');
      p.setAttribute('d', penPath(styleStrokes(MEDIANS[key].m, rng), rng, MEDIANS[key].w));
      svg.appendChild(p);
    } else {
      return null;
    }
    svg.setAttribute('viewBox', '0 -1000 ' + Math.round(adv * 1000) + ' 1200');
    svg.style.width = adv + 'em';
    svg.style.height = '1.2em';
    return svg;
  }

  function glyphify(root, blockIndex) {
    var rng = makeRng(blockIndex + 17);
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);

    nodes.forEach(function (node) {
      var text = node.nodeValue;
      var frag = document.createDocumentFragment();
      var group = [];
      var hasCJK = false;

      function flush() {
        if (!group.length) return;
        var wrap = null;
        if (group.length > 1 && group.length <= 14) {
          wrap = document.createElement('span');
          wrap.className = 'w';
          frag.appendChild(wrap);
        }
        for (var i = 0; i < group.length; i++) {
          var g = makeGlyph(group[i], rng);
          if (g) { (wrap || frag).appendChild(g); continue; }
          /* 没有笔迹的字退回字体：包一层，样式里把大小收到和笔迹墨迹一致 */
          var fb = document.createElement('span');
          fb.className = 'fb';
          fb.textContent = group[i];
          (wrap || frag).appendChild(fb);
        }
        group = [];
        hasCJK = false;
      }

      for (var i = 0; i < text.length; i++) {
        var ch = text[i];
        if (ch === ' ' || ch === '\u3000') {
          var before = i > 0 ? text[i - 1] : '';
          var after = i + 1 < text.length ? text[i + 1] : '';
          if (ch === ' ' && (BOND.indexOf(before) >= 0 || BOND.indexOf(after) >= 0)) {
            group.push('\u00A0');
            continue;
          }
          flush();
          frag.appendChild(document.createTextNode(ch));
          continue;
        }
        var cjk = CJK_RE.test(ch);
        var last = group.length ? group[group.length - 1] : '';
        if (group.length && (CLOSE_PUNCT.indexOf(last) >= 0 || (hasCJK && cjk))) flush();
        group.push(ch);
        if (cjk) hasCJK = true;
      }
      flush();
      node.parentNode.replaceChild(frag, node);
    });
  }

  /* ── 上下标、分数与前一个字符绑定 ── */
  function bondMath(root) {
    var nodes = root.querySelectorAll('sup, sub, .ss, .fr');
    Array.prototype.forEach.call(nodes, function (n) {
      var pe = n.parentElement;
      if (!pe || pe.classList.contains('pw') || pe.classList.contains('ss')) return;
      var prev = n.previousSibling;
      if (!prev) return;
      var pw = document.createElement('span');
      pw.className = 'pw';
      pe.insertBefore(pw, prev);
      pw.appendChild(prev);
      pw.appendChild(n);
    });
  }

  /* ── 手绘大括号 ── */
  function drawBrace(svg, h, seed) {
    var W = 16;
    function j(k) { return (makeRng(seed + k)() - 0.5) * 1.5; }
    var mid = h / 2;
    var d = 'M' + (W - 0.6) + ' ' + (1 + j(1)) +
      ' C' + (W * 0.55) + ' ' + (1 + j(2)) + ' ' + (W * 0.5) + ' ' + (h * 0.12) + ' ' + (W * 0.5 + j(3)) + ' ' + (h * 0.24) +
      ' L' + (W * 0.5 + j(4)) + ' ' + (h * 0.40) +
      ' C' + (W * 0.5) + ' ' + (h * 0.47) + ' ' + (W * 0.28) + ' ' + (mid + j(5)) + ' ' + (0.8 + j(6)) + ' ' + (mid + j(7)) +
      ' C' + (W * 0.28) + ' ' + (mid + j(8)) + ' ' + (W * 0.5) + ' ' + (h * 0.53) + ' ' + (W * 0.5 + j(9)) + ' ' + (h * 0.60) +
      ' L' + (W * 0.5 + j(10)) + ' ' + (h * 0.76) +
      ' C' + (W * 0.5) + ' ' + (h * 0.88) + ' ' + (W * 0.55) + ' ' + (h - 1 + j(11)) + ' ' + (W - 0.6) + ' ' + (h - 1 + j(12));
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + h);
    svg.setAttribute('height', h);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.innerHTML = '<path d="' + d + '" fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>';
  }

  /* ── 块构建 ── */
  function buildBlock(b, index) {
    var el = document.createElement('div');
    el.className = 'blk';
    var html = '';

    if (b.k === 'title') {
      el.classList.add('title');
      html = parseInline(b.h);
    } else if (b.k === 'sub') {
      el.classList.add('sub');
      html = parseInline(b.h);
    } else if (b.k === 'gap') {
      el.classList.add('gap');
    } else if (b.k === 'h') {
      el.classList.add('h');
      html = '<span class="num">' + esc(b.n) + '</span><span class="ttl">' + parseInline(b.h) + '</span>';
    } else if (b.k === 'h2') {
      el.classList.add('h2');
      html = parseInline(b.h);
    } else if (b.k === 'p') {
      el.classList.add('lv' + (b.lv || 1));
      html = parseInline(b.h);
    } else if (b.k === 'cases') {
      el.classList.add('cases');
      html = '<span class="cl">' + parseInline(b.l) + '</span><svg class="brace" aria-hidden="true"></svg><span class="rows">';
      b.rows.forEach(function (r) {
        html += '<span class="row"><span class="v">' + parseInline(r[0]) + '</span><span class="cond">' + parseInline(r[1]) + '</span></span>';
      });
      html += '</span>';
    } else if (b.k === 'table') {
      el.classList.add('tblwrap');
      html = '<table class="tb"><thead><tr>';
      b.head.forEach(function (h) { html += '<th>' + parseInline(h) + '</th>'; });
      html += '</tr></thead><tbody>';
      b.rows.forEach(function (row) {
        html += '<tr>';
        row.forEach(function (cell, ci) {
          if (ci === 0 && cell === '') return;
          if (cell && typeof cell === 'object') {
            html += '<td' + (cell.rs ? ' rowspan="' + cell.rs + '"' : '') + '>' + parseInline(cell.v) + '</td>';
          } else {
            html += '<td>' + parseInline(cell) + '</td>';
          }
        });
        html += '</tr>';
      });
      html += '</tbody></table>';
    }

    el.innerHTML = html;
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    bondMath(el);
    glyphify(el, index + 1);
    return el;
  }

  function paperSVG() {
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'paper');
    svg.setAttribute('viewBox', '0 0 794 1123');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<rect width="794" height="1123" fill="#F7F6E8"/>' +
      '<rect width="794" height="1123" fill="url(#dotgrid)"/>';
    return svg;
  }

  /* ── 换行平衡 ── */
  function lineRects(el) {
    var range = document.createRange();
    range.selectNodeContents(el);
    var rects = Array.prototype.slice.call(range.getClientRects()).filter(function (r) { return r.width > 0; });
    rects.sort(function (a, b) { return a.top - b.top; });
    var lines = [];
    rects.forEach(function (r) {
      var last = lines[lines.length - 1];
      if (last && r.top - last.top < last.h * 0.6) {
        last.left = Math.min(last.left, r.left);
        last.right = Math.max(last.right, r.right);
      } else {
        lines.push({ top: r.top, h: r.height, left: r.left, right: r.right });
      }
    });
    return lines;
  }

  function balanceBlocks(blocks) {
    blocks.forEach(function (el) {
      if (!/lv[1-4]/.test(el.className)) return;
      if (el.querySelector('.fr, .tb, .cases')) return;
      var lines = lineRects(el);
      if (lines.length < 2 || lines.length > 4) return;
      var full = el.getBoundingClientRect().width;
      var tail = lines[lines.length - 1];
      if (tail.right - tail.left > full * 0.45) return;
      var lo = full * 0.4, hi = full, best = full;
      for (var i = 0; i < 7; i++) {
        var mid = (lo + hi) / 2;
        el.style.maxWidth = mid + 'px';
        if (lineRects(el).length <= lines.length) { best = mid; hi = mid; } else { lo = mid; }
      }
      el.style.maxWidth = Math.ceil(best) + 'px';
    });
  }

  /* ── 分页 ── */
  function layout() {
    var stage = document.getElementById('stage');
    var measure = document.getElementById('measure');
    if (!stage || !measure) return;
    if (!DEFS) DEFS = buildDefs();

    stage.innerHTML = '';
    measure.innerHTML = '';
    lastUsed = {};

    var blocks = [];
    CONTENT.forEach(function (b, i) {
      var el;
      try {
        el = buildBlock(b, i);
      } catch (err) {
        /* 一块写坏了不该让整页空白：跳过它，其余照常渲染 */
        console.error('第 ' + (i + 1) + ' 块渲染失败，已跳过：' + ((err && err.message) || err));
        return;
      }
      measure.appendChild(el);
      blocks.push(el);
    });

    Array.prototype.forEach.call(measure.querySelectorAll('.cases'), function (c, i) {
      var rows = c.querySelector('.rows');
      drawBrace(c.querySelector('.brace'), Math.round(rows.getBoundingClientRect().height), 31 + i * 17);
    });

    balanceBlocks(blocks);

    var probe = document.createElement('section');
    probe.className = 'sheet';
    probe.innerHTML = '<div class="ink"></div>';
    stage.appendChild(probe);
    var inkBox = probe.querySelector('.ink');
    var cs = getComputedStyle(inkBox);
    var avail = inkBox.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    stage.removeChild(probe);

    var heights = blocks.map(function (el) { return el.getBoundingClientRect().height; });
    var pages = [[]];
    var used = 0;
    blocks.forEach(function (el, i) {
      var cur = pages[pages.length - 1];
      var need = heights[i];
      if (el.classList.contains('h') || el.classList.contains('h2')) {
        if (heights[i + 1]) need += heights[i + 1];
      }
      if (cur.length && used + need > avail + 0.5) {
        pages.push([]);
        used = 0;
        cur = pages[pages.length - 1];
      }
      cur.push(el);
      used += heights[i];
    });

    pages.forEach(function (list, pi) {
      var sheet = document.createElement('section');
      sheet.className = 'sheet';
      sheet.setAttribute('data-screen-label', '第 ' + (pi + 1) + ' 页');
      sheet.appendChild(paperSVG());

      var ink = document.createElement('div');
      ink.className = 'ink';
      var total = 0;
      list.forEach(function (el) {
        total += el.getBoundingClientRect().height;
        ink.appendChild(el);
      });
      if (total > avail + 0.5) sheet.classList.add('over');
      sheet.appendChild(ink);

      var pn = document.createElement('div');
      pn.className = 'pageno';
      pn.textContent = String(pi + 1);
      sheet.appendChild(pn);

      stage.appendChild(sheet);
    });

    measure.innerHTML = '';
  }

  function boot() {
    layout();
    var timer = null;
    window.addEventListener('resize', function () {
      clearTimeout(timer);
      timer = setTimeout(layout, 220);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
