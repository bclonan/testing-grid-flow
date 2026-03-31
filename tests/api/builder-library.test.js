import { getBuilderBlockCatalog, getBuilderTemplates } from '../../apps/api/src/builder-library.js';

describe('builder library', () => {
  test('seeds a large professional starter template library', () => {
    const templates = getBuilderTemplates();
    expect(templates.length).toBeGreaterThanOrEqual(20);

    const ids = new Set();
    const names = new Set();

    for (const template of templates) {
      expect(typeof template.id).toBe('string');
      expect(template.id.length).toBeGreaterThan(3);
      expect(ids.has(template.id)).toBe(false);
      ids.add(template.id);

      expect(typeof template.name).toBe('string');
      expect(template.name.length).toBeGreaterThan(5);
      expect(names.has(template.name)).toBe(false);
      names.add(template.name);

      expect(typeof template.description).toBe('string');
      expect(template.description.length).toBeGreaterThan(20);
      expect(typeof template.whenToUse).toBe('string');
      expect(template.whenToUse.length).toBeGreaterThan(20);
      expect(typeof template.outcome).toBe('string');
      expect(template.outcome.length).toBeGreaterThan(10);
      expect(Array.isArray(template.tags)).toBe(true);
      expect(template.tags.length).toBeGreaterThan(0);
      expect(typeof template.input).toBe('string');
      expect(template.input.trim().length).toBeGreaterThan(0);
      expect(['local', 'network', 'credentials']).toContain(template.readiness);
      expect(Array.isArray(template.steps)).toBe(true);
      expect(template.steps.length).toBeGreaterThan(0);

      for (const step of template.steps) {
        expect(typeof step.type).toBe('string');
        expect(step.type.length).toBeGreaterThan(2);
      }
    }
  });

  test('covers the main starter action families teams need on day one', () => {
    const templates = getBuilderTemplates();
    const stepTypes = new Set(templates.flatMap((template) => template.steps.map((step) => step.type)));

    [
      'prompt.generate',
      'prompt.provider',
      'api.call',
      'web.search',
      'db.test_connection',
      'db.read',
      'db.execute',
      'file.read_text',
      'file.write_text',
      'file.write_json',
      'transform.template',
      'transform.concat',
      'transform.regex',
      'transform.math',
      'transform.conditional',
      'output.shape',
      'context.merge',
      'session.record',
      'artifact.emit',
      'delay.wait',
      'parallel.group'
    ].forEach((type) => expect(stepTypes.has(type)).toBe(true));
  });

  test('publishes a block catalog aligned with the seeded templates', () => {
    const catalog = getBuilderBlockCatalog();
    const templates = getBuilderTemplates();
    const catalogTypes = new Set(catalog.categories.flatMap((category) => category.blocks.map((block) => block.type)));

    expect(catalog.categories.length).toBeGreaterThanOrEqual(7);
    expect(catalogTypes.has('prompt.generate')).toBe(true);
    expect(catalogTypes.has('prompt.provider')).toBe(true);
    expect(catalogTypes.has('db.execute')).toBe(true);
    expect(catalogTypes.has('api.call')).toBe(true);
    expect(catalogTypes.has('web.search')).toBe(true);
    expect(catalogTypes.has('session.record')).toBe(true);
    expect(catalogTypes.has('parallel.group')).toBe(true);

    const uncoveredLocalTypes = templates
      .flatMap((template) => template.steps.map((step) => step.type))
      .filter((type) => !catalogTypes.has(type));

    expect(uncoveredLocalTypes).toEqual([]);
  });
});
