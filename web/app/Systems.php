<?php

namespace App;

/**
 * The four production systems. Each line rests on data/resume.json, and the
 * comment above each system names the entries it comes from. The numbers are
 * the resume's own, and a test holds the page to that.
 */
final class Systems
{
    /**
     * @return list<array{id: string, name: string, for: string, before: ?string, built: list<string>, result: list<string>}>
     */
    public static function all(): array
    {
        return [
            // projects: Champion Cooling Systems ERP & B2B Portal, "Zero-Downtime
            // Legacy Migration", "Production AI & MCP Architecture", and
            // "Database & Engineering Rigor".
            [
                'id' => 'erp',
                'name' => 'ERP and B2B portal',
                'for' => 'Champion Cooling Systems',
                'before' => 'A 20-year-old Classic ASP and SQL Server system.',
                'built' => [
                    'A new stack on Laravel and PostgreSQL, with the schemas and indexes designed for it.',
                    'A 12-tool MCP server, so staff and AI agents work inside the ERP without copy and paste.',
                    'ACES/PIES catalog data, managed in the ERP.',
                    '4,800+ automated tests, over 90% coverage, run on every commit with GitHub Actions.',
                ],
                'result' => [
                    'Moved with zero downtime.',
                    'Serves 1,500+ dealers and vendors.',
                ],
            ],
            // projects: Champion Cooling Systems ERP & B2B Portal, "Core
            // Commerce & FinTech Sync" and "External API & Integration Ecosystem".
            [
                'id' => 'order-to-cash',
                'name' => 'APIs and order to cash',
                'for' => 'Champion Cooling Systems',
                'before' => null,
                'built' => [
                    'A versioned OpenAPI 3 REST API with scoped tokens, rate limits, and idempotent writes.',
                    'Signed webhooks, and a sandbox where dealers test against it.',
                    'Purchase orders read in from email and FTP.',
                    'The whole order-to-cash flow: CardPointe, PayPal, split shipments, cancellations, and RMAs.',
                    'A two-way QuickBooks Desktop sync, with deposit batching, reconciliation, and AR/AP dashboards.',
                ],
                'result' => [
                    'Accounting runs with two people instead of three.',
                    'Purchase-order intake saves 12+ hours a week.',
                ],
            ],
            // projects: Champion Cooling Systems D2C Storefront, its summary
            // "Built in 3 Weeks", and both highlights.
            [
                'id' => 'storefront',
                'name' => 'One storefront on the ERP',
                'for' => 'Champion Cooling Systems',
                'before' => 'Three old storefront platforms.',
                'built' => [
                    'A custom WordPress plugin that makes the Laravel ERP the single source of truth for the WooCommerce store: 2,893 SKUs, dealer and retail prices, shipping quotes, orders, and RMAs.',
                    'A custom Vite-based theme, and analytics with PostHog.',
                    '9,000+ indexed URLs moved to the new store through Caddy.',
                ],
                'result' => [
                    'Built in 3 weeks.',
                    'Mobile LCP went from 34.7s to 3.2s.',
                    'Zero SEO loss.',
                ],
            ],
            // projects: Database Security Audit, "PostgreSQL Security
            // Hardening". The client is not named, on purpose.
            [
                'id' => 'security-audit',
                'name' => 'Database security audit',
                'for' => 'A warehouse management system',
                'before' => null,
                'built' => [
                    'A full security review of its PostgreSQL schema, functions, and stored procedures.',
                ],
                'result' => [
                    'I found 4 critical and 6 medium issues.',
                    'Each came with a test case that reproduces it and concrete steps to fix it.',
                ],
            ],
        ];
    }
}
