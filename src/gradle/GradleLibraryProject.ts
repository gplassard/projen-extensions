import { GitHub } from 'projen/lib/github';
import { GradleBuildAction, GradleBuildActionProps } from './GradleBuildAction';
import { GradleReleaseAction, GradleReleaseActionProps } from './GradleReleaseAction';
import { devContainerFeature, mergeDevContainers } from '../devcontainer';
import { BaseProject, BaseProjectProps } from '../project';

export interface GradleLibraryProjectOptions extends BaseProjectProps {
  gradleBuildAction?: boolean;
  gradleBuildActionOptions?: GradleBuildActionProps;
  gradleReleaseActionOptions?: GradleReleaseActionProps;
}

export class GradleLibraryProject extends BaseProject {
  public readonly github: GitHub;
  constructor(options: GradleLibraryProjectOptions) {
    super({
      ...options,
      customGitignore: {
        ...options.customGitignore,
        additionalGitignore: [
          '.gradle',
          'build',
          ...(options.customGitignore?.additionalGitignore ?? []),
        ],
      },
      devContainers: mergeDevContainers(options.devContainers, {
        features: { [devContainerFeature('ghcr.io/devcontainers/features/java')]: { installGradle: true } },
      }),
    });

    this.github = GitHub.of(this)!;

    if (options.gradleReleaseActionOptions) {
      new GradleReleaseAction(this.github, options.gradleReleaseActionOptions);
    }
    if (options.gradleBuildAction ?? true) {
      new GradleBuildAction(this, options.gradleBuildActionOptions ?? {});
    }
  }
}
