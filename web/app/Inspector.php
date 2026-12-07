<?php

namespace App;

/**
 * The four workflows in the inspector.
 *
 * This is an illustration, and the page says so first. Every name, message,
 * and record in a payload is invented and generic. The steps show how this
 * kind of workflow is built. The only claim about a real system is each
 * workflow's resume line, and the comment above it names the line of
 * data/resume.json it rests on. No step has a timing, because nobody took one.
 */
final class Inspector
{
    public const KINDS = [
        'code' => 'Code',
        'model' => 'AI model',
        'person' => 'Person',
    ];

    /**
     * @return list<array{id: string, tab: string, title: string, resume: string, steps: list<array<string, mixed>>}>
     */
    public static function workflows(): array
    {
        return [
            [
                'id' => 'prior-auth',
                'tab' => 'Healthcare',
                'title' => 'Prior authorization letters',
                // projects: Healthcare AI Workflow (Dermatology Practice),
                // "Clinical AI & FHIR Integration".
                'resume' => 'I built an AI workflow for a dermatology practice. It reads patient records from the EMA EHR through FHIR APIs and drafts off-label medication prior authorization letters, with letters approved before as context.',
                'steps' => [
                    [
                        'code' => 'request.start',
                        'kind' => 'person',
                        'title' => 'Staff start a request from the chart',
                        'what' => 'Someone on staff picks the patient and the medication that needs approval.',
                        'how' => 'The request gets a key made from the patient, the medication, and the day. A second press of the button finds the first request and makes no new one.',
                        'payload' => [
                            'request_key' => 'patient-a/medication-a/today',
                            'patient' => 'Sample Patient A',
                            'medication' => 'Medication A',
                            'started_by' => 'front desk',
                        ],
                    ],
                    [
                        'code' => 'record.read',
                        'kind' => 'code',
                        'title' => 'Read the record through FHIR',
                        'what' => 'The workflow asks the EHR for the patient\'s conditions and past medications.',
                        'how' => 'It reads with access to one patient\'s record only. The model never holds the key to the EHR. It gets only the fields the letter needs.',
                        'payload' => [
                            'patient' => 'Sample Patient A',
                            'conditions' => ['Condition X'],
                            'past_medications' => [
                                ['name' => 'Medication B', 'status' => 'stopped'],
                                ['name' => 'Medication C', 'status' => 'stopped'],
                            ],
                        ],
                    ],
                    [
                        'code' => 'letters.find',
                        'kind' => 'code',
                        'title' => 'Find letters approved before',
                        'what' => 'It looks up earlier letters for the same medication that were approved.',
                        'how' => 'The search runs over the practice\'s own letters. The model sees the closest few as examples, not the whole archive.',
                        'payload' => [
                            'medication' => 'Medication A',
                            'examples' => ['Approved letter for Sample Patient B', 'Approved letter for Sample Patient C'],
                        ],
                    ],
                    [
                        'code' => 'letter.draft',
                        'kind' => 'model',
                        'title' => 'Draft the letter',
                        'what' => 'A model writes a draft from the record and the example letters.',
                        'how' => 'The model writes text and nothing else. It can\'t send, sign, or change the record.',
                        'payload' => "To: Sample Health Plan\nRe: Sample Patient A, Medication A\n\nWe ask you to cover Medication A for Condition X.\nThe patient took Medication B and Medication C, and both were stopped.\n\n(Invented text. Not a real letter.)",
                    ],
                    [
                        'code' => 'letter.review',
                        'kind' => 'person',
                        'title' => 'A person reads it and decides',
                        'what' => 'Nothing goes to the health plan until someone on staff approves it.',
                        'how' => 'The draft sits beside the facts it came from, so the reviewer can check each line against the record.',
                        'payload' => [
                            'status' => 'waiting for review',
                            'sent' => false,
                        ],
                    ],
                ],
            ],
            [
                'id' => 'support-replies',
                'tab' => 'Support',
                'title' => 'eBay buyer replies',
                // projects: Champion Cooling Systems ERP & B2B Portal,
                // "Production AI & MCP Architecture".
                'resume' => 'Beside the ERP\'s 12-tool MCP server, I built an eBay support agent that drafts buyer replies from order, tracking, and catalog data. 83% of its drafts are sent unedited, which saves 40+ hours a week.',
                'steps' => [
                    [
                        'code' => 'message.in',
                        'kind' => 'code',
                        'title' => 'A buyer message comes in',
                        'what' => 'A buyer asks if a part fits their car, and where their order is.',
                        'how' => 'Each message is kept once, by its own id. A message that arrives twice makes one draft, not two.',
                        'payload' => [
                            'message_id' => 'MSG-A',
                            'buyer' => 'sample_buyer',
                            'text' => 'Will this part fit my car? Has my order shipped?',
                        ],
                    ],
                    [
                        'code' => 'facts.read',
                        'kind' => 'code',
                        'title' => 'Read the order, tracking, and catalog',
                        'what' => 'The agent gets the facts from the business\'s own data instead of guessing.',
                        'how' => 'A support agent gets tools that read. Tools that refund or cancel are not in its list.',
                        'payload' => [
                            'order' => 'ORDER-A',
                            'shipped' => true,
                            'carrier' => 'Sample Carrier',
                            'part' => 'PART-A',
                            'fits_sample_car' => true,
                        ],
                    ],
                    [
                        'code' => 'reply.draft',
                        'kind' => 'model',
                        'title' => 'Draft the reply',
                        'what' => 'A model writes a reply from those facts.',
                        'how' => 'The draft can only use the facts it was given. If a fact is missing, it says so and asks a person.',
                        'payload' => "Hi, yes. PART-A fits your car, per our catalog.\nYour order ORDER-A has shipped with Sample Carrier.\n\n(Invented text. Not a real message.)",
                    ],
                    [
                        'code' => 'reply.review',
                        'kind' => 'person',
                        'title' => 'A person sends it, or edits it first',
                        'what' => 'The reply waits for someone on the support team.',
                        'how' => 'I count how often a draft goes out with no edits. That number says how far to trust the agent.',
                        'payload' => [
                            'status' => 'waiting for a person',
                            'edited' => false,
                        ],
                    ],
                ],
            ],
            [
                'id' => 'order-to-cash',
                'tab' => 'Accounting',
                'title' => 'Purchase orders to QuickBooks',
                // projects: Champion Cooling Systems ERP & B2B Portal,
                // "Core Commerce & FinTech Sync" and "External API &
                // Integration Ecosystem".
                'resume' => 'I automated purchase-order intake by email and FTP, which saves 12+ hours a week. I owned the order-to-cash flow and a two-way QuickBooks Desktop sync with deposit batching and reconciliation. Accounting runs with two people instead of three.',
                'steps' => [
                    [
                        'code' => 'po.in',
                        'kind' => 'code',
                        'title' => 'A purchase order arrives by email',
                        'what' => 'A dealer sends an order. The workflow reads it into the order system.',
                        'how' => 'A line that doesn\'t match a known item or price goes to a person, not into the books.',
                        'payload' => [
                            'from' => 'Sample Dealer',
                            'po' => 'PO-A',
                            'items' => ['PART-A', 'PART-B'],
                            'all_items_known' => true,
                        ],
                    ],
                    [
                        'code' => 'payment.record',
                        'kind' => 'code',
                        'title' => 'Record the order and its payment',
                        'what' => 'The card payment is taken, and the order is ready to ship.',
                        'how' => 'Every change is a new entry. A cancellation or a return adds a line and never rewrites one.',
                        'payload' => [
                            ['entry' => 'ENTRY-A', 'order' => 'ORDER-A', 'type' => 'card payment'],
                            ['entry' => 'ENTRY-B', 'order' => 'ORDER-A', 'type' => 'shipped'],
                        ],
                    ],
                    [
                        'code' => 'deposit.match',
                        'kind' => 'code',
                        'title' => 'Match payments to the bank deposit',
                        'what' => 'Card and PayPal payments reach the bank in batches. The workflow groups them the same way.',
                        'how' => 'A batch that doesn\'t add up to its deposit stops here and goes to a person.',
                        'payload' => [
                            'batch' => 'BATCH-A',
                            'payments' => ['ORDER-A', 'ORDER-B'],
                            'matches_deposit' => true,
                        ],
                    ],
                    [
                        'code' => 'books.post',
                        'kind' => 'person',
                        'title' => 'Accounting checks it, then it goes to QuickBooks',
                        'what' => 'Someone in accounting looks over the batch and sends it to QuickBooks Desktop.',
                        'how' => 'Each batch has its own id. Sending it again changes nothing, so a dropped connection can\'t post it twice.',
                        'payload' => [
                            'batch' => 'BATCH-A',
                            'status' => 'waiting for accounting',
                        ],
                    ],
                ],
            ],
            [
                'id' => 'storefront',
                'tab' => 'Storefront',
                'title' => 'One storefront on the ERP',
                // projects: Champion Cooling Systems D2C Storefront, both
                // highlights, and its summary "Built in 3 Weeks".
                'resume' => 'In 3 weeks, I merged three old platforms into one WooCommerce storefront. A custom WordPress plugin makes the Laravel ERP its single source of truth. Mobile LCP went from 34.7s to 3.2s, and 9,000+ indexed URLs moved through Caddy with zero SEO loss.',
                'steps' => [
                    [
                        'code' => 'url.redirect',
                        'kind' => 'code',
                        'title' => 'An old address still works',
                        'what' => 'A link to one of the old stores lands on the same product in the new one.',
                        'how' => 'Caddy holds a map from each old address to its new one, and answers with a permanent redirect.',
                        'payload' => [
                            'asked_for' => '/old-store/part-a.asp',
                            'sent_to' => '/product/part-a',
                            'redirect' => 'permanent',
                        ],
                    ],
                    [
                        'code' => 'price.read',
                        'kind' => 'code',
                        'title' => 'The store asks the ERP for price and stock',
                        'what' => 'The product page shows the price and stock the ERP holds.',
                        'how' => 'The store keeps no prices of its own. When the ERP changes, the store follows.',
                        'payload' => [
                            'part' => 'PART-A',
                            'price_from' => 'ERP',
                            'in_stock' => true,
                        ],
                    ],
                    [
                        'code' => 'order.back',
                        'kind' => 'code',
                        'title' => 'The order goes back to the ERP',
                        'what' => 'A web order lands in the ERP beside every other order.',
                        'how' => 'Orders and returns are handled in one place, the ERP, wherever they came from.',
                        'payload' => [
                            'order' => 'WEB-ORDER-A',
                            'sent_to' => 'ERP',
                        ],
                    ],
                    [
                        'code' => 'page.measure',
                        'kind' => 'person',
                        'title' => 'Measure the page on a phone',
                        'what' => 'I check how long the main content takes to appear on a phone.',
                        'how' => 'That is mobile LCP. On this storefront it went from 34.7s to 3.2s.',
                        'payload' => [
                            'measure' => 'mobile LCP',
                            'before' => '34.7s',
                            'after' => '3.2s',
                        ],
                    ],
                ],
            ],
        ];
    }

    /**
     * A payload as the page prints it: text as it is, data as indented JSON.
     */
    public static function print(array|string $payload): string
    {
        if (is_string($payload)) {
            return $payload;
        }

        return json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }
}
