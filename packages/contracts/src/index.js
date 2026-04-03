export const WORKFLOW_TYPES = {
  TRANSACTION_APPROVAL: 'transaction_approval',
  KV_BINDING: 'kv_binding',
  FORM_SESSION: 'form_session',
  SESSION_KERNEL: 'session_kernel',
  GRID_STORAGE: 'grid_storage',
  SCHEDULED_JOB: 'scheduled_job',
  BENCHMARK_RUN: 'benchmark_run',
  CHANNEL_DEMO: 'channel_demo',
  WORKFLOW_CHAIN: 'workflow_chain',
  CODE_ANALYSIS: 'code_analysis',
  AI_ASSISTANT: 'ai_assistant',
  GITHUB_REPO: 'github_repo',
  SCENARIO_QUERY: 'scenario_query',
  CODEBASE_ANALYSIS: 'codebase_analysis'
};

export const WORKFLOW_STATUS = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  NEEDS_REVIEW: 'needs_review',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  COMPLETED: 'completed',
  FAILED: 'failed'
};

export const INTENT_STATUS = {
  PENDING: 'pending',
  CLAIMED: 'claimed',
  DONE: 'done',
  FAILED: 'failed',
  SUPERSEDED: 'superseded'
};

export const INTENT_TYPES = {
  TRANSACTION_SUBMIT: 'transaction.submit',
  BALANCE_CHECK_REQUESTED: 'balance_check.requested',
  CREDIT_CHECK_REQUESTED: 'credit_check.requested',
  SESSION_CLOSE: 'session.close',
  SESSION_APPROVAL_REQUEST_INFO: 'session.approval.request_info',
  SESSION_APPROVAL_PROVIDE_INFO: 'session.approval.provide_info',
  SESSION_APPROVAL_APPROVE: 'session.approval.approve',
  SESSION_APPROVAL_REJECT: 'session.approval.reject',
  REVIEW_ADD_NOTE: 'review.add_note',
  REVIEW_OVERRIDE_APPROVE: 'review.override_approve',
  REVIEW_OVERRIDE_REJECT: 'review.override_reject',
  BENCHMARK_TRANSACTION_RUN: 'benchmark.transaction_run',
  SCHEDULE_EMIT: 'schedule.emit',
  CHANNEL_PUBLISH: 'channel.publish',
  CHAIN_RUN: 'chain.run',
  SCENARIO_STORE: 'scenario.store',
  SCENARIO_LEARN: 'scenario.learn',
  SCENARIO_QUERY: 'scenario.query',
  CODE_ANALYZE: 'code.analyze',
  GITHUB_INGEST: 'github.ingest',
  ASSISTANT_RESPOND: 'assistant.respond',
  CODEBASE_INGEST: 'codebase.ingest'
};

export const INTENT_CATEGORIES = {
  REVIEW: 'review',
  DECISION: 'decision',
  COMMUNICATION: 'communication',
  LIFECYCLE: 'lifecycle',
  SESSION: 'session',
  SYSTEM: 'system'
};

export const EVENT_TYPES = {
  HEAD_UPDATED: 'head.updated',
  ARTIFACT_UPDATED: 'artifact.updated',
  SESSION_CREATED: 'session.created',
  SESSION_PARTICIPANT_ATTACHED: 'session.participant_attached',
  SESSION_TRANSITIONED: 'session.transitioned',
  SESSION_RECEIPT_CREATED: 'session.receipt.created',
  SESSION_CHECKPOINT_CREATED: 'session.checkpoint.created',
  SESSION_SUBSCRIPTION_UPDATED: 'session.subscription.updated',
  SESSION_CLOSED: 'session.closed',
  INTENT_STATUS: 'intent.status',
  SCHEDULE_STATUS: 'schedule.status',
  NOTE_ADDED: 'note.added',
  BENCHMARK_COMPLETED: 'benchmark.completed',
  CHANNEL_MESSAGE: 'channel.message',
  CHAIN_STEP: 'chain.step',
  CHAIN_COMPLETED: 'chain.completed',
  SCENARIO_STORED: 'scenario.stored',
  CODEBASE_ANALYZED: 'codebase.analyzed',
  SCENARIO_LEARNED: 'scenario.learned',
  CODE_ANALYZED: 'code.analyzed',
  GITHUB_INGESTED: 'github.ingested',
  ASSISTANT_RESPONSE: 'assistant.response'
};

export const SUBSCRIPTION_TYPES = {
  FIREHOSE: 'firehose',
  WORKFLOW: 'workflow',
  EVENT_TYPE: 'event_type',
  SESSION_VIEW: 'session_view',
  SCHEDULES: 'schedules',
  ARTIFACTS: 'artifacts',
  BENCHMARKS: 'benchmarks',
  WORKFLOW_VIEW: 'workflow_view'
};

export const SUBSCRIPTION_DESCRIPTIONS = {
  [SUBSCRIPTION_TYPES.FIREHOSE]: 'All runtime events, useful for debugging and demos.',
  [SUBSCRIPTION_TYPES.WORKFLOW]: 'Events for a specific workflow id.',
  [SUBSCRIPTION_TYPES.EVENT_TYPE]: 'Only selected event types such as head.updated or note.added.',
  [SUBSCRIPTION_TYPES.SESSION_VIEW]: 'Observer-relative session projection refresh events for a session kernel workflow.',
  [SUBSCRIPTION_TYPES.SCHEDULES]: 'Only schedule-related events.',
  [SUBSCRIPTION_TYPES.ARTIFACTS]: 'Only artifact/head publication events.',
  [SUBSCRIPTION_TYPES.BENCHMARKS]: 'Benchmark completion and summary events.',
  [SUBSCRIPTION_TYPES.WORKFLOW_VIEW]: 'Same workflow channel with different scoped projections such as raw, customer, ops, or audit.'
};
