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
});
