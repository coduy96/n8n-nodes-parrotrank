import crypto from 'node:crypto';
import type { ParrotRankApiCredentials } from '../../credentials/ParrotRankApi.credentials.js';
import type {
  IDataObject,
  IExecuteFunctions,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
} from '../../types.js';

export const PARROTRANK_OPERATIONS = [
  'audit_site_aeo',
  'check_page_speed',
  'serp_rank_check',
  'ai_citation_check',
  'keyword_intel',
  'competitor_gap',
  'domain_profile',
  'extract_competitor_page',
  'track_site_state',
  'check_job',
] as const;

export type ParrotRankOperation = (typeof PARROTRANK_OPERATIONS)[number];

const ALLOWED_OPERATIONS: ReadonlySet<string> = new Set(PARROTRANK_OPERATIONS);
const MIN_POLL_INTERVAL_MS = 500;
const MAX_POLL_INTERVAL_MS = 60_000;
const MIN_POLL_TIMEOUT_MS = 1_000;
const MAX_POLL_TIMEOUT_MS = 300_000;

export function assertValidOperation(rawOperation: string): ParrotRankOperation {
  if (!ALLOWED_OPERATIONS.has(rawOperation)) {
    throw new Error(`Unsupported ParrotRank operation: ${rawOperation}`);
  }
  return rawOperation as ParrotRankOperation;
}

export function validateParrotRankBaseUrl(rawBaseUrl: string): string {
  const trimmed = String(rawBaseUrl ?? '').trim();
  if (!trimmed) {
    throw new Error('ParrotRank baseUrl credential is required.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid ParrotRank baseUrl: ${rawBaseUrl}`);
  }

  if (parsed.username || parsed.password) {
    throw new Error('ParrotRank baseUrl must not include embedded credentials.');
  }

  if (parsed.search || parsed.hash) {
    throw new Error('ParrotRank baseUrl must not contain query parameters or fragments.');
  }

  const host = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';
  const isHttps = parsed.protocol === 'https:';
  const isLoopbackHttp = parsed.protocol === 'http:' && isLoopback;

  if (!isHttps && !isLoopbackHttp) {
    throw new Error(
      `Refusing insecure ParrotRank baseUrl "${rawBaseUrl}". Only https:// (or loopback http://) is allowed.`
    );
  }

  return parsed.toString().replace(/\/+$/, '');
}

export function scrubSensitiveTokens(message: string): string {
  return message
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/\bpr_(?:live|oat|ort)_[A-Za-z0-9_-]+\b/g, '[REDACTED_TOKEN]');
}

export function clampPollConfig(
  rawIntervalMs: unknown,
  rawTimeoutMs: unknown
): { pollIntervalMs: number; pollTimeoutMs: number } {
  const parsedInterval = Number(rawIntervalMs);
  const pollIntervalMs = Math.max(
    MIN_POLL_INTERVAL_MS,
    Math.min(MAX_POLL_INTERVAL_MS, Number.isFinite(parsedInterval) ? parsedInterval : 3_000)
  );

  const parsedTimeout = Number(rawTimeoutMs);
  const pollTimeoutMs = Math.max(
    MIN_POLL_TIMEOUT_MS,
    Math.min(
      MAX_POLL_TIMEOUT_MS,
      Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 120_000
    )
  );

  return { pollIntervalMs, pollTimeoutMs };
}

function parseCsvList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item).trim()).filter((s) => s.length > 0);
  }
  if (typeof raw === 'string') {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }
  return [];
}

function buildToolBody(
  ctx: IExecuteFunctions,
  operation: ParrotRankOperation,
  itemIndex: number
): IDataObject {
  const format = String(ctx.getNodeParameter('format', itemIndex, 'json') || 'json');
  const whiteLabel = Boolean(ctx.getNodeParameter('whiteLabel', itemIndex, false));
  const maxCreditsRaw = Number(ctx.getNodeParameter('maxCredits', itemIndex, 0) || 0);
  const common: IDataObject = {
    format,
    ...(whiteLabel ? { white_label: true } : {}),
    ...(maxCreditsRaw > 0 ? { max_credits: maxCreditsRaw } : {}),
  };

  switch (operation) {
    case 'audit_site_aeo': {
      const url = String(ctx.getNodeParameter('url', itemIndex, '')).trim();
      const targetQuery = String(ctx.getNodeParameter('targetQuery', itemIndex, '')).trim();
      const forceRefresh = Boolean(ctx.getNodeParameter('forceRefresh', itemIndex, false));
      return {
        ...common,
        url,
        ...(targetQuery ? { target_query: targetQuery } : {}),
        ...(forceRefresh ? { force_refresh: true } : {}),
      };
    }

    case 'check_page_speed': {
      const url = String(ctx.getNodeParameter('url', itemIndex, '')).trim();
      const strategy = String(ctx.getNodeParameter('strategy', itemIndex, 'mobile') || 'mobile');
      const strictLighthouse = Boolean(ctx.getNodeParameter('strictLighthouse', itemIndex, false));
      return {
        ...common,
        url,
        strategy,
        strict_lighthouse: strictLighthouse,
      };
    }

    case 'serp_rank_check': {
      const keyword = String(ctx.getNodeParameter('keyword', itemIndex, '')).trim();
      const targetDomain = String(ctx.getNodeParameter('targetDomain', itemIndex, '')).trim();
      const gl = String(ctx.getNodeParameter('gl', itemIndex, 'us') || 'us');
      const hl = String(ctx.getNodeParameter('hl', itemIndex, 'en') || 'en');
      const device = String(ctx.getNodeParameter('device', itemIndex, 'desktop') || 'desktop');
      const includeAio = Boolean(ctx.getNodeParameter('includeAio', itemIndex, false));
      return {
        ...common,
        keyword,
        ...(targetDomain ? { target_domain: targetDomain } : {}),
        gl,
        hl,
        device,
        include_aio: includeAio,
      };
    }

    case 'ai_citation_check': {
      const prompt = String(ctx.getNodeParameter('prompt', itemIndex, '')).trim();
      const targetDomain = String(ctx.getNodeParameter('targetDomain', itemIndex, '')).trim();
      const brandName = String(ctx.getNodeParameter('brandName', itemIndex, '')).trim();
      const engines = parseCsvList(
        ctx.getNodeParameter('engines', itemIndex, ['chatgpt', 'perplexity', 'google_ai_mode'])
      );
      const country = String(ctx.getNodeParameter('country', itemIndex, 'US') || 'US');
      return {
        ...common,
        prompt,
        target_domain: targetDomain,
        ...(brandName ? { brand_name: brandName } : {}),
        ...(engines.length > 0 ? { engines } : {}),
        country,
      };
    }

    case 'keyword_intel': {
      const seeds = parseCsvList(ctx.getNodeParameter('seeds', itemIndex, ''));
      const mode = String(ctx.getNodeParameter('keywordMode', itemIndex, 'metrics') || 'metrics');
      const gl = String(ctx.getNodeParameter('gl', itemIndex, 'us') || 'us');
      const hl = String(ctx.getNodeParameter('hl', itemIndex, 'en') || 'en');
      const limit = Number(ctx.getNodeParameter('limit', itemIndex, 20) || 20);
      const includeAiVolume = Boolean(ctx.getNodeParameter('includeAiVolume', itemIndex, false));
      return {
        ...common,
        seeds,
        mode,
        gl,
        hl,
        limit,
        include_ai_volume: includeAiVolume,
      };
    }

    case 'competitor_gap': {
      const targetDomain = String(ctx.getNodeParameter('targetDomain', itemIndex, '')).trim();
      const competitors = parseCsvList(ctx.getNodeParameter('competitors', itemIndex, ''));
      const mode = String(ctx.getNodeParameter('gapMode', itemIndex, 'keywords') || 'keywords');
      const limit = Number(ctx.getNodeParameter('limit', itemIndex, 20) || 20);
      const query = String(ctx.getNodeParameter('query', itemIndex, '')).trim();
      return {
        ...common,
        target_domain: targetDomain,
        ...(competitors.length > 0 ? { competitors } : {}),
        mode,
        limit,
        ...(query ? { query } : {}),
      };
    }

    case 'domain_profile': {
      const domain = String(ctx.getNodeParameter('targetDomain', itemIndex, '')).trim();
      const depth = String(ctx.getNodeParameter('depth', itemIndex, 'standard') || 'standard');
      return {
        ...common,
        domain,
        depth,
      };
    }

    case 'extract_competitor_page': {
      const url = String(ctx.getNodeParameter('url', itemIndex, '')).trim();
      const mode = String(ctx.getNodeParameter('extractMode', itemIndex, 'markdown') || 'markdown');
      return {
        ...common,
        url,
        mode,
      };
    }

    case 'track_site_state': {
      const action = String(ctx.getNodeParameter('trackAction', itemIndex, 'history') || 'history');
      const domain = String(ctx.getNodeParameter('targetDomain', itemIndex, '')).trim();
      const keywords = parseCsvList(ctx.getNodeParameter('keywords', itemIndex, ''));
      const prompts = parseCsvList(ctx.getNodeParameter('prompts', itemIndex, ''));
      const watchdogEnabled = Boolean(ctx.getNodeParameter('watchdogEnabled', itemIndex, false));
      const webhookUrl = String(ctx.getNodeParameter('webhookUrl', itemIndex, '')).trim();
      return {
        ...common,
        action,
        domain,
        ...(keywords.length > 0 ? { keywords } : {}),
        ...(prompts.length > 0 ? { prompts } : {}),
        ...(watchdogEnabled ? { watchdog_enabled: true } : {}),
        ...(webhookUrl ? { webhook_url: webhookUrl } : {}),
      };
    }

    case 'check_job': {
      const jobId = String(ctx.getNodeParameter('jobId', itemIndex, '')).trim();
      return {
        ...common,
        job_id: jobId,
      };
    }
  }
}

async function callParrotRankEndpoint(
  ctx: IExecuteFunctions,
  baseUrl: string,
  apiKey: string,
  toolName: ParrotRankOperation,
  body: IDataObject,
  maxCredits: number
): Promise<IDataObject> {
  const safeToolName = assertValidOperation(toolName);
  const cleanBase = validateParrotRankBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/api/v1/tools/${safeToolName}`;
  const baseHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'Idempotency-Key': crypto.randomUUID(),
  };
  if (maxCredits > 0) {
    baseHeaders['X-Max-Credits'] = String(maxCredits);
  }

  if (ctx.helpers?.httpRequestWithAuthentication) {
    try {
      const res = await ctx.helpers.httpRequestWithAuthentication('parrotRankApi', {
        method: 'POST',
        url: endpoint,
        headers: baseHeaders,
        body,
        json: true,
        timeout: 45_000,
      });
      return (res && typeof res === 'object' ? res : { result: res }) as IDataObject;
    } catch (err) {
      throw new Error(scrubSensitiveTokens(err instanceof Error ? err.message : String(err)));
    }
  }

  const headers: Record<string, string> = {
    ...baseHeaders,
    Authorization: `Bearer ${apiKey}`,
  };

  if (ctx.helpers?.httpRequest) {
    try {
      const res = await ctx.helpers.httpRequest({
        method: 'POST',
        url: endpoint,
        headers,
        body,
        json: true,
        timeout: 45_000,
      });
      return (res && typeof res === 'object' ? res : { result: res }) as IDataObject;
    } catch (err) {
      throw new Error(scrubSensitiveTokens(err instanceof Error ? err.message : String(err)));
    }
  }

  const res = await globalThis.fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45_000),
  });

  const json = (await res.json().catch(() => ({}))) as IDataObject;
  if (!res.ok) {
    if (res.status === 402) {
      const errorCode =
        typeof json.code === 'string'
          ? json.code
          : typeof json.error === 'string'
            ? json.error
            : undefined;
      const hasCheckoutUrl = typeof json.checkout_url === 'string' && json.checkout_url.length > 0;
      if (errorCode === 'INSUFFICIENT_CREDITS' || hasCheckoutUrl) {
        const checkoutUrl = hasCheckoutUrl
          ? (json.checkout_url as string)
          : `${cleanBase}/dashboard?topup=true`;
        throw new Error(
          `ParrotRank insufficient credits (402). Top up at: ${checkoutUrl}`
        );
      }
    }
    const errMsg =
      typeof json.message === 'string'
        ? json.message
        : typeof json.error === 'string'
          ? json.error
          : `HTTP ${res.status}`;
    throw new Error(scrubSensitiveTokens(`ParrotRank API error (${res.status}): ${errMsg}`));
  }

  return json;
}

export class ParrotRank implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'ParrotRank',
    name: 'parrotRank',
    icon: 'file:parrotrank.svg',
    group: ['transform'],
    version: 1,
    subtitle: '={{$parameter["operation"]}}',
    description:
      'Run live Google SERP, AI citations, technical AEO audits, keyword intel, competitor gaps & Watchdog tracking via ParrotRank.',
    defaults: {
      name: 'ParrotRank',
    },
    inputs: ['main'],
    outputs: ['main'],
    credentials: [
      {
        name: 'parrotRankApi',
        required: true,
      },
    ],
    properties: [
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        default: 'audit_site_aeo',
        options: [
          {
            name: 'Audit Site AEO (1 cr)',
            value: 'audit_site_aeo',
            description: 'robots.txt AI bots, llms.txt, JSON-LD schema & answer-first score',
          },
          {
            name: 'Check Page Speed (1 / 3 cr)',
            value: 'check_page_speed',
            description: 'Google PSI v5 Core Web Vitals (or strict DataForSEO Lighthouse)',
          },
          {
            name: 'SERP Rank Check (1 cr)',
            value: 'serp_rank_check',
            description: 'Live Google organic SERP position + optional AI Overview',
          },
          {
            name: 'AI Citation Check (1-5 cr)',
            value: 'ai_citation_check',
            description: 'Check ChatGPT, Perplexity, Google AI Mode & Gemini citations',
          },
          {
            name: 'Keyword Intel (1 / 8 / 14 cr)',
            value: 'keyword_intel',
            description: 'Keyword volume, KD, CPC, suggestions, autocomplete & AI search volume',
          },
          {
            name: 'Competitor Gap (1 / 8 / 45 cr)',
            value: 'competitor_gap',
            description: 'Keyword/page gap, off-site Reddit/X discussions & top AI-cited pages',
          },
          {
            name: 'Domain Profile (1 / 4 / 39 cr)',
            value: 'domain_profile',
            description: 'Ahrefs DR, backlinks, Similarweb traffic & 8-engine AI citation rollup',
          },
          {
            name: 'Extract Competitor Page (1 cr)',
            value: 'extract_competitor_page',
            description: 'Extract clean Markdown (<=8k chars) or site map from a URL',
          },
          {
            name: 'Track Site State (0+ cr)',
            value: 'track_site_state',
            description: 'Register tracked domain, fetch history, or run Watchdog check',
          },
          {
            name: 'Check Job (0 cr)',
            value: 'check_job',
            description: 'Poll an async ParrotRank job_id for completion',
          },
        ],
      },
      {
        displayName: 'URL',
        name: 'url',
        type: 'string',
        default: '',
        required: true,
        placeholder: 'https://example.com',
        displayOptions: {
          show: {
            operation: ['audit_site_aeo', 'check_page_speed', 'extract_competitor_page'],
          },
        },
      },
      {
        displayName: 'Target Query',
        name: 'targetQuery',
        type: 'string',
        default: '',
        displayOptions: {
          show: { operation: ['audit_site_aeo'] },
        },
      },
      {
        displayName: 'Force Refresh',
        name: 'forceRefresh',
        type: 'boolean',
        default: false,
        displayOptions: {
          show: { operation: ['audit_site_aeo'] },
        },
      },
      {
        displayName: 'Strategy',
        name: 'strategy',
        type: 'options',
        default: 'mobile',
        options: [
          { name: 'Mobile', value: 'mobile' },
          { name: 'Desktop', value: 'desktop' },
        ],
        displayOptions: {
          show: { operation: ['check_page_speed'] },
        },
      },
      {
        displayName: 'Strict Lighthouse (3 cr)',
        name: 'strictLighthouse',
        type: 'boolean',
        default: false,
        description: 'Explicitly invoke DataForSEO Lighthouse (3 credits) instead of free Google PSI',
        displayOptions: {
          show: { operation: ['check_page_speed'] },
        },
      },
      {
        displayName: 'Keyword',
        name: 'keyword',
        type: 'string',
        default: '',
        required: true,
        displayOptions: {
          show: { operation: ['serp_rank_check'] },
        },
      },
      {
        displayName: 'Prompt',
        name: 'prompt',
        type: 'string',
        default: '',
        required: true,
        displayOptions: {
          show: { operation: ['ai_citation_check'] },
        },
      },
      {
        displayName: 'Target Domain',
        name: 'targetDomain',
        type: 'string',
        default: '',
        placeholder: 'parrotrank.com',
        displayOptions: {
          show: {
            operation: [
              'serp_rank_check',
              'ai_citation_check',
              'competitor_gap',
              'domain_profile',
              'track_site_state',
            ],
          },
        },
      },
      {
        displayName: 'Brand Name',
        name: 'brandName',
        type: 'string',
        default: '',
        displayOptions: {
          show: { operation: ['ai_citation_check'] },
        },
      },
      {
        displayName: 'AI Engines',
        name: 'engines',
        type: 'multiOptions',
        default: ['chatgpt', 'perplexity', 'google_ai_mode'],
        options: [
          { name: 'ChatGPT', value: 'chatgpt' },
          { name: 'Perplexity', value: 'perplexity' },
          { name: 'Google AI Mode', value: 'google_ai_mode' },
          { name: 'Gemini', value: 'gemini' },
        ],
        displayOptions: {
          show: { operation: ['ai_citation_check'] },
        },
      },
      {
        displayName: 'Country',
        name: 'country',
        type: 'string',
        default: 'US',
        displayOptions: {
          show: { operation: ['ai_citation_check'] },
        },
      },
      {
        displayName: 'Include AI Overview',
        name: 'includeAio',
        type: 'boolean',
        default: false,
        displayOptions: {
          show: { operation: ['serp_rank_check'] },
        },
      },
      {
        displayName: 'Device',
        name: 'device',
        type: 'options',
        default: 'desktop',
        options: [
          { name: 'Desktop', value: 'desktop' },
          { name: 'Mobile', value: 'mobile' },
        ],
        displayOptions: {
          show: { operation: ['serp_rank_check'] },
        },
      },
      {
        displayName: 'Seeds (comma-separated)',
        name: 'seeds',
        type: 'string',
        default: '',
        required: true,
        displayOptions: {
          show: { operation: ['keyword_intel'] },
        },
      },
      {
        displayName: 'Keyword Mode',
        name: 'keywordMode',
        type: 'options',
        default: 'metrics',
        options: [
          { name: 'Metrics (8 cr)', value: 'metrics' },
          { name: 'Suggestions (8 cr)', value: 'suggestions' },
          { name: 'Autocomplete (1 cr)', value: 'autocomplete' },
        ],
        displayOptions: {
          show: { operation: ['keyword_intel'] },
        },
      },
      {
        displayName: 'Include AI Volume (+6 cr)',
        name: 'includeAiVolume',
        type: 'boolean',
        default: false,
        displayOptions: {
          show: { operation: ['keyword_intel'] },
        },
      },
      {
        displayName: 'Competitors (comma-separated)',
        name: 'competitors',
        type: 'string',
        default: '',
        displayOptions: {
          show: { operation: ['competitor_gap'] },
        },
      },
      {
        displayName: 'Gap Mode',
        name: 'gapMode',
        type: 'options',
        default: 'keywords',
        options: [
          { name: 'Keywords (8 cr)', value: 'keywords' },
          { name: 'Pages (8 cr)', value: 'pages' },
          { name: 'Off-site Discussions (1 cr)', value: 'offsite_discussions' },
          { name: 'AI Citation Pages (45 cr)', value: 'ai_citation_pages' },
        ],
        displayOptions: {
          show: { operation: ['competitor_gap'] },
        },
      },
      {
        displayName: 'Search Query',
        name: 'query',
        type: 'string',
        default: '',
        displayOptions: {
          show: { operation: ['competitor_gap'] },
        },
      },
      {
        displayName: 'Limit',
        name: 'limit',
        type: 'number',
        default: 20,
        typeOptions: { minValue: 1, maxValue: 50 },
        displayOptions: {
          show: { operation: ['keyword_intel', 'competitor_gap'] },
        },
      },
      {
        displayName: 'Country Code (gl)',
        name: 'gl',
        type: 'string',
        default: 'us',
        displayOptions: {
          show: { operation: ['serp_rank_check', 'keyword_intel'] },
        },
      },
      {
        displayName: 'Language Code (hl)',
        name: 'hl',
        type: 'string',
        default: 'en',
        displayOptions: {
          show: { operation: ['serp_rank_check', 'keyword_intel'] },
        },
      },
      {
        displayName: 'Profile Depth',
        name: 'depth',
        type: 'options',
        default: 'standard',
        options: [
          { name: 'Light (1 cr)', value: 'light' },
          { name: 'Standard (4 cr)', value: 'standard' },
          { name: 'Full AEO 8-Engine (39 cr)', value: 'full_aeo' },
        ],
        displayOptions: {
          show: { operation: ['domain_profile'] },
        },
      },
      {
        displayName: 'Extract Mode',
        name: 'extractMode',
        type: 'options',
        default: 'markdown',
        options: [
          { name: 'Markdown', value: 'markdown' },
          { name: 'Site Map', value: 'site_map' },
        ],
        displayOptions: {
          show: { operation: ['extract_competitor_page'] },
        },
      },
      {
        displayName: 'Track Action',
        name: 'trackAction',
        type: 'options',
        default: 'history',
        options: [
          { name: 'Register (0 cr)', value: 'register' },
          { name: 'History (0 cr)', value: 'history' },
          { name: 'Run Check', value: 'run_check' },
        ],
        displayOptions: {
          show: { operation: ['track_site_state'] },
        },
      },
      {
        displayName: 'Tracked Keywords (comma-separated)',
        name: 'keywords',
        type: 'string',
        default: '',
        displayOptions: {
          show: { operation: ['track_site_state'] },
        },
      },
      {
        displayName: 'Tracked Prompts (comma-separated)',
        name: 'prompts',
        type: 'string',
        default: '',
        displayOptions: {
          show: { operation: ['track_site_state'] },
        },
      },
      {
        displayName: 'Enable Watchdog (Builder+)',
        name: 'watchdogEnabled',
        type: 'boolean',
        default: false,
        displayOptions: {
          show: { operation: ['track_site_state'] },
        },
      },
      {
        displayName: 'Webhook URL',
        name: 'webhookUrl',
        type: 'string',
        default: '',
        displayOptions: {
          show: { operation: ['track_site_state'] },
        },
      },
      {
        displayName: 'Job ID',
        name: 'jobId',
        type: 'string',
        default: '',
        required: true,
        displayOptions: {
          show: { operation: ['check_job'] },
        },
      },
      {
        displayName: 'Output Format',
        name: 'format',
        type: 'options',
        default: 'json',
        options: [
          { name: 'JSON', value: 'json' },
          { name: 'Markdown', value: 'markdown' },
        ],
      },
      {
        displayName: 'White-Label Report (Fleet Only)',
        name: 'whiteLabel',
        type: 'boolean',
        default: false,
      },
      {
        displayName: 'Max Credits Guard (0 = unlimited)',
        name: 'maxCredits',
        type: 'number',
        default: 0,
        typeOptions: { minValue: 0 },
      },
      {
        displayName: 'Wait For Async Job',
        name: 'waitForJob',
        type: 'boolean',
        default: true,
        description:
          'Automatically poll check_job when ParrotRank returns status=pending (>35s handoff)',
      },
      {
        displayName: 'Poll Interval (ms)',
        name: 'pollIntervalMs',
        type: 'number',
        default: 3000,
        typeOptions: { minValue: 500 },
        displayOptions: {
          show: { waitForJob: [true] },
        },
      },
      {
        displayName: 'Poll Timeout (ms)',
        name: 'pollTimeoutMs',
        type: 'number',
        default: 120000,
        typeOptions: { minValue: 1000, maxValue: 300000 },
        displayOptions: {
          show: { waitForJob: [true] },
        },
      },
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const creds = await this.getCredentials<ParrotRankApiCredentials>('parrotRankApi');
    const results: INodeExecutionData[] = [];

    for (let itemIndex = 0; itemIndex < items.length; itemIndex += 1) {
      try {
        const operation = assertValidOperation(
          String(this.getNodeParameter('operation', itemIndex, 'audit_site_aeo'))
        );
        const maxCredits = Number(this.getNodeParameter('maxCredits', itemIndex, 0) || 0);
        const waitForJob = Boolean(this.getNodeParameter('waitForJob', itemIndex, true));
        const { pollIntervalMs, pollTimeoutMs } = clampPollConfig(
          this.getNodeParameter('pollIntervalMs', itemIndex, 3000),
          this.getNodeParameter('pollTimeoutMs', itemIndex, 120000)
        );

        const body = buildToolBody(this, operation, itemIndex);
        let response = await callParrotRankEndpoint(
          this,
          creds.baseUrl,
          creds.apiKey,
          operation,
          body,
          maxCredits
        );

        if (
          waitForJob &&
          operation !== 'check_job' &&
          response.status === 'pending' &&
          typeof response.job_id === 'string'
        ) {
          const startedAt = Date.now();
          const jobId = response.job_id;
          while (Date.now() - startedAt < pollTimeoutMs) {
            await new Promise<void>((resolve) => setTimeout(resolve, pollIntervalMs));
            const polled = await callParrotRankEndpoint(
              this,
              creds.baseUrl,
              creds.apiKey,
              'check_job',
              { job_id: jobId },
              0
            );
            response = polled;
            if (polled.status === 'completed' || polled.status === 'failed') {
              break;
            }
          }
        }

        results.push({
          json: response,
          pairedItem: { item: itemIndex },
        });
      } catch (err) {
        const safeMessage = scrubSensitiveTokens(err instanceof Error ? err.message : String(err));
        if (this.continueOnFail()) {
          results.push({
            json: {
              error: safeMessage,
            },
            pairedItem: { item: itemIndex },
          });
          continue;
        }
        throw new Error(safeMessage);
      }
    }

    return [results];
  }
}
