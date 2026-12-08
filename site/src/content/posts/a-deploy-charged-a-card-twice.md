---
title: "A deploy charged a card twice"
date: 2026-11-11
when: "November 11 and 12, 2026"
summary: "A deploy restarted the app while a card charge was in flight. The processor approved it one second later and the ERP never saved it, so a retry charged the card again. The fix writes a row before every charge and asks the processor before any retry."
chapter: "The ERP rewrite"
review: true
---

## Two charges on one order

On Thursday, November 12, I was closing the card batch from the day before. A batch is one day of card payments, settled together. One order had two charges on it, for the same amount and about 30 seconds apart.

The ERP showed one payment on that order. The card processor showed two.

I asked the coding agent how this happened. I had directed an AI agent through the whole ERP, and I tested and reviewed what it built.

## One second

The agent read the production logs and the processor's records. The cause was a deploy, the step that puts a new version of the app on the live server. I had run one in the middle of the day.

Here is November 11 in Pacific time, from the agent's timeline.

- **12:35:16.** The deploy restarted the app. A rep had just submitted an order with a card payment. The restart killed that request while it waited for the processor.
- **12:35:17.** The processor approved the charge. Nothing was left to save it.
- **12:35:32.** The rep submitted again, with no payment attached. It was refused.
- **12:35:51.** The rep submitted a third time, with the card. It was charged again.

The ERP saved only the last charge. Its duplicate check looked only at charges it had saved, so the first one was invisible. It did have code to ask the processor after a timeout. That code never ran, because the whole process was dead.

One of the two charges was refunded on the afternoon I found them.

The agent checked all 98 orders charged since November 5 against the processor. This was the only charge the ERP had missed.

It also owned a mistake. On every release it had told me the deploy was safe with no downtime. That flag only skipped maintenance mode. Every deploy still restarted the app and killed any request in flight. The agent counted 18 such restarts since November 8.

## Two questions

The agent's first plan was to mark the order as "charge in flight" in Redis before calling the processor. Redis is a fast store that holds its data in memory. I wrote back:

> yes build all three fixes but you mentioned using Redis and i'm pretty sure that it gets restarted in the deploy script so woulddnt that record get lost on the restart too?

The deploy script did not restart Redis. But Redis can lose its data when the whole server reboots. The agent moved the record to Postgres, the main database.

Four minutes later I sent a second question.

> why would there be other charge paths? Shouldn't the charge function be a single function that gets injected or called from everywhere else?

There was a single function. Every card charge ended in `charge()` on the gateway, the one class that talks to the processor. But eight places called it. Four were in the payment service. Four were controllers, the code behind a page, and they went straight to the gateway. The agent's first version had guarded only the service and would have missed those four. It scrapped that version and put the guard inside `charge()`.

The fix was tagged at 4:09pm, 31 minutes after my first message.

## The fix

**Write a row before the charge.** Before `charge()` calls the processor, it saves a row that says which order, how much, and when. The row is committed first, so it survives if the app dies. This is a write-ahead record. You write down what you are about to do before you do it.

**Ask before a retry.** Saving the payment closes the row. If the next charge for the same order finds a row still open, the earlier try never finished. So the gateway asks the processor what it holds for that order before it charges anything.

**Refuse when unsure.** If the processor holds an approved charge for the same amount, and the ERP never saved it, that charge becomes the result. The card is left alone. If it holds nothing, the charge goes ahead. If it holds a charge for a different amount, or it cannot be reached, the ERP charges nothing and says so.

Before, from the gateway's charge function:

```php
        try {
            $response = $client->authorize($body);
        } catch (RequestException|ConnectionException $e) {
            // ...
            return $this->gatewayErrorResult($request->amount, $body, $e);
        }
        $result = $this->buildChargeResult($request->amount, $body, $response);
```

After, the same spot:

```php
        // Write-ahead: an earlier charge for this order whose answer never got saved is found
        // and handed back instead of charging the card again (see InterruptedChargeGuard).
        $reference = $body['orderid'] ?? null;
        $attempt = null;
        if ($this->interruptedCharges && filled($reference)) {
            $earlier = $this->interruptedCharges->before($company, self::ID, (string) $reference, $request->amount, $body,
                fn () => $this->approvedChargesForReference($company, (string) $reference, $request->amount));
            if ($earlier !== null) {
                return $earlier;
            }
            $attempt = $this->interruptedCharges->open($company, self::ID, (string) $reference, $request->amount);
        }

        try {
            $response = $client->authorize($body);
        } catch (RequestException|ConnectionException $e) {
            // ...
            return $this->gatewayErrorResult($request->amount, $body, $e);
        }
        $result = $this->buildChargeResult($request->amount, $body, $response);
        if ($attempt) {
            $this->interruptedCharges->answered($attempt, $result);
        }
```

The part of the new guard that decides:

```php
    public function before(Company $company, string $gateway, string $reference, Money $requested, array $body, Closure $approvedChargesAtGateway): ?GatewayResult
    {
        $open = PaymentChargeAttempt::query()->openFor($company->id, $gateway, $reference)->orderBy('started_at')->get();
        if ($open->isEmpty()) {
            return null;
        }

        try {
            $approved = $approvedChargesAtGateway();
        } catch (\Throwable $e) {
            // ...
            return $this->refusal($gateway, $requested, $body, 'An earlier charge for this was interrupted, and the card processor could not be reached to check whether it went through. Nothing was charged — try again in a minute.');
        }

        $unrecorded = array_values(array_filter($approved, fn (GatewayResult $r) => $r->externalTxnId !== null
            && ! PaymentTransaction::where('company_id', $company->id)->where('gateway', $gateway)
                ->where('external_txn_id', $r->externalTxnId)->exists()));

        if ($unrecorded === []) {
            $open->each(fn (PaymentChargeAttempt $a) => $a->resolve(PaymentChargeAttempt::RESOLVED_NOT_CHARGED));

            return null;
        }
        // ...
        // Hand the found charge back as this charge's result; the attempt closes when it's saved.
        $open->last()->forceFill(['external_txn_id' => $match->externalTxnId, 'recovered' => true])->save();
        // ...
        return $match;
    }
```

And the hook that closes the row, a small function that runs each time a payment is saved:

```php
    /**
     * A saved charge closes the write-ahead attempt the gateway opened for it. A hook, because
     * eight different paths save charges and a ninth will come along.
     */
    protected static function booted(): void
    {
        static::created(fn (self $txn) => app(InterruptedChargeGuard::class)->recorded($txn));
    }
```

Nine tests went in with the guard. On one run eight of them failed, because the framework had built the gateway with no guard at all. The agent fixed how the gateway is built.

The release carried two smaller fixes as well.

## What it does not cover

The guard needs an order reference to ask the processor about. Some of the eight callers send none. They charge the way they did before.

And every deploy still restarts the app. The agent's advice was to deploy this release at a quiet time, because its own restart was not protected.

## What I took from it

**"Approved" and "saved" are two moments.** A card charge is now written down before the call, not after.

**Ask before you retry.** The processor knew the answer the whole time. Nothing asked it.

**When unsure, refuse.** A rep who has to try again in a minute is a small cost. A second charge on a customer's card is not.

**Put the guard at the one door.** A check in each caller covers the callers you remember. A check inside the function they all reach covers the next one too.
