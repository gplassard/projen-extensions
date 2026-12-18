import { Project, ProjectOptions, YamlFile } from 'projen';
import { GitHub, PullRequestLintOptions } from 'projen/lib/github';
import { AgentConfiguration, AgentConfigurationOptions } from '../agents';
import { DevContainerConfiguration, defaultRepository, DevContainersProps, resolveDevContainerOptions } from '../devcontainer';
import { CustomGitignore, CustomGitignoreProps } from '../git';
import {
  DatadogSoftwareCompositionAnalysisAction,
  DatadogSoftwareCompositionAnalysisActionProps,
  DatadogStaticAnalysisAction,
  DatadogStaticAnalysisActionProps,
  DEFAULT_PULL_REQUEST_LINT_OPTIONS,
  NodeJSDependenciesUpgradeAction,
  NodeJSDependenciesUpgradeActionProps,
  ProjenSynthAction,
  ProjenSynthActionProps,
  applyGithubActionsOverrides,
} from '../github';
import { DatadogInfraAsCodeSecurityAction } from '../github/DatadogInfraAsCodeSecurityAction';
import { DatadogSecretScanningAction, DatadogSecretScanningActionProps } from '../github/DatadogSecretScanningAction';

export interface BaseProjectProps extends ProjectOptions {
  readonly agentConfigurationEnabled?: boolean;
  readonly agentConfiguration?: AgentConfigurationOptions;
  readonly customGitignore?: CustomGitignoreProps;
  readonly devContainers?: DevContainersProps;
  readonly pullRequestLintOptions?: PullRequestLintOptions;
  readonly pullRequestLint?: boolean;
  readonly nodeJSDependenciesUpgrade?: boolean;
  readonly nodeJSDependenciesUpgradeOptions?: NodeJSDependenciesUpgradeActionProps;
  readonly projenSynth?: boolean;
  readonly projenSynthOptions?: ProjenSynthActionProps;
  readonly pnpmWorkspace?: {
    packages?: string[];
    allowBuilds?: Record<string, boolean>;
    minimumReleaseAge?: number;
    minimumReleaseAgeExclude?: string[];
  };
  readonly datadog?: {
    readonly softwareCompositionAnalysis?: boolean;
    readonly softwareCompositionAnalysisOptions?: DatadogSoftwareCompositionAnalysisActionProps;
    readonly staticAnalysis?: boolean;
    readonly staticAnalysisOptions?: DatadogStaticAnalysisActionProps;
    readonly secretScanning?: boolean;
    readonly secretScanningOptions?: DatadogSecretScanningActionProps;
    readonly infrastructureAsCodeSecurity?: boolean;
    readonly infrastructureAsCodeSecurityOptions?: DatadogSecretScanningActionProps;
  };
}

export class BaseProject extends Project {
  constructor(props: BaseProjectProps) {
    super(props);

    if (props.agentConfigurationEnabled) {
      new AgentConfiguration(this, props.agentConfiguration ?? {});
    }

    new CustomGitignore(this, props.customGitignore);
    const devContainerOptions = resolveDevContainerOptions(props.devContainers, { repository: defaultRepository(props.name) });
    if (devContainerOptions) {
      new DevContainerConfiguration(this, devContainerOptions);
    }
    new YamlFile(Project.of(this).root, 'pnpm-workspace.yaml', {
      obj: {
        packages: props.pnpmWorkspace?.packages,
        allowBuilds: {
          ...props.pnpmWorkspace?.allowBuilds,
        },
        minimumReleaseAge: props.pnpmWorkspace?.minimumReleaseAge ?? 4320, // 3 days in minutes
        minimumReleaseAgeExclude: props.pnpmWorkspace?.minimumReleaseAgeExclude ?? ['@gplassard/projen-extensions'],
      },
    });

    const github = GitHub.of(this) ?? new GitHub(this, {
      mergify: false,
      pullRequestLint: props.pullRequestLint ?? true,
      pullRequestLintOptions: props.pullRequestLintOptions ?? DEFAULT_PULL_REQUEST_LINT_OPTIONS,
    });
    applyGithubActionsOverrides(github);

    if (props.nodeJSDependenciesUpgrade ?? true) {
      new NodeJSDependenciesUpgradeAction(github, props.nodeJSDependenciesUpgradeOptions ?? {});
    }

    if (props.projenSynth ?? true) {
      new ProjenSynthAction(github, props.projenSynthOptions ?? {});
    }

    if (props.datadog?.softwareCompositionAnalysis ?? true) {
      new DatadogSoftwareCompositionAnalysisAction(github, props.datadog?.softwareCompositionAnalysisOptions ?? {
        ddService: this.name,
      });
    }
    if (props.datadog?.staticAnalysis ?? true) {
      new DatadogStaticAnalysisAction(github, props.datadog?.staticAnalysisOptions ?? {});
    }
    if (props.datadog?.secretScanning ?? true) {
      new DatadogSecretScanningAction(github, props.datadog?.secretScanningOptions ?? {});
    }
    if (props.datadog?.infrastructureAsCodeSecurity ?? true) {
      new DatadogInfraAsCodeSecurityAction(github, props.datadog?.infrastructureAsCodeSecurityOptions ?? {});
    }

    this.removeTask('eject');
    this.removeTask('build');
    this.removeTask('default');
    this.addTask('default', {
      description: 'Synthesize project files',
      steps: [
        {
          exec: 'node .projenrc.js',
        },
      ],
    });
  }
}

