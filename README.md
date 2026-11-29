# shakai-marubatsu

社会（地理・歴史）の○×クイズです。文章を1文ずつ読んで、正しければ○、まちがいがあれば×を選びます。

## 問題の差し替え

`questions.json` を書きかえると問題が変わります。1問の形は次のとおりです。

```json
{ "category": "地理", "text": "問題文", "answer": true, "explanation": "解説" }
```

- `answer`：○なら `true`、×なら `false`
- `category`：スタート画面の「出題範囲」ボタンになります（2種類以上あるときだけ表示）
- `explanation`：答えたあとに出る解説（省略できます）
