import { Component } from 'projen';
import { GitHub, GithubWorkflow } from 'projen/lib/github';
import { JobPermission, JobStep } from 'projen/lib/github/workflows-model';
import { githubAction } from './utils';
import { WorkflowActionsX } from './WorkflowActionsX';

export interface PullRequestWorkflowInput {
  readonly description?: string;
  readonly required?: boolean;
  readonly default?: string;
  readonly type?: 'string' | 'boolean' | 'choice';
  readonly options?: string[];
}

export interface PullRequestWorkflowPullRequestOptions {
  readonly title: string;
  readonly branch: string;
  /** @default - no body */
  readonly body?: string;
  /** @default - the title */
  readonly commitMessage?: string;
  /** @default - no labels */
  readonly labels?: string[];
  /** Glob patterns limiting which changes are committed. @default - all changes */
  readonly addPaths?: string[];
  /** @default false */
  readonly deleteBranch?: boolean;
}

export interface PullRequestWorkflowOptions {
  readonly workflowName: string;
  /** @default 'update' */
  readonly jobId?: string;
  /** @default - the job id */
  readonly jobName?: string;
  /** @default - no schedule trigger */
  readonly cronSchedule?: string;
  /** @default true */
  readonly workflowDispatch?: boolean;
  /** @default - no inputs */
  readonly workflowDispatchInputs?: Record<string, PullRequestWorkflowInput>;
  /** @default - no push trigger */
  readonly pushBranches?: string[];
  /** @default false */
  readonly pullRequestTrigger?: boolean;
  /** @default ['ubuntu-latest'] */
  readonly runsOn?: string[];
  /** Check out the repo and install pnpm dependencies before `steps`. @default true */
  readonly installDependencies?: boolean;
  /** Steps run between the setup and `steps`. @default - none */
  readonly setupSteps?: JobStep[];
  readonly steps: JobStep[];
  /** Token available as `${{ steps.generate_token.outputs.token }}`. @default true */
  readonly generateToken?: boolean;
  /** @default - contents: write, pull-requests: write */
  readonly tokenPermissions?: Record<string, string>;
  /** @default - contents: write, pull-requests: write, packages: read */
  readonly permissions?: Record<string, JobPermission>;
  readonly pullRequest: PullRequestWorkflowPullRequestOptions;
  /** @default - the workflow name */
  readonly concurrencyGroup?: string;
  /** @default true */
  readonly cancelInProgress?: boolean;
}

/**
 * A workflow that runs a set of steps in a single job and opens a pull request
 * from the working tree with `peter-evans/create-pull-request` (no patch
 * artifact), e.g. for scheduled maintenance scripts.
 */
export class PullRequestWorkflow extends Component {
  constructor(scope: GitHub, options: PullRequestWorkflowOptions) {
    super(scope, `pull-request-workflow-${options.workflowName}`);

    const workflowName = options.workflowName;
    const workflow = new GithubWorkflow(scope, workflowName, {
      limitConcurrency: true,
      concurrencyOptions: {
        group: options.concurrencyGroup ?? workflowName,
        cancelInProgress: options.cancelInProgress ?? true,
      },
    });

    const triggers: Record<string, unknown> = {};
    if (options.cronSchedule) {
      triggers.schedule = [{ cron: options.cronSchedule }];
    }
    if (options.workflowDispatch ?? true) {
      triggers.workflowDispatch = options.workflowDispatchInputs
        ? { inputs: options.workflowDispatchInputs }
        : {};
    }
    if (options.pushBranches?.length) {
      triggers.push = { branches: options.pushBranches };
    }
    if (options.pullRequestTrigger) {
      triggers.pullRequest = {};
    }
    workflow.on(triggers);

    const generateToken = options.generateToken ?? true;
    const commitMessage = options.pullRequest.commitMessage ?? options.pullRequest.title;

    workflow.addJob(options.jobId ?? 'update', {
      name: options.jobName ?? options.jobId ?? 'update',
      runsOn: options.runsOn ?? ['ubuntu-latest'],
      permissions: options.permissions ?? {
        contents: JobPermission.WRITE,
        pullRequests: JobPermission.WRITE,
        packages: JobPermission.READ,
      },
      steps: [
        WorkflowActionsX.checkout({}),
        ...(generateToken ? [
          WorkflowActionsX.generateGithubToken({
            permissions: options.tokenPermissions ?? {
              'permission-contents': 'write',
              'permission-pull-requests': 'write',
            },
          }),
        ] : []),
        ...(options.installDependencies ?? true ? WorkflowActionsX.setupPnpmSteps({}) : []),
        ...(options.setupSteps ?? []),
        ...options.steps,
        {
          name: 'Create Pull Request',
          uses: githubAction('peter-evans/create-pull-request'),
          with: {
            'token': generateToken ? '${{ steps.generate_token.outputs.token }}' : '${{ secrets.GITHUB_TOKEN }}',
            'title': options.pullRequest.title,
            'branch': options.pullRequest.branch,
            ...(options.pullRequest.body ? { body: options.pullRequest.body } : {}),
            'commit-message': commitMessage,
            ...(options.pullRequest.labels ? { labels: options.pullRequest.labels.join(',') } : {}),
            ...(options.pullRequest.addPaths ? { 'add-paths': options.pullRequest.addPaths.join('\n') } : {}),
            ...(options.pullRequest.deleteBranch ? { 'delete-branch': true } : {}),
          },
        },
      ],
    });
  }
}
