---
title: "Go-live night, and the screen update that un-shipped 26 orders"
date: 2026-06-01
when: "June 1, 2026"
summary: "At midnight the new ERP replaced the old order system. Before 7am a live screen update had rolled back 26 real shipments. The cause was a quick fix I had accepted three weeks earlier without knowing why it worked."
chapter: "The ERP rewrite"
review: true
---

## The switch

I tagged the first production release at 11:08pm on Sunday, May 31. At midnight the new ERP took over orders, shipping, returns, and invoicing for Champion's dealers and staff. Dealers kept the same web address.

The old system was Classic ASP on SQL Server. The new one was Laravel and Vue. It had gone from an empty repo to that first release in nine weeks. I directed an AI coding agent through all of it, and I tested and reviewed what it built.

The first hours went the way I expected. The import had missed small things, and we fixed them one at a time. Some orders had no ship-to address. The pallet history had been read from the wrong table. A list of freight carriers came up empty. Each fix was a command that could be run twice without harm.

## The batch

Then the warehouse shipped its first real batch. It was 26 orders.

Each order made a FedEx label. Then each shipment disappeared. The labels existed, and the orders still said "not shipped". One of the server's workers was stuck for about 13 minutes.

## The cause was three weeks old

On May 13 I had been testing edit locks. When one person opens an order to edit it, everyone else should see that order locked in the shipping workbench. The live updates were not arriving.

The agent went through five designs in 36 minutes that morning. The fifth one worked. It sent each update right away, inside the same request, and not through the queue. The commit message was honest about it:

> Root cause not pinned, but switching to ShouldBroadcastNow restores sub-second delivery for both event types.

It also named the price. Each request would now wait about 50 milliseconds for the push. "Acceptable for UI realtime."

I accepted that.

On go-live night two things were true that had not been true in my test.

1. The push ran inside the database transaction that saved the shipment.
2. In production the server was set to send its pushes to the site's public address. From inside its own container that address looped back and never answered. Each push waited 30 seconds and then failed.

A failure inside a transaction rolls the transaction back. So the label was made, the push timed out, and the database forgot the shipment.

A screen update is cosmetic. Its only job is to refresh someone else's screen. That morning it undid real work.

There had been a warning, too. At 4:27am the health page showed the live update service as down. It was the same loop to the public address. We fixed the health check. We did not ask what else was using that address.

## The fix

The fix was tagged at 6:55am. It made three changes.

- A live update is sent only after the transaction commits.
- A failed update is logged and then ignored.
- The server sends its updates to the local service, with a 4 second limit in place of 30. The deploy script now checks that the service answers.

```php
class OrderRealtimeObserver
{
    /** Defer until the transaction commits so a broadcast can't roll it back. */
    public bool $afterCommit = true;

    private function broadcastQuietly(Order $order, string $reason): void
    {
        try {
            OrderUpdated::dispatch($order, $reason);
        } catch (Throwable $e) {
            Log::warning('OrderUpdated broadcast failed (ignored)', [
                'order_id' => $order->id,
                'reason' => $reason,
                'error' => $e->getMessage(),
            ]);
        }
    }
}
```

A new test goes with it. It swaps in a broadcaster that always fails, updates an order inside a transaction, and checks that the update is still there.

## What I took from it

**Nothing cosmetic runs inside a transaction that holds real work.** Notifications, live updates, and emails wait until the data is saved. If they fail, the data stays.

**"It works and I do not know why" is a debt.** The May 13 commit said so in plain words, and I let it through. The bill came on the one morning I could least afford it.

**A timeout is a decision.** Nobody chose 30 seconds. It was a default. A push that should take 50 milliseconds should give up in a few seconds at most.

**When you find one, look for the rest.** The same pattern was in two more places, the edit lock and the order save. I found them two weeks later, on June 15. I should have searched for the pattern that morning.
