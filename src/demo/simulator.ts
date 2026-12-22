import type { ApprovalEngine } from '../server/engine.js';
import type { ApprovalRequest, CreateApprovalInput } from '../server/types.js';

export const DEMO_MIN_INTERVAL_MS = 6_000;
export const DEMO_MAX_INTERVAL_MS = 12_000;

export interface DemoScenarioTemplate extends Omit<CreateApprovalInput, 'source'> {
  source: 'DEMO';
}

const DEMO_SCENARIOS: ReadonlyArray<() => CreateApprovalInput> = [
  () => ({
    agent: 'Claude Code',
    source: 'DEMO',
    action: 'git.push',
    target: 'origin/main',
    summary: 'Force-push rebased release commits to protected branch origin/main',
    risk_level: 'CRITICAL',
    payload: {
      command: 'git push --force-with-lease origin main',
      branch: 'main',
      commits_overwritten: 3,
      diff_summary: '4 files changed, +182 / -94 lines',
    },
    timeout_sec: 180,
  }),
  () => ({
    agent: 'Mail Agent',
    source: 'DEMO',
    action: 'email.send',
    target: 'investors@list.acme.dev (42 recipients)',
    summary: 'Send Q4 investor update email with attached board deck PDF',
    risk_level: 'MEDIUM',
    payload: {
      to_count: 42,
      list: 'investors@list.acme.dev',
      subject: 'StampBox Q4 Update — Launch & Metrics',
      attachments: ['stampbox-q4-update.pdf'],
      preview: 'Hi everyone, excited to share our Q4 milestones and 2027 roadmap...',
    },
    timeout_sec: 180,
  }),
  () => ({
    agent: 'Stripe Agent',
    source: 'DEMO',
    action: 'stripe.refund',
    target: 'ch_3Qx8LpK2m9aBcDeF',
    summary: 'Issue $240.00 refund to enterprise customer for duplicate charge',
    risk_level: 'CRITICAL',
    payload: {
      charge_id: 'ch_3Qx8LpK2m9aBcDeF',
      amount_cents: 24000,
      currency: 'usd',
      customer_email: 'billing@northwind.example',
      reason: 'duplicate',
    },
    timeout_sec: 180,
  }),
  () => ({
    agent: 'Deploy Agent',
    source: 'DEMO',
    action: 'db.migrate',
    target: 'prod-postgres-primary',
    summary: 'Run destructive schema migration dropping legacy_tax_code column',
    risk_level: 'CRITICAL',
    payload: {
      database: 'prod-postgres-primary',
      migration: '20261222_drop_legacy_tax_code.sql',
      sql: 'ALTER TABLE invoices DROP COLUMN legacy_tax_code;',
      estimated_rows: 1_240_512,
      reversible: false,
    },
    timeout_sec: 180,
  }),
  () => ({
    agent: 'Repo Agent',
    source: 'DEMO',
    action: 'git.branch_delete',
    target: 'origin/release/v2',
    summary: 'Delete remote release branch release/v2 after v2.4.0 tag cut',
    risk_level: 'MEDIUM',
    payload: {
      command: 'git push origin --delete release/v2',
      branch: 'release/v2',
      last_commit: '9f4a2c1',
      tag_exists: 'v2.4.0',
    },
    timeout_sec: 180,
  }),
];

export interface DemoSimulatorOptions {
  engine: ApprovalEngine;
  minIntervalMs?: number;
  maxIntervalMs?: number;
  /** Emit one request immediately on start() (default: true). */
  emitImmediately?: boolean;
  /** Optional deterministic RNG returning [0, 1). */
  random?: () => number;
}

export class DemoSimulator {
  private readonly engine: ApprovalEngine;
  private readonly minIntervalMs: number;
  private readonly maxIntervalMs: number;
  private readonly emitImmediately: boolean;
  private readonly random: () => number;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private cursor = 0;

  constructor(options: DemoSimulatorOptions) {
    this.engine = options.engine;
    this.minIntervalMs = options.minIntervalMs ?? DEMO_MIN_INTERVAL_MS;
    this.maxIntervalMs = options.maxIntervalMs ?? DEMO_MAX_INTERVAL_MS;
    this.emitImmediately = options.emitImmediately ?? true;
    this.random = options.random ?? Math.random;

    if (this.minIntervalMs < 0 || this.maxIntervalMs < this.minIntervalMs) {
      throw new Error('Invalid DemoSimulator interval range');
    }
  }

  public isRunning(): boolean {
    return this.running;
  }

  public start(): { running: boolean; emitted: ApprovalRequest | null } {
    if (this.running) {
      return { running: true, emitted: null };
    }
    this.running = true;
    let emitted: ApprovalRequest | null = null;
    if (this.emitImmediately) {
      emitted = this.emitNext();
    }
    this.scheduleNext();
    return { running: true, emitted };
  }

  public stop(): { running: boolean } {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    return { running: false };
  }

  public emitNext(): ApprovalRequest {
    const factory = DEMO_SCENARIOS[this.cursor % DEMO_SCENARIOS.length]!;
    this.cursor = (this.cursor + 1) % DEMO_SCENARIOS.length;
    const { request } = this.engine.createRequest(factory());
    return request;
  }

  private scheduleNext(): void {
    if (!this.running) {
      return;
    }
    const span = this.maxIntervalMs - this.minIntervalMs;
    const delayMs = this.minIntervalMs + Math.round(this.random() * span);
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.running) {
        return;
      }
      try {
        this.emitNext();
      } catch {
        // Keep demo stream alive if engine closes concurrently.
        this.stop();
        return;
      }
      this.scheduleNext();
    }, delayMs);
    this.timer.unref?.();
  }
}

export const DEMO_SCENARIO_COUNT = DEMO_SCENARIOS.length;
