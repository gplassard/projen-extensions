import { Project, Testing } from 'projen';
import { GitHub } from 'projen/lib/github';
import { describe, it, expect } from 'vitest';
import { PullRequestWorkflow } from '../../src';

describe('PullRequestWorkflow', () => {
  it('synthesizes a scheduled workflow that opens a PR inline', () => {
    const project = new Project({ name: 'test-project' });
    const github = new GitHub(project, { pullRequestLint: false });
    new PullRequestWorkflow(github, {
      workflowName: 'upgrade-formula',
      cronSchedule: '0 0 * * *',
      workflowDispatchInputs: {
        formulas: {
          description: 'Comma separated list of formulas to update. Leave empty to update all.',
          required: false,
          default: '',
        },
      },
      steps: [
        {
          name: 'Upgrade formulas',
          env: { GITHUB_TOKEN: '${{ steps.generate_token.outputs.token }}' },
          run: 'node scripts/update-formulas.js',
        },
      ],
      pullRequest: {
        title: 'chore(upgrade): upgrade homebrew formulas',
        branch: 'chore/upgrade-formulas',
        body: 'This PR upgrades the homebrew formulas to their latest versions.',
      },
    });

    const output = Testing.synth(project);
    expect(output).toMatchSnapshot();

    const workflow = output['.github/workflows/upgrade-formula.yml'];
    expect(workflow).toBeDefined();
    expect(workflow).toContain('cron: 0 0 * * *');
    expect(workflow).toContain('workflow_dispatch:');
    expect(workflow).toContain('formulas:');
    expect(workflow).toContain('Install dependencies');
    expect(workflow).toContain('node scripts/update-formulas.js');
    expect(workflow).toContain('peter-evans/create-pull-request');
    expect(workflow).toContain('chore(upgrade): upgrade homebrew formulas');
    expect(workflow).toContain('branch: chore/upgrade-formulas');
    expect(workflow).toContain('group: upgrade-formula');
    // inline PR pattern: no patch artifact
    expect(workflow).not.toContain('repo.patch');
  });

  it('supports push triggers and disabling token generation and dependency install', () => {
    const project = new Project({ name: 'test-project' });
    const github = new GitHub(project, { pullRequestLint: false });
    new PullRequestWorkflow(github, {
      workflowName: 'update-integrations',
      pushBranches: ['main'],
      workflowDispatch: false,
      installDependencies: false,
      generateToken: false,
      steps: [{ name: 'Find latest versions', run: 'bash scripts/versions.sh' }],
      pullRequest: {
        title: 'chore(deps): update pinned versions',
        branch: 'github-actions/update-integrations',
        deleteBranch: true,
        labels: ['dependencies'],
      },
    });

    const output = Testing.synth(project);
    const workflow = output['.github/workflows/update-integrations.yml'];
    expect(workflow).toBeDefined();
    expect(workflow).toContain('branches:');
    expect(workflow).toContain('- main');
    expect(workflow).not.toContain('schedule:');
    expect(workflow).not.toContain('workflow_dispatch:');
    expect(workflow).not.toContain('Install dependencies');
    expect(workflow).not.toContain('create-github-app-token');
    expect(workflow).toContain('token: ${{ secrets.GITHUB_TOKEN }}');
    expect(workflow).toContain('delete-branch: true');
    expect(workflow).toContain('labels: dependencies');
  });
});
