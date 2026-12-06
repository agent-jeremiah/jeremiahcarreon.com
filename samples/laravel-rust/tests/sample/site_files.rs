//! The site's code view reads site.json, the step marks in the flow file,
//! and the trouble marks wherever they are. These tests hold all three to
//! the shape the site expects.

use std::collections::BTreeMap;
use std::path::Path;

use serde_json::Value;

use super::helpers::*;
use super::traces::TRACES;

const MARK_STEPS: [&str; 10] = ["press", "request", "watch", "alert", "retry", "answer", "pick", "letter", "sign", "send"];

const MARK_TROUBLES: [&str; 4] = ["ehr-down", "missing-field", "sent-twice", "wrong-person"];

fn site() -> serde_json::Map<String, Value> {
    serde_json::from_str(&sample("site.json")).expect("site.json is JSON")
}

#[derive(Debug)]
struct Mark {
    kind: String,
    id: String,
    body: String,
}

/// The marks of a file. Fails on a mark that opens inside another, one
/// that shares a line with code, or one that never ends.
fn marks(path: &str) -> Vec<Mark> {
    let mut found = Vec::new();
    let mut open: Option<Mark> = None;
    for (n, line) in sample(path).lines().enumerate() {
        let trimmed = line.trim();
        let where_ = format!("{path}:{}", n + 1);
        if let Some(rest) = trimmed.strip_prefix("// step: ").map(|id| ("step", id)).or_else(|| trimmed.strip_prefix("// trouble: ").map(|id| ("trouble", id))) {
            let (kind, id) = rest;
            assert!(id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-'), "a mark id at {where_} has odd characters");
            assert!(open.is_none(), "a mark opens inside another at {where_}");
            open = Some(Mark { kind: kind.into(), id: id.into(), body: String::new() });
        } else if let Some(kind) = trimmed.strip_prefix("// end ") {
            let mark = open.take().unwrap_or_else(|| panic!("a mark ends that never opened at {where_}"));
            assert_eq!(mark.kind, kind, "a mark ends as the wrong kind at {where_}");
            found.push(mark);
        } else {
            assert!(
                !["// step:", "// trouble:", "// end step", "// end trouble"].iter().any(|m| line.contains(m)),
                "a mark shares {where_} with code"
            );
            if let Some(mark) = open.as_mut() {
                mark.body.push_str(line);
                mark.body.push('\n');
            }
        }
    }
    assert!(open.is_none(), "a mark in {path} never ends");

    found
}

fn ids(found: &[Mark], kind: &str) -> Vec<String> {
    found.iter().filter(|m| m.kind == kind).map(|m| m.id.clone()).collect()
}

fn rust_files() -> Vec<String> {
    fn walk(dir: &Path, root: &Path, out: &mut Vec<String>) {
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                walk(&path, root, out);
            } else if path.extension().is_some_and(|e| e == "rs") {
                out.push(path.strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/"));
            }
        }
    }
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let mut out = Vec::new();
    for dir in ["src", "database"] {
        walk(&root.join(dir), root, &mut out);
    }

    out
}

#[test]
fn site_json_names_the_sample_and_its_two_commands() {
    let site = site();

    assert_eq!(site.keys().map(String::as_str).collect::<Vec<_>>(), ["language", "framework", "beta", "job", "flow", "files", "runs", "run", "test"]);
    assert_eq!(site["language"], "Rust");
    assert_eq!(site["framework"], "Laravel Rust");
    assert_eq!(site["beta"], true);
    // The MCP server's blueprints read the job to tie the sample to it.
    assert_eq!(site["job"], "prior-authorization");
    assert_eq!(site["flow"], "src/priorauth/run.rs");
    assert_eq!(site["run"], "docker compose run --rm sample ./app prior-auth:run");
    assert_eq!(site["test"], "docker compose run --rm sample cargo test --offline");
}

#[test]
fn every_file_site_json_lists_exists_and_has_a_title() {
    let site = site();
    let files = site["files"].as_array().unwrap();

    assert_eq!(files[0]["path"], site["flow"], "the flow file should be shown first");
    for file in files {
        let path = file["path"].as_str().unwrap();
        assert!(Path::new(env!("CARGO_MANIFEST_DIR")).join(path).is_file(), "{path} is missing");
        assert!(!file["title"].as_str().unwrap().trim().is_empty());
    }
}

#[test]
fn the_flow_file_marks_each_step_once() {
    let mut got = ids(&marks(site()["flow"].as_str().unwrap()), "step");
    got.sort();
    let mut want = MARK_STEPS.to_vec();
    want.sort();

    assert_eq!(got, want);
}

#[test]
fn the_seven_storyboard_steps_are_marked_in_the_order_they_run() {
    let got: Vec<String> = ids(&marks(site()["flow"].as_str().unwrap()), "step").into_iter().filter(|id| STORYBOARD.contains(&id.as_str())).collect();

    assert_eq!(got, STORYBOARD);
}

#[test]
fn no_step_mark_is_outside_the_flow_file() {
    let flow = site()["flow"].as_str().unwrap().to_owned();
    for path in rust_files() {
        if path != flow {
            assert!(ids(&marks(&path), "step").is_empty(), "{path} has a step mark");
        }
    }
}

#[test]
fn each_trouble_is_marked_once_in_a_file_site_json_lists() {
    let listed: Vec<String> = site()["files"].as_array().unwrap().iter().map(|f| f["path"].as_str().unwrap().to_owned()).collect();
    let mut where_: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for path in rust_files() {
        for mark in marks(&path).into_iter().filter(|m| m.kind == "trouble") {
            assert!(!mark.body.trim().is_empty(), "the {} mark holds no code", mark.id);
            where_.entry(mark.id).or_default().push(path.clone());
        }
    }

    assert_eq!(where_.keys().map(String::as_str).collect::<Vec<_>>(), MARK_TROUBLES);
    for (id, paths) in where_ {
        assert!(paths.len() == 1 && listed.contains(&paths[0]), "{id} is marked in {paths:?}");
    }
}

#[test]
fn compose_has_the_command_service_and_a_queue_worker_and_no_network() {
    let compose = sample("compose.yaml");
    let services = compose.split("\nservices:\n").nth(1).unwrap().split("\nvolumes:").next().unwrap();
    let names: Vec<&str> = services.lines().filter_map(|l| l.strip_prefix("  ").and_then(|l| l.strip_suffix(':'))).filter(|l| !l.starts_with(' ')).collect();

    assert_eq!(names, ["sample", "worker"]);
    // Every service runs with no network at all.
    assert_eq!(compose.matches("network_mode: none").count(), 2);
    let worker = services.split("  worker:\n").nth(1).unwrap();
    assert!(worker.lines().any(|l| l.starts_with("    command: ") && l.contains("./app queue:work")), "the worker should run queue:work");
    // The command service only runs when it is named, so
    // "docker compose up" starts the worker alone.
    let command_service = services.split("  sample:\n").nth(1).unwrap().split("\n\n").next().unwrap();
    assert!(command_service.contains(r#"    profiles: ["cli"]"#));
}

#[test]
fn every_step_in_every_trace_has_a_mark() {
    for (file, _) in TRACES {
        for beat in parse(&sample(file)) {
            assert!(MARK_STEPS.contains(&beat.step.as_str()), "{file} has an unmarked step {}", beat.step);
        }
    }
}

#[test]
fn the_sample_data_holds_no_number_but_the_member_id() {
    for (name, text) in [("ehr.json", app::data::EHR), ("recorded-pick.json", app::data::RECORDED_PICK), ("letter.txt", app::data::LETTER)] {
        assert!(!text.replace("SAMPLE-0001", "").chars().any(|c| c.is_ascii_digit()), "{name} holds a number");
    }
}

#[test]
fn the_recorded_model_reply_says_what_it_is() {
    let reply: Value = serde_json::from_str(app::data::RECORDED_PICK).unwrap();
    let note = reply["note"].as_str().unwrap();

    assert!(note.contains("recorded model reply") && note.contains("No model is called"));
}
