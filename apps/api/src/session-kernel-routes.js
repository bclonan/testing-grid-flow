import express from 'express';

export function buildSessionKernelRouter({ kernel, validateUuid }) {
  const router = express.Router();
  const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const parseSelector = (req) => ({
    participantId: String(req.query.participantId || req.body?.participantId || ''),
    observerId: String(req.query.observerId || req.body?.observerId || ''),
    observerRole: String(req.query.observerRole || req.body?.observerRole || ''),
    connectionId: String(req.query.connectionId || req.body?.connectionId || ''),
    view: String(req.query.view || req.body?.view || ''),
    allowAnonymousRead: !['false', '0', 'no'].includes(String(req.query.allowAnonymousRead || req.body?.allowAnonymousRead || '').toLowerCase())
  });

  const requireSubscriptionSelector = (selector) => {
    if (!selector.participantId && !selector.observerId && !selector.connectionId) {
      const error = new Error('participantId, observerId, or connectionId is required');
      error.statusCode = 400;
      throw error;
    }
  };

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

  router.post('/sessions/:id/subscriptions', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    const selector = parseSelector(req);
    requireSubscriptionSelector(selector);
    const subscription = await kernel.registerSubscription({
      sessionId: req.params.id,
      participantId: selector.participantId || null,
      observerId: selector.observerId || null,
      observerRole: selector.observerRole || null,
      connectionId: selector.connectionId || null,
      transport: req.body.transport || 'sse',
      view: selector.view || null,
      screenId: req.body.screenId || null,
      actorId: req.body.actorId || 'session-kernel-api'
    });
    res.status(201).json(subscription);
  }));

  router.get('/sessions/:id/projection', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    const selector = parseSelector(req);
    requireSubscriptionSelector(selector);
    const projection = await kernel.getProjection(req.params.id, selector);
    await kernel.touchSubscription({
      sessionId: req.params.id,
      participantId: selector.participantId || null,
      observerId: selector.observerId || null,
      observerRole: selector.observerRole || null,
      connectionId: selector.connectionId || null,
      view: selector.view || null,
      screenId: projection.screen?.id || null,
      projection
    });
    res.json(projection);
  }));

  router.get('/sessions/:id/intent-surface', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    const selector = parseSelector(req);
    requireSubscriptionSelector(selector);
    res.json(await kernel.resolveIntentSurface(req.params.id, selector));
  }));

  router.get('/sessions/:id/observer', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    const selector = parseSelector(req);
    requireSubscriptionSelector(selector);
    const snapshot = await kernel.getObserverSnapshot(req.params.id, selector);
    await kernel.touchSubscription({
      sessionId: req.params.id,
      participantId: selector.participantId || null,
      observerId: selector.observerId || null,
      observerRole: selector.observerRole || null,
      connectionId: selector.connectionId || null,
      view: selector.view || null,
      screenId: snapshot.projection.screen?.id || null,
      projection: snapshot.projection
    });
    res.json(snapshot);
  }));

  router.get('/sessions/:id/observe', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    const selector = parseSelector(req);
    requireSubscriptionSelector(selector);
    const snapshot = await kernel.getObserverSnapshot(req.params.id, selector);
    await kernel.touchSubscription({
      sessionId: req.params.id,
      participantId: selector.participantId || null,
      observerId: selector.observerId || null,
      observerRole: selector.observerRole || null,
      connectionId: selector.connectionId || null,
      view: selector.view || null,
      screenId: snapshot.projection.screen?.id || null,
      projection: snapshot.projection
    });
    res.json(snapshot);
  }));

  router.post('/sessions/:id/intents/:intentKey', asyncHandler(async (req, res) => {
    if (!validateUuid(req.params.id)) return res.status(400).json({ error: 'Invalid session ID format' });
    const selector = parseSelector(req);
    if (!selector.participantId && !selector.observerId) return res.status(400).json({ error: 'participantId or observerId is required for intent execution' });
    const result = await kernel.queueIntent({
      sessionId: req.params.id,
      participantId: selector.participantId || null,
      observerId: selector.observerId || null,
      observerRole: selector.observerRole || null,
      connectionId: selector.connectionId || null,
      intentKey: req.params.intentKey,
      inputs: req.body.inputs || {},
      senderId: req.body.senderId || selector.observerId || selector.participantId,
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
    const selector = parseSelector(req);
    requireSubscriptionSelector(selector);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive'
    });

    let lastId = Number(req.query.lastId || 0);

    const sendSnapshot = async (eventName = 'session.refresh', touchedEventId = null) => {
      const snapshot = await kernel.getObserverSnapshot(req.params.id, selector);
      await kernel.touchSubscription({
        sessionId: req.params.id,
        participantId: selector.participantId || null,
        observerId: selector.observerId || null,
        observerRole: selector.observerRole || null,
        connectionId: selector.connectionId || null,
        view: selector.view || null,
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
