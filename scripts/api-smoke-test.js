import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const API = process.env.API_URL || 'http://127.0.0.1:3000';
const DOCS = process.env.DOCS_URL || 'http://127.0.0.1:3003';
const BUILDER = process.env.BUILDER_URL || 'http://127.0.0.1:3004';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const runtimeGridStorageDir = path.resolve(__dirname, '../runtime-data/grid-storage');
const infraDir = path.resolve(__dirname, '../infra');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, { attempts = 30, delayMs = 1000, label = 'condition' } = {}) {
    for (let i = 0; i < attempts; i++) {
        const value = await predicate(i);
        if (value) return value;
        await sleep(delayMs);
    }
    throw new Error(`Timed out waiting for ${label}`);
}

async function removeGridStorageArtifactFiles(storageKey) {
    const hostManifestPath = path.join(runtimeGridStorageDir, `${storageKey}.ndjson`);
    const hostVisualPath = path.join(runtimeGridStorageDir, `${storageKey}.svg`);
    const hostManifestExists = await fs.stat(hostManifestPath).then(() => true).catch(() => false);
    const hostVisualExists = await fs.stat(hostVisualPath).then(() => true).catch(() => false);

    if (hostManifestExists || hostVisualExists) {
        await fs.unlink(hostManifestPath).catch(() => {});
        await fs.unlink(hostVisualPath).catch(() => {});
        return {
            manifestPath: hostManifestPath,
            visualPath: hostVisualPath,
            existenceCheck: async () => ({
                manifest: await fs.stat(hostManifestPath).then(() => true).catch(() => false),
                visual: await fs.stat(hostVisualPath).then(() => true).catch(() => false)
            })
        };
    }

    const containerManifestPath = `/app/runtime-data/grid-storage/${storageKey}.ndjson`;
    const containerVisualPath = `/app/runtime-data/grid-storage/${storageKey}.svg`;
    const removal = spawnSync('docker', ['compose', 'exec', '-T', 'api', 'sh', '-lc', `rm -f '${containerManifestPath}' '${containerVisualPath}'`], {
        cwd: infraDir,
        stdio: 'pipe',
        encoding: 'utf8'
    });
    if (removal.status !== 0) {
        throw new Error(`Failed to remove container grid artifacts: ${removal.stderr || removal.stdout || 'unknown error'}`);
    }
    return {
        manifestPath: containerManifestPath,
        visualPath: containerVisualPath,
        existenceCheck: async () => {
            const probe = spawnSync('docker', ['compose', 'exec', '-T', 'api', 'sh', '-lc', `test -f '${containerManifestPath}' && echo manifest=1 || echo manifest=0; test -f '${containerVisualPath}' && echo visual=1 || echo visual=0`], {
                cwd: infraDir,
                stdio: 'pipe',
                encoding: 'utf8'
            });
            if (probe.status !== 0) {
                throw new Error(`Failed to verify repaired container artifacts: ${probe.stderr || probe.stdout || 'unknown error'}`);
            }
            return {
                manifest: probe.stdout.includes('manifest=1'),
                visual: probe.stdout.includes('visual=1')
            };
        }
    };
}

async function main() {
    console.log('0. api root');
    const root = await fetch(`${API}/`).then((r) => r.json());
    console.log('root', root.service);
    if (root.service !== 'runtime-grid-api') throw new Error('API root failed');
    if (!String(root.summary || '').toLowerCase().includes('intent')) throw new Error('API root summary should describe intent-first runtime');

    console.log('0b. workflow builder copy');
    const builderHtml = await fetch(`${BUILDER}/`).then((r) => r.text());
    if (!builderHtml.includes('Submit workflow intents as blocks')) throw new Error('workflow builder intent-first copy missing');
    if (!builderHtml.includes('Submit intent')) throw new Error('workflow builder submit intent CTA missing');
    if (!builderHtml.includes('Quick Start Recipes')) throw new Error('workflow builder quick start section missing');
    if (!builderHtml.includes('Use In Your Frontend')) throw new Error('workflow builder generated code section missing');
    if (!builderHtml.includes('Available Values And Context Carry')) throw new Error('workflow builder context carry guide missing');

    console.log('0c. docs homepage copy');
    const docsHtml = await fetch(`${DOCS}/`).then((r) => r.text());
    if (!docsHtml.includes('submit intent-ready workflow chains')) throw new Error('docs homepage builder wording missing');
    if (!docsHtml.includes('Session Kernel Demo')) throw new Error('docs homepage session kernel link missing');
    if (!docsHtml.includes('Storage Manager')) throw new Error('docs homepage storage manager link missing');
    if (!docsHtml.includes('Grid Storage Demo')) throw new Error('docs homepage grid storage demo link missing');
    if (!docsHtml.includes('Platform Handbook')) throw new Error('docs homepage platform handbook link missing');
    if (!docsHtml.includes('Read the handbook')) throw new Error('docs homepage handbook-first guidance missing');
    if (!docsHtml.includes('Secondary Reference Guides')) throw new Error('docs homepage secondary-reference docs guidance missing');
    if (!docsHtml.includes('Research Ledger')) throw new Error('docs homepage research ledger link missing');
    if (!docsHtml.includes('Runtime Metrics')) throw new Error('docs homepage runtime metrics link missing');
    if (!docsHtml.includes('Universal Substrate')) throw new Error('docs homepage universal substrate link missing');
    if (!docsHtml.includes('Grid Collapse Demo')) throw new Error('docs homepage grid collapse demo link missing');
    if (!docsHtml.includes('Start Here')) throw new Error('docs homepage start-here section missing');

    console.log('0d. session kernel page copy');
    const sessionKernelHtml = await fetch(`${DOCS}/session-kernel.html`).then((r) => r.text());
    if (!sessionKernelHtml.includes('Observer-Relative Tunnel Runtime')) throw new Error('session kernel demo page missing');
    if (!sessionKernelHtml.includes('Independent Subscribe Commands')) throw new Error('session kernel command section missing');
    if (!sessionKernelHtml.includes('Canonical State And Observer Snapshot')) throw new Error('session kernel canonical state section missing');

    console.log('0e. storage manager page copy');
    const storageManagerHtml = await fetch(`${DOCS}/storage-manager.html`).then((r) => r.text());
    if (!storageManagerHtml.includes('Runtime Storage Manager')) throw new Error('storage manager page missing');
    if (!storageManagerHtml.includes('Workflow Storage')) throw new Error('storage manager workflow section missing');
    if (!storageManagerHtml.includes('Grid Encode / Decode Inspector')) throw new Error('storage manager grid encode/decode section missing');

    console.log('0ea. platform handbook page copy');
    const handbookHtml = await fetch(`${DOCS}/platform-handbook.html`).then((r) => r.text());
    if (!handbookHtml.includes('The complete view of Runtime Grid: platform summary, architecture, core objects, substrate model, demos, and usage.')) throw new Error('platform handbook page missing');
    if (!handbookHtml.includes('What Runtime Grid Is')) throw new Error('platform handbook summary section missing');
    if (!handbookHtml.includes('Math, Grid, And Substrate Model')) throw new Error('platform handbook substrate section missing');
    if (!handbookHtml.includes('Hardening And Production Boundary')) throw new Error('platform handbook hardening section missing');

    console.log('0f. machine runner page copy');
    const machineRunnerHtml = await fetch(`${DOCS}/machine-runner.html`).then((r) => r.text());
    if (!machineRunnerHtml.includes('Idempotent Machine Runner')) throw new Error('machine runner page missing');
    if (!machineRunnerHtml.includes('Re-submit Same Run Key')) throw new Error('machine runner resubmit flow missing');

    console.log('0g. runtime metrics page copy');
    const metricsHtml = await fetch(`${DOCS}/runtime-metrics.html`).then((r) => r.text());
    if (!metricsHtml.includes('Runtime Metrics And Grid Topology')) throw new Error('runtime metrics page missing');
    if (!metricsHtml.includes('How The Grid Communicates')) throw new Error('runtime metrics communication explainer missing');
    if (!metricsHtml.includes('Independent Subscribe Commands')) throw new Error('runtime metrics subscribe commands missing');

    console.log('0h. universal substrate page copy');
    const substrateHtml = await fetch(`${DOCS}/universal-substrate.html`).then((r) => r.text());
    if (!substrateHtml.includes('Universal Substrate For Document Unification')) throw new Error('universal substrate page missing');
    if (!substrateHtml.includes('Canonical Envelope')) throw new Error('universal substrate canonical envelope section missing');
    if (!substrateHtml.includes('Observer-Relative Views Over The Same Record')) throw new Error('universal substrate observer-relative section missing');
    if (!substrateHtml.includes('IRS-Style Domain Coverage')) throw new Error('universal substrate IRS-style coverage missing');

    console.log('0i. grid collapse/expansion page copy');
    const collapseHtml = await fetch(`${DOCS}/grid-collapse-expansion.html`).then((r) => r.text());
    if (!collapseHtml.includes('Grid Collapse And Expansion Demo')) throw new Error('grid collapse page missing');
    if (!collapseHtml.includes('Expanded Grid Surface')) throw new Error('grid collapse expanded surface section missing');
    if (!collapseHtml.includes('Collapsed DB Core')) throw new Error('grid collapse db core section missing');
    if (!collapseHtml.includes('How To Read It')) throw new Error('grid collapse explainer missing');

    console.log('0j. grid storage substrate page copy');
    const gridStorageHtml = await fetch(`${DOCS}/grid-storage-substrate.html`).then((r) => r.text());
    if (!gridStorageHtml.includes('Grid Storage Substrate Demo')) throw new Error('grid storage substrate page missing');
    if (!gridStorageHtml.includes('Store In Grid Substrate')) throw new Error('grid storage substrate store flow missing');
    if (!gridStorageHtml.includes('Replay Or Retrieve By Storage Key')) throw new Error('grid storage substrate retrieve flow missing');
    if (!gridStorageHtml.includes('Visual Artifact')) throw new Error('grid storage substrate visual artifact section missing');

    console.log('0k. grid research ledger page copy');
    const researchHtml = await fetch(`${DOCS}/grid-research-ledger.html`).then((r) => r.text());
    if (!researchHtml.includes('Grid Research Ledger')) throw new Error('grid research ledger page missing');
    if (!researchHtml.includes('Domain Taxonomy')) throw new Error('grid research domain taxonomy section missing');
    if (!researchHtml.includes('Experiments')) throw new Error('grid research experiments section missing');

    console.log('1. health');
    const health = await fetch(`${API}/health`).then((r) => r.json());
    console.log('health', health);

    console.log('1b. runtime metrics');
    const runtimeMetrics = await fetch(`${API}/api/runtime/metrics`).then((r) => r.json());
    if (!runtimeMetrics.grid) throw new Error('runtime metrics grid missing');
    if (!runtimeMetrics.streams) throw new Error('runtime metrics streams missing');
    if (!runtimeMetrics.research?.summary) throw new Error('runtime metrics research summary missing');
    if (!runtimeMetrics.database?.tableCounts?.workflows && runtimeMetrics.database?.tableCounts?.workflows !== 0) throw new Error('runtime metrics workflow counts missing');
    if (!Array.isArray(runtimeMetrics.database?.relationSizes)) throw new Error('runtime metrics relation sizes missing');

    console.log('2. accounts');
    const accounts = await fetch(`${API}/api/accounts`).then((r) => r.json());
    console.log('accounts', accounts.length);
    if (!accounts.length) throw new Error('No accounts');

    console.log('3. grid encode/decode');
    const text = 'hello workflow';
    const enc = await fetch(`${API}/api/grid/encode`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) }).then(r => r.json());
    if (!enc.compressed) throw new Error('encode failed');
    const dec = await fetch(`${API}/api/grid/decode`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ compressed: enc.compressed }) }).then(r => r.json());
    console.log('decode', dec.text);
    if (dec.text !== text) throw new Error('grid decode mismatch');

    console.log('3b. grid storage substrate store and replay');
    const gridStorageSmokePayload = `grid storage smoke payload ${Date.now()} ${Math.random()}`;
    const gridStored = await fetch(`${API}/api/grid/storage/store`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            text: gridStorageSmokePayload,
            fileName: 'smoke-grid.txt',
            contentType: 'text/plain',
            visibility: 'role',
            allowedRole: 'ops',
            shareKey: 'smoke-share',
            senderId: 'smoke-grid-demo'
        })
    }).then((r) => r.json());
    if (!gridStored.storageKey || !gridStored.workflowId) throw new Error('grid storage store failed');
    if (!gridStored.graph?.relativeLattice?.basis) throw new Error('grid storage relative lattice missing');
    if (gridStored.graph?.stats?.chunkingAlgorithm !== 'content-defined') throw new Error('grid storage should default to content-defined chunking');
    if (!gridStored.links?.visual) throw new Error('grid storage visual link missing');
    if (!gridStored.representation?.canonicalReplayByteLength) throw new Error('grid storage canonical replay bytes missing');
    if (!gridStored.representation?.sampledRepresentationByteLength && gridStored.representation?.sampledRepresentationByteLength !== 0) throw new Error('grid storage sampled representation bytes missing');
    if (gridStored.integrity?.canReplay !== true) throw new Error('grid storage should report replayable integrity for fresh objects');
    const gridManifestBlocked = await fetch(`${API}/api/grid/storage/${gridStored.storageKey}`).then((r) => r.json());
    if (gridManifestBlocked.accessGranted !== false) throw new Error('grid storage should redact manifest for incorrect observer');
    const gridManifestAllowed = await fetch(`${API}/api/grid/storage/${gridStored.storageKey}?role=ops`).then((r) => r.json());
    if (gridManifestAllowed.accessGranted !== true) throw new Error('grid storage role-based manifest access failed');
    const gridReplayAllowed = await fetch(`${API}/api/grid/storage/${gridStored.storageKey}/replay?role=ops`).then((r) => r.json());
    if (!gridReplayAllowed.replay?.matchesManifestHash) throw new Error('grid replay hash mismatch');
    const gridContentAllowed = await fetch(`${API}/api/grid/storage/${gridStored.storageKey}/content?role=ops`).then((r) => r.json());
    if (gridContentAllowed.utf8 !== gridStorageSmokePayload) throw new Error('grid stored content retrieval failed');
    const gridNdjson = await fetch(`${API}/api/grid/storage/${gridStored.storageKey}/graph.ndjson?role=ops`).then((r) => r.text());
    if (!gridNdjson.includes('"type":"manifest"') || !gridNdjson.includes('"type":"chunk"')) throw new Error('grid NDJSON manifest export failed');
    const gridVisual = await fetch(`${API}/api/grid/storage/${gridStored.storageKey}/visual.svg?role=ops`).then((r) => r.text());
    if (!gridVisual.includes('<svg') || !gridVisual.includes(gridStored.storageKey)) throw new Error('grid visual artifact failed');
    const gridBlob = await fetch(`${API}/api/grid/storage/${gridStored.storageKey}/blob?role=ops`);
    if (!gridBlob.ok) throw new Error('grid blob route failed');
    if (!String(gridBlob.headers.get('content-type') || '').includes('text/plain')) throw new Error('grid blob content type mismatch');
    const gridBinding = await fetch(`${API}/api/grid/storage/${gridStored.storageKey}/bind`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            name: 'smoke-public-binding',
            visibility: 'public',
            senderId: 'smoke-grid-demo'
        })
    }).then((r) => r.json());
    if (!gridBinding.bindingKey) throw new Error('grid binding creation failed');
    const bindingList = await fetch(`${API}/api/grid/storage/bindings`).then((r) => r.json());
    if (!(bindingList.items || []).some((item) => item.bindingKey === gridBinding.bindingKey && item.bindingId)) throw new Error('grid binding list should use indexed bindings');
    const gridBindingManifest = await fetch(`${API}/api/grid/storage/bindings/${gridBinding.bindingKey}`).then((r) => r.json());
    if (gridBindingManifest.binding?.storageKey !== gridStored.storageKey) throw new Error('grid binding manifest storage key mismatch');
    const gridBindingReplay = await fetch(`${API}/api/grid/storage/bindings/${gridBinding.bindingKey}/replay`).then((r) => r.json());
    if (!gridBindingReplay.replay?.matchesManifestHash) throw new Error('grid binding replay failed');
    const gridList = await fetch(`${API}/api/grid/storage`).then((r) => r.json());
    const storedListItem = (gridList.items || []).find((item) => item.storageKey === gridStored.storageKey);
    if (!storedListItem?.representation?.canonicalReplayByteLength) throw new Error('grid storage list representation missing');
    if (!storedListItem?.integrity || storedListItem.integrity.canReplay !== true) throw new Error('grid storage list integrity missing');
    const gridCompare = await fetch(`${API}/api/grid/storage/compare?left=${gridStored.storageKey}&right=${gridStored.storageKey}`).then((r) => r.json());
    if (!gridCompare.diff?.sameContent) throw new Error('grid compare should mark identical keys as same content');
    if (!gridCompare.analysis?.summary) throw new Error('grid compare should include analysis summary');
    if (!gridCompare.analysis?.overlays?.left) throw new Error('grid compare should include overlay summaries');
    const gridOverlay = await fetch(`${API}/api/grid/storage/${gridStored.storageKey}/overlay?role=ops`).then((r) => r.json());
    if (!gridOverlay.overlay?.family) throw new Error('grid overlay route failed');

    console.log('3bb. grid research registry and results');
    const researchRegistry = await fetch(`${API}/api/grid/research/registry`).then((r) => r.json());
    if (!Array.isArray(researchRegistry.domainFamilies) || !researchRegistry.domainFamilies.length) throw new Error('grid research registry missing domain families');
    const researchResults = await fetch(`${API}/api/grid/research/results`).then((r) => r.json());
    if (!Array.isArray(researchResults.experiments) || !researchResults.experiments.length) throw new Error('grid research results missing experiments');
    if (!researchResults.summary?.acceptedProductionExperiments) throw new Error('grid research results missing summary');

    console.log('3ba. grid storage multipart upload');
    const multipartForm = new FormData();
    multipartForm.append('file', new Blob([Buffer.from(`multipart-grid-${Date.now()}`, 'utf8')], { type: 'text/plain' }), 'multipart-grid.txt');
    multipartForm.append('visibility', 'public');
    multipartForm.append('chunkingAlgorithm', 'content-defined');
    multipartForm.append('chunkSize', '8192');
    multipartForm.append('senderId', 'multipart-smoke');
    const multipartUpload = await fetch(`${API}/api/grid/storage/upload`, {
        method: 'POST',
        body: multipartForm
    }).then((r) => r.json());
    if (!multipartUpload.storageKey) throw new Error('multipart upload failed');
    if (multipartUpload.contentType !== 'text/plain') throw new Error('multipart upload content type mismatch');

    console.log('3c. grid storage raw upload');
    const rawUploadBody = Buffer.concat([
        Buffer.from([0, 1, 2, 3, 250, 251, 252, 253, 254, 255]),
        Buffer.from(`${Date.now()}-${Math.random()}`, 'utf8')
    ]);
    const rawUpload = await fetch(`${API}/api/grid/storage/upload`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/octet-stream',
            'x-file-name': 'raw-upload.bin',
            'x-visibility': 'private',
            'x-share-key': 'raw-share',
            'x-sender-id': 'smoke-raw'
        },
        body: rawUploadBody
    }).then((r) => r.json());
    if (!rawUpload.storageKey) throw new Error('raw upload failed');
    const rawReplayBlocked = await fetch(`${API}/api/grid/storage/${rawUpload.storageKey}/replay`).then((r) => r.json());
    if (rawReplayBlocked.accessGranted !== false) throw new Error('raw upload should require access');
    const rawReplayAllowed = await fetch(`${API}/api/grid/storage/${rawUpload.storageKey}/replay?shareKey=raw-share`).then((r) => r.json());
    if (!rawReplayAllowed.replay?.matchesManifestHash) throw new Error('raw upload replay failed');

    console.log('3d. grid storage reuse keeps canonical metadata and access');
    const dedupeText = `grid-dedupe-${Date.now()}-${Math.random()}`;
    const firstStore = await fetch(`${API}/api/grid/storage/store`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            text: dedupeText,
            fileName: 'first.txt',
            contentType: 'text/plain',
            visibility: 'role',
            allowedRole: 'ops',
            shareKey: 'first-share',
            senderId: 'dedupe-a'
        })
    }).then((r) => r.json());
    const secondStore = await fetch(`${API}/api/grid/storage/store`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            text: dedupeText,
            fileName: 'second.txt',
            contentType: 'application/json',
            visibility: 'public',
            senderId: 'dedupe-b'
        })
    }).then((r) => r.json());
    if (secondStore.reused !== true) throw new Error('dedupe store should reuse canonical storage object');
    if (secondStore.fileName !== 'first.txt') throw new Error('dedupe store should preserve canonical stored file name');
    if (secondStore.access?.mode !== 'role' || secondStore.access?.allowedRole !== 'ops') throw new Error('dedupe store should preserve canonical access policy');
    const dedupeManifest = await fetch(`${API}/api/grid/storage/${firstStore.storageKey}?role=ops`).then((r) => r.json());
    if (dedupeManifest.manifest?.fileName !== 'first.txt') throw new Error('dedupe manifest file name drifted');
    if (dedupeManifest.manifest?.access?.mode !== 'role') throw new Error('dedupe manifest access drifted');

    console.log('3e. grid storage repairs missing manifest and visual artifacts');
    const repairPayload = `grid-repair-${Date.now()}-${Math.random()}`;
    const repairStore = await fetch(`${API}/api/grid/storage/store`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            text: repairPayload,
            fileName: 'repair.txt',
            contentType: 'text/plain',
            visibility: 'public',
            senderId: 'repair-test'
        })
    }).then((r) => r.json());
    const repairArtifacts = await removeGridStorageArtifactFiles(repairStore.storageKey);
    const repairedNdjson = await fetch(`${API}/api/grid/storage/${repairStore.storageKey}/graph.ndjson`).then((r) => r.text());
    if (!repairedNdjson.includes('"type":"manifest"')) throw new Error('grid storage manifest repair failed');
    const repairedVisual = await fetch(`${API}/api/grid/storage/${repairStore.storageKey}/visual.svg`).then((r) => r.text());
    if (!repairedVisual.includes('<svg')) throw new Error('grid storage visual repair failed');
    const repairedReplay = await fetch(`${API}/api/grid/storage/${repairStore.storageKey}/replay`).then((r) => r.json());
    if (!repairedReplay.replay?.matchesManifestHash) throw new Error('grid storage replay should still succeed after artifact repair');
    const repairedArtifacts = await repairArtifacts.existenceCheck();
    if (!repairedArtifacts.manifest || !repairedArtifacts.visual) throw new Error('grid storage repair should recreate missing artifact files');
    const repairedCompare = await fetch(`${API}/api/grid/storage/compare?left=${repairStore.storageKey}&right=${gridStored.storageKey}`).then((r) => r.json());
    if (!repairedCompare.analysis?.binary && !repairedCompare.analysis?.text && !repairedCompare.analysis?.json) throw new Error('grid compare analysis should expose family-specific details');

    console.log('4. benchmarks');
    const benchStart = await fetch(`${API}/api/benchmarks/transaction`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ count: 1, scenarios: ['normal'], timeoutMs: 60000, pollMs: 250 }) }).then(r => r.json());
    const bid = benchStart.benchmarkId;
    if (!benchStart.workflowId) throw new Error('benchmark workflow id missing');
    let bench;
    for (let i = 0; i < 40; i++) {
        bench = await fetch(`${API}/api/benchmarks/${bid}`).then(r => r.json());
        console.log(' bench', i, bench.status);
        if (bench.status === 'completed' || bench.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 1000));
    }
    if (bench.status !== 'completed') throw new Error('benchmark did not finish in time - ' + bench.status);
    if (bench.workflowType !== 'benchmark_run') throw new Error('benchmark is not persisted as benchmark_run');

    console.log('5. trx workflow');
    const tx = await fetch(`${API}/api/transactions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId: accounts[0].id, amount: 5, merchant: 'test', scenario: 'normal' }) }).then(r => r.json());
    console.log(' tx', tx.workflowId);
    const w = await fetch(`${API}/api/workflows/${tx.workflowId}`).then(r => r.json());
    if (!w) throw new Error('workflow missing');

    console.log('5b. deterministic launch affordances');
    const reviewTx = await fetch(`${API}/api/transactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: accounts[0].id, amount: 25, merchant: 'review-case', scenario: 'low_credit' })
    }).then(r => r.json());
    const reviewWorkflow = await waitFor(async () => {
        const workflow = await fetch(`${API}/api/workflows/${reviewTx.workflowId}`).then(r => r.json());
        return workflow.status === 'needs_review' ? workflow : null;
    }, { label: 'needs_review workflow' });
    const customerLaunch = await fetch(`${API}/api/workflows/${reviewWorkflow.id}/affordances?observerId=customer-ui&observerRole=customer`).then(r => r.json());
    const opsLaunch = await fetch(`${API}/api/workflows/${reviewWorkflow.id}/affordances?observerId=ops-ui&observerRole=ops&includeHistory=true`).then(r => r.json());
    if (!Array.isArray(customerLaunch.intentSurface.intents) || customerLaunch.intentSurface.intents.length !== 0) throw new Error('customer launch surface should not expose ops review intents');
    if (!opsLaunch.intentSurface.intents.some((intent) => intent.intentKey === 'review.add_note')) throw new Error('ops launch add_note intent missing');
    if (!opsLaunch.intentSurface.intents.some((intent) => intent.intentKey === 'review.override_approve')) throw new Error('ops launch approve intent missing');
    const addNote = await fetch(`${API}/api/workflows/${reviewWorkflow.id}/intents/review.add_note`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            observerId: 'ops-ui',
            observerRole: 'ops',
            senderId: 'ops-ui',
            inputs: { message: 'Review note from deterministic surface' }
        })
    }).then(r => r.json());
    if (!addNote.intentId) throw new Error('launch add_note intent not queued');
    const approveLaunch = await fetch(`${API}/api/workflows/${reviewWorkflow.id}/intents/review.override_approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            observerId: 'ops-ui',
            observerRole: 'ops',
            senderId: 'ops-ui',
            inputs: { reason: 'Approved from launch affordance smoke test' }
        })
    }).then(r => r.json());
    if (!approveLaunch.intentId) throw new Error('launch approve intent not queued');
    const approvedLaunch = await waitFor(async () => {
        const workflow = await fetch(`${API}/api/workflows/${reviewWorkflow.id}`).then(r => r.json());
        return workflow.status === 'approved' ? workflow : null;
    }, { label: 'approved launch workflow' });
    if (approvedLaunch.context_json?.approval?.status !== 'approved') throw new Error('launch approval did not commit canonical approval state');

    console.log('6. builder templates');
    const templates = await fetch(`${API}/api/builder/templates`).then(r => r.json());
    console.log(' templates count', templates.templates.length);
    if (templates.templates.length < 20) throw new Error('Expected expanded professional template library');
    const templateIds = templates.templates.map((template) => template.id);
    if (!templateIds.includes('ops-executive-brief')) throw new Error('ops-executive-brief template missing');
    if (!templateIds.includes('db-connection-test')) throw new Error('db-connection-test template missing');
    if (!templateIds.includes('api-health-call-to-output')) throw new Error('api-health-call-to-output template missing');
    if (!templateIds.includes('generic-ai-provider')) throw new Error('generic-ai-provider template missing');
    if (!templateIds.includes('parallel-review-compare')) throw new Error('parallel-review-compare template missing');
    const readiness = new Set(templates.templates.map((template) => template.readiness));
    if (!readiness.has('local') || !readiness.has('network') || !readiness.has('credentials')) throw new Error('template readiness coverage missing');

    console.log('6b. builder block catalog');
    const blockCatalog = await fetch(`${API}/api/builder/block-catalog`).then(r => r.json());
    const blockTypes = blockCatalog.categories.flatMap(category => category.blocks.map(block => block.type));
    if (!blockTypes.includes('db.test_connection')) throw new Error('db.test_connection block missing');
    if (!blockTypes.includes('session.record')) throw new Error('session.record block missing');
    if (!blockTypes.includes('prompt.provider')) throw new Error('prompt.provider block missing');

    console.log('6c. machine templates');
    const machineTemplates = await fetch(`${API}/api/machines/templates`).then(r => r.json());
    const machineTemplateIds = machineTemplates.templates.map((template) => template.id);
    if (!machineTemplateIds.includes('api-health-call-to-output')) throw new Error('machine templates missing api-health-call-to-output');
    if (!machineTemplateIds.includes('dom-table-feed')) throw new Error('machine templates missing dom-table-feed');

    console.log('6d. idempotent machine run');
    const machineRunKey = `smoke-machine-run-${Date.now()}`;
    const machineStart = await fetch(`${API}/api/machines/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            machineId: 'smoke-machine',
            scopeKey: 'smoke/tests',
            templateId: 'api-file-session-broadcast',
            name: 'Smoke machine run',
            input: 'health check',
            idempotencyKey: machineRunKey
        })
    }).then(r => r.json());
    if (!machineStart.workflowId) throw new Error('machine run did not create workflow');
    const machineRepeat = await fetch(`${API}/api/machines/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            machineId: 'smoke-machine',
            scopeKey: 'smoke/tests',
            templateId: 'api-file-session-broadcast',
            name: 'Smoke machine run',
            input: 'health check',
            idempotencyKey: machineRunKey
        })
    }).then(r => r.json());
    if (!machineRepeat.reused) throw new Error('machine run should have reused the same idempotency key');
    if (machineRepeat.workflowId !== machineStart.workflowId) throw new Error('machine run idempotency returned a different workflow id');
    const machineCompleted = await waitFor(async () => {
        const workflow = await fetch(`${API}/api/workflows/${machineStart.workflowId}`).then(r => r.json());
        return workflow.status === 'completed' ? workflow : null;
    }, { label: 'completed machine workflow' });
    if (machineCompleted.status !== 'completed') throw new Error('machine workflow did not complete');
    const machineObserve = await fetch(`${API}/api/machines/runs/${machineStart.workflowId}/observe?observerId=smoke-panel&observerRole=machine`).then(r => r.json());
    if (machineObserve.resourceKind !== 'machine_run') throw new Error('machine observe payload shape incorrect');
    const machineAffordances = await fetch(`${API}/api/machines/runs/${machineStart.workflowId}/affordances?observerId=smoke-panel&observerRole=machine&includeHistory=true`).then(r => r.json());
    if (!machineAffordances.projection) throw new Error('machine affordances missing projection');
    if (!machineAffordances.projection.machine?.machineRunKey) throw new Error('machine affordances missing machineRunKey');

    console.log('7. builder workflow - simple uppercase');
    const chain1 = await fetch(`${API}/api/builder/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'smoke', input: 'hello', steps: [{ type: 'transform.uppercase', sourceKey: 'input', outputKey: 'out' }] }) }).then(r => r.json());
    for (let i = 0; i < 30; i++) {
        const status = await fetch(`${API}/api/builder/workflows/${chain1.workflowId}`).then(r => r.json());
        console.log(' builder simple status', status.workflow.status);
        if (status.workflow.status === 'completed' || status.workflow.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 1000));
    }
    console.log('ok');

    console.log('8. builder workflow - db.read with context');
    const chain2 = await fetch(`${API}/api/builder/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'db-test', input: 'account check', steps: [{ type: 'db.read', query: 'SELECT COUNT(*) as total FROM accounts', outputKey: 'stats' }, { type: 'transform.template', template: 'Found {{stats.total}} accounts', outputKey: 'msg' }] }) }).then(r => r.json());
    for (let i = 0; i < 30; i++) {
        const status = await fetch(`${API}/api/builder/workflows/${chain2.workflowId}`).then(r => r.json());
        console.log(' builder db status', status.workflow.status);
        if (status.workflow.status === 'completed' || status.workflow.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 1000));
    }
    const chain2Final = await fetch(`${API}/api/builder/workflows/${chain2.workflowId}`).then(r => r.json());
    const stats = chain2Final.workflow.context_json.variables?.stats;
    console.log(' db.read result:', stats);
    if (!stats || !stats.total) throw new Error('db.read failed');

    console.log('8b. builder workflow - single-brace template references');
    const chain2b = await fetch(`${API}/api/builder/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'single-brace-test', input: 'hello', variables: { priority: 'high' }, steps: [{ type: 'transform.template', template: 'Input={input} priority={priority}', outputKey: 'message' }] }) }).then(r => r.json());
    for (let i = 0; i < 30; i++) {
        const status = await fetch(`${API}/api/builder/workflows/${chain2b.workflowId}`).then(r => r.json());
        console.log(' builder single-brace status', status.workflow.status);
        if (status.workflow.status === 'completed' || status.workflow.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 1000));
    }
    const chain2bFinal = await fetch(`${API}/api/builder/workflows/${chain2b.workflowId}`).then(r => r.json());
    const message2b = chain2bFinal.workflow.context_json.variables?.message;
    if (message2b !== 'Input=hello priority=high') throw new Error(`single-brace template failed: ${message2b}`);

    console.log('9. builder workflow - conditional transform with context');
    const chain3 = await fetch(`${API}/api/builder/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'cond-test', input: 'threshold check', steps: [{ type: 'db.read', query: 'SELECT COUNT(*) as count FROM workflows', outputKey: 'wfStats' }, { type: 'transform.conditional', condition: 'parseInt(wfStats.count) > 0', ifTrue: 'workflows exist', ifFalse: 'no workflows', outputKey: 'verdict' }] }) }).then(r => r.json());
    for (let i = 0; i < 30; i++) {
        const status = await fetch(`${API}/api/builder/workflows/${chain3.workflowId}`).then(r => r.json());
        console.log(' builder cond status', status.workflow.status);
        if (status.workflow.status === 'completed' || status.workflow.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 1000));
    }
    const chain3Final = await fetch(`${API}/api/builder/workflows/${chain3.workflowId}`).then(r => r.json());
    const verdict = chain3Final.workflow.context_json.variables?.verdict;
    console.log(' conditional result:', verdict);
    if (!verdict) throw new Error('conditional transform failed');

    console.log('10. builder workflow - math transform with context carry');
    const chain4 = await fetch(`${API}/api/builder/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'math-test', input: '100', steps: [{ type: 'transform.math', expression: 'parseInt(input) * 1.5', outputKey: 'withMultiplier' }, { type: 'transform.math', expression: 'parseInt(withMultiplier) + 25', outputKey: 'final' }] }) }).then(r => r.json());
    for (let i = 0; i < 30; i++) {
        const status = await fetch(`${API}/api/builder/workflows/${chain4.workflowId}`).then(r => r.json());
        console.log(' builder math status', status.workflow.status);
        if (status.workflow.status === 'completed' || status.workflow.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 1000));
    }
    const chain4Final = await fetch(`${API}/api/builder/workflows/${chain4.workflowId}`).then(r => r.json());
    const mathResult = chain4Final.workflow.context_json.variables?.final;
    console.log(' math result:', mathResult);
    if (mathResult !== 175) throw new Error(`math result wrong: expected 175, got ${mathResult}`);

    console.log('11. builder workflow - regex extraction');
    const chain5 = await fetch(`${API}/api/builder/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'regex-test', input: 'emails: alice@example.com and bob@test.org', steps: [{ type: 'transform.regex', pattern: '[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-z]{2,}', extract: true, outputKey: 'emailList' }] }) }).then(r => r.json());
    for (let i = 0; i < 30; i++) {
        const status = await fetch(`${API}/api/builder/workflows/${chain5.workflowId}`).then(r => r.json());
        console.log(' builder regex status', status.workflow.status);
        if (status.workflow.status === 'completed' || status.workflow.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 1000));
    }
    const chain5Final = await fetch(`${API}/api/builder/workflows/${chain5.workflowId}`).then(r => r.json());
    const emails = chain5Final.workflow.context_json.variables?.emailList;
    console.log(' regex extraction result:', emails);
    if (!Array.isArray(emails) || emails.length !== 2) throw new Error('regex extraction failed');

    console.log('12. builder workflow - file write with context');
    const chain6 = await fetch(`${API}/api/builder/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'file-test', input: 'test content from workflow', steps: [{ type: 'transform.template', template: 'Written by builder: {{input}}', outputKey: 'fileContent' }, { type: 'file.write_text', sourceKey: 'fileContent', fileName: 'builder-output.txt', outputKey: 'fileRef' }] }) }).then(r => r.json());
    for (let i = 0; i < 30; i++) {
        const status = await fetch(`${API}/api/builder/workflows/${chain6.workflowId}`).then(r => r.json());
        console.log(' builder file status', status.workflow.status);
        if (status.workflow.status === 'completed' || status.workflow.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 1000));
    }
    const chain6Final = await fetch(`${API}/api/builder/workflows/${chain6.workflowId}`).then(r => r.json());
    const fileRef = chain6Final.workflow.context_json.variables?.step_2 || chain6Final.workflow.context_json.variables?.fileRef;
    console.log(' file write result:', fileRef);
    if (!fileRef) throw new Error('file write failed');

    console.log('12b. builder workflow - file read');
    const chain6b = await fetch(`${API}/api/builder/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'file-read-test', input: 'ignored', steps: [{ type: 'file.read_text', path: 'builder-output.txt', outputKey: 'fileContent' }] }) }).then(r => r.json());
    for (let i = 0; i < 30; i++) {
        const status = await fetch(`${API}/api/builder/workflows/${chain6b.workflowId}`).then(r => r.json());
        console.log(' builder file-read status', status.workflow.status);
        if (status.workflow.status === 'completed' || status.workflow.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 1000));
    }
    const chain6bFinal = await fetch(`${API}/api/builder/workflows/${chain6b.workflowId}`).then(r => r.json());
    const fileContent = chain6bFinal.workflow.context_json.variables?.fileContent;
    console.log(' file read result:', fileContent);
    if (typeof fileContent !== 'string' || !fileContent.includes('Written by builder')) throw new Error('file read failed');

    console.log('12c. builder workflow - api call');
    const chain6c = await fetch(`${API}/api/builder/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'api-call-test', input: 'ignored', steps: [{ type: 'api.call', url: 'http://api:3000/health', responseType: 'json', outputKey: 'healthCheck' }, { type: 'transform.template', template: 'health={{healthCheck.body.ok}}', outputKey: 'healthSummary' }] }) }).then(r => r.json());
    for (let i = 0; i < 30; i++) {
        const status = await fetch(`${API}/api/builder/workflows/${chain6c.workflowId}`).then(r => r.json());
        console.log(' builder api-call status', status.workflow.status);
        if (status.workflow.status === 'completed' || status.workflow.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 1000));
    }
    const chain6cFinal = await fetch(`${API}/api/builder/workflows/${chain6c.workflowId}`).then(r => r.json());
    const healthSummary = chain6cFinal.workflow.context_json.variables?.healthSummary;
    console.log(' api call result:', healthSummary);
    if (healthSummary !== 'health=true') throw new Error('api.call failed');

    console.log('13. channel demo');
    const channel = await fetch(`${API}/api/channel-demo/bootstrap`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ channelName: 'smoke-channel' }) }).then(r => r.json());
    console.log('channel', channel.workflowId);
    const pub = await fetch(`${API}/api/channel-demo/${channel.workflowId}/publish`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ audience: 'all', body: 'hello' }) }).then(r => r.json());
    console.log('pub', pub.message?.body || pub);
    const channelState = await fetch(`${API}/api/channel-demo/${channel.workflowId}`).then(r => r.json());
    if (!Array.isArray(channelState.messages) || channelState.messages.length !== 1) throw new Error('channel state missing message');
    if (!Array.isArray(channelState.projections?.customer) || channelState.projections.customer.length !== 1) throw new Error('channel customer projection failed');
    if (!Array.isArray(channelState.projections?.ops) || channelState.projections.ops.length !== 1) throw new Error('channel ops projection failed');
    if (!Array.isArray(channelState.projections?.audit) || channelState.projections.audit.length !== 1) throw new Error('channel audit projection failed');

    console.log('14. AI scenario - store code reviewer');
    const reviewerScenario = await fetch(`${API}/api/scenarios/store`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scenarioKey: 'test-reviewer', type: 'ai_assistant', context: { expertise: 'JavaScript' }, instructions: 'Review code' }) }).then(r => r.json());
    console.log(' scenario stored', reviewerScenario.scenarioKey);
    if (!reviewerScenario.workflowId) throw new Error('Scenario storage failed');

    console.log('15. query stored scenario by key');
    const queriedScenario = await fetch(`${API}/api/scenarios/test-reviewer`).then(r => r.json());
    console.log(' scenario retrieved', queriedScenario.context_json?.scenarioKey);
    if (queriedScenario.context_json?.scenarioKey !== 'test-reviewer') throw new Error('Scenario query failed');

    console.log('16. code analysis workflow');
    const codeAnalysis = await fetch(`${API}/api/code-analysis/create`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filePath: 'test.js', code: 'const x = 5; console.log(x);' }) }).then(r => r.json());
    console.log(' code workflow created', codeAnalysis.codeId);
    if (!codeAnalysis.workflowId) throw new Error('Code analysis creation failed');

    console.log('17. github repo ingestion');
    const githubRepo = await fetch(`${API}/api/github-repo/ingest`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ owner: 'testuser', repo: 'testrepo', description: 'Test repo' }) }).then(r => r.json());
    console.log(' github repo ingested', githubRepo.repoId);
    if (!githubRepo.workflowId) throw new Error('GitHub ingestion failed');

    console.log('18. codebase analysis - multi-file project');
    const codebaseResult = await fetch(`${API}/api/codebase/analyze`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
            projectId: 'test-project',
            projectName: 'Test Project',
            metadata: { language: 'JavaScript', framework: 'Node.js' },
            files: [
                { path: 'src/index.js', content: 'const express = require("express");\nconst app = express();\napp.listen(3000);' },
                { path: 'src/db.js', content: 'async function connect() { return null; }\nmodule.exports = { connect };' },
                { path: 'README.md', content: '# Test Project\nThis is a test project for codebase analysis.' }
            ]
        })
    }).then(r => r.json());
    console.log(' codebase analyzed', codebaseResult.projectId, `${codebaseResult.fileCount} files`);
    if (!codebaseResult.workflowId) throw new Error('Codebase analysis failed');

    console.log('19. query codebase by projectId');
    const codebaseQuery = await fetch(`${API}/api/codebase/test-project`).then(r => r.json());
    console.log(' codebase retrieved', codebaseQuery.context_json?.projectName, `${codebaseQuery.context_json?.fileCount} files`);
    if (codebaseQuery.context_json?.projectId !== 'test-project') throw new Error('Codebase query failed');

    console.log('20. query codebase file by projectId/fileId');
    const fileQuery = await fetch(`${API}/api/codebase/test-project/file-0`).then(r => r.json());
    console.log(' file retrieved', fileQuery.path || 'unknown', `${fileQuery.size} bytes`);
    if (!fileQuery.fileId) throw new Error('File query failed');

    console.log('21. builder workflow - parallel group with shared context');
    const chain7 = await fetch(`${API}/api/builder/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            name: 'parallel-context-test',
            input: 'review orchestrator state',
            variables: { priority: 'high' },
            references: [{ type: 'db', name: 'accounts', query: 'SELECT COUNT(*) FROM accounts' }],
            docs: [{ key: 'starter', content: 'initial shared context' }],
            steps: [
                { type: 'transform.template', template: '{{input}} | {{priority}}', outputKey: 'brief' },
                {
                    type: 'parallel.group',
                    outputKey: 'parallel',
                    branches: [
                        {
                            name: 'branch_a',
                            steps: [
                                { type: 'transform.template', template: 'A: {{brief}}', outputKey: 'branchAResult' }
                            ]
                        },
                        {
                            name: 'branch_b',
                            steps: [
                                { type: 'transform.template', template: 'B: {{brief}}', outputKey: 'branchBResult' }
                            ]
                        }
                    ]
                },
                {
                    type: 'context.merge',
                    target: 'sharedDocs',
                    value: [{ key: 'post-run', content: 'Merged {{brief}}' }],
                    outputKey: 'docUpdate'
                }
            ]
        })
    }).then(r => r.json());
    for (let i = 0; i < 30; i++) {
        const status = await fetch(`${API}/api/builder/workflows/${chain7.workflowId}`).then(r => r.json());
        console.log(' builder parallel status', status.workflow.status);
        if (status.workflow.status === 'completed' || status.workflow.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 1000));
    }
    const chain7Final = await fetch(`${API}/api/builder/workflows/${chain7.workflowId}`).then(r => r.json());
    const branchAResult = chain7Final.workflow.context_json.variables?.branchAResult;
    const branchBResult = chain7Final.workflow.context_json.variables?.branchBResult;
    const sharedDocs = chain7Final.workflow.context_json.sharedDocs || [];
    console.log(' parallel results:', branchAResult, branchBResult, sharedDocs.length);
    if (!branchAResult || !branchBResult) throw new Error('parallel group failed');
    if (sharedDocs.length < 2) throw new Error('shared docs merge failed');

    console.log('22. builder workflow - session records and observer snapshot');
    const chain8 = await fetch(`${API}/api/builder/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            name: 'observer-session-record-test',
            input: 'refresh dashboard',
            steps: [
                { type: 'db.test_connection', label: 'runtime-db', outputKey: 'dbHealth' },
                { type: 'output.shape', shape: { headline: 'Dashboard {{input}}', dbOk: '{{dbHealth.ok}}' }, setAsOutput: true, outputKey: 'viewModel' },
                { type: 'session.record', kind: 'ui-feed', sourceKey: 'viewModel', outputKey: 'uiRecord' }
            ]
        })
    }).then(r => r.json());
    for (let i = 0; i < 30; i++) {
        const status = await fetch(`${API}/api/builder/workflows/${chain8.workflowId}`).then(r => r.json());
        console.log(' builder observer status', status.workflow.status);
        if (status.workflow.status === 'completed' || status.workflow.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 1000));
    }
    const observer = await fetch(`${API}/api/workflows/${chain8.workflowId}/observer`).then(r => r.json());
    if (!Array.isArray(observer.intents) || observer.intents.length < 1) throw new Error('observer snapshot intents missing');
    if (!Array.isArray(observer.events) || observer.events.length < 1) throw new Error('observer snapshot events missing');
    if (!Array.isArray(observer.sessionRecords) || observer.sessionRecords.length < 1) throw new Error('observer snapshot session records missing');
    if (!String(observer.context.output?.headline || '').includes('Dashboard')) throw new Error('observer snapshot shaped output missing');

    console.log('23. session kernel - create shared approval session');
    const sessionCreate = await fetch(`${API}/api/session-kernel/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            name: 'Smoke approval session',
            createdBy: 'customer-1',
            request: {
                customerName: 'Taylor',
                merchant: 'Acme Supplies',
                amountCents: 12345,
                requestText: 'Please approve this purchase.'
            }
        })
    }).then((r) => r.json());
    const sessionId = sessionCreate.workflowId;
    if (!sessionId) throw new Error('session creation failed');

    const participants = await fetch(`${API}/api/session-kernel/sessions/${sessionId}/participants`).then((r) => r.json());
    if (!Array.isArray(participants.participants) || participants.participants.length < 2) throw new Error('session participants missing');

    console.log('23b. session kernel - durable connection subscriptions and observer recovery');
    const customerParticipant = participants.participants.find((participant) => participant.observer_id === 'customer-1');
    const opsParticipant = participants.participants.find((participant) => participant.observer_id === 'ops-1');
    if (!customerParticipant || !opsParticipant) throw new Error('expected customer and ops participants');

    const customerConnection = await fetch(`${API}/api/session-kernel/sessions/${sessionId}/subscriptions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            observerId: 'customer-1',
            observerRole: 'customer',
            connectionId: 'browser-tab-customer-1',
            view: 'customer-shell',
            transport: 'sse'
        })
    }).then((r) => r.json());
    if (customerConnection.connection_id !== 'browser-tab-customer-1') throw new Error('customer connection subscription missing');
    if (customerConnection.participant_id !== customerParticipant.id) throw new Error('customer connection should attach to participant');

    const recoveredCustomer = await fetch(`${API}/api/session-kernel/sessions/${sessionId}/observe?connectionId=browser-tab-customer-1&view=customer-shell`).then((r) => r.json());
    if (recoveredCustomer.observerId !== 'customer-1') throw new Error('connection-based observer recovery failed');
    if (recoveredCustomer.intentSurface.observer.participantId !== customerParticipant.id) throw new Error('connection-based observer should expose participantId');
    if (recoveredCustomer.projection.screen.id !== 'customer-request') throw new Error('connection-based customer projection incorrect');

    const anonymousObserver = await fetch(`${API}/api/session-kernel/sessions/${sessionId}/observe?connectionId=wallboard-1&view=wallboard`).then((r) => r.json());
    if (anonymousObserver.intentSurface.intents.length !== 0) throw new Error('anonymous connection should be read-only');
    if (anonymousObserver.intentSurface.observer.observerKind !== 'connection') throw new Error('anonymous connection observer kind incorrect');
    if (!String(anonymousObserver.observerId || '').startsWith('connection:wallboard-1')) throw new Error('anonymous connection observer id incorrect');

    const customerSnapshot1 = await fetch(`${API}/api/workflows/${sessionId}/affordances?observerId=customer-1&includeHistory=true`).then((r) => r.json());
    const opsSnapshot1 = await fetch(`${API}/api/workflows/${sessionId}/affordances?observerId=ops-1&includeHistory=true`).then((r) => r.json());
    if (customerSnapshot1.projection.screen.id !== 'customer-request') throw new Error('customer screen incorrect');
    if (opsSnapshot1.projection.screen.id !== 'ops-review') throw new Error('ops screen incorrect');
    if (customerSnapshot1.intentSurface.intents.some((intent) => intent.intentKey === 'session.approval.request_info')) throw new Error('customer should not receive ops request_info');
    if (!opsSnapshot1.intentSurface.intents.some((intent) => intent.intentKey === 'session.approval.request_info')) throw new Error('ops request_info intent missing');
    if (!opsSnapshot1.intentSurface.intents[0]?.execution?.href) throw new Error('session affordance execution contract missing');

    console.log('24. session kernel - ops requests more info');
    const requestInfo = await fetch(`${API}/api/session-kernel/sessions/${sessionId}/intents/session.approval.request_info`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            participantId: opsParticipant.id,
            inputs: {
                question: 'Can you explain the business purpose?',
                internalNote: 'Need budget clarity'
            }
        })
    }).then((r) => r.json());
    if (!requestInfo.intentId) throw new Error('request_info intent not queued');

    const customerAfterInfo = await waitFor(async () => {
        const snapshot = await fetch(`${API}/api/session-kernel/sessions/${sessionId}/observer?observerId=customer-1`).then((r) => r.json());
        return snapshot.projection.summary.status === 'waiting_for_customer' ? snapshot : null;
    }, { label: 'customer waiting_for_customer projection' });
    if (!customerAfterInfo.intentSurface.intents.some((intent) => intent.intentKey === 'session.approval.provide_info')) throw new Error('customer provide_info intent missing');

    const opsAfterInfo = await fetch(`${API}/api/session-kernel/sessions/${sessionId}/observer?observerId=ops-1`).then((r) => r.json());
    const opsTunnelFields = opsAfterInfo.projection.screen.blocks.find((block) => block.key === 'tunnel-summary')?.fields || [];
    if (!opsTunnelFields.some((field) => field.label === 'Phase' && field.value === 'waiting_for_customer')) throw new Error('ops tunnel phase not updated');

    console.log('25. session kernel - customer provides info');
    const provideInfo = await fetch(`${API}/api/session-kernel/sessions/${sessionId}/intents/session.approval.provide_info`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            observerId: 'customer-1',
            inputs: {
                response: 'This purchase is for the Q2 launch demo environment.'
            }
        })
    }).then((r) => r.json());
    if (!provideInfo.intentId) throw new Error('provide_info intent not queued');

    const opsAfterResponse = await waitFor(async () => {
        const snapshot = await fetch(`${API}/api/session-kernel/sessions/${sessionId}/observer?observerId=ops-1`).then((r) => r.json());
        return snapshot.projection.summary.status === 'info_provided' ? snapshot : null;
    }, { label: 'ops info_provided projection' });
    if (!opsAfterResponse.intentSurface.intents.some((intent) => intent.intentKey === 'session.approval.approve')) throw new Error('ops approve intent missing');

    console.log('26. session kernel - ops approves request');
    const approve = await fetch(`${API}/api/session-kernel/sessions/${sessionId}/intents/session.approval.approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            observerId: 'ops-1',
            inputs: {
                reason: 'Budget purpose confirmed.'
            }
        })
    }).then((r) => r.json());
    if (!approve.intentId) throw new Error('approve intent not queued');

    const finalCustomer = await waitFor(async () => {
        const snapshot = await fetch(`${API}/api/session-kernel/sessions/${sessionId}/observer?observerId=customer-1`).then((r) => r.json());
        return snapshot.projection.summary.status === 'approved' ? snapshot : null;
    }, { label: 'approved customer projection' });
    const finalOps = await fetch(`${API}/api/session-kernel/sessions/${sessionId}/observer?observerId=ops-1`).then((r) => r.json());
    if (finalCustomer.projection.summary.closed !== true) throw new Error('customer approved session should be closed');
    if (!finalOps.intentSurface.intents.some((intent) => intent.intentKey === 'session.close')) throw new Error('ops close intent missing');

    const history = await fetch(`${API}/api/session-kernel/sessions/${sessionId}/history`).then((r) => r.json());
    if (!Array.isArray(history.receipts) || history.receipts.length < 4) throw new Error('session receipts missing');
    if (!Array.isArray(history.checkpoints) || history.checkpoints.length < 4) throw new Error('session checkpoints missing');
    if (!Array.isArray(history.events) || !history.events.some((event) => event.type === 'session.transitioned')) throw new Error('session transition event missing');

    const subscriptions = await fetch(`${API}/api/session-kernel/sessions/${sessionId}/subscriptions`).then((r) => r.json());
    if (!Array.isArray(subscriptions.subscriptions) || subscriptions.subscriptions.length < 2) throw new Error('session subscriptions missing');
    if (!subscriptions.subscriptions.some((subscription) => subscription.connection_id === 'browser-tab-customer-1' && subscription.participant_id === customerParticipant.id)) throw new Error('customer connection subscription was not persisted');
    if (!subscriptions.subscriptions.some((subscription) => subscription.connection_id === 'wallboard-1' && subscription.observer_kind === 'connection')) throw new Error('anonymous connection subscription was not persisted');

    console.log('all tests passed');
}

main().catch((err) => { console.error(err); process.exit(1); });
