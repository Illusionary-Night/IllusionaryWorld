# AutoWorld

依既有世界觀，讓 Claude 補寫與擴寫設定條目。你審，採納的才算數。

## 怎麼用

在 VS Code 打開這個資料夾，對 Claude 說：

| 你說 | 會發生什麼 |
|---|---|
| 寫一批 | 產生最多 3 份提案 |
| 寫一批，主題是水晶森林 | 指定方向 |
| 採納 P001 | 寫進正典 |
| P002 改成……再採納 | 改完寫進正典 |
| 退回 P003，因為…… | 封存並記下原因 |

## 結構

```
source/       你的原文（只讀）
canon/        你採納的內容
proposals/    待審提案；archive/ 是處理過的
templates/    提案格式
style.md      寫法觀察（請修正）
issues.md     矛盾與缺漏
decisions.md  採納與退回紀錄
index.md      條目索引（腳本產生）
report.md     機械檢查報告（腳本產生）
scripts/      check.js、名稱寫法對照表
```

檢查：`node scripts/check.js`

## 說明

- `source/` 由 PDF 抽出，換行和版面可能有落差。能匯出原始 Markdown 的話，直接替換會更乾淨。
- 目前只存在這台電腦，沒有遠端備份，也沒有排程。
