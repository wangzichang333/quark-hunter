import { ENGINE_LIST, searchEngine } from '../src/engines/index.mjs';
import { rankResults } from '../src/rank.mjs';

const q = process.argv[2] || '流浪地球';
const engines = process.argv.slice(3);
const list = engines.length ? engines : ENGINE_LIST.map((engine) => engine.id);
const all = [];
for (const id of list) {
  const started = Date.now();
  try {
    const payload = await searchEngine(id, { q, config: {} });
    console.log(`\n## ${id} ok ${Date.now() - started}ms results=${payload.results.length} meta=${JSON.stringify(payload.meta)}`);
    for (const result of payload.results.slice(0, 3)) {
      console.log(`- ${result.title.slice(0, 80)} | ${result.url} | ${result.source} | ${result.datetime}`);
    }
    all.push(...payload.results);
  } catch (error) {
    console.log(`\n## ${id} FAIL ${Date.now() - started}ms: ${error.stack || error.message}`);
  }
}
const ranked = rankResults(all, q);
console.log('\n## ranked', ranked.stats);
for (const result of ranked.results.slice(0, 8)) {
  console.log(`${result.score} | ${result.title.slice(0, 70)} | ${result.url} | copies=${result.copyCount}`);
}