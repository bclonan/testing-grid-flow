import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { GridEngine } from './index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REGISTRY_PATH = path.join(__dirname, 'grid-research-registry.json');

function stringifyBufferParts(parts) {
  return Buffer.concat(parts.filter(Boolean));
}

function createZipFixture(entries = ['alpha.txt', 'beta.json']) {
  const pieces = [];
  for (const entry of entries) {
    pieces.push(Buffer.from('504b0304', 'hex'));
    pieces.push(Buffer.from(entry, 'utf8'));
  }
  pieces.push(Buffer.from('504b0102', 'hex'));
  pieces.push(Buffer.from(entries.join('|'), 'utf8'));
  return stringifyBufferParts(pieces);
}

function createPngFixture(width, height) {
  const buffer = Buffer.alloc(33);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(buffer, 0);
  buffer.writeUInt32BE(13, 8);
  buffer.write('IHDR', 12, 'ascii');
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}

function createPdfFixture(title, pageCount = 2) {
  return Buffer.from(
    `%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n${Array.from({ length: pageCount }, (_, index) => `${index + 2} 0 obj\n<< /Type /Page >>\nendobj`).join('\n')}\nstream\n${title}\nendstream\n%%EOF`,
    'utf8'
  );
}

function createWavFixture({ channels = 2, sampleRate = 44100, bitsPerSample = 16, dataBytes = 64 } = {}) {
  const buffer = Buffer.alloc(44 + dataBytes);
  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * channels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(channels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataBytes, 40);
  for (let index = 44; index < buffer.length; index += 1) buffer[index] = index % 255;
  return buffer;
}

function createMp4Fixture(label) {
  return Buffer.concat([
    Buffer.from([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
      0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00,
      0x6d, 0x70, 0x34, 0x32, 0x69, 0x73, 0x6f, 0x6d
    ]),
    Buffer.from('moovtrakmdia', 'ascii'),
    Buffer.from(label, 'utf8')
  ]);
}

function createMixedSnapshotFixture(tag) {
  return Buffer.from(JSON.stringify({
    snapshot: tag,
    files: [
      { path: 'src/index.js', hash: `${tag}-a`, bytes: 1823 },
      { path: 'src/runtime.js', hash: `${tag}-b`, bytes: 9182 },
      { path: 'assets/logo.png', hash: `${tag}-c`, bytes: 4096 }
    ]
  }), 'utf8');
}

function createCorpusFixtures() {
  const repeatedSegment = 'A'.repeat(1024) + 'B'.repeat(1024) + 'A'.repeat(1024);
  return [
    {
      corpusId: 'plain-text',
      family: 'text',
      contentType: 'text/plain',
      fileName: 'notes.txt',
      base: Buffer.from(`Runtime Grid\n${repeatedSegment}\nintent -> observe -> replay`, 'utf8'),
      variant: Buffer.from(`Runtime Grid\n${repeatedSegment}\nintent -> observe -> replay\noperator note`, 'utf8'),
      holdout: false
    },
    {
      corpusId: 'structured-json',
      family: 'json',
      contentType: 'application/json',
      fileName: 'payload.json',
      base: Buffer.from(JSON.stringify({ ok: true, items: [1, 2, 3], nested: { mode: 'baseline', chunking: 'fixed' } }), 'utf8'),
      variant: Buffer.from(JSON.stringify({ ok: true, items: [1, 2, 3, 4], nested: { mode: 'candidate', chunking: 'content-defined' } }), 'utf8'),
      holdout: false
    },
    {
      corpusId: 'source-bundle',
      family: 'source',
      contentType: 'text/javascript',
      fileName: 'app.js',
      base: Buffer.from(`export function run(){\n  return "${repeatedSegment.slice(0, 512)}";\n}\n`, 'utf8'),
      variant: Buffer.from(`export function run(){\n  return "${repeatedSegment.slice(0, 512)}";\n}\nexport const mode = "production";\n`, 'utf8'),
      holdout: false
    },
    {
      corpusId: 'pdf-like',
      family: 'pdf',
      contentType: 'application/pdf',
      fileName: 'report.pdf',
      base: createPdfFixture('Grid Report Baseline', 2),
      variant: createPdfFixture('Grid Report Candidate', 3),
      holdout: true
    },
    {
      corpusId: 'archive-like',
      family: 'archive',
      contentType: 'application/zip',
      fileName: 'bundle.zip',
      base: createZipFixture(['alpha.txt', 'beta.json', 'gamma.css']),
      variant: createZipFixture(['alpha.txt', 'beta.json', 'gamma.css', 'delta.png']),
      holdout: true
    },
    {
      corpusId: 'image-fixture',
      family: 'image',
      contentType: 'image/png',
      fileName: 'sprite.png',
      base: createPngFixture(320, 180),
      variant: createPngFixture(320, 200),
      holdout: false
    },
    {
      corpusId: 'audio-fixture',
      family: 'audio',
      contentType: 'audio/wav',
      fileName: 'tone.wav',
      base: createWavFixture({ dataBytes: 96 }),
      variant: createWavFixture({ dataBytes: 128 }),
      holdout: true
    },
    {
      corpusId: 'video-fixture',
      family: 'video',
      contentType: 'video/mp4',
      fileName: 'clip.mp4',
      base: createMp4Fixture('baseline-video-fixture'),
      variant: createMp4Fixture('candidate-video-fixture'),
      holdout: false
    },
    {
      corpusId: 'mixed-snapshot',
      family: 'mixed',
      contentType: 'application/json',
      fileName: 'snapshot.json',
      base: createMixedSnapshotFixture('baseline'),
      variant: createMixedSnapshotFixture('candidate'),
      holdout: false
    },
    {
      corpusId: 'pathological-random',
      family: 'pathological',
      contentType: 'application/octet-stream',
      fileName: 'random.bin',
      base: Buffer.from(Array.from({ length: 2048 }, (_, index) => (index * 73) % 251)),
      variant: Buffer.from(Array.from({ length: 2048 }, (_, index) => (index * 79) % 251)),
      holdout: true
    },
    {
      corpusId: 'tiny-file',
      family: 'pathological',
      contentType: 'application/octet-stream',
      fileName: 'tiny.bin',
      base: Buffer.from([7]),
      variant: Buffer.from([7, 8]),
      holdout: false
    },
    {
      corpusId: 'repeated-bytes',
      family: 'pathological',
      contentType: 'application/octet-stream',
      fileName: 'repeat.bin',
      base: Buffer.from('Z'.repeat(8192), 'utf8'),
      variant: Buffer.concat([Buffer.from('Z'.repeat(4096), 'utf8'), Buffer.from('Y'.repeat(64), 'utf8'), Buffer.from('Z'.repeat(4032), 'utf8')]),
      holdout: false
    }
  ];
}

function calculateSharedChunkBytes(leftEnvelope, rightEnvelope) {
  const leftChunks = new Map((leftEnvelope.chunkPlan.uniqueChunks || []).map((chunk) => [chunk.hash, Number(chunk.byteLength || 0)]));
  const rightChunks = new Map((rightEnvelope.chunkPlan.uniqueChunks || []).map((chunk) => [chunk.hash, Number(chunk.byteLength || 0)]));
  let sharedBytes = 0;
  for (const [hash, byteLength] of leftChunks.entries()) {
    if (rightChunks.has(hash)) {
      sharedBytes += Math.min(byteLength, rightChunks.get(hash) || 0);
    }
  }
  return sharedBytes;
}

function buildChunkingPairMetrics(leftEnvelope, rightEnvelope) {
  const sharedBytes = calculateSharedChunkBytes(leftEnvelope, rightEnvelope);
  return {
    leftChunkCount: leftEnvelope.chunkPlan.stats.chunkCount,
    rightChunkCount: rightEnvelope.chunkPlan.stats.chunkCount,
    leftUniqueChunkCount: leftEnvelope.chunkPlan.stats.uniqueChunkCount,
    rightUniqueChunkCount: rightEnvelope.chunkPlan.stats.uniqueChunkCount,
    sharedUniqueByteLength: sharedBytes,
    sharedUniqueByteRatioLeft: leftEnvelope.byteLength ? Number((sharedBytes / leftEnvelope.byteLength).toFixed(4)) : 0,
    sharedUniqueByteRatioRight: rightEnvelope.byteLength ? Number((sharedBytes / rightEnvelope.byteLength).toFixed(4)) : 0
  };
}

function summarizeCorpusFamilyCoverage(corpusResults = []) {
  return [...new Set(corpusResults.filter((entry) => entry.passed).map((entry) => entry.family))];
}

function countHoldoutPasses(corpusResults = []) {
  return corpusResults.filter((entry) => entry.holdout && entry.passed).length;
}

export async function readGridResearchRegistry() {
  return JSON.parse(await fs.readFile(REGISTRY_PATH, 'utf8'));
}

export function getGridResearchCorpusFixtures() {
  return createCorpusFixtures();
}

export async function runGridResearchSweep({ registry = null } = {}) {
  const resolvedRegistry = registry || await readGridResearchRegistry();
  const grid = new GridEngine();
  const corpora = getGridResearchCorpusFixtures();

  const contentDefinedCorpusResults = corpora.map((corpus) => {
    const baselineLeft = grid.buildStorageEnvelope(corpus.base, {
      chunkSize: 4096,
      chunkingAlgorithm: 'fixed',
      sampleBytes: Math.min(corpus.base.length, 8192)
    });
    const baselineRight = grid.buildStorageEnvelope(corpus.variant, {
      chunkSize: 4096,
      chunkingAlgorithm: 'fixed',
      sampleBytes: Math.min(corpus.variant.length, 8192)
    });
    const candidateLeft = grid.buildStorageEnvelope(corpus.base, {
      chunkSize: 4096,
      chunkingAlgorithm: 'content-defined',
      sampleBytes: Math.min(corpus.base.length, 8192)
    });
    const candidateRight = grid.buildStorageEnvelope(corpus.variant, {
      chunkSize: 4096,
      chunkingAlgorithm: 'content-defined',
      sampleBytes: Math.min(corpus.variant.length, 8192)
    });
    const baselineMetrics = buildChunkingPairMetrics(baselineLeft, baselineRight);
    const candidateMetrics = buildChunkingPairMetrics(candidateLeft, candidateRight);
    const reuseGain = Number((candidateMetrics.sharedUniqueByteRatioLeft - baselineMetrics.sharedUniqueByteRatioLeft).toFixed(4));
    return {
      corpusId: corpus.corpusId,
      family: corpus.family,
      holdout: corpus.holdout,
      baseline: baselineMetrics,
      candidate: candidateMetrics,
      reuseGain,
      replayExact: candidateLeft.stateHash === grid.hashBuffer(corpus.base) && candidateRight.stateHash === grid.hashBuffer(corpus.variant),
      passed: reuseGain > 0 && candidateMetrics.sharedUniqueByteLength >= baselineMetrics.sharedUniqueByteLength
    };
  });

  const streamedCorpusResults = [];
  for (const corpus of corpora) {
    const buffered = grid.buildStorageEnvelope(corpus.base, {
      chunkSize: 4096,
      chunkingAlgorithm: 'content-defined',
      sampleBytes: Math.min(corpus.base.length, 8192)
    });
    const streamed = await grid.buildStorageEnvelopeFromStream(Readable.from(corpus.base), {
      chunkSize: 4096,
      chunkingAlgorithm: 'content-defined',
      sampleBytes: Math.min(corpus.base.length, 8192)
    });
    streamedCorpusResults.push({
      corpusId: corpus.corpusId,
      family: corpus.family,
      holdout: corpus.holdout,
      bufferedHash: buffered.stateHash,
      streamedHash: streamed.stateHash,
      bufferedChunkCount: buffered.chunkPlan.stats.chunkCount,
      streamedChunkCount: streamed.chunkPlan.stats.chunkCount,
      sampleWindowBytes: streamed.graph.stats.sampledByteLength,
      passed: buffered.stateHash === streamed.stateHash && buffered.chunkPlan.stats.chunkCount === streamed.chunkPlan.stats.chunkCount
    });
  }

  const overlayCorpusResults = corpora.map((corpus) => {
    const overlay = grid.buildFormatOverlay(corpus.base, {
      contentType: corpus.contentType,
      fileName: corpus.fileName
    });
    const usefulKeys = Object.keys(overlay).filter((key) => !['family', 'byteLength', 'hexHead', 'valid'].includes(key) && overlay[key] != null && overlay[key] !== 0 && overlay[key] !== false);
    return {
      corpusId: corpus.corpusId,
      family: corpus.family,
      holdout: corpus.holdout,
      overlay,
      passed: usefulKeys.length > 0
    };
  });

  const latticeCorpusResults = corpora.map((corpus) => {
    const envelope = grid.buildStorageEnvelope(corpus.base, {
      chunkSize: 4096,
      chunkingAlgorithm: 'content-defined',
      sampleBytes: Math.min(corpus.base.length, 8192)
    });
    const rebuiltPoints = grid.rebuildPointsFromRelativeRgbdLattice(envelope.graph.relativeLattice);
    const absolutePoints = grid.encodeBuffer(corpus.base.subarray(0, Math.min(corpus.base.length, 8192)), { chunkSize: 256 }).points;
    return {
      corpusId: corpus.corpusId,
      family: corpus.family,
      holdout: corpus.holdout,
      sampledRepresentationRatio: envelope.byteLength ? Number((envelope.graph.stats.sampledRepresentationByteLength / envelope.byteLength).toFixed(4)) : 0,
      relativeDeltaCount: envelope.graph.relativeLattice?.stats?.deltaCount || 0,
      rebuildSampleExact: JSON.stringify(rebuiltPoints) === JSON.stringify(absolutePoints),
      passed: JSON.stringify(rebuiltPoints) === JSON.stringify(absolutePoints) && envelope.graph.stats.sampledRepresentationByteLength > 0
    };
  });

  const resultsByExperiment = {
    content_defined_chunking_v2: {
      baselineExperimentId: 'fixed_chunking_baseline_v1',
      corpusResults: contentDefinedCorpusResults,
      summary: {
        passCount: contentDefinedCorpusResults.filter((entry) => entry.passed).length,
        holdoutPassCount: countHoldoutPasses(contentDefinedCorpusResults),
        coveredFamilies: summarizeCorpusFamilyCoverage(contentDefinedCorpusResults)
      }
    },
    streamed_zero_copy_envelope_v1: {
      baselineExperimentId: 'fixed_chunking_baseline_v1',
      corpusResults: streamedCorpusResults,
      summary: {
        passCount: streamedCorpusResults.filter((entry) => entry.passed).length,
        holdoutPassCount: countHoldoutPasses(streamedCorpusResults),
        maxSampleWindowBytes: Math.max(...streamedCorpusResults.map((entry) => entry.sampleWindowBytes), 0)
      }
    },
    relative_rgbd_overlay_v1: {
      baselineExperimentId: 'fixed_chunking_baseline_v1',
      corpusResults: latticeCorpusResults,
      summary: {
        passCount: latticeCorpusResults.filter((entry) => entry.passed).length,
        holdoutPassCount: countHoldoutPasses(latticeCorpusResults),
        meanSampledRepresentationRatio: Number((
          latticeCorpusResults.reduce((sum, entry) => sum + entry.sampledRepresentationRatio, 0) / Math.max(latticeCorpusResults.length, 1)
        ).toFixed(4))
      }
    },
    format_overlay_pack_v1: {
      baselineExperimentId: 'fixed_chunking_baseline_v1',
      corpusResults: overlayCorpusResults,
      summary: {
        passCount: overlayCorpusResults.filter((entry) => entry.passed).length,
        holdoutPassCount: countHoldoutPasses(overlayCorpusResults),
        coveredFamilies: summarizeCorpusFamilyCoverage(overlayCorpusResults),
        overlayFamilyCount: [...new Set(overlayCorpusResults.map((entry) => entry.overlay.family))].length
      }
    }
  };

  const experimentResults = resolvedRegistry.experiments.map((experiment) => {
    const computed = resultsByExperiment[experiment.experimentId] || null;
    const pass = computed
      ? (
        experiment.experimentId === 'content_defined_chunking_v2'
          ? computed.summary.passCount >= 3 && computed.summary.holdoutPassCount >= 1
          : experiment.experimentId === 'streamed_zero_copy_envelope_v1'
            ? computed.summary.passCount === computed.corpusResults.length
            : experiment.experimentId === 'format_overlay_pack_v1'
              ? computed.summary.coveredFamilies.length >= 6
              : computed.summary.passCount === computed.corpusResults.length
      )
      : null;

    return {
      ...experiment,
      status: computed
        ? (pass
          ? experiment.lane === 'production_lane'
            ? 'accepted'
            : 'visualization-only'
          : 'running')
        : experiment.status,
      pass,
      results: computed
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    resultVersion: 1,
    registryVersion: resolvedRegistry.version,
    primaryGoal: resolvedRegistry.primaryGoal,
    corpora: corpora.map(({ corpusId, family, contentType, fileName, holdout }) => ({ corpusId, family, contentType, fileName, holdout })),
    experiments: experimentResults,
    summary: {
      acceptedProductionExperiments: experimentResults.filter((entry) => entry.lane === 'production_lane' && entry.status === 'accepted').map((entry) => entry.experimentId),
      visualizationOnlyExperiments: experimentResults.filter((entry) => entry.status === 'visualization-only').map((entry) => entry.experimentId),
      runningExperiments: experimentResults.filter((entry) => entry.status === 'running').map((entry) => entry.experimentId),
      rejectedExperiments: experimentResults.filter((entry) => entry.status === 'rejected').map((entry) => entry.experimentId)
    }
  };
}
