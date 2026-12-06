<?php

namespace App\Providers;

use App\PriorAuth\Ehr;
use App\PriorAuth\FakeEhr;
use App\PriorAuth\LetterTemplate;
use App\PriorAuth\Outbox;
use App\PriorAuth\OutboxChannel;
use App\PriorAuth\RecordedModelReply;
use App\PriorAuth\Send\FakeEmail;
use App\PriorAuth\Send\FakeFax;
use App\PriorAuth\Send\FakeMail;
use App\PriorAuth\Send\LetterSenders;
use Illuminate\Notifications\ChannelManager;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Wire the job to its fakes. One of each for the whole run, so the
     * command and the tests see what each fake recorded.
     */
    public function register(): void
    {
        $this->app->singleton(FakeEhr::class, fn () => new FakeEhr(config('prior-auth.data.ehr')));
        $this->app->singleton(Ehr::class, FakeEhr::class);
        $this->app->singleton(RecordedModelReply::class, fn () => new RecordedModelReply(config('prior-auth.data.recorded_model_reply')));
        $this->app->singleton(LetterTemplate::class, fn () => new LetterTemplate(config('prior-auth.data.letter')));
        $this->app->singleton(FakeMail::class);
        $this->app->singleton(FakeFax::class);
        $this->app->singleton(FakeEmail::class);
        $this->app->singleton(LetterSenders::class, fn ($app) => new LetterSenders(
            $app->make(FakeMail::class),
            $app->make(FakeFax::class),
            $app->make(FakeEmail::class),
        ));
        $this->app->singleton(Outbox::class);
    }

    /**
     * Nothing in this sample is ever set up to really send. The Slack,
     * mail, and Vonage channels are swapped for one that writes to the
     * local outbox. The notification itself is unchanged.
     */
    public function boot(): void
    {
        Notification::resolved(function (ChannelManager $channels): void {
            foreach (['slack', 'mail', 'vonage'] as $name) {
                $channels->extend($name, fn ($app) => new OutboxChannel($name, $app->make(Outbox::class)));
            }
        });
    }
}
