<?php

namespace App\Providers;

use App\PriorAuth\Ehr;
use App\PriorAuth\FakeEhrServer;
use App\PriorAuth\HttpEhr;
use App\PriorAuth\LetterTemplate;
use App\PriorAuth\ModelReply;
use App\PriorAuth\Outbox;
use App\PriorAuth\OutboxChannel;
use App\PriorAuth\RecordedModelReply;
use App\PriorAuth\Send\FakeEmail;
use App\PriorAuth\Send\FakeFax;
use App\PriorAuth\Send\FakeMail;
use App\PriorAuth\Send\LetterSenders;
use App\PriorAuth\Worker;
use Illuminate\Notifications\ChannelManager;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Wire the job to its parts. One of each fake for the whole run, so the
     * command and the tests see what each fake recorded.
     */
    public function register(): void
    {
        $this->app->singleton(FakeEhrServer::class, fn () => new FakeEhrServer(config('prior-auth.data.ehr')));
        $this->app->singleton(Ehr::class, fn () => new HttpEhr(
            config('prior-auth.ehr.name'),
            config('prior-auth.ehr.url'),
            config('prior-auth.ehr.timeout_seconds'),
        ));
        $this->app->singleton(RecordedModelReply::class, fn () => new RecordedModelReply(config('prior-auth.data.recorded_model_reply')));
        // The model the job asks is the recorded reply. No model is called.
        $this->app->singleton(ModelReply::class, fn ($app) => $app->make(RecordedModelReply::class));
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
        $this->app->singleton(Worker::class);
    }

    /**
     * Nothing in this sample is ever set up to really send or call out.
     */
    public function boot(): void
    {
        // The HTTP client's requests to the EHR go to the fake EHR. Any
        // other request is refused before it is made.
        Http::preventStrayRequests();
        Http::fake([
            parse_url(config('prior-auth.ehr.url'), PHP_URL_HOST).'/*' => fn ($request) => $this->app->make(FakeEhrServer::class)($request),
        ]);

        // The Slack, mail, and Vonage channels are swapped for one that
        // writes to the local outbox. The notification itself is unchanged.
        Notification::resolved(function (ChannelManager $channels): void {
            foreach (['slack', 'mail', 'vonage'] as $name) {
                $channels->extend($name, fn ($app) => new OutboxChannel($name, $app->make(Outbox::class)));
            }
        });
    }
}
