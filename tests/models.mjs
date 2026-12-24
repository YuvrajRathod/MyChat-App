import '../server/node_modules/dotenv/config.js';
import assert from 'node:assert/strict';
import { ai } from '../server/ai.js';
const sample = [
  'Mia: The planning meeting starts at noon on Friday.',
  'Sam: Please bring the budget report.',
];
for (const [mode, query, lines] of [
  ['Semantic search', 'finance document', sample],
  ['Assistant', 'What is two plus two? Answer with one digit.', []],
  ['Summary', '', sample],
  ['Reply', '', sample],
  ['Grammar', 'She have a meeting tomorrow.', []],
  ['Translate', 'Hindi', ['Mia: Good morning.']],
]) {
  const result = await ai({ mode, query, lines });
  assert.ok(result.trim());
  console.log(mode, result.slice(0, 170));
}
