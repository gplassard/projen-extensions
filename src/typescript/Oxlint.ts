import { Component, JsonFile, Task } from 'projen';
import { NodeProject } from 'projen/lib/javascript';

export type OxlintRuleSeverity = 'off' | 'warn' | 'error' | 'allow' | 'deny';
export type OxlintRuleConfig = OxlintRuleSeverity | [OxlintRuleSeverity, ...unknown[]];

export interface OxlintOverride {
  readonly files: string[];
  readonly plugins?: string[];
  readonly rules?: Record<string, OxlintRuleConfig>;
  readonly env?: Record<string, boolean>;
  readonly globals?: Record<string, 'readonly' | 'writable' | 'off'>;
}

export interface OxlintOptions {
  /**
   * Version of oxlint to install.
   * @default undefined (latest)
   */
  readonly version?: string;
  /**
   * Plugins to enable in oxlint.
   * @default ['typescript', 'import', 'unicorn', 'oxc']
   */
  readonly plugins?: string[];
  /**
   * Rule category severities.
   * @default { correctness: 'error' }
   */
  readonly categories?: Record<string, OxlintRuleSeverity>;
  /**
   * Rules to configure. Merged with default rules.
   */
  readonly rules?: Record<string, OxlintRuleConfig>;
  /**
   * Glob patterns to ignore. Merged with default ignore patterns.
   */
  readonly ignorePatterns?: string[];
  /**
   * Environment globals.
   * @default { node: true }
   */
  readonly env?: Record<string, boolean>;
  /**
   * File-specific overrides.
   */
  readonly overrides?: OxlintOverride[];
  /**
   * Whether to pass `--fix` to oxlint.
   * @default true
   */
  readonly fix?: boolean;
  /**
   * Whether to pass `--fix-suggestions` to oxlint.
   * @default true (follows `fix` when omitted)
   */
  readonly fixSuggestions?: boolean;
  /**
   * Additional CLI arguments passed to oxlint.
   */
  readonly extraArgs?: string[];
}

export class Oxlint extends Component {
  static readonly DEFAULT_PLUGINS: string[] = ['typescript', 'import', 'unicorn', 'oxc'];
  static readonly DEFAULT_IGNORE_PATTERNS: string[] = [
    'node_modules/**',
    'lib/**',
    'dist/**',
    'coverage/**',
    '*.js',
    '*.d.ts',
    '*.generated.ts',
  ];

  readonly file: JsonFile;
  readonly task: Task;
  readonly categories: Record<string, OxlintRuleSeverity>;
  readonly env: Record<string, boolean>;
  readonly rules: Record<string, OxlintRuleConfig>;
  readonly ignorePatterns: string[];
  readonly overrides: OxlintOverride[];
  private readonly _plugins: Set<string>;

  constructor(project: NodeProject, options: OxlintOptions = {}) {
    super(project);

    project.addDevDeps(options.version ? `oxlint@${options.version}` : 'oxlint');
    project.npmignore?.exclude('/.oxlintrc.json');

    this._plugins = new Set(options.plugins ?? Oxlint.DEFAULT_PLUGINS);
    this.categories = {
      correctness: 'error',
      ...options.categories,
    };
    this.env = {
      node: true,
      ...options.env,
    };
    this.rules = {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'import/no-duplicates': 'error',
      'typescript/no-require-imports': 'error',
      ...options.rules,
    };
    this.ignorePatterns = [
      ...new Set([
        ...Oxlint.DEFAULT_IGNORE_PATTERNS,
        ...(options.ignorePatterns ?? []),
      ]),
    ];
    this.overrides = [...(options.overrides ?? [])];

    this.file = new JsonFile(this, '.oxlintrc.json', {
      allowComments: true,
      obj: {
        $schema: './node_modules/oxlint/configuration_schema.json',
        plugins: () => Array.from(this._plugins),
        categories: () => this.categories,
        env: () => this.env,
        rules: () => this.rules,
        ignorePatterns: () => this.ignorePatterns,
        overrides: () => (this.overrides.length > 0 ? this.overrides : undefined),
      },
    });

    const args = ['oxlint'];
    const fix = options.fix ?? true;
    const fixSuggestions = options.fixSuggestions ?? fix;
    if (fix) {
      args.push('--fix');
    }
    if (fixSuggestions) {
      args.push('--fix-suggestions');
    }
    if (options.extraArgs) {
      args.push(...options.extraArgs);
    }

    this.task = project.addTask('oxlint', {
      description: 'Runs oxlint against the codebase',
      exec: args.join(' '),
      receiveArgs: true,
    });
  }

  addPlugins(...plugins: string[]) {
    for (const plugin of plugins) {
      this._plugins.add(plugin);
    }
  }

  addRules(rules: Record<string, OxlintRuleConfig>) {
    Object.assign(this.rules, rules);
  }

  addIgnorePattern(pattern: string) {
    if (!this.ignorePatterns.includes(pattern)) {
      this.ignorePatterns.push(pattern);
    }
  }

  addOverride(override: OxlintOverride) {
    this.overrides.push(override);
  }
}
