import { evaluateBuilderExpression } from '../../packages/core/src/builder.js';

describe('builder safe expression evaluator', () => {
  test('supports arithmetic and parse helpers without unsafe eval', () => {
    const result = evaluateBuilderExpression('parseInt(input) * 1.5 + Math.round(tax)', {
      input: '100',
      tax: 24.4
    });

    expect(result).toBe(174);
  });

  test('supports comparisons and logical operators for conditional routing', () => {
    const approved = evaluateBuilderExpression('parseInt(total) > 0 && status === "ready"', {
      total: '3',
      status: 'ready'
    });
    const rejected = evaluateBuilderExpression('parseInt(total) > 0 && status === "ready"', {
      total: '0',
      status: 'ready'
    });

    expect(approved).toBe(true);
    expect(rejected).toBe(false);
  });

  test('supports nested variable paths', () => {
    const result = evaluateBuilderExpression('account.balance_cents / 100', {
      account: { balance_cents: 4250 }
    });

    expect(result).toBe(42.5);
  });
});
