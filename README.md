# `n8n-nodes-parrotrank` — Official n8n Community Node (MIT)

> **ParrotRank offers both [ParrotRank Cloud](https://parrotrank.com)** (managed B2A SEO & AEO API + MCP server with non-expiring Pay-As-You-Go credits) **and MIT open-source integrations** including this n8n community node.

Automate live Google SERP tracking, ChatGPT/Perplexity/Google AI Mode citation monitoring, technical AEO audits, Core Web Vitals, competitor gap analysis, and weekly Watchdog workflows directly inside **n8n**.

## Included Credentials & 10 Operations
- **Credential:** `ParrotRankApi` (`Authorization: Bearer pr_live_...`, never query-string auth)
- **Operations:** `audit_site_aeo`, `check_page_speed`, `serp_rank_check`, `ai_citation_check`, `keyword_intel`, `competitor_gap`, `domain_profile`, `extract_competitor_page`, `track_site_state`, `check_job`
- **Built-in Guardrails:** Supports `X-Max-Credits` spend limits and `Idempotency-Key` retry protection.

## Installation in n8n
1. Open **Settings → Community Nodes** in your n8n instance.
2. Install `n8n-nodes-parrotrank` (or build from this repository via `npm install && npm run build`).
3. Create your free ParrotRank API key (**20 free credits, no card**) at https://parrotrank.com.

## License
MIT — see [LICENSE](./LICENSE).
