# Hexa Chess (ヘキサチェス)

Chess on a hexagonal board of 91 cells, played in your browser. Play the AI at four levels, play a friend on the same device, or watch the AI play itself. The game is in English and Japanese; the documentation below is in Japanese.

**Play**: https://hosshan.github.io/hexa-chess/

91 マスの六角形の盤で遊ぶ変則チェス。ブラウザだけで動く。

**遊ぶ**: https://hosshan.github.io/hexa-chess/?lang=ja (既定は英語。右上のボタンで切り替えられる)

![Hexa Chess](public/og.png)

- AI と対戦(4 段階)、同じ端末で 2 人対戦、AI 同士の観戦
- 3D / 2D の切り替え、待った、ヒント、棋譜、途中からの再開
- ホーム画面に追加してアプリのように開ける。一度開けばオフラインでも遊べる(PWA)
- ルール: [docs/rules/RULES.md](docs/rules/RULES.md)

## 動かす

Node.js 22.18 以上。

```bash
npm install
npm run dev
```

`npm run build` で `dist/index.html` ができる。JS も CSS も埋め込んだ 1 ファイルなので、直接開いても動く。

## 公開する

- **GitHub Pages**: リポジトリの Settings → Pages → Source を「GitHub Actions」にする。以降は `main` に入るたびに [`.github/workflows/pages.yml`](.github/workflows/pages.yml) が公開する。
- **Claude のアーティファクト**: `dist/index.html` をそのまま公開する。

## ドキュメント

設計判断・ルールの検討過程・自己対戦の検証結果は [docs/](docs/README.md) にある。

## ライセンス / License

[MIT](LICENSE)
