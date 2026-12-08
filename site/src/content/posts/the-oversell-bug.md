---
title: "The oversell bug"
date: 2026-07-09
when: "July 7 to 9, 2026"
summary: "I changed the rule for when stock leaves the books. Thirty hours later I had broken it five ways by hand. The worst one was simple. Opening the edit screen on an order created stock that did not exist."
chapter: "The ERP rewrite"
review: true
---

## The rule I changed

The ERP keeps two numbers for every part. On hand is what sits in the bins. Reserved is what open orders have claimed. What is left is what a dealer sees as available.

Five weeks after go-live, one odd order showed that those numbers could not be trusted. It had been paid, voided, edited, and paid again. It shipped, and its stock never left the books. A count on production found 179 shipped orders still holding 850 reserved units, with on hand overstated to match.

The cause was a split rule. Dealers on invoice terms had stock deducted at submit. Prepay dealers, who pay before an order ships, had it reserved at submit and deducted at payment.

On Tuesday, July 7, I decided on one rule. Every order reserves at submit. On hand drops only when product leaves the building: a pallet pull, a coating pull, a will-call pull, or a shipment. A payment never touches stock. The agent committed it at 6:45pm with all 1,644 tests passing.

The next afternoon an audit command measured the other half of the damage. Production carried 830 units on the books that were not in the bins. Each one was a unit a dealer could order and the warehouse could not find. That is an oversell.

## Five ways in one night

The first fix to the new rule landed thirty hours after the rule did. In between, I tested it by hand on staging, the test copy of the system.

The commit bodies record five things I found.

1. Open the edit screen on an order whose stock was already deducted. Stock appeared.
2. Cancel an order, then click Undo. Stock vanished.
3. Open the edit screen on an order that held the last unit of a part, then back out. Three open orders ended up against that one unit.
4. Ship an order, then undo the shipment. The label was voided and the stock stayed gone.
5. Cancel an order after it shipped. Reserved dropped below zero.

Seven commits landed between 12:44am and 2:06am on Thursday. Four of them fixed my five.

## The edit screen was making stock

The first find was the worst.

Before, from the order controller. This ran every time someone opened the edit screen on a submitted order:

```php
// Editing a submitted order: release the existing reservations so
// stock checks in the wizard are accurate. Status stays 'submitted'
// — the entity lock protects concurrent access, and the wizard's
// Submit Order button is the only save path, which re-reserves.
if ($order->isSubmitted()) {
    $this->orderService->reverseInventory($order);
}
```

That plan works for an order that has only reserved stock. But `reverseInventory` did more than release a hold.

Before, from the order service. If the order's stock had already been deducted, the reversal put it back on hand:

```php
/**
 * Reverse inventory changes for a submitted order (before editing).
 */
public function reverseInventory(Order $order): void
{
    DB::transaction(function () use ($order) {
        // ...
            if ($entry['shipped'] > 0) {
                $balance->increment('qty_on_hand', $entry['shipped']);
                InventoryMovement::create([
                    'company_id' => $order->company_id,
                    'product_id' => $entry['product_id'],
                    'location_id' => $entry['location_id'],
                    'movement_type' => 'receive',
                    'qty' => $entry['shipped'],
                    'reference_type' => Order::class,
                    'reference_id' => $order->id,
                    'note' => 'Reversed: returned to original location',
                    'occurred_at' => now(),
                ]);
            }
        // ...
```

Saving the edit reserved the units again. Nothing deducted them a second time. So every edit of a deducted order raised on hand by that order's quantities, and the number stayed raised.

The commit body says I reproduced it "with nothing but the Edit button". That call had been in the edit path since March 30, the second day of the repo. Production had run it since go-live.

After, the same lines at 12:44am:

```php
// Editing a submitted order: release the existing RESERVATIONS so the
// wizard's stock math is honest. Never a full inventory reversal —
// that resurrected already-deducted (shipped/pulled/paid) stock onto
// the shelf as phantom sellable inventory on every edit.
if ($order->isSubmitted()) {
    $this->orderService->releaseOutstandingReservations($order);
}
```

The note on that release read: "Deploy ASAP: every edit of a deducted order mints stock until this lands."

## The first fix had a hole

The new code still released the hold when the screen opened. That was find number three.

At 1:33am the agent took the inventory call out of the edit screen and left a comment in its place. The release moved into the save, inside one transaction. A transaction is a group of database changes that all land or all fail together.

After the second fix, from the order service:

```php
return DB::transaction(function () use ($order, $actor, $fulfillmentType, $suppressConfirmation, $splitOptions) {
    // Edit-save (re-entrant submit): the wizard HELD the reservation
    // through the edit — release it here, inside this transaction,
    // immediately before re-committing. Atomic: no other request can
    // observe the released-but-not-recommitted state.
    if ($order->isSubmitted()) {
        $this->releaseOutstandingReservations($order);
    }

    // ...
```

Opening the edit screen now changes nothing.

## A constraint and a contract

After my five, the agent audited the four reversal paths I had not tried. Three were broken too: undoing a pallet pull, stepping back in the coating queue, and closing a return.

The last commit of the night, at 2:06am, did two things.

The first was a CHECK constraint, a rule the database enforces on every write. Reserved can never go below zero.

After, from the new migration:

```php
public function up(): void
{
    $negatives = DB::table('inventory_balances')->where('qty_reserved', '<', 0)->get();
    foreach ($negatives as $b) {
        DB::table('inventory_movements')->insert([
            // ...
            'movement_type' => 'reserve_reconcile',
            'qty' => -$b->qty_reserved,
            'note' => 'Negative reserved clamped to 0 (constraint migration)',
            // ...
        ]);
        DB::table('inventory_balances')->where('id', $b->id)->update(['qty_reserved' => 0]);
    }

    DB::statement('ALTER TABLE inventory_balances ADD CONSTRAINT inventory_balances_reserved_non_negative CHECK (qty_reserved >= 0)');
}
```

Every negative reserved count that week had been a bug that quietly inflated available stock. Now the same bug fails at the moment it happens. The commit records the proof: "a negative write is refused".

The second was a written contract at the top of the order service. It states one invariant and a fixed list of verbs for moving stock.

After, from the order service:

```php
final /*
|--------------------------------------------------------------------------
| THE INVENTORY CONTRACT — read before touching any flow that moves stock
|--------------------------------------------------------------------------
|
| One invariant: ON-HAND CHANGES ONLY AT PHYSICAL EVENTS (a container is
| received, a bin is counted, product physically departs — pallet Mark
| Pulled, coat Pull, will-call pull/pickup, shipping). Nothing else — not
| submission, not payment, not editing, not undo — may move qty_on_hand.
|
| ...
|
| Speak these verbs — never compose raw movements in a flow:
|
| ...
|   releaseOutstandingReservations
|       Free an order's net reservations only (edit-save recommit does this
|       atomically inside submit()). NEVER receives deducted stock back.
| ...
|   reverseInventory
|       FULL return to shelf: cancel, force-delete, shortage-at-pick, and
|       the inventory half of ship/pull undo. Receives deducted stock back
|       and releases what's still reserved (ship rows consume reservations —
|       the math nets them; don't 'fix' that).
| ...
*/ class OrderService
```

The commit says the list is there so new flows "pick from the menu instead of improvising the semantics".

## What I took from it

**A new rule breaks the undo paths first.** The new model's tests covered the forward steps: submit reserves, a pull deducts. Every one of my five was in an edit, a cancel, or an undo. Eight regression tests were added that night.

**Click like someone who wants it to break.** The test suite was green on Tuesday evening. The Edit button was not.

**A repaired number is a clue.** On Wednesday afternoon a repair command reset negative reserved counts to zero. Its commit named the edit screen as one source. The edit screen was left alone for eight more hours.

**Make the database refuse the bad state.** With the constraint, the wrong write fails loudly at the line that made it.

**The night did not find everything.** Picklists printed double quantities later that morning. A will-call pickup with no pull before it skipped its deduction until July 23.
