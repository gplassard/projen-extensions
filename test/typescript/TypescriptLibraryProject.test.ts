import { Testing } from 'projen';
import { describe, it, expect } from 'vitest';
import { TypescriptLibraryProject } from '../../src';

describe('TypescriptLibraryProject with default settings', () => {
  it('synthesizes', () => {
    const project = new TypescriptLibraryProject({
      name: 'test-project',
      packageName: 'test-project-package-name',
    });
    const output = Testing.synth(project);
    const releaseWorkflow = output['.github/workflows/release.yml'];
    expect(releaseWorkflow).toContain('Publish to npm');
    expect(releaseWorkflow).toContain('path: build-artifact');
    expect(releaseWorkflow).toContain('merge-multiple: true');
    expect(releaseWorkflow).toContain('cd build-artifact && setfacl --restore=permissions-backup.acl');
    const upgradeWorkflow = output['.github/workflows/upgrade-main.yml'];
    expect(upgradeWorkflow).toContain('NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}');
    expect(upgradeWorkflow).toContain('permission-pull-requests: write');
    expect(upgradeWorkflow).toContain('permission-contents: write');
    expect(upgradeWorkflow).not.toMatch(/^\s*token:\s*\$\{\{\s*secrets\.GITHUB_TOKEN\s*\}\}\s*$/m);
    expect(upgradeWorkflow).toContain('token: ${{ steps.generate_token.outputs.token }}');
    expect(output).toMatchSnapshot();
  });
});
