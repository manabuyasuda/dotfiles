# yarn v1 (Classic)参照ファイル

[パッケージ検証の手順](../SUBAGENT.md)で使うコマンドと設定を示します。

## 1. 検出ソース

- リポジトリルートに`yarn.lock`が存在する場合
- かつ`.yarnrc.yml`が存在しない場合（存在する場合はyarn berry → `yarn-berry.md`を参照）
- または`package.json`の`packageManager`フィールドが`"yarn@1.*"`で始まる場合
- または`yarn --version`の出力が`1.*`の場合

## 2. 推奨install / updateコマンド

| 操作 | コマンド |
|---|---|
| 通常追加 | `yarn add <pkg>@<version>` |
| devDependency追加 | `yarn add <pkg>@<version> --dev` |
| 更新 | `yarn upgrade <pkg>@<version>` |

## 3. lockfile生成コマンドと副作用

| コマンド | 副作用 |
|---|---|
| `yarn install --ignore-scripts` | `node_modules`も同時に生成される（lockfileのみの代替手段は存在しない） |

yarn v1には「lockfileだけを生成する」フラグがありません。Step 5でユーザー確認するとき、`node_modules`も生成される旨を明示してから承認を取ります。後始末として`node_modules`を消すかどうかも、ユーザーに委ねます。

## 4. ベースラインauditコマンドと抽出式

```bash
yarn audit --json 2>/dev/null \
  | jq -s 'map(select(.type=="auditSummary"))[0].data.vulnerabilities'
```

yarn v1の`yarn audit --json`はJSON-lines形式（1行1JSONオブジェクト）で出力されます。`jq -s`でストリームを配列にまとめてから、`.type=="auditSummary"`の行から`vulnerabilities`を取り出します。

出力形は以下の通りです。

```json
{"info":0,"low":0,"moderate":0,"high":0,"critical":0}
```

## 5. 観点5のpeer現状値取得方法

`yarn.lock`はYAML風の独自形式でjqでは扱えません。

```bash
# node_modulesがあればnpm lsで取得（yarn v1プロジェクトでもnpm lsは読めます）
if [ -d node_modules ]; then
  npm ls --json --depth=0 <peerDepName> 2>/dev/null \
    | jq -r '.dependencies["<peerDepName>"].version // empty'
fi
```

node_modulesがない場合は、現状peerが取れないものとしてHOLDに倒します。ユーザーに`yarn install`を促す案内文を添えます。

## 6. 設定取得方法（実効値）

yarn v1は環境固有で挙動が変わるため、本スキルでは設定の実効値取得は行わず、リポジトリ直下の`.yarnrc` / `.npmrc`の静的読みのみで進めます。

## 7. このパッケージマネージャー固有のエッジケース

### yarn v1のlockfile生成がnode_modulesも生成してしまう件

Section 3に記載した通り、`yarn install`はlockfileと同時に`node_modules`も生成します。Step 5でユーザー確認するとき、副作用を明示してから承認を取ります。

### `yarn audit`のJSON-lines形式

通常のJSONではなくJSON-linesです。`jq -s`でストリームを配列にまとめてから処理します。これを忘れて単純に`jq '.metadata...'`を流すと、複数オブジェクトをまたいだ操作で意図しない結果が出ます。

## 8. SUBAGENT.mdからの参照箇所

| SUBAGENT.mdのStep | このファイルの参照セクション |
|---|---|
| Step 1〜3（設定実効値） | 6. 設定取得方法 |
| Step 1〜3（環境の特定） | 1 |
| 判定結果（推奨コマンド） | 2 |
| Step 5（ベースライン取得） | 3, 4 |
| Step 6観点5（peer現状値） | 5 |
| Step 1〜3（lockfile生成） | 7 |
