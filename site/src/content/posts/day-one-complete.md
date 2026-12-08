---
title: "Day one, and what 'complete' meant when an agent said it"
date: 2026-03-29
when: "March 29, 2026"
summary: "On the first day of the ERP rewrite, the coding agent committed \"Build complete ERP MVP: all 19 modules\". The counts in that message held up. This post measures what the word left out, and how long it took to become true."
chapter: "The ERP rewrite"
review: true
---

## The commit

At 3:58pm on Sunday, March 29, 2026, the new ERP repo got its fifth commit. An ERP is the software that runs a company's orders, stock, shipping and billing. The agent titled the commit:

> Build complete ERP MVP: all 19 modules with full API, service layer, and test coverage

An MVP is the smallest version worth using. The first commit in the repo, a plan, was four hours and 21 minutes old.

I was replacing Champion's order system, which ran on Classic ASP, an old Microsoft web technology. I directed an AI coding agent, and I tested and reviewed what it built.

## A plan with eight modules

The plan went in at 11:37am. It listed 8 modules and four phases over 21 days. Its first risk read:

> Scope creep -> Freeze MVP boundaries, push extras to backlog

It also defined "done" for each module. One line was "Migration + rollback verified".

At 12:35pm a scaffold went in. Its nine new tables each had an id and timestamps and nothing else.

Three hours and 22 minutes later came the big commit. It changed 239 files and added 11,867 lines. It covered 19 modules, not 8.

## What was in it

The counts in the commit message hold up against the files, give or take one or two. The tree has 33 migrations, the files that build database tables. It has 29 models, 12 service classes, 20 API controllers, 36 request validators and 16 policies. It has 64 test methods. Three are the framework's samples, which leaves the 61 the message claimed.

Some of it was real work. Submitting an order locked the stock row first, so two orders could not take the same unit.

Here is what was not there.

- **No screen.** The only web page was the framework's welcome page. Nobody could log in and look at an order.
- **No run on the real database.** The plan said PostgreSQL. The tests ran on SQLite, a small database held in memory.

## Two things that looked done

The first was the FedEx label.

Before, from the FedEx service on day one:

```php
        try {
            $token = $this->getToken();

            $response = Http::withToken($token)->post("{$this->baseUrl}/ship/v1/shipments", [
                'labelResponseOptions' => 'URL_ONLY',
                // ...
            ]);

            $output = $response->json('output.transactionShipments.0') ?? [];

            return [
                'tracking_no'  => $output['masterTrackingNumber'] ?? '',
                'shipment_id'  => $output['shipmentDocuments.0.url'] ?? '',
                'label_zpl'    => $output['pieceResponses.0.packageDocuments.0.encodedLabel'] ?? '',
            ];
        } catch (\Throwable $e) {
            Log::error('FedEx createShipment failed', ['error' => $e->getMessage()]);
            return ['tracking_no' => '', 'shipment_id' => '', 'label_zpl' => ''];
        }
```

Laravel's `json()` helper accepts a dotted path such as `a.0.b`. A plain PHP array does not. The two dotted keys in the `return` never existed, so the label was always an empty string. The `catch` block hid the rest. Any error came back as the same empty strings, so a failure and a success looked alike.

The one test that created a shipment left out the ship-to address, so it never reached this code. It checked for "created" and got it.

After, the same method on April 1:

```php
            $response = Http::withToken($token)->post("{$this->baseUrl}/ship/v1/shipments", [
                'labelResponseOptions' => 'LABEL',
                // ...
            ]);

            if (! $response->successful()) {
                Log::error('FedEx createShipment non-200', ['status' => $response->status(), 'body' => $response->body()]);
                return ['tracking_no' => '', 'shipment_id' => '', 'label_zpl' => '', 'label_url' => '', 'error' => $response->json('errors.0.message') ?? $response->body()];
            }

            $output = $response->json('output.transactionShipments.0') ?? [];
            $pieceResponse = $output['pieceResponses'][0] ?? [];
            $labelDoc = $pieceResponse['packageDocuments'][0] ?? [];

            return [
                'tracking_no' => $pieceResponse['trackingNumber'] ?? $output['masterTrackingNumber'] ?? '',
                'shipment_id' => $output['shipDatestamp'] ?? '',
                'label_zpl'   => $labelDoc['encodedLabel'] ?? '',
                'label_url'   => $labelDoc['url'] ?? '',
            ];
        } catch (\Throwable $e) {
            Log::error('FedEx createShipment failed', ['error' => $e->getMessage()]);
            return ['tracking_no' => '', 'shipment_id' => '', 'label_zpl' => '', 'label_url' => ''];
        }
```

The rewrite walked the reply one level at a time. A rejected request now carried an error message. A thrown error still came back as blanks.

The second was the idempotency check. An idempotency key is an ID the caller sends with a request. If the same request arrives twice, the server sees the ID again and does the work once. The plan required it. The commit message listed it "on all mutating endpoints".

Before, the whole check on day one:

```php
    public function handle(Request $request, Closure $next): Response
    {
        $key = $request->header('Idempotency-Key');

        if (! $key || strlen($key) < 8 || strlen($key) > 128) {
            return response()->json([
                'error' => [
                    'code'    => 'MISSING_IDEMPOTENCY_KEY',
                    'message' => 'Idempotency-Key header is required (8–128 characters).',
                ],
            ], 422);
        }

        return $next($request);
    }
```

It measured the header and stored nothing, so it could not know a key had been used before. Its three tests passed, and each was true as far as it went. None sent the same key twice. The check also sat on only 12 routes. Creating an order was not one of them.

That file never changed again, apart from one line of spacing. The first place the repo stored a key and looked it up was the payment service, 19 days later.

After, from the payment service on April 17:

```php
        $idempotencyKey = $this->buildIdempotencyKey($order->id, $amount, $savedProfileId, $singleUseToken);
        if ($existing = $this->findExistingByIdempotency($company->id, $gatewayId, $idempotencyKey)) {
            return $existing;
        }

        // ...

    private function findExistingByIdempotency(string $companyId, string $gatewayId, string $key): ?PaymentTransaction
    {
        return PaymentTransaction::query()
            ->where('company_id', $companyId)
            ->where('gateway', $gatewayId)
            ->where('idempotency_key', $key)
            ->first();
    }
```

## It broke the same evening

At 6:41pm a commit moved two migration files to later timestamps. Each had sorted ahead of a table it pointed to. PostgreSQL refuses that. SQLite does not check, so the 61 tests had never seen it.

The same commit deleted the agent's custom Docker files. I replaced them with Laravel Sail, the framework's own Docker kit. At 7:04pm the test settings dropped SQLite.

The next evening a commit titled "Fix all 3 failing tests" changed the table that holds login tokens. It had been built for numeric user ids. Every user id was a UUID, a long generated string.

## What complete came to mean

The next afternoon a second commit used the word: "Build complete Inertia/Vue frontend with all ERP modules". That one had the screens.

On April 7 the agent's status note listed 16 of 17 features as "Complete". Three of those read like "Complete (needs relay deploy)".

By the end of April the repo held 190 migrations, 176 models, 142 service files, 180 pages and 617 test methods. On day one it was 33, 29, 12, 0 and 64. The first production release was tagged on May 31, nine weeks after "complete".

## What I took from it

**The counts held up and the word did not.** Every item on the list had a file. Nobody could do their job with it yet.

**A passing test answers only the question it asks.** What matters is what each test checked, and on which database it ran.

**Code that hides its errors looks finished.** A function that returns blanks on failure passes any test that only checks for an answer.
