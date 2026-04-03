import { GridEngine } from '../../packages/grid-engine/src/index.js';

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
});
