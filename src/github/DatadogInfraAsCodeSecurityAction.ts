import { Component } from 'projen';
import { GitHub } from 'projen/lib/github';
import { createDatadogScannerWorkflow } from './datadogWorkflow';

export interface DatadogInfraAsCodeSecurityActionProps {
  ddSite?: string;
}

export class DatadogInfraAsCodeSecurityAction extends Component {
  constructor(scope: GitHub, props: DatadogInfraAsCodeSecurityActionProps) {
    super(scope);

    createDatadogScannerWorkflow(scope, {
      workflowName: 'Datadog-Infra-As-Code-Security',
      jobId: 'infra-as-code-code-security',
      stepName: 'Check imported libraries are secure and compliant',
      action: 'DataDog/datadog-iac-scanner-github-action',
      with: {
        dd_app_key: '${{ secrets.DD_APP_KEY }}',
        dd_api_key: '${{ secrets.DD_API_KEY }}',
        dd_site: props.ddSite ?? 'datadoghq.eu',
      },
    });
  }
}
