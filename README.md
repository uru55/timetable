# 仙台高専 IT4 時間割

クラス向けの時間割PWA。公開先は <https://uru55.github.io/timetable/>（GitHub Pages）。
本体は単一ファイルの `timetable.html`（先頭のJekyll front matter `permalink: /` でトップに公開）。

## できること

- 週送りできる時間割表、今日・現在コマの強調、「次の授業」表示
- 科目ごとの課題・メモ（端末内保存）、期限リマインド、バックアップ書き出し・読み込み
- 管理者が共有する課題（毎週くり返す課題を含む）・年間予定
- お知らせ（重要・ピン留め・表示期限・リンクつき）
- 休講・授業変更・補講・教室変更・遠隔に変更・時間変更（複数時限まとめて登録可、編集可）
- プッシュ通知（新しいお知らせ・変更・共有課題、期限リマインド）
- 着せ替えテーマ、オフライン表示（Service Workerキャッシュ）、隠しゲーム

## 構成

| ファイル | 役割 |
|---|---|
| `timetable.html` | 本体（HTML/CSS/JS全部入り。学期設定はメインスクリプト冒頭の `SEMESTER_CONFIG` と直下のデータ） |
| `sw.js` | Service Worker。同一オリジンのGETを stale-while-revalidate でキャッシュ＋プッシュ受信 |
| `manifest*.webmanifest` / `icons/` | PWAマニフェスト（テーマ別）とアイコン |
| `.github/scripts/send-notice-push.js` | Firestoreを見てプッシュ通知を送るスクリプト（GitHub Actionsから実行） |
| `.github/scripts/send-notice-push.test.js` | 通知文面づくり関数の単体テスト |
| `.github/workflows/notice-push.yml` | 5分おきに新しい投稿を通知 |
| `.github/workflows/daily-reminder.yml` | 毎朝7時・夕方17時（JST）に期限リマインド |
| `.github/workflows/test.yml` | push / PR で構文チェックと単体テスト |
| `firestore.rules` | Firestoreルールの案（未デプロイ。反映前に現行ルールと突き合わせること） |

## データ（Firestore）

書き込みは管理者だけ（Firestoreルールで制限）。読み取りは公開。

| コレクション | 内容 |
|---|---|
| `notices` | お知らせ。`{ title, body, date, important?, pinned?, expiresAt?, link?, createdAt, pushedAt? }` |
| `changes` | 授業の変更。`{ date, period, type, subject, orig, room, startTime, endTime, note, createdAt, pushedAt? }` |
| `sharedTodos` | 共有課題。`{ subjectKey, subject, text, dueDate, repeat, createdAt, pushedAt? }` |
| `events` | 年間予定の追加分。`{ month, date, sortDate, desc, type, createdAt, pushedAt? }` |
| `pushTokens` | 通知の宛先。ドキュメントID＝トークン。`{ token, mine（個人課題の期限）, updatedAt }` |
| `scores` / `fruitScores` | 隠しゲームの週間ランキング |

`changes.type` の種類：

- `cancel` 休講 / `swap` 授業変更（`subject`=変更後、`orig`=変更前）/ `makeup` 補講（`room`=教室）
- `room` 教室変更（`room`=新しい教室、`orig`=元の教室）/ `remote` 遠隔に変更
- `time` 時間変更（`startTime` / `endTime` = 新しい開始・終了 `"HH:MM"`）

新しいフィールドはすべて任意で、古いドキュメントがそのまま読める。

## 管理者の投稿方法

1. お知らせ画面を開く
2. タイトル「お知らせ」を3秒以内に10回タップ（PCでは `admin` とタイプ）するとログイン画面が出る
3. 管理者アカウントでログインすると、お知らせ・変更情報・共有課題・年間予定の投稿フォームが表示される
4. 投稿すると、GitHub Actionsが5分以内にプッシュ通知を送る（`pushedAt` が付いたものは再送されない。
   編集では `createdAt` / `pushedAt` を変えないので、修正しても通知は再送されない）

## プッシュ通知の流れ

- 端末が通知をオンにすると、FCMトークンが `pushTokens` に登録される
- `notice-push.yml`（5分おき）が、直近6時間以内に作られて未通知（`pushedAt` なし）の
  `notices` / `sharedTodos` / `events` / `changes` を全端末へ送り、`pushedAt` を付ける
- `daily-reminder.yml` が、期限3日以内の共有課題と、各端末の個人課題（`mine`）を通知する
- 送信にはリポジトリのSecrets `FIREBASE_SERVICE_ACCOUNT` が必要

## 開発・テスト

```sh
node --check .github/scripts/send-notice-push.js
node --check sw.js
node --test .github/scripts/send-notice-push.test.js
```

ローカル確認は静的サーバーで開くだけでよい（例：`python3 -m http.server`）。
Firestoreへの接続は本番プロジェクトを向くので、投稿テストは内容に注意すること。

## 学期が変わったら

1. `timetable.html` の `SEMESTER_CONFIG`（クラス名・学期表示・年間予定タイトル・表示週の範囲・シラバス年度）を直す
2. 直下の `PERIODS`（時限）・`annualSchedule`（年間予定）・`timetableData`（時間割）・`DATE_OVERRIDES`（振替日）を入れ替える
3. シラバスID（`SYLLABUS_IDS`）を確認する
4. `sw.js` の `CACHE_VERSION` を上げる（古いキャッシュを捨てて更新トーストを出すため）
5. 必要ならテーマ別マニフェストの名前（`manifest*.webmanifest` の `name`）を直す
6. Firestoreの古い `changes` / `notices` を整理する（期限切れのお知らせは一般表示から自動で隠れる）
