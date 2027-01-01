import { Testing } from 'projen';
import { describe, it, expect } from 'vitest';
import { TypescriptApplicationProject } from '../../src';

describe('Oxlint', () => {
  it('configures oxlint by default and disables eslint', () => {
    const project = new TypescriptApplicationProject({
      name: 'test-project',
    });
    const output = Testing.synth(project);

    expect(output['.eslintrc.json']).toBeUndefined();
    expect(output['.oxlintrc.json']).toBeDefined();

    const oxlintrc = output['.oxlintrc.json'];
    expect(oxlintrc.plugins).toEqual(['typescript', 'import', 'unicorn', 'oxc']);
    expect(oxlintrc.categories).toEqual({ correctness: 'error' });
    expect(oxlintrc.rules['no-unused-vars']).toEqual(['error', { argsIgnorePattern: '^_' }]);
    expect(oxlintrc.ignorePatterns).toContain('*.js');
    expect(oxlintrc.overrides).toBeUndefined();

    const pkg = output['package.json'];
    expect(pkg.devDependencies.oxlint).toBeDefined();
    expect(pkg.devDependencies.eslint).toBeUndefined();
    expect(pkg.scripts.oxlint).toBe('projen oxlint');
    expect(pkg.scripts.eslint).toBeUndefined();

    expect(output['.npmignore']).toContain('/.oxlintrc.json');
    expect(output['.github/workflows/build.yml']).toContain('npx projen oxlint');
    expect(output['.github/workflows/build.yml']).not.toContain('npx projen eslint');

    const tasks = output['.projen/tasks.json'];
    expect(tasks.tasks.oxlint.steps[0].exec).toBe('oxlint --fix --fix-suggestions');
  });

  it('supports custom oxlintOptions and mutator methods', () => {
    const project = new TypescriptApplicationProject({
      name: 'test-project',
      oxlintOptions: {
        version: '^1.0.0',
        fix: false,
        extraArgs: ['--deny-warnings'],
        rules: {
          'no-console': 'warn',
        },
        ignorePatterns: ['generated/**'],
      },
    });
    project.oxlint?.addPlugins('react');
    project.oxlint?.addRules({ 'eqeqeq': 'error' });
    project.oxlint?.addIgnorePattern('tmp/**');
    project.oxlint?.addOverride({
      files: ['**/*.test.ts'],
      rules: { 'no-console': 'off' },
    });

    const output = Testing.synth(project);
    const oxlintrc = output['.oxlintrc.json'];

    expect(oxlintrc.plugins).toContain('react');
    expect(oxlintrc.rules['no-console']).toBe('warn');
    expect(oxlintrc.rules.eqeqeq).toBe('error');
    expect(oxlintrc.ignorePatterns).toContain('generated/**');
    expect(oxlintrc.ignorePatterns).toContain('tmp/**');
    expect(oxlintrc.overrides).toEqual([
      {
        files: ['**/*.test.ts'],
        rules: { 'no-console': 'off' },
      },
    ]);

    const pkg = output['package.json'];
    expect(pkg.devDependencies.oxlint).toBe('^1.0.0');

    const tasks = output['.projen/tasks.json'];
    expect(tasks.tasks.oxlint.steps[0].exec).toBe('oxlint --deny-warnings');
  });

  it('supports disabling fixSuggestions independently', () => {
    const project = new TypescriptApplicationProject({
      name: 'test-project',
      oxlintOptions: {
        fixSuggestions: false,
      },
    });
    const output = Testing.synth(project);

    const tasks = output['.projen/tasks.json'];
    expect(tasks.tasks.oxlint.steps[0].exec).toBe('oxlint --fix');
  });

  it('can be disabled via oxlint: false', () => {
    const project = new TypescriptApplicationProject({
      name: 'test-project',
      oxlint: false,
    });
    const output = Testing.synth(project);

    expect(output['.oxlintrc.json']).toBeUndefined();
    expect(output['.eslintrc.json']).toBeUndefined();
    expect(output['package.json'].devDependencies.oxlint).toBeUndefined();
    expect(output['.github/workflows/build.yml']).not.toContain('npx projen oxlint');
  });
});
