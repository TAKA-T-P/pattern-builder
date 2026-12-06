/**
 * 第7-C段階（Ver. 0.8.2）：確率実験室のテーマ実験。
 * - テーマの定義（18テーマ・4チャプター）と検証（理論値は既存の標本空間・条件判定から求めて期待値と比べる）
 * - テーマの進行（予想は任意・発見へ進む条件・複数の条件・理解確認クイズ・自由実験への設定データ・破棄）
 * - THEME 02 の追加集計（表が3回続いた直後の結果）
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { THEMES, THEME_CHAPTERS, getTheme, nextTheme, themeCode, recommendedText } from '../js/lab/themes/theme-data.js';
import { validateThemes, themeTheory } from '../js/lab/themes/theme-validator.js';
import { ThemeSession, resultComment } from '../js/lab/themes/theme-session.js';
import { createStreakObserver } from '../js/lab/themes/streak-observer.js';
import { createLabSession } from '../js/lab/lab-session.js';
import { getExperiment } from '../js/lab/lab-registry.js';
import { normalizeLabPreset } from '../js/lab/lab-preset.js';
import { createRng } from '../js/utils/random.js';

const lessonIds = JSON.parse(fs.readFileSync(new URL('../data/lessons.json', import.meta.url), 'utf8')).lessons.map((l) => l.id);
const seeded = (base = 1) => {
  let n = 0;
  return () => { n += 1; const seed = base * 1000 + n; return { seed, rng: createRng(seed) }; };
};
const session = (id, base) => new ThemeSession(getTheme(id), { rngFactory: seeded(base) });
const coin = getExperiment('lab-coin');

// ---------------------------------------------------------------- 定義と検証
test('テーマは18個・4チャプター。番号は1〜18、IDは重複しない。すべてのチャプターにテーマがある', () => {
  assert.equal(THEMES.length, 18);
  assert.equal(THEME_CHAPTERS.length, 4);
  assert.deepEqual(THEMES.map((t) => t.number), Array.from({ length: 18 }, (_, i) => i + 1));
  assert.equal(new Set(THEMES.map((t) => t.id)).size, 18);
  for (const c of THEME_CHAPTERS) assert.ok(THEMES.some((t) => t.chapterId === c.id), c.id);
  assert.equal(themeCode(getTheme('theme-06')), 'THEME 06');
  assert.equal(nextTheme('theme-01').id, 'theme-02');
  assert.equal(nextTheme('theme-18'), null);
  assert.equal(getTheme('theme-99'), null);
});

test('全テーマの検証：問題なし（関連レッスンも存在する）。理論値の確認は1テーマ1件以上', () => {
  const r = validateThemes({ lessonIds });
  assert.deepEqual(r.errors, []);
  assert.equal(r.checked, 18);
  assert.ok(r.theoryChecks >= 18, `理論値の確認 ${r.theoryChecks}件`);
});

test('すべての実験の設定は既存の設定データ（normalizeLabPreset）として正しい', () => {
  for (const t of THEMES) {
    for (const d of t.experiments) {
      const { preset, errors } = normalizeLabPreset(d.preset);
      assert.ok(preset, `${t.id}：${errors.join(' / ')}`);
      assert.ok(d.minimumTrials >= 1 && d.recommended.length >= 1, t.id);
    }
  }
});

test('理論値は既存の計算から求める（代表的な値）', () => {
  const frac = (id, targetId, step = 0, side) => {
    const p = themeTheory(getTheme(id).experiments[step], targetId, side);
    return `${p.numerator}/${p.denominator}`;
  };
  assert.equal(frac('theme-01', 'heads'), '1/2');
  assert.equal(frac('theme-06', 'sum-eq:7'), '1/6');
  assert.equal(frac('theme-07', 'sum-eq:6'), '5/36');
  assert.equal(frac('theme-08', 'sum-eq:10'), '1/8');
  assert.equal(frac('theme-16', 'heads-gte1'), '15/16');
  assert.equal(frac('theme-13', 'all-diff', 0, 1), '2/9');
  assert.equal(frac('theme-17', 'some-six'), '91/216');
  assert.equal(frac('theme-10', 'both:red', 0, 0), '9/25');
  assert.equal(frac('theme-10', 'both:red', 0, 1), '3/10');
});

test('関連レッスンは指示書の対応表どおり', () => {
  const map = Object.fromEntries(THEMES.map((t) => [t.number, t.relatedLessonIds[0]]));
  const expected = {
    1: 'lesson-07', 2: 'lesson-07', 3: 'lesson-07', 4: 'lesson-08', 5: 'lesson-08', 6: 'lesson-08', 7: 'lesson-08', 8: 'lesson-08',
    9: 'lesson-09', 10: 'lesson-10', 11: 'lesson-05', 12: 'lesson-08', 13: 'lesson-08', 14: 'lesson-09', 15: 'lesson-11', 16: 'lesson-12', 17: 'lesson-12', 18: 'lesson-09',
  };
  assert.deepEqual(map, expected);
});

test('検証は誤った定義を見つける（期待値の誤り・正解が2つ・存在しないレッスン・重複ID・範囲外の条件）', () => {
  const base = getTheme('theme-06');
  const bad = [
    { ...base, checks: [{ ...base.checks[0], expect: '1/7' }] },
    { ...base, id: 'theme-x1', number: 91, quiz: [{ ...base.quiz[0], options: base.quiz[0].options.map((o) => ({ ...o, id: base.quiz[0].answer })) }] },
    { ...base, id: 'theme-x2', number: 92, relatedLessonIds: ['lesson-99'] },
    { ...base, id: 'theme-x3', number: 93, experiments: [{ ...base.experiments[0], preset: { ...base.experiments[0].preset, config: { diceCount: 9 } } }] },
    { ...base },
  ];
  const r = validateThemes({ themes: bad, chapters: THEME_CHAPTERS.filter((c) => c.id === base.chapterId), lessonIds });
  const msg = r.errors.map((e) => `${e.themeId} ${e.message}`).join('\n');
  assert.match(msg, /theme-06 理論値が期待値と一致しない/);
  assert.match(msg, /theme-x1 .*正解が1つに決まらない|theme-x1 .*選択肢のIDが重複/);
  assert.match(msg, /theme-x2 存在しないレッスン：lesson-99/);
  assert.match(msg, /theme-x3 実験1の/);
  assert.match(msg, /テーマIDが重複/);
});

test('おすすめの実験回数の文', () => {
  assert.match(recommendedText([10, 100, 1000]), /1,110回|1110回/);
  assert.match(recommendedText([10, 100], true), /両方/);
});

// ---------------------------------------------------------------- 進行
test('予想は任意：予想せずに実験できる。予想して実験すると、実験画面の予想（最も出やすい結果）にも当てはめる', () => {
  const a = session('theme-06');
  assert.equal(a.phase, 'intro');
  assert.ok(a.startExperiment(false));
  assert.equal(a.phase, 'experiment');
  assert.equal(a.predicted, false);
  assert.equal(a.prediction, null);
  assert.deepEqual(a.steps[0].session.predictions.mode, {});

  const b = session('theme-06');
  const opt = b.theme.prediction.options.find((o) => o.mode !== undefined);
  assert.ok(b.setPrediction(opt.id));
  assert.equal(b.setPrediction('no-such-option'), false);
  b.startExperiment(true);
  assert.equal(b.predicted, true);
  assert.equal(b.setPrediction(null), false, '実験を始めたら予想は変えない');
  const pred = b.steps[0].session.predictions.mode;
  assert.ok(Object.values(pred).includes(opt.mode), JSON.stringify(pred));
  // 「予想して実験する」でも、予想を選んでいなければ予想なし
  const c = session('theme-06');
  c.startExperiment(true);
  assert.equal(c.predicted, false);
});

test('発見の画面へは1回以上実験してから（理論値に近いかは条件にしない）。発見→実験へ戻れる', () => {
  const t = session('theme-01');
  assert.equal(t.goDiscovery(), false, '疑問・予想の画面から直接は進めない');
  t.startExperiment(false);
  assert.equal(t.canDiscover, false);
  assert.equal(t.goDiscovery(), false);
  t.steps[0].session.run(1);
  assert.equal(t.canDiscover, true);
  assert.ok(t.goDiscovery());
  assert.equal(t.phase, 'discovery');
  assert.ok(t.backToExperiment());
  assert.equal(t.phase, 'experiment');
  t.steps[0].session.run(9);
  assert.equal(t.totalTrials, 10);
  assert.ok(t.goDiscovery());
  assert.ok(t.complete());
  assert.equal(t.phase, 'complete');
});

test('複数の条件（THEME 11・15）：すべての条件を1回以上実験するまで発見へ進めない。条件ごとに別のセッション', () => {
  for (const id of ['theme-11', 'theme-15']) {
    const t = session(id);
    assert.ok(t.steps.length >= 2, id);
    t.startExperiment(false);
    t.steps[0].session.run(5);
    assert.equal(t.canDiscover, false, id);
    assert.equal(t.missingSteps.length, t.steps.length - 1);
    assert.ok(t.selectStep(1));
    assert.equal(t.activeStep, 1);
    t.steps[1].session.run(3);
    assert.equal(t.trialsOf(0), 5);
    assert.equal(t.trialsOf(1), 3);
    assert.equal(t.totalTrials, 8);
    assert.ok(t.canDiscover, id);
    assert.equal(t.selectStep(9), false);
  }
});

test('比較実験（THEME 10・13）：既存の比較実験を使い、予想は比較の予想に当てはめる', () => {
  for (const id of ['theme-10', 'theme-13']) {
    const t = session(id);
    assert.equal(t.steps[0].kind, 'comparison');
    const opt = t.theme.prediction.options.find((o) => o.higher !== undefined);
    t.setPrediction(opt.id);
    t.startExperiment(true);
    assert.equal(t.steps[0].comparison.predictions.higher, opt.higher);
    t.steps[0].comparison.run(10);
    assert.equal(t.trialsOf(0), 10);
    t.goDiscovery();
    const rows = t.observationRows();
    assert.ok(rows.length >= 2 && rows.some((r) => r.side === 0) && rows.some((r) => r.side === 1));
    assert.ok(rows.every((r) => r.trials === 10 && r.where), JSON.stringify(rows.map((r) => r.where)));
  }
});

test('観察のポイントは累計の実験回数に合わせて変わる', () => {
  const t = session('theme-01');
  t.startExperiment(false);
  const guides = t.theme.experiments[0].guides;
  assert.equal(t.guideFor(), guides[0].text);
  const last = guides[guides.length - 1];
  t.steps[0].session.run(last.at);
  assert.equal(t.guideFor(), last.text);
});

test('理解確認クイズ：何度でも答え直せる。解説を見ることもできる。発見の画面だけ', () => {
  const t = session('theme-03');
  const q = t.theme.quiz[0];
  const wrong = q.options.find((o) => o.id !== q.answer).id;
  assert.equal(t.answerQuiz(0, q.answer), null, '発見の画面の前は答えられない');
  t.startExperiment(false);
  t.steps[0].session.run(20);
  t.goDiscovery();
  assert.deepEqual(t.answerQuiz(0, wrong), { correct: false });
  assert.deepEqual(t.answerQuiz(0, q.answer), { correct: true });
  assert.equal(t.quiz[0].attempts, 2);
  assert.equal(t.answerQuiz(0, 'zzz'), null);
  assert.ok(t.revealQuiz(0));
  assert.equal(t.quiz[0].revealed, true);
});

test('実験結果に合わせたコメント（差で言い方を変える）', () => {
  const p = { value: 0.5 };
  assert.match(resultComment(null, p, 0), /まだ実験/);
  assert.match(resultComment(0.51, p, 100), /近かった/);
  assert.match(resultComment(0.55, p, 100), /差は5\.0ポイント/);
  assert.match(resultComment(0.7, p, 100), /ばらつき.*実験回数を増やして/);
  assert.doesNotMatch(resultComment(0.7, p, 1000), /実験回数を増やして/);
  assert.match(resultComment(0, { value: 0 }, 50), /一度も出なかった/);
  assert.match(resultComment(1, { value: 1 }, 50), /すべてで/);
});

test('リセットしても、テーマの予想を実験画面の予想にもう一度当てはめる', () => {
  const t = session('theme-06');
  const opt = t.theme.prediction.options.find((o) => o.mode !== undefined);
  t.setPrediction(opt.id);
  t.startExperiment(true);
  const s = t.steps[0].session;
  s.run(10);
  s.reset();
  assert.equal(s.totalTrials, 0);
  assert.ok(Object.values(s.predictions.mode).includes(opt.mode));
});

test('自由実験の設定データ：同じ条件・観察で、度数や履歴は渡さない', () => {
  const t = session('theme-08');
  t.startExperiment(false);
  t.steps[0].session.run(30);
  const p = t.freePreset(0);
  assert.equal(p.labId, 'lab-dice');
  assert.equal(p.config.diceCount, 3);
  assert.ok(!('counts' in p) && !('history' in p));
  assert.ok(normalizeLabPreset(p).preset, '自由実験の設定データとして正しい');
  const cmp = session('theme-10').freePreset(0);
  assert.equal(cmp.mode, 'comparison');
});

test('破棄：すべてのセッションを止める', () => {
  const t = session('theme-11');
  t.startExperiment(false);
  t.dispose();
  assert.equal(t.phase, 'disposed');
  assert.ok(t.steps.every((s) => s.session.status === 'disposed'));
});

test('全テーマを最後まで進められる（1,000回ずつ。理論値・相対度数が範囲内）', () => {
  for (const theme of THEMES) {
    const t = new ThemeSession(theme, { rngFactory: seeded(7) });
    t.startExperiment(false);
    for (const s of t.steps) (s.kind === 'comparison' ? s.comparison : s.session).run(1000);
    assert.ok(t.goDiscovery(), theme.id);
    for (const r of t.observationRows()) {
      assert.ok(r.relative >= 0 && r.relative <= 1, `${theme.id} ${r.label}`);
      assert.ok(r.theory.value >= 0 && r.theory.value <= 1);
      assert.ok(r.comment.length > 0);
    }
    assert.ok(t.complete());
    t.dispose();
  }
});

test('テーマ実験は何も保存しない（モジュールに localStorage への書き込みがない）', () => {
  for (const f of ['theme-data.js', 'theme-session.js', 'theme-validator.js', 'streak-observer.js']) {
    const src = fs.readFileSync(new URL(`../js/lab/themes/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /localStorage|sessionStorage|indexedDB/, f);
  }
  const ui = fs.readFileSync(new URL('../js/ui/lab-theme-screen.js', import.meta.url), 'utf8');
  assert.doesNotMatch(ui, /localStorage|store\.save|recordSession/);
});

// ---------------------------------------------------------------- THEME 02：表が3回続いた直後の結果
test('THEME 02：表・表・表・表・裏 → 直前3回が表の試行は2回（表1回・裏1回）', () => {
  const ob = createStreakObserver({ value: 'H', length: 3 });
  for (const v of ['H', 'H', 'H', 'H', 'T']) ob.onOutcome([v]);
  assert.deepEqual(ob.stats(), {
    eligible: 2, same: 1, other: 1, sameRatio: 0.5, otherRatio: 0.5, currentRun: 0,
  });
  // 該当する試行が0回なら割合は null（画面では「―」）
  const empty = createStreakObserver({ value: 'H', length: 3 });
  for (const v of ['H', 'H', 'T', 'H']) empty.onOutcome([v]);
  assert.equal(empty.stats().eligible, 0);
  assert.equal(empty.stats().sameRatio, null);
});

test('THEME 02：実験ボタンの押下をまたいでも続けて数える。リセットで0に戻す', () => {
  const s = createLabSession(coin, { config: { coinCount: 1 }, rng: createRng(1) });
  const ob = createStreakObserver({ value: 'H', length: 3 });
  s.addObserver(ob);
  s.injectOutcomes([['H'], ['H']]);
  s.injectOutcomes([['H']]);
  s.injectOutcomes([['H'], ['T']]);
  assert.equal(ob.stats().eligible, 2);
  s.reset();
  assert.deepEqual([ob.eligible, ob.same, ob.other, ob.run], [0, 0, 0, 0]);
});

test('THEME 02：数えても実験結果は変わらない（同じシードなら観察の有無で同じ度数）', () => {
  const a = createLabSession(coin, { config: { coinCount: 1 }, rng: createRng(42) });
  const b = createLabSession(coin, { config: { coinCount: 1 }, rng: createRng(42) });
  const ob = createStreakObserver({ value: 'H', length: 3 });
  b.addObserver(ob);
  a.run(500);
  b.run(500);
  assert.deepEqual(a.counts, b.counts);
  assert.ok(ob.eligible > 0);
  // 数え方を、記録した順序から数え直した結果と比べる
  const seq = [];
  const c = createLabSession(coin, { config: { coinCount: 1 }, rng: createRng(42) });
  c.addObserver({ onOutcome: (v) => seq.push(v[0]) });
  c.run(500);
  let eligible = 0;
  let same = 0;
  for (let i = 3; i < seq.length; i += 1) {
    if (seq[i - 1] === 'H' && seq[i - 2] === 'H' && seq[i - 3] === 'H') {
      eligible += 1;
      if (seq[i] === 'H') same += 1;
    }
  }
  assert.deepEqual([ob.eligible, ob.same], [eligible, same]);
});

test('THEME 02：統計的な確認（10万回。表が3回続いた直後に表が出る割合はおよそ1/2）', () => {
  const t = session('theme-02', 3);
  t.startExperiment(false);
  t.steps[0].session.run(100000);
  const st = t.streakStats();
  // 該当する試行はおよそ 100000/8 = 12,500回
  assert.ok(st.eligible > 11500 && st.eligible < 13500, `該当 ${st.eligible}`);
  assert.equal(st.same + st.other, st.eligible);
  assert.ok(Math.abs(st.sameRatio - 0.5) < 0.03, `表の割合 ${st.sameRatio}`);
  t.steps[0].session.reset();
  assert.equal(t.streakStats().eligible, 0);
});

test('THEME 02 以外には追加集計がない', () => {
  assert.equal(session('theme-01').streakStats(), null);
});
