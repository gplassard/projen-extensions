import { Component } from 'projen';
import { GitHub } from 'projen/lib/github';
import { createDatadogScannerWorkflow } from './datadogWorkflow';

export interface DatadogSecretScanningActionProps {
  ddSite?: string;
}

export class DatadogSecretScanningAction extends Component {
  constructor(scope: GitHub, props: DatadogSecretScanningActionProps) {
    super(scope);

    createDatadogScannerWorkflow(scope, {
      workflowName: 'Datadog-Secret-Scanning',
      jobId: 'secret-scanning',
      stepName: 'Check code meets quality and security standards',
      action: 'DataDog/datadog-static-analyzer-github-action',
      with: {
        dd_app_key: '${{ secrets.DD_APP_KEY }}',
        dd_api_key: '${{ secrets.DD_API_KEY }}',
        dd_site: props.ddSite ?? 'datadoghq.eu',
        secrets_enabled: true,
        static_analysis_enabled: false,
        cpu_count: 2,
      },
    });
  }
}
