---
title: "An eval harness and a module layer for the first AI module"
date: 2026-09-29
when: "September 29 to 30, 2026"
summary: "I wanted ERP features that could be switched fully off, and AI features I could measure before and after a prompt change. In one evening the agent built a module layer, prompt history, an eval harness, and the first module on top."
chapter: "The ERP rewrite"
review: true
---

## Two things before the feature

On the evening of September 29 I dictated a long prompt to the coding agent. I wanted to build a photo review for returns. When a customer attaches photos to a return, a model would read them with the customer's note and give the returns team a first opinion.

I asked for two other things first.

One was a way to package features as modules that switch on and off. I said what off had to mean:

> It's either on and it's off, and if it's off, we know none of those code files are being included for the rest of the code base.

The other was a way to measure. The ERP already had AI features with prompts an admin could edit. Nothing told us whether an edit made the answers better.

> What we've never done is we've never built an evaluation harness into it.

An eval harness is a set of test cases with known answers, run against the model each time a prompt changes. In the same prompt I raised the people problem. How would we make sure the managers who own a feature keep reviewing those cases and adding to them?

The agent asked what to build first. I took its recommendation: the module layer, then prompt history and the harness, then the feature.

## Off means not loaded

The agent's first commit said my rule could only hold in one direction. A module has to use the core of the ERP, such as the return record itself. So a module may use core, and core may never name a module. Otherwise turning a module off would break core.

A test fails the build when a core file reaches into a module. One config file may name one, and that is where a module registers:

```php
use App\Modules\RmaImageReview\RmaImageReviewModule;

// ...

return [
    'manifests' => [
        RmaImageReviewModule::class,
    ],
];
```

Being on that list makes a module show up on the admin screen. It does not turn it on. From the module registry:

```php
public function enabled(string $key): bool
{
    return $this->stateMap()[$key] ?? false;
}
```

A module is on only when a database row says so. No row means off, so deploying the code does not switch the feature on.

From the module service provider, the part that enforces off:

```php
public function boot(): void
{
    $registry = $this->app->make(ModuleRegistry::class);

    // ...

    foreach ($registry->enabledManifests() as $key => $class) {
        try {
            $paths = $class::paths();

            if (isset($paths['routes']) && is_file($paths['routes'])) {
                $this->loadRoutesFrom($paths['routes']);
            }

            // ...

            if (isset($paths['migrations']) && is_dir($paths['migrations'])) {
                $this->loadMigrationsFrom($paths['migrations']);
            }

            foreach ($class::listeners() as $event => $listeners) {
                foreach ($listeners as $listener) {
                    Event::listen($event, $listener);
                }
            }
        } catch (\Throwable $e) {
            report($e);
        }
    }
}
```

A module that is off never gets its routes, its event listeners, or its database changes registered. Its pages return "not found" for everyone, admins included. The files are still on disk. Nothing wires them in.

## Two numbers, never one

A harness has to know which wording produced which answer. Until that night, saving a prompt overwrote the old one. Now every version is kept. Saving the same words makes no new version, and going back to old words makes the old version live again. A run log records the prompt versions and the model behind each answer.

Then the harness, where a run is totaled:

```php
// Denominator is answers GIVEN — abstentions and errors are not wrong
// answers, and counting them as such rewards confident guessing.
$answered = $tally['passed'] + $tally['failed'];
$scoreable = $cases->count() - $tally['errored'];

$run->forceFill([
    'passed' => $tally['passed'],
    'failed' => $tally['failed'],
    'abstained' => $tally['abstained'],
    'errored' => $tally['errored'],
    'precision_score' => $answered > 0 ? round($scoreSum / $answered, 4) : null,
    'coverage' => $scoreable > 0 ? round($answered / $scoreable, 4) : null,
    'finished_at' => now(),
])->save();
```

Accuracy is counted only over the cases the model answered. Coverage is how often it answered at all. "I can't tell" is a valid answer and is not marked wrong. With one blended score, a prompt could look better by guessing with confidence. Kept apart, a prompt that refuses most of the work shows up as a drop in coverage, and the harness reports that as a step backward.

## The first module

The photo review went in as the first module. It returns the defect it sees, the warranty term that applies, and a draft reply. It only recommends. It does not change a return's status, send an email, or issue a credit.

The data shaped the scoring. Across every return with photos there were five denials. With so few, one case flipping would swing an approve or deny score by twenty points. So the scorer grades what the model saw. Did it name the right defect?

The people problem got a concrete answer. When a reviewer overrides the model, that case is offered as a new test case, with the human's answer as the right one. It waits as a candidate until a person adds it to the set. Nobody is asked to write tests.

## Three faults on a local model

At 11:03pm I asked:

> Why don’t it work with Ollama

Ollama runs AI models on your own hardware, not in a vendor's cloud.

Three faults turned up when the review was run against a local model. The vision model could only be set in a config file on the server. The module had a cloud provider hardcoded, which on a local setup would have sent customers' return photos off site and billed for it. And the run log recorded the wrong model.

Before, from the run recorder:

```php
return AiRun::query()->create([
    'service_key' => $service,
    'prompt_versions' => $this->versions->currentMap($service),
    'provider' => $connection['provider'] ?? null,
    'model' => $connection['model'] ?? null,
    // ...
]);
```

After:

```php
return AiRun::query()->create([
    'service_key' => $service,
    'prompt_versions' => $this->versions->currentMap($service),
    'provider' => $connection['provider'] ?? null,
    // The model the ANSWER came back from wins over the service's
    // configured one. They differ whenever a call does not use the chat
    // binding — a vision request runs on the vision model — and recording
    // the wrong one makes every comparison between runs a lie about what
    // was actually being compared.
    'model' => $this->modelOf($output) ?? $connection['model'] ?? null,
    // ...
]);

// ...

/**
 * The model named in a provider's own response, when it named one.
 *
 * @param  array<string, mixed>|null  $output
 */
private function modelOf(?array $output): ?string
{
    $model = $output['model'] ?? null;

    return is_string($model) && $model !== '' ? $model : null;
}
```

The review had run on the vision model, and the log named the chat model. A harness that compares runs is only as good as that log.

The agent fixed all three in one commit, before any release was tagged.

## The count

My first prompt was at 7:22pm. The first commit landed at 7:45pm and the last at 12:11am. That is nine commits in under four and a half hours. Eight were feature work and one refreshed the docs. They added 9,729 lines, 3,163 of them under the tests folder. The agent wrote the code, the tests, and the commit messages. I set the rule, chose the order, and asked the question that exposed the three faults.

## What I took from it

**Off has to be enforced by the build.** A rule in a document would not stop core from reaching into a module. A failing test does.

**One score hides the trade.** Accuracy and coverage pull against each other. I want to see both.

**Get test cases from work people already do.** An override is a label nobody had to be asked for.
