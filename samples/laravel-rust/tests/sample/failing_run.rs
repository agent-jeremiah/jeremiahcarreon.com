use laravel::notification;
use laravel::testing::prelude::*;

use app::fakes::Fakes;
use app::notifications::{MailOutbox, SlackOutbox, SmsOutbox, Staff, StepStuck};

use super::helpers::*;

#[laravel::test]
async fn the_stuck_request_is_watched_alerted_retried_and_the_job_goes_on(app: Application) {
    assert_eq!(
        steps(&beats(&app, FAIL_AT).await),
        ["press", "request", "watch", "alert", "retry", "answer", "pick", "letter", "sign", "send"]
    );
}

#[laravel::test]
async fn the_first_request_times_out_and_the_watch_marks_it_stuck(app: Application) {
    let b = beats(&app, FAIL_AT).await;

    assert_eq!(get(data_of(&b, "request"), "result"), "no answer");
    assert_eq!(data_of(&b, "watch"), &of(&[("step", "request"), ("state", "stuck"), ("reason", "The EHR gave no answer.")]));
}

#[laravel::test]
async fn the_retry_is_the_queue_trying_the_job_again_with_the_jobs_own_tries(app: Application) {
    let b = beats(&app, FAIL_AT).await;

    // The EHR was asked twice: once on each try the worker made. Nothing
    // in the job asks it a second time by hand.
    assert_eq!(app.resolve::<Fakes>().await.ehr.asked(), 2);
    assert_eq!(data_of(&b, "retry"), &of(&[("step", "request"), ("result", "answered")]));
    assert_eq!(count("jobs").await, 0);
    assert_eq!(count("failed_jobs").await, 0);
}

#[test]
fn the_job_sets_its_own_tries_and_backoff() {
    let source = sample("src/priorauth/run.rs");

    assert!(source.contains("#[job(tries = 2, backoff = 1.seconds())]"), "the job should set its own tries and backoff");
}

#[laravel::test]
async fn after_the_retry_the_job_is_the_same_job_a_normal_run_does(app: Application) {
    let failing = beats(&app, FAIL_AT).await;
    let normal = beats(&app, "").await;

    for step in ["answer", "pick", "letter", "sign", "send"] {
        assert_eq!(data_of(&normal, step), data_of(&failing, step), "the {step} step changed");
    }
}

#[laravel::test]
async fn one_alert_goes_out_on_slack_mail_and_text_with_the_same_message(app: Application) {
    let sent = notification::fake();
    beats(&app, FAIL_AT).await;

    sent.assert_sent_times::<StepStuck>(1);
    sent.assert_sent_to_where::<StepStuck>(&Staff, |s| {
        let message = s.notification().message();
        s.message::<SlackOutbox>().is_some_and(|m| m.text == message)
            && s.message::<MailOutbox>().is_some_and(|m| m.text == message)
            && s.message::<SmsOutbox>().is_some_and(|m| m.body == message)
            && message.contains("request step")
            && message.contains("stuck")
    });
}

#[laravel::test]
async fn the_alert_beat_shows_the_channels_and_the_message_that_was_sent(app: Application) {
    let sent = notification::fake();
    let b = beats(&app, FAIL_AT).await;
    let alert = data_of(&b, "alert");

    assert_eq!(get(alert, "channels"), "slack, mail, sms");
    let message = get(alert, "message").to_owned();
    sent.assert_sent_where::<StepStuck>(move |s| s.notification().message() == message);
}

#[laravel::test]
async fn the_alert_names_the_step_but_not_the_patient(app: Application) {
    let b = beats(&app, FAIL_AT).await;
    let message = get(data_of(&b, "alert"), "message");

    assert!(message.contains("request"));
    for private in ["Pat Example", "SAMPLE-0001", "Condition X", "Medication"] {
        assert!(!message.contains(private), "the alert names {private}");
    }
}

#[laravel::test]
async fn only_the_request_step_can_be_made_to_fail(app: Application) {
    let result = app.command("prior-auth:run --fail-at=letter").await;

    assert_ne!(result.exit_code(), 0);
    assert!(result.error_output().contains("Only the request step"));
}
