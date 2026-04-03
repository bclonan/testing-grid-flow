import crypto from 'node:crypto';
import { getPool } from '@runtime-grid/core';

function channelForChar(char) {
  if (/\d/.test(char)) return 'R';
  if (/[A-Z]/.test(char)) return 'G';
  if (/[a-z]/.test(char)) return 'B';
  return 'D';
}

function coordFromCharCode(charCode) {
  return {
    x: charCode % 100,
    y: Math.floor(charCode / 100) % 100,
    z: 2,
    channel: 'B'
  };
}

function channelForByte(value) {
  if (value < 64) return 'R';
  if (value < 128) return 'G';
  if (value < 192) return 'B';
  return 'D';
}

const CHANNEL_ORDER = ['R', 'G', 'B', 'D'];

function channelIndex(channel) {
  const index = CHANNEL_ORDER.indexOf(channel);
  return index === -1 ? 0 : index;
}

function channelFromIndex(index) {
  return CHANNEL_ORDER[((index % CHANNEL_ORDER.length) + CHANNEL_ORDER.length) % CHANNEL_ORDER.length];
}

function pointFromByte(value, index, chunkSize) {
  return {
    index,
    value,
    x: value % 16,
    y: Math.floor(value / 16),
    z: index % chunkSize,
    bucket: Math.floor(index / chunkSize),
    channel: channelForByte(value)
  };
}

function safeUtf8Preview(buffer, maxLength = 2000) {
  try {
    const preview = buffer.toString('utf8');
    if (!preview) return '';
    const replacementCount = (preview.match(/\uFFFD/g) || []).length;
    const controlCount = (preview.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g) || []).length;
    if (replacementCount > Math.max(4, Math.floor(preview.length * 0.03))) return '';
    if (controlCount > Math.max(0, Math.floor(preview.length * 0.01))) return '';
    return preview.length > maxLength ? `${preview.slice(0, maxLength)}...` : preview;
  } catch {
    return '';
  }
}

function nextPowerOfTwo(value) {
  let power = 1;
  while (power < value) power <<= 1;
  return power;
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export class GridEngine {
  async listDictionary() {
    const { rows } = await getPool().query(`SELECT * FROM grid_dictionary ORDER BY key`);
    return rows;
  }

  async listRegions() {
    const { rows } = await getPool().query(`SELECT * FROM grid_regions ORDER BY name`);
    return rows;
  }

  async listOverlays(workflowId) {
    const { rows } = await getPool().query(`SELECT * FROM grid_overlays WHERE workflow_id = $1 ORDER BY created_at DESC`, [workflowId]);
    return rows;
  }

  async encodeText(text) {
    const dictionary = await this.listDictionary();
    const byKey = new Map(dictionary.map((entry) => [entry.key, entry]));
    const tokens = [];
    for (const char of String(text)) {
      const entry = byKey.get(char);
      if (entry) {
        tokens.push({
          source: 'dictionary',
          key: char,
          x: entry.x,
          y: entry.y,
          z: entry.z,
          channel: entry.channel
        });
        continue;
      }
      const charCode = char.codePointAt(0);
      const coord = coordFromCharCode(charCode);
      tokens.push({
        source: 'charcode',
        key: char,
        charCode,
        ...coord,
        channel: channelForChar(char)
      });
    }
    return tokens;
  }

  compressTokens(tokens) {
    const out = [];
    for (const token of tokens) {
      const last = out[out.length - 1];
      if (
        last &&
        last.x === token.x &&
        last.y === token.y &&
        last.z === token.z &&
        last.channel === token.channel &&
        last.source === token.source &&
        last.key === token.key &&
        last.charCode === token.charCode
      ) {
        last.count += 1;
      } else {
        out.push({ ...token, count: 1 });
      }
    }
    return out;
  }

  decompressTokens(compressed) {
    const tokens = [];
    for (const token of compressed) {
      const count = Number(token.count || 1);
      for (let i = 0; i < count; i++) {
        const { count: _count, ...rest } = token;
        tokens.push(rest);
      }
    }
    return tokens;
  }

  async decodeTokens(tokens) {
    const dictionary = await this.listDictionary();
    const byCoord = new Map(dictionary.map((entry) => [`${entry.x}:${entry.y}:${entry.z}:${entry.channel}`, entry.key]));
    let text = '';
    for (const token of tokens) {
      if (token.source === 'dictionary') {
        text += token.key;
        continue;
      }
      const coordKey = `${token.x}:${token.y}:${token.z}:${token.channel}`;
      const mapped = byCoord.get(coordKey);
      if (mapped && mapped.length === 1) {
        text += mapped;
      } else if (typeof token.charCode === 'number') {
        text += String.fromCodePoint(token.charCode);
      } else if (typeof token.key === 'string') {
        text += token.key;
      } else {
        text += '?';
      }
    }
    return text;
  }

  hashBuffer(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  compressBytePoints(points) {
    const out = [];
    for (const point of points) {
      const last = out[out.length - 1];
      if (
        last &&
        last.value === point.value &&
        last.channel === point.channel &&
        last.x === point.x &&
        last.y === point.y &&
        last.bucket === point.bucket &&
        last.indexStart + last.count === point.index
      ) {
        last.count += 1;
        last.indexEnd = point.index;
      } else {
        out.push({
          indexStart: point.index,
          indexEnd: point.index,
          count: 1,
          value: point.value,
          x: point.x,
          y: point.y,
          bucket: point.bucket,
          channel: point.channel
        });
      }
    }
    return out;
  }

  decodeBytePoints(compressed = []) {
    const bytes = [];
    for (const point of compressed) {
      const count = Number(point.count || 1);
      for (let i = 0; i < count; i++) bytes.push(Number(point.value || 0));
    }
    return Buffer.from(bytes);
  }

  buildGenerators(buffer, { chunkSize = 64, compressedPoints = [] } = {}) {
    const generators = [];
    for (let offset = 0; offset < buffer.length; offset += chunkSize) {
      const chunk = buffer.subarray(offset, offset + chunkSize);
      const overlappingPoints = compressedPoints.filter((point) => point.indexStart < offset + chunk.length && point.indexEnd >= offset);
      generators.push({
        generatorId: `g${Math.floor(offset / chunkSize)}`,
        algorithm: 'byte-window',
        start: offset,
        length: chunk.length,
        bucket: Math.floor(offset / chunkSize),
        hash: this.hashBuffer(chunk).slice(0, 16),
        firstValue: chunk.length ? chunk[0] : null,
        lastValue: chunk.length ? chunk[chunk.length - 1] : null,
        pointCount: overlappingPoints.length
      });
    }
    return generators;
  }

  buildRelativeRgbdLattice(points = []) {
    if (!points.length) {
      return {
        basis: null,
        deltas: [],
        stats: {
          pointCount: 0,
          deltaCount: 0,
          uniqueDeltaCount: 0,
          compressionRatio: 0
        }
      };
    }

    const basis = {
      index: points[0].index,
      value: points[0].value,
      x: points[0].x,
      y: points[0].y,
      z: points[0].z,
      bucket: points[0].bucket,
      channel: points[0].channel
    };

    const deltas = [];
    let previous = points[0];
    for (let i = 1; i < points.length; i++) {
      const next = points[i];
      const delta = {
        di: next.index - previous.index,
        dv: next.value - previous.value,
        dx: next.x - previous.x,
        dy: next.y - previous.y,
        dz: next.z - previous.z,
        db: next.bucket - previous.bucket,
        dc: channelIndex(next.channel) - channelIndex(previous.channel)
      };
      const last = deltas[deltas.length - 1];
      if (
        last &&
        last.di === delta.di &&
        last.dv === delta.dv &&
        last.dx === delta.dx &&
        last.dy === delta.dy &&
        last.dz === delta.dz &&
        last.db === delta.db &&
        last.dc === delta.dc
      ) {
        last.count += 1;
      } else {
        deltas.push({ ...delta, count: 1 });
      }
      previous = next;
    }

    const deltaSignatureCount = new Set(
      deltas.map((delta) => `${delta.di}:${delta.dv}:${delta.dx}:${delta.dy}:${delta.dz}:${delta.db}:${delta.dc}`)
    ).size;

    return {
      basis,
      deltas,
      stats: {
        pointCount: points.length,
        deltaCount: deltas.length,
        uniqueDeltaCount: deltaSignatureCount,
        compressionRatio: points.length ? Number((deltas.length / points.length).toFixed(4)) : 0
      }
    };
  }

  rebuildPointsFromRelativeRgbdLattice(lattice) {
    if (!lattice?.basis) return [];
    const basis = lattice.basis;
    const points = [{
      index: basis.index,
      value: basis.value,
      x: basis.x,
      y: basis.y,
      z: basis.z,
      bucket: basis.bucket,
      channel: basis.channel
    }];

    let current = points[0];
    for (const delta of lattice.deltas || []) {
      const repeat = Number(delta.count || 1);
      for (let i = 0; i < repeat; i++) {
        current = {
          index: current.index + delta.di,
          value: current.value + delta.dv,
          x: current.x + delta.dx,
          y: current.y + delta.dy,
          z: current.z + delta.dz,
          bucket: current.bucket + delta.db,
          channel: channelFromIndex(channelIndex(current.channel) + delta.dc)
        };
        points.push(current);
      }
    }
    return points;
  }

  encodeBuffer(input, { chunkSize = 64 } = {}) {
    const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
    const points = Array.from(buffer).map((value, index) => pointFromByte(value, index, chunkSize));
    const compressedPoints = this.compressBytePoints(points);
    const generators = this.buildGenerators(buffer, { chunkSize, compressedPoints });
    const stateHash = this.hashBuffer(buffer);
    const utf8Preview = safeUtf8Preview(buffer);
    return {
      stateHash,
      points,
      compressedPoints,
      generators,
      stats: {
        byteLength: buffer.length,
        pointCount: points.length,
        compressedPointCount: compressedPoints.length,
        generatorCount: generators.length,
        chunkSize,
        compressionRatio: buffer.length ? Number((compressedPoints.length / buffer.length).toFixed(4)) : 0
      },
      preview: {
        utf8: utf8Preview,
        hexHead: buffer.subarray(0, 48).toString('hex'),
        isTextLike: Boolean(utf8Preview)
      }
    };
  }

  decodeBufferFromCompressed(compressedPoints = []) {
    const buffer = this.decodeBytePoints(compressedPoints);
    return {
      buffer,
      utf8: safeUtf8Preview(buffer),
      base64: buffer.toString('base64'),
      stateHash: this.hashBuffer(buffer),
      byteLength: buffer.length
    };
  }

  chunkBufferFixed(input, { chunkSize = 65536 } = {}) {
    const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
    const chunks = [];
    const uniqueChunks = new Map();
    for (let offset = 0; offset < buffer.length; offset += chunkSize) {
      const chunk = buffer.subarray(offset, offset + chunkSize);
      const chunkHash = this.hashBuffer(chunk);
      const chunkIndex = Math.floor(offset / chunkSize);
      const entry = {
        index: chunkIndex,
        start: offset,
        length: chunk.length,
        hash: chunkHash,
        bucket: chunkIndex
      };
      chunks.push(entry);
      if (!uniqueChunks.has(chunkHash)) {
        uniqueChunks.set(chunkHash, {
          hash: chunkHash,
          byteLength: chunk.length,
          sampleHex: chunk.subarray(0, 24).toString('hex')
        });
      }
    }
    return {
      chunks,
      uniqueChunks: Array.from(uniqueChunks.values()),
      stats: {
        algorithm: 'fixed',
        chunkSize,
        chunkCount: chunks.length,
        uniqueChunkCount: uniqueChunks.size,
        dedupeRatio: chunks.length ? Number((uniqueChunks.size / chunks.length).toFixed(4)) : 0
      }
    };
  }

  chunkBufferContentDefined(input, {
    avgChunkSize = 65536,
    minChunkSize = Math.max(2048, Math.floor(avgChunkSize / 4)),
    maxChunkSize = Math.max(avgChunkSize * 2, minChunkSize + 1)
  } = {}) {
    const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
    const chunks = [];
    const uniqueChunks = new Map();
    if (!buffer.length) {
      return {
        chunks,
        uniqueChunks: [],
        stats: {
          algorithm: 'content-defined',
          avgChunkSize,
          minChunkSize,
          maxChunkSize,
          chunkCount: 0,
          uniqueChunkCount: 0,
          dedupeRatio: 0
        }
      };
    }

    const normalizedAvg = nextPowerOfTwo(Math.max(1024, avgChunkSize));
    const mask = normalizedAvg - 1;
    let start = 0;
    let rolling = 0;

    for (let index = 0; index < buffer.length; index++) {
      const value = buffer[index];
      rolling = (((rolling << 5) - rolling) + value) >>> 0;
      const currentLength = index - start + 1;
      const atBoundary =
        currentLength >= minChunkSize &&
        (((rolling & mask) === 0) || currentLength >= maxChunkSize);

      if (!atBoundary && index !== buffer.length - 1) continue;

      const end = index + 1;
      const chunk = buffer.subarray(start, end);
      const chunkHash = this.hashBuffer(chunk);
      const chunkIndex = chunks.length;
      const entry = {
        index: chunkIndex,
        start,
        length: chunk.length,
        hash: chunkHash,
        bucket: chunkIndex
      };
      chunks.push(entry);
      if (!uniqueChunks.has(chunkHash)) {
        uniqueChunks.set(chunkHash, {
          hash: chunkHash,
          byteLength: chunk.length,
          sampleHex: chunk.subarray(0, 24).toString('hex')
        });
      }
      start = end;
      rolling = 0;
    }

    return {
      chunks,
      uniqueChunks: Array.from(uniqueChunks.values()),
      stats: {
        algorithm: 'content-defined',
        avgChunkSize: normalizedAvg,
        minChunkSize,
        maxChunkSize,
        chunkCount: chunks.length,
        uniqueChunkCount: uniqueChunks.size,
        dedupeRatio: chunks.length ? Number((uniqueChunks.size / chunks.length).toFixed(4)) : 0
      }
    };
  }

  chunkBuffer(input, options = {}) {
    const algorithm = options.algorithm || 'content-defined';
    if (algorithm === 'fixed') {
      return this.chunkBufferFixed(input, {
        chunkSize: options.chunkSize || options.avgChunkSize || 65536
      });
    }
    return this.chunkBufferContentDefined(input, {
      avgChunkSize: options.avgChunkSize || options.chunkSize || 65536,
      minChunkSize: options.minChunkSize,
      maxChunkSize: options.maxChunkSize
    });
  }

  buildStorageEnvelope(input, {
    chunkSize = 65536,
    chunkingAlgorithm = 'content-defined',
    minChunkSize,
    maxChunkSize,
    sampleBytes = 8192
  } = {}) {
    const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
    const stateHash = this.hashBuffer(buffer);
    const chunkPlan = this.chunkBuffer(buffer, {
      algorithm: chunkingAlgorithm,
      chunkSize,
      avgChunkSize: chunkSize,
      minChunkSize,
      maxChunkSize
    });
    const sampledBuffer = buffer.subarray(0, Math.min(buffer.length, sampleBytes));
    const sampledProjection = this.encodeBuffer(sampledBuffer, { chunkSize: Math.min(256, chunkSize) });
    const relativeLattice = this.buildRelativeRgbdLattice(sampledProjection.points);
    const sampledCompressedPointBytes = Buffer.byteLength(JSON.stringify(sampledProjection.compressedPoints), 'utf8');
    const sampledRelativeLatticeBytes = Buffer.byteLength(JSON.stringify(relativeLattice), 'utf8');
    const generatorPreview = chunkPlan.chunks.map((chunk) => ({
      generatorId: `chunk:${chunk.index}`,
      algorithm: `content-addressed-${chunkPlan.stats.algorithm}`,
      chunkIndex: chunk.index,
      hash: chunk.hash,
      start: chunk.start,
      length: chunk.length,
      bucket: chunk.bucket
    }));
    const generatorBytes = Buffer.byteLength(JSON.stringify(generatorPreview), 'utf8');

    return {
      stateHash,
      byteLength: buffer.length,
      preview: {
        utf8: safeUtf8Preview(buffer),
        hexHead: buffer.subarray(0, 48).toString('hex'),
        isTextLike: Boolean(safeUtf8Preview(buffer))
      },
      chunkPlan,
      graph: {
        model: 'content-addressed-chunk-graph',
        compressedPoints: sampledProjection.compressedPoints,
        relativeLattice,
        generators: generatorPreview,
        stats: {
          byteLength: buffer.length,
          sampledByteLength: sampledBuffer.length,
          sampledPointCount: sampledProjection.points.length,
          sampledCompressedPointCount: sampledProjection.compressedPoints.length,
          sampledRelativeDeltaCount: relativeLattice.stats.deltaCount,
          sampledRelativeDeltaSignatureCount: relativeLattice.stats.uniqueDeltaCount,
          sampledCompressedPointBytes,
          sampledRelativeLatticeBytes,
          sampledGeneratorBytes: generatorBytes,
          sampledRepresentationByteLength: sampledCompressedPointBytes + sampledRelativeLatticeBytes + generatorBytes,
          chunkingAlgorithm: chunkPlan.stats.algorithm,
          chunkSize: chunkPlan.stats.chunkSize || chunkPlan.stats.avgChunkSize,
          minChunkSize: chunkPlan.stats.minChunkSize || chunkPlan.stats.chunkSize,
          maxChunkSize: chunkPlan.stats.maxChunkSize || chunkPlan.stats.chunkSize,
          chunkCount: chunkPlan.stats.chunkCount,
          uniqueChunkCount: chunkPlan.stats.uniqueChunkCount,
          dedupeRatio: chunkPlan.stats.dedupeRatio
        }
      }
    };
  }

  exportStorageEnvelopeNdjson(envelope, metadata = {}) {
    const lines = [];
    lines.push(JSON.stringify({
      type: 'manifest',
      storageKey: envelope.stateHash,
      byteLength: envelope.byteLength,
      preview: envelope.preview,
      graphStats: envelope.graph.stats,
      metadata
    }));
    for (const chunk of envelope.chunkPlan.chunks) {
      lines.push(JSON.stringify({
        type: 'chunk',
        index: chunk.index,
        start: chunk.start,
        length: chunk.length,
        hash: chunk.hash,
        bucket: chunk.bucket
      }));
    }
    for (const unique of envelope.chunkPlan.uniqueChunks) {
      lines.push(JSON.stringify({
        type: 'chunk.unique',
        hash: unique.hash,
        byteLength: unique.byteLength,
        sampleHex: unique.sampleHex
      }));
    }
    for (const generator of envelope.graph.generators) {
      lines.push(JSON.stringify({ type: 'generator', ...generator }));
    }
    if (envelope.graph.relativeLattice?.basis) {
      lines.push(JSON.stringify({ type: 'basis', ...envelope.graph.relativeLattice.basis }));
      for (const delta of envelope.graph.relativeLattice.deltas || []) {
        lines.push(JSON.stringify({ type: 'delta', ...delta }));
      }
    }
    return `${lines.join('\n')}\n`;
  }

  renderStorageEnvelopeSvg(envelope, metadata = {}) {
    const width = 1120;
    const height = 760;
    const margin = 36;
    const preview = envelope.preview || {};
    const stats = envelope.graph?.stats || {};
    const chunks = envelope.chunkPlan?.chunks || [];
    const uniqueChunks = envelope.chunkPlan?.uniqueChunks || [];
    const lattice = envelope.graph?.relativeLattice || { basis: null, deltas: [], stats: {} };
    const generators = envelope.graph?.generators || [];
    const maxChunkLength = Math.max(...chunks.map((chunk) => chunk.length), 1);
    const maxUniqueLength = Math.max(...uniqueChunks.map((chunk) => chunk.byteLength), 1);
    const deltaMagnitudes = (lattice.deltas || []).map((delta) => (
      Math.abs(delta.dv) + Math.abs(delta.dx) + Math.abs(delta.dy) + Math.abs(delta.dz) + Math.abs(delta.dc)
    ));
    const maxDeltaMagnitude = Math.max(...deltaMagnitudes, 1);
    const chunkBarWidth = chunks.length ? Math.max(8, Math.floor(480 / chunks.length)) : 8;
    const deltaBarWidth = lattice.deltas?.length ? Math.max(8, Math.floor(480 / lattice.deltas.length)) : 8;

    const chunkBars = chunks.map((chunk, index) => {
      const barHeight = Math.max(8, Math.round((chunk.length / maxChunkLength) * 170));
      const x = margin + index * chunkBarWidth;
      const y = 278 - barHeight;
      const fill = ['#38bdf8', '#22c55e', '#f59e0b', '#f97316'][chunk.bucket % 4];
      return `<g>
        <rect x="${x}" y="${y}" width="${chunkBarWidth - 2}" height="${barHeight}" rx="4" fill="${fill}" opacity="0.88" />
        <title>chunk ${chunk.index} | ${chunk.length} bytes | ${chunk.hash}</title>
      </g>`;
    }).join('\n');

    const deltaBars = (lattice.deltas || []).slice(0, 48).map((delta, index) => {
      const magnitude = Math.abs(delta.dv) + Math.abs(delta.dx) + Math.abs(delta.dy) + Math.abs(delta.dz) + Math.abs(delta.dc);
      const barHeight = Math.max(6, Math.round((magnitude / maxDeltaMagnitude) * 150));
      const x = 598 + index * deltaBarWidth;
      const y = 278 - barHeight;
      const fill = delta.dv >= 0 ? '#a78bfa' : '#f472b6';
      return `<g>
        <rect x="${x}" y="${y}" width="${deltaBarWidth - 2}" height="${barHeight}" rx="4" fill="${fill}" opacity="0.86" />
        <title>delta ${index} | di ${delta.di} dv ${delta.dv} dx ${delta.dx} dy ${delta.dy} dz ${delta.dz} count ${delta.count}</title>
      </g>`;
    }).join('\n');

    const uniquePoints = uniqueChunks.slice(0, 24).map((chunk, index) => {
      const radius = Math.max(10, Math.round((chunk.byteLength / maxUniqueLength) * 28));
      const cx = 80 + (index % 6) * 72;
      const cy = 410 + Math.floor(index / 6) * 72;
      const fill = ['#0ea5e9', '#10b981', '#f59e0b', '#fb7185', '#818cf8', '#14b8a6'][index % 6];
      return `<g>
        <circle cx="${cx}" cy="${cy}" r="${radius}" fill="${fill}" opacity="0.82" />
        <text x="${cx}" y="${cy + 4}" font-size="10" font-family="Consolas, monospace" text-anchor="middle" fill="#04111f">${index + 1}</text>
        <title>${chunk.hash} | ${chunk.byteLength} bytes</title>
      </g>`;
    }).join('\n');

    const generatorPoints = generators.slice(0, 32).map((generator, index) => {
      const cx = 612 + (index % 8) * 56;
      const cy = 398 + Math.floor(index / 8) * 58;
      const lengthScale = Math.max(8, Math.min(26, Math.round((generator.length / maxChunkLength) * 26)));
      return `<g>
        <rect x="${cx - lengthScale}" y="${cy - 8}" width="${lengthScale * 2}" height="16" rx="8" fill="#38bdf8" opacity="0.26" />
        <circle cx="${cx}" cy="${cy}" r="7" fill="#e2e8f0" />
        <title>${generator.generatorId} | ${generator.hash} | ${generator.length} bytes</title>
      </g>`;
    }).join('\n');

    const textPreview = escapeXml(preview.utf8 || metadata.fileName || envelope.stateHash);
    const safeName = escapeXml(metadata.fileName || 'upload.bin');
    const safeType = escapeXml(metadata.contentType || 'application/octet-stream');
    const storageKey = escapeXml(envelope.stateHash);
    const chunkingAlgorithm = escapeXml(stats.chunkingAlgorithm || 'content-defined');

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc">
  <title id="title">Runtime Grid visual artifact for ${safeName}</title>
  <desc id="desc">A visual artifact showing chunk structure, relative RGBD deltas, unique chunk nodes, and generator windows for storage key ${storageKey}.</desc>
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#07111f" />
      <stop offset="100%" stop-color="#0f2038" />
    </linearGradient>
    <linearGradient id="card" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#112139" />
      <stop offset="100%" stop-color="#0c1728" />
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" rx="28" fill="url(#bg)" />
  <rect x="18" y="18" width="${width - 36}" height="${height - 36}" rx="24" fill="none" stroke="#2d4666" stroke-width="1.5" />

  <text x="${margin}" y="54" fill="#eaf2fb" font-size="28" font-weight="700" font-family="Segoe UI, Arial, sans-serif">Grid Storage Visual Artifact</text>
  <text x="${margin}" y="82" fill="#9fb3ca" font-size="13" font-family="Segoe UI, Arial, sans-serif">${safeName} • ${safeType} • ${stats.byteLength || envelope.byteLength || 0} bytes • ${chunkingAlgorithm}</text>
  <text x="${margin}" y="106" fill="#7dd3fc" font-size="12" font-family="Consolas, monospace">${storageKey}</text>

  <rect x="${margin}" y="132" width="510" height="170" rx="18" fill="url(#card)" stroke="#314661" />
  <text x="${margin + 16}" y="158" fill="#eaf2fb" font-size="18" font-weight="600" font-family="Segoe UI, Arial, sans-serif">Chunk graph</text>
  <text x="${margin + 16}" y="180" fill="#9fb3ca" font-size="12" font-family="Segoe UI, Arial, sans-serif">${chunks.length} ordered chunks • ${uniqueChunks.length} unique chunks • dedupe ${stats.dedupeRatio || 0}</text>
  <line x1="${margin + 12}" y1="278" x2="${margin + 490}" y2="278" stroke="#37506d" />
  ${chunkBars}

  <rect x="582" y="132" width="502" height="170" rx="18" fill="url(#card)" stroke="#314661" />
  <text x="598" y="158" fill="#eaf2fb" font-size="18" font-weight="600" font-family="Segoe UI, Arial, sans-serif">Relative RGBD lattice</text>
  <text x="598" y="180" fill="#9fb3ca" font-size="12" font-family="Segoe UI, Arial, sans-serif">${lattice.stats?.pointCount || 0} sampled points • ${lattice.stats?.deltaCount || 0} deltas • ${lattice.stats?.uniqueDeltaCount || 0} unique signatures</text>
  <line x1="594" y1="278" x2="1068" y2="278" stroke="#37506d" />
  ${deltaBars}

  <rect x="${margin}" y="330" width="510" height="282" rx="18" fill="url(#card)" stroke="#314661" />
  <text x="${margin + 16}" y="356" fill="#eaf2fb" font-size="18" font-weight="600" font-family="Segoe UI, Arial, sans-serif">Unique chunk basis</text>
  <text x="${margin + 16}" y="378" fill="#9fb3ca" font-size="12" font-family="Segoe UI, Arial, sans-serif">Circles represent unique content-addressed chunk atoms; radius scales by byte length.</text>
  ${uniquePoints}

  <rect x="582" y="330" width="502" height="282" rx="18" fill="url(#card)" stroke="#314661" />
  <text x="598" y="356" fill="#eaf2fb" font-size="18" font-weight="600" font-family="Segoe UI, Arial, sans-serif">Generator windows</text>
  <text x="598" y="378" fill="#9fb3ca" font-size="12" font-family="Segoe UI, Arial, sans-serif">${generators.length} generator windows anchor replay and inspection over the same state hash.</text>
  ${generatorPoints}

  <rect x="${margin}" y="630" width="${width - (margin * 2)}" height="88" rx="18" fill="#0a1424" stroke="#314661" />
  <text x="${margin + 16}" y="656" fill="#eaf2fb" font-size="16" font-weight="600" font-family="Segoe UI, Arial, sans-serif">Replay spine</text>
  <text x="${margin + 16}" y="680" fill="#9fb3ca" font-size="12" font-family="Segoe UI, Arial, sans-serif">raw bytes → chunk manifest → NDJSON replay → workflow/artifact anchor → observer-relative retrieval</text>
  <text x="${margin + 16}" y="702" fill="#c4d3e5" font-size="12" font-family="Consolas, monospace">${textPreview.slice(0, 120)}</text>
</svg>`;
  }
}
