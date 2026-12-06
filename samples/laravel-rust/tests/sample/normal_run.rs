use laravel::testing::prelude::*;
use serde_json::{Map, Value};

use app::fakes::Fakes;
use app::models::LedgerEntry;

use super::helpers::*;

#[laravel::test]
async fn the_seven_steps_run_once_each_in_order(app: Application) {
    assert_eq!(steps(&beats(&app, "").await), STORYBOARD);
}

#[laravel::test]
async fn the_trace_is_the_ledger_row_for_row(app: Application) {
    let got = beats(&app, "").await;
    let rows = LedgerEntry::query().order_by(LedgerEntry::id).get().await.unwrap();

    assert_eq!(rows.len(), got.len());
    for (row, beat) in rows.iter().zip(&got) {
        assert_eq!(row.step, beat.step);
        assert_eq!(row.data, serde_json::to_string(&beat.data).unwrap());
    }
}

#[laravel::test]
async fn the_press_is_by_staff_and_the_request_asks_the_ehr_for_the_sample_member(app: Application) {
    let b = beats(&app, "").await;

    assert_eq!(data_of(&b, "press"), &of(&[("member", "SAMPLE-0001"), ("by", "staff")]));
    assert_eq!(data_of(&b, "request"), &of(&[("ehr", "Sample EHR"), ("member", "SAMPLE-0001"), ("result", "answered")]));
}

#[laravel::test]
async fn the_answer_is_the_record_in_the_sample_data(app: Application) {
    let file: Value = serde_json::from_str(app::data::EHR).unwrap();
    let record: Map<String, Value> = file["patients"]["SAMPLE-0001"].as_object().unwrap().clone();

    assert_eq!(data_of(&beats(&app, "").await, "answer"), &record);
}

#[laravel::test]
async fn the_pick_comes_from_the_recorded_model_reply(app: Application) {
    let reply: Value = serde_json::from_str(app::data::RECORDED_PICK).unwrap();
    let fields: Vec<&str> = reply["reply"]["fields"].as_array().unwrap().iter().map(|f| f.as_str().unwrap()).collect();
    let b = beats(&app, "").await;
    let pick = data_of(&b, "pick");

    let mut keys = vec!["source", "fields"];
    keys.extend(&fields);
    assert_eq!(pick.keys().map(String::as_str).collect::<Vec<_>>(), keys);
    assert_eq!(get(pick, "source"), "recorded model reply");
    assert_eq!(get(pick, "fields"), fields.join(", "));
    assert_eq!(get(pick, "patient"), "Pat Example");
    assert_eq!(get(pick, "requested"), "Medication A");
}

#[laravel::test]
async fn the_recorded_model_reply_leaves_fields_out(app: Application) {
    let b = beats(&app, "").await;

    assert!(data_of(&b, "answer").contains_key("allergies"));
    assert!(!data_of(&b, "pick").contains_key("allergies"));
}

#[laravel::test]
async fn the_letter_is_drafted_from_the_picked_values(app: Application) {
    let b = beats(&app, "").await;
    let letter = data_of(&b, "letter");

    assert_eq!(get(letter, "to"), "Sample Health Plan");
    assert_eq!(get(letter, "subject"), "Prior authorization for Medication A");
    let text = get(letter, "text");
    for value in ["Pat Example", "SAMPLE-0001", "Sample Health Plan", "Condition X", "Medication A", "Medication B and Medication C"] {
        assert!(text.contains(value), "the letter lacks {value}");
    }
    assert!(!text.contains('{'), "a blank in the template was not filled");
    assert!(!text.contains("None listed"), "a field that was not picked reached the letter");
}

#[laravel::test]
async fn a_prescriber_signs_the_letter_before_it_is_sent(app: Application) {
    assert_eq!(data_of(&beats(&app, "").await, "sign"), &of(&[("by", "prescriber"), ("state", "signed")]));
}

#[laravel::test]
async fn the_letter_goes_by_the_way_the_plan_takes_and_only_the_fake_records_it(app: Application) {
    let b = beats(&app, "").await;
    let fakes = app.resolve::<Fakes>().await;

    assert_eq!(data_of(&b, "send"), &of(&[("by", "fax"), ("to", "Sample Health Plan"), ("result", "recorded by the fake, nothing sent")]));
    assert_eq!((fakes.fax.sent().len(), fakes.mail.sent().len(), fakes.email.sent().len()), (1, 0, 0));
    let sent = &fakes.fax.sent()[0];
    assert_eq!(sent.text, get(data_of(&b, "letter"), "text"));
    assert_eq!(sent.state, "signed");
}

#[laravel::test]
async fn a_run_that_works_sends_no_alert(app: Application) {
    beats(&app, "").await;

    assert!(app.resolve::<Fakes>().await.outbox.messages().is_empty());
}
