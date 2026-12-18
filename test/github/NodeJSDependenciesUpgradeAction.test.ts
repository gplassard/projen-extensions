import { Project, Testing } from 'projen';
import { GitHub } from 'projen/lib/github';
import { describe, it, expect } from 'vitest';
import { NodeJSDependenciesUpgradeAction } from '../../src';

describe('NodeJSDependenciesUpgradeAction', () => {
  it('synthesizes', () => {
    const project = new Project({
      name: 'test-project',
    });
    const github = new GitHub(project, { pullRequestLint: false });
    new NodeJSDependenciesUpgradeAction(github, {});

    const output = Testing.synth(project);
    expect(output).toMatchSnapshot();
  });

  it('supports a custom cron schedule', () => {
    const project = new Project({
      name: 'test-project',
    });
    const github = new GitHub(project, { pullRequestLint: false });
    new NodeJSDependenciesUpgradeAction(github, {
      cronSchedule: '0 0 7 * *',
    });

    const output = Testing.synth(project);
    const workflow = output['.github/workflows/upgrade-nodejs-dependencies.yml'];
    expect(workflow).toBeDefined();
    expect(workflow).toContain('cron: 0 0 7 * *');
    expect(workflow).not.toContain('cron: 0 0 3 * *');
  });
});
