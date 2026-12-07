/**
 * 学習記録の集計（保存データへの記録と、学習記録画面のための集計）。DOM・localStorage には依存しない。
 *
 * 記録：完了したセッション（トレーニング・パーフェクトチャレンジ・復習）とレッスンを、保存データ（draft）に加える。
 *   - セッションのID（processedIds）で、同じセッションを二度集計しない
 *   - 学年・カテゴリ・難易度・形式・学習内容・学習モードの複合キーのカウンターで持つ（複数の条件で絞り込める）
 *   - 問題文・正解などは保存しない。最近の問題は軽い要約（直近200問）、学習履歴は直近100件だけ残す
 * 集計：理解度の分析（正解率・得意／苦手・誤りの種類）は、トレーニングとパーフェクトチャレンジを対象にする。
 *   復習は別に集計し、学習量（解答数・プレイ時間）には含める。レッスンの確認問題はレッスンの記録として扱う。
 *
 * 正解率の定義
 *   初回正解率 ＝ 初回正解した問題数 ÷ 出題数 × 100（既存の初回正解の判定。ヒントを使っても初回正解のことがある）
 *   最終正解率 ＝ 自力で最後まで正解した問題数（「正解を見る」を使っていない）÷ 出題数 × 100
 *   パーフェクト対象の正解 ＝ 初回正解で、ヒントも「正解を見る」も使っていない問題
 */
import { LEARNING_PHASES, MASTERY, SAVE_LIMITS, learningContentOf } from '../config.js';
import { classifyError } from './error-groups.js';

export const ANALYSIS_MODES = Object.freeze(['training', 'perfect-challenge']);

/** 端末のローカル日付（YYYY-MM-DD）。記録した時点の日付を保存し、あとで変えない */
export function localDateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function rate(n, d) {
  return d > 0 ? Math.round((n / d) * 100) : null;
}

export function phaseOf(stepType) {
  return (LEARNING_PHASES.find((p) => p.steps.includes(stepType)) ?? LEARNING_PHASES[0]).id;
}

/** 問題の結果から、パーフェクト対象の正解か（初回正解・ヒントなし・正解を見ていない） */
export function isPerfectResult(result) {
  return Boolean(result?.isFirstTryCorrect) && !result.usedSolution && (result.hintCount ?? 0) === 0;
}

function bump(obj, key, fields) {
  const e = obj[key] ?? (obj[key] = {});
  for (const [f, v] of Object.entries(fields)) e[f] = (e[f] ?? 0) + (v ? Number(v) : 0);
  return e;
}

export function pushProcessed(draft, id) {
  draft.processedIds.push(id);
  if (draft.processedIds.length > SAVE_LIMITS.processedIds) draft.processedIds.splice(0, draft.processedIds.length - SAVE_LIMITS.processedIds);
}

function addStudyDay(draft, at, fields) {
  const day = localDateKey(at);
  if (!draft.studyDays.includes(day)) draft.studyDays.push(day);
  bump(draft.daily, day, fields);
  const days = Object.keys(draft.daily).sort();
  for (const d of days.slice(0, Math.max(0, days.length - SAVE_LIMITS.dailyDays))) delete draft.daily[d];
  return day;
}

function pushSession(draft, entry) {
  draft.recentSessions.unshift(entry);
  if (draft.recentSessions.length > SAVE_LIMITS.recentSessions) draft.recentSessions.length = SAVE_LIMITS.recentSessions;
}

/** 問題の結果を要約する（集計用） */
export function questionRecord(question, result, groupOf = (q) => q.categoryGroup) {
  return {
    categoryGroup: groupOf(question) ?? 'other',
    difficulty: question.difficulty,
    type: question.type,
    learningContent: learningContentOf(question),
    result,
  };
}

/** 開発者用（試し解き・レッスンプレビュー）の記録か */
export function isDeveloperRecord(r) {
  return Boolean(r) && (r.playMode === 'developer-preview' || r.isDeveloperMode === true || r.persistResults === false);
}

/**
 * 完了したセッションを記録する。すでに記録したセッションなら false（何も変えない）。
 * @param {object} draft 保存データ（変更してよい複製）
 * @param {object} s { sessionId, playMode, grade, settings, startedAt, completedAt, elapsedMs, questions: [questionRecord], notes, label }
 */
export function recordSession(draft, s) {
  // 開発者確認画面の試し解きは記録しない（成績・学習履歴・学習時間・連続記録のどれにも入れない）
  if (isDeveloperRecord(s)) return false;
  if (draft.processedIds.includes(s.sessionId)) return false;
  const mode = s.playMode;
  const grade = s.grade;
  let first = 0;
  let final = 0;
  for (const [index, q] of s.questions.entries()) {
    const r = q.result;
    if (!r) continue;
    const perfect = isPerfectResult(r);
    first += r.isFirstTryCorrect ? 1 : 0;
    final += r.isFinalCorrect ? 1 : 0;
    bump(draft.stats.cells, [grade, q.categoryGroup, q.difficulty, q.type, q.learningContent, mode].join('|'), {
      q: 1, first: r.isFirstTryCorrect, final: r.isFinalCorrect, hint: r.hintCount > 0, solution: r.usedSolution, perfect,
    });
    // ステップ別（同じ問題に「もとめる」が2回あれば、それぞれ数える）
    const groups = new Map();
    for (const st of r.stepResults ?? []) {
      bump(draft.stats.steps, [grade, phaseOf(st.type), st.target ?? '-', mode].join('|'), {
        n: 1, first: st.firstTryCorrect, final: st.finalCorrect, wrong: st.incorrectCount > 0, hint: st.hintCount > 0,
      });
      const counts = st.errorCounts && Object.keys(st.errorCounts).length ? st.errorCounts : Object.fromEntries((st.errors ?? []).map((e) => [e, 1]));
      for (const [type, n] of Object.entries(counts)) {
        const g = classifyError(type, st.type);
        if (g) groups.set(g, (groups.get(g) ?? 0) + n);
      }
      for (const soft of st.softErrors ?? []) {
        const g = classifyError(soft.type, st.type);
        if (g) groups.set(g, (groups.get(g) ?? 0) + 1);
      }
    }
    // 誤りの発生回数と、その誤りがあった問題数（1問で何回あっても問題数は1）
    for (const [g, n] of groups) bump(draft.stats.errors, [grade, g, mode].join('|'), { occurrences: n, questions: 1 });
    draft.recentQuestions.push({
      sessionId: s.sessionId,
      questionIndex: index,
      grade,
      categoryGroup: q.categoryGroup,
      difficulty: q.difficulty,
      type: q.type,
      learningContent: q.learningContent,
      playMode: mode,
      first: Boolean(r.isFirstTryCorrect),
      final: Boolean(r.isFinalCorrect),
      hint: r.hintCount > 0,
      date: localDateKey(s.completedAt),
    });
  }
  if (draft.recentQuestions.length > SAVE_LIMITS.recentQuestions) draft.recentQuestions.splice(0, draft.recentQuestions.length - SAVE_LIMITS.recentQuestions);
  const count = s.questions.length;
  bump(draft.stats.totals, `${grade}|${mode}`, {
    sessions: 1, questions: count, first, final, elapsedMs: Math.max(0, Math.round(s.elapsedMs ?? 0)),
  });
  const scored = ANALYSIS_MODES.includes(mode);
  addStudyDay(draft, s.completedAt, {
    sessions: 1, questions: count, scored: scored ? count : 0, first: scored ? first : 0, elapsedMs: Math.max(0, Math.round(s.elapsedMs ?? 0)),
  });
  pushSession(draft, {
    id: s.sessionId,
    playMode: mode,
    at: new Date(s.completedAt).toISOString(),
    grade,
    learningContent: s.settings?.learningContent ?? null,
    format: s.settings?.mode ?? null,
    difficulty: s.settings?.difficulty ?? null,
    questionCount: count,
    firstTryCount: first,
    finalCorrectCount: final,
    elapsedMs: Math.max(0, Math.round(s.elapsedMs ?? 0)),
    label: s.label ?? null,
    notes: s.notes ?? [],
  });
  pushProcessed(draft, s.sessionId);
  return true;
}

/**
 * レッスンを最後まで受講したことを記録する（途中でやめたときは記録しない）。
 * クリア済みのレッスンは、再受講で「正解を見る」を使ってもクリアのまま。受講回数とクリア回数は別々に数える。
 */
export function recordLesson(draft, l) {
  // 開発者確認画面のレッスンプレビューは、受講・クリアの記録に入れない
  if (isDeveloperRecord(l) || l.recordLessonProgress === false) return false;
  if (draft.processedIds.includes(l.sessionId)) return false;
  const at = new Date(l.completedAt).toISOString();
  const p = draft.lessonProgress[l.lessonId] ?? {
    status: 'not-started', completedCount: 0, clearedCount: 0, lastResult: null, firstCompletedAt: null, firstClearedAt: null, lastCompletedAt: null,
  };
  p.completedCount += 1;
  p.firstCompletedAt = p.firstCompletedAt ?? at;
  p.lastCompletedAt = at;
  if (l.cleared) {
    p.clearedCount += 1;
    p.status = 'cleared';
    p.firstClearedAt = p.firstClearedAt ?? at;
  } else if (p.status !== 'cleared') {
    p.status = 'completed';
  }
  p.lastResult = l.cleared ? 'cleared' : 'completed';
  draft.lessonProgress[l.lessonId] = p;
  addStudyDay(draft, l.completedAt, {
    sessions: 1, questions: 0, scored: 0, first: 0, elapsedMs: Math.max(0, Math.round(l.elapsedMs ?? 0)),
  });
  pushSession(draft, {
    id: l.sessionId,
    playMode: 'lesson',
    at,
    grade: l.grade,
    lessonId: l.lessonId,
    label: l.label,
    questionCount: l.practiceTotal ?? 0,
    firstTryCount: l.practiceSolved ?? 0,
    elapsedMs: Math.max(0, Math.round(l.elapsedMs ?? 0)),
    notes: [l.cleared ? 'レッスンクリア' : '学習済み'],
  });
  pushProcessed(draft, l.sessionId);
  return true;
}

// ---------------------------------------------------------------- 集計（学習記録画面）
/** 複合キーのカウンターを、条件に合うものだけ合計する */
export function sumCells(stats, f = {}) {
  const out = {
    q: 0, first: 0, final: 0, hint: 0, solution: 0, perfect: 0,
  };
  for (const [key, v] of Object.entries(stats.cells ?? {})) {
    const [grade, group, difficulty, type, content, mode] = key.split('|');
    if (f.grade && f.grade !== 'all' && grade !== f.grade) continue;
    if (f.group && group !== f.group) continue;
    if (f.difficulty && f.difficulty !== 'all' && Number(difficulty) !== Number(f.difficulty)) continue;
    if (f.type && f.type !== 'all' && type !== f.type) continue;
    if (f.content && f.content !== 'all' && content !== f.content) continue;
    if (f.modes && !f.modes.includes(mode)) continue;
    for (const k of Object.keys(out)) out[k] += v[k] ?? 0;
  }
  return out;
}

export function masteryOf(q, firstRate) {
  if (q === 0) return { id: 'none', label: '未学習' };
  if (q < MASTERY.minQuestions) return { id: 'learning', label: '学習中' };
  return MASTERY.levels.find((l) => firstRate >= l.minRate) ?? MASTERY.levels.at(-1);
}

/** カテゴリ別（categories.json の定義の順。学年で出題しないカテゴリは除く） */
export function categoryRows(data, groupDefs, f = {}) {
  return groupDefs
    .filter((g) => !f.grade || f.grade === 'all' || (g.grades ?? []).includes(f.grade))
    .map((g) => {
      const s = sumCells(data.stats, { ...f, group: g.id, modes: f.modes ?? ANALYSIS_MODES });
      const firstRate = rate(s.first, s.q);
      return {
        id: g.id, label: g.label, icon: g.icon, ...s, firstRate, finalRate: rate(s.final, s.q), mastery: masteryOf(s.q, firstRate ?? 0),
      };
    });
}

export function difficultyRows(data, f = {}) {
  return [1, 2, 3].map((d) => {
    const s = sumCells(data.stats, { ...f, difficulty: d, modes: f.modes ?? ANALYSIS_MODES });
    return { difficulty: d, ...s, firstRate: rate(s.first, s.q), finalRate: rate(s.final, s.q) };
  });
}

/** 学習ステップ別（つくる・さがす・かぞえる・もとめる）。もとめるは、確率・反対の場合の確率・1から引くを分けても見られる */
export function stepRows(data, f = {}) {
  const modes = f.modes ?? ANALYSIS_MODES;
  const rows = new Map(LEARNING_PHASES.map((p) => [p.id, {
    id: p.id, label: p.label, n: 0, first: 0, final: 0, wrong: 0, hint: 0, targets: {},
  }]));
  for (const [key, v] of Object.entries(data.stats.steps ?? {})) {
    const [grade, phase, target, mode] = key.split('|');
    if (f.grade && f.grade !== 'all' && grade !== f.grade) continue;
    if (!modes.includes(mode) || !rows.has(phase)) continue;
    const r = rows.get(phase);
    for (const k of ['n', 'first', 'final', 'wrong', 'hint']) r[k] += v[k] ?? 0;
    const t = r.targets[target] ?? (r.targets[target] = { n: 0, first: 0 });
    t.n += v.n ?? 0;
    t.first += v.first ?? 0;
  }
  return [...rows.values()]
    .filter((r) => !(f.grade === 'elementary6' && r.id === 'solve'))
    .map((r) => ({ ...r, firstRate: rate(r.first, r.n), finalRate: rate(r.final, r.n) }));
}

/** 誤りの種類別（問題数の多い順）。soft（約分不足）は別に返す */
export function errorRows(data, f = {}) {
  const modes = f.modes ?? ANALYSIS_MODES;
  const map = new Map();
  for (const [key, v] of Object.entries(data.stats.errors ?? {})) {
    const [grade, group, mode] = key.split('|');
    if (f.grade && f.grade !== 'all' && grade !== f.grade) continue;
    if (!modes.includes(mode)) continue;
    const e = map.get(group) ?? { group, occurrences: 0, questions: 0 };
    e.occurrences += v.occurrences ?? 0;
    e.questions += v.questions ?? 0;
    map.set(group, e);
  }
  return [...map.values()].sort((a, b) => b.questions - a.questions || b.occurrences - a.occurrences);
}

/** まとめ：学習量と正解率 */
export function overview(data, grade = 'all') {
  const totals = { sessions: 0, questions: 0, elapsedMs: 0 };
  for (const [key, v] of Object.entries(data.stats.totals ?? {})) {
    const [g] = key.split('|');
    if (grade !== 'all' && g !== grade) continue;
    totals.sessions += v.sessions ?? 0;
    totals.questions += v.questions ?? 0;
    totals.elapsedMs += v.elapsedMs ?? 0;
  }
  const scored = sumCells(data.stats, { grade, modes: ANALYSIS_MODES });
  const records = Object.entries(data.challengeRecords ?? {}).filter(([k]) => grade === 'all' || k.startsWith(`${grade}:`));
  return {
    studyDays: studyDayCount(data),
    ...totals,
    scoredQuestions: scored.q,
    firstRate: rate(scored.first, scored.q),
    finalRate: rate(scored.final, scored.q),
    perfectCount: records.reduce((s, [, r]) => s + r.perfectCount, 0),
  };
}

/** 学習した日の合計（日付の一覧 ＋ 引継ぎで日付を省いた日の数） */
export function studyDayCount(data) {
  return (data?.studyDays?.length ?? 0) + (Number.isInteger(data?.pastStudyDays) && data.pastStudyDays > 0 ? data.pastStudyDays : 0);
}

/** 直近の日数（今日を含む）の学習状況。days 日分の日ごとの値も返す（グラフ用） */
export function recentDays(data, days, today = new Date()) {
  const list = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const key = localDateKey(d);
    const v = data.daily[key] ?? {};
    list.push({
      date: key, sessions: v.sessions ?? 0, questions: v.questions ?? 0, scored: v.scored ?? 0, first: v.first ?? 0,
    });
  }
  const sum = (k) => list.reduce((s, x) => s + x[k], 0);
  return {
    days: list,
    studyDays: list.filter((x) => x.sessions > 0).length,
    questions: sum('questions'),
    sessions: sum('sessions'),
    firstRate: rate(sum('first'), sum('scored')),
  };
}

/** 最近の成長：最近の n 問と、その前の n 問の初回正解率（どちらも n 問ないときは null） */
export function recentGrowth(data, grade = 'all', n = MASTERY.growthWindow) {
  const list = data.recentQuestions.filter((r) => ANALYSIS_MODES.includes(r.playMode) && (grade === 'all' || r.grade === grade));
  if (list.length < n * 2) return null;
  const recent = list.slice(-n);
  const before = list.slice(-n * 2, -n);
  const r1 = rate(recent.filter((x) => x.first).length, n);
  const r0 = rate(before.filter((x) => x.first).length, n);
  return { n, recentRate: r1, previousRate: r0, diff: r1 - r0 };
}
