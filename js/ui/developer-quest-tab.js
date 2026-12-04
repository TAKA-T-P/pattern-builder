/**
 * 開発者確認画面：クエストタブ（Ver. 0.7.0）。
 * - ワールド・ステージ・敵キャラクター・ミッション・出題条件・ハート・敵のHP・解放条件・実装状況の一覧
 * - 任意のステージの試しプレイ（シード・開始する問題・初期ハートを指定。ハート1＝最後のハートの確認）
 * - 8種類のミッションの単体の試しプレイ（学習内容・テンプレート・形式・難易度・シードを指定）
 * - 演出の確認（クリア★1〜3・失敗・解放・ワールドクリア・ワールドコンプリート）
 * - 全ステージのデータ検証（ID・参照・循環・テンプレートの対応・生成・数学的な正しさ・HP・初期状態・上限）
 * どの確認も学習記録・クエストの記録には一切書き込まない（クエストの開発者モードは保存しない）。
 */
import { h, clearElement } from '../utils/helpers.js';
import { MISSIONS, MISSION_IDS, QUEST_DEFAULTS } from '../quest/quest-config.js';
import { stageMission, stageQuestionCount } from '../quest/quest-catalog.js';
import { validateDefinition } from '../quest/quest-validator.js';
import { validateStageGeneration } from '../quest/quest-question-manager.js';
import { RANK_LEVELS } from '../rank/rank-config.js';
import { TEMPLATES, templateContents } from '../generators/template-registry.js';
import { newSeed, parseSeed } from '../developer/developer-generator.js';
import { copyWithToast } from '../developer/developer-io.js';

const FORMAT_LABELS = { tree: '樹形図', table: '表' };

export function initialQuestDevState() {
  return {
    stage: {
      stageId: '01-1', seedMode: 'auto', seed: '', startQuestion: 0, startHp: 0,
    },
    mission: {
      mission: 'build', learningContent: 'counting', templateId: 'auto', format: 'tree', difficulty: 1, level: 1, seedMode: 'auto', seed: '',
    },
    validation: { runs: 20, report: null, running: false },
  };
}

function selectField(label, value, options, onChange, field) {
  const select = h('select', {
    class: 'dev-select', dataset: { devField: field }, onChange: (e) => onChange(e.target.value),
  }, options.map(([v, l]) => h('option', { value: String(v), selected: String(v) === String(value) }, l)));
  return h('label', { class: 'dev-field' }, h('span', { class: 'dev-field__label' }, label), select);
}

function btn(label, action, onClick, variant = 'secondary', extra = {}) {
  return h('button', {
    type: 'button', class: `btn btn--small btn--${variant}`, dataset: { action }, onClick, ...extra,
  }, label);
}

function seedFrom(form, m) {
  const seed = form.seedMode === 'manual' ? parseSeed(form.seed) : newSeed();
  if (seed === null) {
    m.toast('シードは 0〜4294967295 の整数で入力してください');
    return null;
  }
  if (form.seedMode !== 'manual') form.seed = String(seed);
  return seed;
}

function seedInput(form, field) {
  return h('label', { class: 'dev-field' }, h('span', { class: 'dev-field__label' }, 'シード'), h('input', {
    type: 'text', inputmode: 'numeric', class: 'dev-input dev-input--seed', value: form.seed ?? '', placeholder: '0〜4294967295', 'aria-label': '乱数シード', dataset: { devField: field },
    disabled: form.seedMode !== 'manual',
    onInput: (e) => { form.seed = e.target.value; },
  }));
}

function definitionText(def) {
  const m = MISSIONS[def.mission];
  return [
    m ? `${m.icon} ${m.label}` : def.mission,
    def.learningContent === 'probability' ? '確率' : '場合の数',
    def.templateId ?? (def.templateIds ? def.templateIds.join('/') : '自動'),
    def.format ? FORMAT_LABELS[def.format] : '',
    def.difficulty ? `難易度${def.difficulty}` : '',
    def.level ? `L${def.level}` : '',
    def.depth ? `${def.depth}階層` : '',
    def.params?.themeIds ? `題材:${def.params.themeIds.join('/')}` : '',
    def.params?.conditionKinds ? `条件:${def.params.conditionKinds.join('/')}` : '',
  ].filter(Boolean).join('・');
}

/** 全ステージの検証（データの検証＋複数のシードでの生成） */
export async function validateQuestAll(catalog, bank, runs, onProgress) {
  const baseSeed = newSeed();
  const stages = [];
  for (const [i, stage] of catalog.stages.entries()) {
    const seeds = Array.from({ length: runs }, (_, k) => (baseSeed + i * 1009 + k * 7919) >>> 0);
    const res = stage.implemented
      ? validateStageGeneration(stage, {
        pools: bank.pools, bank, seeds, grade: 'junior2',
      })
      : {
        runs: 0, ok: 0, failures: [], errors: [],
      };
    stages.push({ stageId: stage.id, name: stage.name, implemented: stage.implemented, ...res });
    onProgress?.(i + 1, catalog.stages.length);
    await new Promise((r) => { setTimeout(r, 0); });
  }
  return {
    baseSeed, runs, dataErrors: catalog.errors, stages, issueCount: catalog.errors.length + stages.reduce((n, s) => n + s.failures.length + s.errors.length, 0),
  };
}

/** クエストタブの中身 */
export function renderQuestTab(panel, m) {
  const catalog = m.ctx.questCatalog;
  const quest = m.ctx.quest;
  if (!catalog || !quest) {
    panel.append(h('section', { class: 'dev-card' }, h('p', {}, 'パターン・クエストのデータを読み込めませんでした。')));
    return;
  }
  if (!m.state.quest) m.state.quest = initialQuestDevState();
  const st = m.state.quest;
  const rerender = () => {
    clearElement(panel);
    renderQuestTab(panel, m);
  };
  const back = () => m.showHome();

  // ---------------- 一覧
  const worldRows = catalog.worlds.map((w) => h('tr', { dataset: { devQuestWorld: w.id } },
    h('td', {}, w.id), h('td', {}, `${w.icon} ${w.name}`), h('td', {}, (w.grades ?? []).join('・')),
    h('td', {}, w.implemented ? '実装済み' : 'COMING SOON'),
    h('td', {}, w.initiallyUnlocked ? '最初から' : (w.unlockAfterWorldIds ?? []).join('・')),
    h('td', {}, (w.stageIds ?? []).join('・') || '―')));
  const stageRows = catalog.stages.map((s) => h('tr', { dataset: { devQuestStage: s.id } },
    h('td', {}, s.id), h('td', {}, s.name), h('td', {}, `${catalog.enemy(s.enemyId)?.icon ?? ''} ${catalog.enemy(s.enemyId)?.name ?? s.enemyId}${s.isBoss ? '（ボス）' : ''}`),
    h('td', {}, `${stageMission(s).label}`),
    h('td', {}, h('ol', { class: 'dev-quest__defs' }, s.questions.map((d) => h('li', {}, definitionText(d))))),
    h('td', {}, String(catalog.playerHpOf(s))), h('td', {}, String(stageQuestionCount(s))),
    h('td', {}, (s.prerequisiteStageIds ?? []).join('・') || '―'),
    h('td', {}, catalog.isPlayableStage(s.id) ? '○' : (s.implemented ? '× 検証エラー' : '未実装'))));
  const enemyRows = catalog.enemies.map((e) => h('tr', {}, h('td', {}, e.id), h('td', {}, `${e.icon} ${e.name}`), h('td', {}, e.worldId), h('td', {}, e.isBoss ? 'ボス' : ''), h('td', {}, e.description ?? '')));

  // ---------------- ステージの試しプレイ
  const sf = st.stage;
  const stage = catalog.stage(sf.stageId) ?? catalog.stages[0];
  const count = stageQuestionCount(stage);
  const maxHp = catalog.playerHpOf(stage);
  if (sf.startQuestion >= count) sf.startQuestion = 0;
  const playableStages = catalog.stages.filter((s) => catalog.isPlayableStage(s.id));
  const startStageTrial = () => {
    const seed = seedFrom(sf, m);
    if (seed === null) return;
    quest.startStage(stage.id, {
      seed, developer: { startQuestion: Number(sf.startQuestion), startHp: Number(sf.startHp) || 0 }, onExit: back,
    });
  };

  // ---------------- ミッションの試しプレイ
  const mf = st.mission;
  const mission = MISSIONS[mf.mission];
  const isJudge = mission.kind === 'judge';
  // ジャッジは段位認定と同じく形式を自動で選べる（学習内容・レベルによって使える形式が違うため）
  if (isJudge && !mf.format) mf.format = 'auto';
  if (!isJudge && mf.format === 'auto') mf.format = 'tree';
  const templates = isJudge ? [] : TEMPLATES.filter((t) => templateContents(t).includes(mf.learningContent) && t.supports[mf.format]?.includes(Number(mf.difficulty)));
  if (mf.templateId !== 'auto' && !templates.some((t) => t.id === mf.templateId)) mf.templateId = 'auto';
  const missionDef = () => {
    const def = { mission: mf.mission, learningContent: mf.learningContent };
    if (mf.format !== 'auto') def.format = mf.format;
    if (isJudge) def.level = Number(mf.level);
    else def.difficulty = Number(mf.difficulty);
    if (mf.templateId !== 'auto') def.templateId = mf.templateId;
    else if (!isJudge && mf.mission !== 'comparison') def.templateIds = templates.map((t) => t.id);
    return def;
  };
  const startMissionTrial = () => {
    const def = missionDef();
    const errors = validateDefinition(def, 'mission');
    if (errors.length) {
      m.toast(`この条件では試せません：${errors[0]}`);
      return;
    }
    const seed = seedFrom(mf, m);
    if (seed === null) return;
    const devStage = {
      id: 'dev-mission',
      worldId: catalog.worlds[0]?.id,
      number: 0,
      name: `${mission.label}の試しプレイ`,
      enemyId: catalog.enemies[0]?.id,
      isBoss: false,
      implemented: true,
      playerHp: QUEST_DEFAULTS.playerHp,
      prerequisiteStageIds: [],
      questions: [def],
    };
    quest.startStage(null, {
      stage: devStage, seed, developer: {}, onExit: back,
    }).then((ok) => { if (!ok) m.toast('この条件では問題を用意できませんでした'); });
  };

  const v = st.validation;
  panel.append(
    h('section', { class: 'dev-card', dataset: { devSection: 'quest-data' } },
      h('h2', { class: 'dev-card__title' }, `パターン・クエストのデータ（ワールド${catalog.worlds.length}・ステージ${catalog.stages.length}・敵${catalog.enemies.length}）`),
      catalog.errors.length
        ? h('ul', { class: 'dev-report', dataset: { devQuestDataErrors: String(catalog.errors.length) } }, catalog.errors.map((e) => h('li', {}, typeof e === 'string' ? e : JSON.stringify(e))))
        : h('p', { class: 'dev-note', dataset: { devQuestDataErrors: '0' } }, 'データの検証：エラーなし'),
      h('details', { open: true }, h('summary', {}, 'ワールド'),
        h('div', { class: 'dev-table-wrap' }, h('table', { class: 'dev-table' },
          h('thead', {}, h('tr', {}, ['ID', '名前', '学習コース', '実装', '解放条件', 'ステージ'].map((x) => h('th', {}, x)))), h('tbody', {}, worldRows)))),
      h('details', { open: true }, h('summary', {}, 'ステージ'),
        h('div', { class: 'dev-table-wrap' }, h('table', { class: 'dev-table', dataset: { devQuestStages: String(catalog.stages.length) } },
          h('thead', {}, h('tr', {}, ['ID', '名前', '敵', 'ミッション', '出題条件', 'ハート', '敵のHP', '解放条件', 'プレイ'].map((x) => h('th', {}, x)))), h('tbody', {}, stageRows)))),
      h('details', {}, h('summary', {}, '敵キャラクター'),
        h('div', { class: 'dev-table-wrap' }, h('table', { class: 'dev-table' },
          h('thead', {}, h('tr', {}, ['ID', '名前', 'ワールド', '', '説明'].map((x) => h('th', {}, x)))), h('tbody', {}, enemyRows)))),
      h('details', {}, h('summary', {}, 'ミッション（8種類）'),
        h('ul', {}, MISSION_IDS.map((id) => h('li', {}, `${MISSIONS[id].icon} ${MISSIONS[id].label}（${MISSIONS[id].english}）：${MISSIONS[id].description}`))))),
    h('section', { class: 'dev-card', dataset: { devSection: 'quest-stage-trial' } },
      h('h2', { class: 'dev-card__title' }, 'ステージの試しプレイ（DEV MODE・記録しない）'),
      h('div', { class: 'dev-filters__grid' },
        selectField('ステージ', stage.id, playableStages.map((s) => [s.id, `${s.id} ${s.name}`]), (x) => { sf.stageId = x; sf.startQuestion = 0; rerender(); }, 'quest-stage'),
        selectField('開始する問題', sf.startQuestion, Array.from({ length: count }, (_, i) => [i, `第${i + 1}問`]), (x) => { sf.startQuestion = Number(x); }, 'quest-start-question'),
        selectField('初期ハート', sf.startHp, [[0, `最大（${maxHp}）`], ...Array.from({ length: maxHp }, (_, i) => [i + 1, i + 1 === 1 ? '1（最後のハート）' : String(i + 1)])], (x) => { sf.startHp = Number(x); }, 'quest-start-hp'),
        selectField('乱数シード', sf.seedMode, [['auto', '自動'], ['manual', '手動で指定']], (x) => { sf.seedMode = x; rerender(); }, 'quest-seed-mode'),
        seedInput(sf, 'quest-seed')),
      h('p', { class: 'dev-note' }, '解放されていないステージも試せます。途中の問題から始めると、それより前の問題は倒したものとして敵のHPを減らします。結果画面は「開発者確認」と表示し、記録しません。'),
      h('div', { class: 'dev-actions' }, btn('試しプレイ', 'dev-quest-stage-start', startStageTrial, 'primary'))),
    h('section', { class: 'dev-card', dataset: { devSection: 'quest-mission-trial' } },
      h('h2', { class: 'dev-card__title' }, 'ミッションの単体の試しプレイ'),
      h('div', { class: 'dev-filters__grid' },
        selectField('ミッション', mf.mission, MISSION_IDS.map((id) => [id, MISSIONS[id].label]), (x) => {
          mf.mission = x;
          mf.format = MISSIONS[x].kind === 'judge' ? 'auto' : 'tree';
          if (x === 'reverse') mf.learningContent = 'probability';
          rerender();
        }, 'quest-mission'),
        selectField('学習内容', mf.learningContent, [['counting', '場合の数'], ['probability', '確率']], (x) => { mf.learningContent = x; rerender(); }, 'quest-mission-content'),
        selectField('出題形式', mf.format, [...(isJudge ? [['auto', '自動']] : []), ['tree', '樹形図'], ['table', '表']], (x) => { mf.format = x; rerender(); }, 'quest-mission-format'),
        isJudge
          ? selectField('段位認定のレベル', mf.level, RANK_LEVELS.map((l) => [l.level, l.label]), (x) => { mf.level = Number(x); }, 'quest-mission-level')
          : selectField('難易度', mf.difficulty, [[1, '★ 入門'], [2, '★★ 基本'], [3, '★★★ 発展']], (x) => { mf.difficulty = Number(x); rerender(); }, 'quest-mission-difficulty'),
        mf.mission === 'comparison' || isJudge ? null : selectField('テンプレート', mf.templateId, [['auto', '自動'], ...templates.map((t) => [t.id, t.id])], (x) => { mf.templateId = x; }, 'quest-mission-template'),
        selectField('乱数シード', mf.seedMode, [['auto', '自動'], ['manual', '手動で指定']], (x) => { mf.seedMode = x; rerender(); }, 'quest-mission-seed-mode'),
        seedInput(mf, 'quest-mission-seed')),
      h('p', { class: 'dev-note' }, `${mission.icon} ${mission.description}。条件に合わない組み合わせ（リバースは確率のみ など）は開始できません。`),
      h('div', { class: 'dev-actions' }, btn('ミッションを試す', 'dev-quest-mission-start', startMissionTrial, 'primary'))),
    h('section', { class: 'dev-card', dataset: { devSection: 'quest-effects' } },
      h('h2', { class: 'dev-card__title' }, '演出の確認（記録しない）'),
      h('p', { class: 'dev-note' }, '結果画面の表示と効果音を確かめます。通常のプレイでは表示されません。'),
      h('div', { class: 'dev-actions' },
        [['star3', 'クリア ★3'], ['star2', 'クリア ★2・NEW RECORD!'], ['star1', 'クリア ★1'], ['fail', '失敗'], ['unlock', 'FIRST CLEAR!・解放'], ['boss', 'ボス撃破'], ['world-clear', 'WORLD CLEAR!'], ['world-complete', 'WORLD COMPLETE!']]
          .map(([k, l]) => btn(l, `dev-quest-effect-${k}`, () => quest.previewResult(k, { onExit: back }))))),
    h('section', { class: 'dev-card', dataset: { devSection: 'quest-validate' } },
      h('h2', { class: 'dev-card__title' }, 'クエストのデータ検証'),
      h('p', { class: 'dev-note' }, 'すべてのステージを複数のシードで用意し、ID・参照・解放条件の循環・テンプレートの対応・問題の生成・数学的な正しさ・敵のHP＝問題数・ミッションの初期状態・元の問題を変更していないことを確かめます。'),
      h('div', { class: 'dev-filters__grid' },
        selectField('ステージごとのシード数', v.runs, [[5, '5'], [20, '20'], [100, '100']], (x) => { v.runs = Number(x); }, 'quest-val-runs')),
      h('div', { class: 'dev-actions' }, btn(v.running ? '検証中…' : '検証する', 'dev-quest-validate', async () => {
        if (v.running) return;
        v.running = true;
        rerender();
        v.report = await validateQuestAll(catalog, m.ctx.bank, v.runs, (done, total) => {
          const p = panel.querySelector('[data-dev-quest-progress]');
          if (p) p.textContent = `${done} / ${total}`;
        });
        v.running = false;
        if (panel.isConnected) rerender();
      }, 'primary', { disabled: v.running })),
      v.running ? h('p', { class: 'dev-note', dataset: { devQuestProgress: '' }, role: 'status' }, '検証中…') : null,
      v.report ? h('div', { class: 'dev-report', dataset: { devQuestReport: String(v.report.issueCount) } },
        h('p', {}, `問題 ${v.report.issueCount}件（基準シード ${v.report.baseSeed}・ステージごとに${v.report.runs}回）`),
        h('ul', {}, v.report.stages.map((s) => h('li', { dataset: { devQuestReportStage: s.stageId } },
          `${s.stageId} ${s.name}：${s.implemented ? `${s.ok} / ${s.runs} 正常` : '未実装（検証しない）'}`,
          s.failures.length || s.errors.length ? h('ul', {},
            ...s.failures.slice(0, 20).map((f) => h('li', {}, `seed ${f.seed}：生成できません（${f.reason}${f.definitionIndex !== null ? `・出題定義${f.definitionIndex + 1}` : ''}）`)),
            ...s.errors.slice(0, 20).map((e) => h('li', {}, `seed ${e.seed}・第${(e.itemIndex ?? 0) + 1}問・${e.mission ?? ''}・${e.templateId ?? ''}：${e.message}`))) : null))),
        btn('結果をJSONでコピー', 'dev-quest-report-copy', () => copyWithToast(JSON.stringify(v.report, null, 2)))) : null),
  );
}
