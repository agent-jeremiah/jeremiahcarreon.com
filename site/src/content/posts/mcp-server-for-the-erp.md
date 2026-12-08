---
title: "An MCP server for the ERP"
date: 2026-10-11
when: "October 11 to 24, 2026"
summary: "I gave my sales chat app a set of tools into the ERP in place of a database login. One rule shaped the write side: the assistant proposes and a person creates. One piece, an approval queue, was built and then deleted unused."
chapter: "The ERP rewrite"
review: true
---

## The setup

I have a sales chat app. I made it with a chat builder I developed, outside the ERP. It answered fitment and catalogue questions for the sales team. I wanted it to read the ERP too, and to draft replies to eBay buyer messages for a person to review and send.

The chat builder could already connect straight to a SQL database. I was using that for the fitment data, the record of which part fits which vehicle, and I told the coding agent it was not very intuitive.

On Sunday, October 11, I asked the agent to build an MCP server into the ERP. MCP, short for Model Context Protocol, is a standard way to give an AI assistant a list of named tools it can call on another system.

## Why tools and not a database login

The first version was committed that afternoon. It had six tools. Four read and two wrote. The agent's commit message made the case against raw SQL:

> Tools answer questions instead of exposing rows, so the rules stay in the services the web UI already uses and confidential columns never leave.

In the ERP, "available" stock is not the count on the shelf. It is on hand, minus reservations, minus backorder demand, minus parts held for exchanges. A model reading the stock table would promise a part that already belonged to someone else. It could also read cost and margin on the way.

One tool, from the first commit:

```php
class CheckStock extends Tool
{
    use AuthorizesErpAccess;

    protected string $description = <<<'TEXT'
    Stock for one or more SKUs: how many can be sold right now, and when more arrives. The
    available figure is already net of other customers' reservations and backorders — do not
    subtract anything from it. When a part is short you also get the open purchase orders with
    vendor-free ETAs, including what is on the water versus what has not shipped yet, so you
    can give the customer a date instead of a no.
    TEXT;

    // ...

    public function handle(Request $request): Response
    {
        if ($denied = $this->denyUnlessAllowed('inventory.view')) {
            return $denied;
        }

        $args = $request->validate([
            'skus' => ['required', 'array', 'min:1', 'max:25'],
            'skus.*' => ['required', 'string', 'max:64'],
        ]);

        // ...
    }
}
```

The description is written for the model. It says what the number means.

The first line of `handle` is the permission check, and it takes two keys. The token has to be allowed to ask. The ERP user behind the token has to be allowed to see.

A third guard strips cost, margin, vendor, and accounting fields from every answer. The agent put that in code and gave its reason: "a model cannot be instructed into not leaking margin."

## The assistant proposes and a person creates

One of the two write tools opened a return. In the ERP that is an RMA, a return merchandise authorization. The first version created a real one.

Before, from the first commit:

```php
        try {
            $rmas = DB::transaction(fn () => app(RmaService::class)->createForOrder(
                $order,
                [[
                    'order_item_id' => $line->id,
                    'qty' => $qty,
                    // VERBATIM. The inspector needs what the customer said, not a summary.
                    'reason' => trim($args['buyer_reason']),
                    'return_type' => $args['return_type'] ?? 'return',
                ]],
                $actor,
                ['notes' => $this->provenanceNote($order, $args)],
            ));
        } catch (\Throwable $e) {
            // ...
        }

        // ...

        return Response::json([
            'created' => true,
            'rma_number' => $rma->rma_number,
            // ...
            'status' => 'requested',
            'next' => 'Returns will triage this and decide the disposition. Nothing has been '
                .'approved, no replacement has been chosen, and no refund has been issued.',
        ]);
```

It opened the RMA as a request and approved nothing. But it was a real record, and no person had asked for it.

About ninety minutes later my next message carried a rule:

> as always, i don't want anything to create anything by itself, it has to have a human approval.

The next commit came 53 minutes later. The tool that opened returns was gone. A tool that proposed them took its place.

After, from that commit:

```php
        $proposal = app(AgentProposalService::class)->propose(
            kind: AgentProposal::KIND_RMA,
            order: $order,
            // Replayed VERBATIM through RmaService on approval — never re-derived, so what the
            // reviewer approved is exactly what gets created.
            payload: [
                'items' => [[
                    'order_item_id' => $line->id,
                    'qty' => $qty,
                    'reason' => trim($args['buyer_reason']),
                    'return_type' => $args['return_type'] ?? 'return',
                ]],
                'notes' => $this->provenanceNote($order, $args),
            ],
            // ...
        );

        return Response::json([
            'created' => false,
            'proposed' => true,
            'proposal_id' => $proposal->id,
            // ...
            'next' => 'A Champion employee will see "Create this RMA?" with these details and '
                .'approve or decline it. NOTHING has been created. Do not tell the customer '
                .'their return is set up — say it has been sent for approval.',
        ]);
```

The answer now says `'created' => false`. Without that, the agent noted, the assistant would tell the customer the return was set up.

A person would then see a card that asked "Create this RMA?" Approving it would replay the saved request through the same service the screens use, so the return rules would still apply. The record would name the approver.

From the approval service, same commit:

```php
        $rmas = DB::transaction(fn () => app(RmaService::class)->createForOrder(
            $order,
            $payload['items'] ?? [],
            // Attributed to the APPROVER, not the assistant. A person made this decision and
            // the audit trail should name them.
            $actor,
            ['notes' => $payload['notes'] ?? null],
        ));
```

## Reply drafts, with a person on every send

On October 12 I asked for the drafts. I wanted one waiting on every buyer message "so they can just review and send or change it and then click send."

When a buyer message arrives, the ERP queues a job that calls my chat app's API. While the chat app writes its answer, it calls back into the ERP over MCP to look up the order, the stock, or the fitment. The draft lands in the eBay inbox that was already there. A person sends it as written or edits it first. An edit goes back to the chat app as a correction.

From the approve action in the eBay inbox:

```php
        // Tell the chat app how its draft fared. An edit is the valuable case: it is a human
        // writing the answer the model should have given, which the app turns into a test case.
        // Whitespace-only differences are not edits — they are the textarea.
        if ($draft->chat_message_id !== null) {
            $edited = $this->normalise($valid['final_reply']) !== $this->normalise((string) $suggested);

            ReportEbayDraftOutcome::dispatch(
                $draft->id,
                $edited ? 'edited' : 'sent',
                $edited ? $valid['final_reply'] : null,
            );
        }
```

It did not work cleanly. My chat app only took product questions, and a buyer haggling over a refund is not one. On October 13, four of the eight real messages it was asked about were refused. The ERP reported each refusal as a failure, so the whole thing looked broken. On October 23 I made a second chat app for eBay messages with no topic filter.

The inbox had an auto mode from before this work, where a store's replies go out with no review. The commit that added the drafts says no store was using it.

## The queue nobody used

On October 24 I asked about the approval page for proposed returns:

> what is the Assistant Proposals page used for? Nothing is in it, do we really need it?

The removal commit says production held zero rows. The assistant had never called the tool. eBay returns were reaching the ERP another way, through a returns board. I chose to remove it. The tool, the page, and the table went that evening.

The day before, I had made an exception to my own rule. An eBay store can be set to open the RMA by itself when the return is unambiguous.

## What I took from it

**Give the assistant questions to ask, not tables to read.** The business rules stay in one place.

**Put the limits in code.** The server enforces the permission check, the stripped fields, and the "creates nothing" rule. A prompt can only ask.

**Build the review step where the work already is.** The reply drafts went into an inbox that already existed. The return proposals got a new page, and it stayed empty for thirteen days.
