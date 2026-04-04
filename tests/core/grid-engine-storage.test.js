import { GridEngine } from '../../packages/grid-engine/src/index.js';
import { runGridResearchSweep, readGridResearchRegistry } from '../../packages/grid-engine/src/research.js';
import { Readable } from 'node:stream';

describe('grid storage graph encoding', () => {
  test('encodes bytes into compressed points and replays the same state hash', () => {
    const grid = new GridEngine();
    const source = Buffer.from('grid substrate replay check', 'utf8');

    const encoded = grid.encodeBuffer(source, { chunkSize: 16 });
    const replay = grid.decodeBufferFromCompressed(encoded.compressedPoints);

    expect(encoded.stateHash).toBe(replay.stateHash);
    expect(replay.utf8).toContain('grid substrate replay check');
    expect(encoded.stats.byteLength).toBe(source.length);
    expect(encoded.stats.generatorCount).toBeGreaterThan(0);
    expect(encoded.compressedPoints.length).toBeGreaterThan(0);
  });

  test('builds a lossless chunk manifest and NDJSON export for arbitrary bytes', () => {
    const grid = new GridEngine();
    const source = Buffer.from([0, 1, 2, 3, 250, 251, 252, 253, 254, 255, 0, 1, 2, 3]);

    const envelope = grid.buildStorageEnvelope(source, {
      chunkSize: 4,
      chunkingAlgorithm: 'fixed',
      sampleBytes: 14
    });
    const ndjson = grid.exportStorageEnvelopeNdjson(envelope, { fileName: 'bytes.bin' });

    expect(envelope.chunkPlan.stats.chunkCount).toBe(4);
    expect(envelope.chunkPlan.stats.uniqueChunkCount).toBeGreaterThan(1);
    expect(envelope.graph.stats.byteLength).toBe(source.length);
    expect(ndjson).toContain('"type":"manifest"');
    expect(ndjson).toContain('"type":"chunk"');
    expect(ndjson).toContain('"type":"generator"');
  });

  test('rebuilds sampled points from the relative RGBD lattice', () => {
    const grid = new GridEngine();
    const source = Buffer.from('Relative RGBD lattice replay works across sampled points', 'utf8');

    const envelope = grid.buildStorageEnvelope(source, { chunkSize: 8, sampleBytes: source.length });
    const rebuilt = grid.rebuildPointsFromRelativeRgbdLattice(envelope.graph.relativeLattice);

    expect(rebuilt).toEqual(grid.encodeBuffer(source, { chunkSize: 8 }).points);
    expect(envelope.graph.stats.sampledRelativeDeltaCount).toBeGreaterThan(0);
  });

  test.each([
    ['plain-text', Buffer.from('hello world from runtime grid', 'utf8')],
    ['json', Buffer.from(JSON.stringify({ ok: true, items: [1, 2, 3], nested: { mode: 'test' } }), 'utf8')],
    ['svg-like', Buffer.from('<svg><rect width="10" height="10" fill="#00ff88" /></svg>', 'utf8')],
    ['binary', Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 3, 250, 251, 252, 253, 254, 255])]
  ])('preserves integrity across %s payloads', (_name, source) => {
    const grid = new GridEngine();
    const envelope = grid.buildStorageEnvelope(source, { chunkSize: 8, sampleBytes: source.length });
    const ndjson = grid.exportStorageEnvelopeNdjson(envelope, { fileName: `${_name}.bin` });
    const rebuiltPoints = grid.rebuildPointsFromRelativeRgbdLattice(envelope.graph.relativeLattice);
    const encoded = grid.encodeBuffer(source, { chunkSize: 8 });

    expect(envelope.stateHash).toBe(grid.hashBuffer(source));
    expect(rebuiltPoints).toEqual(encoded.points);
    expect(ndjson).toContain('"type":"basis"');
    expect(ndjson).toContain('"type":"delta"');
    expect(envelope.chunkPlan.stats.chunkCount).toBeGreaterThan(0);
  });

  test('supports content-defined chunking metadata', () => {
    const grid = new GridEngine();
    const source = Buffer.from('A'.repeat(4096) + 'B'.repeat(4096) + 'A'.repeat(4096), 'utf8');

    const envelope = grid.buildStorageEnvelope(source, {
      chunkSize: 2048,
      chunkingAlgorithm: 'content-defined',
      sampleBytes: 2048
    });

    expect(envelope.graph.stats.chunkingAlgorithm).toBe('content-defined');
    expect(envelope.graph.stats.chunkCount).toBeGreaterThan(0);
    expect(envelope.graph.stats.minChunkSize).toBeGreaterThan(0);
    expect(envelope.graph.stats.maxChunkSize).toBeGreaterThanOrEqual(envelope.graph.stats.chunkSize);
  });

  test('renders a reusable SVG visual artifact from the same storage envelope', () => {
    const grid = new GridEngine();
    const source = Buffer.from('visual artifact substrate example', 'utf8');

    const envelope = grid.buildStorageEnvelope(source, {
      chunkSize: 1024,
      chunkingAlgorithm: 'content-defined',
      sampleBytes: source.length
    });
    const svg = grid.renderStorageEnvelopeSvg(envelope, {
      fileName: 'visual.txt',
      contentType: 'text/plain'
    });

    expect(svg).toContain('<svg');
    expect(svg).toContain('Grid Storage Visual Artifact');
    expect(svg).toContain(envelope.stateHash);
    expect(svg).toContain('Relative RGBD lattice');
  });

  test('suppresses utf8 previews for binary payloads with control characters', () => {
    const grid = new GridEngine();
    const source = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);

    const envelope = grid.buildStorageEnvelope(source, { chunkSize: 8, sampleBytes: source.length });

    expect(envelope.preview.utf8).toBe('');
    expect(envelope.preview.isTextLike).toBe(false);
  });

  test('builds family-aware overlays for text, json, image, media, archive, and pdf payloads', () => {
    const grid = new GridEngine();
    const png = Buffer.alloc(33);
    Buffer.from('89504e470d0a1a0a', 'hex').copy(png, 0);
    png.writeUInt32BE(13, 8);
    png.write('IHDR', 12, 'ascii');
    png.writeUInt32BE(320, 16);
    png.writeUInt32BE(180, 20);
    const mp4 = Buffer.concat([
      Buffer.from([
        0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
        0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00,
        0x6d, 0x70, 0x34, 0x32, 0x69, 0x73, 0x6f, 0x6d
      ]),
      Buffer.from('moovtrakmdia', 'ascii')
    ]);
    const zip = Buffer.concat([Buffer.from('504b0304', 'hex'), Buffer.from('alpha.txt', 'utf8'), Buffer.from('504b0102', 'hex')]);
    const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Page >>\nendobj\n%%EOF', 'utf8');

    expect(grid.buildFormatOverlay(Buffer.from('alpha\n\nbeta', 'utf8'), { contentType: 'text/plain' })).toMatchObject({ family: 'text', lineCount: 3 });
    expect(grid.buildFormatOverlay(Buffer.from(JSON.stringify({ ok: true, nested: { value: 1 } }), 'utf8'), { contentType: 'application/json' })).toMatchObject({ family: 'json', valid: true });
    expect(grid.buildFormatOverlay(png, { contentType: 'image/png' })).toMatchObject({ family: 'image', width: 320, height: 180 });
    expect(grid.buildFormatOverlay(mp4, { contentType: 'video/mp4' })).toMatchObject({ family: 'media', format: 'mp4' });
    expect(grid.buildFormatOverlay(zip, { contentType: 'application/zip' })).toMatchObject({ family: 'archive', format: 'zip' });
    expect(grid.buildFormatOverlay(pdf, { contentType: 'application/pdf' })).toMatchObject({ family: 'pdf', format: 'pdf' });
  });

  test('streamed storage envelope matches buffered content-defined envelope', async () => {
    const grid = new GridEngine();
    const source = Buffer.from('streamed envelope parity '.repeat(200), 'utf8');

    const buffered = grid.buildStorageEnvelope(source, {
      chunkSize: 4096,
      chunkingAlgorithm: 'content-defined',
      sampleBytes: 4096
    });
    const streamed = await grid.buildStorageEnvelopeFromStream(Readable.from(source), {
      chunkSize: 4096,
      chunkingAlgorithm: 'content-defined',
      sampleBytes: 4096
    });

    expect(streamed.stateHash).toBe(buffered.stateHash);
    expect(streamed.chunkPlan.stats.chunkCount).toBe(buffered.chunkPlan.stats.chunkCount);
    expect(streamed.chunkPlan.uniqueChunks).toEqual(buffered.chunkPlan.uniqueChunks);
  });

  test('runs the grid research sweep and returns experiment scorecards', async () => {
    const registry = await readGridResearchRegistry();
    const results = await runGridResearchSweep({ registry });

    expect(results.primaryGoal).toBe('production_substrate_quality');
    expect(results.corpora.length).toBeGreaterThanOrEqual(10);
    expect(results.experiments.some((entry) => entry.experimentId === 'streamed_zero_copy_envelope_v1' && entry.pass === true)).toBe(true);
    expect(results.experiments.some((entry) => entry.experimentId === 'format_overlay_pack_v1')).toBe(true);
  });
});
