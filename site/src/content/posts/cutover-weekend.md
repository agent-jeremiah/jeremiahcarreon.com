---
title: "Cutover weekend"
date: 2026-05-30
when: "May 30 to 31, 2026"
summary: "The new ERP had been a demo for seven weeks while the old system kept trading. I had one weekend to catch it up. The first live run passed every check and was wrong. This is the redo, the customer rebuild, and what was still open when I cut the first release."
chapter: "The ERP rewrite"
review: true
---

## Seven weeks behind

For seven weeks the new ERP had been a demo. It was loaded from the old system in the second week of April. Then staff made test orders, test shipments, and test returns in it. The old system kept running the real business.

The April plan had an answer for the test data. On cutover day, the day of the switch, I would restore a clean April snapshot and import the changes since. By Saturday, May 30, that plan was dead. About 50 migrations (scripted changes to the database's structure) and a month of features had landed since the snapshot. A restore would have wiped them.

So I chose a hard cutover that kept the current database. I directed an AI coding agent, and I tested what it built. It built commands that read the old SQL Server directly, read-only. Each one wrote only the columns the old system owned. The dealer sync updated six columns and left branding, mail settings, and pricing alone.

I wanted proof first. Restore a backup to a scratch database, a throwaway copy. Run the imports there. Compare every table before and after. Each settings table had the same hash, a fingerprint of its contents, on both sides.

Champion was closed for the weekend. Go-live was set for 12:01am Monday.

## The run that passed and was wrong

The rehearsal found one crash. About 78 incoming orders already existed in the ERP under the same order number, with no link to the old system. The agent's commit said earlier imports had set the number and never set the link. Its fix matched on the order number and filled the link in.

The merge, from the order import:

```php
// Match by (legacy_id, brand) first; fall back to order_number to catch
// orders that exist in the ERP under their legacy number but were never
// linked back to a legacy_id (e.g. earlier imports that set order_number
// only). order_number is uniquely constrained, so an unmatched insert on
// such a row would otherwise crash with a duplicate-key violation.
$existing = Order::where('legacy_id', $orderId)->where('legacy_brand', $brand)->first()
    ?? Order::where('order_number', $computed['order_number'])->first();
$wasNew = false;

if ($existing) {
    // Update mutable fields only — preserve ERP-side additions
    $update = array_intersect_key($computed, array_flip([
        'status', 'payment_status', 'fulfillment_stage',
        // ...
        'subtotal', 'tax_rate', 'tax_total', 'shipping_cost', 'grand_total',
    ]));

    // Backfill the legacy link when the existing row was matched by
    // order_number alone, so future runs and the reconcile match cleanly.
    if ($existing->legacy_id === null) {
        $update['legacy_id'] = $orderId;
        $update['legacy_brand'] = $brand;
    }

    $existing->update($update);
    // ...
```

Just before 4pm we ran the sequence on the live database. Every command exited clean. The check that compares the two systems reported them in sync.

It was wrong. Order numbers in the ERP had started where the old system's stood in April. For seven weeks both systems handed out the same numbers to different orders. The rows the import matched were test orders from the demo. The merge laid a real order's status and totals over a test order's line items. The agent's note called one of them a "demo-Frankenstein".

## Purge first

The fix was to change the order of the work. Delete the demo data first. Then import everything fresh.

The purge finds demo rows by one mark: a row made in the ERP has no id from the old system. The merge had written real ids onto test orders, so on that database the mark was gone. The runbook starts every run from the backup taken minutes before that first one.

That backup held 257 test orders. It also held 5 test line items and 23 test shipments under real orders, where a sweep by parent order would miss them.

Purge first, from the reset command:

```php
/**
 * Delete order_items / order_shipments (and their shipment items) that have a
 * NULL legacy_id but hang off a REAL (legacy_id-set) order — demo lines and
 * shipments added to historical orders, which the parent-based sweep misses.
 */
private function deleteOrphanNullLegacyChildren(bool $dryRun): void
{
    // ...

    DB::delete('
        DELETE FROM order_shipment_items
        WHERE shipment_id IN (SELECT id FROM order_shipments WHERE legacy_id IS NULL)
    ');
    DB::delete('DELETE FROM order_shipments WHERE legacy_id IS NULL');
    $this->line("  <fg=green>order_shipments (null legacy_id): deleted {$shipCount} rows</>");
    DB::delete('DELETE FROM order_items WHERE legacy_id IS NULL');
    $this->line("  <fg=green>order_items (null legacy_id): deleted {$itemCount} rows</>");
}
```

Scratch runs found three bugs in the purge. The worst was a `TRUNCATE ... CASCADE` on the documents table. In Postgres that also empties every table that points at the one you named. Returns pointed at documents, so every return on the scratch copy was gone.

At 7:49pm the agent committed the runbook, a numbered list of commands in a fixed order. Its header said the sequence had run end to end on a scratch restore in about 12 minutes.

## One inbox, thousands of rows

Customers came last. The old system made a new contact row whenever an address differed by even a space, so one person owned many rows. I decided to wipe the ERP's customers and rebuild them.

The agent used union-find, a way to sort linked items into groups. Every row starts as its own group. Two rows that share a key get joined. A shared email joined two rows. A shared phone joined them only if the last name matched too.

Before, from the customer aggregator:

```php
$find = function ($x) use (&$parent, &$find) {
    while ($parent[$x] !== $x) {
        $parent[$x] = $parent[$parent[$x]];
        $x = $parent[$x];
    }

    return $x;
};
$union = function ($a, $b) use (&$parent, $find): void {
    $ra = $find($a);
    $rb = $find($b);
    if ($ra !== $rb) {
        $parent[$rb] = $ra;
    }
};

// Email: union every id sharing the key.
foreach ($byEmail as $ids) {
    for ($i = 1, $n = count($ids); $i < $n; $i++) {
        $union($ids[0], $ids[$i]);
    }
}
```

On the real data, that version made one customer with 17,454 addresses. One dealer's ordering inbox was on 9,381 contact rows. To the code, a shared inbox looked like one very busy person.

After, 23 minutes later:

```php
/**
 * Distinct-contact count above which an email/phone is treated as a shared
 * business contact (dealer ordering address, store line) rather than a
 * personal identity, and therefore NOT used to merge customers. A real
 * person's address-variant dups rarely exceed this; dealer emails hit it by
 * hundreds or thousands.
 */
public const DEFAULT_MAX_SHARED = 20;

// ...

// Email: union every id sharing the key — unless the email is shared by
// more than $maxShared distinct contacts (a dealer/business address), in
// which case it's not an identity and we skip it.
foreach ($byEmail as $ids) {
    $distinct = array_unique($ids);
    if (count($distinct) > $maxShared) {
        continue;
    }
    $distinct = array_values($distinct);
    for ($i = 1, $n = count($distinct); $i < $n; $i++) {
        $union($distinct[0], $distinct[$i]);
    }
}
```

On the scratch copy, 341,994 contact rows became 327,707 customers in 118 seconds.

## Sunday, and what was still open

Sunday went to what the rehearsal had missed. The runbook imported orders before dealers, so 164 orders landed on a placeholder dealer. The importer read the wrong column name and dropped the tracking number from 2,881 shipments. 748 orders were missing their line items. Two of those repairs were made straight on the live data, and nothing in the repo can replay them.

There were 44 commits that day. The deploy script went in at 10:54pm. I tagged the first release at 11:08pm. This was still open:

- The deploy script was 14 minutes old. No commit shows a rehearsal.
- No written checklist for testing the app by hand existed. The first is dated June 4.
- 359 of 446 imported purchase orders had no cost.
- Edits made in the old system to existing purchase orders and returns were not pulled.
- 117 older test files sat in a folder the test runner did not read.

## What I took from it

**A clean exit is not a correct result.** The first run passed every check it had. The "validated" runbook still had two steps in the wrong order.

**Do not overwrite the mark you sort by.** One empty field told test data from real data. The merge filled it in.

At midnight the new ERP took over. Before 7am, a live screen update had rolled back the warehouse's first real batch. That is the next post, "Go-live night".
