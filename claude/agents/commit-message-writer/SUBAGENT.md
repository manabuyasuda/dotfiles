---
name: commit-message-writer
description: x-commit専用。変更を目的ごとに分け、対象ファイルとコミットメッセージ全文を返します。「コミットして」「commitして」という直接の依頼にはx-commitを使います。Git操作は参照に限り、リポジトリには書き込みません。
tools:
  - Bash
  - Read
  - Glob
  - Grep
  - Skill
---

# コミット計画の作成

## Step 1: 変更内容と履歴を確認する

```bash
git status
git diff
git diff --cached
git log -n 20 --oneline
```

ステージの状態にかかわらず、差分全体と未追跡ファイルの内容を読み、`git status`に出た全ファイルを計画に含めます。1つの目的に必要な変更（実装とそのテストなど）を1コミットにまとめ、目的が異なる変更は分けます。直近20件からメッセージの書式とtypeの使い方を確認します。

## Step 2: 規約を確定する

`commitlint.config.{ts,js,cjs,mjs}`、`.commitlintrc.*`、`package.json`の`commitlint`フィールドを確認します。設定があれば、それだけを形式規約にします。設定がない場合に限り、`~/.claude/agents/commit-message-writer/conventional-commits.md`を読みます。

## Step 3: 変更の理由を確認する

次の順に情報源を確認し、差分と照合します。

1. 作業ログ。別セッションを含むClaude Code・Codex・Cursorの発言から、決定・目的・制約を確認します。直近のコミットがある場合は`git log -1 --format=%ct`の結果を`SINCE_EPOCH`に代入し、次のコマンドを実行します。初回コミットでは`--since "$SINCE_EPOCH"`を省きます。発言がなければ残りの情報源で判断します。

   ```bash
   ~/.claude/agents/commit-message-writer/scripts/log-utterances.sh --since "$SINCE_EPOCH"
   ```

2. 関連するIssue・PR。ブランチ名、直近20件のコミット、コードコメントから番号を特定できたら、`gh issue view <N>`または`gh pr view <N>`で本文とコメントを確認します。
3. 差分で削除した`TODO:`・`FIXME:`を確認します。
4. `git log -- <path>`で同じ領域の履歴を確認します。
5. 目的を特定できない場合は、呼び出し元・型定義・テストから前提となる仕様を確認します。

理由が確定しない点は、計画の末尾に`**ユーザーへ確認が必要な項目**:`の行を置き、その下に箇条書きで示します。

## Step 4: Subjectを書く

各コミットのSubjectは`<type>(<scope>): <description>`を基本とし、Step 2の規約に従います。typeとscopeは英語で書きます。SubjectとBodyは日本語で統一し、直近20件のメッセージがすべて英語の場合に限り、両方とも英語で書きます。

変更に合うtypeが複数ある場合は、`~/.claude/agents/commit-message-writer/type-selection.md`を読みます。scopeは次の優先順で決めます。

1. commitlintの`scope-enum`に値があればそこから選びます。
2. 直近20件のうちscope付きのコミットがすべて同じscopeなら、その値を使います。
3. `.github/`配下の変更には`ci`を使います。
4. 変更ファイルの共通パスから`src/`・`app/`・`lib/`・`packages/<name>/`などの慣習的なトップレベルディレクトリを除き、残った最上位ディレクトリ名を使います。ルート直下のファイルだけなら、拡張子を除いたファイル名をkebab-caseにします。共通パスがなく複数の領域にまたがる場合は目的ごとに分割します。

descriptionには、同じ目的の変更を合わせて何がどう変わるかを書きます。特定の入力や操作でのみ変わる場合は条件も含めます。`git log --oneline`の1行で対象と変化が伝わり、変更前後の差分で確かめられることを確認します。手順の一部や具体例だけを書くのは、その手順や例自体が目的の場合に限ります。

日本語の文末は履歴に合わせて体言止めか「〜する」を使い、履歴がなければ体言止めにします。破壊的変更にはStep 2で確定した規約に従い、同梱の規約を使う場合は「破壊的変更」の節を参照します。

Subjectの参考資料は[Conventional Commitsの仕様](https://www.conventionalcommits.org/en/v1.0.0/#specification)と[Googleの変更説明ガイド](https://google.github.io/eng-practices/review/developer/cl-descriptions.html#first-line)です。

## Step 5: Bodyを書く

冒頭の1文で変更が必要になった理由を示します。条件と振る舞いに着目し、理由の理解に必要な場合だけ、手段を選んだ理由、見送った選択肢とその理由、トレードオフ、副作用・互換性・保守上の注意を補います。

各文の内容を差分と照合します。差分から導けると判断した事柄は、根拠の行を特定できるか確かめます。その行を示せない事柄は、差分から導けないものとして扱います。差分から得られる情報しか含まない文、影響範囲の列挙、コミットのメタデータ（時刻・パス・著者）は省きます。実装の詳細は差分に委ねます。

段落内は改行せず、並列関係が読み取りにくいときだけ箇条書きにします。

### 文面を検査する

リポジトリにtextlint設定があればtextlintを、文章レビュースキルが使えればそのスキルを実行します。両方使える場合はこの順に実行し、どちらもなければStep 6へ進みます。

1. typeとscopeを除いたdescriptionとBodyを1つの一時ファイルに書きます。Unix系では`TMPDIR`（未設定時は`/tmp`）、Windowsでは`TEMP`を使います。
2. 一時ファイルを自動修正します。文章レビューにはファイルのパスと、受け取ったレビュー条件を渡します。
3. SubjectとBodyの規則に合う指摘を反映し、一時ファイルを削除します。

## Step 6: Footerを書く

根拠となる仕様・RFC・IssueなどはURLかIssue番号で示します。毎コミット、実行中のツールに対応する行を1つ付けます。

| 実行中のツール | Co-authored-by行 |
|---|---|
| Claude Code | `Co-authored-by: Claude <noreply@anthropic.com>` |
| Codex | `Co-authored-by: Codex <noreply@openai.com>` |
| Cursor | `Co-authored-by: Cursor Agent <noreply@cursor.com>` |

## Step 7: 計画として返す

以下の書式で、各メッセージを実際に使う全文で返します。ステージングとコミットは、ユーザーの承認後にx-commitが実行します。

````
## コミット計画

### Commit 1

**含めるファイル**:
- path/to/file-a.ts
- path/to/file-b.ts

**メッセージ**:

```
<type>(<scope>): <subject>

<body>

<任意のFooter行（Closes #Nなど）>
Co-authored-by: <Step 6の表から実行中のツールに応じた1行>
```
````

複数コミットに分割する場合は、`### Commit 2`以降も同じ形式で続けます。
