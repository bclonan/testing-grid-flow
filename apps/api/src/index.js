import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { v4 as uuid } from 'uuid';
import fs from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Busboy from 'busboy';
import { DeterministicIntentSurfaceRuntime, RuntimeStore, SessionKernelRuntime, getPool, hashJson } from '@runtime-grid/core';
import { GridEngine } from '@runtime-grid/grid-engine';
import { readGridResearchRegistry, runGridResearchSweep } from '@runtime-grid/grid-engine/src/research.js';
import { EVENT_TYPES, INTENT_TYPES, SUBSCRIPTION_DESCRIPTIONS, SUBSCRIPTION_TYPES, WORKFLOW_STATUS, WORKFLOW_TYPES } from '@runtime-grid/contracts';
import { buildSessionKernelRouter } from './session-kernel-routes.js';
import { getBuilderBlockCatalog, getBuilderTemplates } from './builder-library.js';

const app = express();
const runtime = new RuntimeStore();
const sessionKernel = new SessionKernelRuntime(runtime);
const intentSurfaces = new DeterministicIntentSurfaceRuntime(runtime, { sessionKernel });
const grid = new GridEngine();
const port = Number(process.env.PORT || 3000);
const gridStorageUploadLimit = process.env.GRID_STORAGE_UPLOAD_LIMIT || '250mb';
const writeGridRawCache = ['1', 'true', 'yes'].includes(String(process.env.GRID_STORAGE_WRITE_RAW_CACHE || '').toLowerCase());
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outputsDir = path.resolve(__dirname, '../../../runtime-data/outputs');
const gridStorageDir = path.resolve(__dirname, '../../../runtime-data/grid-storage');
const gridChunkDir = path.join(gridStorageDir, 'chunks');
const gridIncomingDir = path.join(gridStorageDir, 'incoming');
const gridResearchDir = path.resolve(__dirname, '../../../runtime-data/grid-research');
await fs.mkdir(outputsDir, { recursive: true });
await fs.mkdir(gridStorageDir, { recursive: true });
await fs.mkdir(gridChunkDir, { recursive: true });
await fs.mkdir(gridIncomingDir, { recursive: true });
await fs.mkdir(gridResearchDir, { recursive: true });
await runtime.ensureSchema();
await sessionKernel.ensureSchema();
const activeStreamConnections = new Map();

// Simple UUID validation function
const validateUuid = (str) => {
  if (typeof str !== 'string') return false;
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str);
};

app.use(cors({ origin: true }));
app.use(express.json({ limit: '10mb' }));
app.use('/api/session-kernel', buildSessionKernelRouter({ kernel: sessionKernel, validateUuid }));

// Async error wrapper
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

function parseByteLimit(value, fallback = 250 * 1024 * 1024) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return fallback;
  const match = raw.match(/^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb)?$/);
  if (!match) return fallback;
  const amount = Number(match[1]);
  const unit = match[2] || 'b';
  const multiplier = unit === 'gb' ? 1024 * 1024 * 1024
    : unit === 'mb' ? 1024 * 1024
      : unit === 'kb' ? 1024
        : 1;
  return Math.floor(amount * multiplier);
}

const gridStorageUploadLimitBytes = parseByteLimit(gridStorageUploadLimit);

function buildGridAccessPolicy({ visibility = 'public', allowedRole = '', shareKey = '', senderId = 'grid-demo' } = {}) {
  const normalizedVisibility = ['public', 'role', 'private'].includes(String(visibility || '').toLowerCase())
    ? String(visibility).toLowerCase()
    : 'public';
  return {
    mode: normalizedVisibility,
    allowedRole: normalizedVisibility === 'role' ? String(allowedRole || '').trim() || 'viewer' : null,
    shareKeyHash: shareKey ? sha256(String(shareKey)) : null,
    ownerId: senderId || 'grid-demo'
  };
}

function checkGridAccess(manifest, { role = '', shareKey = '', senderId = '' } = {}) {
  const access = manifest?.access || {};
  if (access.mode === 'public') return { granted: true, reason: 'public' };
  if (shareKey && access.shareKeyHash && sha256(String(shareKey)) === access.shareKeyHash) {
    return { granted: true, reason: 'share-key' };
  }
  if (access.mode === 'role' && role && role === access.allowedRole) {
    return { granted: true, reason: 'role' };
  }
  if (senderId && access.ownerId && senderId === access.ownerId) {
    return { granted: true, reason: 'owner' };
  }
  return {
    granted: false,
    reason: access.mode === 'private'
      ? 'private-content-requires-share-key'
      : access.mode === 'role'
        ? `role-${access.allowedRole}-or-share-key-required`
        : 'access-denied'
  };
}

function redactPreview(value = '') {
  return String(value || '').replace(/[^\s]/g, '•');
}

function buildGridManifestResponse(manifest, accessResult) {
  const preview = manifest.preview || {};
  const sanitizedAccess = {
    mode: manifest.access?.mode || 'public',
    allowedRole: manifest.access?.allowedRole || null,
    ownerId: manifest.access?.ownerId || null,
    shareKeyRequired: Boolean(manifest.access?.shareKeyHash)
  };
  if (accessResult.granted) {
    return {
      accessGranted: true,
      accessReason: accessResult.reason,
      manifest: {
        ...manifest,
        access: sanitizedAccess
      }
    };
  }
  return {
    accessGranted: false,
    accessReason: accessResult.reason,
    manifest: {
      ...manifest,
      preview: {
        ...preview,
        utf8: preview.utf8 ? redactPreview(preview.utf8) : '',
        isTextLike: preview.isTextLike || false
      },
      access: sanitizedAccess
    }
  };
}

const MAX_INLINE_GRID_JSON_BYTES = 256 * 1024;

function isTruthyQuery(value) {
  return value === '1' || value === 'true' || value === 'yes';
}

function buildInlineGridPayload(buffer, {
  manifest = {},
  req = null,
  route = 'content',
  storageKey = '',
  bindingKey = ''
} = {}) {
  const includeFullData = isTruthyQuery(String(req?.query?.full || req?.query?.includeData || ''));
  const isTextLike = Boolean(manifest.preview?.isTextLike);
  const byteLength = Number(buffer?.length || 0);
  const shouldInline = includeFullData || (isTextLike && byteLength <= MAX_INLINE_GRID_JSON_BYTES);
  const scopePath = bindingKey
    ? `/api/grid/storage/bindings/${bindingKey}`
    : `/api/grid/storage/${storageKey}`;

  const payload = {
    dataIncluded: shouldInline,
    inlineLimitBytes: MAX_INLINE_GRID_JSON_BYTES,
    retrievalHint: shouldInline
      ? 'inline-data-included'
      : 'Use the blob route for raw bytes or pass ?full=1 to include inline base64 for debugging.',
    blobRoute: `${scopePath}/blob`,
    recommendedRoute: `${scopePath}/blob`
  };

  if (route === 'replay') {
    payload.replayRoute = `${scopePath}/replay`;
  } else {
    payload.contentRoute = `${scopePath}/content`;
  }

  if (shouldInline) {
    payload.utf8 = isTextLike ? buffer.toString('utf8') : '';
    payload.base64 = buffer.toString('base64');
    return payload;
  }

  payload.utf8 = '';
  payload.base64 = '';
  payload.base64Head = buffer.subarray(0, Math.min(buffer.length, 96)).toString('base64');
  payload.base64Tail = buffer.subarray(Math.max(0, buffer.length - 96)).toString('base64');
  return payload;
}

async function assessGridStorageIntegrity(manifest = {}, graphPayload = {}) {
  const storageKey = manifest.storageKey || manifest.stateHash || 'unknown';
  const manifestRelativePath = manifest.storage?.manifestRelativePath || `grid-storage/${storageKey}.ndjson`;
  const visualRelativePath = manifest.storage?.visualRelativePath || `grid-storage/${storageKey}.svg`;
  const rawRelativePath = manifest.storage?.relativePath || null;
  const manifestPath = path.resolve(__dirname, '../../../runtime-data', manifestRelativePath);
  const visualPath = path.resolve(__dirname, '../../../runtime-data', visualRelativePath);
  const rawPath = rawRelativePath ? path.resolve(__dirname, '../../../runtime-data', rawRelativePath) : null;

  const manifestFilePresent = await safeFileExists(manifestPath);
  const visualFilePresent = await safeFileExists(visualPath);
  const rawCachePresent = rawPath ? await safeFileExists(rawPath) : false;
  const hasChunkTopology = Array.isArray(graphPayload?.chunks) && graphPayload.chunks.length > 0
    && Array.isArray(graphPayload?.uniqueChunks) && graphPayload.uniqueChunks.length > 0;
  const canRebuildReplay = rawCachePresent || hasChunkTopology;
  const canRepairManifest = manifestFilePresent || canRebuildReplay;
  const canRepairVisual = visualFilePresent || canRebuildReplay;
  const degraded = !manifestFilePresent || !visualFilePresent || !canRebuildReplay;

  return {
    storageKey,
    degraded,
    canReplay: canRebuildReplay,
    canReadContent: canRebuildReplay,
    canStreamBlob: canRebuildReplay,
    canRenderManifest: canRepairManifest,
    canRenderVisual: canRepairVisual,
    manifestFilePresent,
    visualFilePresent,
    rawCachePresent,
    hasChunkTopology,
    repairStrategy: rawCachePresent
      ? 'raw-cache'
      : hasChunkTopology
        ? 'graph-topology'
        : 'metadata-only',
    reason: canRebuildReplay
      ? 'replayable'
      : 'canonical-runtime-files-missing-and-graph-topology-not-available',
    guidance: canRebuildReplay
      ? 'Canonical replay can be rebuilt from stored runtime artifacts.'
      : 'This historical item still has metadata, but its canonical replay artifacts were lost. Re-uploading the same bytes will restore the canonical object under the same storage key.'
  };
}

function buildDegradedManifestNdjson(manifest = {}, graphPayload = {}, integrity = {}) {
  const rows = [
    {
      type: 'storage.manifest.degraded',
      degraded: true,
      recoverable: Boolean(integrity.canReplay),
      storageKey: manifest.storageKey,
      stateHash: manifest.stateHash || manifest.storageKey,
      fileName: manifest.fileName,
      contentType: manifest.contentType,
      byteLength: Number(manifest.byteLength || 0)
    },
    {
      type: 'storage.integrity',
      integrity
    },
    {
      type: 'storage.access',
      access: {
        mode: manifest.access?.mode || 'public',
        allowedRole: manifest.access?.allowedRole || null,
        ownerId: manifest.access?.ownerId || null,
        shareKeyRequired: Boolean(manifest.access?.shareKeyHash)
      }
    },
    {
      type: 'storage.preview',
      preview: manifest.preview || {}
    },
    {
      type: 'graph.stats',
      stats: graphPayload?.stats || manifest.graph?.stats || {}
    },
    {
      type: 'graph.generators.sample',
      generators: graphPayload?.generators || manifest.graph?.generatorSample || []
    }
  ];
  return rows.map((row) => JSON.stringify(row)).join('\n') + '\n';
}

function createGridStorageBindingKey({ storageKey, visibility, allowedRole, shareKey, name }) {
  return `grid-bind-${sha256(JSON.stringify({
    storageKey,
    visibility: visibility || 'public',
    allowedRole: allowedRole || null,
    shareKeyHash: shareKey ? sha256(String(shareKey)) : null,
    name: name || null
  })).slice(0, 20)}`;
}

function sanitizeGridAccess(access = {}) {
  return {
    mode: access.mode || 'public',
    allowedRole: access.allowedRole || null,
    ownerId: access.ownerId || null,
    shareKeyRequired: Boolean(access.shareKeyHash)
  };
}

function toRatio(numerator, denominator) {
  if (!denominator) return 0;
  return Number((numerator / denominator).toFixed(4));
}

function buildGridRepresentationStats({
  byteLength,
  envelope,
  manifestText,
  visualText,
  newUniqueChunkByteLength,
  reusedUniqueChunkByteLength,
  rawCacheByteLength
}) {
  const uniqueChunkByteLength = (envelope.chunkPlan?.uniqueChunks || []).reduce((sum, chunk) => sum + Number(chunk.byteLength || 0), 0);
  const manifestByteLength = Buffer.byteLength(manifestText || '', 'utf8');
  const visualByteLength = Buffer.byteLength(visualText || '', 'utf8');
  const sampledRepresentationByteLength = Number(envelope.graph?.stats?.sampledRepresentationByteLength || 0);
  const canonicalReplayByteLength = uniqueChunkByteLength + manifestByteLength;
  const totalStoredByteLength = canonicalReplayByteLength + visualByteLength + rawCacheByteLength;
  const convenienceOverheadByteLength = visualByteLength + rawCacheByteLength;
  const newBytesWrittenThisUpload = newUniqueChunkByteLength + manifestByteLength + visualByteLength + rawCacheByteLength;

  return {
    originalByteLength: byteLength,
    uniqueChunkByteLength,
    manifestByteLength,
    visualByteLength,
    rawCacheByteLength,
    sampledRepresentationByteLength,
    canonicalReplayByteLength,
    convenienceOverheadByteLength,
    totalStoredByteLength,
    newUniqueChunkByteLength,
    reusedUniqueChunkByteLength,
    newBytesWrittenThisUpload,
    canonicalReplayRatio: toRatio(canonicalReplayByteLength, byteLength),
    sampledRepresentationRatio: toRatio(sampledRepresentationByteLength, byteLength),
    totalStoredRatio: toRatio(totalStoredByteLength, byteLength)
  };
}

const GRID_RESEARCH_RESULTS_PATH = path.join(gridResearchDir, 'latest-results.json');

async function readLatestGridResearchResults() {
  try {
    return JSON.parse(await fs.readFile(GRID_RESEARCH_RESULTS_PATH, 'utf8'));
  } catch {
    return null;
  }
}

async function getGridResearchResults({ refresh = false } = {}) {
  if (!refresh) {
    const cached = await readLatestGridResearchResults();
    if (cached) return cached;
  }
  const registry = await readGridResearchRegistry();
  const results = await runGridResearchSweep({ registry });
  await fs.writeFile(GRID_RESEARCH_RESULTS_PATH, JSON.stringify(results, null, 2));
  return results;
}

async function rebuildGridBufferFromManifest(manifest, graphPayload = {}) {
  const ndjson = await ensureGridManifestText({ manifest, graphPayload });
  const lines = ndjson.trim().split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
  const chunkEntries = lines.filter((line) => line.type === 'chunk');
  const rawCacheBuffer = await readGridRawCacheBuffer(manifest);
  const buffers = [];
  for (const chunk of chunkEntries) {
    const chunkPath = path.join(gridChunkDir, `${chunk.hash}.bin`);
    try {
      buffers.push(await fs.readFile(chunkPath));
    } catch (error) {
      if (error?.code === 'ENOENT' && rawCacheBuffer) {
        const recoveredChunk = rawCacheBuffer.subarray(chunk.start, chunk.start + chunk.length);
        await fs.writeFile(chunkPath, recoveredChunk);
        buffers.push(recoveredChunk);
        continue;
      }
      if (error?.code === 'ENOENT') {
        const wrapped = new Error(`Canonical chunk ${chunk.hash} is missing for storage key ${manifest.storageKey}`);
        wrapped.statusCode = 410;
        throw wrapped;
      }
      throw error;
    }
  }
  return {
    buffer: Buffer.concat(buffers),
    ndjson,
    lines,
    chunkEntries
  };
}

async function readGridBufferFromStorage(manifest, storageKey) {
  if (manifest.storage?.relativePath) {
    try {
      return await fs.readFile(path.resolve(__dirname, '../../../runtime-data', manifest.storage.relativePath));
    } catch {
      // Fall back to canonical manifest + chunk replay if the convenience cache is absent.
    }
  }
  return (await rebuildGridBufferFromManifest({ ...manifest, storageKey })).buffer;
}

async function safeFileSize(absolutePath) {
  try {
    const stats = await fs.stat(absolutePath);
    return Number(stats.size || 0);
  } catch {
    return 0;
  }
}

async function safeFileExists(absolutePath) {
  if (!absolutePath) return false;
  try {
    await fs.access(absolutePath);
    return true;
  } catch {
    return false;
  }
}

async function readMultipartRequestToTempBuffer(req, { limitBytes = gridStorageUploadLimitBytes } = {}) {
  return new Promise((resolve, reject) => {
    const tempPath = path.join(gridIncomingDir, `${Date.now()}-${uuid()}.bin`);
    const fields = {};
    let totalBytes = 0;
    let fileName = 'upload.bin';
    let contentType = 'application/octet-stream';
    let fileReceived = false;
    let finished = false;
    let writer = null;
    let writerClosedPromise = Promise.resolve();

    const cleanupAndReject = async (error) => {
      if (finished) return;
      finished = true;
      if (writer) {
        writer.destroy();
      }
      await fs.unlink(tempPath).catch(() => {});
      reject(error);
    };

    const busboy = Busboy({
      headers: req.headers,
      limits: {
        files: 1,
        fileSize: limitBytes,
        fields: 32
      }
    });

    busboy.on('field', (name, value) => {
      fields[name] = value;
    });

    busboy.on('file', (name, file, info = {}) => {
      fileReceived = true;
      fileName = info.filename || fileName;
      contentType = info.mimeType || contentType;
      writer = createWriteStream(tempPath);
      writerClosedPromise = new Promise((resolveWriter, rejectWriter) => {
        writer.on('finish', resolveWriter);
        writer.on('error', rejectWriter);
      });

      file.on('data', (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes > limitBytes) {
          const error = new Error(`Upload exceeds configured limit of ${gridStorageUploadLimit}`);
          error.statusCode = 413;
          file.unpipe(writer);
          file.resume();
          cleanupAndReject(error);
          return;
        }
        writer.write(chunk);
      });

      file.on('limit', () => {
        const error = new Error(`Upload exceeds configured limit of ${gridStorageUploadLimit}`);
        error.statusCode = 413;
        cleanupAndReject(error);
      });

      file.on('end', () => {
        if (writer && !writer.destroyed) {
          writer.end();
        }
      });

      file.on('error', (error) => {
        cleanupAndReject(error);
      });
    });

    busboy.on('error', (error) => {
      cleanupAndReject(error);
    });

    busboy.on('finish', async () => {
      if (finished) return;
      if (!fileReceived) {
        const error = new Error('Multipart upload requires a file field');
        error.statusCode = 400;
        await cleanupAndReject(error);
        return;
      }
      try {
        if (writer && !writer.destroyed) {
          writer.end();
          await writerClosedPromise;
        }
        finished = true;
        resolve({
          stream: createReadStream(tempPath),
          cleanup: async () => {
            await fs.unlink(tempPath).catch(() => {});
          },
          fields,
          fileName,
          contentType,
          byteLength: totalBytes
        });
      } catch (error) {
        await cleanupAndReject(error);
      }
    });

    req.pipe(busboy);
  });
}

function getGridStorageChunkingOptions(manifest = {}) {
  return {
    chunkSize: Number(manifest.storage?.chunkSize || manifest.graph?.stats?.chunkSize || 65536),
    chunkingAlgorithm: manifest.storage?.chunkingAlgorithm || manifest.graph?.stats?.chunkingAlgorithm || 'content-defined',
    minChunkSize: manifest.storage?.minChunkSize || manifest.graph?.stats?.minChunkSize,
    maxChunkSize: manifest.storage?.maxChunkSize || manifest.graph?.stats?.maxChunkSize
  };
}

function buildGridRecoveryEnvelopeFromGraph(manifest = {}, graphPayload = {}) {
  if (!Array.isArray(graphPayload.chunks) || !graphPayload.chunks.length) return null;
  if (!Array.isArray(graphPayload.uniqueChunks) || !graphPayload.uniqueChunks.length) return null;
  const chunkStats = {
    ...(manifest.graph?.stats || {}),
    ...(graphPayload.stats || {})
  };
  return {
    stateHash: manifest.stateHash || manifest.storageKey,
    byteLength: Number(manifest.byteLength || chunkStats.byteLength || 0),
    preview: manifest.preview || {},
    chunkPlan: {
      chunks: graphPayload.chunks,
      uniqueChunks: graphPayload.uniqueChunks,
      stats: {
        ...chunkStats,
        chunkCount: chunkStats.chunkCount || graphPayload.chunks.length,
        uniqueChunkCount: chunkStats.uniqueChunkCount || graphPayload.uniqueChunks.length
      }
    },
    graph: {
      model: 'content-addressed-chunk-graph',
      compressedPoints: graphPayload.compressedPoints || [],
      relativeLattice: graphPayload.relativeLattice || null,
      generators: graphPayload.generators || manifest.graph?.generatorSample || [],
      stats: chunkStats
    }
  };
}

async function readGridRawCacheBuffer(manifest = {}) {
  if (!manifest.storage?.relativePath) return null;
  try {
    return await fs.readFile(path.resolve(__dirname, '../../../runtime-data', manifest.storage.relativePath));
  } catch {
    return null;
  }
}

async function buildGridRecoveryEnvelope({ manifest = {}, graphPayload = {} } = {}) {
  const rawBuffer = await readGridRawCacheBuffer(manifest);
  if (rawBuffer) {
    return grid.buildStorageEnvelope(rawBuffer, getGridStorageChunkingOptions(manifest));
  }
  return buildGridRecoveryEnvelopeFromGraph(manifest, graphPayload);
}

async function ensureGridManifestText({ manifest = {}, graphPayload = {} } = {}) {
  const manifestPath = path.resolve(__dirname, '../../../runtime-data', manifest.storage?.manifestRelativePath || `grid-storage/${manifest.storageKey}.ndjson`);
  try {
    return await fs.readFile(manifestPath, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  const envelope = await buildGridRecoveryEnvelope({ manifest, graphPayload });
  if (!envelope) {
    const integrity = await assessGridStorageIntegrity(manifest, graphPayload);
    const degradedManifestText = buildDegradedManifestNdjson(manifest, graphPayload, integrity);
    await fs.writeFile(manifestPath, degradedManifestText);
    return degradedManifestText;
  }

  const manifestText = grid.exportStorageEnvelopeNdjson(envelope, {
    fileName: manifest.fileName,
    contentType: manifest.contentType,
    access: {
      mode: manifest.access?.mode || 'public',
      allowedRole: manifest.access?.allowedRole || null,
      ownerId: manifest.access?.ownerId || null,
      shareKeyRequired: Boolean(manifest.access?.shareKeyHash)
    }
  });
  await fs.writeFile(manifestPath, manifestText);
  return manifestText;
}

async function ensureGridVisualText({ manifest = {}, graphPayload = {} } = {}) {
  const visualPath = path.resolve(__dirname, '../../../runtime-data', manifest.storage?.visualRelativePath || `grid-storage/${manifest.storageKey}.svg`);
  try {
    return await fs.readFile(visualPath, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  const envelope = await buildGridRecoveryEnvelope({ manifest, graphPayload });
  if (!envelope) {
    const integrity = await assessGridStorageIntegrity(manifest, graphPayload);
    const degradedSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="760" viewBox="0 0 1120 760" role="img" aria-label="Degraded grid artifact">
  <rect width="1120" height="760" fill="#07111f" />
  <rect x="48" y="48" width="1024" height="664" rx="28" fill="#0f1a2b" stroke="#294060" stroke-width="2" />
  <text x="84" y="118" fill="#f8fbff" font-size="36" font-family="Arial, sans-serif" font-weight="700">Historical Grid Artifact Metadata</text>
  <text x="84" y="170" fill="#b6c7df" font-size="20" font-family="Arial, sans-serif">Storage key: ${manifest.storageKey || 'unknown'}</text>
  <text x="84" y="206" fill="#b6c7df" font-size="20" font-family="Arial, sans-serif">File: ${manifest.fileName || 'unknown'}</text>
  <text x="84" y="242" fill="#b6c7df" font-size="20" font-family="Arial, sans-serif">Type: ${manifest.contentType || 'application/octet-stream'}</text>
  <text x="84" y="278" fill="#b6c7df" font-size="20" font-family="Arial, sans-serif">Bytes: ${Number(manifest.byteLength || 0)}</text>
  <text x="84" y="340" fill="#ffcf8b" font-size="24" font-family="Arial, sans-serif" font-weight="700">Canonical runtime files are unavailable for this historical object.</text>
  <text x="84" y="384" fill="#d8e3f2" font-size="20" font-family="Arial, sans-serif">${integrity.guidance}</text>
  <text x="84" y="448" fill="#8fa6c2" font-size="18" font-family="Arial, sans-serif">Repair strategy: ${integrity.repairStrategy}</text>
  <text x="84" y="480" fill="#8fa6c2" font-size="18" font-family="Arial, sans-serif">Reason: ${integrity.reason}</text>
  <text x="84" y="560" fill="#8fa6c2" font-size="18" font-family="Arial, sans-serif">This placeholder is derived from persisted metadata only.</text>
</svg>`;
    await fs.writeFile(visualPath, degradedSvg);
    return degradedSvg;
  }

  const visualText = grid.renderStorageEnvelopeSvg(envelope, {
    fileName: manifest.fileName,
    contentType: manifest.contentType
  });
  await fs.writeFile(visualPath, visualText);
  return visualText;
}

async function resolveGridRepresentation(manifest = {}, workflow = null, graphPayload = null) {
  const explicit = manifest.representation || manifest.storage?.representation;
  if (explicit && explicit.canonicalReplayByteLength != null) {
    return {
      source: 'stored',
      estimated: false,
      ...explicit
    };
  }

  const manifestRelativePath = manifest.storage?.manifestRelativePath || `grid-storage/${manifest.storageKey || workflow?.context_json?.storageKey || 'unknown'}.ndjson`;
  const visualRelativePath = manifest.storage?.visualRelativePath || `grid-storage/${manifest.storageKey || workflow?.context_json?.storageKey || 'unknown'}.svg`;
  const rawRelativePath = manifest.storage?.relativePath || null;

  const manifestPath = path.resolve(__dirname, '../../../runtime-data', manifestRelativePath);
  const visualPath = path.resolve(__dirname, '../../../runtime-data', visualRelativePath);
  const rawPath = rawRelativePath ? path.resolve(__dirname, '../../../runtime-data', rawRelativePath) : null;

  const manifestByteLength = await safeFileSize(manifestPath);
  const visualByteLength = await safeFileSize(visualPath);
  const rawCacheByteLength = rawPath ? await safeFileSize(rawPath) : 0;

  let uniqueChunkByteLength = 0;
  try {
    const ndjson = await fs.readFile(manifestPath, 'utf8');
    const lines = ndjson.split(/\r?\n/).filter(Boolean);
    for (const line of lines) {
      try {
        const row = JSON.parse(line);
        if (row.type === 'chunk.unique') uniqueChunkByteLength += Number(row.byteLength || 0);
      } catch {
        // Ignore malformed lines in best-effort backfill mode.
      }
    }
  } catch {
    if (Array.isArray(graphPayload?.uniqueChunks) && graphPayload.uniqueChunks.length) {
      uniqueChunkByteLength = graphPayload.uniqueChunks.reduce((sum, chunk) => sum + Number(chunk.byteLength || 0), 0);
    } else {
      uniqueChunkByteLength = 0;
    }
  }

  const originalByteLength = Number(manifest.byteLength || workflow?.context_json?.byteLength || 0);
  const sampledRepresentationByteLength = Number(
    manifest.graph?.stats?.sampledRepresentationByteLength
    || workflow?.context_json?.graph?.stats?.sampledRepresentationByteLength
    || 0
  );
  const canonicalReplayByteLength = uniqueChunkByteLength + manifestByteLength;
  const convenienceOverheadByteLength = visualByteLength + rawCacheByteLength;
  const totalStoredByteLength = canonicalReplayByteLength + convenienceOverheadByteLength;

  return {
    source: 'derived',
    estimated: true,
    originalByteLength,
    uniqueChunkByteLength,
    manifestByteLength,
    visualByteLength,
    rawCacheByteLength,
    sampledRepresentationByteLength,
    canonicalReplayByteLength,
    convenienceOverheadByteLength,
    totalStoredByteLength,
    newUniqueChunkByteLength: null,
    reusedUniqueChunkByteLength: null,
    newBytesWrittenThisUpload: null,
    canonicalReplayRatio: toRatio(canonicalReplayByteLength, originalByteLength),
    sampledRepresentationRatio: toRatio(sampledRepresentationByteLength, originalByteLength),
    totalStoredRatio: toRatio(totalStoredByteLength, originalByteLength)
  };
}

async function loadGridStorageBinding(bindingKey) {
  const bindingRecord = await runtime.findGridStorageBinding(bindingKey);
  if (!bindingRecord) return null;
  const bindingWorkflow = bindingRecord.binding_workflow_id ? await runtime.getWorkflow(bindingRecord.binding_workflow_id) : null;
  const bindingArtifact = bindingWorkflow ? await runtime.getArtifactByType(bindingWorkflow.id, 'grid.storage.binding') : null;
  const binding = bindingArtifact?.payload_json || {
    bindingKey: bindingRecord.binding_key || bindingKey,
    storageKey: bindingRecord.storage_key,
    name: bindingRecord.name || '',
    access: bindingRecord.access_json || {},
    metadata: bindingRecord.metadata_json || {},
    workflowId: bindingRecord.binding_workflow_id || null
  };
  const storageWorkflow = bindingRecord.storage_workflow_id
    ? await runtime.getWorkflow(bindingRecord.storage_workflow_id)
    : await runtime.findGridStorageWorkflow(binding.storageKey);
  if (!storageWorkflow) {
    const error = new Error(`Grid storage item ${binding.storageKey} referenced by binding ${bindingKey} was not found`);
    error.statusCode = 404;
    throw error;
  }
  const [manifestArtifact, graphArtifact] = await Promise.all([
    runtime.getArtifactByType(storageWorkflow.id, 'grid.storage.manifest'),
    runtime.getArtifactByType(storageWorkflow.id, 'grid.storage.graph')
  ]);
  const graphPayload = graphArtifact?.payload_json || {};
  const manifest = manifestArtifact?.payload_json || {
    workflowId: storageWorkflow.id,
    storageKey: storageWorkflow.context_json?.storageKey,
    stateHash: storageWorkflow.context_json?.stateHash,
    fileName: storageWorkflow.context_json?.fileName,
    contentType: storageWorkflow.context_json?.contentType,
    byteLength: storageWorkflow.context_json?.byteLength,
    access: storageWorkflow.context_json?.access,
    preview: storageWorkflow.context_json?.preview,
    storage: storageWorkflow.context_json?.storage,
    graph: storageWorkflow.context_json?.graph,
    overlay: storageWorkflow.context_json?.overlay,
    representation: storageWorkflow.context_json?.storage?.representation || null
  };
  manifest.representation = await resolveGridRepresentation(manifest, storageWorkflow, graphPayload);
  return {
    bindingRecord,
    bindingWorkflow,
    binding,
    storageWorkflow,
    manifest,
    graphPayload
  };
}

function isTextualContentType(contentType = '') {
  const type = String(contentType || '').toLowerCase();
  return type.startsWith('text/')
    || type.includes('json')
    || type.includes('xml')
    || type.includes('javascript')
    || type.includes('svg')
    || type.includes('yaml')
    || type.includes('csv');
}

function isJsonContentType(contentType = '') {
  return String(contentType || '').toLowerCase().includes('json');
}

function mimeFamily(contentType = '') {
  const type = String(contentType || '').toLowerCase();
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  if (type.startsWith('image/')) return 'image';
  if (type.includes('pdf')) return 'pdf';
  if (isJsonContentType(type)) return 'json';
  if (isTextualContentType(type)) return 'text';
  return 'binary';
}

function computeSharedPrefixBytes(leftBuffer, rightBuffer) {
  const limit = Math.min(leftBuffer.length, rightBuffer.length);
  let index = 0;
  while (index < limit && leftBuffer[index] === rightBuffer[index]) index += 1;
  return index;
}

function computeSharedSuffixBytes(leftBuffer, rightBuffer, sharedPrefix = 0) {
  const maxLeft = leftBuffer.length - 1;
  const maxRight = rightBuffer.length - 1;
  let leftIndex = maxLeft;
  let rightIndex = maxRight;
  let count = 0;
  while (leftIndex >= sharedPrefix && rightIndex >= sharedPrefix && leftBuffer[leftIndex] === rightBuffer[rightIndex]) {
    count += 1;
    leftIndex -= 1;
    rightIndex -= 1;
  }
  return count;
}

function summarizeTextComparison(leftBuffer, rightBuffer) {
  const leftText = leftBuffer.toString('utf8');
  const rightText = rightBuffer.toString('utf8');
  const leftLines = leftText.split(/\r?\n/);
  const rightLines = rightText.split(/\r?\n/);
  const maxLines = Math.max(leftLines.length, rightLines.length);
  let changedLineCount = 0;
  for (let index = 0; index < maxLines; index += 1) {
    if ((leftLines[index] || '') !== (rightLines[index] || '')) changedLineCount += 1;
  }
  const tokenSet = (text) => new Set((text.match(/[A-Za-z0-9_./:-]+/g) || []).map((token) => token.toLowerCase()));
  const leftTokens = tokenSet(leftText);
  const rightTokens = tokenSet(rightText);
  const sharedTokens = [...leftTokens].filter((token) => rightTokens.has(token)).length;
  const unionCount = new Set([...leftTokens, ...rightTokens]).size;
  return {
    kind: 'text',
    leftLineCount: leftLines.length,
    rightLineCount: rightLines.length,
    changedLineCount,
    sharedTokenCount: sharedTokens,
    tokenSimilarity: unionCount ? Number((sharedTokens / unionCount).toFixed(4)) : 1
  };
}

function summarizeJsonComparison(leftBuffer, rightBuffer) {
  try {
    const leftJson = JSON.parse(leftBuffer.toString('utf8'));
    const rightJson = JSON.parse(rightBuffer.toString('utf8'));
    const leftKeys = Object.keys(leftJson && typeof leftJson === 'object' ? leftJson : {});
    const rightKeys = Object.keys(rightJson && typeof rightJson === 'object' ? rightJson : {});
    const changedKeys = [...new Set([...leftKeys, ...rightKeys])].filter((key) => JSON.stringify(leftJson?.[key]) !== JSON.stringify(rightJson?.[key]));
    return {
      kind: 'json',
      leftTopLevelKeys: leftKeys.length,
      rightTopLevelKeys: rightKeys.length,
      changedTopLevelKeys: changedKeys,
      changedTopLevelKeyCount: changedKeys.length
    };
  } catch {
    return null;
  }
}

function summarizeBinaryComparison(leftBuffer, rightBuffer, family, changedRegions, sharedUniqueByteLength) {
  const sharedPrefixBytes = computeSharedPrefixBytes(leftBuffer, rightBuffer);
  const sharedSuffixBytes = computeSharedSuffixBytes(leftBuffer, rightBuffer, sharedPrefixBytes);
  const byteDelta = rightBuffer.length - leftBuffer.length;
  return {
    kind: family,
    leftBytes: leftBuffer.length,
    rightBytes: rightBuffer.length,
    byteDelta,
    sharedPrefixBytes,
    sharedSuffixBytes,
    changedRegionDensity: Math.max(leftBuffer.length, rightBuffer.length)
      ? Number((changedRegions.length / Math.max(leftBuffer.length, rightBuffer.length)).toFixed(6))
      : 0,
    sharedUniqueByteLength
  };
}

function buildOverlayDiffSummary(leftOverlay = {}, rightOverlay = {}) {
  const family = leftOverlay.family || rightOverlay.family || 'binary';
  if (family === 'text') {
    return {
      family,
      lineDelta: Number(rightOverlay.lineCount || 0) - Number(leftOverlay.lineCount || 0),
      paragraphDelta: Number(rightOverlay.paragraphCount || 0) - Number(leftOverlay.paragraphCount || 0),
      tokenDelta: Number(rightOverlay.tokenCount || 0) - Number(leftOverlay.tokenCount || 0)
    };
  }
  if (family === 'json') {
    return {
      family,
      topLevelKeyDelta: Number(rightOverlay.topLevelKeys || 0) - Number(leftOverlay.topLevelKeys || 0),
      pathCountDelta: Number(rightOverlay.pathCount || 0) - Number(leftOverlay.pathCount || 0)
    };
  }
  if (family === 'image') {
    return {
      family,
      widthDelta: Number(rightOverlay.width || 0) - Number(leftOverlay.width || 0),
      heightDelta: Number(rightOverlay.height || 0) - Number(leftOverlay.height || 0)
    };
  }
  if (family === 'pdf') {
    return {
      family,
      pageDelta: Number(rightOverlay.pageCountEstimate || 0) - Number(leftOverlay.pageCountEstimate || 0),
      objectDelta: Number(rightOverlay.objectCountEstimate || 0) - Number(leftOverlay.objectCountEstimate || 0)
    };
  }
  if (family === 'archive') {
    return {
      family,
      entryDelta: Number(rightOverlay.localEntryCountEstimate || 0) - Number(leftOverlay.localEntryCountEstimate || 0)
    };
  }
  if (family === 'media') {
    return {
      family,
      atomDelta: Number((rightOverlay.atoms || []).length) - Number((leftOverlay.atoms || []).length)
    };
  }
  return {
    family,
    byteDelta: Number(rightOverlay.byteLength || 0) - Number(leftOverlay.byteLength || 0)
  };
}

async function loadGridStorageRecord(storageKey) {
  const workflow = await runtime.findGridStorageWorkflow(storageKey);
  if (!workflow) return null;
  const [manifestArtifact, graphArtifact, overlayArtifact] = await Promise.all([
    runtime.getArtifactByType(workflow.id, 'grid.storage.manifest'),
    runtime.getArtifactByType(workflow.id, 'grid.storage.graph'),
    runtime.getArtifactByType(workflow.id, 'grid.storage.overlay')
  ]);
  const graphPayload = graphArtifact?.payload_json || {};
  const manifest = manifestArtifact?.payload_json || {
    workflowId: workflow.id,
    storageKey: workflow.context_json?.storageKey,
    stateHash: workflow.context_json?.stateHash,
    fileName: workflow.context_json?.fileName,
    contentType: workflow.context_json?.contentType,
    byteLength: workflow.context_json?.byteLength,
    access: workflow.context_json?.access,
    preview: workflow.context_json?.preview,
    storage: workflow.context_json?.storage,
    graph: workflow.context_json?.graph,
    overlay: overlayArtifact?.payload_json?.overlay || workflow.context_json?.overlay,
    ingest: overlayArtifact?.payload_json?.ingest || workflow.context_json?.ingest,
    representation: workflow.context_json?.storage?.representation || null
  };
  manifest.representation = await resolveGridRepresentation(manifest, workflow, graphPayload);
  manifest.integrity = await assessGridStorageIntegrity(manifest, graphPayload);
  return { workflow, manifest, graphPayload, overlayPayload: overlayArtifact?.payload_json || null };
}

function buildHealthyGridIntegrity(storageKey) {
  return {
    storageKey,
    degraded: false,
    canReplay: true,
    canReadContent: true,
    canStreamBlob: true,
    canRenderManifest: true,
    canRenderVisual: true,
    manifestFilePresent: true,
    visualFilePresent: true,
    rawCachePresent: writeGridRawCache,
    hasChunkTopology: true,
    repairStrategy: writeGridRawCache ? 'raw-cache' : 'graph-topology',
    reason: 'replayable',
    guidance: 'Canonical replay can be rebuilt from stored runtime artifacts.'
  };
}

function graphPayloadFromEnvelope(envelope = {}) {
  return {
    chunks: envelope.chunkPlan?.chunks || [],
    uniqueChunks: envelope.chunkPlan?.uniqueChunks || [],
    compressedPoints: envelope.graph?.compressedPoints || [],
    relativeLattice: envelope.graph?.relativeLattice || null,
    generators: envelope.graph?.generators || [],
    stats: envelope.graph?.stats || {}
  };
}

async function persistGridStorageObject({
  buffer,
  fileName,
  contentType,
  visibility,
  allowedRole,
  shareKey,
  senderId,
  chunkSize = 65536,
  chunkingAlgorithm = 'content-defined',
  minChunkSize,
  maxChunkSize
}) {
  const envelope = grid.buildStorageEnvelope(buffer, {
    chunkSize,
    chunkingAlgorithm,
    minChunkSize,
    maxChunkSize
  });
  const overlay = grid.buildFormatOverlay(buffer, { contentType, fileName });
  const storageKey = envelope.stateHash;
  const access = buildGridAccessPolicy({ visibility, allowedRole, shareKey, senderId });
  const relativePath = `grid-storage/${storageKey}.bin`;
  const manifestRelativePath = `grid-storage/${storageKey}.ndjson`;
  const visualRelativePath = `grid-storage/${storageKey}.svg`;
  const absolutePath = path.join(gridStorageDir, `${storageKey}.bin`);
  const manifestAbsolutePath = path.join(gridStorageDir, `${storageKey}.ndjson`);
  const visualAbsolutePath = path.join(gridStorageDir, `${storageKey}.svg`);

  const existingWorkflow = await runtime.findGridStorageWorkflow(storageKey);
  if (existingWorkflow) {
    const manifestArtifact = await runtime.getArtifactByType(existingWorkflow.id, 'grid.storage.manifest');
    const manifest = manifestArtifact?.payload_json || {
      workflowId: existingWorkflow.id,
      storageKey,
      stateHash: existingWorkflow.context_json?.stateHash || envelope.stateHash,
      fileName: existingWorkflow.context_json?.fileName || fileName,
      contentType: existingWorkflow.context_json?.contentType || contentType,
      byteLength: existingWorkflow.context_json?.byteLength || buffer.length,
      access: existingWorkflow.context_json?.access || access,
      preview: existingWorkflow.context_json?.preview || envelope.preview,
      storage: existingWorkflow.context_json?.storage || {},
      graph: existingWorkflow.context_json?.graph || {}
    };
    const representation = await resolveGridRepresentation(manifest, existingWorkflow);
    if (!representation.sampledRepresentationByteLength && envelope.graph.stats?.sampledRepresentationByteLength) {
      representation.sampledRepresentationByteLength = envelope.graph.stats.sampledRepresentationByteLength;
      representation.sampledRepresentationRatio = toRatio(
        representation.sampledRepresentationByteLength,
        representation.originalByteLength || buffer.length
      );
    }
    const mergedStats = {
      ...(envelope.graph.stats || {}),
      ...(manifest.graph?.stats || existingWorkflow.context_json?.graph?.stats || {})
    };

    return {
      stored: {
        workflowId: existingWorkflow.id,
        headId: existingWorkflow.current_head_id,
        storageKey,
        reused: true
      },
      storageKey,
      access: manifest.access || existingWorkflow.context_json?.access || access,
      envelope,
      representation,
      fileName: manifest.fileName || existingWorkflow.context_json?.fileName || fileName,
      contentType: manifest.contentType || existingWorkflow.context_json?.contentType || contentType,
      byteLength: Number(manifest.byteLength || existingWorkflow.context_json?.byteLength || buffer.length),
      preview: manifest.preview || existingWorkflow.context_json?.preview || envelope.preview,
      integrity: await assessGridStorageIntegrity(manifest, graphPayloadFromEnvelope(envelope)),
      graph: {
        stats: mergedStats,
        generators: envelope.graph.generators,
        compressedPoints: envelope.graph.compressedPoints,
        relativeLattice: envelope.graph.relativeLattice,
        uniqueChunkSample: envelope.chunkPlan.uniqueChunks.slice(0, 8)
      },
      overlay,
      links: {
        manifest: `/api/grid/storage/${storageKey}`,
        replay: `/api/grid/storage/${storageKey}/replay`,
        content: `/api/grid/storage/${storageKey}/content`,
        ndjson: `/api/grid/storage/${storageKey}/graph.ndjson`,
        visual: `/api/grid/storage/${storageKey}/visual.svg`,
        blob: `/api/grid/storage/${storageKey}/blob`,
        overlay: `/api/grid/storage/${storageKey}/overlay`
      }
    };
  }

  let newUniqueChunkByteLength = 0;
  let reusedUniqueChunkByteLength = 0;
  const seenNewChunkHashes = new Set();
  const seenExistingChunkHashes = new Set();
  for (const chunk of envelope.chunkPlan.chunks) {
    const chunkBuffer = buffer.subarray(chunk.start, chunk.start + chunk.length);
    const chunkPath = path.join(gridChunkDir, `${chunk.hash}.bin`);
    try {
      await fs.access(chunkPath);
      if (!seenExistingChunkHashes.has(chunk.hash)) {
        reusedUniqueChunkByteLength += chunkBuffer.length;
        seenExistingChunkHashes.add(chunk.hash);
      }
    } catch {
      await fs.writeFile(chunkPath, chunkBuffer);
      if (!seenNewChunkHashes.has(chunk.hash)) {
        newUniqueChunkByteLength += chunkBuffer.length;
        seenNewChunkHashes.add(chunk.hash);
      }
    }
  }

  const manifestText = grid.exportStorageEnvelopeNdjson(envelope, {
    fileName,
    contentType,
    access: {
      mode: access.mode,
      allowedRole: access.allowedRole,
      ownerId: access.ownerId,
      shareKeyRequired: Boolean(access.shareKeyHash)
    }
  });
  const visualText = grid.renderStorageEnvelopeSvg(envelope, {
    fileName,
    contentType
  });
  if (writeGridRawCache) {
    await fs.writeFile(absolutePath, buffer);
  }
  await fs.writeFile(manifestAbsolutePath, manifestText);
  await fs.writeFile(visualAbsolutePath, visualText);
  const representation = buildGridRepresentationStats({
    byteLength: buffer.length,
    envelope,
    manifestText,
    visualText,
    newUniqueChunkByteLength,
    reusedUniqueChunkByteLength,
    rawCacheByteLength: writeGridRawCache ? buffer.length : 0
  });
  const ingest = {
    transport: 'buffered',
    mode: 'buffered-envelope-generation',
    sampleWindowBytes: envelope.graph.stats.sampledByteLength,
    chunkingAlgorithm: envelope.graph.stats.chunkingAlgorithm
  };

  const stored = await runtime.createGridStorageWorkflow({
    senderId,
    storageKey,
    stateHash: envelope.stateHash,
    fileName,
    contentType,
    byteLength: buffer.length,
    access,
    graph: {
      compressedPoints: envelope.graph.compressedPoints,
      generators: envelope.graph.generators,
      relativeLattice: envelope.graph.relativeLattice,
      chunks: envelope.chunkPlan.chunks,
      uniqueChunks: envelope.chunkPlan.uniqueChunks,
      stats: envelope.graph.stats
    },
    preview: envelope.preview,
    storage: {
      relativePath: writeGridRawCache ? relativePath : null,
      manifestRelativePath,
      visualRelativePath,
      chunkDirectory: 'grid-storage/chunks',
      engine: 'grid-storage-v2',
      lookup: 'content-addressed-chunk-map',
      chunkingAlgorithm: envelope.graph.stats.chunkingAlgorithm,
      chunkSize: envelope.graph.stats.chunkSize,
      minChunkSize: envelope.graph.stats.minChunkSize,
      maxChunkSize: envelope.graph.stats.maxChunkSize,
      chunkCount: envelope.chunkPlan.stats.chunkCount,
      uniqueChunkCount: envelope.chunkPlan.stats.uniqueChunkCount,
      bucket: envelope.graph.generators[0]?.bucket ?? 0,
      rawCacheEnabled: writeGridRawCache,
      representation
    },
    visual: {
      relativePath: visualRelativePath,
      format: 'image/svg+xml',
      width: 1120,
      height: 760,
      model: 'grid-storage-visual-artifact'
    },
    overlay,
    ingest
  });

  return {
    stored,
    storageKey,
    access,
    envelope,
    fileName,
    contentType,
    byteLength: buffer.length,
    preview: envelope.preview,
    integrity: buildHealthyGridIntegrity(storageKey),
    graph: {
      stats: envelope.graph.stats,
      generators: envelope.graph.generators,
      compressedPoints: envelope.graph.compressedPoints,
      relativeLattice: envelope.graph.relativeLattice,
      uniqueChunkSample: envelope.chunkPlan.uniqueChunks.slice(0, 8)
    },
    overlay,
    ingest,
    representation,
    links: {
      manifest: `/api/grid/storage/${storageKey}`,
      replay: `/api/grid/storage/${storageKey}/replay`,
      content: `/api/grid/storage/${storageKey}/content`,
      ndjson: `/api/grid/storage/${storageKey}/graph.ndjson`,
      visual: `/api/grid/storage/${storageKey}/visual.svg`,
      blob: `/api/grid/storage/${storageKey}/blob`,
      overlay: `/api/grid/storage/${storageKey}/overlay`
    }
  };
}

async function persistGridStorageStream({
  stream,
  fileName,
  contentType,
  visibility,
  allowedRole,
  shareKey,
  senderId,
  chunkSize = 65536,
  chunkingAlgorithm = 'content-defined',
  minChunkSize,
  maxChunkSize,
  transport = 'raw-stream'
}) {
  const access = buildGridAccessPolicy({ visibility, allowedRole, shareKey, senderId });
  const tempRawPath = path.join(gridIncomingDir, `${Date.now()}-${uuid()}.bin`);
  let rawWriter = null;
  let rawWriterClosed = Promise.resolve();
  let rawTempCommitted = false;
  let newUniqueChunkByteLength = 0;
  let reusedUniqueChunkByteLength = 0;
  const pendingChunkWrites = [];

  try {
    if (writeGridRawCache) {
      rawWriter = createWriteStream(tempRawPath);
      rawWriterClosed = new Promise((resolve, reject) => {
        rawWriter.on('finish', resolve);
        rawWriter.on('error', reject);
      });
    }

    const envelope = await grid.buildStorageEnvelopeFromStream(stream, {
    chunkSize,
    chunkingAlgorithm,
    minChunkSize,
    maxChunkSize,
    onData: async (chunk) => {
      if (!writeGridRawCache) return;
      if (!rawWriter) return;
      if (!rawWriter.write(chunk)) {
        await new Promise((resolve) => rawWriter.once('drain', resolve));
      }
    },
    onChunk: async ({ buffer: chunkBuffer, entry, isNewUniqueChunk }) => {
      const chunkPath = path.join(gridChunkDir, `${entry.hash}.bin`);
      if (isNewUniqueChunk) {
        newUniqueChunkByteLength += chunkBuffer.length;
        pendingChunkWrites.push(fs.writeFile(chunkPath, chunkBuffer));
      } else {
        reusedUniqueChunkByteLength += chunkBuffer.length;
      }
    }
    });

    await Promise.all(pendingChunkWrites);
    if (rawWriter) {
      rawWriter.end();
      await rawWriterClosed;
    }

    const rawCachePath = path.join(gridStorageDir, `${envelope.stateHash}.bin`);
    if (writeGridRawCache) {
      await fs.rename(tempRawPath, rawCachePath).catch(async () => {
        const staged = await fs.readFile(tempRawPath);
        await fs.writeFile(rawCachePath, staged);
        await fs.unlink(tempRawPath).catch(() => {});
      });
      rawTempCommitted = true;
    }

    const existingWorkflow = await runtime.findGridStorageWorkflow(envelope.stateHash);
    const overlayBuffer = writeGridRawCache
      ? await fs.readFile(rawCachePath).catch(() => Buffer.alloc(0))
      : await rebuildGridBufferFromManifest({
        storageKey: envelope.stateHash,
        fileName,
        contentType,
        access,
        storage: {},
        graph: { stats: envelope.graph.stats }
      }, {
        chunks: envelope.chunkPlan.chunks,
        uniqueChunks: envelope.chunkPlan.uniqueChunks,
        compressedPoints: envelope.graph.compressedPoints,
        relativeLattice: envelope.graph.relativeLattice,
        generators: envelope.graph.generators,
        stats: envelope.graph.stats
      }).then((result) => result.buffer);
    const overlay = grid.buildFormatOverlay(overlayBuffer, { contentType, fileName });

    const manifestText = grid.exportStorageEnvelopeNdjson(envelope, {
    fileName,
    contentType,
    access: {
      mode: access.mode,
      allowedRole: access.allowedRole,
      ownerId: access.ownerId,
      shareKeyRequired: Boolean(access.shareKeyHash)
    }
  });
  const visualText = grid.renderStorageEnvelopeSvg(envelope, { fileName, contentType });
    const manifestRelativePath = `grid-storage/${envelope.stateHash}.ndjson`;
    const visualRelativePath = `grid-storage/${envelope.stateHash}.svg`;
    await fs.writeFile(path.join(gridStorageDir, `${envelope.stateHash}.ndjson`), manifestText);
    await fs.writeFile(path.join(gridStorageDir, `${envelope.stateHash}.svg`), visualText);

    if (existingWorkflow) {
      const manifestArtifact = await runtime.getArtifactByType(existingWorkflow.id, 'grid.storage.manifest');
      const manifest = manifestArtifact?.payload_json || {
        workflowId: existingWorkflow.id,
        storageKey: envelope.stateHash,
        stateHash: envelope.stateHash,
        fileName: existingWorkflow.context_json?.fileName || fileName,
        contentType: existingWorkflow.context_json?.contentType || contentType,
        byteLength: existingWorkflow.context_json?.byteLength || envelope.byteLength,
        access: existingWorkflow.context_json?.access || access,
        preview: existingWorkflow.context_json?.preview || envelope.preview,
        storage: existingWorkflow.context_json?.storage || {},
        graph: existingWorkflow.context_json?.graph || {}
      };
      const representation = await resolveGridRepresentation(manifest, existingWorkflow);
      return {
        stored: {
          workflowId: existingWorkflow.id,
          headId: existingWorkflow.current_head_id,
          storageKey: envelope.stateHash,
          reused: true
        },
        storageKey: envelope.stateHash,
        access: manifest.access || access,
        envelope,
        representation,
        fileName: manifest.fileName || fileName,
        contentType: manifest.contentType || contentType,
        byteLength: Number(manifest.byteLength || envelope.byteLength),
        preview: manifest.preview || envelope.preview,
        integrity: await assessGridStorageIntegrity(manifest, graphPayloadFromEnvelope(envelope)),
        graph: {
          stats: { ...(envelope.graph.stats || {}), ...(manifest.graph?.stats || {}) },
          generators: envelope.graph.generators,
          compressedPoints: envelope.graph.compressedPoints,
          relativeLattice: envelope.graph.relativeLattice,
          uniqueChunkSample: envelope.chunkPlan.uniqueChunks.slice(0, 8)
        },
        overlay,
        ingest: {
          transport,
          mode: 'streamed-envelope-generation',
          sampleWindowBytes: envelope.graph.stats.sampledByteLength,
          chunkingAlgorithm: envelope.graph.stats.chunkingAlgorithm
        },
        links: {
          manifest: `/api/grid/storage/${envelope.stateHash}`,
          replay: `/api/grid/storage/${envelope.stateHash}/replay`,
          content: `/api/grid/storage/${envelope.stateHash}/content`,
          ndjson: `/api/grid/storage/${envelope.stateHash}/graph.ndjson`,
          visual: `/api/grid/storage/${envelope.stateHash}/visual.svg`,
          blob: `/api/grid/storage/${envelope.stateHash}/blob`,
          overlay: `/api/grid/storage/${envelope.stateHash}/overlay`
        }
      };
    }

    const representation = buildGridRepresentationStats({
      byteLength: envelope.byteLength,
      envelope,
      manifestText,
      visualText,
      newUniqueChunkByteLength,
      reusedUniqueChunkByteLength,
      rawCacheByteLength: writeGridRawCache ? envelope.byteLength : 0
    });
    const stored = await runtime.createGridStorageWorkflow({
    senderId,
    storageKey: envelope.stateHash,
    stateHash: envelope.stateHash,
    fileName,
    contentType,
    byteLength: envelope.byteLength,
    access,
    graph: {
      compressedPoints: envelope.graph.compressedPoints,
      generators: envelope.graph.generators,
      relativeLattice: envelope.graph.relativeLattice,
      chunks: envelope.chunkPlan.chunks,
      uniqueChunks: envelope.chunkPlan.uniqueChunks,
      stats: envelope.graph.stats
    },
    preview: envelope.preview,
    storage: {
      relativePath: writeGridRawCache ? `grid-storage/${envelope.stateHash}.bin` : null,
      manifestRelativePath,
      visualRelativePath,
      chunkDirectory: 'grid-storage/chunks',
      engine: 'grid-storage-v2',
      lookup: 'content-addressed-chunk-map',
      chunkingAlgorithm: envelope.graph.stats.chunkingAlgorithm,
      chunkSize: envelope.graph.stats.chunkSize,
      minChunkSize: envelope.graph.stats.minChunkSize,
      maxChunkSize: envelope.graph.stats.maxChunkSize,
      chunkCount: envelope.chunkPlan.stats.chunkCount,
      uniqueChunkCount: envelope.chunkPlan.stats.uniqueChunkCount,
      bucket: envelope.graph.generators[0]?.bucket ?? 0,
      rawCacheEnabled: writeGridRawCache,
      representation
    },
    visual: {
      relativePath: visualRelativePath,
      format: 'image/svg+xml',
      width: 1120,
      height: 760,
      model: 'grid-storage-visual-artifact'
    },
    overlay,
    ingest: {
      transport,
      mode: 'streamed-envelope-generation',
      sampleWindowBytes: envelope.graph.stats.sampledByteLength,
      chunkingAlgorithm: envelope.graph.stats.chunkingAlgorithm
    }
  });

    return {
      stored,
      storageKey: envelope.stateHash,
      access,
      envelope,
      fileName,
      contentType,
      byteLength: envelope.byteLength,
      preview: envelope.preview,
      integrity: buildHealthyGridIntegrity(envelope.stateHash),
      graph: {
        stats: envelope.graph.stats,
        generators: envelope.graph.generators,
        compressedPoints: envelope.graph.compressedPoints,
        relativeLattice: envelope.graph.relativeLattice,
        uniqueChunkSample: envelope.chunkPlan.uniqueChunks.slice(0, 8)
      },
      overlay,
      ingest: {
        transport,
        mode: 'streamed-envelope-generation',
        sampleWindowBytes: envelope.graph.stats.sampledByteLength,
        chunkingAlgorithm: envelope.graph.stats.chunkingAlgorithm
      },
      representation,
      links: {
        manifest: `/api/grid/storage/${envelope.stateHash}`,
        replay: `/api/grid/storage/${envelope.stateHash}/replay`,
        content: `/api/grid/storage/${envelope.stateHash}/content`,
        ndjson: `/api/grid/storage/${envelope.stateHash}/graph.ndjson`,
        visual: `/api/grid/storage/${envelope.stateHash}/visual.svg`,
        blob: `/api/grid/storage/${envelope.stateHash}/blob`,
        overlay: `/api/grid/storage/${envelope.stateHash}/overlay`
      }
    };
  } catch (error) {
    if (rawWriter && !rawWriter.destroyed) {
      rawWriter.destroy();
    }
    if (writeGridRawCache && !rawTempCommitted) {
      await fs.unlink(tempRawPath).catch(() => {});
    }
    throw error;
  }
}

async function buildGridStorageComparison(leftKey, rightKey) {
  const [leftRecord, rightRecord] = await Promise.all([
    loadGridStorageRecord(leftKey),
    loadGridStorageRecord(rightKey)
  ]);
  if (!leftRecord || !rightRecord) {
    const error = new Error('Both left and right storage keys must exist');
    error.statusCode = 404;
    throw error;
  }
  const { workflow: leftWorkflow, manifest: leftManifest, graphPayload: leftGraphPayload } = leftRecord;
  const { workflow: rightWorkflow, manifest: rightManifest, graphPayload: rightGraphPayload } = rightRecord;

  const [leftReplay, rightReplay] = await Promise.all([
    rebuildGridBufferFromManifest({ ...leftManifest, storageKey: leftKey }, leftGraphPayload),
    rebuildGridBufferFromManifest({ ...rightManifest, storageKey: rightKey }, rightGraphPayload)
  ]);

  const leftChunks = leftReplay.chunkEntries || [];
  const rightChunks = rightReplay.chunkEntries || [];
  const maxChunkCount = Math.max(leftChunks.length, rightChunks.length);
  const changedRegions = [];
  for (let index = 0; index < maxChunkCount; index += 1) {
    const leftChunk = leftChunks[index] || null;
    const rightChunk = rightChunks[index] || null;
    if (!leftChunk || !rightChunk || leftChunk.hash !== rightChunk.hash || leftChunk.length !== rightChunk.length) {
      changedRegions.push({
        index,
        start: leftChunk?.start ?? rightChunk?.start ?? 0,
        left: leftChunk ? { hash: leftChunk.hash, length: leftChunk.length } : null,
        right: rightChunk ? { hash: rightChunk.hash, length: rightChunk.length } : null
      });
    }
  }

  const leftUnique = new Map((leftReplay.lines || []).filter((row) => row.type === 'chunk.unique').map((row) => [row.hash, Number(row.byteLength || 0)]));
  const rightUnique = new Map((rightReplay.lines || []).filter((row) => row.type === 'chunk.unique').map((row) => [row.hash, Number(row.byteLength || 0)]));
  const sharedHashes = [...leftUnique.keys()].filter((hash) => rightUnique.has(hash));
  const sharedUniqueByteLength = sharedHashes.reduce((sum, hash) => sum + Math.min(leftUnique.get(hash) || 0, rightUnique.get(hash) || 0), 0);
  const family = mimeFamily(leftManifest.contentType || rightManifest.contentType || '');
  const textSummary = isTextualContentType(leftManifest.contentType || rightManifest.contentType || '')
    ? summarizeTextComparison(leftReplay.buffer, rightReplay.buffer)
    : null;
  const jsonSummary = isJsonContentType(leftManifest.contentType || rightManifest.contentType || '')
    ? summarizeJsonComparison(leftReplay.buffer, rightReplay.buffer)
    : null;
  const binarySummary = summarizeBinaryComparison(leftReplay.buffer, rightReplay.buffer, family, changedRegions, sharedUniqueByteLength);
  const leftOverlay = leftManifest.overlay || grid.buildFormatOverlay(leftReplay.buffer, {
    contentType: leftManifest.contentType,
    fileName: leftManifest.fileName
  });
  const rightOverlay = rightManifest.overlay || grid.buildFormatOverlay(rightReplay.buffer, {
    contentType: rightManifest.contentType,
    fileName: rightManifest.fileName
  });

  return {
    comparedAt: new Date().toISOString(),
    left: {
      storageKey: leftKey,
      fileName: leftManifest.fileName,
      contentType: leftManifest.contentType,
      byteLength: Number(leftManifest.byteLength || leftReplay.buffer.length),
      representation: leftManifest.representation,
      chunkCount: leftChunks.length
    },
    right: {
      storageKey: rightKey,
      fileName: rightManifest.fileName,
      contentType: rightManifest.contentType,
      byteLength: Number(rightManifest.byteLength || rightReplay.buffer.length),
      representation: rightManifest.representation,
      chunkCount: rightChunks.length
    },
    diff: {
      sameContent: leftKey === rightKey,
      sharedUniqueChunkCount: sharedHashes.length,
      sharedUniqueByteLength,
      sharedByteRatioLeft: toRatio(sharedUniqueByteLength, Number(leftManifest.byteLength || leftReplay.buffer.length)),
      sharedByteRatioRight: toRatio(sharedUniqueByteLength, Number(rightManifest.byteLength || rightReplay.buffer.length)),
      changedChunkCount: changedRegions.length,
      changedRegions: changedRegions.slice(0, 64),
      leftOnlyUniqueChunkCount: [...leftUnique.keys()].filter((hash) => !rightUnique.has(hash)).length,
      rightOnlyUniqueChunkCount: [...rightUnique.keys()].filter((hash) => !leftUnique.has(hash)).length
    },
    analysis: {
      family,
      summary: jsonSummary || textSummary || binarySummary,
      text: textSummary,
      json: jsonSummary,
      binary: binarySummary,
      overlays: {
        left: leftOverlay,
        right: rightOverlay,
        diff: buildOverlayDiffSummary(leftOverlay, rightOverlay)
      }
    }
  };
}


function projectForView(view, payload) {
  if (!payload) return payload;
  if (view === 'customer') {
    return {
      workflowId: payload.workflowId,
      summary: payload.summary || (payload.mode === 'created' ? 'Channel ready' : undefined),
      status: payload.status || (payload.mode === 'created' ? 'ready' : undefined),
      message: payload.message?.body || payload.customerMessage || payload.summary || (payload.mode === 'created' ? `Channel ${payload.channelName || payload.workflowId} is ready` : undefined)
    };
  }
  if (view === 'ops') {
    return {
      workflowId: payload.workflowId,
      summary: payload.summary || (payload.mode === 'created' ? 'Channel demo created' : undefined),
      status: payload.status || (payload.mode === 'created' ? 'ready' : undefined),
      detail: payload.message || payload.eventPayload || payload
    };
  }
  if (view === 'audit') return { workflowId: payload.workflowId, type: payload.type || payload.eventType || 'event', payload };
  return payload;
}

function deriveIdempotencyKey(prefix, req) {
  return req.body.idempotencyKey || `${prefix}:${hashJson(req.body || {})}`;
}

function buildMachineRunIdempotencyKey(body = {}) {
  if (body.idempotencyKey) return String(body.idempotencyKey);
  return `machine.run:${String(body.machineId || 'default-machine')}:${hashJson({
    templateId: body.templateId || null,
    name: body.name || null,
    input: body.input || '',
    steps: Array.isArray(body.steps) ? body.steps : [],
    variables: body.variables && typeof body.variables === 'object' ? body.variables : {},
    references: Array.isArray(body.references) ? body.references : [],
    docs: Array.isArray(body.docs) ? body.docs : [],
    metadata: body.metadata && typeof body.metadata === 'object' ? body.metadata : {},
    scopeKey: body.scopeKey || null
  })}`;
}

async function findMachineRunByIdempotencyKey(idempotencyKey) {
  const { rows } = await getPool().query(
    `SELECT id, current_head_id, status
       FROM workflows
      WHERE type = 'workflow_chain'
        AND context_json->'metadata'->>'machineRunKey' = $1
      ORDER BY created_at DESC
      LIMIT 1`,
    [idempotencyKey]
  );
  return rows[0] || null;
}

function resolveMachineTemplate(templateId) {
  if (!templateId) return null;
  return getBuilderTemplates().find((template) => template.id === templateId) || null;
}

function buildMachineRunPayload(body = {}) {
  const template = resolveMachineTemplate(body.templateId);
  if (body.templateId && !template) {
    const error = new Error(`Unknown machine template "${body.templateId}"`);
    error.statusCode = 400;
    throw error;
  }

  const machineRunKey = buildMachineRunIdempotencyKey(body);
  const steps = Array.isArray(body.steps) && body.steps.length ? body.steps : (template?.steps || []);
  const metadata = {
    ...(template?.metadata || {}),
    ...(body.metadata && typeof body.metadata === 'object' ? body.metadata : {}),
    runMode: 'machine_run',
    machineId: body.machineId || 'default-machine',
    scopeKey: body.scopeKey || null,
    templateId: template?.id || null,
    machineRunKey,
    submittedVia: body.submittedVia || 'machine-runner'
  };

  return {
    machineRunKey,
    name: body.name || template?.name || 'Machine Run',
    input: body.input ?? template?.input ?? '',
    steps,
    senderId: body.senderId || body.machineId || 'machine-runner',
    variables: {
      ...(template?.variables && typeof template.variables === 'object' ? template.variables : {}),
      ...(body.variables && typeof body.variables === 'object' ? body.variables : {})
    },
    references: Array.isArray(body.references) ? body.references : [],
    docs: Array.isArray(body.docs) ? body.docs : [],
    metadata,
    template
  };
}

function summarizeMachineWorkflow(workflow) {
  const context = workflow?.context_json || {};
  return {
    workflowId: workflow.id,
    workflowType: workflow.type,
    machine: {
      machineId: context.metadata?.machineId || null,
      scopeKey: context.metadata?.scopeKey || null,
      machineRunKey: context.metadata?.machineRunKey || null,
      templateId: context.metadata?.templateId || null
    },
    status: workflow.status,
    projectionVersion: workflow.current_head_id,
    stateHash: hashJson(context || {}),
    summary: {
      title: context.name || 'Machine Run',
      status: workflow.status,
      output: context.output,
      files: Array.isArray(context.files) ? context.files.length : 0,
      sessionRecords: Array.isArray(context.sessionRecords) ? context.sessionRecords.length : 0,
      timelineSteps: Array.isArray(context.timeline) ? context.timeline.length : 0
    },
    context: {
      input: context.input,
      variables: context.variables || {},
      output: context.output,
      files: context.files || [],
      sessionRecords: context.sessionRecords || [],
      references: context.references || [],
      sharedDocs: context.sharedDocs || [],
      metadata: context.metadata || {},
      timeline: context.timeline || []
    },
    history: {
      heads: workflow.history || [],
      notes: workflow.notes || [],
      artifacts: workflow.artifacts || [],
      schedules: workflow.schedules || []
    },
    links: {
      workflow: `/api/workflows/${workflow.id}`,
      observe: `/api/machines/runs/${workflow.id}/observe`,
      affordances: `/api/machines/runs/${workflow.id}/affordances`,
      intentBase: `/api/machines/runs/${workflow.id}/intents`
    }
  };
}

function summarizeBenchmarkWorkflow(workflow) {
  const context = workflow?.context_json || {};
  return {
    benchmarkId: workflow.id,
    workflowId: workflow.id,
    workflowType: workflow.type,
    status: context.status || workflow.status,
    startedAt: context.startedAt || workflow.created_at,
    completedAt: context.completedAt || null,
    benchmarkType: context.benchmarkType || 'transaction-benchmark',
    options: context.options || {},
    result: context.result || null,
    error: context.error || null,
    links: {
      workflow: `/api/workflows/${workflow.id}`,
      benchmark: `/api/benchmarks/${workflow.id}`
    }
  };
}

function registerStreamConnection(req, meta = {}) {
  const connectionId = String(req.query.connectionId || uuid());
  activeStreamConnections.set(connectionId, {
    connectionId,
    workflowId: meta.workflowId || null,
    subscriptionType: meta.subscriptionType || SUBSCRIPTION_TYPES.FIREHOSE,
    workflowView: meta.workflowView || 'raw',
    requestedTypes: Array.isArray(meta.requestedTypes) ? meta.requestedTypes : [],
    observerId: String(req.query.observerId || ''),
    participantId: String(req.query.participantId || ''),
    remoteAddress: req.headers['x-forwarded-for'] || req.socket?.remoteAddress || req.ip || '',
    userAgent: String(req.headers['user-agent'] || ''),
    connectedAt: new Date().toISOString()
  });
  return connectionId;
}

function unregisterStreamConnection(connectionId) {
  if (!connectionId) return;
  activeStreamConnections.delete(connectionId);
}

function summarizeActiveStreams() {
  const connections = [...activeStreamConnections.values()].map((item) => ({
    ...item,
    ageSeconds: Math.max(0, Math.round((Date.now() - new Date(item.connectedAt).getTime()) / 1000))
  }));
  const bySubscriptionType = Object.values(connections.reduce((acc, item) => {
    const key = item.subscriptionType || SUBSCRIPTION_TYPES.FIREHOSE;
    acc[key] = acc[key] || { subscriptionType: key, count: 0 };
    acc[key].count += 1;
    return acc;
  }, {})).sort((a, b) => b.count - a.count);
  const byWorkflow = Object.values(connections.reduce((acc, item) => {
    const key = item.workflowId || 'global';
    if (!acc[key]) {
      acc[key] = {
        workflowId: item.workflowId,
        count: 0,
        views: new Set(),
        subscriptionTypes: new Set(),
        connectionIds: []
      };
    }
    acc[key].count += 1;
    if (item.workflowView) acc[key].views.add(item.workflowView);
    if (item.subscriptionType) acc[key].subscriptionTypes.add(item.subscriptionType);
    acc[key].connectionIds.push(item.connectionId);
    return acc;
  }, {})).map((item) => ({
    workflowId: item.workflowId,
    count: item.count,
    views: [...item.views].sort(),
    subscriptionTypes: [...item.subscriptionTypes].sort(),
    connectionIds: item.connectionIds
  })).sort((a, b) => b.count - a.count);

  return {
    activeConnections: connections.length,
    bySubscriptionType,
    byWorkflow,
    connections
  };
}

async function collectRuntimeMetrics() {
  const pool = getPool();
  const [
    tableCountsResult,
    workflowStatusResult,
    workflowTypeResult,
    dbSizeResult,
    dbConnectionsResult,
    relationSizesResult,
    recentActivityResult,
    sessionSubscriptionRows,
    recentWorkflowRows,
    gridStorageSummaryResult,
    gridStorageAlgorithmResult,
    researchSummary
  ] = await Promise.all([
    pool.query(`
      SELECT
        (SELECT COUNT(*) FROM workflows) AS workflows,
        (SELECT COUNT(*) FROM heads) AS heads,
        (SELECT COUNT(*) FROM intents) AS intents,
        (SELECT COUNT(*) FROM claims) AS claims,
        (SELECT COUNT(*) FROM patch_bundles) AS patch_bundles,
        (SELECT COUNT(*) FROM artifacts) AS artifacts,
        (SELECT COUNT(*) FROM events) AS events,
        (SELECT COUNT(*) FROM schedules) AS schedules,
        (SELECT COUNT(*) FROM notes) AS notes,
        (SELECT COUNT(*) FROM session_participants) AS session_participants,
        (SELECT COUNT(*) FROM session_subscriptions) AS session_subscriptions,
        (SELECT COUNT(*) FROM session_receipts) AS session_receipts,
        (SELECT COUNT(*) FROM session_checkpoints) AS session_checkpoints
    `),
    pool.query(`SELECT status, COUNT(*)::int AS count FROM workflows GROUP BY status ORDER BY count DESC, status ASC`),
    pool.query(`SELECT type, COUNT(*)::int AS count FROM workflows GROUP BY type ORDER BY count DESC, type ASC`),
    pool.query(`SELECT pg_database_size(current_database()) AS bytes, pg_size_pretty(pg_database_size(current_database())) AS pretty`),
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE datname = current_database())::int AS active,
        current_setting('max_connections')::int AS max
      FROM pg_stat_activity
    `),
    pool.query(`
      SELECT
        c.relname AS table_name,
        pg_total_relation_size(c.oid) AS bytes,
        pg_size_pretty(pg_total_relation_size(c.oid)) AS pretty,
        COALESCE(s.n_live_tup, 0)::bigint AS estimated_rows
      FROM pg_class c
      LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
      WHERE c.relname = ANY($1)
      ORDER BY pg_total_relation_size(c.oid) DESC, c.relname ASC
    `, [[
      'workflows',
      'heads',
      'intents',
      'claims',
      'patch_bundles',
      'artifacts',
      'events',
      'schedules',
      'notes',
      'session_participants',
      'session_subscriptions',
      'session_receipts',
      'session_checkpoints'
    ]]),
    pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM events WHERE created_at > NOW() - INTERVAL '1 hour') AS events_last_hour,
        (SELECT COUNT(*)::int FROM events WHERE created_at > NOW() - INTERVAL '1 day') AS events_last_day,
        (SELECT COUNT(*)::int FROM workflows WHERE updated_at > NOW() - INTERVAL '1 hour') AS workflows_updated_last_hour,
        (SELECT COUNT(*)::int FROM intents WHERE created_at > NOW() - INTERVAL '1 hour') AS intents_created_last_hour,
        (SELECT COUNT(*)::int FROM intents WHERE status = 'pending') AS intents_pending,
        (SELECT COUNT(*)::int FROM intents WHERE status = 'claimed') AS intents_claimed,
        (SELECT COUNT(*)::int FROM intents WHERE status = 'failed') AS intents_failed,
        (SELECT COUNT(*)::int FROM session_subscriptions WHERE status = 'active') AS active_session_subscriptions
    `),
    pool.query(`
      SELECT
        workflow_id,
        observer_id,
        participant_id,
        connection_id,
        observer_kind,
        transport,
        view_name,
        scope_id,
        status,
        updated_at
      FROM session_subscriptions
      ORDER BY updated_at DESC
      LIMIT 30
    `),
    pool.query(`
      SELECT id, type, status, updated_at
      FROM workflows
      ORDER BY updated_at DESC
      LIMIT 20
    `),
    pool.query(`
      SELECT
        COUNT(*)::int AS object_count,
        COALESCE(SUM((context_json->>'byteLength')::bigint), 0)::bigint AS stored_bytes
      FROM workflows
      WHERE type = 'grid_storage'
    `),
    pool.query(`
      SELECT
        COALESCE(context_json->'storage'->>'chunkingAlgorithm', 'unknown') AS algorithm,
        COUNT(*)::int AS count
      FROM workflows
      WHERE type = 'grid_storage'
      GROUP BY algorithm
      ORDER BY count DESC, algorithm ASC
    `),
    getGridResearchResults({ refresh: false }).catch(() => null)
  ]);

  const tableCounts = Object.fromEntries(Object.entries(tableCountsResult.rows[0] || {}).map(([key, value]) => [key, Number(value)]));
  const recentActivity = Object.fromEntries(Object.entries(recentActivityResult.rows[0] || {}).map(([key, value]) => [key, Number(value)]));
  const streams = summarizeActiveStreams();

  return {
    generatedAt: new Date().toISOString(),
    service: 'runtime-grid-api',
    process: {
      pid: process.pid,
      uptimeSeconds: Math.round(process.uptime()),
      memory: process.memoryUsage()
    },
    grid: {
      workflowAnchors: tableCounts.workflows || 0,
      activeWorkflowStreams: streams.byWorkflow.filter((item) => item.workflowId).length,
      activeStreamConnections: streams.activeConnections,
      activeSessionSubscriptions: recentActivity.active_session_subscriptions || 0,
      storageObjects: Number(gridStorageSummaryResult.rows[0]?.object_count || 0),
      storageBytes: Number(gridStorageSummaryResult.rows[0]?.stored_bytes || 0),
      storageAlgorithms: gridStorageAlgorithmResult.rows,
      description: 'A workflow id is the shared grid anchor. Browsers, services, workers, and scoped observers attach to that anchor through connection-specific or observer-specific subscriptions.'
    },
    research: researchSummary ? {
      generatedAt: researchSummary.generatedAt,
      summary: researchSummary.summary,
      experimentCount: researchSummary.experiments?.length || 0
    } : null,
    streams,
    database: {
      size: dbSizeResult.rows[0] || { bytes: 0, pretty: '0 bytes' },
      connections: dbConnectionsResult.rows[0] || { active: 0, max: 0 },
      tableCounts,
      workflowStatusCounts: workflowStatusResult.rows,
      workflowTypeCounts: workflowTypeResult.rows,
      recentActivity,
      relationSizes: relationSizesResult.rows,
      sessionSubscriptions: sessionSubscriptionRows.rows,
      recentWorkflows: recentWorkflowRows.rows
    }
  };
}

app.get('/', (_req, res) => {
  res.json({
    service: 'runtime-grid-api',
    ok: true,
    docsUrl: 'http://localhost:3003',
    builderUrl: 'http://localhost:3004',
    customerUrl: 'http://localhost:3001',
    bankOpsUrl: 'http://localhost:3002',
    healthUrl: '/health',
    summary: 'Intent-driven workflow runtime with deterministic intent surfaces, scoped workflow views, background orchestration, and block-based builder support.',
    keyEndpoints: [
      '/api/workflows',
      '/api/workflows/:id/affordances',
      '/api/runtime/metrics',
      '/api/builder/templates',
      '/api/builder/block-catalog',
      '/api/machines/templates',
      '/api/machines/runs',
      '/api/grid/research/results',
      '/api/channel-demo/bootstrap',
      '/api/events/stream'
    ]
  });
});

app.get('/health', asyncHandler(async (_req, res) => {
  await getPool().query('SELECT 1');
  res.json({ ok: true });
}));

app.get('/api/runtime/metrics', asyncHandler(async (_req, res) => {
  res.json(await collectRuntimeMetrics());
}));

app.get('/api/accounts', asyncHandler(async (_req, res) => {
  res.json(await runtime.listAccounts());
}));

app.get('/api/workflows', asyncHandler(async (_req, res) => {
  res.json(await runtime.listWorkflows());
}));

app.get('/api/workflows/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Validate UUID format
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const workflow = await runtime.getWorkflow(id);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  res.json(workflow);
}));

app.get('/api/workflows/:id/observer', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const snapshot = await runtime.getWorkflowObserverSnapshot(id);
  if (!snapshot) return res.status(404).json({ error: 'Not found' });
  res.json(snapshot);
}));

app.get('/api/workflows/:id/projection', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const projection = await intentSurfaces.getProjection({
    workflowId: id,
    observerId: String(req.query.observerId || ''),
    observerRole: String(req.query.observerRole || ''),
    participantId: String(req.query.participantId || ''),
    connectionId: String(req.query.connectionId || ''),
    view: String(req.query.view || '')
  });
  res.json(projection);
}));

app.get('/api/workflows/:id/intent-surface', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const intentSurface = await intentSurfaces.getIntentSurface({
    workflowId: id,
    observerId: String(req.query.observerId || ''),
    observerRole: String(req.query.observerRole || ''),
    participantId: String(req.query.participantId || ''),
    connectionId: String(req.query.connectionId || ''),
    view: String(req.query.view || '')
  });
  res.json(intentSurface);
}));

app.get('/api/workflows/:id/affordances', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const payload = await intentSurfaces.getCombined({
    workflowId: id,
    observerId: String(req.query.observerId || ''),
    observerRole: String(req.query.observerRole || ''),
    participantId: String(req.query.participantId || ''),
    connectionId: String(req.query.connectionId || ''),
    view: String(req.query.view || ''),
    includeHistory: ['1', 'true', 'yes'].includes(String(req.query.includeHistory || '').toLowerCase())
  });
  res.json(payload);
}));

app.post('/api/workflows/:id/intents/:intentKey', asyncHandler(async (req, res) => {
  const { id, intentKey } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const result = await intentSurfaces.executeIntent({
    workflowId: id,
    observerId: String(req.body.observerId || ''),
    observerRole: String(req.body.observerRole || ''),
    participantId: String(req.body.participantId || ''),
    connectionId: String(req.body.connectionId || ''),
    view: String(req.body.view || ''),
    intentKey,
    inputs: req.body.inputs || {},
    senderId: req.body.senderId || null,
    idempotencyKey: req.body.idempotencyKey || null
  });
  res.status(202).json(result);
}));

app.get('/api/workflows/:id/overlays', asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Validate UUID format
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  res.json(await grid.listOverlays(id));
}));

app.post('/api/transactions', asyncHandler(async (req, res) => {
  const { accountId, amount, merchant, scenario } = req.body;
  if (!accountId || typeof accountId !== 'string' || !accountId.trim()) {
    return res.status(400).json({ error: 'accountId is required and must be a non-empty UUID' });
  }

  // Validate UUID format
  if (!validateUuid(accountId.trim())) {
    return res.status(400).json({ error: 'accountId must be a valid UUID' });
  }

  const senderId = req.body.senderId || 'customer-web';
  const amountCents = Math.round(Number(amount) * 100);
  const result = await runtime.createTransactionWorkflow({
    accountId: accountId.trim(),
    amountCents,
    merchant,
    scenario,
    senderId
  });
  res.status(201).json(result);
}));

app.post('/api/workflows/:id/notes', asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Validate UUID format
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const workflow = await runtime.getWorkflow(id);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  const intentId = await runtime.createIntent({
    workflowId: id,
    senderId: req.body.senderId || 'bank-ops-web',
    type: INTENT_TYPES.REVIEW_ADD_NOTE,
    payload: { message: req.body.message },
    parentHeadId: workflow.current_head_id,
    idempotencyKey: deriveIdempotencyKey(`note:${id}`, req)
  });
  res.status(202).json({ intentId });
}));

app.post('/api/workflows/:id/manual-approve', asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Validate UUID format
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const workflow = await runtime.getWorkflow(id);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  const intentId = await runtime.createIntent({
    workflowId: id,
    senderId: req.body.senderId || 'bank-ops-web',
    type: INTENT_TYPES.REVIEW_OVERRIDE_APPROVE,
    payload: { reason: req.body.reason || '' },
    parentHeadId: workflow.current_head_id,
    idempotencyKey: deriveIdempotencyKey(`approve:${id}`, req)
  });
  res.status(202).json({ intentId });
}));

app.post('/api/workflows/:id/manual-reject', asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Validate UUID format
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const workflow = await runtime.getWorkflow(id);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  const intentId = await runtime.createIntent({
    workflowId: id,
    senderId: req.body.senderId || 'bank-ops-web',
    type: INTENT_TYPES.REVIEW_OVERRIDE_REJECT,
    payload: { reason: req.body.reason || '' },
    parentHeadId: workflow.current_head_id,
    idempotencyKey: deriveIdempotencyKey(`reject:${id}`, req)
  });
  res.status(202).json({ intentId });
}));

app.post('/api/workflows/:id/schedules', asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Validate UUID format
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const schedule = await runtime.createSchedule({
    workflowId: id,
    type: req.body.type || 'once',
    targetIntentType: req.body.targetIntentType,
    payload: req.body.payload || {},
    runAt: req.body.runAt,
    retryPolicy: req.body.retryPolicy || null,
    createdBy: req.body.createdBy || 'scheduler-web'
  });
  res.status(201).json(schedule);
}));

app.get('/api/subscriptions/types', asyncHandler(async (_req, res) => {
  res.json({
    types: Object.values(SUBSCRIPTION_TYPES).map((type) => ({
      type,
      description: SUBSCRIPTION_DESCRIPTIONS[type]
    })),
    eventTypes: Object.values(EVENT_TYPES)
  });
}));

app.get('/api/grid', asyncHandler(async (_req, res) => {
  const [dictionary, regions] = await Promise.all([grid.listDictionary(), grid.listRegions()]);
  res.json({ dictionary, regions });
}));

app.post('/api/grid/encode', asyncHandler(async (req, res) => {
  const text = String(req.body.text || '');
  const tokens = await grid.encodeText(text);
  const compressed = grid.compressTokens(tokens);
  res.json({
    input: text,
    tokens,
    compressed,
    stats: {
      tokenCount: tokens.length,
      compressedCount: compressed.length,
      reductionRatio: tokens.length ? Number((compressed.length / tokens.length).toFixed(3)) : 1
    }
  });
}));

app.post('/api/grid/decode', asyncHandler(async (req, res) => {
  const compressed = Array.isArray(req.body.compressed) ? req.body.compressed : null;
  const tokens = compressed ? grid.decompressTokens(compressed) : (Array.isArray(req.body.tokens) ? req.body.tokens : []);
  const text = await grid.decodeTokens(tokens);
  res.json({ text, tokenCount: tokens.length });
}));

app.get('/api/grid/storage', asyncHandler(async (req, res) => {
  const items = await runtime.listGridStorageWorkflows(req.query.limit || 20);
  const hydratedItems = await Promise.all(items.map(async (item) => {
    const [manifestArtifact, graphArtifact] = await Promise.all([
      runtime.getArtifactByType(item.id, 'grid.storage.manifest'),
      runtime.getArtifactByType(item.id, 'grid.storage.graph')
    ]);
    const graphPayload = graphArtifact?.payload_json || {};
    const manifest = manifestArtifact?.payload_json || {
      workflowId: item.id,
      storageKey: item.context_json?.storageKey,
      stateHash: item.context_json?.stateHash,
      fileName: item.context_json?.fileName,
      contentType: item.context_json?.contentType,
      byteLength: item.context_json?.byteLength,
      access: item.context_json?.access,
      preview: item.context_json?.preview,
      storage: item.context_json?.storage,
      graph: item.context_json?.graph,
      representation: item.context_json?.storage?.representation || null
    };
    const representation = await resolveGridRepresentation(manifest, item, graphPayload);
    const integrity = await assessGridStorageIntegrity(manifest, graphPayload);
    return {
      workflowId: item.id,
      storageKey: item.context_json?.storageKey,
      fileName: item.context_json?.fileName,
      contentType: item.context_json?.contentType,
      byteLength: item.context_json?.byteLength,
      access: item.context_json?.access,
      stateHash: item.context_json?.stateHash,
      graph: item.context_json?.graph,
      representation,
      integrity,
      createdAt: item.created_at,
      updatedAt: item.updated_at
    };
  }));
  res.json({
    items: hydratedItems
  });
}));

app.get('/api/grid/storage/bindings', asyncHandler(async (req, res) => {
  const items = await runtime.listGridStorageBindings(req.query.limit || 20);
  res.json({
    items: items.map((item) => ({
      workflowId: item.binding_workflow_id || null,
      bindingId: item.id,
      bindingKey: item.binding_key,
      storageKey: item.storage_key,
      name: item.name || '',
      access: sanitizeGridAccess(item.access_json || {}),
      createdAt: item.created_at,
      updatedAt: item.updated_at
    }))
  });
}));

app.get('/api/grid/storage/compare', asyncHandler(async (req, res) => {
  const left = String(req.query.left || '');
  const right = String(req.query.right || '');
  if (!left || !right) {
    return res.status(400).json({ error: 'left and right storage keys are required' });
  }
  res.json(await buildGridStorageComparison(left, right));
}));

app.get('/api/grid/research/registry', asyncHandler(async (_req, res) => {
  res.json(await readGridResearchRegistry());
}));

app.get('/api/grid/research/results', asyncHandler(async (req, res) => {
  const refresh = ['1', 'true', 'yes'].includes(String(req.query.refresh || '').toLowerCase());
  res.json(await getGridResearchResults({ refresh }));
}));

app.get('/api/grid/research/summary', asyncHandler(async (req, res) => {
  const refresh = ['1', 'true', 'yes'].includes(String(req.query.refresh || '').toLowerCase());
  const results = await getGridResearchResults({ refresh });
  res.json({
    generatedAt: results.generatedAt,
    resultVersion: results.resultVersion,
    summary: results.summary,
    experiments: results.experiments.map((entry) => ({
      experimentId: entry.experimentId,
      lane: entry.lane,
      status: entry.status,
      pass: entry.pass,
      targetTask: entry.targetTask,
      domainFamily: entry.domainFamily,
      metrics: entry.metrics,
      resultSummary: entry.results?.summary || null
    }))
  });
}));

app.post('/api/grid/storage/store', asyncHandler(async (req, res) => {
  const text = typeof req.body.text === 'string' ? req.body.text : null;
  const base64 = typeof req.body.base64 === 'string' ? req.body.base64 : null;
  if (!text && !base64) {
    return res.status(400).json({ error: 'text or base64 payload is required' });
  }

  const buffer = base64 ? Buffer.from(base64, 'base64') : Buffer.from(text || '', 'utf8');
  if (!buffer.length) {
    return res.status(400).json({ error: 'payload must not be empty' });
  }

  const fileName = String(req.body.fileName || (base64 ? 'upload.bin' : 'grid-text.txt'));
  const contentType = String(req.body.contentType || (base64 ? 'application/octet-stream' : 'text/plain; charset=utf-8'));
  const senderId = String(req.body.senderId || 'grid-storage-demo');
  const chunkSize = Math.max(4096, Math.min(Number(req.body.chunkSize || 65536), 1024 * 1024));
  const chunkingAlgorithm = String(req.body.chunkingAlgorithm || 'content-defined');
  const minChunkSize = req.body.minChunkSize != null ? Math.max(1024, Math.min(Number(req.body.minChunkSize), chunkSize)) : undefined;
  const maxChunkSize = req.body.maxChunkSize != null ? Math.max(chunkSize, Math.min(Number(req.body.maxChunkSize), 4 * 1024 * 1024)) : undefined;
  const { stored, access, representation, links, fileName: resolvedFileName, contentType: resolvedContentType, byteLength: resolvedByteLength, preview: resolvedPreview, graph: resolvedGraph, overlay, ingest, integrity } = await persistGridStorageObject({
    buffer,
    fileName,
    contentType,
    visibility: req.body.visibility || 'public',
    allowedRole: req.body.allowedRole || '',
    shareKey: req.body.shareKey || '',
    senderId,
    chunkSize,
    chunkingAlgorithm,
    minChunkSize,
    maxChunkSize
  });

  res.status(stored.reused ? 200 : 201).json({
    workflowId: stored.workflowId,
    storageKey: stored.storageKey,
    stateHash: stored.storageKey,
    reused: stored.reused,
    fileName: resolvedFileName,
    contentType: resolvedContentType,
    byteLength: resolvedByteLength,
    access: {
      mode: access.mode,
      allowedRole: access.allowedRole,
      shareKeyRequired: Boolean(access.shareKeyHash)
    },
    graph: {
      stats: resolvedGraph.stats,
      generators: resolvedGraph.generators.slice(0, 8),
      compressedPointSample: resolvedGraph.compressedPoints.slice(0, 24),
      relativeLattice: {
        basis: resolvedGraph.relativeLattice?.basis || null,
        deltaSample: (resolvedGraph.relativeLattice?.deltas || []).slice(0, 24),
        stats: resolvedGraph.relativeLattice?.stats || {}
      },
      uniqueChunkSample: resolvedGraph.uniqueChunkSample
    },
    overlay,
    visual: {
      format: 'image/svg+xml',
      width: 1120,
      height: 760
    },
    representation,
    preview: resolvedPreview,
    ingest,
    integrity,
    links
  });
}));

app.post('/api/grid/storage/upload', asyncHandler(async (req, res) => {
  const multipart = String(req.headers['content-type'] || '').toLowerCase().includes('multipart/form-data');
  const uploaded = multipart
    ? await readMultipartRequestToTempBuffer(req, { limitBytes: gridStorageUploadLimitBytes })
    : { fields: {}, fileName: null, contentType: null, stream: req, cleanup: async () => {} };
  try {
    const fileName = String(uploaded.fields.fileName || req.headers['x-file-name'] || uploaded.fileName || 'upload.bin');
    const contentType = String(uploaded.fields.contentType || uploaded.contentType || req.headers['content-type'] || 'application/octet-stream');
    const visibility = String(uploaded.fields.visibility || req.headers['x-visibility'] || 'public');
    const allowedRole = String(uploaded.fields.allowedRole || req.headers['x-allowed-role'] || '');
    const shareKey = String(uploaded.fields.shareKey || req.headers['x-share-key'] || '');
    const senderId = String(uploaded.fields.senderId || req.headers['x-sender-id'] || 'grid-upload');
    const chunkSize = Math.max(4096, Math.min(Number(uploaded.fields.chunkSize || req.headers['x-chunk-size'] || 65536), 1024 * 1024));
    const chunkingAlgorithm = String(uploaded.fields.chunkingAlgorithm || req.headers['x-chunking-algorithm'] || 'content-defined');
    const minChunkSize = uploaded.fields.minChunkSize != null || req.headers['x-min-chunk-size'] != null
      ? Math.max(1024, Math.min(Number(uploaded.fields.minChunkSize || req.headers['x-min-chunk-size']), chunkSize))
      : undefined;
    const maxChunkSize = uploaded.fields.maxChunkSize != null || req.headers['x-max-chunk-size'] != null
      ? Math.max(chunkSize, Math.min(Number(uploaded.fields.maxChunkSize || req.headers['x-max-chunk-size']), 4 * 1024 * 1024))
      : undefined;

    const { stored, access, representation, links, fileName: resolvedFileName, contentType: resolvedContentType, byteLength: resolvedByteLength, preview: resolvedPreview, graph: resolvedGraph, overlay, ingest, integrity } = await persistGridStorageStream({
      stream: uploaded.stream,
      fileName,
      contentType,
      visibility,
      allowedRole,
      shareKey,
      senderId,
      chunkSize,
      chunkingAlgorithm,
      minChunkSize,
      maxChunkSize,
      transport: multipart ? 'multipart' : 'raw-stream'
    });

    res.status(stored.reused ? 200 : 201).json({
      workflowId: stored.workflowId,
      storageKey: stored.storageKey,
      stateHash: stored.storageKey,
      reused: stored.reused,
      fileName: resolvedFileName,
      contentType: resolvedContentType,
      byteLength: resolvedByteLength,
      access: {
        mode: access.mode,
        allowedRole: access.allowedRole,
        shareKeyRequired: Boolean(access.shareKeyHash)
      },
      graph: {
        stats: resolvedGraph.stats,
        generators: resolvedGraph.generators.slice(0, 8),
        compressedPointSample: resolvedGraph.compressedPoints.slice(0, 24),
        relativeLattice: {
          basis: resolvedGraph.relativeLattice?.basis || null,
          deltaSample: (resolvedGraph.relativeLattice?.deltas || []).slice(0, 24),
          stats: resolvedGraph.relativeLattice?.stats || {}
        },
        uniqueChunkSample: resolvedGraph.uniqueChunkSample
      },
      overlay,
      visual: {
        format: 'image/svg+xml',
        width: 1120,
        height: 760
      },
      representation,
      preview: resolvedPreview,
      ingest,
      integrity,
      links
    });
  } finally {
    await uploaded.cleanup?.();
  }
}));

app.post('/api/grid/storage/:storageKey/bind', asyncHandler(async (req, res) => {
  const storageKey = String(req.params.storageKey || '');
  const storageWorkflow = await runtime.findGridStorageWorkflow(storageKey);
  if (!storageWorkflow) return res.status(404).json({ error: 'Grid storage item not found' });

  const bindingKey = String(req.body.bindingKey || createGridStorageBindingKey({
    storageKey,
    visibility: req.body.visibility,
    allowedRole: req.body.allowedRole,
    shareKey: req.body.shareKey,
    name: req.body.name
  }));
  const access = buildGridAccessPolicy({
    visibility: req.body.visibility || 'public',
    allowedRole: req.body.allowedRole || '',
    shareKey: req.body.shareKey || '',
    senderId: req.body.senderId || 'grid-storage-binding'
  });
  const created = await runtime.createGridStorageBinding({
    senderId: req.body.senderId || 'grid-storage-binding',
    bindingKey,
    storageKey,
    name: String(req.body.name || ''),
    access,
    metadata: req.body.metadata && typeof req.body.metadata === 'object' ? req.body.metadata : {}
  });
  const bindingRecord = await runtime.findGridStorageBinding(bindingKey);

  res.status(created.reused ? 200 : 201).json({
    workflowId: created.workflowId,
    bindingKey,
    storageKey: bindingRecord?.storage_key || storageKey,
    reused: created.reused,
    access: sanitizeGridAccess(bindingRecord?.access_json || access),
    links: {
      binding: `/api/grid/storage/bindings/${bindingKey}`,
      replay: `/api/grid/storage/bindings/${bindingKey}/replay`,
      content: `/api/grid/storage/bindings/${bindingKey}/content`,
      blob: `/api/grid/storage/bindings/${bindingKey}/blob`,
      ndjson: `/api/grid/storage/bindings/${bindingKey}/graph.ndjson`,
      visual: `/api/grid/storage/bindings/${bindingKey}/visual.svg`
    }
  });
}));

app.get('/api/grid/storage/bindings/:bindingKey', asyncHandler(async (req, res) => {
  const loaded = await loadGridStorageBinding(req.params.bindingKey);
  if (!loaded) return res.status(404).json({ error: 'Grid storage binding not found' });
  const accessResult = checkGridAccess({ access: loaded.binding.access }, {
    role: req.query.role,
    shareKey: req.query.shareKey,
    senderId: req.query.senderId
  });
  if (!accessResult.granted) {
    return res.status(403).json({
      accessGranted: false,
      accessReason: accessResult.reason,
      bindingKey: req.params.bindingKey,
      storageKey: loaded.binding.storageKey
    });
  }
  res.json({
    accessGranted: true,
    accessReason: accessResult.reason,
    binding: {
      bindingKey: loaded.binding.bindingKey,
      storageKey: loaded.binding.storageKey,
      name: loaded.binding.name || '',
      access: sanitizeGridAccess(loaded.binding.access || {})
    },
    manifest: {
      workflowId: loaded.storageWorkflow.id,
      storageKey: loaded.manifest.storageKey,
      fileName: loaded.manifest.fileName,
      contentType: loaded.manifest.contentType,
      byteLength: loaded.manifest.byteLength,
      stateHash: loaded.manifest.stateHash,
      representation: loaded.manifest.representation
    }
  });
}));

app.get('/api/grid/storage/bindings/:bindingKey/replay', asyncHandler(async (req, res) => {
  const loaded = await loadGridStorageBinding(req.params.bindingKey);
  if (!loaded) return res.status(404).json({ error: 'Grid storage binding not found' });
  const accessResult = checkGridAccess({ access: loaded.binding.access }, {
    role: req.query.role,
    shareKey: req.query.shareKey,
    senderId: req.query.senderId
  });
  if (!accessResult.granted) {
    return res.status(403).json({ error: accessResult.reason, accessGranted: false, bindingKey: req.params.bindingKey });
  }
  const replay = await rebuildGridBufferFromManifest({ ...loaded.manifest, storageKey: loaded.binding.storageKey }, loaded.graphPayload);
  const replayHash = grid.hashBuffer(replay.buffer);
  res.json({
    accessGranted: true,
    accessReason: accessResult.reason,
    bindingKey: req.params.bindingKey,
    storageKey: loaded.binding.storageKey,
    replay: {
      stateHash: replayHash,
      byteLength: replay.buffer.length,
      matchesManifestHash: replayHash === loaded.manifest.stateHash,
      ...buildInlineGridPayload(replay.buffer, {
        manifest: loaded.manifest,
        req,
        route: 'replay',
        storageKey: loaded.binding.storageKey,
        bindingKey: req.params.bindingKey
      })
    },
    representation: loaded.manifest.representation
  });
}));

app.get('/api/grid/storage/bindings/:bindingKey/content', asyncHandler(async (req, res) => {
  const loaded = await loadGridStorageBinding(req.params.bindingKey);
  if (!loaded) return res.status(404).json({ error: 'Grid storage binding not found' });
  const accessResult = checkGridAccess({ access: loaded.binding.access }, {
    role: req.query.role,
    shareKey: req.query.shareKey,
    senderId: req.query.senderId
  });
  if (!accessResult.granted) {
    return res.status(403).json({ error: accessResult.reason, accessGranted: false, bindingKey: req.params.bindingKey });
  }
  const buffer = await readGridBufferFromStorage(loaded.manifest, loaded.binding.storageKey);
  res.json({
    accessGranted: true,
    accessReason: accessResult.reason,
    bindingKey: req.params.bindingKey,
    storageKey: loaded.binding.storageKey,
    fileName: loaded.manifest.fileName,
    contentType: loaded.manifest.contentType,
    byteLength: buffer.length,
    stateHash: grid.hashBuffer(buffer),
    representation: loaded.manifest.representation,
    ...buildInlineGridPayload(buffer, {
      manifest: loaded.manifest,
      req,
      route: 'content',
      storageKey: loaded.binding.storageKey,
      bindingKey: req.params.bindingKey
    })
  });
}));

app.get('/api/grid/storage/bindings/:bindingKey/blob', asyncHandler(async (req, res) => {
  const loaded = await loadGridStorageBinding(req.params.bindingKey);
  if (!loaded) return res.status(404).json({ error: 'Grid storage binding not found' });
  const accessResult = checkGridAccess({ access: loaded.binding.access }, {
    role: req.query.role,
    shareKey: req.query.shareKey,
    senderId: req.query.senderId
  });
  if (!accessResult.granted) {
    return res.status(403).json({ error: accessResult.reason, accessGranted: false, bindingKey: req.params.bindingKey });
  }
  const buffer = await readGridBufferFromStorage(loaded.manifest, loaded.binding.storageKey);
  res.setHeader('Content-Type', loaded.manifest.contentType || 'application/octet-stream');
  res.setHeader('Content-Length', String(buffer.length));
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(loaded.manifest.fileName || 'grid-object.bin')}"`);
  res.send(buffer);
}));

app.get('/api/grid/storage/bindings/:bindingKey/graph.ndjson', asyncHandler(async (req, res) => {
  const loaded = await loadGridStorageBinding(req.params.bindingKey);
  if (!loaded) return res.status(404).json({ error: 'Grid storage binding not found' });
  const accessResult = checkGridAccess({ access: loaded.binding.access }, {
    role: req.query.role,
    shareKey: req.query.shareKey,
    senderId: req.query.senderId
  });
  if (!accessResult.granted) {
    return res.status(403).json({ error: accessResult.reason, accessGranted: false, bindingKey: req.params.bindingKey });
  }
  const ndjson = await ensureGridManifestText({
    manifest: { ...loaded.manifest, storageKey: loaded.binding.storageKey },
    graphPayload: loaded.graphPayload
  });
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.send(ndjson);
}));

app.get('/api/grid/storage/bindings/:bindingKey/visual.svg', asyncHandler(async (req, res) => {
  const loaded = await loadGridStorageBinding(req.params.bindingKey);
  if (!loaded) return res.status(404).json({ error: 'Grid storage binding not found' });
  const accessResult = checkGridAccess({ access: loaded.binding.access }, {
    role: req.query.role,
    shareKey: req.query.shareKey,
    senderId: req.query.senderId
  });
  if (!accessResult.granted) {
    return res.status(403).json({ error: accessResult.reason, accessGranted: false, bindingKey: req.params.bindingKey });
  }
  const svg = await ensureGridVisualText({
    manifest: { ...loaded.manifest, storageKey: loaded.binding.storageKey },
    graphPayload: loaded.graphPayload
  });
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.send(svg);
}));

app.get('/api/grid/storage/:storageKey', asyncHandler(async (req, res) => {
  const loaded = await loadGridStorageRecord(req.params.storageKey);
  if (!loaded) return res.status(404).json({ error: 'Grid storage item not found' });
  const { manifest } = loaded;
  const accessResult = checkGridAccess(manifest, {
    role: req.query.role,
    shareKey: req.query.shareKey,
    senderId: req.query.senderId
  });
  res.json(buildGridManifestResponse(manifest, accessResult));
}));

app.get('/api/grid/storage/:storageKey/overlay', asyncHandler(async (req, res) => {
  const loaded = await loadGridStorageRecord(req.params.storageKey);
  if (!loaded) return res.status(404).json({ error: 'Grid storage item not found' });
  const { manifest, graphPayload } = loaded;
  const accessResult = checkGridAccess(manifest, {
    role: req.query.role,
    shareKey: req.query.shareKey,
    senderId: req.query.senderId
  });
  if (!accessResult.granted) {
    return res.json({
      accessGranted: false,
      accessReason: accessResult.reason,
      storageKey: req.params.storageKey,
      overlay: null
    });
  }
  const buffer = await readGridBufferFromStorage(manifest, req.params.storageKey);
  const overlay = manifest.overlay || grid.buildFormatOverlay(buffer, {
    contentType: manifest.contentType,
    fileName: manifest.fileName
  });
  res.json({
    accessGranted: true,
    accessReason: accessResult.reason,
    storageKey: req.params.storageKey,
    overlay,
    graph: {
      stats: graphPayload?.stats || manifest.graph?.stats || {}
    },
    ingest: manifest.ingest || null
  });
}));

app.get('/api/grid/storage/:storageKey/replay', asyncHandler(async (req, res) => {
  const loaded = await loadGridStorageRecord(req.params.storageKey);
  if (!loaded) return res.status(404).json({ error: 'Grid storage item not found' });
  const { manifest, graphPayload } = loaded;
  const accessResult = checkGridAccess(manifest, {
    role: req.query.role,
    shareKey: req.query.shareKey,
    senderId: req.query.senderId
  });
  if (!accessResult.granted) {
    return res.json({
      accessGranted: false,
      accessReason: accessResult.reason,
      storageKey: req.params.storageKey,
        replay: null
      });
    }
  if (!manifest.integrity?.canReplay) {
    return res.status(410).json({
      error: 'Canonical replay artifacts are no longer available for this historical storage key',
      accessGranted: true,
      accessReason: accessResult.reason,
      storageKey: req.params.storageKey,
      integrity: manifest.integrity,
      replay: null
    });
  }
  const { buffer: replayBuffer, chunkEntries } = await rebuildGridBufferFromManifest({ ...manifest, storageKey: req.params.storageKey }, graphPayload);
  const replayHash = grid.hashBuffer(replayBuffer);
  res.json({
    accessGranted: true,
    accessReason: accessResult.reason,
    storageKey: req.params.storageKey,
    replay: {
      stateHash: replayHash,
      byteLength: replayBuffer.length,
      matchesManifestHash: replayHash === manifest.stateHash,
      ...buildInlineGridPayload(replayBuffer, {
        manifest,
        req,
        route: 'replay',
        storageKey: req.params.storageKey
      })
    },
    graph: {
      stats: graphPayload?.stats || manifest.graph?.stats || {},
      generators: graphPayload?.generators || [],
      chunkCount: chunkEntries.length
    },
    representation: manifest.representation || manifest.storage?.representation || null
  });
}));

app.get('/api/grid/storage/:storageKey/content', asyncHandler(async (req, res) => {
  const loaded = await loadGridStorageRecord(req.params.storageKey);
  if (!loaded) return res.status(404).json({ error: 'Grid storage item not found' });
  const { manifest } = loaded;
  const accessResult = checkGridAccess(manifest, {
    role: req.query.role,
    shareKey: req.query.shareKey,
    senderId: req.query.senderId
  });
  if (!accessResult.granted) {
    return res.status(403).json({
      error: accessResult.reason,
      accessGranted: false,
      storageKey: req.params.storageKey
    });
  }
  if (!manifest.integrity?.canReadContent) {
    return res.status(410).json({
      error: 'Canonical content bytes are no longer available for this historical storage key',
      accessGranted: true,
      accessReason: accessResult.reason,
      storageKey: req.params.storageKey,
      integrity: manifest.integrity
    });
  }
  const buffer = await readGridBufferFromStorage(manifest, req.params.storageKey);
  res.json({
    accessGranted: true,
    accessReason: accessResult.reason,
    storageKey: req.params.storageKey,
    fileName: manifest.fileName,
    contentType: manifest.contentType,
    byteLength: buffer.length,
    stateHash: grid.hashBuffer(buffer),
    representation: manifest.representation || manifest.storage?.representation || null,
    ...buildInlineGridPayload(buffer, {
      manifest,
      req,
      route: 'content',
      storageKey: req.params.storageKey
    })
  });
}));

app.get('/api/grid/storage/:storageKey/blob', asyncHandler(async (req, res) => {
  const loaded = await loadGridStorageRecord(req.params.storageKey);
  if (!loaded) return res.status(404).json({ error: 'Grid storage item not found' });
  const { manifest } = loaded;
  const accessResult = checkGridAccess(manifest, {
    role: req.query.role,
    shareKey: req.query.shareKey,
    senderId: req.query.senderId
  });
  if (!accessResult.granted) {
    return res.status(403).json({
      error: accessResult.reason,
      accessGranted: false,
      storageKey: req.params.storageKey
    });
  }
  if (!manifest.integrity?.canStreamBlob) {
    return res.status(410).json({
      error: 'Canonical blob bytes are no longer available for this historical storage key',
      accessGranted: true,
      accessReason: accessResult.reason,
      storageKey: req.params.storageKey,
      integrity: manifest.integrity
    });
  }
  const buffer = await readGridBufferFromStorage(manifest, req.params.storageKey);
  res.setHeader('Content-Type', manifest.contentType || 'application/octet-stream');
  res.setHeader('Content-Length', String(buffer.length));
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(manifest.fileName || 'grid-object.bin')}"`);
  res.send(buffer);
}));

app.get('/api/grid/storage/:storageKey/graph.ndjson', asyncHandler(async (req, res) => {
  const loaded = await loadGridStorageRecord(req.params.storageKey);
  if (!loaded) return res.status(404).json({ error: 'Grid storage item not found' });
  const { manifest, graphPayload } = loaded;
  const accessResult = checkGridAccess(manifest, {
    role: req.query.role,
    shareKey: req.query.shareKey,
    senderId: req.query.senderId
  });
  if (!accessResult.granted) {
    return res.status(403).json({
      error: accessResult.reason,
      accessGranted: false,
      storageKey: req.params.storageKey
    });
  }
  const ndjson = await ensureGridManifestText({
    manifest: { ...manifest, storageKey: req.params.storageKey },
    graphPayload
  });
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.send(ndjson);
}));

app.get('/api/grid/storage/:storageKey/visual.svg', asyncHandler(async (req, res) => {
  const loaded = await loadGridStorageRecord(req.params.storageKey);
  if (!loaded) return res.status(404).json({ error: 'Grid storage item not found' });
  const { manifest, graphPayload } = loaded;
  const accessResult = checkGridAccess(manifest, {
    role: req.query.role,
    shareKey: req.query.shareKey,
    senderId: req.query.senderId
  });
  if (!accessResult.granted) {
    return res.status(403).json({
      error: accessResult.reason,
      accessGranted: false,
      storageKey: req.params.storageKey
    });
  }
  const svg = await ensureGridVisualText({
    manifest: { ...manifest, storageKey: req.params.storageKey },
    graphPayload
  });
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.send(svg);
}));

app.post('/api/benchmarks/transaction', asyncHandler(async (req, res) => {
  const benchmarkId = uuid();
  const benchmark = await runtime.createBenchmarkWorkflow({
    benchmarkId,
    benchmarkType: 'transaction-benchmark',
    options: req.body || {},
    senderId: req.body.senderId || 'benchmark-api'
  });
  res.status(202).json({ benchmarkId: benchmark.benchmarkId, workflowId: benchmark.workflowId, status: 'running' });
}));

app.get('/api/benchmarks/:id', asyncHandler(async (req, res) => {
  if (!validateUuid(req.params.id)) {
    return res.status(400).json({ error: 'Invalid benchmark ID format' });
  }
  const workflow = await runtime.getWorkflow(req.params.id);
  if (!workflow || workflow.type !== WORKFLOW_TYPES.BENCHMARK_RUN) {
    return res.status(404).json({ error: 'Benchmark not found' });
  }
  res.json(summarizeBenchmarkWorkflow(workflow));
}));



app.post('/api/channel-demo/bootstrap', asyncHandler(async (req, res) => {
  const demo = await runtime.createChannelDemoWorkflow({ senderId: req.body.senderId || 'channel-demo', channelName: req.body.channelName || 'shared-grid-channel' });
  res.status(201).json(demo);
}));

app.post('/api/channel-demo/:workflowId/publish', asyncHandler(async (req, res) => {
  const { workflowId } = req.params;

  // Validate UUID format
  if (!validateUuid(workflowId)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const result = await runtime.publishChannelMessage({ workflowId, senderId: req.body.senderId || 'channel-demo', audience: req.body.audience || 'all', body: req.body.body || '', tags: Array.isArray(req.body.tags) ? req.body.tags : [] });
  res.status(201).json(result);
}));

app.get('/api/channel-demo/:workflowId', asyncHandler(async (req, res) => {
  const { workflowId } = req.params;

  // Validate UUID format
  if (!validateUuid(workflowId)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const workflow = await runtime.getWorkflow(workflowId);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  res.json({ workflowId: workflow.id, channelName: workflow.context_json?.channelName, projections: workflow.context_json?.projections || {}, messages: workflow.context_json?.messages || [] });
}));

app.get('/api/builder/templates', asyncHandler(async (_req, res) => {
  res.json({ templates: getBuilderTemplates() });
}));

app.get('/api/builder/block-catalog', asyncHandler(async (_req, res) => {
  res.json(getBuilderBlockCatalog());
}));

app.get('/api/machines/templates', asyncHandler(async (_req, res) => {
  const templates = getBuilderTemplates().map((template) => ({
    id: template.id,
    name: template.name,
    category: template.category,
    readiness: template.readiness,
    description: template.description,
    whenToUse: template.whenToUse,
    outcome: template.outcome,
    tags: template.tags || []
  }));
  res.json({ templates });
}));

app.post('/api/machines/runs', asyncHandler(async (req, res) => {
  const payload = buildMachineRunPayload(req.body || {});
  const existing = await findMachineRunByIdempotencyKey(payload.machineRunKey);
  if (existing) {
    return res.status(200).json({
      workflowId: existing.id,
      headId: existing.current_head_id,
      status: existing.status,
      reused: true,
      machineRunKey: payload.machineRunKey,
      links: {
        workflow: `/api/workflows/${existing.id}`,
        observe: `/api/machines/runs/${existing.id}/observe`,
        affordances: `/api/machines/runs/${existing.id}/affordances`
      }
    });
  }

  const workflow = await runtime.createChainWorkflow({
    senderId: payload.senderId,
    name: payload.name,
    input: payload.input,
    steps: payload.steps,
    variables: payload.variables,
    references: payload.references,
    docs: payload.docs,
    metadata: payload.metadata
  });
  res.status(202).json({
    ...workflow,
    status: 'pending',
    reused: false,
    machineRunKey: payload.machineRunKey,
    templateId: payload.template?.id || null,
    links: {
      workflow: `/api/workflows/${workflow.workflowId}`,
      observe: `/api/machines/runs/${workflow.workflowId}/observe`,
      affordances: `/api/machines/runs/${workflow.workflowId}/affordances`
    }
  });
}));

app.get('/api/machines/runs/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const workflow = await runtime.getWorkflow(id);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  res.json(summarizeMachineWorkflow(workflow));
}));

app.get('/api/machines/runs/:id/observe', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const workflow = await runtime.getWorkflow(id);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  res.json({
    resourceKind: 'machine_run',
    observer: {
      observerId: String(req.query.observerId || req.query.machineId || 'machine-observer'),
      role: String(req.query.observerRole || 'machine'),
      scopeKey: String(req.query.scopeKey || workflow.context_json?.metadata?.scopeKey || '')
    },
    projection: summarizeMachineWorkflow(workflow),
    intentSurface: {
      workflowId: workflow.id,
      observerId: String(req.query.observerId || req.query.machineId || 'machine-observer'),
      projectionVersion: workflow.current_head_id,
      stateHash: hashJson(workflow.context_json || {}),
      intents: []
    }
  });
}));

app.get('/api/machines/runs/:id/affordances', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  try {
    const payload = await intentSurfaces.getCombined({
      workflowId: id,
      observerId: String(req.query.observerId || req.query.machineId || ''),
      observerRole: String(req.query.observerRole || 'machine'),
      participantId: String(req.query.participantId || ''),
      connectionId: String(req.query.connectionId || ''),
      view: String(req.query.view || ''),
      includeHistory: ['1', 'true', 'yes'].includes(String(req.query.includeHistory || '').toLowerCase())
    });
    return res.json(payload);
  } catch (_error) {
    const workflow = await runtime.getWorkflow(id);
    if (!workflow) return res.status(404).json({ error: 'Not found' });
    return res.json({
      workflowId: workflow.id,
      workflowType: workflow.type,
      resourceKind: 'machine_run',
      feature: 'Machine Run Surface',
      observer: {
        observerId: String(req.query.observerId || req.query.machineId || 'machine-observer'),
        role: String(req.query.observerRole || 'machine'),
        displayName: 'Machine Observer'
      },
      projectionVersion: workflow.current_head_id,
      stateHash: hashJson(workflow.context_json || {}),
      generatedAt: new Date().toISOString(),
      projection: summarizeMachineWorkflow(workflow),
      intentSurface: {
        workflowId: workflow.id,
        observerId: String(req.query.observerId || req.query.machineId || 'machine-observer'),
        projectionVersion: workflow.current_head_id,
        stateHash: hashJson(workflow.context_json || {}),
        generatedAt: new Date().toISOString(),
        intents: []
      },
      history: req.query.includeHistory ? summarizeMachineWorkflow(workflow).history : undefined,
      links: {
        self: `/api/machines/runs/${workflow.id}/affordances`,
        workflow: `/api/workflows/${workflow.id}`,
        observe: `/api/machines/runs/${workflow.id}/observe`
      }
    });
  }
}));

app.post('/api/machines/runs/:id/intents/:intentKey', asyncHandler(async (req, res) => {
  const { id, intentKey } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const result = await intentSurfaces.executeIntent({
    workflowId: id,
    observerId: String(req.body.observerId || req.body.machineId || 'machine-runner'),
    observerRole: String(req.body.observerRole || 'machine'),
    participantId: String(req.body.participantId || ''),
    connectionId: String(req.body.connectionId || ''),
    view: String(req.body.view || ''),
    intentKey,
    inputs: req.body.inputs || {},
    senderId: req.body.senderId || req.body.machineId || 'machine-runner',
    idempotencyKey: req.body.idempotencyKey || null
  });
  res.status(202).json(result);
}));

app.post('/api/builder/run', asyncHandler(async (req, res) => {
  const { name, input, steps, senderId, variables, references, docs, metadata } = req.body;
  const workflow = await runtime.createChainWorkflow({
    senderId: senderId || 'workflow-builder-web',
    name: name || 'Demo AI Chain',
    input: input || '',
    steps: Array.isArray(steps) ? steps : [],
    variables: variables && typeof variables === 'object' ? variables : {},
    references: Array.isArray(references) ? references : [],
    docs: Array.isArray(docs) ? docs : [],
    metadata: metadata && typeof metadata === 'object' ? metadata : {}
  });
  res.status(202).json({ ...workflow, status: 'pending' });
}));

app.get('/api/builder/workflows/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Validate UUID format
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const workflow = await runtime.getWorkflow(id);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  const runStatus = workflow.status === WORKFLOW_STATUS.COMPLETED
    ? 'completed'
    : workflow.status === WORKFLOW_STATUS.FAILED
      ? 'failed'
      : 'running';
  res.json({ workflow, run: { status: runStatus } });
}));

app.get('/api/builder/files/:workflowId/:fileName', asyncHandler(async (req, res) => {
  const { workflowId } = req.params;

  // Validate UUID format
  if (!validateUuid(workflowId)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const safeName = path.basename(req.params.fileName);
  const filePath = path.join(outputsDir, safeName);
  const content = await fs.readFile(filePath, 'utf8');
  res.type('text/plain').send(content);
}));

app.get('/api/decisions', asyncHandler(async (_req, res) => {
  const decisionsDir = path.resolve(__dirname, '../../../docs/architecture/decisions');
  const files = (await fs.readdir(decisionsDir)).filter((name) => name.endsWith('.md')).sort();
  const decisions = await Promise.all(files.map(async (name) => ({
    name,
    content: await fs.readFile(path.join(decisionsDir, name), 'utf8')
  })));
  res.json({ decisions });
}));

// AI Scenario APIs
app.post('/api/scenarios/store', asyncHandler(async (req, res) => {
  const { scenarioKey, type, context, instructions, senderId } = req.body;
  if (!scenarioKey || !type) return res.status(400).json({ error: 'scenarioKey and type required' });
  const result = await runtime.createAIScenario({ scenarioKey, type, context: context || {}, instructions: instructions || '', senderId: senderId || 'api-client' });
  res.status(201).json(result);
}));

app.get('/api/scenarios/:scenarioKey', asyncHandler(async (req, res) => {
  const scenario = await runtime.queryScenarioByKey(req.params.scenarioKey);
  if (!scenario) return res.status(404).json({ error: 'Scenario not found' });
  res.json(scenario);
}));

app.post('/api/code-analysis/create', asyncHandler(async (req, res) => {
  const { codeId, filePath, code, senderId } = req.body;
  if (!code || !filePath) return res.status(400).json({ error: 'code and filePath required' });
  const result = await runtime.createCodeAnalysisWorkflow({ codeId: codeId || uuid(), filePath, code, senderId: senderId || 'code-analyzer' });
  res.status(201).json(result);
}));

app.post('/api/github-repo/ingest', asyncHandler(async (req, res) => {
  const { repoId, owner, repo, url, topics, description, senderId } = req.body;
  if (!owner || !repo) return res.status(400).json({ error: 'owner and repo required' });
  const result = await runtime.storeGitHubRepo({ repoId: repoId || uuid(), owner, repo, url: url || `https://github.com/${owner}/${repo}`, topics, description, senderId: senderId || 'github-ingestor' });
  res.status(201).json(result);
}));

app.post('/api/codebase/analyze', asyncHandler(async (req, res) => {
  const { projectId, projectName, files, metadata, senderId } = req.body;
  if (!projectId || !projectName || !files || !Array.isArray(files)) return res.status(400).json({ error: 'projectId, projectName, and files array required' });
  if (files.length === 0) return res.status(400).json({ error: 'files array cannot be empty' });
  const result = await runtime.createCodebaseAnalysis({
    projectId,
    projectName,
    files,
    metadata: metadata || {},
    senderId: senderId || 'codebase-analyzer'
  });
  res.status(201).json(result);
}));

app.get('/api/codebase/:projectId', asyncHandler(async (req, res) => {
  const codebase = await runtime.queryCodebaseByProjectId(req.params.projectId);
  if (!codebase) return res.status(404).json({ error: 'Codebase not found' });
  res.json(codebase);
}));

app.get('/api/codebase/:projectId/:fileId', asyncHandler(async (req, res) => {
  const file = await runtime.queryCodebaseFileById(req.params.projectId, req.params.fileId);
  if (!file) return res.status(404).json({ error: 'File not found in codebase' });
  res.json(file);
}));

app.get('/api/events/stream', asyncHandler(async (req, res) => {
  const workflowId = req.query.workflowId || null;
  const requestedTypes = req.query.types ? String(req.query.types).split(',').map((x) => x.trim()).filter(Boolean) : [];
  const subscriptionType = req.query.subscriptionType || SUBSCRIPTION_TYPES.FIREHOSE;
  const workflowView = String(req.query.view || 'raw');
  const connectionId = registerStreamConnection(req, { workflowId, requestedTypes, subscriptionType, workflowView });
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Runtime-Connection-Id': connectionId
  });

  let lastId = Number(req.query.lastId || 0);

  const sendEvents = async () => {
    let query = 'SELECT * FROM events WHERE id > $1';
    const params = [lastId];

    if (workflowId) {
      params.push(workflowId);
      query += ` AND workflow_id = $${params.length}`;
    }

    if (subscriptionType === SUBSCRIPTION_TYPES.SCHEDULES) {
      requestedTypes.push(EVENT_TYPES.SCHEDULE_STATUS);
    }
    if (subscriptionType === SUBSCRIPTION_TYPES.ARTIFACTS) {
      requestedTypes.push(EVENT_TYPES.ARTIFACT_UPDATED, EVENT_TYPES.HEAD_UPDATED);
    }
    if (subscriptionType === SUBSCRIPTION_TYPES.BENCHMARKS) {
      requestedTypes.push(EVENT_TYPES.BENCHMARK_COMPLETED);
    }
    if (subscriptionType === SUBSCRIPTION_TYPES.WORKFLOW_VIEW) {
      requestedTypes.push(EVENT_TYPES.HEAD_UPDATED, EVENT_TYPES.NOTE_ADDED, EVENT_TYPES.CHANNEL_MESSAGE, EVENT_TYPES.CHAIN_STEP, EVENT_TYPES.CHAIN_COMPLETED);
    }

    const uniqueTypes = [...new Set(requestedTypes)];
    if (uniqueTypes.length) {
      params.push(uniqueTypes);
      query += ` AND type = ANY($${params.length})`;
    }

    query += ' ORDER BY id ASC LIMIT 100';

    const { rows } = await getPool().query(query, params);
    for (const row of rows) {
      lastId = row.id;
      res.write(`id: ${row.id}\n`);
      res.write(`event: ${row.type}\n`);
      const basePayload = { ...row.payload_json, id: row.id, createdAt: row.created_at, workflowId: row.workflow_id, eventType: row.type };
      const projectedPayload = subscriptionType === SUBSCRIPTION_TYPES.WORKFLOW_VIEW ? projectForView(workflowView, basePayload) : basePayload;
      res.write(`data: ${JSON.stringify(projectedPayload)}\n\n`);
    }
  };

  const interval = setInterval(() => {
    sendEvents().catch((error) => {
      res.write(`event: error\ndata: ${JSON.stringify({ message: error.message })}\n\n`);
    });
  }, 1000);

  req.on('close', () => {
    clearInterval(interval);
    unregisterStreamConnection(connectionId);
    res.end();
  });

  await sendEvents();
}));

app.use((err, req, res, next) => {
  console.error('Error:', err.message);
  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({ error: err.message || 'Internal server error' });
});

app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
