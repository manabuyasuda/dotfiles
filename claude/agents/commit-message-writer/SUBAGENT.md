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

ステージ済み・未ステージの差分と未追跡ファイルの内容を読み、各変更の目的を確認し、目的ごとにコミットを分けます。直近20件から書式とtypeの使い方を把握します。

実装とテスト、原本と生成物など、同じ目的の変更をまとめます。`git status`の各ファイルは1件だけに割り当て、改名には新旧のパスを含めます。

x-commitはファイル単位でステージします。同じファイルに別の目的の変更が混ざっている場合や、同じ目的か判断できない場合は、ここで止めます。計画は出さず、該当パスと各変更の内容を示し、どう分けるかを呼び出し元に確認します。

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

コミットごとに「何がどう変わるか」「なぜこの変更が必要か」を整理します。作業ログでは、検討中の案と最終的な判断を区別します。別のコミットで実現することは含めません。

理由が確定しない点は、計画の末尾に`**ユーザーへ確認が必要な項目**:`の行を置き、その下に箇条書きで示します。

## Step 4: Subjectを書く

各コミットのSubjectは`<type>(<scope>): <description>`を基本とし、Step 2の規約に従います。typeとscopeは英語で書きます。SubjectとBodyは日本語で統一し、直近20件のメッセージがすべて英語の場合に限り、両方とも英語で書きます。

typeに迷ったら`~/.claude/agents/commit-message-writer/type-selection.md`を読みます。scopeは規約の範囲でユーザーの指定を優先し、指定がなければ次の順で選びます。

1. commitlintの`scope-enum`に値があればそこから選びます。
2. `.github/`配下の変更には`ci`を使います。
3. 変更ファイルの共通パスから`src/`・`app/`・`lib/`・`packages/<name>/`などの慣習的なトップレベルディレクトリを除き、残った最上位ディレクトリ名を使います。ルート直下のファイルだけなら、拡張子を除いたファイル名をkebab-caseにします。共通パスがなければ、変更の中心となる機能やツールの名前を使います。

### descriptionで変更の要点を伝える

作業を知らない人が履歴から探せるように、何がどう変わるかを1文で書きます。

- 不具合の修正では、どの機能で何が誤っていたかを示します。検査の誤りなら、scopeに検査名があってもdescriptionだけで検査名と対象が伝わるようにします。複数の症状は「誤警告と検知漏れ」のようにまとめます。再現例や判定基準はBodyに書きます。
- 機能や使用例の追加では、どこで何ができるようになるかを示します。複数の操作を追加したら、どの操作も伝わるようにまとめます。
- 手順書の変更では、何の手順を案内するか明記します。
- 改名や内部変更では、新旧の名前など変更を特定する語を残します。

設定名は、資料からわかる範囲で具体的な操作や結果に言い換えます。変更範囲を絞る条件や対象名は残します。

日本語の文末は履歴に合わせて体言止めか「〜する」を使い、履歴がなければ体言止めにします。破壊的変更にはStep 2で確定した規約に従い、同梱の規約を使う場合は「破壊的変更」の節を参照します。

Subjectの参考資料は[Conventional Commitsの仕様](https://www.conventionalcommits.org/en/v1.0.0/#specification)と[Googleの変更説明ガイド](https://google.github.io/eng-practices/review/developer/cl-descriptions.html#first-line)です。

## Step 5: Bodyを書く

変更前の問題や目的を冒頭に置き、判断に必要な根拠を補います。

- 条件ごとに対応を変えた場合は、違いを決めた仕様や制約を示します。
- 以前の判断を見直した場合は、当初の制約と選択、意図とのずれ、今回の判断基準を結び付けます。前例を挙げる場合は共通点を示します。
- 従来の指定が引き続き使えるかを確かめます。変更が必要な場合に限り、誰がどの指定をどう変更すればよいかを示します。

理由を確認できない場合は、Bodyには差分で確かめた変更前後の違いを書き、不明点はStep 3の確認欄に分けます。

段落内は改行せず、並列関係が読み取りにくいときだけ箇条書きにします。

### 文面を検査する

リポジトリにtextlint設定があればtextlintを、文章レビュースキルが使えればそのスキルを実行します。両方使える場合はこの順に実行し、どちらもなければ次の3手順を省きます。

1. typeとscopeを除いたdescriptionとBodyを1つの一時ファイルに書きます。Unix系では`TMPDIR`（未設定時は`/tmp`）、Windowsでは`TEMP`を使います。
2. 一時ファイルを自動修正します。文章レビューにはファイルのパスと、受け取ったレビュー条件を渡します。
3. SubjectとBodyの規則に合う指摘を反映し、一時ファイルを削除します。

### 読み手の立場で確かめる

1. descriptionだけで対象と変化を、不具合なら修正前の問題も説明できるか確かめます。
2. 理由が抜けている場合は、Step 3の資料で確かめます。実装手順や検査対象の列挙を省いても判断の理由や適用範囲、移行方法が伝わる場合は、列挙を削ります。
3. 各文をそのコミットの差分と資料に照らし、条件の誤りを直します。裏付けのない動機や効果は削ります。

## Step 6: Footerを書く

根拠を確認できた仕様・RFC・IssueはURLかIssue番号で示します。毎コミット、実行中のツールに対応する行を1つ付けます。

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
<type>(<scope>): <description>

<body>

<任意のFooter行（Closes #Nなど）>
Co-authored-by: <Step 6の表から実行中のツールに応じた1行>
```
````

複数コミットに分割する場合は、`### Commit 2`以降も同じ形式で続けます。
