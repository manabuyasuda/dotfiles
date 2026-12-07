---
name: x-cleanup-merged-branches
description: マージ済みのローカル・リモートブランチの整理、gh poiの実行、「mainだけ残して」などの依頼に使う。削除候補の照会では一覧を返す。
allowed-tools:
  - Bash
  - Read
  - AskUserQuestion
---

# マージ済みブランチの整理

候補の照会、または削除の依頼か判断できない場合は、読み取り専用のGitコマンドでベース、worktree、マージ済みの参照を調べます。ベースと使用中のブランチを除いた候補を表示して終了します。ローカルの追跡参照を使った場合はその旨を伝えてください。

整理を依頼された場合は、指定された範囲でマージ済みのローカル・リモートブランチを削除します。ベースとworktreeで使用中のブランチは、ローカル・リモートともに保護します。worktree自体も残します。

## ベースとworktreeの確認

1. `gh poi --help`で拡張の有無を確認します。未導入なら中断し、`gh extension install seachicken/gh-poi`の実行をユーザーに依頼します。
2. 削除前のローカルブランチ数と、`git ls-remote --heads origin`が返すリモートブランチ数を記録します。`git worktree list --porcelain`で、チェックアウト中のブランチとworktreeのパスを対応づけます。
3. `git symbolic-ref refs/remotes/origin/HEAD`でベースを調べます。参照が古ければ`git remote set-head origin --auto`で更新して再取得します。取得できない場合や`main`以外の場合はユーザーに確認します。

確定したベースを次の方法で更新し、`git fetch --prune origin`で削除判定に使う追跡参照を最新にします。

| ベースのチェックアウト先 | 更新方法 |
|---|---|
| 現在のworktree | `git pull origin <BASE>` |
| 別のworktree | `git -C "<worktreeのパス>" pull origin <BASE>` |
| どこにもない | `git checkout <BASE>`の後に`git pull origin <BASE>`。切り替えを避ける場合は`git fetch origin <BASE>:<BASE>` |

未コミットの変更などで切り替えに失敗したら中断し、対処をユーザーに委ねます。stashや強制切り替えは実行しません。ブランチを切り替えた場合も、開始時にworktreeで使用中だったブランチは保護対象に含めます。

## ローカルブランチの削除

1. `gh poi --dry-run`で、squash・rebaseを含むマージ済みPRの削除候補を確認します。対象が依頼範囲内で保護対象を含まないことを確かめ、一覧を示して承認を得てから`gh poi`を実行します。
2. 残ったブランチのうち、`git for-each-ref --format='%(refname:short)' --merged <BASE> refs/heads/`が返す実在のブランチを調べます。ベース、現在または他のworktreeで使用中のブランチ、未完了のPRがあるブランチを除いて、`git branch -d -- <branch>`で削除します。削除を拒否された場合は強制削除せず、理由を記録します。

## リモートブランチの削除

`git ls-remote --heads origin`でブランチ名と先端のコミットIDを取得します。PR一覧は`gh pr list --repo <originのリポジトリ> --state all --limit 1000 --json number,state,baseRefName,headRefName,headRefOid,isCrossRepository`で1回取得します。取得に失敗した場合や1000件に達した場合は、リモートの削除を中断します。

各ブランチを次の順に判定します。

1. ベース、worktreeで使用中のブランチ、OPENまたはドラフトのPRがあるブランチは残します。
2. `git merge-base --is-ancestor <先端のコミットID> origin/<BASE>`が成功したブランチは候補にします。
3. squash・rebase mergeなどで祖先関係が成立しない場合は、同じリポジトリ内で対象のベースにマージしたPRを調べます。`state`が`MERGED`、`isCrossRepository`が`false`、`baseRefName`が`<BASE>`で、`headRefName`と`headRefOid`が現在のブランチ名と先端のコミットIDに一致する場合だけ候補にします。取り込みを確認できないブランチは残します。

候補ごとに先端のコミットIDと削除理由を示し、worktreeを理由に除外したブランチも示して承認を得ます。`git push --porcelain --force-with-lease=refs/heads/<branch>:<承認済みのコミットID> origin :refs/heads/<branch>`で削除します。複数件は各ブランチのleaseと削除先を1回のpushに指定します。部分失敗は参照ごとに判定し、先端の更新などで拒否された場合は出力を示して判断を委ねます。

## 完了報告

`git worktree prune`で実体のないworktreeの管理情報を整理し、ブランチを数え直します。ローカル・リモートそれぞれの削除前後の件数と差、残ったブランチ名、ベース以外を残した理由を報告します。リモート削除が部分的に失敗した場合は、成功と失敗をブランチ別に示します。

使用中のブランチにはworktreeのパスを添えます。作業済みなら、ユーザーが`git worktree remove <パス>`でworktreeを削除してから再実行できることを伝えます。
