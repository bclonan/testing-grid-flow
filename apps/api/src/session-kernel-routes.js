import express from 'express';

export function buildSessionKernelRouter({ kernel, validateUuid }) {
  const router = express.Router();
  const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  router.post('/sessions', asyncHandler(async (req, res) => {
    const participants = Array.isArray(req.body.participants) && req.body.participants.length
      ? req.body.participants
      : [
          { observerId: 'customer-1', role: 'customer', displayName: 'Customer Observer' },
          { observerId: 'ops-1', role: 'ops', displayName: 'Ops Observer' }
        ];
    const created = await kernel.createSession({
      name: req.body.name,
      sessionType: req.body.sessionType || 'approval_session',
      createdBy: req.body.createdBy || 'session-kernel-api',
      metadata: req.body.metadata || {},
      policy: req.body.policy || {},
      request: req.body.request || {},
      participants
    });
    res.status(201).json(created);
  }));

  router.get('/sessions/:id', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    const session = await kernel.getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Not found' });
    res.json(session);
  }));

  router.post('/sessions/:id/participants', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    const participant = await kernel.registerParticipant({
      sessionId: req.params.id,
      observerId: req.body.observerId,
      role: req.body.role,
      displayName: req.body.displayName,
      policy: req.body.policy || {},
      screenId: req.body.screenId || null,
      actorId: req.body.actorId || 'session-kernel-api'
    });
    res.status(201).json(participant);
  }));

  router.get('/sessions/:id/participants', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    res.json({ participants: await kernel.listParticipants(req.params.id) });
  }));

  router.get('/sessions/:id/subscriptions', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    res.json({ subscriptions: await kernel.listSubscriptions(req.params.id) });
  }));

  router.get('/sessions/:id/projection', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    const observerId = String(req.query.observerId || '');
    if (!observerId) return res.status(400).json({ error: 'observerId is required' });
    const projection = await kernel.getProjection(req.params.id, observerId);
    await kernel.touchSubscription({
      sessionId: req.params.id,
      observerId,
      screenId: projection.screen?.id || null,
      projection
    });
    res.json(projection);
  }));

  router.get('/sessions/:id/intent-surface', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    const observerId = String(req.query.observerId || '');
    if (!observerId) return res.status(400).json({ error: 'observerId is required' });
    res.json(await kernel.resolveIntentSurface(req.params.id, observerId));
  }));

  router.get('/sessions/:id/observer', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    const observerId = String(req.query.observerId || '');
    if (!observerId) return res.status(400).json({ error: 'observerId is required' });
    const snapshot = await kernel.getObserverSnapshot(req.params.id, observerId);
    await kernel.touchSubscription({
      sessionId: req.params.id,
      observerId,
      screenId: snapshot.projection.screen?.id || null,
      projection: snapshot.projection
    });
    res.json(snapshot);
  }));

  router.post('/sessions/:id/intents/:intentKey', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    const observerId = String(req.body.observerId || '');
    if (!observerId) return res.status(400).json({ error: 'observerId is required' });
    const result = await kernel.queueIntent({
      sessionId: req.params.id,
      observerId,
      intentKey: req.params.intentKey,
      inputs: req.body.inputs || {},
      senderId: req.body.senderId || observerId,
      idempotencyKey: req.body.idempotencyKey || null
    });
    res.status(202).json(result);
  }));

  router.get('/sessions/:id/history', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    res.json(await kernel.getHistory(req.params.id, Number(req.query.limit || 100)));
  }));

  router.post('/sessions/:id/checkpoints', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    const checkpoint = await kernel.createCheckpoint({
      sessionId: req.params.id,
      label: req.body.label || 'manual',
      createdBy: req.body.createdBy || req.body.observerId || 'session-kernel-api'
    });
    res.status(201).json(checkpoint);
  }));

  router.get('/sessions/:id/checkpoints', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    res.json({ checkpoints: await kernel.listCheckpoints(req.params.id, Number(req.query.limit || 50)) });
  }));

  router.get('/sessions/:id/stream', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    const observerId = String(req.query.observerId || '');
    if (!observerId) return res.status(400).json({ error: 'observerId is required' });

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive'
    });

    let lastId = Number(req.query.lastId || 0);

    const sendSnapshot = async (eventName = 'session.refresh', touchedEventId = null) => {
      const snapshot = await kernel.getObserverSnapshot(req.params.id, observerId);
      await kernel.touchSubscription({
        sessionId: req.params.id,
        observerId,
        screenId: snapshot.projection.screen?.id || null,
        lastEventId: touchedEventId,
        projection: snapshot.projection
      });
      res.write(`event: ${eventName}\n`);
      res.write(`data: ${JSON.stringify({ lastEventId: touchedEventId, snapshot })}\n\n`);
    };

    const poll = async () => {
      const { rows } = await kernel.runtime.getEvents(req.params.id, 100);
      const fresh = rows
        .slice()
        .reverse()
        .filter((row) => Number(row.id) > lastId)
        .filter((row) => String(row.type || '').startsWith('session.') || row.type === 'head.updated' || row.type === 'artifact.updated' || row.type === 'intent.status');
      if (!fresh.length) return;
      lastId = Number(fresh[fresh.length - 1].id);
      await sendSnapshot('session.refresh', lastId);
    };

    const interval = setInterval(() => {
      poll().catch((error) => {
        res.write(`event: error\ndata: ${JSON.stringify({ message: error.message })}\n\n`);
      });
    }, 1000);

    req.on('close', () => {
      clearInterval(interval);
      res.end();
    });

    await sendSnapshot('session.refresh', lastId);
  }));

  return router;
}
