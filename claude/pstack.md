# pstackの使い方

pstackは、開発エージェントが依頼に合った手順を選び、結果を検証するためのスキル集です。「原因が分からない不具合を直して」のように進め方も任せたいときは `poteto-mode`、調べたいことが決まっているときは個別のスキルを使えます。

## 1件のバグ修正を例に、全体像をつかむ

「保存ボタンを押しても、変更が消える」と依頼した場合を考えます。

1. **入口の `poteto-mode` が作業手順を選びます。** この例ではバグ修正のプレイブックが該当します。プレイブックには、元の操作での再現、原因の切り分け、修正、同じ操作での再検証という順序が書かれています。
2. **各段階で、必要なスキルを使います。** 過去に動いていた機能なら、`why` で変更履歴を調べられます。修正が画面と保存処理の責任分担に及ぶなら、`architect` で境界を決めてから実装します。
3. **原則を使って、次へ進めるかを判断します。** たとえば検証の段階では、保存ボタンを押し直し、画面を開き直しても値が残ることを確かめます。この観察が、元の不具合を解消したと判断する根拠になります。

プレイブックを選ぶ入口、作業の順序、判断の原則、個別のスキルという関係は、日本語の解説でも図と例でたどれます。[pstackのアーキテクチャ解説と日本語リファレンス](https://llyql57e4w.artifactshare.link/) · [移植版のバグ修正プレイブック](https://github.com/michael-denyer/pstack-claude/blob/main/skills/poteto-mode/playbooks/bug-fix.md)

## 依頼に合う入口を選ぶ

| やりたいこと | 使うスキル | 依頼の例 |
|---|---|---|
| 調査から修正・検証まで任せる | `poteto-mode` | 「保存すると変更が消える。原因を特定して直して」 |
| 現在の処理を理解する | `how` | 「保存ボタンからデータベースに届くまでを追って」 |
| 設計の経緯を知る | `why` | 「保存処理をこのモジュールに移した理由を調べて」 |
| 実装前に設計を決める | `architect` | 「保存と再試行をどの層で引き受けるか設計して」 |
| 設計や差分の欠陥を確かめる | `interrogate` | 「再試行で二重保存される条件があるか検証して」 |

使うスキルを指定する例は、Claude Codeなら `/pstack:how`、Codexなら「`pstack:how` で保存処理を調べて」です。Cursorでは公式プラグインのスキル一覧から選べます。

## dotfilesの作業ルールと併用する

Claude Code・Codex向けの移植版のSessionStart hookは、複数ファイルの変更、設計判断、原因不明のバグ、性能問題などで `poteto-mode` を使うよう、セッション開始時に指示を渡します。hookの指示には、ユーザーの依頼と `CLAUDE.md`・`AGENTS.md` が優先すると明記されています。[移植版のhookが渡す指示](https://github.com/michael-denyer/pstack-claude/blob/main/hooks/session-start-context.md)

- **計画の記録**では、手順や判断を先に整理する必要があるときに `plan-writer` を使い、セッションの作業記録の `plan/` に保存します。pstackの複数PR向けプレイブックにも計画を書く段階があります。hookとdotfilesの指示には、`poteto-mode` と `plan-writer` の呼び出し順の指定はありません。[作業記録のルール](CLAUDE.md) · [複数PRの計画手順](https://github.com/michael-denyer/pstack-claude/blob/main/skills/poteto-mode/playbooks/multi-phase-plan.md)
- **着手前の点検**では、Codexの `pre-mortem` が、技術・運用・関係者の認識ずれから失敗の原因と予防策を洗い出します。[pre-mortemの定義](../codex/agents/pre-mortem.toml)
- **コミット**を依頼されたら、`x-commit` が対象ファイルとメッセージを提示し、承認を受けて作成します。ブランチ整理や文章レビューなど、使い続ける自作スキルも依頼内容から選べます。[自作スキル一覧](skills/README.md)

## CLI別の導入と管理

| CLI | 配布元 | 導入・設定 |
|---|---|---|
| Claude Code | 移植版 | dotfilesの設定にマーケットプレイスとプラグインが登録されています。手動で導入する場合は `claude plugin marketplace add michael-denyer/pstack-claude`、続いて `claude plugin install pstack@pstack-claude` を実行します。[プラグイン設定](settings.json) |
| Codex | 移植版 | `codex plugin marketplace add michael-denyer/pstack-claude`、続いて `codex plugin add pstack@pstack-claude` を実行します。hookの信頼状態はCodexの `/hooks` で確認できます。 |
| Cursor | 公式版 | プラグイン一覧で `pstack` を選びます。[公式版の配布元](https://github.com/cursor/plugins/tree/main/pstack) |

Claude Codeで各役割に割り当てるモデルとSessionStart hookの設定は、このリポジトリで管理します。`setup.sh` が設定ファイルを `~/.claude/pstack-models.md` にリンクします。[モデル設定](pstack-models.md) · [セットアップ](../setup.sh)

更新・削除に使えるコマンドは、それぞれ `claude plugin --help`、`codex plugin --help` で確認できます。Claude Codeの設定を恒久的に外す際は、プラグインの登録、モデル設定へのリンク、`CLAUDE.md` 末尾の読み込み指定も合わせて見直します。[移植版の配布元](https://github.com/michael-denyer/pstack-claude)
