<?php

namespace Tests\Feature;

use App\Models\Letter;
use App\Models\PriorAuthorization;
use App\Notifications\StepStuck;
use App\PriorAuth\FakeEhrServer;
use App\PriorAuth\LetterNotSigned;
use App\PriorAuth\PriorAuthRun;
use App\PriorAuth\Send\FakeFax;
use App\PriorAuth\Worker;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * The four troubles the site's code view shows: the EHR is down, the
 * button is pressed twice, the wrong person acts, and a field is missing.
 */
class TroublesTest extends TestCase
{
    use RefreshDatabase;
    use RunsTheJob;

    private function startAndRun(?\App\Models\User $user = null, ?string $key = null): PriorAuthorization
    {
        $auth = PriorAuthRun::press($user ?? $this->staff(), 'SAMPLE-0001', $key ?? (string) Str::uuid());
        app(Worker::class)->drain();

        return $auth->fresh();
    }

    // The EHR is down.

    public function test_when_the_ehr_never_answers_the_job_stops_after_its_tries_and_says_so(): void
    {
        Notification::fake();
        $beats = $this->beats(['--trouble' => 'ehr-down']);

        // Three tries, the plan's default. Stuck after each of the first
        // two, and stopped after the last.
        $this->assertSame(3, config('prior-auth.retry.ehr.tries'));
        $this->assertSame(
            ['press', 'request', 'watch', 'alert', 'retry', 'watch', 'alert', 'retry', 'watch', 'alert'],
            $this->steps($beats),
        );
        $this->assertSame(
            [['step' => 'request', 'result' => 'no answer'], ['step' => 'request', 'result' => 'no answer']],
            $this->allDataOf($beats, 'retry'),
        );
        $this->assertSame(['stuck', 'stuck', 'stopped'], array_column($this->allDataOf($beats, 'watch'), 'state'));
        $this->assertStringContainsString('A person needs to finish it.', $this->allDataOf($beats, 'alert')[2]['message']);

        $this->assertSame('failed', PriorAuthorization::sole()->status);
        $this->assertSame(1, DB::table('failed_jobs')->count());
        $this->assertSame(0, Letter::count());
        Notification::assertSentTimes(StepStuck::class, 3);
    }

    public function test_no_answer_is_a_timeout_from_the_http_client_and_never_a_null(): void
    {
        app(FakeEhrServer::class)->giveNoAnswerEver();

        $this->expectException(\App\PriorAuth\EhrTimedOut::class);

        app(\App\PriorAuth\Ehr::class)->patient('SAMPLE-0001');
    }

    // Sent twice.

    public function test_two_presses_with_the_same_key_make_one_request_one_letter_and_one_send(): void
    {
        $staff = $this->staff();
        $this->prescriber();
        $key = (string) Str::uuid();

        $first = PriorAuthRun::press($staff, 'SAMPLE-0001', $key);
        app(Worker::class)->drain();
        PriorAuthRun::sign($first->fresh(), \App\Models\User::where('role', 'prescriber')->sole());
        PriorAuthRun::send($first->fresh());

        Queue::fake();
        $second = PriorAuthRun::press($staff, 'SAMPLE-0001', $key);

        $this->assertSame($first->id, $second->id);
        $this->assertSame('sent', $second->status);
        Queue::assertNothingPushed();
        $this->assertSame(1, PriorAuthorization::count());
        $this->assertSame(1, Letter::count());
        $this->assertCount(1, app(FakeFax::class)->sent);
    }

    public function test_two_presses_with_different_keys_make_two_requests(): void
    {
        $staff = $this->staff();

        Queue::fake();
        PriorAuthRun::press($staff, 'SAMPLE-0001', (string) Str::uuid());
        PriorAuthRun::press($staff, 'SAMPLE-0001', (string) Str::uuid());

        $this->assertSame(2, PriorAuthorization::count());
        Queue::assertPushed(PriorAuthRun::class, 2);
    }

    public function test_the_sent_twice_trace_ends_with_a_press_that_starts_nothing(): void
    {
        $beats = $this->beats(['--trouble' => 'sent-twice']);

        $this->assertSame(
            ['press', 'request', 'answer', 'pick', 'letter', 'sign', 'send', 'press'],
            $this->steps($beats),
        );
        $this->assertSame(
            ['member' => 'SAMPLE-0001', 'by' => 'staff', 'result' => 'same key, nothing new started', 'state' => 'sent'],
            end($beats)['data'],
        );
        $this->assertCount(1, app(FakeFax::class)->sent);
    }

    // The wrong person.

    public function test_a_guest_is_refused_before_the_ehr_is_asked_and_before_any_model_reply_is_read(): void
    {
        Queue::fake();

        try {
            PriorAuthRun::press(null, 'SAMPLE-0001', (string) Str::uuid());
            $this->fail('A guest started a prior authorization.');
        } catch (AuthorizationException) {
        }

        Http::assertNothingSent();
        // The model reply is read only inside the queued job. No job was
        // queued and no request was made.
        Queue::assertNothingPushed();
        $this->assertSame(0, PriorAuthorization::count());
    }

    public function test_someone_signed_in_who_may_not_start_one_is_refused_too(): void
    {
        Queue::fake();

        $this->expectException(AuthorizationException::class);

        PriorAuthRun::press($this->frontDesk(), 'SAMPLE-0001', (string) Str::uuid());
    }

    public function test_staff_may_not_sign_and_only_a_prescriber_may(): void
    {
        $auth = $this->startAndRun();

        foreach ([null, $this->staff(), $this->frontDesk()] as $who) {
            try {
                PriorAuthRun::sign($auth, $who);
                $this->fail('The wrong person signed the letter.');
            } catch (AuthorizationException) {
            }
        }
        $this->assertSame('drafted', $auth->letter->fresh()->state);

        PriorAuthRun::sign($auth, $this->prescriber());
        $this->assertSame('signed', $auth->letter->fresh()->state);
        $this->assertSame('Sample Prescriber', $auth->letter->fresh()->signer->name);
    }

    public function test_the_wrong_person_trace_shows_both_refusals_and_then_the_right_people(): void
    {
        $beats = $this->beats(['--trouble' => 'wrong-person']);

        $this->assertSame(
            ['press', 'press', 'request', 'answer', 'pick', 'letter', 'sign', 'sign', 'send'],
            $this->steps($beats),
        );
        $this->assertSame(['member' => 'SAMPLE-0001', 'by' => 'guest', 'result' => 'refused'], $beats[0]['data']);
        $this->assertSame(['by' => 'staff', 'result' => 'refused'], $this->allDataOf($beats, 'sign')[0]);
        $this->assertSame(['by' => 'prescriber', 'state' => 'signed'], $this->allDataOf($beats, 'sign')[1]);
    }

    // A person signs.

    public function test_an_unsigned_letter_is_never_sent(): void
    {
        $auth = $this->startAndRun();

        try {
            PriorAuthRun::send($auth);
            $this->fail('An unsigned letter was sent.');
        } catch (LetterNotSigned) {
        }

        $this->assertSame([], app(FakeFax::class)->sent);
        $this->assertSame('drafted', $auth->fresh()->status);
    }

    public function test_a_signed_letter_is_sent_once(): void
    {
        $auth = $this->startAndRun();
        PriorAuthRun::sign($auth, $this->prescriber());
        PriorAuthRun::send($auth->fresh());

        $this->assertSame('sent', $auth->fresh()->status);
        $this->assertCount(1, app(FakeFax::class)->sent);
    }

    // A missing field.

    public function test_a_record_without_a_field_the_letter_needs_stops_in_needs_review(): void
    {
        app(FakeEhrServer::class)->leaveOut('condition');

        $auth = $this->startAndRun();

        $this->assertSame('needs_review', $auth->status);
        $this->assertSame(0, Letter::count());
        $this->assertSame([], app(FakeFax::class)->sent);
    }

    public function test_the_missing_field_trace_stops_at_the_pick_and_says_which_field(): void
    {
        $beats = $this->beats(['--trouble' => 'missing-field']);

        $this->assertSame(['press', 'request', 'answer', 'pick'], $this->steps($beats));
        $this->assertArrayNotHasKey('condition', $this->dataOf($beats, 'answer'));
        $pick = $this->dataOf($beats, 'pick');
        $this->assertSame('recorded model reply', $pick['source']);
        $this->assertSame('condition', $pick['missing']);
        $this->assertSame('needs review', $pick['state']);
    }

    public function test_only_one_trouble_or_fail_at_at_a_time_and_only_known_ones(): void
    {
        $this->assertNotSame(0, \Illuminate\Support\Facades\Artisan::call('prior-auth:run', ['--trouble' => 'lost-fax']));
        $this->assertNotSame(0, \Illuminate\Support\Facades\Artisan::call('prior-auth:run', ['--trouble' => 'ehr-down', '--fail-at' => 'request']));
    }
}
