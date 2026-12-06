<?php

namespace Tests\Feature;

use App\Models\PriorAuthorization;
use App\PriorAuth\Ehr;
use App\PriorAuth\HttpEhr;
use App\PriorAuth\PriorAuthRun;
use App\PriorAuth\Send\FakeFax;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** The framework parts the job is built on: the queue and the HTTP client. */
class FrameworkPartsTest extends TestCase
{
    use RefreshDatabase;
    use RunsTheJob;

    public function test_the_ehr_is_asked_through_the_http_client_with_a_timeout(): void
    {
        $ehr = app(Ehr::class);
        $this->assertInstanceOf(HttpEhr::class, $ehr);

        $options = $ehr->client()->getOptions();
        $this->assertSame(config('prior-auth.ehr.timeout_seconds'), $options['timeout']);
        $this->assertGreaterThan(0, $options['timeout']);

        $record = $ehr->patient('SAMPLE-0001');

        $this->assertSame('Pat Example', $record['patient']);
        Http::assertSent(fn (Request $request) => $request->method() === 'GET'
            && $request->url() === config('prior-auth.ehr.url').'/patients/SAMPLE-0001');
    }

    public function test_the_ehr_url_is_a_name_that_can_never_reach_the_internet(): void
    {
        // The .test top level domain is kept for testing. It never resolves.
        $this->assertMatchesRegularExpression('#^http://[a-z.-]+\.test$#', config('prior-auth.ehr.url'));
    }

    public function test_a_request_that_reaches_no_fake_is_refused(): void
    {
        $this->expectException(\RuntimeException::class);

        Http::get('http://elsewhere.test/anything');
    }

    public function test_with_the_sync_driver_a_normal_run_finishes_in_one_go(): void
    {
        // The sync driver runs a job once, right away, and has no retry.
        // That is why the failing runs use the database driver and a worker.
        config(['queue.default' => 'sync']);

        $auth = PriorAuthRun::press($this->staff(), 'SAMPLE-0001', (string) Str::uuid());

        $this->assertSame('drafted', $auth->fresh()->status);
    }

    public function test_the_run_command_ends_with_nothing_left_on_the_queue(): void
    {
        $this->beats(['--fail-at' => 'request']);

        $this->assertSame(0, \Illuminate\Support\Facades\DB::table('jobs')->count());
        $this->assertSame('sent', PriorAuthorization::sole()->status);
        $this->assertCount(1, app(FakeFax::class)->sent);
    }
}
