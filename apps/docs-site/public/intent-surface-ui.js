(function () {
  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderBlock(block) {
    if (block.type === 'status') {
      return `<div class="card status"><strong>${escapeHtml(block.label)}</strong><div>${escapeHtml(block.value)}</div></div>`;
    }
    if (block.type === 'banner') {
      return `<div class="card banner"><strong>${escapeHtml(block.label)}</strong><div>${escapeHtml(block.value)}</div></div>`;
    }
    if (block.type === 'fields') {
      return `<div class="card"><strong>${escapeHtml(block.label)}</strong>${(block.fields || []).map((field) => `<div style="margin-top:8px;"><span class="hint">${escapeHtml(field.label)}</span><div>${escapeHtml(field.value)}</div></div>`).join('')}</div>`;
    }
    if (block.type === 'timeline') {
      return `<div class="card"><strong>${escapeHtml(block.label)}</strong>${(block.entries || []).map((entry) => `<div class="timeline-entry"><div><strong>${escapeHtml(entry.actorRole || '')}</strong></div><div>${escapeHtml(entry.message || '')}</div><div class="hint">${escapeHtml(entry.createdAt || '')}</div></div>`).join('') || '<div class="hint">No entries yet.</div>'}</div>`;
    }
    return `<div class="card mono">${escapeHtml(JSON.stringify(block, null, 2))}</div>`;
  }

  function renderInputs(intent, formId) {
    return (intent.requiredInputs || []).map((input) => {
      const defaultValue = intent.defaults?.[input.key] ?? '';
      const controlId = `${formId}-${input.key}`;
      if (input.type === 'textarea') {
        return `
          <div class="field">
            <label for="${escapeHtml(controlId)}">${escapeHtml(input.label)}</label>
            <textarea id="${escapeHtml(controlId)}" data-intent-input="${escapeHtml(input.key)}" placeholder="${escapeHtml(input.label)}">${escapeHtml(defaultValue)}</textarea>
          </div>
        `;
      }
      return `
        <div class="field">
          <label for="${escapeHtml(controlId)}">${escapeHtml(input.label)}</label>
          <input id="${escapeHtml(controlId)}" data-intent-input="${escapeHtml(input.key)}" value="${escapeHtml(defaultValue)}" placeholder="${escapeHtml(input.label)}" />
        </div>
      `;
    }).join('');
  }

  function renderIntentCard(intent, observerId, executeHandlerName) {
    const formId = `${observerId}-${intent.intentKey.replace(/[^a-z0-9]+/gi, '-')}`;
    return `
      <div class="action-card ${intent.disabled ? 'is-disabled' : ''}">
        <div class="badge-row" style="margin-bottom:8px;">
          <span class="badge">${escapeHtml(intent.category || 'intent')}</span>
          <span class="badge">${intent.enabled ? 'enabled' : 'disabled'}</span>
          ${(intent.expectedResult?.transitionTarget) ? `<span class="badge">${escapeHtml(intent.expectedResult.transitionTarget)}</span>` : ''}
        </div>
        <h4>${escapeHtml(intent.label)}</h4>
        <div class="hint">${escapeHtml(intent.description || '')}</div>
        ${renderInputs(intent, formId)}
        ${intent.disableReason ? `<div class="hint" style="margin-top:10px;">${escapeHtml(intent.disableReason)}</div>` : ''}
        <div class="hint" style="margin-top:10px;">${escapeHtml(intent.execution?.method || 'POST')} ${escapeHtml(intent.execution?.href || '')}</div>
        <button ${intent.enabled ? '' : 'disabled'} onclick="${executeHandlerName}('${escapeHtml(observerId)}','${escapeHtml(intent.intentKey)}','${escapeHtml(formId)}')">${escapeHtml(intent.label)}</button>
      </div>
    `;
  }

  function renderAffordancePanel(root, payload, options) {
    const executeHandlerName = options?.executeHandlerName || 'executeAffordance';
    const projection = payload.projection || {};
    const screen = projection.screen || {};
    const intentSurface = payload.intentSurface || {};
    const observer = payload.observer || projection.observer || {};
    root.innerHTML = `
      <div class="badge-row">
        ${projection.summary?.title ? `<span class="badge">${escapeHtml(projection.summary.title)}</span>` : ''}
        ${projection.summary?.status ? `<span class="badge">${escapeHtml(projection.summary.status)}</span>` : ''}
        ${observer.role ? `<span class="badge">${escapeHtml(observer.role)}</span>` : ''}
        ${payload.projectionVersion ? `<span class="badge">${escapeHtml(payload.projectionVersion)}</span>` : ''}
      </div>
      ${(screen.blocks || []).map(renderBlock).join('')}
      <div class="actions">
        <h4>${escapeHtml(options?.actionsTitle || 'Intent Surface')}</h4>
        ${(intentSurface.intents || []).length
          ? intentSurface.intents.map((intent) => renderIntentCard(intent, observer.observerId || observer.id || 'observer', executeHandlerName)).join('')
          : '<div class="card"><div class="hint">No actions are currently valid for this observer.</div></div>'}
      </div>
    `;
  }

  function collectIntentInputs(scope, formId) {
    const panel = typeof scope === 'string' ? document.getElementById(scope) : scope;
    const inputs = {};
    if (!panel) return inputs;
    panel.querySelectorAll(`[id^="${formId}-"][data-intent-input]`).forEach((el) => {
      inputs[el.dataset.intentInput] = el.value;
    });
    return inputs;
  }

  window.RuntimeIntentSurfaceUI = {
    escapeHtml,
    renderBlock,
    renderAffordancePanel,
    collectIntentInputs
  };
})();
