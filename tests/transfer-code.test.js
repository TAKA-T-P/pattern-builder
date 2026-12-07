/**
 * 第5段階：引継ぎコード（指示書 31-6）と、保存データ・コードの大きさの計測（指示書 25-7・28-2）。
 * 計測結果は PB_SIZE_REPORT=1 を付けて実行すると表示する。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TransferCodeError, compactSaveData, crc32, decodeTransferCode, encodeTransferCode, fromBase64Url, normalizeCode, toBase64Url,
} from '../js/storage/transfer-code.js';
import { createDefaultSaveData, summarizeSaveData, validateSaveData } from '../js/storage/save-schema.js';
import {
  overview, recentDays, recentGrowth, recordLesson, recordSession,
} from '../js/records/statistics.js';
import { newAttempt, recordChallengeResult, recordChallengeStart, titlesFor } from '../js/challenge/challenge.js';
import { STEP_TYPES } from '../js/config.js';
import { loadCategories, loadJson } from './helpers.js';

const titles = titlesFor(loadJson('data/challenge-titles.json'));
const groups = loadCategories().groups.map((g) => g.id);
const lessonIds = loadJson('data/lessons.json').lessons.map((l) => l.id);

/** n 問を解いた記録（5問ずつのセッション。いろいろなカテゴリ・難易度・誤り） */
function simulate(n, { lessons = false, titlesAll = false } = {}) {
  const d = createDefaultSaveData(new Date(2026, 0, 1));
  let k = 0;
  for (let s = 0; k < n; s += 1) {
    const qs = [];
    for (let i = 0; i < 5 && k < n; i += 1, k += 1) {
      const first = k % 4 !== 0;
      qs.push({
        categoryGroup: groups[k % groups.length],
        difficulty: (k % 3) + 1,
        type: k % 2 ? 'tree' : 'table',
        learningContent: k % 5 ? 'counting' : 'probability',
        result: {
          isFirstTryCorrect: first, isFinalCorrect: k % 9 !== 0, usedSolution: k % 9 === 0, hintCount: k % 7 === 0 ? 1 : 0,
          stepResults: [{
            type: STEP_TYPES.BUILD_TREE, target: null, firstTryCorrect: first, finalCorrect: true, incorrectCount: first ? 0 : 1, hintCount: 0,
            errorCounts: first ? {} : { 'missing-outcome': 1 }, softErrors: k % 11 === 0 ? [{ type: 'not-reduced' }] : [],
          }],
        },
      });
    }
    recordSession(d, {
      sessionId: `s-${s}`, playMode: s % 4 === 0 ? 'perfect-challenge' : 'training', grade: s % 2 ? 'junior2' : 'elementary6',
      settings: { mode: 'mix', difficulty: 1, learningContent: 'counting' }, completedAt: new Date(2026, 0, 1 + Math.floor(s / 3)),
      elapsedMs: 120000, questions: qs, label: 'ミックス', notes: s % 10 === 0 ? ['PERFECT!'] : [],
    });
  }
  if (lessons) {
    lessonIds.forEach((id, i) => recordLesson(d, {
      sessionId: `l-${i}`, lessonId: id, grade: 'junior2', label: `LESSON ${id}`, cleared: true, completedAt: new Date(2026, 0, 2), elapsedMs: 300000,
    }));
  }
  if (titlesAll) {
    const courses = loadJson('data/challenge-courses.json').courses;
    for (const grade of ['elementary6', 'junior2']) {
      for (const c of courses.filter((x) => x.grades.includes(grade))) {
        for (const diff of [1, 2, 3]) {
          const key = `${grade}:${c.id}`;
          for (let i = 0; i < 10; i += 1) {
            const a = newAttempt(key);
            recordChallengeStart(d, a);
            recordChallengeResult(d, {
              attemptId: a.attemptId, challengeKey: key, perfect: true, difficulty: diff, completedAt: new Date(),
            }, titles);
          }
        }
      }
    }
  }
  return d;
}

const opts = { validateOptions: { titleIds: titles.map((t) => t.id), lessonIds } };

/** 画面に出る値（学習記録・確認画面・最近の成長・直近30日） */
function shown(d, today) {
  return {
    summary: summarizeSaveData(d),
    stats: d.stats,
    overview: ['all', 'elementary6', 'junior2'].map((g) => overview(d, g)),
    growth: ['all', 'elementary6', 'junior2'].map((g) => recentGrowth(d, g)),
    week: recentDays(d, 7, today),
    month: recentDays(d, 30, today),
    challenge: Object.fromEntries(Object.entries(d.challengeRecords).map(([k, r]) => [k, { ...r, lastPlayedAt: null, lastPerfectAt: null }])),
    lessons: Object.fromEntries(Object.entries(d.lessonProgress).map(([k, p]) => [k, [p.status, p.completedCount, p.clearedCount]])),
    settings: d.settings,
  };
}

test('PB2：画面に出る記録はそのまま復元し、日時・学習履歴・内部IDなどは入れない（圧縮・圧縮なし）', async () => {
  const d = simulate(1200, { lessons: true, titlesAll: true });
  const today = new Date(2026, 0, 1 + Math.floor(240 / 3));
  for (const compress of [true, false]) {
    const { code, compressed } = await encodeTransferCode(d, { compress });
    assert.equal(compressed, compress);
    assert.match(code, compress ? /^PB2\.z\./ : /^PB2\.n\./);
    const json = compress ? null : new TextDecoder().decode(fromBase64Url(code.split('.')[2]));
    if (json) {
      assert.ok(!/\d{4}-\d{2}-\d{2}T/.test(json.replace(d.updatedAt, '')), '最終更新のほかに日時が入っていない');
      assert.ok(!json.includes('"s-1"'), 'セッションIDが入っていない');
    }
    const back = await decodeTransferCode(code, { ...opts, now: today });
    assert.deepEqual(shown(back, today), shown(d, today));
    assert.deepEqual(back.recentSessions, [], '学習履歴は引き継がない');
    assert.deepEqual(back.processedIds, []);
    assert.equal(back.activeChallenge, null);
    assert.equal(back.profileId, '', 'profileId は読み込んだ端末の値を使う');
    assert.equal(back.updatedAt, d.updatedAt);
    assert.ok(back.recentQuestions.length <= 40 && back.recentQuestions.every((r) => Object.keys(r).length === 3));
    assert.equal(Object.keys(back.daily).length, 30, '日別の記録は直近30日');
    assert.equal(back.studyDays.length + back.pastStudyDays, d.studyDays.length, '学習した日の数は変わらない');
    assert.deepEqual(validateSaveData(back, opts.validateOptions), []);
  }
});

test('PB2 で読み込んだ記録に続けて学習しても、正しく記録できる（同じ日は二重に数えない）', async () => {
  const d = simulate(600);
  const lastDay = d.studyDays.at(-1);
  const back = await decodeTransferCode((await encodeTransferCode(d)).code, opts);
  const before = overview(back).studyDays;
  const [y, m, day] = lastDay.split('-').map(Number);
  recordSession(back, {
    sessionId: 'after-1', playMode: 'training', grade: 'junior2', settings: {}, completedAt: new Date(y, m - 1, day, 12), elapsedMs: 1000,
    questions: [{ categoryGroup: groups[0], difficulty: 1, type: 'tree', learningContent: 'counting', result: { isFirstTryCorrect: true, isFinalCorrect: true, hintCount: 0, stepResults: [] } }],
  });
  assert.equal(overview(back).studyDays, before, '同じ日');
  recordSession(back, {
    sessionId: 'after-2', playMode: 'training', grade: 'junior2', settings: {}, completedAt: new Date(y, m - 1, day + 1, 12), elapsedMs: 1000,
    questions: [],
  });
  assert.equal(overview(back).studyDays, before + 1, '次の日');
  assert.deepEqual(validateSaveData(back, opts.validateOptions), []);
});

test('PB2：PB1 より大幅に短い（このテストの記録で約半分。日時の多いクエスト・段位認定の記録があると、さらに短くなる）', async () => {
  const d = simulate(1200, { lessons: true, titlesAll: true });
  const pb1 = (await encodeTransferCode(d, { legacy: true })).code;
  const pb2 = (await encodeTransferCode(d)).code;
  if (process.env.PB_SIZE_REPORT) console.log({ pb1: pb1.length, pb2: pb2.length });
  assert.ok(pb2.length < pb1.length * 0.55, `${pb2.length} / ${pb1.length}`);
});

test('PB1（旧形式）のコードも、これまでどおり読める', async () => {
  const d = simulate(120, { lessons: true, titlesAll: true });
  for (const compress of [true, false]) {
    const { code } = await encodeTransferCode(d, { compress, legacy: true });
    assert.match(code, compress ? /^PB1\.z\./ : /^PB1\.n\./);
    const back = await decodeTransferCode(code, opts);
    const expected = structuredClone(d);
    expected.processedIds = [];
    expected.activeChallenge = null;
    assert.deepEqual(back, expected);
  }
});

test('日本語・絵文字を含むデータ、改行や前後の空白が混ざったコードも読める', async () => {
  const d = createDefaultSaveData();
  d.recentSessions.push({
    id: 'x', playMode: 'training', at: new Date().toISOString(), grade: 'junior2', questionCount: 1, firstTryCount: 1, notes: ['🏅 パターンマスター', '称号「パターン・ゴッド」🌟'],
  });
  const { code } = await encodeTransferCode(d, { legacy: true });
  const messy = `  ${code.slice(0, 20)}\n${code.slice(20, 50)}\r\n ${code.slice(50)}  `;
  assert.equal(normalizeCode(messy), code);
  const back = await decodeTransferCode(messy, opts);
  assert.deepEqual(back.recentSessions[0].notes, ['🏅 パターンマスター', '称号「パターン・ゴッド」🌟']);
  const pb2 = (await encodeTransferCode(d)).code;
  assert.ok(await decodeTransferCode(`\n ${pb2.slice(0, 30)}\n${pb2.slice(30)} `, opts));
});

test('不正なコードを拒否する（途中で切れた・別のアプリ・新しい形式・中身の不正・巨大・チェックサムの不一致）', async () => {
  const d = simulate(30);
  const { code } = await encodeTransferCode(d);
  const expectCode = async (text, codeName) => {
    await assert.rejects(decodeTransferCode(text, opts), (e) => e instanceof TransferCodeError && e.code === codeName, `${codeName}: ${text.slice(0, 30)}`);
  };
  await expectCode('', 'empty');
  await expectCode(code.slice(0, code.length - 40), 'broken');
  await expectCode(code.replace('PB2.', 'XY2.'), 'not-pb');
  await expectCode(code.replace('PB2.', 'PB3.'), 'unsupported-version');
  await expectCode(code.replace('PB2.', 'PB0.'), 'broken');
  // 他のアプリのデータを正しい形式で包んだもの
  const other = new TextEncoder().encode(JSON.stringify({ appId: 'other-app', schemaVersion: 1 }));
  await expectCode(`PB1.n.${toBase64Url(other)}.${crc32(other)}`, 'not-pb');
  await expectCode(`PB2.n.${toBase64Url(other)}.${crc32(other)}`, 'not-pb');
  // 新しいスキーマ
  const future = new TextEncoder().encode(JSON.stringify({ ...createDefaultSaveData(), schemaVersion: 9 }));
  await expectCode(`PB1.n.${toBase64Url(future)}.${crc32(future)}`, 'unsupported-version');
  // 負の数・矛盾した成績
  const bad = createDefaultSaveData();
  bad.stats.totals['junior2|training'] = {
    sessions: 1, questions: 5, first: -1, final: 0, elapsedMs: 0,
  };
  const badBytes = new TextEncoder().encode(JSON.stringify(bad));
  await expectCode(`PB1.n.${toBase64Url(badBytes)}.${crc32(badBytes)}`, 'invalid');
  // PB2 の中身の不正（学習した日の数・最近の問題・エンディング）
  for (const patch of [{ studyDayCount: -3 }, { recentQuestions: [{ first: 'yes' }] }, { endings: [42] }, { rankRecords: { probability: { bestScore: -5, rankAchievedAt: [] } } }]) {
    const bytes = new TextEncoder().encode(JSON.stringify({ ...compactSaveData(createDefaultSaveData()), ...patch }));
    const text = `PB2.n.${toBase64Url(bytes)}.${crc32(bytes)}`;
    if (patch.studyDayCount !== undefined || patch.endings) {
      // 負の日数は0に、文字列でないエンディングIDは除いて読み込む
      const back = await decodeTransferCode(text, opts);
      assert.equal(back.pastStudyDays, 0);
      assert.deepEqual(back.endings, {});
    } else await expectCode(text, 'invalid');
  }
  // チェックサムの不一致（1文字だけ変わった）
  const parts = code.split('.');
  await expectCode(`${parts[0]}.${parts[1]}.${parts[2]}.00000000`, 'broken');
  // 巨大なコード・展開すると大きすぎるデータ
  await expectCode(`PB2.n.${'A'.repeat(300 * 1024)}.00000000`, 'too-long');
  const huge = new TextEncoder().encode(JSON.stringify({ ...createDefaultSaveData(), filler: 'x'.repeat(2 * 1024 * 1024) }));
  const zipped = new Uint8Array(await new Response(new Blob([huge]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  await expectCode(`PB2.z.${toBase64Url(zipped)}.${crc32(huge)}`, 'too-large');
  assert.throws(() => fromBase64Url('abc$'), TransferCodeError);
});

test('同じコードを2回読み込んでも、内容は同じ（合算しない置き換え）', async () => {
  const d = simulate(50);
  const { code } = await encodeTransferCode(d);
  const a = await decodeTransferCode(code, opts);
  const b = await decodeTransferCode(code, opts);
  assert.deepEqual(a, b);
  assert.equal(a.stats.totals['junior2|training']?.questions ?? 0, d.stats.totals['junior2|training']?.questions ?? 0);
});

test('保存データ・引継ぎコードの大きさ（学習量が増えても上限があり、無制限に増えない）', async () => {
  const cases = [
    ['初期状態', simulate(0)],
    ['100問', simulate(100)],
    ['500問', simulate(500)],
    ['1,000問', simulate(1000)],
    ['10,000問', simulate(10000)],
    ['1,000問＋全レッスンクリア＋全コース最高称号', simulate(1000, { lessons: true, titlesAll: true })],
  ];
  const rows = [];
  for (const [label, d] of cases) {
    const json = JSON.stringify(d).length;
    const z = await encodeTransferCode(d);
    const n = await encodeTransferCode(d, { compress: false });
    rows.push({
      label, saveBytes: json, history: d.recentSessions.length, recentQuestions: d.recentQuestions.length, gzipBytes: z.payloadBytes, codeChars: z.code.length, plainCodeChars: n.code.length,
    });
  }
  if (process.env.PB_SIZE_REPORT) console.table(rows);
  const tenK = rows.find((r) => r.label === '10,000問');
  const oneK = rows.find((r) => r.label === '1,000問');
  assert.ok(tenK.saveBytes < 160000, `10,000問でも保存データは小さい（${tenK.saveBytes}）`);
  assert.ok(tenK.saveBytes < oneK.saveBytes * 2, '問題数に比例して増えない');
  assert.ok(rows.every((r) => r.codeChars < 256 * 1024), '読み込みの上限より短い');
});
