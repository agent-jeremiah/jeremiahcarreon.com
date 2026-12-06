//! The four troubles the site's code view shows: the EHR is down, the
//! button is pressed twice, the wrong person acts, and a field is missing.

use laravel::Application;
use laravel::notification;
use laravel::testing::prelude::*;

use app::fakes::Fakes;
use app::models::{Letter, PriorAuthorization, User};
use app::notifications::StepStuck;
use app::priorauth::{self, Ehr, NOT_SIGNED, NO_ANSWER, drain, is_refusal, press, send, sign};

use super::helpers::*;

fn key() -> String {
    laravel::str::uuid().to_string()
}

/// Presses the button and works the queue.
async fn start_and_run(app: &Application, by: &User) -> PriorAuthorization {
    let pa = press(Some(by), "SAMPLE-0001", &key()).await.unwrap();
    drain(app).await.unwrap();

    PriorAuthorization::find_or_fail(pa.id).await.unwrap()
}

async fn letter_of(pa: &PriorAuthorization) -> Letter {
    Letter::query().filter(Letter::prior_authorization_id.eq(pa.id)).first().await.unwrap().unwrap()
}

// The EHR is down.

#[laravel::test]
async fn when_the_ehr_never_answers_the_job_stops_after_its_tries_and_says_so(app: Application) {
    let sent = notification::fake();
    let b = beats(&app, "--trouble=ehr-down").await;

    assert_eq!(steps(&b), ["press", "request", "watch", "alert", "retry", "watch", "alert"]);
    assert_eq!(data_of(&b, "retry"), &of(&[("step", "request"), ("result", "no answer")]));
    assert_eq!(get(all_data_of(&b, "watch")[1], "state"), "stopped");
    assert!(get(all_data_of(&b, "alert")[1], "message").contains("A person needs to finish it."));

    let pa = PriorAuthorization::query().first().await.unwrap().unwrap();
    assert_eq!(pa.status, "failed");
    assert_eq!(count("failed_jobs").await, 1);
    assert_eq!(count("letters").await, 0);
    sent.assert_sent_times::<StepStuck>(2);
}

#[laravel::test]
async fn no_answer_is_a_timeout_from_the_http_client_and_never_an_empty_record(app: Application) {
    app.resolve::<Fakes>().await.ehr.give_no_answer_ever();

    let result = Ehr::new().await.unwrap().patient("SAMPLE-0001").await;

    assert_eq!(result.unwrap_err().to_string(), NO_ANSWER);
}

// Sent twice.

#[laravel::test]
async fn two_presses_with_the_same_key_make_one_request_one_letter_and_one_send(app: Application) {
    let staff = user("Sample Staff", "staff").await;
    let prescriber = user("Sample Prescriber", "prescriber").await;
    let key = key();

    let first = press(Some(&staff), "SAMPLE-0001", &key).await.unwrap();
    drain(&app).await.unwrap();
    let mut first = PriorAuthorization::find_or_fail(first.id).await.unwrap();
    sign(&mut first, Some(&prescriber)).await.unwrap();
    send(&mut first).await.unwrap();

    let second = press(Some(&staff), "SAMPLE-0001", &key).await.unwrap();

    assert_eq!(second.id, first.id);
    assert_eq!(second.status, "sent");
    assert_eq!(count("jobs").await, 0);
    assert_eq!(count("prior_authorizations").await, 1);
    assert_eq!(count("letters").await, 1);
    assert_eq!(app.resolve::<Fakes>().await.fax.sent().len(), 1);
}

#[laravel::test]
async fn two_presses_with_different_keys_make_two_requests(app: Application) {
    let staff = user("Sample Staff", "staff").await;
    press(Some(&staff), "SAMPLE-0001", &key()).await.unwrap();
    press(Some(&staff), "SAMPLE-0001", &key()).await.unwrap();

    assert_eq!(count("prior_authorizations").await, 2);
    assert_eq!(count("jobs").await, 2);
    let _ = app;
}

#[laravel::test]
async fn the_sent_twice_trace_ends_with_a_press_that_starts_nothing(app: Application) {
    let b = beats(&app, "--trouble=sent-twice").await;

    assert_eq!(steps(&b), ["press", "request", "answer", "pick", "letter", "sign", "send", "press"]);
    assert_eq!(
        b.last().unwrap().data,
        of(&[("member", "SAMPLE-0001"), ("by", "staff"), ("result", "same key, nothing new started"), ("state", "sent")])
    );
    assert_eq!(app.resolve::<Fakes>().await.fax.sent().len(), 1);
}

// The wrong person.

#[laravel::test]
async fn a_guest_is_refused_before_the_ehr_is_asked_and_before_any_model_reply_is_read(app: Application) {
    let result = press(None, "SAMPLE-0001", &key()).await;

    assert!(result.as_ref().is_err_and(is_refusal), "a guest started a prior authorization");
    // The model reply is read only inside the queued job. No job was
    // queued, no request was made, and the EHR was not asked.
    assert_eq!(app.resolve::<Fakes>().await.ehr.asked(), 0);
    assert_eq!(count("jobs").await, 0);
    assert_eq!(count("prior_authorizations").await, 0);
}

#[laravel::test]
async fn someone_signed_in_who_may_not_start_one_is_refused_too(_app: Application) {
    let front_desk = user("Sample Front Desk", "front desk").await;

    assert!(press(Some(&front_desk), "SAMPLE-0001", &key()).await.is_err_and(|e| is_refusal(&e)));
}

#[laravel::test]
async fn staff_may_not_sign_and_only_a_prescriber_may(app: Application) {
    let staff = user("Sample Staff", "staff").await;
    let front_desk = user("Sample Front Desk", "front desk").await;
    let mut pa = start_and_run(&app, &staff).await;

    for who in [None, Some(&staff), Some(&front_desk)] {
        assert!(sign(&mut pa, who).await.is_err_and(|e| is_refusal(&e)), "the wrong person signed");
    }
    assert_eq!(letter_of(&pa).await.state, "drafted");

    let prescriber = user("Sample Prescriber", "prescriber").await;
    sign(&mut pa, Some(&prescriber)).await.unwrap();
    let letter = letter_of(&pa).await;
    assert_eq!(letter.state, "signed");
    assert_eq!(letter.signed_by, Some(prescriber.id));
}

#[laravel::test]
async fn the_wrong_person_trace_shows_both_refusals_and_then_the_right_people(app: Application) {
    let b = beats(&app, "--trouble=wrong-person").await;

    assert_eq!(steps(&b), ["press", "press", "request", "answer", "pick", "letter", "sign", "sign", "send"]);
    assert_eq!(b[0].data, of(&[("member", "SAMPLE-0001"), ("by", "guest"), ("result", "refused")]));
    assert_eq!(all_data_of(&b, "sign")[0], &of(&[("by", "staff"), ("result", "refused")]));
    assert_eq!(all_data_of(&b, "sign")[1], &of(&[("by", "prescriber"), ("state", "signed")]));
}

// A person signs.

#[laravel::test]
async fn an_unsigned_letter_is_never_sent(app: Application) {
    let staff = user("Sample Staff", "staff").await;
    let mut pa = start_and_run(&app, &staff).await;

    assert_eq!(send(&mut pa).await.unwrap_err().to_string(), NOT_SIGNED);
    assert!(app.resolve::<Fakes>().await.fax.sent().is_empty());
    assert_eq!(pa.status, "drafted");
}

// A missing field.

#[laravel::test]
async fn a_record_without_a_field_the_letter_needs_stops_in_needs_review(app: Application) {
    let staff = user("Sample Staff", "staff").await;
    app.resolve::<Fakes>().await.ehr.leave_out("condition");

    let pa = start_and_run(&app, &staff).await;

    assert_eq!(pa.status, "needs_review");
    assert_eq!(count("letters").await, 0);
}

#[laravel::test]
async fn the_missing_field_trace_stops_at_the_pick_and_says_which_field(app: Application) {
    let b = beats(&app, "--trouble=missing-field").await;

    assert_eq!(steps(&b), ["press", "request", "answer", "pick"]);
    assert!(!data_of(&b, "answer").contains_key("condition"));
    let pick = data_of(&b, "pick");
    assert_eq!(get(pick, "source"), "recorded model reply");
    assert_eq!(get(pick, "missing"), "condition");
    assert_eq!(get(pick, "state"), "needs review");
}

#[laravel::test]
async fn only_one_trouble_or_fail_at_at_a_time_and_only_known_ones(app: Application) {
    for line in ["prior-auth:run --trouble=lost-fax", "prior-auth:run --trouble=ehr-down --fail-at=request"] {
        assert_ne!(app.command(line).await.exit_code(), 0, "{line} should be refused");
    }
    let _ = priorauth::EHR_NAME;
}
