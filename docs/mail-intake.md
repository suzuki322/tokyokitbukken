# 物件メール自動取込

業者から Gmail に届く物件紹介メールを、物件概要書アプリに「要確認」状態で自動登録する仕組み。

```
Gmail（物件紹介メール）
   │  毎朝 Claude のスケジュールタスクが読み取り・項目抽出
   ▼
Googleスプレッドシート「物件メール取込キュー（kitbukken）」の「取込キュー」シート
   │  GAS（gas/intake.gs）が10分おきに pending 行を処理
   ▼
api.php に intakeStatus = "pending"（要確認）で新規登録 ＋ 元メールのPDFを添付
   │
   ▼
アプリの一覧「要確認（メール取込）」で内容を確認 →「内容を確認した（本登録）」
```

物件データ（価格・未公開情報など）は Google と Xserver の間だけでやり取りし、
公開リポジトリには置かない。

## Gmail ラベル

| ラベル | 意味 |
|---|---|
| `物件/取込済` | キューに書き込み済み（再取込しない） |
| `物件/対象外` | 物件紹介ではない（買取募集・ATBB通知・挨拶・自社案件のやり取り等） |

## キューの列

| 列 | 内容 |
|---|---|
| key | `GmailメッセージID#連番`（1通に複数物件なら #1, #2 …）。重複防止キー |
| queuedAt | 書き込み日時（ISO） |
| gmailMessageId | GmailメッセージID |
| from | 送信元（表示名 <アドレス>） |
| subject | 件名 |
| propertyJson | アプリの物件データ（下記） |
| attachments | 添付するファイル名（改行区切り）。その物件のPDF・画像だけ。空欄なら添付なし |
| status | `pending` で書く。GASが `done` / `duplicate` / `error` に更新 |
| appPropertyId / processedAt / error | GASが書き戻す |

## propertyJson の書き方（抽出ルール）

- **読み取れた項目だけ入れる。推測で埋めない。** 不明な項目はキーごと省略する。
- 想定レントロール（rentRoll）は入れない。
- 値はメール・PDFの表記をなるべくそのまま文字列で（例：`"1億2,000万円（税込）"`、`"100.00㎡（30.25坪）"`）。

| キー | 内容・例 |
|---|---|
| name | 物件名。無ければ「〇〇区〇〇1丁目 一棟マンション」のように所在＋種別 |
| propertyType | `新築ビル` `中古ビル` `戸建て` `区分マンション` `新築マンション` `中古マンション` `土地` から選ぶ。一棟アパート・一棟マンション・店舗等で当てはまらなければその種別名をそのまま |
| residentialAddress | 所在地（住居表示）。例：`東京都〇〇区〇〇1丁目2-3` |
| landNumbers | 地番がわかる場合のみ `["123番4"]` |
| stationText / walkText | 例：`JR〇〇線「〇〇」駅` / `徒歩5分`（複数駅は stationText に「、」区切り） |
| landUse | 地目（例：`宅地`） |
| landRight | 土地権利（例：`所有権`、`借地権`） |
| landAreaPublic / landAreaSurveyed | 公簿／実測の地積 |
| zoning | 用途地域（正式名称：`商業地域` 等） |
| buildingCoverage / floorAreaRatio | `80％` / `400％` |
| fireProtection | `防火地域` `準防火地域` `22条区域` `指定なし` |
| buildings | `[{ "structure": "鉄筋コンクリート造 陸屋根 4階建", "buildingUse": "店舗・事務所", "totalFloorArea": "300.00㎡（90.75坪）", "builtDate": "1990年1月" }]` |
| price | 価格 |
| annualIncome | 年間収益（満室想定・現況など区別を括弧で） |
| status | 現況（例：`満室稼働中`、`10戸中8戸稼働中`） |
| handover | 引渡（例：`相談`） |
| dealType | 取引態様（例：`売主`、`売主代理`、`仲介`） |
| notes | 備考（PDF・印刷に出る）。私道負担・管理条件など物件条件のみ |
| route | 元付け（社内用）。例：`株式会社〇〇 担当〇〇様（電話番号）` |
| otherNotes | 社内用メモ。利回り・おすすめポイントの要約・「未公開」等の注意 |
| source | `{ "from": "tanto@example.co.jp", "fromName": "株式会社〇〇 担当〇〇", "subject": "…", "receivedAt": "2026-01-01T00:00:00Z", "url": "Gmailの viewUrl", "note": "一覧メール3件中1件目" }` |

`intakeStatus` と `source.key` / `source.messageId` は GAS が付けるので書かなくてよい。

## 対象・対象外の判断

- 対象：業者からの個別物件の紹介（本文に所在地・価格などがある、または概要書PDFが付いている）。
  一覧メールは物件ごとに行を分ける。
- 対象外（`物件/対象外` を付ける）：買取・仕入れの募集、ATBB/アットホーム等の自動通知、
  挨拶・担当変更、内覧会の案内のみ、自分が送受信している取引のやり取り（契約・申込・融資）。

## 初回セットアップ（ご本人の操作）

1. スプレッドシート「物件メール取込キュー（kitbukken）」を開き、
   拡張機能 → Apps Script を開いて `gas/intake.gs` の内容を貼り付けて保存。
2. Apps Script の「プロジェクトの設定」→「スクリプト プロパティ」に以下を追加。
   - `API_URL`：アプリの api.php のURL（例：`https://bukken.kit.tokyo/api.php`）
   - `API_TOKEN`：サーバーの `config.php` の `API_TOKEN` と同じ値
3. エディタで関数 `setup` を選んで実行し、権限を許可（10分おきのトリガーが入る）。
4. 関数 `testConnection` を実行し、ログに「接続OK」と出れば完了。
