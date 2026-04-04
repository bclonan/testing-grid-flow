import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGridResearchRegistry, runGridResearchSweep } from '@runtime-grid/grid-engine/src/research.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const runtimeResearchDir = path.resolve(__dirname, '../runtime-data/grid-research');
const latestResultsPath = path.join(runtimeResearchDir, 'latest-results.json');

async function main() {
  await fs.mkdir(runtimeResearchDir, { recursive: true });
  const registry = await readGridResearchRegistry();
  const results = await runGridResearchSweep({ registry });
  await fs.writeFile(latestResultsPath, JSON.stringify(results, null, 2));
  console.log(JSON.stringify({
    output: latestResultsPath,
    generatedAt: results.generatedAt,
    primaryGoal: results.primaryGoal,
    acceptedProductionExperiments: results.summary.acceptedProductionExperiments,
    visualizationOnlyExperiments: results.summary.visualizationOnlyExperiments,
    runningExperiments: results.summary.runningExperiments,
    corpora: results.corpora.length
  }, null, 2));
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
