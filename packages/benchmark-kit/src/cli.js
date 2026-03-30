import { RuntimeStore } from '@runtime-grid/core';
import { runTransactionBenchmark } from './index.js';

const runtime = new RuntimeStore();
const count = Number(process.argv[2] || 12);
const result = await runTransactionBenchmark(runtime, { count });
console.log(JSON.stringify(result, null, 2));
process.exit(0);
