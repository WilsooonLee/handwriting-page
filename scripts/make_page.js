#!/usr/bin/env node
/* 一条命令出页面：把引擎、模板、内容文件装进一个目录，并顺手查缺字。

   用法：node scripts/make_page.js <content.js> <输出目录> [--title 标题] [--name index.html]

   产出（整个目录可以单独拷走）：
     <输出目录>/index.html   页面，标题已写好
     <输出目录>/content.js   内容文件
     <输出目录>/engine/      引擎和字体
   （用动态 import，CommonJS 和 ESM 项目里都能跑。） */
(async function () {
  'use strict';
  const fs = await import('node:fs');
  const path = await import('node:path');
  const cp = await import('node:child_process');

  const here = path.dirname(fs.realpathSync(process.argv[1]));   /* scripts/ */
  const root = path.dirname(here);                               /* 包根目录 */

  const pos = [];
  let title = '';
  let name = 'index.html';
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--title') title = argv[++i] || '';
    else if (argv[i] === '--name') name = argv[++i] || 'index.html';
    else if (argv[i][0] !== '-') pos.push(argv[i]);
  }
  if (pos.length < 2) {
    console.error('用法：node scripts/make_page.js <content.js> <输出目录> [--title 标题] [--name index.html]');
    process.exit(2);
  }

  const src = path.resolve(pos[0]);
  const out = path.resolve(pos[1]);
  if (!fs.existsSync(src)) {
    console.error('找不到内容文件：' + pos[0]);
    process.exit(2);
  }

  fs.mkdirSync(out, { recursive: true });
  fs.cpSync(path.join(root, 'engine'), path.join(out, 'engine'), { recursive: true });

  const dstContent = path.join(out, 'content.js');
  if (!fs.existsSync(dstContent) || fs.realpathSync(src) !== fs.realpathSync(dstContent)) {
    fs.copyFileSync(src, dstContent);
  }

  const t = title || '手写页';
  let html = fs.readFileSync(path.join(root, 'templates', 'page.html'), 'utf8');
  html = html.replace(/<title>[\s\S]*?<\/title>/, '<title>' + t.replace(/</g, '&lt;') + '</title>');
  const dstPage = path.join(out, name);
  fs.writeFileSync(dstPage, html);

  console.log('页面：' + path.relative(process.cwd(), dstPage) + '（标题「' + t + '」）');

  const r = cp.spawnSync(process.execPath, [
    path.join(here, 'check_glyphs.js'), dstContent, '--engine', path.join(out, 'engine')
  ], { encoding: 'utf8' });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.status !== 0) process.exitCode = r.status;
  else console.log('打开页面看效果。');
})();
