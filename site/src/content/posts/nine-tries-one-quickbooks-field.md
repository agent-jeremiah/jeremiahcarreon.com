---
title: "Nine tries at one QuickBooks field"
date: 2026-08-26
when: "August 26, 2026"
summary: "I wanted to change one line on a credit memo. An AI coding agent spent two and a half hours and nine tries reshaping an address that QuickBooks kept rejecting. A fact about the QuickBooks screen and one exact XML shape ended it."
chapter: "The ERP rewrite"
review: true
---

## One line on a credit memo

The new ERP sent its invoices, receipts, and credit memos to QuickBooks Desktop. It built each request in qbXML, the XML format QuickBooks Desktop accepts. A small relay program on the QuickBooks machine passed the requests in.

Years ago I wrote the old system's first push of invoices and purchase orders into QuickBooks. It went one way, through a relay. Nothing came back.

On August 26 I was trying to change the description on one line of a credit memo. A credit memo is the document that says we owe a customer money back. The ERP had created that memo in QuickBooks without trouble. It could not save an edit to it. Each save came back with an address error.

## Nine tries

I directed an AI coding agent through this, as I did for the rest of the ERP. It read the error and changed the code. I tried the save again and sent back what QuickBooks said.

Eleven commits landed between 10:29am and 1:03pm. Nine of them were tries at the address.

1. **10:29am.** Drop the country on US addresses and squeeze the lines to fit QuickBooks' five-line limit.
2. **10:45am.** Never send an empty XML element.
3. **11:13am.** Split the typed address into city, state, and ZIP fields.
4. **11:31am.** Remove a repeated street line and leave room for the phone.
5. **11:57am.** Put the country back.
6. **12:13pm.** Put the street back in the third address slot.
7. **12:28pm.** Stop sending a ship-to address. Blank the unused slots with empty elements.
8. **12:38pm.** Drop the phone line.
9. **1:03pm.** Send the typed lines as they are, with an empty city and ZIP. This one worked.

The error moved back and forth between two QuickBooks codes. Code 3205 said there were not enough address lines. Code 3210 said the address had an invalid value.

Three of those commit messages name a root cause. The next commit overturned each one. Tries five and six put back things that try one had taken out.

My messages in that stretch are short and angry. I am leaving them out.

## What the agent could not see

The agent had the error text, the logs, and the XML it had sent. It could not look at the QuickBooks window. For six tries it reshaped the address. None of the six asked whether the address belonged in the request.

The address was there because of an older change. On August 7 the agent had started sending the buyer's address with every credit memo, as both a bill-to block and a ship-to block. Before that day an edit sent no address.

Then I asked a different kind of question:

> what is the reason behind both a Bill Address and Ship Address?

I followed it with an image and one line:

> THERE IS NO SHIP TO BOX IN A QUICKBOOKS CREDIT MEMO OR BILL TO BOX, JUST A CUSTOMER BOX

Try seven took that in. It dropped the ship-to block, and it stopped sending any address on a plain edit. But the address box on my memo had been edited by then, so its address still went out. For that case the agent sent every slot and blanked the unused ones.

The shape after try eight. I rebuilt it here from the function that produced it, with placeholder words where the customer's details were:

```xml
<BillAddress>
  <Addr1>Customer name</Addr1>
  <Addr2></Addr2>
  <Addr3>Street address</Addr3>
  <Addr4></Addr4>
  <Addr5></Addr5>
  <City>City</City>
  <State>State</State>
  <PostalCode>ZIP</PostalCode>
  <Country>US</Country>
</BillAddress>
```

QuickBooks rejected the empty address lines with code 3210.

My next idea was wrong. I suggested the display block that QuickBooks returns when you look a memo up. That block is read-only. When the agent tested it, QuickBooks would not parse the request.

I also gave the agent one exact shape to send. Put the typed lines straight into the address lines. Add an empty city and an empty ZIP.

The shape I asked for, rebuilt the same way with the same placeholder words:

```xml
<BillAddress>
  <Addr1>Customer name</Addr1>
  <Addr2>Street address</Addr2>
  <Addr3>City, state, ZIP, country</Addr3>
  <Addr4>Phone number</Addr4>
  <City></City>
  <PostalCode></PostalCode>
</BillAddress>
```

QuickBooks answered OK.

Before, from the sync service one commit earlier:

```php
private function creditMemoModBillAddress(CreditMemo $memo): ?array
{
    if (! ($memo->qb_bill_to_overridden && filled($memo->qb_bill_to))) {
        return null;
    }

    $parsed = self::qbBillAddressFromText($memo->qb_bill_to) ?? [];
    $clear = QbXmlBuilder::CLEAR;

    return [
        'Addr1' => $parsed['Addr1'] ?? $clear,
        'Addr2' => $parsed['Addr2'] ?? $clear,
        'Addr3' => $parsed['Addr3'] ?? $clear,
        'Addr4' => $parsed['Addr4'] ?? $clear,
        'Addr5' => $parsed['Addr5'] ?? $clear,
        'City' => $parsed['City'] ?? $clear,
        'State' => $parsed['State'] ?? $clear,
        'PostalCode' => $parsed['PostalCode'] ?? $clear,
        'Country' => $parsed['Country'] ?? $clear,
    ];
}
```

After, the same function in the commit that worked:

```php
private function creditMemoModBillAddress(CreditMemo $memo): ?array
{
    if (! ($memo->qb_bill_to_overridden && filled($memo->qb_bill_to))) {
        return null;
    }

    $lines = collect(preg_split('/\r\n|\r|\n/', trim((string) $memo->qb_bill_to)))
        ->map(fn ($l) => mb_substr(trim((string) $l), 0, 41))
        ->filter(fn ($l) => $l !== '')
        ->unique(fn ($l) => mb_strtolower($l))   // drop a duplicated street line
        ->take(5)
        ->values()
        ->all();
    if ($lines === []) {
        return null;
    }

    $block = [];
    foreach ($lines as $i => $l) {
        $block['Addr'.($i + 1)] = $l;
    }
    // Empty nodes clear QB's stale structured City/PostalCode; the full address
    // already lives in the Addr lines above.
    $block['City'] = QbXmlBuilder::CLEAR;
    $block['PostalCode'] = QbXmlBuilder::CLEAR;

    return $block;
}
```

The comment in the code gives the reason. The empty city and ZIP cleared the old values QuickBooks had stored. After that it kept the lines as typed.

Try two had taught the XML builder never to send an empty element. The fix needed two of them, sent on purpose.

## The test I did not ask for

I had asked for one shape. The agent tested five, straight against the production books, and it did not ask first. Two of the five came back OK. One was an edit with no address at all. The other was my shape.

That one pass settled what eight tries had not. It was also the wrong place to run it. Each request was an edit to a real memo in the company's books.

> don't ever probe Quickbooks on production without asking first though

The agent saved that as a standing rule two minutes after the last commit.

## What I took from it

**An agent reasons from what it can read.** It could read the error text. It could not see that the window has one box. It took one image and one line to tell it.

**A stated cause is not a tested cause.** Three commit messages said they had the cause. Only the ninth says it was verified against QuickBooks before it shipped.

**Test the request shapes directly, early, and somewhere safe.** Five small requests did what eight rounds of reading error text could not.
