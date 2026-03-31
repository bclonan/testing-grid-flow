import { INTENT_TYPES, WORKFLOW_STATUS } from '@runtime-grid/contracts';
import { nowPlusMs } from './utils.js';
import { runBuilderChain } from './builder.js';
import { SessionKernelRuntime } from './session-kernel.js';
import { runTransactionBenchmark } from '@runtime-grid/benchmark-kit';

export class IntentProcessor {
  constructor(runtime) {
    this.runtime = runtime;
    this.sessionKernel = new SessionKernelRuntime(runtime);
  }

  async processIntent(intent) {
    switch (intent.type) {
      case INTENT_TYPES.TRANSACTION_SUBMIT:
        return this._processTransactionSubmit(intent);
      case INTENT_TYPES.BALANCE_CHECK_REQUESTED:
        return this._processBalanceCheck(intent);
      case INTENT_TYPES.CREDIT_CHECK_REQUESTED:
        return this._processCreditCheck(intent);
      case INTENT_TYPES.REVIEW_ADD_NOTE:
        return this._processAddNote(intent);
      case INTENT_TYPES.REVIEW_OVERRIDE_APPROVE:
        return this._processManualDecision(intent, WORKFLOW_STATUS.APPROVED, 'Manual approval');
      case INTENT_TYPES.REVIEW_OVERRIDE_REJECT:
        return this._processManualDecision(intent, WORKFLOW_STATUS.REJECTED, 'Manual rejection');
      case INTENT_TYPES.BENCHMARK_TRANSACTION_RUN:
        return this._processTransactionBenchmark(intent);
      case INTENT_TYPES.CHAIN_RUN:
        return runBuilderChain(this.runtime, intent.workflow_id);
      default:
        if (String(intent.type || '').startsWith('session.')) {
          return this.sessionKernel.processIntent(intent);
        }
        throw new Error(`Unhandled intent type: ${intent.type}`);
    }
  }

  async _processTransactionSubmit(intent) {
    const workflow = await this.runtime.getWorkflow(intent.workflow_id);
    const context = workflow.context_json;
    const changes = [];
    let customerMessage = 'Submitting transaction for checks.';
    changes.push({ path: 'context.customerMessage', op: 'set', value: customerMessage });

    if (context.scenario === 'delayed_credit') {
      await this.runtime.createSchedule({
        workflowId: workflow.id,
        type: 'once',
        targetIntentType: INTENT_TYPES.CREDIT_CHECK_REQUESTED,
        payload: { workflowId: workflow.id },
        runAt: nowPlusMs(15000),
        createdBy: 'rule-engine'
      });
      customerMessage = 'Credit check delayed. A retry has been scheduled.';
      changes.push({ path: 'context.customerMessage', op: 'set', value: customerMessage });
      changes.push({ path: 'context.creditCheck.status', op: 'set', value: 'scheduled' });
    } else {
      await this.runtime.createIntent({
        workflowId: workflow.id,
        senderId: 'rule-engine',
        type: INTENT_TYPES.CREDIT_CHECK_REQUESTED,
        payload: { workflowId: workflow.id },
        parentHeadId: workflow.current_head_id,
        idempotencyKey: `credit:${workflow.id}`
      });
    }

    await this.runtime.createIntent({
      workflowId: workflow.id,
      senderId: 'rule-engine',
      type: INTENT_TYPES.BALANCE_CHECK_REQUESTED,
      payload: { workflowId: workflow.id },
      parentHeadId: workflow.current_head_id,
      idempotencyKey: `balance:${workflow.id}`
    });

    context.customerMessage = customerMessage;
    await this.runtime.commitWorkflowUpdate({
      workflowId: workflow.id,
      parentHeadId: workflow.current_head_id,
      committedBy: 'rule-engine',
      status: WORKFLOW_STATUS.PROCESSING,
      summary: 'Checks requested',
      context,
      changes,
      eventPayload: { reason: 'submit' }
    });
  }

  async _processBalanceCheck(intent) {
    const workflow = await this.runtime.getWorkflow(intent.workflow_id);
    const context = workflow.context_json;
    const amount = Number(context.amountCents);
    const approved = workflow.balance_cents >= amount;
    context.balanceCheck = {
      status: approved ? 'passed' : 'failed',
      availableBalanceCents: workflow.balance_cents
    };
    const changes = [{ path: 'context.balanceCheck', op: 'set', value: context.balanceCheck }];
    const { status, summary, eventPayload } = this._evaluateWorkflow(workflow, context);
    await this.runtime.commitWorkflowUpdate({
      workflowId: workflow.id,
      parentHeadId: workflow.current_head_id,
      committedBy: 'balance-worker',
      status,
      summary,
      context,
      changes,
      eventPayload
    });
  }

  async _processCreditCheck(intent) {
    const workflow = await this.runtime.getWorkflow(intent.workflow_id);
    const context = workflow.context_json;
    const lowCredit = context.scenario === 'low_credit' || workflow.credit_score < 620;
    context.creditCheck = {
      status: lowCredit ? 'failed' : 'passed',
      score: workflow.credit_score
    };
    if (context.scenario === 'delayed_credit') {
      context.customerMessage = 'Delayed credit check completed.';
    }
    const changes = [{ path: 'context.creditCheck', op: 'set', value: context.creditCheck }];
    const { status, summary, eventPayload } = this._evaluateWorkflow(workflow, context);
    await this.runtime.commitWorkflowUpdate({
      workflowId: workflow.id,
      parentHeadId: workflow.current_head_id,
      committedBy: 'credit-worker',
      status,
      summary,
      context,
      changes,
      eventPayload
    });
  }

  async _processAddNote(intent) {
    const workflow = await this.runtime.getWorkflow(intent.workflow_id);
    await this.runtime.appendNote({
      workflowId: workflow.id,
      authorId: intent.sender_id,
      message: intent.payload_json.message
    });
    const context = workflow.context_json;
    context.manualReview = {
      ...(context.manualReview || {}),
      notesCount: (context.manualReview?.notesCount || 0) + 1
    };
    await this.runtime.commitWorkflowUpdate({
      workflowId: workflow.id,
      parentHeadId: workflow.current_head_id,
      committedBy: intent.sender_id,
      status: workflow.status,
      summary: 'Note added',
      context,
      changes: [{ path: 'notes', op: 'append', value: intent.payload_json.message }]
    });
  }

  async _processManualDecision(intent, finalStatus, summary) {
    const workflow = await this.runtime.getWorkflow(intent.workflow_id);
    const context = workflow.context_json;
    context.approval = {
      status: finalStatus,
      decidedBy: intent.sender_id,
      reason: intent.payload_json.reason || ''
    };
    if (finalStatus === WORKFLOW_STATUS.APPROVED && workflow.status !== WORKFLOW_STATUS.APPROVED) {
      // for demo purposes we only represent settlement in context; real system would update account ledger atomically
      context.customerMessage = 'Approved by bank ops.';
    } else if (finalStatus === WORKFLOW_STATUS.REJECTED) {
      context.customerMessage = 'Rejected by bank ops.';
    }
    await this.runtime.commitWorkflowUpdate({
      workflowId: workflow.id,
      parentHeadId: workflow.current_head_id,
      committedBy: intent.sender_id,
      status: finalStatus,
      summary,
      context,
      changes: [{ path: 'context.approval', op: 'set', value: context.approval }]
    });
  }

  async _processTransactionBenchmark(intent) {
    const senderId = intent.sender_id || 'benchmark-worker';
    runTransactionBenchmark(this.runtime, {
      ...(intent.payload_json?.options || {}),
      senderId
    })
      .then((result) => this.runtime.updateBenchmarkWorkflow({
        benchmarkId: intent.workflow_id,
        status: 'completed',
        result,
        summary: 'Benchmark completed',
        committedBy: senderId
      }))
      .catch((error) => this.runtime.updateBenchmarkWorkflow({
        benchmarkId: intent.workflow_id,
        status: 'failed',
        error: error.message,
        summary: 'Benchmark failed',
        committedBy: senderId
      }).catch((updateError) => {
        console.error('benchmark workflow update failed', intent.workflow_id, updateError.message);
      }));
    return { started: true };
  }

  _evaluateWorkflow(workflow, context) {
    if (context.balanceCheck?.status === 'failed') {
      context.customerMessage = 'Insufficient funds.';
      return {
        status: WORKFLOW_STATUS.REJECTED,
        summary: 'Transaction rejected: insufficient funds',
        eventPayload: { reason: 'insufficient_funds' }
      };
    }
    if (context.creditCheck?.status === 'failed') {
      context.customerMessage = 'Requires manual review due to credit policy.';
      return {
        status: WORKFLOW_STATUS.NEEDS_REVIEW,
        summary: 'Transaction requires manual review',
        eventPayload: { reason: 'credit_review' }
      };
    }
    if (context.balanceCheck?.status === 'passed' && context.creditCheck?.status === 'passed') {
      context.customerMessage = 'Approved automatically.';
      context.approval = { status: WORKFLOW_STATUS.APPROVED, decidedBy: 'rule-engine' };
      return {
        status: WORKFLOW_STATUS.APPROVED,
        summary: 'Transaction approved automatically',
        eventPayload: { reason: 'auto_approved' }
      };
    }
    return {
      status: WORKFLOW_STATUS.PROCESSING,
      summary: 'Awaiting remaining checks',
      eventPayload: { reason: 'pending_checks' }
    };
  }
}
