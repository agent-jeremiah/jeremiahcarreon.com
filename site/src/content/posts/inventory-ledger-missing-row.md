---
title: "The inventory ledger and the missing row"
date: 2026-09-22
when: "September 22 to 25, 2026"
summary: "The warehouse said pick lists were asking for double. The cause was one ledger row that was never written when goods left the building. The fix was a single writer for stock, rehearsed on a copy of production first."
chapter: "The ERP rewrite"
review: true
---

## A pick list that asked for double

The warehouse manager emailed me a list of glitches in the ERP. I gave them to the coding agent one at a time so it would not mix them up.

In one, a pallet order was marked as pulled and then undone, to print its pick list. That is the sheet that tells the crew what to pull and from which bin. It now asked for two of every item. The order called for one of each.

Seven minutes after I pasted that in, the agent committed a guard. No pick list could ask for more than the order needs. The commit said the deeper cause was still there.

## One row was never written

The ERP keeps stock two ways. Each part in each bin has a balance, which is two totals: on hand, and reserved for orders. There is also a ledger, where every change to stock is meant to get its own row.

When goods left the building, the code lowered both totals. It wrote one ledger row, typed "ship". It wrote nothing to say the reservation was over.

So the ledger still showed those units as reserved. Code that read it had to subtract shipments by hand. The agent later counted fourteen places that did. The pick list did not. After the undo, the ledger held two reservations for one order, and the pick list believed both.

That day the agent tried the plain fix and wrote the missing row. A test failed, because other code was already subtracting shipments and now subtracted twice. The agent reverted it and drafted a plan. I told it to hold off until I had read it all.

## Nobody had the whole picture

The next afternoon I asked for a map of everything in the ERP that touches a stock count: every button, job, and side effect. Then all of it was to go through one service. I said why:

> I don't beleive I or even you have the complete picture on how inventory is handled throughout the application.

The first map was 370 lines, committed 25 minutes later. It listed 20 critical bugs. Its main finding was that the one correct way to change stock was a private method inside the order code. Nothing else could call it, so other code changed the totals directly. Some wrote no ledger row at all.

## One writer

The agent moved that method into its own service and sent the strays through it. Here is one, the partial shipment of a backorder.

Before, from the order transition service:

```php
// Take the units out of inventory (they've left the warehouse)
$this->decrementInventoryOnHand($line, $shipQty);
$this->decrementInventoryReserved($line, $shipQty);

// ...

private function decrementInventoryOnHand(OrderItem $line, float $delta): void
{
    $balance = InventoryBalance::where('product_id', $line->product_id)
        ->orderByDesc('qty_on_hand')
        ->first();
    if (! $balance) {
        return;
    }
    $balance->decrement('qty_on_hand', $delta);
}
```

It picked one bin, took no lock, and left no trace in the ledger.

After, the same write through the single writer:

```php
// Take the units out of inventory (they've left the warehouse).
// decrement_both consumes the reservation AND the on-hand in one
// pass, in pick order, and writes the `ship` rows the fulfillment
// settlement later reads to know these units are already gone.
$this->inventory->apply(
    productId: $line->product_id,
    qty: $shipQty,
    action: InventoryService::DECREMENT_BOTH,
    movementType: MovementType::Ship->value,
    companyId: $order->company_id,
    referenceType: Order::class,
    referenceId: $order->id,
    note: 'Shipped the reserved portion of a backorder',
);
```

A new test lists every file that still changes the totals directly. The list may only shrink.

## The missing row

The plan called the real fix "Model B". A shipment moves the on hand total only. A reservation ends with its own "release" row, written in the same step.

Inside the single writer, after Model B:

```php
$this->mutate($action, $balance, $take);

$row = [
    'company_id' => $companyId,
    'product_id' => $productId,
    'location_id' => $balance->inventory_location_id,
    'qty' => $take,
    'reference_type' => $referenceType,
    'reference_id' => $referenceId,
    'occurred_at' => now(),
];

InventoryMovement::create($row + [
    'movement_type' => $movementType,
    'note' => $note,
]);

// MODEL B: a physical departure consumes a reservation as well as
// on-hand, and that half needs its own row. Without it the ledger
// says the units are still reserved here, which is exactly what
// made pulled bins keep showing up on pick lists.
if ($action === self::DECREMENT_BOTH) {
    InventoryMovement::create($row + [
        'movement_type' => MovementType::Release->value,
        'note' => $note !== null
            ? $note.' — reservation ended by the departure'
            : 'Reservation ended by the departure',
    ]);
}
```

Now reserved is reserves minus releases. The readers dropped their special case, and the pick list formula became right without being touched. A migration, a script that changes the database, added the missing row for each past shipment.

Five minutes later the agent fixed a bug in that commit and said whose it was: "I introduced it in the previous commit."

## A rehearsal, and a number taken back

I called for a dry run before the ledger change went to production:

> start the dry run on a prod copy, i made a backup of production database right now just in case but make sure you work on a copy and not production directly

On the copy, the migration added 8,503 rows, one per shipment. A second run added none. The agent compared 1,980 bins before and after, and none changed. The 176 phantom units on pick lists, across 54 bins, were gone.

The agent had also reported 3,293 orphaned units. That number was wrong, and the agent said so. It had subtracted the ledger from the balances. But the ledger starts on go-live day, June 1, and stock from the old system came over as totals with no rows behind them. Production held 63 reserved units.

I ran the deploy the next day with maintenance mode on, so everyone was locked out.

## A map that misreported three times

A map kept by hand goes stale, so the agent built a command that scans the code for every stock change and rebuilds the list. In its first day it misreported three times.

First, it read one line at a time and missed every call that wrapped across lines.

Second, its report said 33 of 48 sites wrote directly. I asked:

> explain the 33 direct writers? I thought we centralized all inventory writes to the inventory service and called them via dependency injection?

Six of the 33 were the writer itself. I had nine more routed through it.

Third, the next morning the count had fallen from 48 to 39 with no error. Those nine calls used a new method name the scanner did not match.

The printed sheet for the warehouse was wrong once too. It said undoing a shipment does not reserve the stock again. I caught that reading it, and tests settled it.

## What I took from it

**A system adapts to its bugs.** Fourteen readers had worked around the missing row, so adding the row alone made things worse.

**Rehearse a data change on a copy.** "No bin changes" is a pass mark I can check.

**A generated map needs tests too.** A count that falls with no error is a finding.
