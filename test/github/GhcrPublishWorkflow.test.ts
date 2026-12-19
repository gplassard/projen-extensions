import { Project, Testing } from 'projen';
import { GitHub } from 'projen/lib/github';
import { describe, it, expect } from 'vitest';
import { GhcrPublishWorkflow, githubAction } from '../../src';

describe('GhcrPublishWorkflow', () => {
  it('synthesizes a GHCR publish workflow with version-derived tags', () => {
    const project = new Project({ name: 'test-project' });
    const github = new GitHub(project, { pullRequestLint: false });
    new GhcrPublishWorkflow(github, {
      workflowName: 'publish-plakar',
      imageName: 'plakar',
      versionOutput: { stepId: 'prepare', outputName: 'plakar_tag' },
      buildArgs: 'K8S_VERSION=${{ steps.prepare.outputs.k8s_semver }}\nRCLONE_VERSION=${{ steps.prepare.outputs.rclone_semver }}',
      prepareSteps: [
        { name: 'Prepare build sources', id: 'prepare', uses: './.github/actions/prepare-build' },
      ],
      pullRequestBuild: true,
    });

    const output = Testing.synth(project);
    expect(output).toMatchSnapshot();

    const workflow = output['.github/workflows/publish-plakar.yml'];
    expect(workflow).toBeDefined();
    expect(workflow).toContain('ghcr.io/${{ github.repository_owner }}/plakar:latest');
    expect(workflow).toContain('${{ steps.major.outputs.MAJOR }}');
    expect(workflow).toContain('${{ steps.minor.outputs.MINOR }}');
    expect(workflow).toContain('${{ steps.prepare.outputs.plakar_tag }}-${{ steps.sha.outputs.SHORT_SHA }}');
    expect(workflow).toContain('docker/build-push-action');
    expect(workflow).toContain('push: true');
    expect(workflow).toContain('K8S_VERSION=');
    expect(workflow).toContain('cache-from: type=gha');
    // PR build job builds without pushing
    expect(workflow).toContain('push: false');
    expect(workflow).toContain('pull_request: {}');
  });

  it('defaults to latest and sha tags in the owner namespace', () => {
    const project = new Project({ name: 'my-image' });
    const github = new GitHub(project, { pullRequestLint: false });
    new GhcrPublishWorkflow(github, {
      platforms: 'linux/amd64,linux/arm64',
    });

    const output = Testing.synth(project);
    const workflow = output['.github/workflows/ghcr-publish.yml'];
    expect(workflow).toBeDefined();
    expect(workflow).toContain('ghcr.io/${{ github.repository_owner }}/my-image:latest');
    expect(workflow).toContain('ghcr.io/${{ github.repository_owner }}/my-image:${{ github.sha }}');
    expect(workflow).not.toContain('steps.major.outputs');
    expect(workflow).toContain('docker/setup-qemu-action');
    expect(workflow).toContain('docker/setup-buildx-action');
    expect(workflow).toContain('platforms: linux/amd64,linux/arm64');
    expect(workflow).toContain('cache-to: type=gha,mode=max');
    expect(workflow).not.toContain('pull_request');
    expect(workflow).not.toContain('delete-package-versions');
  });

  it('builds with pnpm, stamps git metadata and prunes old versions', () => {
    const project = new Project({ name: 'vaultfolio' });
    const github = new GitHub(project, { pullRequestLint: false });
    new GhcrPublishWorkflow(github, {
      workflowName: 'ghcr-publish',
      workflowDispatch: false,
      dockerfile: 'backend/Dockerfile',
      platforms: 'linux/amd64,linux/arm64',
      buildCommand: 'pnpm --filter vaultfolio-frontend build',
      gitBuildArgs: true,
      pruneVersions: 4,
    });

    const output = Testing.synth(project);
    const workflow = output['.github/workflows/ghcr-publish.yml'];
    expect(workflow).toBeDefined();
    expect(workflow).toContain('pnpm i --frozen-lockfile');
    expect(workflow).toContain('pnpm --filter vaultfolio-frontend build');
    expect(workflow).toContain('Get current time');
    expect(workflow).toContain('GIT_SHA=${{ github.sha }}');
    expect(workflow).toContain('BUILD_DATE=${{ steps.current_time.outputs.result }}');
    expect(workflow).toContain('file: backend/Dockerfile');
    expect(workflow).toContain(githubAction('actions/delete-package-versions'));
    expect(workflow).toContain('min-versions-to-keep: 4');
    expect(workflow).not.toContain('workflow_dispatch');
  });
});
