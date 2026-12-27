# ヘキサチェス

91 マスの六角形の盤で遊ぶチェス。GitHub Pages と Claude のアーティファクトに同じ `dist/index.html` を置く。

## コマンド

- `npm run check`: lint・型・テスト。変更したら必ず通す
- `npm run dev` / `npm run build`: 開発サーバー / `dist/index.html` を作る
- `npm run e2e`: `dist` を実ブラウザで操作する確認(先に build)
- `npm run arena -- --rules glinski --games 480 --nodes 3000`: 自己対戦の統計
- `npm run endgame`: 終盤の完全解析
- `npm run play -- new /tmp/g.json`: 端末から 1 手ずつ指す
- `npm run assets`: `assets/` と `docs/rules/img/` を書き出す
- `npm run og`: 共有用の画像とアイコンを `public/` に書き出す(先に build。Google Fonts に接続する)

## 構成

- `src/core`: 盤・ルール・合法手。DOM に触らない
- `src/ai`: 評価・探索・強さと性格。DOM に触らない
- `src/art`: 色・2D アイコン・3D モデル(コードで生成)
- `src/ui`: 画面。盤の表示は `BoardView` の 2D / 3D 実装
- `docs`: 正式ルール、ADR、検証記録

## 決まりごと

- ルールの正は `docs/rules/RULES.md`。`src/core/rules.ts` の `OFFICIAL`・ゲーム内のルール説明(`src/ui/i18n.ts` の `rules`、英日とも)と常に一致させる。
- ルールを変えるときは `docs/playtest/README.md` の手順で検証し、ADR を足す。
- `src/core` を変えたら `tests/reference.ts` には**同じ変更を写さず**、独立に書く。差分テストの意味がなくなるため。
- アーティファクトの制約に合わせる: `alert`/`confirm`・外部への通信は使わない。`localStorage` は失敗しても動くようにする。Service Worker(`public/sw.js`)は普通のサイトとして開いたときだけ登録し、無くても遊べるようにする(ADR 0007)。
- TypeScript は Node がそのまま実行できる書き方だけを使う(`enum` や引数プロパティは不可。import は `.ts` 付き)。
- 画面の文言は `src/ui/i18n.ts` に英語と日本語の両方を書く。既定は英語。`index.html` に直接書く文言は英語の辞書と同じにする。文書とコメントは日本語。
