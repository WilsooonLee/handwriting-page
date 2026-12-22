# 第三方素材与许可

本仓库包含以下第三方素材；各自的许可证仅适用于所列文件。其余内容见根目录的 [LICENSE](LICENSE)。

## 字体

### Caveat

- 文件：`engine/fonts/caveat-latin.woff2`（Version 2.000）
- 版权：Copyright 2014 The Caveat Project Authors (https://github.com/googlefonts/caveat)
- 许可：SIL Open Font License 1.1
- 许可全文：`engine/fonts/Caveat-OFL.txt`
- 来源：<https://github.com/google/fonts/tree/main/ofl/caveat>

### Yozai

- 文件：`engine/fonts/yozai-medium.woff2`（Version 0.85）
- 版权：Copyright 2020, 2024 LXGW (https://github.com/lxgw/yozai-font)；Copyright (c) 2021-03-07, Y.Oz (Y.OzVox) (http://yozvox.web.fc2.com)。原文保留 Y.Oz / YOz 作为字体名称的权利。
- 许可：SIL Open Font License 1.1
- 许可全文：`engine/fonts/Yozai-OFL.txt`
- 来源：<https://github.com/lxgw/yozai-font>

## 汉字笔画中线

- 文件：`engine/medians.js`、`engine/medians-extra.js`、`engine/medians-custom.js`、`scripts/build_medians.py`
- 来源：<https://github.com/chanind/hanzi-writer-data>（hanzi-writer-data 2.0），其数据来自 Make Me a Hanzi 项目；原始字形来自 Arphic Technology 的字体。
- 许可：Arphic Public License；全文在 `engine/medians-ARPHICPL.txt`。
- 修改说明：2026-12-22 整理发布时记录，汉字笔画中线由 hanzi-writer-data 的 1024 网格数据转换成引擎用的 em 坐标，包含缩放、y 轴翻转、基线平移、墨迹居中以及笔锋粗细换算；符号和部分字母为手工提供。转换后的笔画数据仍按 Arphic Public License 提供。

## 手写字形

`engine/glyphs.js` 中的字形由本仓库作者从一份手写 PDF 样本中提取并作细化处理；作者确认有权公开再分发。该文件及其余原创代码、文档按 [MIT](LICENSE) 许可提供。
