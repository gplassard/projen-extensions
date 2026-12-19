import { Project, Testing } from 'projen';
import { GitHub } from 'projen/lib/github';
import { describe, it, expect } from 'vitest';
import { GhcrPublishWorkflow, githubAction } from '../../src';

describe('GhcrPublishWorkflow', () => {
  it('synthesizes a GHCR publish workflow with version-derived tags', () => {
    const project = new Project({ name: 'test-project' });
    const github = new GitHub(project, { pullRequestLint: false });
    new GhcrPublishWorkflow(github, {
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

    const workflow = output['.github/workflows/ghcr-publish.yml'];
    expect(workflow).toBeDefined();
    expect(workflow).toContain('registry: ghcr.io');
    expect(workflow).toContain('ghcr.io/${{ github.repository }}/plakar:latest');
    expect(workflow).toContain('${{ steps.major.outputs.MAJOR }}');
    expect(workflow).toContain('${{ steps.minor.outputs.MINOR }}');
    expect(workflow).toContain('${{ steps.prepare.outputs.plakar_tag }}-${{ steps.sha.outputs.SHORT_SHA }}');
    expect(workflow).toContain('docker/build-push-action');
    expect(workflow).toContain('push: true');
    expect(workflow).toContain('K8S_VERSION=');
    // PR build job builds without pushing
    expect(workflow).toContain('push: false');
    expect(workflow).toContain('pull_request: {}');
  });

  it('defaults to a latest tag without version derivation', () => {
    const project = new Project({ name: 'my-image' });
    const github = new GitHub(project, { pullRequestLint: false });
    new GhcrPublishWorkflow(github, {
      platforms: 'linux/amd64,linux/arm64',
    });

    const output = Testing.synth(project);
    const workflow = output['.github/workflows/ghcr-publish.yml'];
    expect(workflow).toBeDefined();
    expect(workflow).toContain('ghcr.io/${{ github.repository }}/my-image:latest');
    expect(workflow).not.toContain('steps.major.outputs');
    expect(workflow).toContain('docker/setup-qemu-action');
    expect(workflow).toContain('docker/setup-buildx-action');
    expect(workflow).toContain('platforms: linux/amd64,linux/arm64');
    expect(workflow).not.toContain('pull_request');
  });

  it('supports custom image refs, build cache and post steps', () => {
    const project = new Project({ name: 'test-project' });
    const github = new GitHub(project, { pullRequestLint: false });
    new GhcrPublishWorkflow(github, {
      workflowName: 'ghcr-publish',
      workflowDispatch: false,
      imageRef: 'ghcr.io/${{ github.repository_owner }}/test-project',
      tags: 'ghcr.io/${{ github.repository_owner }}/test-project:latest\nghcr.io/${{ github.repository_owner }}/test-project:${{ github.sha }}',
      dockerfile: 'backend/Dockerfile',
      platforms: 'linux/amd64,linux/arm64',
      cacheFrom: 'type=gha',
      cacheTo: 'type=gha,mode=max',
      postSteps: [
        {
          name: 'Delete old package versions',
          uses: githubAction('actions/delete-package-versions'),
          with: {
            'package-names': 'test-project',
            'min-versions-to-keep': '4',
          },
        },
      ],
    });

    const output = Testing.synth(project);
    const workflow = output['.github/workflows/ghcr-publish.yml'];
    expect(workflow).toBeDefined();
    expect(workflow).toContain('ghcr.io/${{ github.repository_owner }}/test-project:latest');
    expect(workflow).toContain('cache-from: type=gha');
    expect(workflow).toContain('cache-to: type=gha,mode=max');
    expect(workflow).toContain('file: backend/Dockerfile');
    expect(workflow).toContain('Delete old package versions');
    expect(workflow).toContain(githubAction('actions/delete-package-versions'));
  });
});
