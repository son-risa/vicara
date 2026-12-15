# 収集の欠陥の記録

## stall で止まっても `measurement_status=OK` になる

```javascript
// steps/persist.js:103
measurement_status: (warmup && warmup.ok === false) ? 'UNVERIFIED_WARMUP'
                  : (!sorted ? 'UNVERIFIED_SORT' : 'OK'),
```

**warmup と並べ替えしか見ていない。** `stall_count` も取得率も判定に入っていない。

```
実測   2,570/4,023 = 64% / stall=12  →  **OK**
```

### これは「判定が自分を確定させる」の4件目

`stall_count` と `scroll_rounds` は**同じ meta に記録されている**。
判定に使われていないだけ。**材料は在るのに使っていない。**

## 直し方（案。未実施）

```
persist.js の measurement_status に条件を足す
  stall_count が上限に達した      → CAPPED（配信が枯れた）
  reviews_collected < declared*0.98 → CAPPED
```
