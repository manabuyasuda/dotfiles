# Skills

Claude Codeから呼び出せるカスタムスキルの一覧です。

- [x-cleanup-merged-branches](./x-cleanup-merged-branches/SKILL.md) — マージ済みのブランチを整理します。
- [x-define-criteria](./x-define-criteria/SKILL.md) — 完了条件や目標、受け入れ条件を、判定が一意に決まる自然文で書き、合意した要件に照らして過不足を確認します。
- [x-illustrate-pr](./x-illustrate-pr/SKILL.md) — PRの変更点を実画面のスクリーンショットや図解で説明し、画像前後の本文と代替テキストを整えます。掲載の許可があればPRを更新して表示を確認し、なければプレビューを開いてユーザーに確認を依頼します。
- [x-review-test-cases](./x-review-test-cases/SKILL.md) — ユーザーの状況と目的を説明し、操作や結果の判断に必要な手がかりを既存のテストでどこまで検証できるか、どんな不具合を見逃すかをレビューします。
- [x-propose-decision](./x-propose-decision/SKILL.md) — 報告では結果を、提案や判断・承認の依頼では推奨案と決め手を先に伝えます。提案には効果とリスクを添えます。進捗だけの連絡は除きます。
- [x-japanese-writing-review](./x-japanese-writing-review/SKILL.md) — 読み手に届ける日本語の文章をレビューし、必要な修正を反映します。文書ファイルは編集担当と照合担当が2周で確認します。ユーザーやほかのスキル、サブエージェントから文章レビューを依頼されたときに起動します。
- [x-commit](./x-commit/SKILL.md) — Gitコミットを論理単位で分割し、人とAIにとって有用なメッセージを付けて作成します。プロジェクトの規約（commitlintなど）を遵守します。
- [x-rebasing-feature-branch](./x-rebasing-feature-branch/SKILL.md) — フィーチャーブランチをベースブランチ（main／master／developなど）にリベースし、リモートに反映するまでを1タスクとして実行します。
- [x-grill-me](./x-grill-me/SKILL.md) — 計画や設計を質問攻めで固めたい場合にユーザーが呼ぶ入口です。`x-grilling`を起動するだけのラッパーです。
- [x-grilling](./x-grilling/SKILL.md) — grillingのメカニクス本体です。プレーンテキストで1ラウンド最大3問を推奨回答付きで並列に提示し、意思決定ツリーのすべての分岐が解消するまで質問を繰り返します。
