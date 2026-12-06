use laravel::testing::prelude::*;

use app::fakes::Fakes;
use app::fields;
use app::priorauth::{Ehr, NO_ANSWER, draft_letter, recorded_model_reply};

#[test]
fn a_field_list_refuses_a_value_that_is_not_plain_text() {
    assert!(fields::parse(r#"{"tried":["Medication B"]}"#).is_err());
}

#[test]
fn a_field_list_keeps_its_order() {
    let list = fields::parse(r#"{"press":"one","answer":"two","alert":"three"}"#).unwrap();

    assert_eq!(serde_json::to_string(&list).unwrap(), r#"{"press":"one","answer":"two","alert":"three"}"#);
}

#[laravel::test]
async fn the_fake_ehr_gives_no_answer_once_when_told_and_then_answers(app: Application) {
    app.resolve::<Fakes>().await.ehr.give_no_answer_on_first_try();
    let ehr = Ehr::new().await.unwrap();

    assert_eq!(ehr.patient("SAMPLE-0001").await.unwrap_err().to_string(), NO_ANSWER);
    for _ in 0..2 {
        let record = ehr.patient("SAMPLE-0001").await.unwrap();
        assert_eq!(fields::get(&record, "patient"), Some("Pat Example"));
    }
}

#[laravel::test]
async fn the_fake_ehr_knows_only_the_sample_member(_app: Application) {
    let error = Ehr::new().await.unwrap().patient("SOMEONE-ELSE").await.unwrap_err();

    assert_ne!(error.to_string(), NO_ANSWER);
}

#[test]
fn the_recorded_model_reply_names_the_fields_to_pick() {
    assert_eq!(recorded_model_reply().unwrap(), ["patient", "member", "plan", "condition", "requested", "tried"]);
}

#[test]
fn a_letter_with_a_blank_that_was_not_picked_is_refused() {
    let picked = fields::of(&[("patient", "Pat Example"), ("plan", "Sample Health Plan"), ("requested", "Medication A")]);

    assert!(draft_letter(&picked).is_err());
}
