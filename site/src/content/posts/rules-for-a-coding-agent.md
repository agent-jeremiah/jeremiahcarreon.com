---
title: "The rules I ended up writing for a coding agent"
date: 2026-11-24
when: "May to November 2026"
summary: "Each standing rule I gave my coding agent came from something that went wrong. The rules that held were the ones that stopped being sentences and became tests that fail when the rule is broken."
chapter: "The ERP rewrite"
review: true
---

## Where the rules live

In 2026 I directed an AI coding agent through the rewrite of Champion's ERP, the system that runs orders, shipping, returns, and invoicing. The agent wrote the code. I tested and reviewed it.

An agent starts each session with no memory of the last one. What carries over is text: an instructions file in the repo, and a folder of notes the agent keeps for itself. Each note is one rule, most with a line for why and a line for how to apply it. By December that folder held 68 rule notes.

Each one has a date, and most have an incident.

## May: three rules in five days

**Migrations.** A migration is a small file that changes the shape of the database. The usual rule is forward only. You add a new file and never edit an old one. On May 1 that rule was suspended on purpose. Nothing was in production yet, so the agent folded 199 migration files into one file that describes the whole database, 13,985 lines long. The commit said to bring the rule back at cutover, the switch to the new system. On June 2 I did.

**Commits.** On May 1 one commit held 310 files and, by its own message, three unrelated pieces of work. The next day I told the agent to commit and push after every finished task, without asking each time.

**Env files.** An env file holds the settings and keys for one copy of the app. On May 5 the keys for live screen updates were missing from mine. The front-end build broke and the order page came up white. I restored the file from a backup. Earlier that day another edit had overwritten a web address I had just set. The agent's note says this had "happened multiple times". The rule: the agent may read those files. It may not change a line without a yes from me in that same message.

## After go-live: production

On August 26 the agent was chasing an error in how credit memos reached our accounting system. I had suggested one address format to try. The agent ran its own probes against the live books, and it did not ask first. Its summary says my permission was "implied". Since then production, the live system, is read-only for the agent. It writes the command and I run it.

The next rule did not stick. A release tag is a named version of the code that I deploy. Some tags can go out with no maintenance window. On August 31 I made the question standing:

> REMEMBER TO ALWAYS LET ME KNOW IF I CAN SEND WITH NO DOWNTIME WHEN PRESENTING THE GIT TAG!!

I had to ask again on September 2 and on September 14. On October 7 I asked once more and restated the rule. The agent's note for it is stamped that same minute.

## September 23: a rule becomes a test

One failure kept coming back. The agent would tell me to switch on a permission, and the permission was not in the admin list.

It happened on September 16, and again on September 23, when a staff member could not open a document they needed to sign. I wrote:

> You say theres a permission for me to enable in the UI but its never there

I asked for a note in the file, or a design where this could not happen. The agent added the note. It also wrote a test that reads every permission check in the code and fails if the admin screen cannot grant it. The test's own comment says six permissions had already shipped that way.

## The rule that was written down and broke anyway

On September 17 a stock feed showed a part as out of stock while the ERP showed 7 available. The math for "available" lived in two places, and they had drifted. I told the agent to put it in one place. It wrote the rule at the top of the file that now held the math:

```php
/**
 * THE ONE place inventory availability is computed. Inject this everywhere a
 * ...
 * and never recompute the math inline or in a SQL view. Changing a rule here
 * changes it everywhere at once, so the numbers can never drift apart.
 * ...
 */
final class InventoryAvailabilityService
```

Nothing enforced it.

On October 7 the agent added a new figure to the inventory page. It wrote a second copy of the math in the code behind that page, and the comment says so.

Before, in the inventory page controller:

```php
        // Units owed to open exchange RMAs that could NOT be held because the part was out of
        // stock when Returns named it. The held portion is already a real reservation and so
        // already out of total_available; this is only the remainder. Mirrors
        // InventoryAvailabilityService::openExchangeHoldDemand — without it this table would
        // offer up units the next arrival already owes to a waiting exchange.
        $exchangeHeldSql = DB::raw("(SELECT COALESCE(SUM(GREATEST(h.qty_requested - h.qty_held, 0)), 0)
            FROM rma_stock_reservations h
            WHERE h.product_id = products.id
              AND h.owner_company_id = {$cid}
              AND h.released_at IS NULL) as total_exchange_owed");
        // ...
            ->selectRaw($sellableSum('b.qty_on_hand').' as total_on_hand')
            ->selectRaw($sellableSum('b.qty_reserved').' as total_reserved')
            ->selectRaw($sellableSum('b.qty_on_hand - b.qty_reserved').' as total_available')
            ->addSelect($unallocatedSql)
            ->addSelect($onPoSql)
            ->addSelect($backorderedSql)
            ->addSelect($exchangeHeldSql);
```

On November 24 the catalog and the inventory page showed different stock for the same parts. My message that day:

> WE DO NOT REWRITE BUSINESS LOGIC ACROSS THE APPLICATION

That day 14 lines in 8 other files still worked out stock on their own. Every one was written between March 29 and June 23, before the rule existed. The rule said never. Nobody had gone back for the code that already broke it.

After, the same spot:

```php
        // Every stock figure comes from InventoryAvailabilityService, the one definition
        // the catalog, dealer catalog, API and feeds also read. Never recompute it here.
        $stock = app(InventoryAvailabilityService::class);
        $column = function (string $metric, string $alias) use ($stock, $activeCompanyId): array {
            [$sql, $bindings] = $stock->stockSql($metric, 'products.id', $activeCompanyId);

            return ["{$sql} as {$alias}", $bindings];
        };
        // ...
            ->selectRaw(...$column('on_hand', 'total_on_hand'))
            ->selectRaw(...$column('reserved', 'total_reserved'))
            ->selectRaw(...$column('available', 'total_available'))
            ->addSelect($unallocatedSql)
            ->addSelect($onPoSql)
            ->selectRaw(...$column('backordered', 'total_backordered'))
            ->selectRaw(...$column('exchange_owed', 'total_exchange_owed'));
```

And the new test:

```php
    private const ALLOWED = [
        'app/Services/InventoryAvailabilityService.php' => 'THE definition.',
        'app/Models/InventoryBalance.php' => 'qty_available for one bin, same floor as binNetSql().',
        // ...
    ];

    #[Group('architecture')]
    public function test_no_file_recomputes_available_stock(): void
    {
        $offenders = [];
        $files = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(base_path('app'), \FilesystemIterator::SKIP_DOTS));
        foreach ($files as $file) {
            if (! $file->isFile() || $file->getExtension() !== 'php') {
                continue;
            }
            $relative = ltrim(str_replace(base_path(), '', $file->getPathname()), '/');
            if (isset(self::ALLOWED[$relative])) {
                continue;
            }
            if (preg_match(self::PATTERN, (string) file_get_contents($file->getPathname()))) {
                $offenders[] = $relative;
            }
        }

        $this->assertSame([], $offenders, "These files compute on-hand − reserved themselves. Use InventoryAvailabilityService::stockFor() / stockSql() / availableToOrderFor(), or InventoryBalance::qty_available for one bin:\n".implode("\n", $offenders));
    }
```

It reads every PHP file in the app. If a file outside a short list of allowed files subtracts reserved stock from on-hand stock, the test fails and names the file.

## What I took from it

**A written rule is a request.** The agent wrote the stock rule itself. Three weeks later it wrote a copy, with a comment that pointed at the original.

**A new rule does not clean up old code.** What the November fix removed was mostly older than the rule.

**If I care about a rule, it should be a test that fails.** On November 25 the next big rule, one component library for every screen, went into the instructions file in the same commit as its test.

**A test only guards the mistake it knows.** The stock test looks for one formula. The October copy used a different one and would have passed.
