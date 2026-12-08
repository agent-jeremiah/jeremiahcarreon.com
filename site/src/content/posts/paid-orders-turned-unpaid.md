---
title: "Paid orders that turned unpaid every night"
date: 2026-07-15
when: "July 9 to 15, 2026"
summary: "A new safety check blocked a batch that had already shipped. The first diagnosis lasted under eight minutes. The real cause was a nightly job that had been setting card-paid orders back to unpaid since go-live."
chapter: "The ERP rewrite"
review: true
---

## A guard for a different problem

On July 9, four card charges for return shipping labels went through. No labels were made, and nothing was recorded on the books.

The fix came on the evening of July 14. A captured charge is now recorded even when the label fails. A missing phone number is caught before the card is charged. A retry cannot charge a second time.

The same commit carried a second guard. A guard is a check that refuses an action. A picklist is the sheet the warehouse prints to pull parts from the bins. From then on a picklist would not print for a quote, a draft, or a prepay dealer's order that was not paid.

Before, from the picklist service. This comment sat where the guard was about to go:

```php
// No status filter — picklists need to work for freshly-submitted
// orders AND for orders that have already transitioned to fulfilled
// (reprints, or when shipBatch transitions state before generating
// the picklist).
```

The agent put the guard above it and changed its first words to "No status filter beyond the guard above". The warning stayed in the file. The guard did not follow it.

## The morning batch

The next morning the warehouse shipped a batch of orders. The ERP buys every shipping label first and marks the orders shipped. Only then does it build the picklist and label printout. One order in the batch was a prepay order that showed as unpaid. The guard refused the printout for the whole batch, after every label had been bought.

The hotfix, a small urgent fix, landed at 10:58am. That was thirteen and a half hours after the guard. Orders that have already shipped are now exempt.

After, the guard with the hotfix. The `whereNotIn` line is the fix:

```php
// Quotes/drafts have no committed stock and must never reach the
// warehouse floor; prepay dealers must have paid before stock is
// pulled. BOTH checks apply only to orders that haven't shipped —
// shipBatch generates the picklist AFTER transitioning the batch to
// fulfilled, and reprints must always work (2026-07-15: one unpaid
// prepay staff order 422'd the whole morning wave's picklist+labels
// after everything had already shipped).
$blocked = Order::query()->whereIn('id', $orderIds)
    ->whereNotIn('status', ['fulfilled', 'manually_processed'])
    ->where(function ($q) {
        $q->whereIn('status', ['quote', 'draft'])
            ->orWhere(function ($q2) {
                $q2->whereHas('dealer', fn ($d) => $d->where('payment_type', 'prepay'))
                    ->where('payment_status', '!=', 'paid');
            });
    })
    ->pluck('order_number');
abort_if($blocked->isNotEmpty(), 422,
    'No picklist for: '.$blocked->implode(', ').' — quotes can\'t be picked, and prepay dealers must pay before stock is pulled.');
```

That fixed the guard. It did not answer the better question. Why did the system think that order was unpaid?

## The first answer lasted eight minutes

Fourteen minutes after the hotfix, the agent committed a diagnosis. It said the order had been paid by card all along. It counted 221 shipped, card-paid orders since June that showed as open. Its theory blamed the old system. When an order ships, the ERP pushes a copy to the old system. An import job reads changes back every 30 to 60 seconds. The copy carries a marker and no payment, so the import wrote "open" over "paid".

The first fix, from the import command:

```php
// ERP-recorded payments are authoritative: an ERP card charge
// sets payment_status=paid, but the legacy copy of an
// ERP-origin order carries only the 'INVOICED' marker — letting
// the delta write that back flipped every shipped card-paid
// order to 'open' (the copy pushed to legacy at ship time was
// re-imported by the next delta run). Legacy stays
// authoritative only for orders with no ERP-side payments.
if ($existing->payments()->exists()) {
    unset($update['payment_status']);
}
```

It read well, and it came with a regression test. Less than eight minutes later it was reverted. Neither commit got a release tag.

The commit for the real fix records a pattern that points somewhere else. Orders stayed paid until the night after their charge. An import that runs every 30 to 60 seconds does not wait for night.

## The real cause ran at 3am

The real fix landed at 4:47pm. Its commit says the cause was found through Pulse, the app's monitoring dashboard. One Pulse panel lists the slowest database queries. The slowest one on the system belonged to a nightly job.

Before, from the payment status command:

```php
// Step 1: Reset to 'open' as baseline (cancelled orders also normalized)
$this->line('  [1/4] Setting baseline to open...');
DB::statement("UPDATE orders SET payment_status = 'open'");

// Step 2: Mark as 'invoiced' if linked to any invoice
$this->line('  [2/4] Marking orders linked to invoices as invoiced...');
DB::statement("
    UPDATE orders
    SET payment_status = 'invoiced'
    WHERE id IN (
        SELECT DISTINCT order_id FROM invoice_orders
    )
");
```

The first statement has no WHERE clause, the filter that says which rows to change. It set every order in the table to open. The import alone had brought in more than 400,000 of them. The steps after it rebuilt each status from invoices and from the old system's data.

A prepay card payment taken in the ERP has no invoice. It lives in its own table, and no step read that table. So those orders were set to open and nothing set them back.

The command is a backfill, a job that fills in a column from other data. It was written on April 12, seven weeks before go-live, during the import work. It was also wired in as the last step of the 3am QuickBooks invoice sync. Both pieces were in the first production release. The step runs whenever the 3am sync has pulled in a new invoice. Daytime syncs skip it. That is why an order stayed paid until the night after its charge.

## The fix

After, the same step:

```php
// Orders with ERP-recorded payments and NO invoice (prepay card /
// manual payments) are OWNED by the ERP payment flow — the invoice- and
// legacy-driven rebuild below knows nothing about them and was resetting
// every one of them to 'open' each night (the shipped-card-paid-orders-
// show-open corruption). They're excluded from every rebuild step and
// recomputed from order_payments at the end. Orders that have BOTH
// payments and invoices keep the invoice-driven logic, matching
// Order::recomputePaymentStatus.
$erpOwned = '(SELECT DISTINCT op.order_id FROM order_payments op
              WHERE op.order_id NOT IN (SELECT DISTINCT order_id FROM invoice_orders))';

// Step 1: Reset to 'open' as baseline (cancelled orders also normalized).
// WHERE clauses keep every statement to rows that actually change —
// the unfiltered full-table UPDATE was Pulse's slowest query and churned
// autovacuum for no reason.
$this->line('  [1/4] Setting baseline to open...');
DB::statement("UPDATE orders SET payment_status = 'open'
    WHERE payment_status != 'open' AND id NOT IN {$erpOwned}");
```

Orders that the ERP collected payment for, and that have no invoice, are now left out of every rebuild step. A new last step recomputes them from their own payments. Every statement touches only the rows that change.

There was no repair script. The commit says the damaged rows "self-heal on the first post-deploy nightly run". The job that broke them would fix them.

## What I took from it

**A guard that fires on good data is a report about the data.** The guard was wrong to block a shipped batch. But what it saw was real. A paid order looked unpaid. The hotfix made the error go away, and the real bug was still there.

**A backfill is written for one moment.** On April 12 the new system had not taken a real payment, so invoices and the old system were the whole picture. After go-live the ERP took payments of its own, and the job never learned about them.

**An UPDATE with no WHERE claims every row.** This one claimed rows it did not understand.

**A good story is not a cause.** The first theory fit the symptom. It did not fit the clock.

**The slow query and the wrong data were the same line.** A performance panel found a data bug.
