import { Component } from 'projen';
import { GitHub } from 'projen/lib/github';
import { createDatadogScannerWorkflow } from './datadogWorkflow';

export interface DatadogSoftwareCompositionAnalysisActionProps {
  ddSite?: string;
  ddService: string;
}

export class DatadogSoftwareCompositionAnalysisAction extends Component {
  constructor(scope: GitHub, props: DatadogSoftwareCompositionAnalysisActionProps) {
    super(scope);

    createDatadogScannerWorkflow(scope, {
      workflowName: 'Datadog-Software-Composition-Analysis',
      jobId: 'software-composition-analysis',
      stepName: 'Check imported libraries are secure and compliant',
      action: 'DataDog/datadog-sca-github-action',
      with: {
        dd_app_key: '${{ secrets.DD_APP_KEY }}',
        dd_api_key: '${{ secrets.DD_API_KEY }}',
        dd_site: props.ddSite ?? 'datadoghq.eu',
        dd_service: props.ddService,
      },
    });
  }
}
