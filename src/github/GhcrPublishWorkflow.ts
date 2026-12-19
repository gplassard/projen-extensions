import { Component } from 'projen';
import { GitHub, GithubWorkflow } from 'projen/lib/github';
import { JobPermission, JobStep } from 'projen/lib/github/workflows-model';
import { githubAction } from './utils';
import { WorkflowActionsX } from './WorkflowActionsX';

export interface GhcrPublishWorkflowOptions {
  /** @default 'ghcr-publish' */
  readonly workflowName?: string;
  /** Image is pushed as `ghcr.io/${{ github.repository_owner }}/<imageName>`. @default - the project name */
  readonly imageName?: string;
  /** @default './Dockerfile' */
  readonly dockerfile?: string;
  /** @default '.' */
  readonly context?: string;
  /**
   * Step output holding the packaged version (e.g. `{ stepId: 'prepare', outputName: 'plakar_tag' }`).
   * When set, pushed tags are derived from it: `latest`, major, minor, the full tag and `<tag>-<short-sha>`.
   * @default - `latest` and `sha` tags
   */
  readonly versionOutput?: { stepId: string; outputName: string };
  /** Multi-line `KEY=value` string. @default - none */
  readonly buildArgs?: string;
  /** Append `GIT_SHA`/`GIT_DATE`/`GIT_BRANCH`/`BUILD_DATE` build args. @default false */
  readonly gitBuildArgs?: boolean;
  /** E.g. 'linux/amd64,linux/arm64'; enables QEMU and Buildx. @default - single platform */
  readonly platforms?: string;
  /** GitHub Actions build cache. @default true */
  readonly cache?: boolean;
  /** pnpm install then run this command before the build (e.g. a frontend build). @default - none */
  readonly buildCommand?: string;
  /** Steps run after the build command, before the docker login. @default - none */
  readonly prepareSteps?: JobStep[];
  /** Delete old image versions, keeping this many. @default - no pruning */
  readonly pruneVersions?: number;
  /** @default ['main'] */
  readonly pushBranches?: string[];
  /** @default true */
  readonly workflowDispatch?: boolean;
  /** Also build (without pushing) on pull requests. @default false */
  readonly pullRequestBuild?: boolean;
  /** @default - contents: read, packages: write */
  readonly permissions?: Record<string, JobPermission>;
}

/**
 * Publishes a Docker image to the GitHub Container Registry. When
 * `pullRequestBuild` is enabled, a second job builds the image without
 * pushing on every pull request.
 */
export class GhcrPublishWorkflow extends Component {
  constructor(scope: GitHub, options: GhcrPublishWorkflowOptions) {
    super(scope, `ghcr-publish-workflow-${options.workflowName ?? 'ghcr-publish'}`);

    const workflowName = options.workflowName ?? 'ghcr-publish';
    const imageName = options.imageName ?? this.project.name;
    const image = `ghcr.io/\${{ github.repository_owner }}/${imageName}`;
    const versionRef = options.versionOutput
      ? `\${{ steps.${options.versionOutput.stepId}.outputs.${options.versionOutput.outputName} }}`
      : undefined;

    const tags = versionRef ? [
      `${image}:latest,`,
      `${image}:\${{ steps.major.outputs.MAJOR }},`,
      `${image}:\${{ steps.minor.outputs.MINOR }},`,
      `${image}:${versionRef},`,
      `${image}:${versionRef}-\${{ steps.sha.outputs.SHORT_SHA }}`,
    ].join('\n') : `${image}:latest,\n${image}:\${{ github.sha }}`;

    const versionSteps: JobStep[] = versionRef ? [
      {
        name: 'Get short SHA',
        id: 'sha',
        run: 'echo "SHORT_SHA=$(git rev-parse --short HEAD)" >> $GITHUB_OUTPUT',
      },
      {
        name: 'Extract major version',
        id: 'major',
        run: `echo "MAJOR=$(echo ${versionRef} | sed -E 's/^(v?[0-9]+).*/\\1/')" >> "$GITHUB_OUTPUT"`,
      },
      {
        name: 'Extract minor version',
        id: 'minor',
        run: `echo "MINOR=$(echo ${versionRef} | sed -E 's/^(v?[0-9]+\\.[0-9]+).*/\\1/')" >> "$GITHUB_OUTPUT"`,
      },
    ] : [];

    const buildArgs = [
      options.buildArgs,
      ...(options.gitBuildArgs ? [
        'GIT_SHA=\${{ github.sha }}',
        'GIT_DATE=\${{ github.event.head_commit.timestamp }}',
        'GIT_BRANCH=\${{ github.ref_name }}',
        'BUILD_DATE=\${{ steps.current_time.outputs.result }}',
      ] : []),
    ].filter(Boolean).join('\n');

    const buildPushStep = (push: boolean): JobStep => ({
      name: 'Build and push Docker image',
      uses: githubAction('docker/build-push-action'),
      with: {
        context: options.context ?? '.',
        file: options.dockerfile ?? './Dockerfile',
        push,
        tags,
        ...(options.platforms ? { platforms: options.platforms } : {}),
        ...(buildArgs ? { 'build-args': buildArgs } : {}),
        ...(options.cache ?? true ? { 'cache-from': 'type=gha', 'cache-to': 'type=gha,mode=max' } : {}),
      },
    });

    const commonSteps: JobStep[] = [
      WorkflowActionsX.checkout({}),
      ...(options.buildCommand ? [
        ...WorkflowActionsX.setupPnpmSteps({}),
        { name: 'Build', run: options.buildCommand },
      ] : []),
      ...(options.gitBuildArgs ? [
        {
          name: 'Get current time',
          id: 'current_time',
          uses: githubAction('actions/github-script'),
          with: { script: 'return new Date().toISOString()' },
        },
      ] : []),
      ...(options.prepareSteps ?? []),
      ...versionSteps,
    ];

    const setupSteps: JobStep[] = options.platforms ? [
      {
        name: 'Set up QEMU',
        uses: githubAction('docker/setup-qemu-action'),
      },
      {
        name: 'Set up Docker Buildx',
        uses: githubAction('docker/setup-buildx-action'),
      },
    ] : [];

    const workflow = new GithubWorkflow(scope, workflowName, {
      limitConcurrency: true,
      concurrencyOptions: {
        group: workflowName,
        cancelInProgress: true,
      },
    });

    const triggers: Record<string, unknown> = {
      push: {
        branches: options.pushBranches ?? ['main'],
      },
    };
    if (options.workflowDispatch ?? true) {
      triggers.workflowDispatch = {};
    }
    if (options.pullRequestBuild) {
      triggers.pullRequest = {};
    }
    workflow.on(triggers);

    workflow.addJob('build-and-push', {
      name: 'Build and push',
      runsOn: ['ubuntu-latest'],
      permissions: options.permissions ?? {
        contents: JobPermission.READ,
        packages: JobPermission.WRITE,
      },
      steps: [
        ...commonSteps,
        {
          name: 'Log in to Container Registry',
          uses: githubAction('docker/login-action'),
          with: {
            registry: 'ghcr.io',
            username: '\${{ github.actor }}',
            password: '\${{ secrets.GITHUB_TOKEN }}',
          },
        },
        ...setupSteps,
        buildPushStep(true),
        ...(options.pruneVersions ? [
          {
            name: 'Delete old image versions',
            uses: githubAction('actions/delete-package-versions'),
            with: {
              'package-name': imageName,
              'package-type': 'container',
              'min-versions-to-keep': options.pruneVersions,
              'delete-only-untagged-versions': 'false',
            },
          },
        ] : []),
      ],
    });

    if (options.pullRequestBuild) {
      workflow.addJob('build', {
        name: 'Build',
        runsOn: ['ubuntu-latest'],
        permissions: {
          contents: JobPermission.READ,
        },
        if: 'github.event_name == \'pull_request\'',
        steps: [
          ...commonSteps,
          ...setupSteps,
          buildPushStep(false),
        ],
      });
    }
  }
}
