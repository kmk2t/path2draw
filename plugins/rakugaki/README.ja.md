<h1 align="center">rakugaki</h1>

<p align="center">
  <b>コーディングエージェントが、あなたにラフ絵を頼めるようにする道具です。</b><br>
  言葉で説明するより、描いたほうが早いことがあります。rakugaki は PC やスマホのブラウザに小さな描画ページを開き、<br>
  描いた絵を PNG（頼まれれば SVG も）でエージェントに渡します。
</p>

<p align="center">
  <a href="https://github.com/kmk2t/path2draw/actions/workflows/ci.yml"><img src="https://github.com/kmk2t/path2draw/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A5%2022-brightgreen" alt="Node.js 22 以上">
</p>

<p align="center"><a href="README.md">English</a></p>

<p align="center">
  <img src="../../media/demo.gif" width="900" alt="エージェントが p2d を実行し、ユーザーがブラウザでダッシュボードのラフを描いて Done を押すと、p2d が PNG の場所を出す">
</p>

rakugaki は、スキルを 1 つ持つ Claude Code のプラグインです。配置・形・図が言葉で伝えにくいとき、Claude があなたに描いてもらうよう頼みます。10 秒の絵が、3 往復の文章より正確に伝わります。絵は手元から出ません。ページは自分の PC から配られてコマンドとだけ話し、どこにもアップロードされず、テレメトリもありません。

## 試す

Claude Code で、プラグインを入れます。ビルドは要りません。

```text
/plugin marketplace add kmk2t/path2draw
/plugin install rakugaki@path2draw
```

あとは「ダッシュボードの配置を描かせて」と言うだけです。ほかにも「ロゴの形を描く」「この 3 つのサービスのつながりを描く」のような場面で使えます。

## しくみ

1. **Claude がコマンドを 1 回実行します。** スキルが `p2d --description "ダッシュボードの配置を描いてください"` を実行し、手元で小さなページを立ち上げて URL を出します。
2. **あなたが描いて Done を押します。** ペン、直線、四角、2 種類の消しゴム、移動と編集、色と太さ、取り消しとやり直しが使えます。
3. **Claude が PNG を受け取ります。** コマンドは PNG の場所と線の数を出して終了し、Claude が何が描いてあると受け取ったかを伝えます。

   ```text
   png=/tmp/p2d/20261206-022530/drawing.png
   strokes=12
   ```

   既定の保存先は `$TMPDIR/p2d/<yyyyMMdd-HHmmss>/drawing.png` です（一時フォルダの場所は環境によって違います）。`--format both` なら、1 本の線が 1 つの `<path>` の [SVG](../../media/example.svg) も書きます（位置や大きさが大事なときに使えます）。`--format svg` なら SVG だけを書きます。

<p align="center">
  <img src="../../media/example.png" width="520" alt="rakugaki で描いたダッシュボードのラフ。サイドバー、3 枚のカード、グラフ、3 枚目のカードを囲む赤い丸">
</p>

## ブラウザで描く

<p align="center">
  <img src="../../media/phone.png" width="900" alt="PC の描画ページに、スマホで開く URL が出ている。横向きに持ったスマホで同じページを開き、指で絵を描いている">
</p>

絵は、手元にある機械のブラウザで描きます。コマンドは `url=` を 1 つ出します。この PC のブラウザで開いてマウスで描くか、スマホで開いて指で描きます（スマホは同じ Wi-Fi にいる必要があります）。この PC で開いたページには URL と **URL をコピー** ボタンも出るので、スマホに送るときに使えます。ページは英語で、ブラウザの言語が日本語のときは日本語で出ます。

ページは開いている間、ローカルネットワークから届きます。先に[安全面](../../packages/path2draw/docs/p2d.ja.md#安全面)を読み、共有 Wi-Fi・公共 Wi-Fi では使わないでください。スマホで開けないときは[困ったとき](../../packages/path2draw/docs/p2d.ja.md#困ったとき)を見てください。

## スクショに書き込む

Claude は、自分が作った画面や、あなたが指した画面のスクショをペンの下に出すこともできます。直してほしいところに書き込んで **Done** を押すと、Claude が書き込みを読みます。

```sh
p2d --open --image shot.png --format both --description "直してほしいところに書き込んでください"
```

スクショも、**Done** を押すまではページと同じくローカルネットワークに出ます。受け付ける大きさは[スクショに書き込む](../../packages/path2draw/docs/p2d.ja.md#スクショに書き込む)にあります。

## 入れ方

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

`extraKnownMarketplaces.path2draw` の `source` は、一度決めたら変えないでください。入れたときと source が合わない marketplace は「足したが使われない」状態になります。動かすときは別の名前にします。

**コマンド `p2d`。** スキルが動かすのは、npm のパッケージ [`path2draw`](../../packages/path2draw#command-line-p2d) のコマンド `p2d` です（Node.js 22 以上）。セッションの開始時にプラグインの hook が `p2d --version` を確かめ、`p2d` が無いか、npm の `path2draw` の最新の版と違えば（見に行くのは 1 時間に 1 回まで）、その版を pnpm（無ければ npm）でグローバルに、バックグラウンドで入れます。トークンは要りません。ログはプラグインのデータのフォルダ（`~/.claude/plugins/data/`）の `ensure-p2d.log` です。手で入れるときは次のとおりです。

```sh
pnpm add -g path2draw   # または: npm install -g path2draw
```

**更新。** プラグインには版の番号がないので、Claude Code は `main` のコミットを版として使い、プラグインが変わると（`autoUpdate` なら）更新します。`p2d` は `path2draw` のリリースに合わせて、リリースのあと 1 時間以内のセッションの開始時に新しい版が入ります。

## ほかのエージェントから使う

`p2d` はふつうのコマンドなので、シェルのコマンドを実行できて、画像ファイルを見られるエージェントなら使えます。コマンドは **Done** を押すまで待つので、エージェントにはバックグラウンドで（または長いタイムアウトで）動かし、あとで `png=` のファイルを読ませます。`AGENTS.md` など、エージェントへの指示を書く場所に次のように書いておけば足ります。

```md
## ラフ絵

配置・形・流れが言葉で伝えにくいときは、私に描かせてください。
`p2d --open --description "<描いてほしいもの>"` をバックグラウンドで実行します。
描画ページが開き、私が Done を押すまで待ちます（最長 10 分）。
終わったら、出力の `png=` に続くパスの画像を見てください。
終了コード 3 は私がやめたとき、124 は時間切れです。
```

オプション・出力・終了コードは、`p2d` の説明書 [p2d.ja.md](../../packages/path2draw/docs/p2d.ja.md) にあります。

## ライセンス

[MIT](LICENSE)。名前の rakugaki は、日本語の「落書き」です。
