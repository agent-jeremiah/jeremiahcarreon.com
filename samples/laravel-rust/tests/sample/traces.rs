//! The site's data panel shows the committed traces. These tests run the
//! job fresh and check that its output is each file, byte for byte. So
//! the panel shows what CI ran.

use laravel::testing::prelude::*;

use super::helpers::*;

pub const TRACES: [(&str, &str); 6] = [
    ("trace.json", ""),
    ("trace-fail.json", FAIL_AT),
    ("trace-ehr-down.json", "--trouble=ehr-down"),
    ("trace-sent-twice.json", "--trouble=sent-twice"),
    ("trace-wrong-person.json", "--trouble=wrong-person"),
    ("trace-missing-field.json", "--trouble=missing-field"),
];

async fn fresh_run_matches(app: Application, index: usize) {
    let (file, options) = TRACES[index];
    let committed = sample(file);

    assert!(!committed.is_empty());
    assert_eq!(run(&app, options).await, committed, "a fresh run does not print {file}");
}

#[laravel::test]
async fn a_fresh_run_prints_exactly_trace_json(app: Application) {
    fresh_run_matches(app, 0).await;
}

#[laravel::test]
async fn a_fresh_run_prints_exactly_trace_fail_json(app: Application) {
    fresh_run_matches(app, 1).await;
}

#[laravel::test]
async fn a_fresh_run_prints_exactly_trace_ehr_down_json(app: Application) {
    fresh_run_matches(app, 2).await;
}

#[laravel::test]
async fn a_fresh_run_prints_exactly_trace_sent_twice_json(app: Application) {
    fresh_run_matches(app, 3).await;
}

#[laravel::test]
async fn a_fresh_run_prints_exactly_trace_wrong_person_json(app: Application) {
    fresh_run_matches(app, 4).await;
}

#[laravel::test]
async fn a_fresh_run_prints_exactly_trace_missing_field_json(app: Application) {
    fresh_run_matches(app, 5).await;
}

#[test]
fn the_committed_traces_hold_no_number_but_the_member_id() {
    for (file, _) in TRACES {
        let text = sample(file).replace("SAMPLE-0001", "");
        assert!(!text.chars().any(|c| c.is_ascii_digit()), "{file} holds a number");
    }
}

#[laravel::test]
async fn the_six_runs_print_six_different_traces(app: Application) {
    let mut seen = std::collections::HashSet::new();
    for (_, options) in TRACES {
        seen.insert(run(&app, options).await);
    }

    assert_eq!(seen.len(), TRACES.len());
}

#[laravel::test]
async fn a_second_run_in_the_same_app_prints_only_its_own_beats(app: Application) {
    run(&app, "--trouble=missing-field").await;

    assert_eq!(run(&app, "").await, sample("trace.json"));
}
