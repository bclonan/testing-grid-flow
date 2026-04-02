import { renderTemplate } from '../../packages/core/src/builder.js';

describe('builder template rendering', () => {
  test('supports double-brace and single-brace variable tokens', () => {
    const result = renderTemplate('input={input} and summary={{summary}}', {
      input: 'hello',
      summary: 'world'
    });

    expect(result).toBe('input=hello and summary=world');
  });

  test('supports nested paths in either token form', () => {
    const result = renderTemplate('ok={health.body.ok} and name={{user.name}}', {
      health: { body: { ok: true } },
      user: { name: 'A. Rivera' }
    });

    expect(result).toBe('ok=true and name=A. Rivera');
  });
});
