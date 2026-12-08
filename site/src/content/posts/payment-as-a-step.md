---
title: "Payment as a step in the order"
date: 2026-10-08
when: "October 8 to 20, 2026"
summary: "I asked for a hard rule: a prepay order cannot go live unpaid. The agent built it in one afternoon. Over the next twelve days it got in the way of real orders six times. The rule never changed. Every fix was a way through it."
chapter: "The ERP rewrite"
review: true
---

## The problem

We were moving most dealers to prepay. Only large accounts with terms stayed on invoice.

A rep would take a phone order for a dealer that was not theirs, hit submit, and move on. The Pay button lived on a different page, and the rep never opened it. The order sat as awaiting payment and nothing shipped. A week or two later the dealer called to ask where the part was.

On Thursday, October 8, I described the fix to the coding agent. One line carries it:

> There should always be a payment step.

It had to be a window in front of Submit, and not a checkbox.

## One afternoon

The agent came back with a plan. I answered:

> yes just knock it all out at once. its desperately needed

The first commit landed at 12:56pm. The fifth, at 1:27pm, put the payment window in front of Submit and was tagged as a release.

The agent made one design call that mattered. A pop-up alone could not hold, because a saved quote, an edited order, and the dealer API can all make an order live without that screen. So the refusal went into the service layer, the code under every screen. One function makes an order live, and every path calls it.

The gate as first written:

```php
    private function assertPrepaymentSettled(Order $order, ?PaymentDeferralReason $deferral, User $actor): void
    {
        if ($order->isSubmitted()) {
            return;
        }

        $order->unsetRelation('dealer');
        if (! ($order->dealer?->isPrepay() ?? false)) {
            return;
        }

        $owed = round((float) $order->grand_total - (float) $order->totalPaid(), 2);
        if ($owed <= 0.005) {
            // ...

            return;
        }

        $deferral ??= $order->payment_deferred_reason;

        if ($deferral === null) {
            throw new PrepaymentRequiredException($order, $owed);
        }

        // ...
    }
```

A prepay order with a balance now needed payment, or one of four recorded reasons. The usual one was that the rep had emailed the dealer a pay link. Those orders were chased, with the link sent again on days 1 and 3, the rep told on day 7, and the order cancelled on day 14.

There was no skip. That was the point. It was also the problem.

## Six breaks in twelve days

**1. Split orders, the same afternoon.** At 2:27pm I reported that an order with one part in stock and one on backorder errored out. The split review screen posted the order by itself and never asked for payment. The server refused it, correctly, and the rep got a raw error. The fix was committed ten minutes later.

**2. A dropped form key, October 12.** A teammate entered a card, got what looked like a validation error, and found an extra quote after each try. The card had never left the browser.

Before, from the order screen:

```ts
function submitWithPayment(payment: Record<string, any>) {
    (form as any).payment = payment;
    showPaymentStep.value = false;
    finishSubmit(true);
}
```

After, in the same file:

```ts
const form = useForm({
    // ...
    // The confirmation-step payment decision, filled in by submitWithPayment().
    //
    // DECLARED HERE OR IT IS NEVER SENT. Inertia's useForm builds its payload from
    // `Object.keys(defaults)` — assigning a key that was not in the initial object leaves it
    // reactive and visible locally but silently absent from the POST. That is exactly what
    // happened in production on 2026-10-12: the rep entered a card, the modal closed, the
    // card never left the browser, and the server refused the order as an unpaid prepay —
    // surfacing as a "validation error" with no mention of payment.
    payment: null as null | Record<string, any>,
});

// ...

function submitWithPayment(payment: Record<string, any>) {
    // Assigned to a DECLARED field (see the form defaults). The `as any` cast this used to
    // carry was the tell: it silenced the type error that was pointing at a key Inertia would
    // never serialise.
    form.payment = payment;
    showPaymentStep.value = false;
    finishSubmit(true);
}
```

The form sends only the fields it was declared with, and `payment` was not one. The agent's commit says three reps hit it inside an hour. It also carried a wrong count of leftover quotes, which the agent corrected twelve minutes later.

**3. The saved quote page, the same day.** Orders were still refused after that fix. A new log line showed what one browser had sent: a fulfillment type and nothing else. The page for a saved quote had never been given the payment window. The commit from day one said that path was covered. On the server it was. On the screen it was not.

**4. Cash at the counter, October 13.** I asked how to submit a will-call order, one the customer picks up, so I could take cash. Cash could only be recorded on a submitted order, and an order could not be submitted unpaid. The fix added cash as an option on will-call orders only. The server checks that too, because "the customer paid cash" is a claim nothing can verify.

**5. One cent, October 19.** A rep took cash for the total the pay window showed. I wrote:

> it leaves the order in awaiting payment because theres still a penny due.

The order page said $306.68. The pay window said $306.67. It was not two rounding rules. It was two different inputs. The subtotal was $282.00 and the tax rate 8.75%. In floating point, 282.00 times 0.0875 is 24.674999999999997. The server rounded to four decimals first, which recovers 24.675, and then to cents. The browser rounded once.

Before, from the order screen:

```ts
const taxTotal = computed(() => round2((subtotal.value + adjustmentsTotal.value - courtesyDiscount.value) * (taxRate.value / 100)));
function round2(n: number) { return Math.round(n * 100) / 100; }
```

After, the same line:

```ts
const taxTotal = computed(() => taxOn(subtotal.value + adjustmentsTotal.value - courtesyDiscount.value, taxRate.value / 100));
```

The helper it calls, in the shared money file:

```ts
// ...
export function taxOn(taxable: number, rate: number): number {
    if (! Number.isFinite(taxable) || ! Number.isFinite(rate)) {
        return 0;
    }

    return roundTo(roundTo(taxable * rate, 4), 2);
}

/**
 * PHP's `round()`, including the part of it that is easy to miss.
 *
 * Scaling a decimal by a power of ten lands just under the halfway point far more often than it
 * looks: 1.005 * 100 is 100.49999999999999, so a bare Math.round gives 1.00 where the server
 * gives 1.01. PHP corrects for this by rounding the scaled value to fifteen significant digits
 * before deciding, and without the same correction the two sides disagree by a cent on exactly
 * the values a human would write down.
 *
 * Half AWAY FROM ZERO, also like PHP — Math.round goes toward +Infinity, which would round a
 * negative adjustment line the wrong way.
 */
function roundTo(value: number, places: number): number {
    const factor = 10 ** places;
    const scaled = Number((value * factor).toPrecision(15));

    return (scaled < 0 ? -Math.round(-scaled) : Math.round(scaled)) / factor;
}
```

**6. PayPal, October 20.** A dealer who pays by PayPal could not submit at all. The window offered a saved card, a new card, or an emailed link. The fix added PayPal. The order submits under a fifth recorded reason, and the browser goes to PayPal to pay.

Minutes later I logged in as a dealer on staging. The window said no card gateway could be reached. The card form needed a staff-only endpoint, so no dealer could key a card. I spent the next hour there and had the window rebuilt as tabs, one option at a time.

## The gate never moved

The gate function at the last fix is the same as on day one, line for line. None of the six fixes changed the rule. Three were screens that failed to carry the payment to the server. Two were ways to pay that the window did not offer. One was a number worked out in two places.

On the server, the list of accepted payment modes grew from `saved,card,request` to `saved,card,request,cash,paypal`.

## What I took from it

**Put the rule where every path has to pass.** When a screen got it wrong, the server still refused the order. The failure was a stuck rep and an error message.

**A gate with no skip turns every missing option into a stopped sale.** Cash and PayPal each ran into it.

**Work out a number once.** The total was computed on the server and again in the browser. They agreed until they were a cent apart.
