# 相依套件

版本固定在 `package.json` 和 `package-lock.json` 中。

| 套件 | 版本 | 授權 | 用途 |
| --- | --- | --- | --- |
| parse5 | 8.1.1 | MIT | 匯入與建置時讀取來源 HTML |
| entities（parse5 所需） | 見 `package-lock.json` | BSD-2-Clause | 字元參照 |
| @fontsource-variable/figtree | 6.0.1 | OFL-1.1 | 介面字型，由網站提供 |
| @fontsource-variable/source-serif-4 | 6.0.3 | OFL-1.1 | 閱讀字型，由網站提供 |

網站將兩份字型授權發布為 `/assets/OFL-figtree.txt` 和 `/assets/OFL-source-serif-4.txt`。離線檔案內嵌字型，因此也內嵌兩份字型授權。沒有任何套件在瀏覽器中執行。
