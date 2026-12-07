---
name: verify-npm-package-security
description: >
  npmパッケージの追加・更新・安全性確認を依頼されたとき、またはインストール前のhookで検証を求められたときに使う。パッケージとバージョンごとにGO / HOLD / NO-GOを判定し、推奨アクションを返す。
tools:
  - Bash
  - Read
  - Glob
  - AskUserQuestion
---

# npmパッケージのセキュリティ検証

## Step 1〜3　検証環境とパッケージマネージャー

`npm`と`socket`（`@socketsecurity/cli`）が必要です。不足時は中断し、socketがなければ環境に合う導入方法を案内します。socket CLIのバージョンは判定結果に添えてください。

lockfileと`package.json`の`packageManager`でパッケージマネージャーを特定し、対応する参照ファイルを`Read`で読みます。参照先の基点は`~/.claude/agents/verify-npm-package-security/`です。モノレポではワークスペースルートも確認してください。lockfileが見つからない場合や1つに特定できない場合はユーザーに確認します。

| 検出ソース | パッケージマネージャー | 読み込む参照ファイル |
|---|---|---|
| `pnpm-lock.yaml` | pnpm | `package-managers/pnpm.md` |
| `yarn.lock` + `.yarnrc.yml` | yarn v2+ (Berry) | `package-managers/yarn-berry.md` |
| `yarn.lock`のみ | yarn v1 (Classic) | `package-managers/yarn-classic.md` |
| `package-lock.json` | npm | `package-managers/npm.md` |

プロジェクトのinstall、update、audit、lockfile生成、peerと設定の実効値取得には、参照ファイルのコマンドと抽出式を使います。固有の例外は同ファイルの第7節を確認してください。前提や出力が異なるとき、またはコマンドが失敗したときだけ代替手段やユーザー確認を使い、対応を判定表に記録します。

設定は参照ファイルの第6節に従い、キー、実効値、取得元を記録してください。

| ファイル | 設定キー | 判定での用途 |
|---|---|---|
| `.npmrc`（リポジトリルート） | `legacy-peer-deps`, `strict-peer-dependencies`, `auto-install-peers`, `tag`, `save-prefix`, `save-exact` | peerDeps判定 / バージョン解決 |
| `pnpm-workspace.yaml` | `strict-peer-dependencies`, `auto-install-peers` | peerDeps判定 |
| `.yarnrc.yml` | `nodeLinker`, `packageExtensions` | peerDeps判定 |
| `package.json` | `packageManager`, `overrides`, `resolutions`, `pnpm.overrides` | パッケージマネージャー特定 / バージョン解決 |

## Step 4　対象バージョン

- 固定指定なら指定値を使います。未指定なら実効`tag`（既定は`latest`）を`npm view <pkg> dist-tags.<tag>`で解決します。
- 範囲指定なら実効タグのバージョンを候補として示し、`AskUserQuestion`で対象バージョンを確認します。
- 開発依存に追加するかをユーザーに確認します。
- 更新時は`<pm> ls <pkg> --json`で現バージョンを調べ、目標バージョンと併記します。メジャーバージョンが変わる場合は破壊的変更の可能性を注記します。注記は判定に影響しません。
- 対象パッケージに上書き設定があれば、指定値と実際の解決値を示し、上書きでバージョンが変わる可能性を明記します。
- パッケージが見つからなければ、類似名による取り違えの可能性を伝え、名前を確認します。指定バージョンだけがなければ`npm view <pkg> versions`の一覧を提示し、再指定を求めます。
- `npm view`の通信失敗時は判定を中断します。

## Step 5　現状のaudit

参照ファイルの第4節に従い、プロジェクトのaudit件数をcritical、high、moderate、low別に記録します。プロジェクトへの書き込みはユーザーが承認したlockfile生成に限ります。生成前に第3節の副作用を伝えてください。

## Step 6　5つの観点で判定する

新規追加・更新ともに、socketによる検証と対象バージョンのauditは同じ一時ディレクトリで実行します。次のBash例は、隔離先でもプロジェクトと同じレジストリ設定（スコープ別の設定を含む）が有効な場合に使います。設定を引き継げない場合は取得を中断します。引数には解決済みの`<pkg>@<version>`を渡します。

```bash
WORK=$(mktemp -d "${TMPDIR:-/tmp}/socket-verify-XXXXXX") || exit 1
case "$WORK" in
  */socket-verify-*) ;;
  *) exit 1 ;;
esac
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/.npm-cache" || exit 1
cd "$WORK" || exit 1
echo '{"private":true}' > package.json
socket npm install --package-lock-only --ignore-scripts --cache="$WORK/.npm-cache" \
  "$@" > "$WORK/socket-output.txt" 2>&1
```

socketの終了ステータスを確認し、一時ディレクトリを削除する前に出力の判定と必要なauditを終えてください。

### 1. 既知CVE

1. 一時ディレクトリの `package-lock.json` で、対象ごとに `packages["node_modules/<pkg>"].version` が判定するバージョンと一致することを確認します。上書き設定がある場合は実際の導入予定版と照合します。
2. 同じディレクトリで `npm audit --package-lock-only --json --cache="$WORK/.npm-cache"` を実行します。脆弱性を検出すると終了コードが非ゼロになるため、JSONの監査結果を確認します。
3. JSONにエラーがなく、`metadata.vulnerabilities` と `vulnerabilities` がオブジェクトであることを確認します。`vulnerabilities["<pkg>"]` を使い、検証した版、重大度、該当するadvisoryを記録します。対象の項目がない場合や、`nodes` が入れ子の別の版だけを指す場合は「該当なし」です。同名パッケージの複数版が載っている場合は、対象パスと影響範囲を照合し、導入予定版に該当する重大度を使います。

対象版への該当を判定できない場合や、版の不一致、取得失敗、監査エラー、レポートの欠落があれば、該当パッケージの判定を中断し、検証フラグは作成しません。Step 5の件数は更新前との比較にのみ使います。

| 条件 | 判定 |
|---|---|
| criticalのadvisory、または`deprecated`に`security`を含む | NO-GO |
| highのadvisory | HOLD |
| moderate以下、または該当なし | GO |

### 2. サプライチェーン

socketの文字列出力による暫定判定であることを結果に添えます。installの失敗時は「取得失敗」と記録し、ユーザーに通知します。

| socket出力 | 評価 |
|---|---|
| `found no risks`を含む、または正常終了時にリスクの言及なし | GO |
| `found risks` + `critical` / `malware` / `supply.?chain`（`grep -iE`で照合） | NO-GO |
| `found risks` + `high` | HOLD |
| `risks`の言及あり・severity不明 | HOLD |

複数パッケージを同時に調べ、リスクを個別のパッケージに帰属できない場合はHOLDとし、該当行を示します。

### 3. メンテナンス

`npm view <pkg>@<version> --json`からメタデータを取得します。詳細欄には以下の4項目の値を記録してください。どれかに該当すれば、この観点はHOLD、それ以外はGOです。

- パッケージ全体の最終更新（`time.modified`）から2年を超えている
- メンテナが1人だけ
- `repository.url`がない
- `deprecated`が空でない

### 4. ライセンス

`license`または旧形式の`licenses`を使います。旧形式のオブジェクトや配列では各要素の`type`を確認してください。許容する識別子は`MIT`、`Apache-2.0`、`BSD-2-Clause`、`BSD-3-Clause`、`ISC`、`0BSD`、`Unlicense`です。大文字と小文字を区別し、次の順で判定します。

1. `UNLICENSED`を含めばNO-GO。
2. 識別子がすべて許容されていればGO。SPDX式では`AND`の全条件、`OR`のいずれかの条件が成立すればGO。
3. それ以外はHOLD。独自ライセンス、`SEE LICENSE IN ...`、記載なしも含みます。

### 5. peerDependencies

参照ファイルの第5節で現状値を取得し、対象の`peerDependencies`と照合します。範囲の照合はメジャーバージョンの一致による簡易判定です。結果にはこの制約、要求範囲、現状値と取得元、適用した設定を明記してください。

| 条件 | 判定 |
|---|---|
| peer指定なし、または範囲内 | GO |
| 範囲外でpnpmの`auto-install-peers=true` | GO |
| その他の範囲外（npmの`legacy-peer-deps=true`、pnpmの`strict-peer-dependencies=false`を含む） | HOLD |
| 現状値を取得できない | HOLD。参照ファイルに従い、ユーザーに`<pm> install`の実行を案内。参照ファイルに代替手段があれば併記 |

## 判定結果と検証フラグ

各パッケージの見出しは`判定: <GO|HOLD|NO-GO> <pkg>@<version>`とします。5観点を「観点・結果・詳細」の表で示し、現状のaudit件数と設定の実効値・取得元を添えます。各パッケージと複数件の全体判定には、もっとも厳しい結果（NO-GO、HOLD、GOの順）を使います。GOには全観点の確認が必要です。判定は絵文字を使わず文字で示してください。

| 結果 | 呼び出し元に返す内容 |
|---|---|
| GO | 参照ファイルの第2節に従い、検証したバージョンのinstallコマンドを返す |
| HOLD | 導入前に確認する項目と確認方法を示す |
| NO-GO | 導入を中止する理由を示す |

GOと判定したパッケージごとに`~/.claude/cache/verified-packages/<pkg>@<version>`を作成します。`verify-package-install.sh`が照合するファイル名では`@`を保ち、`/`を`%2F`に置換します（例：`@scope%2Fname@1.2.3`）。

取得失敗時はフラグを作成しません。HOLDとNO-GOでは、ユーザーが判定を承知して導入を明示した場合だけ、フラグを作成してinstallコマンドを返します。この場合も判定表を残し、リスクを受け入れた理由を1行添えるようユーザーに促してください。
