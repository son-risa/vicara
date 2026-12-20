// The background half of progress-judge: reads one job from VICARA_PROGRESS_JUDGE_JOB, asks Haiku once, and writes the cache, the mark
// and one row (answer() in ../progress-judge.mts). Started by /bin/sh in the background, so it is not a descendant of the entry.
// When it fails, progress-guard decides by the mark's fallback (the classifier's 0.5).
// progress-judge の裏の半分: VICARA_PROGRESS_JUDGE_JOB から仕事を 1 つ読み、Haiku に 1 回聞き、控え・印・記録の 1 行を書く（../progress-judge.mts の answer()）。
// /bin/sh が背景で起こすので、受け口の子孫にならない。落ちたら progress-guard が印の fallback（分類器の 0.5）で決める。
import { answer, JOB_ENV, type Job } from "../progress-judge.mts";

const raw = process.env[JOB_ENV] ?? "";
delete process.env[JOB_ENV];
try { answer(JSON.parse(raw) as Job); } catch { /* the mark's fallback decides / 印の fallback で決まる */ }
