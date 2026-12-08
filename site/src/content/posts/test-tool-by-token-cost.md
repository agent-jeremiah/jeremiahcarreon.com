---
title: "Choosing a test tool by what it costs the agent to read"
date: 2026-05-01
when: "May 1 to 8, 2026"
summary: "Twice I hit the usage limit on my AI plan because a browser test tool was feeding whole pages to my coding agent. I had it removed and went back to a tool that prints pass or fail. Within a week the new tests found three real bugs."
chapter: "The ERP rewrite"
review: true
---

## The setup

In the spring of 2026 I was directing an AI coding agent through a rewrite of Champion's ERP, the system that runs orders, shipping, returns, and invoicing. The agent wrote the code and the tests. I tested the screens and reviewed what it built.

A browser test opens a real browser, clicks through a page, and checks what shows up. On April 3 ours were moved from Laravel Dusk, the browser test tool for our PHP framework, to Playwright, a well-known tool for the same job.

The commit reported 77 passed, 39 skipped, and 0 failed, on a desktop, a tablet, and two phones.

## What a click cost

Playwright was in my setup in two forms. One was a folder of test files that ran from the command line. The other was a plug-in, called an MCP server, that let the agent drive a browser itself. After each click the plug-in sent the agent a text copy of the whole page.

An agent reads in tokens, which are small pieces of text. My plan had a limit on them. One screen of an ERP is a lot of text.

I hit the plan limit twice. The agent's note says it was two sessions in a row.

On May 1 Playwright came out: the test folder, the config, six npm scripts, and the package. On May 2 Laravel Dusk went back in. Dusk runs from the command line and prints pass or fail. The page never reaches the agent.

The agent wrote a testing doc that day. This table is from it. DOM means the page's structure as the browser holds it.

| Action | Tokens consumed |
|---|---|
| Playwright MCP click on a real page | 5-50K (DOM serialized) |
| Playwright MCP retry loop on flaky element | 50-250K |
| Dusk `--filter=` test run, success | ~100 |
| Dusk `--filter=` test run, failure with stack | ~500 |
| Read one failure screenshot | ~3K |
| Full PHPUnit feature test | ~50-200 |

Those numbers are the agent's estimates. The doc does not say how it got them. By those numbers, one click through the plug-in cost as much as 50 to 500 passing test runs.

The doc also set an order of work. Start with a plain PHP test that calls the app without a browser. Reach for a browser test only when the behavior lives in the browser.

## What the old tests had been checking

Before, from the staff order tests in the deleted folder:

```ts
    test('admin can view a specific order detail page', async ({ page }) => {
        // Navigate to orders index and click the first order
        await page.goto('/orders');
        await page.waitForLoadState('networkidle');

        // Click the first order link in the table
        const firstOrderLink = page.locator('table tbody tr a, [data-order-row] a').first();
        if (await firstOrderLink.count() > 0) {
            await firstOrderLink.click();
            await page.waitForLoadState('networkidle');

            // Should be on an order detail page
            await expect(page).toHaveURL(/\/orders\/\d+/);
            await expect(page.locator('body')).toContainText(/ORD-|Order/);
        }
    });
```

If the order table is empty, this test checks nothing and passes. If the table has rows, it passes when the address looks like an order page and the page contains the word "Order".

No test in that folder typed into any form except the login form.

The visual tests compared 17 pages with saved pictures of those pages. All 17 pictures were the same file, byte for byte. One of the 17 was the login page.

## What the new tests found

I gave the agent the list of edit flows to cover. Change the PO number, the notes, a quantity, a product, the shipping service, the order type, or the ship-to. Each test builds its own dealer, user, and order. It changes one thing and checks the page. The old suite had nothing like it, so this is not a line for line swap.

After, from the PO number test:

```php
    public function test_dealer_admin_can_change_po_number(): void
    {
        $dealer = $this->seedDealer();
        $this->seedDealerAddress($dealer);
        $admin = $this->seedDealerAdmin($dealer);
        $product = $this->pickInStockProduct($dealer);
        $order = $this->seedQuoteOrder($dealer, $product);
        $newPo = 'DUSK-EDITED-PO-'.substr($order->id, 0, 8);

        $this->browse(function (Browser $browser) use ($admin, $order, $newPo) {
            $browser
                // ...
                ->visit(route('orders.edit', $order->id))
                ->waitFor('#po_number', 10)
                // ...
                ->clear('#po_number')
                ->type('#po_number', $newPo)
                // ...
                ->waitForText('Line Items', 25)
                ->assertSee($newPo)

                ->visit(route('orders.index', ['tab' => 'quotes']))
                ->waitForText($newPo, 15);
            // ...
        });
    }
```

That test caught a bug before it was even committed. A dealer could change the PO number on the edit form, and the save threw the change away. One field was missing from the update.

Before, in the order controller:

```php
        $order->update([
            // ...
            'customer_id' => $customerId,
            'customer_address_id' => $customerAddressId,
            'notes' => $validated['notes'] ?? null,
            'shipping_notes' => $validated['shipping_notes'] ?? null,
            // ...
        ]);
```

After:

```php
        $order->update([
            // ...
            'customer_id' => $customerId,
            'customer_address_id' => $customerAddressId,
            'po_number' => $validated['po_number'] ?? null,
            'notes' => $validated['notes'] ?? null,
            'shipping_notes' => $validated['shipping_notes'] ?? null,
            // ...
        ]);
```

The next test found a second bug. Switching an order from a customer's address back to the dealer's own address left the customer attached. A test of the pallet steps found a third. A step stayed closed after the one before it finished, so its button could not be reached without an extra click.

By the morning of May 7 there were 24 browser tests. By May 8 there were 41.

## What went wrong on the way

The agent built a recorder that turned clicks in the app into a draft test. Its first output did not parse, and the way it located buttons was fragile. The recorded tests were deleted three days later.

One Dusk test passed without ever opening a browser. It looked for users in a role that did not exist, found none, and skipped itself.

The full suite took 12 minutes and failed for no fault of the code, because it asked the shipping carrier's test server for live rates. A stub that returns canned rates for most tests cut the run to 384 seconds.

And the May 1 commit that removed Playwright also parked the whole PHP test suite, 117 files, in a backup folder. After that the test command reported no tests.

## What I took from it

**What a tool prints is part of its price.** With an agent in the loop, the agent has to read every line a tool sends back. Pass or fail is cheap. A whole page is not.

**A green run proves little.** 77 passed, and the test above would pass on an empty table.

**A good test makes its own data and changes one thing.** That is the kind that found the PO bug.
