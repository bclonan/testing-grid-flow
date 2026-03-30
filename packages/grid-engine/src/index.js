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
}
