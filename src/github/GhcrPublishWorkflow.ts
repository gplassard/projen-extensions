import { Component } from 'projen';
import { GitHub, GithubWorkflow } from 'projen/lib/github';
import { JobPermission, JobStep } from 'projen/lib/github/workflows-model';
import { githubAction } from './utils';
import { WorkflowActionsX } from './WorkflowActionsX';

export interface GhcrPublishWorkflowOptions {
  /** @default 'ghcr-publish' */
  readonly workflowName?: string;
  /** Full image is `ghcr.io/${{ github.repository }}/<imageName>`. @default - the project name */
  readonly imageName?: string;
  /** Full image reference (without tag), overriding `imageName`. @default - `ghcr.io/${{ github.repository }}/<imageName>` */
  readonly imageRef?: string;
  /** @default './Dockerfile' */
  readonly dockerfile?: string;
  /** @default '.' */
  readonly context?: string;
  /**
   * Step output holding the packaged version (e.g. `{ stepId: 'prepare', outputName: 'plakar_tag' }`).
   * When set, pushed tags are derived from it: `latest`, major, minor, the full tag and `<tag>-<short-sha>`.
   * @default - only the `latest` tag is pushed
   */
  readonly versionOutput?: { stepId: string; outputName: string };
  /** Multi-line, comma-separated. @default - derived from `versionOutput`, or `latest` */
  readonly tags?: string;
  /** Multi-line `KEY=value` string. @default - none */
  readonly buildArgs?: string;
  /** E.g. 'linux/amd64,linux/arm64'; enables QEMU and Buildx. @default - single platform */
  readonly platforms?: string;
  /** E.g. 'type=gha'. @default - none */
  readonly cacheFrom?: string;
  /** E.g. 'type=gha,mode=max'. @default - none */
  readonly cacheTo?: string;
  /** Steps run before the login/build. @default - none */
  readonly prepareSteps?: JobStep[];
  /** Steps run after the build/push of the publish job only. @default - none */
  readonly postSteps?: JobStep[];
  /** @default ['main'] */
  readonly pushBranches?: string[];
  /** @default true */
  readonly workflowDispatch?: boolean;
  /** Also build (without pushing) on pull requests. @default false */
  readonly pullRequestBuild?: boolean;
  /** @default - contents: read, packages: write */
  readonly permissions?: Record<string, JobPermission>;
  /** @default ['ubuntu-latest'] */
  readonly runsOn?: string[];
  /** @default - the workflow name */
  readonly concurrencyGroup?: string;
  /** @default true */
  readonly cancelInProgress?: boolean;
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
    const image = options.imageRef ?? `ghcr.io/\${{ github.repository }}/${imageName}`;
    const versionRef = options.versionOutput
      ? `\${{ steps.${options.versionOutput.stepId}.outputs.${options.versionOutput.outputName} }}`
      : undefined;

    const tags = options.tags ?? (versionRef ? [
      `${image}:latest,`,
      `${image}:\${{ steps.major.outputs.MAJOR }},`,
      `${image}:\${{ steps.minor.outputs.MINOR }},`,
      `${image}:${versionRef},`,
      `${image}:${versionRef}-\${{ steps.sha.outputs.SHORT_SHA }}`,
    ].join('\n') : `${image}:latest`);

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

    const workflow = new GithubWorkflow(scope, workflowName, {
      limitConcurrency: true,
      concurrencyOptions: {
        group: options.concurrencyGroup ?? workflowName,
        cancelInProgress: options.cancelInProgress ?? true,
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

    const buildSteps: JobStep[] = [
      ...(options.platforms ? [
        {
          name: 'Set up QEMU',
          uses: githubAction('docker/setup-qemu-action'),
        },
        {
          name: 'Set up Docker Buildx',
          uses: githubAction('docker/setup-buildx-action'),
        },
      ] : []),
      {
        name: 'Build and push Docker image',
        uses: githubAction('docker/build-push-action'),
        with: {
          context: options.context ?? '.',
          file: options.dockerfile ?? './Dockerfile',
          push: true,
          tags,
          ...(options.platforms ? { platforms: options.platforms } : {}),
          ...(options.buildArgs ? { 'build-args': options.buildArgs } : {}),
          ...(options.cacheFrom ? { 'cache-from': options.cacheFrom } : {}),
          ...(options.cacheTo ? { 'cache-to': options.cacheTo } : {}),
        },
      },
    ];

    workflow.addJob('build-and-push', {
      name: 'Build and push',
      runsOn: options.runsOn ?? ['ubuntu-latest'],
      permissions: options.permissions ?? {
        contents: JobPermission.READ,
        packages: JobPermission.WRITE,
      },
      steps: [
        WorkflowActionsX.checkout({}),
        ...(options.prepareSteps ?? []),
        ...versionSteps,
        {
          name: 'Log in to Container Registry',
          uses: githubAction('docker/login-action'),
          with: {
            registry: 'ghcr.io',
            username: '${{ github.actor }}',
            password: '${{ secrets.GITHUB_TOKEN }}',
          },
        },
        ...buildSteps,
        ...(options.postSteps ?? []),
      ],
    });

    if (options.pullRequestBuild) {
      workflow.addJob('build', {
        name: 'Build',
        runsOn: options.runsOn ?? ['ubuntu-latest'],
        permissions: {
          contents: JobPermission.READ,
        },
        if: 'github.event_name == \'pull_request\'',
        steps: [
          WorkflowActionsX.checkout({}),
          ...(options.prepareSteps ?? []),
          ...versionSteps,
          ...buildSteps.map(step => ({ ...step, with: { ...(step.with as Record<string, unknown> ?? {}), push: false } })),
        ],
      });
    }
  }
}
