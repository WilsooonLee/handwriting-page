# 手写页 · Handwriting Page

把 Word、PDF 或一段文字做成「手写在点阵纸上」的 A4 页面。每个字要么来自手写样本里提取的真实笔迹，要么按笔画中线实时合成，同一个字每次出现都有细微差异。可打印，也可以在浏览器里导出 PDF。

![手写页示例](docs/preview.png)

这是一个 Agent Skill：`SKILL.md` 告诉 AI agent 什么时候用、怎样把内容组织成手写页，并附上可直接运行的渲染器。

## 特性

- 真笔迹 / 笔画中线合成，同一个字每次出现都有细微差异
- A4 自动分页；支持标题、题号、缩进正文、大括号、表格、上下标、分数、下划线
- 输出纯静态 HTML，生成后不依赖网络
- 一条命令生成，缺字检查与补字脚本齐全

## 安装

仓库根目录就是 skill 目录。安装后目录中需要能看到 `SKILL.md`。

### DeepSeek Harness

macOS / Linux 用户目录：

```bash
git clone https://github.com/WilsooonLee/handwriting-page.git ~/.dsh/skills/handwriting-page
```

在某个项目里使用时，也可以放到 `.dsh/skills/handwriting-page/`。装好后新开一个会话，技能列表里会出现 `handwriting-page`。

不想用 git：在 GitHub 页面点 **Code → Download ZIP**；解压后的源码目录名可能是 `handwriting-page-main`，把它改名为 `handwriting-page` 再放到 `~/.dsh/skills/`。确认 `~/.dsh/skills/handwriting-page/SKILL.md` 存在。

### Claude Code

```bash
git clone https://github.com/WilsooonLee/handwriting-page.git ~/.claude/skills/handwriting-page
```

项目内使用放 `.claude/skills/handwriting-page/`。

### 其他 Agent 工具

把整个目录复制到所用工具扫描的 skills 目录；按各工具的要求保持这个目录的层级。也可以直接把 `SKILL.md` 交给其他 AI 工具，让它按文中说明操作。

## 使用

对 agent 说：

> 把这些内容做成手写页，A4，可以打印：<贴上文字或附上文件>

也可以手动生成：

```bash
node scripts/make_page.js examples/content-sample.js ./out --title "手写页示例"
open out/index.html
```

若提示缺字，按它给出的命令补字，例如：

```bash
python3 scripts/build_medians.py --scan content.js --engine out/engine
```

补字需要 Python 3 和网络。页面生成和检查只需要 Node.js（本仓库在 Node 22 下验证），没有 npm 依赖。

## 目录

```text
SKILL.md             给 agent 的完整说明
engine/              渲染器、字形库、笔画中线、字体
scripts/             make_page、缺字检查、补笔画
templates/page.html  页面模板
examples/            示例内容
docs/preview.png     示例预览图
```

排版技巧、内容文件格式和已知限制都在 [`SKILL.md`](SKILL.md)。

## 许可证与素材

- 除下文列出的第三方素材外，本仓库内容（含 `engine/glyphs.js`）以 [MIT](LICENSE) 许可证提供。
- `engine/fonts/` 中的 Caveat、Yozai 字体使用 SIL OFL 1.1。
- `engine/medians*.js` 中的汉字笔画中线来自 hanzi-writer-data，使用 Arphic Public License。
- 完整的版权与许可说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)；许可全文附在 `engine/fonts/` 和 `engine/`。