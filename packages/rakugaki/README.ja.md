<h1 align="center">rakugaki</h1>

<p align="center">
  <b>コーディングエージェントが、あなたにラフ絵を頼めるようにする道具です。</b><br>
  言葉で説明するより、描いたほうが早いことがあります。rakugaki はスマホか PC に小さな描画ページを開き、<br>
  描いた絵を PNG と SVG でエージェントに渡します。
</p>

<p align="center">
  <a href="https://github.com/kmk2t/path2draw/actions/workflows/ci.yml"><img src="https://github.com/kmk2t/path2draw/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A5%2022-brightgreen" alt="Node.js 22 以上">
  <img src="https://img.shields.io/badge/runtime%20dependencies-0-brightgreen" alt="実行時の依存なし">
</p>

<p align="center"><a href="README.md">English</a></p>

<p align="center">
  <img src="./docs/demo.gif" width="900" alt="エージェントが rakugaki を実行し、ユーザーがブラウザでダッシュボードのラフを描いて Done を押すと、コマンドが PNG と SVG の場所を出す">
</p>

## 試す

**Claude Code なら**、プラグインを入れます。ビルドは要りません。

```text
/plugin marketplace add kmk2t/path2draw
/plugin install rakugaki@path2draw
```

あとは「ダッシュボードの配置を描かせて」と言うだけです。Claude が描画ページを開き、**Done** を押すまで待って、絵を読みます。コマンド `p2d` はプラグインが入れます（[入れ方と使い方](#入れ方と使い方)）。

**ターミナルだけでも**、`p2d` を入れて（[Install](/packages/path2draw/docs/install.md#the-p2d-command)。英語です）、次を実行すれば、エージェントに何が渡るかを確かめられます。

```sh
p2d --open --description "ダッシュボードの配置を描いてください"
```

`p2d` は Node.js 22 以上で動きます。アカウントも API キーも要りません。

## rakugaki のよいところ

- **文章より絵が早い。** サイドバーの位置、グラフの大きさ、どのカードが大事か。10 秒の絵が、3 往復の文章より正確に伝わります。
- **スマホでも PC でも。** 1 つの URL をスマホで開いて指で描くか、作業している PC で開いてマウスで描けます。
- **手元から出ません。** ページは自分の PC から配られ、コマンドとだけ話します。絵はどこにもアップロードされず、テレメトリもありません。
- **エージェント向けの作り。** コマンド 1 つ、`key=value` の出力、はっきりした終了コード。エージェントには、見るための PNG と、1 ストロークが 1 つの `<path>` の SVG が渡ります。
- **準備が要りません。** 実行時の依存も、動かし続けるサーバーもありません。絵を 1 枚受け取ったら終了します。

## こんなふうに使えます

```text
あなた  ダッシュボードのページを足して。配置は描いて見せる。
Claude  この URL をスマホか、この PC で開いて、描いて Done を押してください。
        http://192.168.0.12:53210/?t=<token>
あなた  （URL をタップして描き、Done を押す）
Claude  左にメニューが 4 つ並んだサイドバー、上にカードが 3 枚、その下に横長のグラフですね。
        3 枚目のカードが赤い丸で囲まれています。合っていますか？
```

<p align="center">
  <img src="./docs/example.png" width="520" alt="rakugaki で描いたダッシュボードのラフ。サイドバー、3 枚のカード、グラフ、3 枚目のカードを囲む赤い丸">
</p>

この絵が、エージェントが読む PNG です。コマンドは、同じ線をデータにした [SVG](./docs/example.svg) も一緒に書き出します（位置や大きさが大事なときに使えます）。

文字の代わりに描くとよい場面の例:

- 「サイドバーとカードをどこに置くか、描いて見せる」
- 「ロゴの形を描く」
- 「このステージの配置を描く」
- 「この 3 つのサービスのつながりを描く」

## しくみ

1. **エージェントがコマンドを 1 回実行します。** `p2d --description "ダッシュボードの配置を描いてください"` が手元で小さなページを立ち上げ、URL を出します。
2. **あなたが描きます。** ペン、直線、四角、2 種類の消しゴム、移動と編集、4 色と好きな色、太さ 2 種類と太さスライダー、取り消しとやり直し。できたら **Done** を押します。
3. **エージェントがファイルを受け取ります。** コマンドは保存した場所を出して終了します（既定は PNG だけです。`--format svg` か `--format both` なら、SVG も、または SVG だけを書きます）。

   ```text
   png=/tmp/p2d/20261206-022530/drawing.png
   strokes=12
   ```

   （保存先はシステムの一時フォルダの下なので、実際のパスは環境によって違います。）

紙は最初 1280×960 です。上の帯のボタンで縦横を入れ替えたり、幅と高さを各辺 100〜4000 の整数で指定したりできます。1280×960（縦長なら 960×1280）より大きい紙は、2 本指、ホイール、スクロールバーで縦横に動かせます。大きさを変えても線は元の位置に残ります。取り消しで大きさを変える前には戻れません。`png=` に出る画像は決めた紙の大きさです。`--size` または `--image` を指定した場合は、紙の大きさが固定されます。

## スマホで描く

<p align="center">
  <img src="./docs/phone.png" width="900" alt="PC の描画ページに、スマホで開く URL が出ている。横向きに持ったスマホで同じページを開き、指で絵を描いている">
</p>

コマンドは `url=` を 1 つ出します。その URL をスマホで開いて指で描くか、PC で開いてマウスで描きます。スマホと PC が同じ Wi-Fi にいれば、URL は 1 つで足ります。先に知っておくことと、スマホで開けないときに確かめることは、`p2d` の説明書の[スマホで描く](../path2draw/docs/p2d.ja.md#スマホで描く)にあります。

## スクショに書き込む

`--image` で画像を渡すと、ページがそれをペンの下に出します。直してほしいところに書き込んで **Done** を押すと、エージェントは書き込みの入った画像を受け取ります。

```sh
p2d --open --image shot.png --format both --description "直してほしいところに書き込んでください"
```

受け付ける大きさと、ネットワークに出るものは[スクショに書き込む](../path2draw/docs/p2d.ja.md#スクショに書き込む)にあります。

## 入れ方と使い方

### Claude Code で使う（プラグイン）

marketplace `path2draw` を足し、プラグインを有効にします。ユーザー設定（`~/.claude/settings.json`）に次を書くと、次のセッションが取得して入れます。

<!-- generated:rakugaki-settings -->

```json
{
  "extraKnownMarketplaces": {
    "path2draw": {
      "source": { "source": "github", "repo": "kmk2t/path2draw" },
      "autoUpdate": true
    }
  },
  "enabledPlugins": { "rakugaki@path2draw": true }
}
```

<!-- /generated:rakugaki-settings -->

セッションの中なら、次のとおりです。

```text
/plugin marketplace add kmk2t/path2draw
/plugin install rakugaki@path2draw
```

プラグインに入っているのは、スキルと hook だけです。プラグインには版の番号がないので、Claude Code は `main` のコミットを版として使い、プラグインが変わると（`autoUpdate` なら）更新します。hook はセッションの開始時にコマンド `p2d` を入れ、npm にある `path2draw` の最新のリリースに合わせます（pnpm、なければ npm で入れます）。くわしくは[プラグインの README](../../plugins/rakugaki#readme)（英語）にあります。

あとは Claude Code に「ログイン画面のラフを描かせて」のように頼みます（スキルの名前は `rakugaki` です）。スキルは rakugaki を起動し、スマホ（同じ Wi-Fi）でタップしても、この PC で開いてもよい URL を 1 つ出します。どこで描くかは聞かず、QR コードも送りません。**Done** を押すと、Claude が PNG を読み、何が描いてあると受け取ったかを伝えます。

描画ページは英語で、ブラウザの言語が日本語のときは日本語で表示されます。

自分の変更を試すときは、1 回のセッションだけプラグインのフォルダを読み込みます: `claude --plugin-dir plugins/rakugaki`。

### ほかのエージェントで使う・手で使う

rakugaki は、パッケージ `path2draw` のコマンド `p2d` です。パッケージは npm にあります。先に入れます（[試す](#試す)）。

```sh
p2d --open --description "ログイン画面を描いてください"
```

`--open` は、この PC の既定のブラウザでページを開きます。スマホで描くときは、そこで `url=` を開きます（[スマホで描く](#スマホで描く)）。`--open` を付けないと、URL を出すだけです。

rakugaki はふつうのコマンドなので、シェルのコマンドを実行できて、画像ファイルを見られるエージェントなら使えます。コマンドは **Done** を押すまで待つので、エージェントにはバックグラウンドで（または長いタイムアウトで）動かし、あとで `png=` のファイルを読ませます。`AGENTS.md` など、エージェントへの指示を書く場所に次のように書いておけば足ります。

```md
## ラフ絵

配置・形・流れが言葉で伝えにくいときは、私に描かせてください。
`p2d --open --description "<描いてほしいもの>"` をバックグラウンドで実行します。
描画ページが開き、私が Done を押すまで待ちます（最長 10 分）。
終わったら、出力の `png=` に続くパスの画像を見てください。
終了コード 3 は私がやめたとき、124 は時間切れです。
```

## リファレンス

rakugaki はコマンド `p2d` を動かします。オプション・出力・終了コード・ページの安全面（開いている間はローカルネットワークに出ます。使う前に読んでください）・困ったときは、`p2d` の説明書 [p2d.ja.md](../path2draw/docs/p2d.ja.md) にあります。

## 開発

このフォルダには、プラグインに付くもの（この README と絵、プラグインの検査、プラグインを試すスクリプトと絵を撮るスクリプト）があります。path2draw の workspace の 1 パッケージで、公開しません。コマンド `p2d` とそのページはパッケージ `path2draw` の一部で（[`packages/path2draw/src/p2d`](../path2draw/src/p2d)）、path2draw がビルドして配ります（[The `p2d` command](../../CONTRIBUTING.md#the-p2d-command)）。Claude Code のプラグインは [`plugins/rakugaki`](../../plugins/rakugaki) にあり、スキルと hook だけなのでビルドは要りません。

リポジトリの root で `bun install --frozen-lockfile`、`bun run build`、そのあと `bun run lint`、`bun run typecheck`、`bun run test` です。プラグインの試し方と絵の撮り方は [docs/dev.md](./docs/dev.md)、設計は [docs/design.md](./docs/design.md) にあります（どちらも英語です）。

上のデモは、本物のコマンドと本物のページを動かして撮っています（`node scripts/demo-record.mjs`）。

### 名前

名前の rakugaki は、日本語の「落書き」です。

## ライセンス

[MIT](../../LICENSE)
