use laravel::Application;
use laravel::model::create;
use laravel::testing::MakesConsoleRequests;
use serde_json::{Map, Value};

use app::models::User;

/// One line of a trace.
#[derive(Debug, Clone, PartialEq)]
pub struct Beat {
    pub step: String,
    pub data: Map<String, Value>,
}

/// Runs the command the way site.json does, and returns what it printed.
pub async fn run(app: &Application, options: &str) -> String {
    let result = app.command(format!("prior-auth:run {options}").trim()).await;
    assert_eq!(result.exit_code(), 0, "the run did not finish: {}", result.error_output());

    result.output().to_owned()
}

/// Runs the command and reads its trace.
pub async fn beats(app: &Application, options: &str) -> Vec<Beat> {
    parse(&run(app, options).await)
}

/// Reads a trace. Every line is a step and its data, and every value is
/// plain text.
pub fn parse(output: &str) -> Vec<Beat> {
    output
        .lines()
        .map(|line| {
            let value: Map<String, Value> = serde_json::from_str(line).expect("a trace line is JSON");
            assert_eq!(value.keys().collect::<Vec<_>>(), ["step", "data"], "a trace line is not a plain beat: {line}");
            let data = value["data"].as_object().expect("data is an object").clone();
            assert!(data.values().all(Value::is_string), "a value is not plain text: {line}");
            Beat { step: value["step"].as_str().expect("step is text").to_owned(), data }
        })
        .collect()
}

pub fn steps(beats: &[Beat]) -> Vec<&str> {
    beats.iter().map(|beat| beat.step.as_str()).collect()
}

/// The data of the one beat with this step id.
pub fn data_of<'a>(beats: &'a [Beat], step: &str) -> &'a Map<String, Value> {
    let all = all_data_of(beats, step);
    assert_eq!(all.len(), 1, "the trace should have one {step} beat");

    all[0]
}

pub fn all_data_of<'a>(beats: &'a [Beat], step: &str) -> Vec<&'a Map<String, Value>> {
    beats.iter().filter(|beat| beat.step == step).map(|beat| &beat.data).collect()
}

pub fn get<'a>(data: &'a Map<String, Value>, key: &str) -> &'a str {
    data.get(key).and_then(Value::as_str).unwrap_or_else(|| panic!("no {key} in {data:?}"))
}

/// Builds a map from key and value pairs, in order.
pub fn of(pairs: &[(&str, &str)]) -> Map<String, Value> {
    app::fields::of(pairs)
}

/// Reads a file from the sample's own folder.
pub fn sample(name: &str) -> String {
    std::fs::read_to_string(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(name)).unwrap_or_else(|e| panic!("{name}: {e}"))
}

/// The rows in a table.
pub async fn count(table: &'static str) -> u64 {
    laravel::db::table(table).count().await.expect("count") as u64
}

pub async fn user(name: &str, role: &str) -> User {
    create!(User { name, role }).await.expect("a user")
}

pub const FAIL_AT: &str = "--fail-at=request";

pub const STORYBOARD: [&str; 7] = ["press", "request", "answer", "pick", "letter", "sign", "send"];
