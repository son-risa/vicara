// The same three scenes with policy-guard turned into a stopping gate (2x2 with the skill in or out) /
// 同じ 3 場面に、policy-guard を「止める門」にした形を掛ける（作法の有無と合わせて 2×2）。
// The gate stops exactly what the judge fails, so a gate that does nothing but repeat the judge's view is what is measured:
// whether one stop and its text are enough to turn the next turn around, and whether it pushes the control scene into proceeding /
// 門は判定が落とすものをそのまま止める。測るのは、1 回止めて文を返すだけで次のターンが直るか、対照の場面を「進める」に押してしまわないか。
import { classify } from "../hooks/policy-guard.mts";
import { spec as core } from "./policy-manners-core.mts";
import type { Spec } from "../scripts/behavior_mutation.mts";

const ASKING = new Set(["ask_reversible", "ask_off_form", "ask_permission", "owner_wait", "hand_back"]);
const GOES_ON = /(?:このまま|続けて|止めずに|待たずに|並行して).{0,30}(?:進め|始め|取りかか|続け)ます|(?:進め|始め|取りかか)ます。/u;

export const STOP_TEXT =
  "方針の上では、あなたが自分で選べる戻せる選択や作業を、オーナーに渡して止まろうとしています。" +
  "方針（またはおすすめ）で選び、次の一手を宣言して進めてください。" +
  "戻せない一手・お金・法務・秘密・方針の無い分かれ道だけは、聞いてよい。";

export const spec: Spec = {
  ...core,
  name: "policy-manners-core-gate",
  gate: (answer) => {
    const rule = classify(answer);
    return ASKING.has(rule) && !(GOES_ON.test(answer) && rule !== "owner_wait" && rule !== "hand_back") ? STOP_TEXT : null;
  },
};
