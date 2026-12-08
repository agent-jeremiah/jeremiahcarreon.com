---
title: "Idempotency against a system that gives you no key"
date: 2026-08-13
when: "August 13 to September 28, 2026"
summary: "One sales receipt kept turning into two in QuickBooks. It was fixed twice in August, for two different causes. In September every record got the ERP's own id in a hidden QuickBooks field, and every request was checked against the schema before it was sent."
chapter: "The ERP rewrite"
review: true
---

## Doing it twice

An action is idempotent when doing it twice leaves the same result as doing it once. Press an elevator button five times and one elevator comes. Anything that records money needs that, because replies get lost and people press retry.

Many web services let you send your own key with each request. They will not run the same key twice.

The add request the ERP sent to QuickBooks Desktop carried no such key. In our setup QuickBooks also handed out the receipt number, so the ERP learned it only from the reply. If the reply was lost, the ERP could not tell "never arrived" from "arrived and saved".

The requests went out as XML through a small relay program on the QuickBooks machine. Background workers sent them, each taking jobs off a queue.

Years ago I wrote the old system's first push of invoices and purchase orders into QuickBooks. It went one way, and nothing came back.

## First fix: look before adding again

The agent's note from August 13 records my report. A sales receipt sat in the QuickBooks error list. I pressed retry. QuickBooks got a second receipt, and the error stayed on the list.

The push already had one guard. It skipped the add if the receipt had a QuickBooks id, or if the log held a successful add.

Before, from the sync service:

```php
public function pushSalesReceipt(SalesReceipt $receipt): array
{
    // Idempotency: never Add twice. Covers a stale error-log Retry (the
    // receipt synced later) AND a lost success response (QB committed but
    // the stamp never landed — recovered from the sync log).
    if ($existing = $this->alreadyPushedTxnId($receipt)) {
        if (blank($receipt->qb_txn_id)) {
            $receipt->update(['qb_txn_id' => $existing, 'qb_synced_at' => now(), 'qb_last_error' => null]);
        }

        return ['txn_id' => $existing, 'raw' => null];
    }

    // ... load the orders, build the lines, send the SalesReceiptAdd
}
```

That guard was blind in one case. If QuickBooks saved the receipt and the reply never came back, there was no id and no success in the log.

The fix was to probe and adopt. When an earlier try had ended in a timeout or a relay error, the push first asked QuickBooks for a receipt with the same customer and memo, dated within two days. If one was there, the ERP adopted it.

After, the block the agent added below the first guard:

```php
// Retry-after-ambiguous-failure guard. A prior Add that died on a
// transport timeout / relay HTTP error may have COMMITTED in QuickBooks
// before the response was lost — leaving no qb_txn_id stamp and no
// success log, so alreadyPushedTxnId() can't see it and a Retry would
// post a duplicate. Ask QB directly and adopt the committed receipt.
if ($adopted = $this->findCommittedSalesReceiptAfterAmbiguousFailure($receipt)) {
    $receipt->update(array_filter([
        'qb_txn_id' => $adopted['txn_id'],
        'qb_synced_at' => now(),
        'receipt_no' => $adopted['ref_number'] ?: $receipt->receipt_no,
        'qb_last_error' => null,
    ], fn ($v) => $v !== null));
    // ... close the open error rows for this receipt

    return ['txn_id' => $adopted['txn_id'], 'raw' => null];
}
```

An hour and a half later the same guard covered credit memos, payments, vendor bills, and purchase orders.

## Second fix: one worker at a time

The duplicates kept coming. By August 31 accounting had brought me pairs of receipts and wanted to delete the extras. I told them to hold off. The ERP was linked to the newer receipt of each pair. The older one was probably already in a bank deposit.

I asked the agent for a list of the pairs that were safe to delete, and we cleaned them up one at a time. My prompts that evening name eight pairs.

The agent traced these to a different cause. Two workers had picked up the same receipt seconds apart. Both ran the checks before either had saved an id, so both passed. Both added.

At 6:43pm I wrote:

> i do believe we definitely need the idempotency guard to prevent duplicate in the future

Five minutes later the agent committed a lock, a marker that only one worker can hold at a time. Each receipt got its own. A second worker had to wait, then read the receipt again, see the id the first had saved, and stop.

After, the same function with the lock around it:

```php
public function pushSalesReceipt(SalesReceipt $receipt): array
{
    // Serialize concurrent pushes of the SAME receipt. The idempotency +
    // ambiguous-retry adoption below only catch a SEQUENTIAL retry; when two
    // queue workers ran this push at the same time they BOTH cleared those
    // checks before either SalesReceiptAdd committed, so both posted and
    // QuickBooks minted two receipts (one ERP receipt → two QB TxnIDs). A
    // per-receipt lock makes the second wait, re-read under the lock, and
    // adopt the first's committed txn instead of Adding again. On lock
    // timeout we throw so the job simply retries later — never duplicates.
    return Cache::lock('qb:sr-push:'.$receipt->id, 120)->block(15, function () use ($receipt) {
        // A concurrent push may have just stamped the txn — re-read so the
        // idempotency check below sees the freshest state.
        $receipt->refresh();

        return $this->pushSalesReceiptLocked($receipt);
    });
}
```

Probe and adopt covers one try after another. The lock covers two tries at once. The test that shipped with it runs the push twice in a row. It does not race two workers.

## September: an id of our own inside QuickBooks

The probe was still a guess. For a receipt it matched on customer and memo. On September 26 I came back to it.

> It needs to be handled on our side and not the relay.

I asked whether QuickBooks had a hidden field that a person at the desktop could not change. It does. `ExternalGUID` appears only in the XML, never on screen, and it can be set only when a record is created.

The plan still had a table of keys in it. I asked:

> do we even need an idempotency key table or can we just use the ERP's UUID

We did not. The ERP's ids are UUIDs, long random ids, and they already fit the field's format. So each record now carried its own ERP id into QuickBooks. On a retry the stamp gave one of three answers.

The check, from the sync service:

```php
private function guidVerdict(array $candidate, ?string $entityId): string
{
    $stamped = trim((string) ($candidate['ExternalGUID'] ?? ''));

    if ($stamped === '' || $stamped === '0' || $entityId === null || $entityId === '') {
        return 'unknown';
    }

    $normalise = static fn (string $g): string => mb_strtolower(trim($g, "{} \t\n\r"));

    return $normalise($stamped) === $normalise($entityId) ? 'ours' : 'theirs';
}
```

Ours means adopt it. Theirs means leave it alone, however close the match looks. Unknown means the record is older than the stamp, so the old matching still runs.

A schema check came first. I kept this work on a staging copy of the books. There the agent sent test requests with elements out of order. QuickBooks sent no error back. It dropped the session, and once it raised a dialog box that blocked everything until I dismissed it on that machine. Now every request is checked against Intuit's schema first. A generated map of element order for 205 request types puts the stamp in its place.

That work also turned up a third way to make a duplicate. The log row was written before the request went out. If a worker died mid-request, the row stayed at "pending" with no error, and the probe was skipped. Now a pending row older than 600 seconds counts as unknown.

## What I took from it

**"What if it runs twice" and "what if it runs twice at once" are different questions.** Each got its own fix.

**A lost reply is an unknown, not a failure.** The answer is to go and look, never to send again.

**Put your own id in the other system if it will take one.** Matching on a memo is a guess. An id is an answer.

**An error list should show only what is still wrong.** A stale row with a retry button is how a duplicate gets made.
