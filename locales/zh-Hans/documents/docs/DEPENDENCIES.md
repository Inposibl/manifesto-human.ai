# 依赖项

版本固定在 `package.json` 和 `package-lock.json` 中。

| 软件包 | 版本 | 许可 | 用途 |
| --- | --- | --- | --- |
| parse5 | 8.1.1 | MIT | 导入与构建时读取源 HTML |
| entities（parse5 所需） | 见 `package-lock.json` | BSD-2-Clause | 字符引用 |
| @fontsource-variable/figtree | 6.0.1 | OFL-1.1 | 界面字体，由网站提供 |
| @fontsource-variable/source-serif-4 | 6.0.3 | OFL-1.1 | 阅读字体，由网站提供 |

网站将两份字体许可发布为 `/assets/OFL-figtree.txt` 和 `/assets/OFL-source-serif-4.txt`。离线文件内嵌字体，因此也内嵌两份字体许可。没有任何软件包在浏览器中运行。
