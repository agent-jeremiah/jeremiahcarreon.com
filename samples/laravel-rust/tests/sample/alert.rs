use laravel::testing::prelude::*;

use app::fakes::Fakes;
use app::notifications::StepStuck;

use super::helpers::*;

#[test]
fn the_message_is_short_names_the_step_and_holds_no_number() {
    for step in STORYBOARD {
        for will_retry in [true, false] {
            let alert = StepStuck { step: step.into(), reason: "The step gave no answer.".into(), will_retry };
            let message = alert.message();
            assert!(message.contains(&format!("{step} step")), "{message}");
            assert!(!message.chars().any(|c| c.is_ascii_digit()), "{message}");
            assert!(message.len() <= 160, "{message}");
        }
    }
}

#[test]
fn the_last_alert_says_the_job_stopped_and_a_person_must_finish_it() {
    let alert = StepStuck { step: "request".into(), reason: "The EHR gave no answer on any try.".into(), will_retry: false };

    assert_eq!(alert.message(), "Prior authorization stopped at the request step. The EHR gave no answer on any try. A person needs to finish it.");
    assert_eq!(alert.subject(), "Prior authorization stopped");
}

#[laravel::test]
async fn without_a_fake_the_three_channels_only_write_to_the_local_outbox(app: Application) {
    // No notification fake here. This is the alert as the run command
    // sends it. Each channel writes to a local outbox, and nothing is set
    // up to leave the machine.
    run(&app, FAIL_AT).await;

    let messages = app.resolve::<Fakes>().await.outbox.messages();
    let channels: Vec<&str> = messages.iter().map(|(channel, _)| channel.as_str()).collect();
    assert_eq!(channels, ["slack", "mail", "sms"]);
    assert!(messages.iter().all(|(_, text)| text == &messages[0].1), "the channels got different messages");
    assert!(messages[0].1.contains("request step"));
}

#[laravel::test]
async fn a_normal_run_leaves_the_outbox_empty(app: Application) {
    run(&app, "").await;

    assert!(app.resolve::<Fakes>().await.outbox.messages().is_empty());
}
