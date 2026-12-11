# AutoWorld

依既有世界觀，讓 Claude 補寫與擴寫設定條目。你審，採納的才算數。

## 怎麼用

在 VS Code 打開這個資料夾，對 Claude 說：

| 你說 | 會發生什麼 |
|---|---|
| 查矛盾（可指定範圍） | 矛盾偵測：結果記進 `issues.md` |
| 補全 | 內容補全：產生最多 3 份提案 |
| 開發，主題是水晶森林 | 創意開發：產生最多 3 份提案 |
| 寫一批 | 照預設優先順序產生最多 3 份提案 |
| 採納 P001 | 寫進正典 |
| P002 改成……再採納 | 改完寫進正典 |
| 退回 P003，因為…… | 封存並記下原因 |

## 結構

```
source/       你的原文（作者決定要改時，由 Claude 直接修改並記錄）
canon/        你採納的內容
proposals/    待審提案；archive/ 是處理過的
templates/    提案格式
style.md      寫法觀察（請修正）
issues.md     矛盾與缺漏
decisions.md  採納與退回紀錄
index.md      條目索引（腳本產生）
report.md     機械檢查報告（腳本產生）
scripts/      check.js、app.js（介面）、wait.js（Claude 收訊息用）、名稱寫法對照表
review/       介面與 Claude 之間的題目與訊息
```

介面：`node scripts/app.js`，打開它顯示的網址（預設 http://127.0.0.1:4747）。六個分頁：星圖、待審、圖鑑、問題、指令、紀錄。操作會送到 Claude，由它處理。

檢查：`node scripts/check.js`

## 說明

- `source/` 由 PDF 抽出，換行和版面可能有落差。能匯出原始 Markdown 的話，直接替換會更乾淨。
- 目前只存在這台電腦，沒有遠端備份，也沒有排程。
