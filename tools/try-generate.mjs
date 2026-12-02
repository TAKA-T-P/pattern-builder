// 開発用：全テンプレートを試しに生成して、失敗率と例を表示する（node tools/try-generate.mjs [templateId]）。学習内容（場合の数・確率）ごとに試す
import fs from 'node:fs';
import { TEMPLATES } from '../js/generators/template-registry.js';
import { generateFromTemplate } from '../js/generators/question-generator.js';
import { validateQuestion } from '../js/core/question-validator.js';
import { createRng } from '../js/utils/random.js';

const pools = JSON.parse(fs.readFileSync(new URL('../data/item-pools.json', import.meta.url), 'utf8'));
const only = process.argv.slice(2).find((a) => !a.startsWith('--'));
const show = process.argv.includes('--show');
for (const t of TEMPLATES) {
  if (only && t.id !== only) continue;
  for (const learningContent of t.learningContents ?? ['counting']) for (const [type, diffs] of Object.entries(t.supports)) {
    for (const difficulty of diffs) {
      let ok = 0;
      let fail = 0;
      let example = null;
      const sigs = new Set();
      for (let seed = 1; seed <= 40; seed += 1) {
        const rng = createRng(seed * 7919 + difficulty);
        const q = generateFromTemplate(t, { type, difficulty, rng, pools, learningContent });
        if (q) { ok += 1; sigs.add(q.signature); example ??= q; } else {
          fail += 1;
          if (fail === 1 && show) {
            const raw = t.generate({ type, difficulty, rng: createRng(seed * 7919 + difficulty), pools, learningContent });
            if (raw) console.log('  invalid:', validateQuestion({ id: 'x', ...raw }).slice(0, 3));
          }
        }
      }
      console.log(`${t.id.padEnd(26)} ${learningContent.slice(0, 4)} ${type.padEnd(5)} ★${difficulty}  ok ${ok}/40  unique ${sigs.size}  ${example ? `${example.totalCount}/${example.targetCount ?? '-'} ${example.question.slice(0, 60)}` : ''}`);
    }
  }
}
