---
title: "One component library in an afternoon, with a drift guard"
date: 2026-11-25
when: "November 25 to December 2, 2026"
summary: "In 96 minutes, parallel AI sub-agents moved 363 page files onto one shared set of headers, buttons, dialogs, tables, and charts. A test now fails the build if a page builds its own. A week later one table still had its columns in the wrong order."
chapter: "The ERP rewrite"
review: true
---

## One header that looked wrong

On Wednesday, November 25, one page header in the ERP looked wrong to me. Its button was indigo. On the main pages the same kind of button was black.

I directed an AI coding agent through this whole system, and I tested and reviewed what it built. On the back end I already had a rule against this kind of thing. Each piece of business logic is written once and used everywhere. I asked the agent for the same thing on the front end:

> I want to extrapolate the ERP's design into a component library so theres no design drift again.

A component library is one folder of shared building blocks: the page header, the button, the confirm dialog, the table, the chart. Every page uses those and builds none of its own. Without one, each new page copies the last and changes it a little. That is design drift.

I asked for three more things. A gallery page that shows every component at work. One table component to replace all the others. And a standing rule: if the library has no piece for a job, the agent stops and asks me whether to add one or build a one-off.

The agent's reply put a number on the problem. About 300 pages each built a header of their own. It asked one thing back, about headers with more than one secondary button. I said they always fold into a single Actions menu. Then I told it to keep going without me:

> this is all in staging so its okay to go a little crazy, ill thoroughly test before pushig to production.

Staging is the test copy of the live system.

## Ninety-six minutes

I sent the request at 2:09pm. The last commit landed at 3:45pm.

Before the work, 413 of the 536 page and component files broke at least one of six rules.

- 295 built their own page header.
- 196 had a hand-built table.
- 167 had hand-styled buttons.
- 151 used one of three older button components.
- 119 used the browser's plain confirm box.
- 8 called the chart package directly.

The work landed in three commits.

**Foundation, 2:56pm.** The agent moved the shared pieces that already existed into one library folder and wrote the missing ones.

**Wave one, 3:20pm.** The agent wrote one brief and launched nine sub-agents to work in parallel. A sub-agent is another copy of the AI that takes one slice of a job and reports back. Most took one area of the app, such as finance reports or orders. This wave moved every header, confirm box, and chart, and most of the buttons.

**Wave two, 3:45pm.** Nine more sub-agents went out. Most of them moved hand-built tables onto the one table component.

Across the three commits, 363 of the 372 page files changed.

The sub-agents kept finding holes in the library. The first one back had moved 72 files and hit six gaps, such as download links and tooltips on menu items. Each gap was fixed in the library, so every page got the fix.

And the sub-agents ran tests at the same moment against one shared test database. They locked each other out, and the first full run had 18 errors. The same tests passed one file at a time.

Before, from the users page:

```html
function forcePasswordReset() {
    if (! confirm('Force ALL active users (except you) to reset their password on next login? This is intended for security incidents.')) return;
    router.post(route('users.force-password-reset'), {}, { preserveScroll: true });
}
// ...
        <template #header>
            <div class="flex items-center justify-between gap-2">
                <h1 class="text-base font-semibold text-gray-800 lg:text-xl">Users</h1>
                <div class="flex items-center gap-2">
                    <AppButton
                        v-if="isSuperAdmin"
                        variant="danger"
                        size="sm"
                        @click="forcePasswordReset"
                        title="Force every active user (except you) to reset their password on next login"
                    >Force password reset</AppButton>
                    <Link
                        :href="route('users.create')"
                        class="hidden lg:inline-flex"
                    ><AppButton variant="primary" size="sm">Add User</AppButton></Link>
                </div>
            </div>
        </template>
```

After, the same page:

```html
const { confirm } = useConfirm();

async function forcePasswordReset(): Promise<void> {
    if (! await confirm({
        title: 'Force a password reset for every user?',
        message: 'All active users except you must set a new password on their next login. This is intended for security incidents.',
        confirmLabel: 'Force password reset',
        danger: true,
    })) {
        return;
    }
    router.post(route('users.force-password-reset'), {}, { preserveScroll: true });
}
// ...
        <template #header>
            <PageHeader
                title="Users"
                :primary="{ label: 'Add User', href: route('users.create') }"
                :actions="[
                    { label: 'Force password reset', onClick: forcePasswordReset, danger: true, show: isSuperAdmin },
                ]"
            />
        </template>
```

The page now names one primary action and its secondary ones. The header component decides how to draw them.

## The guard

A cleanup like this does not last by itself. While the sub-agents worked, the agent wrote a test that fails the build when drift comes back. It reads the source of every page and looks for six things the library already provides. Two of the six rules:

```php
            'page-header' => [
                'description' => 'Page headers use <PageHeader> (Library/Layout/PageHeader.vue).',
                'detect' => fn (string $src): bool => str_contains($src, '<template #header>') && ! str_contains($src, '<PageHeader'),
            ],
            // ...
            'raw-table' => [
                'description' => 'Tables render through DataTable (Library/Data/DataTable.vue).',
                'detect' => fn (string $src): bool => (bool) preg_match('/<table\b/', $src),
            ],
```

The useful part is the baseline, a file that lists every page still allowed to break a rule. The test fails in two directions. A new offender that is not on the list fails. A listed page that no longer breaks the rule also fails, until its name comes off. So the list can only shrink.

The test that holds the baseline:

```php
/**
 * Frontend design must come from ONE place: resources/js/Components/Library
 * (browse it at Admin → UI Library). Like SingleAvailabilityDefinitionTest for
 * inventory math, this scans every page and component for hand-rolled UI that
 * the library already provides.
 *
 * Files not yet migrated are listed in tests/Fixtures/ui-library-baseline.json.
 * The list may only SHRINK: a new file that hand-rolls UI fails, and a listed
 * file that no longer needs its exemption fails too (remove it from the list).
 * Never add to the baseline — build with the library, or ask the owner whether
 * a new library component is warranted.
 */
final class UiLibraryDriftTest extends TestCase
{
    // ...
    #[DataProvider('ruleNames')]
    public function test_no_new_hand_rolled_ui(string $rule): void
    {
        $why = UiDriftRules::all()[$rule]['description'];
        $baseline = UiDriftRules::baseline()[$rule] ?? [];
        $offenders = UiDriftRules::offenders()[$rule];

        $new = array_values(array_diff($offenders, $baseline));
        $this->assertSame([], $new, "{$why} These files hand-roll it (build them with the library):\n".implode("\n", $new));

        $fixed = array_values(array_diff($baseline, $offenders));
        $this->assertSame([], $fixed, "These files no longer need the '{$rule}' exemption — remove them from ".UiDriftRules::BASELINE." (php artisan ui:drift --write-baseline):\n".implode("\n", $fixed));
    }
}
```

After wave one the list held 246 entries. The next commit, 25 minutes later, emptied it. It has stayed empty.

## What broke anyway

The agent's report said plainly that it had not looked at the pages in a browser. It gave me a list of things to check when I tested.

On December 2, a week later, I was on an order page and wrote:

> the # of the order items is on the right side of the product and it used to be the left. it doesn't look right. fix it

The cause was a rule inside the shared table. It always draws the "key" column first. On the order page the key column was Product, and nothing pinned the line number ahead of it.

Before, the line item columns on the order page:

```ts
const lineColumns: DTColumn[] = [
    { key: 'line_no', label: '#' },
    { key: 'product', label: 'Product', isKey: true, class: 'whitespace-normal' },
    { key: 'qty', label: 'Qty', align: 'right', mobile: true },
    // ...
```

After:

```ts
const lineColumns: DTColumn[] = [
    // Leading: the DataTable puts the key column first, so # must be pinned ahead of it.
    { key: 'line_no', label: '#', leading: true },
    // Takes the width that is left and cuts long names off (full text on hover), so the
    // table never needs to scroll sideways.
    { key: 'product', label: 'Product', isKey: true, class: 'w-full max-w-0' },
    { key: 'qty', label: 'Qty', align: 'right', mobile: true },
    // ...
```

The fix was one file, tagged within three minutes of my message. The agent said again that it had not looked at the page in a browser.

The column order was not on that list, and the guard could not have caught it. The guard reads source code. It can prove that a page uses the shared table. It cannot see that the table looks wrong. The order page passed all six rules with its columns in the wrong order.

## What I took from it

**A cleanup needs a list that only shrinks.** A one-time cleanup wears off. A test that fails in both directions does not.

**Parallel agents need separate test databases.** Agents sharing one database gave 18 errors that were not real.

**A source check is not a pair of eyes.** The guard proves which parts a page is built from. Somebody still has to look at the page.
