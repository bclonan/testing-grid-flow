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
    // Treat very lossy replacements as binary-ish content.
    const replacementCount = (preview.match(/\uFFFD/g) || []).length;
    if (replacementCount > Math.max(4, Math.floor(preview.length * 0.03))) return '';
    return preview.length > maxLength ? `${preview.slice(0, maxLength)}…` : preview;
  } catch {
    return '';
  }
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
        last && last.x === token.x && last.y === token.y && last.z === token.z &&
        last.channel === token.channel && last.source === token.source && last.key === token.key &&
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
}
