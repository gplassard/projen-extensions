import { JsonPatch } from 'projen';
import { GitHub, GithubWorkflow } from 'projen/lib/github';
import { JobPermission } from 'projen/lib/github/workflows-model';
import { GithubActionName, githubAction } from './utils';
import { WorkflowActionsX } from './WorkflowActionsX';

export interface DatadogScannerWorkflowOptions {
  /**
   * Name of the workflow (used as file name and workflow name).
   */
  readonly workflowName: string;

  /**
   * Id of the single job in the workflow.
   */
  readonly jobId: string;

  /**
   * Display name of the scanner step.
   */
  readonly stepName: string;

  /**
   * The Datadog scanner action to run (from the pinned registry).
   */
  readonly action: GithubActionName;

  /**
   * Inputs of the scanner action (`with:` block).
   */
  readonly with: Record<string, unknown>;
}

/**
 * Shared skeleton of the Datadog scanner workflows: a push-triggered workflow
 * with a single job that checks out the repo and runs the scanner action.
 */
export function createDatadogScannerWorkflow(scope: GitHub, options: DatadogScannerWorkflowOptions): GithubWorkflow {
  const workflow = new GithubWorkflow(scope, options.workflowName);
  workflow.on({
    push: {},
  });
  workflow.addJob(options.jobId, {
    runsOn: ['ubuntu-latest'],
    permissions: {
      contents: JobPermission.READ,
    },
    steps: [
      WorkflowActionsX.checkout({}),
      {
        name: options.stepName,
        uses: githubAction(options.action),
        with: options.with,
      },
    ],
  });
  workflow.file?.patch(
    JsonPatch.add('/permissions', {}),
  );
  return workflow;
}
