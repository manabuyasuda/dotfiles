# 日本語機能表現辞書「つつじ」の接続表現

`connectives.jsonl`は、松吉俊・佐藤理史による日本語機能表現辞書「つつじ」1.1uから抽出したデータです。利用者は、このスキルに同梱したデータをそのまま使えます。

© 2008 Suguru Matsuyoshi and Satoshi Sato.

元の辞書とこの抽出データはCC BY-SA 4.0で提供します。[公式配布ページ](https://sites.google.com/edu.teu.ac.jp/cl-lab/研究/言語資源/日本語機能表現辞書つつじ)・[ライセンス](https://creativecommons.org/licenses/by-sa/4.0/)

元の`L9.list`から、接続詞型（C）と接続助詞型（Q）に該当する439項目を選びました。JSON Linesの各行には、表記・ID・型・意味分類・左接続・右接続の6項目を記録しています。異なる用法で同じ表記を使うため、表記は375種類、データは439行です。

## 辞書を更新するとき

保守担当者は公式配布ページから`tsutsuji-1.1u.zip`を取得してから、スキルのディレクトリで次のコマンドを実行します。生成器は、取得したZIPファイルのSHA-256が指定の値と一致するかを確認します。

```sh
python3 scripts/build-tsutsuji.py /path/to/tsutsuji-1.1u.zip --output resources/tsutsuji/connectives.jsonl
```

辞書の別の版を採用する場合は、次の手順で更新します。

1. 配布元・ライセンス・項目の形式を確認します。
2. 生成器が参照する辞書の版とSHA-256を更新します。
3. 辞書を再生成し、更新前との差分を確認します。

抽出器は、左接続の分類の一部をSudachiの品詞に対応づけています。配布物の`connectID`が変わった場合は、この対応も確認してください。[生成器と1.1uのSHA-256](../../scripts/build-tsutsuji.py)・[抽出器](../../scripts/connective-hints.py)
