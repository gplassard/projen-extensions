import { DependencyType, JsonPatch, SampleFile, TextFile } from 'projen';
import { GithubCredentials } from 'projen/lib/github';
import { AppPermission } from 'projen/lib/github/workflows-model';
import { NodePackageManager, TypeScriptCompilerOptions, UpgradeDependenciesSchedule } from 'projen/lib/javascript';
import { TypeScriptProject, TypeScriptProjectOptions, TypeScriptRunner } from 'projen/lib/typescript';
import { AgentConfiguration, AgentConfigurationOptions } from '../agents';
import { DevContainerConfiguration, defaultRepository, DevContainersProps, resolveDevContainerOptions } from '../devcontainer';
import { CustomGitignore, CustomGitignoreProps } from '../git';
import { DEFAULT_PULL_REQUEST_LINT_OPTIONS, nodeVersion, pnpmVersion, ddTraceVersion, WorkflowActionsX, githubAction, applyGithubActionsOverrides, DeployGithubPagesWorkflowOptions, DeployGithubPagesWorkflow } from '../github';
import { DatadogInfraAsCodeSecurityAction } from '../github/DatadogInfraAsCodeSecurityAction';
import { DatadogSecretScanningAction, DatadogSecretScanningActionProps } from '../github/DatadogSecretScanningAction';
import {
  DatadogSoftwareCompositionAnalysisAction,
  DatadogSoftwareCompositionAnalysisActionProps,
} from '../github/DatadogSoftwareCompositionAnalysisAction';
import { DatadogStaticAnalysisAction, DatadogStaticAnalysisActionProps } from '../github/DatadogStaticAnalysisAction';

export type TypescriptApplicationProjectOptions = Omit<TypeScriptProjectOptions, 'defaultReleaseBranch'>
& Partial<Pick<TypeScriptProjectOptions, 'defaultReleaseBranch'>> & CustomProps;

type CustomProps = {
  customGitignore?: CustomGitignoreProps;
  /**
   * Release rank of this application / library
   * Used to define the day of the auto upgrade workflow
   * @default 2 (1st day of the month)
   **/
  releaseRank?: number;
  nodeVersion?: string;
  pnpmWorkspace?: {
    packages?: string[];
    allowBuilds?: Record<string, boolean>;
    minimumReleaseAge?: number;
    minimumReleaseAgeExclude?: string[];
  };
  agentConfigurationEnabled?: boolean;
  agentConfiguration?: AgentConfigurationOptions;
  deployGithubPagesWorkflowEnabled?: boolean;
  deployGithubPagesWorkflowOptions?: DeployGithubPagesWorkflowOptions;
  devContainers?: DevContainersProps;
  datadog?: {
    softwareCompositionAnalysis?: boolean;
    softwareCompositionAnalysisOptions?: DatadogSoftwareCompositionAnalysisActionProps;
    staticAnalysis?: boolean;
    staticAnalysisOptions?: DatadogStaticAnalysisActionProps;
    secretScanning?: boolean;
    secretScanningOptions?: DatadogSecretScanningActionProps;
    infrastructureAsCodeSecurity?: boolean;
    infrastructureAsCodeSecurityOptions?: DatadogSecretScanningActionProps;
    testOptimization?: boolean;
    testOptimizationOptions?: {
      ddTraceVersion?: string;
    };
  };
};

export class TypescriptApplicationProject extends TypeScriptProject {
  static readonly DEFAULT_UPGRADE_WORKFLOW_LABELS: string[] = ['dependencies'];
  static readonly DEFAULT_VITEST_CONFIG_INCLUDE: string[] = ['**/?(*.)+(spec|test).ts?(x)'];
  static readonly DEFAULT_TS_COMPILER_CONFIG: TypeScriptCompilerOptions = { skipLibCheck: true, noUnusedLocals: false };

  constructor(options: TypescriptApplicationProjectOptions) {
    const typescriptProjectOptions: TypeScriptProjectOptions = {
      defaultReleaseBranch: 'main',
      release: false,
      projenrcTs: true,
      sampleCode: false,
      runner: TypeScriptRunner.tsx({
        typeCheck: true,
      }),
      packageManager: NodePackageManager.PNPM,
      pnpmVersion: pnpmVersion(),
      workflowNodeVersion: nodeVersion(options),
      workflowPackageCache: true,
      pnpmOptions: {
        workspaceYamlOptions: {
          packages: options.pnpmWorkspace?.packages,
          allowBuilds: {
            'esbuild': false,
            'unrs-resolver': false,
            ...options.pnpmWorkspace?.allowBuilds,
          },
          minimumReleaseAge: options.pnpmWorkspace?.minimumReleaseAge ?? 4320, // 3 days in minutes
          minimumReleaseAgeExclude: options.pnpmWorkspace?.minimumReleaseAgeExclude ?? ['@gplassard/projen-extensions'],
        },
      },
      buildWorkflowOptions: {
        workflowTriggers: {
          push: { branches: [options.defaultReleaseBranch ?? 'main'] },
          pullRequest: {},
          workflowDispatch: {},
        },
        ...(options.buildWorkflowOptions ?? {}),
      },
      ...options,
      githubOptions: {
        pullRequestLintOptions: DEFAULT_PULL_REQUEST_LINT_OPTIONS,
        mergify: false,
        projenCredentials: GithubCredentials.fromApp({
          permissions: {
            pullRequests: AppPermission.WRITE,
            contents: AppPermission.WRITE,
            workflows: AppPermission.WRITE,
          },
        }),
        ...(options.githubOptions ?? {}),
      },
      jestOptions: undefined,
      depsUpgradeOptions: {
        target: 'latest',
        ...(options.depsUpgradeOptions ?? {}),
        workflowOptions: {
          labels: TypescriptApplicationProject.DEFAULT_UPGRADE_WORKFLOW_LABELS,
          schedule: UpgradeDependenciesSchedule.expressions([
            `0 0 ${((options.releaseRank ?? 2) - 1) * 2 + 1} * *`,
          ]),
          ...(options.depsUpgradeOptions?.workflowOptions ?? {}),
        },
      },
      devDeps: ['@gplassard/projen-extensions', ...(options.devDeps ?? [])],
      tsconfig: {
        ...(options.tsconfig ?? {}),
        compilerOptions: {
          ...TypescriptApplicationProject.DEFAULT_TS_COMPILER_CONFIG,
          ...(options.tsconfig?.compilerOptions ?? {}),
        },
      },
    };
    super(typescriptProjectOptions);
    this.deps.removeDependency('typescript', DependencyType.BUILD);
    this.deps.addDependency('typescript@^6', DependencyType.BUILD);
    if (this.github) {
      applyGithubActionsOverrides(this.github);
    }
    if (options.agentConfigurationEnabled) {
      new AgentConfiguration(this, options.agentConfiguration ?? {});
    }
    if (options.deployGithubPagesWorkflowEnabled) {
      new DeployGithubPagesWorkflow(this.github!, options.deployGithubPagesWorkflowOptions ?? {});
    }

    this.npmrc.addRegistry('https://npm.pkg.github.com', '@gplassard');
    this.npmrc.addConfig('use-node-version', nodeVersion(options));
    new TextFile(this, '.ncurc.js', {
      lines: [
        'cooldown: packageName => (packageName == \'@gplassard/projen-extensions\' ? 0 : 3)',
      ],
    });
    // we get it through a transitive dependency to @gplassard/projen-extensions, maybe should be a peer dependency instead
    new CustomGitignore(this, options.customGitignore);

    const devContainerOptions = resolveDevContainerOptions(options.devContainers, {
      repository: defaultRepository(options.name),
      node: { nodeVersion: nodeVersion(options) },
    });
    if (devContainerOptions) {
      new DevContainerConfiguration(this, devContainerOptions);
    }

    if (options.datadog?.softwareCompositionAnalysis ?? true) {
      new DatadogSoftwareCompositionAnalysisAction(this.github!, options.datadog?.softwareCompositionAnalysisOptions ?? {
        ddService: options.name,
      });
    }
    if (options.datadog?.staticAnalysis ?? true) {
      new DatadogStaticAnalysisAction(this.github!, options.datadog?.staticAnalysisOptions ?? {});
    }
    if (options.datadog?.secretScanning ?? true) {
      new DatadogSecretScanningAction(this.github!, options.datadog?.secretScanningOptions ?? {});
    }
    if (options.datadog?.infrastructureAsCodeSecurity ?? true) {
      new DatadogInfraAsCodeSecurityAction(this.github!, options.datadog?.infrastructureAsCodeSecurityOptions ?? {});
    }

    this.addDevDeps('eslint');
    this.addDevDeps('@stylistic/eslint-plugin');
    this.addDevDeps('eslint-plugin-unused-imports');
    this.eslint?.addRules({ 'unused-imports/no-unused-imports': 'error' });
    this.eslint?.addPlugins('eslint-plugin-unused-imports');
    this.eslint?.allowDevDeps('**/*.test.ts');
    this.eslint?.allowDevDeps('**/*.test.tsx');
    // Add Vitest configuration and remove Jest
    this.addDevDeps('vitest');
    this.deps.removeDependency('@types/jest');
    this.deps.removeDependency('jest');
    this.deps.removeDependency('ts-jest');
    this.deps.removeDependency('jest-junit');
    this.tryFindObjectFile('package.json')?.addDeletionOverride('jest');
    this.tsconfigDev.addInclude('vitest.config.ts');

    // Modify the test task to use Vitest instead of Jest
    this.tasks.tryFind('test')?.reset();
    this.tasks.tryFind('test')?.exec('vitest run -u', {
      receiveArgs: true,
    });
    const baseLocation = `/home/runner/work/${this.name}/${this.name}/.datadog/lib/node_modules`;
    this.tasks.addTask('test:ci', {
      exec: 'vitest run -u',
      receiveArgs: true,
      env: {
        NODE_OPTIONS: `--import ${baseLocation}/dd-trace/register.js -r ${baseLocation}/dd-trace/ci/init`,
      },
    });
    this.tasks.addTask('build:ci', {
      steps: [
        { spawn: 'default' },
        { spawn: 'pre-compile' },
        { spawn: 'compile' },
        { spawn: 'post-compile' },
        { spawn: 'test:ci' },
        { spawn: 'package' },
      ],
    },
    );

    // Also update test:watch task
    const testWatchTask = this.tasks.tryFind('test:watch');
    if (testWatchTask) {
      testWatchTask.reset();
      testWatchTask.exec('vitest watch');
      // Update the description to mention Vitest instead of Jest
      testWatchTask.description = 'Run vitest in watch mode';
    }

    // Create a simple vitest.config.ts file
    new SampleFile(this, 'vitest.config.ts', {
      contents: `
// eslint-disable-next-line import/no-extraneous-dependencies
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['${TypescriptApplicationProject.DEFAULT_VITEST_CONFIG_INCLUDE.join('\', \'')}'],
  },
});
`,
    });
    this.addTask('test:compile', {
      exec: 'tsc --noEmit --project projenrc/tsconfig.json',
    });

    const enableDatadogTestOptimization = options.datadog?.testOptimization ?? true;
    if (enableDatadogTestOptimization) {
      this.addGitIgnore('install_test_visibility.sh');
    }
    const stepOffset = enableDatadogTestOptimization ? 1 : 0;

    const buildPatches = [
      JsonPatch.add('/jobs/build/permissions/packages', 'read'),
      JsonPatch.replace('/jobs/build/steps/2', WorkflowActionsX.setupNode(options)),
      JsonPatch.add('/jobs/build/steps/3/env', { NODE_AUTH_TOKEN: '${{ secrets.GITHUB_TOKEN }}' }),
      JsonPatch.add('/jobs/build/steps/4', { name: 'run projen', run: 'pnpm run projen' }),
      ...(enableDatadogTestOptimization
        ? [
          // Datadog Test Optimization configuration before test/build step
          JsonPatch.add('/jobs/build/steps/5', {
            name: 'Configure Datadog Test Optimization',
            uses: githubAction('datadog/test-visibility-github-action'),
            with: { 'languages': 'js', 'api_key': '${{secrets.DD_API_KEY}}', 'site': 'datadoghq.eu', 'js-tracer-version': ddTraceVersion(options.datadog?.testOptimizationOptions ?? {}) },
          }),
        ]
        : []),
      JsonPatch.replace(`/jobs/build/steps/${5 + stepOffset}`, { name: 'build', run: 'pnpm exec projen build:ci' }),
      JsonPatch.add(`/jobs/build/steps/${6 + stepOffset}`, { name: 'build-tests', run: 'pnpm run test:compile' }),
      JsonPatch.add(`/jobs/build/steps/${7 + stepOffset}`, { name: 'lint', run: 'npx projen eslint' }),
    ];

    this.tryFindObjectFile('.github/workflows/build.yml')?.patch(
      ...buildPatches,
    );

    const releasePatches = [
      JsonPatch.add('/jobs/release/permissions/packages', 'read'),
      JsonPatch.replace('/jobs/release/steps/3', WorkflowActionsX.setupNode(options)),
      JsonPatch.add('/jobs/release/steps/4/env', { NODE_AUTH_TOKEN: '${{ secrets.GITHUB_TOKEN }}' }),
      ...(enableDatadogTestOptimization
        ? [
          // Datadog Test Optimization configuration before release (which triggers tests/build)
          JsonPatch.add('/jobs/release/steps/5', {
            name: 'Configure Datadog Test Optimization',
            uses: githubAction('datadog/test-visibility-github-action'),
            with: { 'languages': 'js', 'api_key': '${{secrets.DD_API_KEY}}', 'site': 'datadoghq.eu', 'js-tracer-version': ddTraceVersion(options.datadog?.testOptimizationOptions ?? {}) },
          }),
        ]
        : []),
      JsonPatch.add(`/jobs/release/steps/${5 + stepOffset}`, { name: 'build', run: 'pnpm exec projen build:ci' }),
      JsonPatch.add('/jobs/release_github/steps/0/with/node-version', nodeVersion(options)),
    ];

    this.tryFindObjectFile('.github/workflows/release.yml')?.patch(
      ...releasePatches,
    );

    const upgradeFile = typescriptProjectOptions.release !== false ? '.github/workflows/upgrade-main.yml' : '.github/workflows/upgrade.yml';
    this.tryFindObjectFile(upgradeFile)?.patch(
      JsonPatch.add('/jobs/upgrade/permissions/packages', 'read'),
      JsonPatch.replace('/jobs/upgrade/steps/2', WorkflowActionsX.setupNode(options)),
      JsonPatch.add('/jobs/upgrade/steps/3/env', { NODE_AUTH_TOKEN: '${{ secrets.GITHUB_TOKEN }}' }),
      JsonPatch.add('/jobs/upgrade/steps/4/env', { NODE_AUTH_TOKEN: '${{ secrets.GITHUB_TOKEN }}' }),
      JsonPatch.add('/jobs/upgrade/steps/5', WorkflowActionsX.pnpmUpdate({ noSave: true })),
      JsonPatch.add('/jobs/pr/permissions/pull-requests', 'write'),
      JsonPatch.add('/jobs/pr/permissions/contents', 'write'),
      JsonPatch.add('/jobs/pr/steps/0/with/token', '${{ secrets.GITHUB_TOKEN }}'),
    );

    // projen pins npm-check-updates@20 in the upgrade task. ncu v20 auto-applies pnpm's
    // minimumReleaseAge as a cooldown but does not fall back to an older mature version
    // when latest is inside the window (npm-check-updates#1556), so it proposes nothing
    // and projen is never upgraded. v22+ falls back to the greatest version outside the
    // cooldown window, so just bump the pin. (execArgs[2] is the ncu spec for pnpm dlx.)
    if (this.package.packageManager === NodePackageManager.PNPM) {
      this.tryFindObjectFile('.projen/tasks.json')?.patch(
        JsonPatch.replace('/tasks/upgrade/steps/0/execArgs/2', 'npm-check-updates@23'),
      );
    }

    this.tryFindObjectFile('package.json')?.addOverride('volta.node', nodeVersion(options));
    this.tryFindObjectFile('package.json')?.addOverride('volta.pnpm', pnpmVersion());
  }
}
