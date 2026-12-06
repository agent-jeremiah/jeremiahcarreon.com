//! The ledger never rewrites history. Rows are added, and never changed
//! or taken out. The model refuses both, and so does the table.

use laravel::Application;
use laravel::model::update;

use app::models::{APPEND_ONLY, LedgerEntry};

use super::helpers::*;

async fn first_row(app: &Application) -> LedgerEntry {
    run(app, "").await;

    LedgerEntry::query().order_by(LedgerEntry::id).first().await.unwrap().unwrap()
}

#[laravel::test]
async fn the_model_refuses_an_update(app: Application) {
    let mut row = first_row(&app).await;

    let result = update!(row { message: "Something else." }).await;

    assert!(result.is_err_and(|e| e.to_string().contains(APPEND_ONLY)));
}

#[laravel::test]
async fn the_model_refuses_a_delete(app: Application) {
    let row = first_row(&app).await;

    assert!(row.delete().await.is_err_and(|e| e.to_string().contains(APPEND_ONLY)));
}

#[laravel::test]
async fn the_table_refuses_an_update_that_skips_the_model(app: Application) {
    let row = first_row(&app).await;

    let result = LedgerEntry::query().filter(LedgerEntry::id.eq(row.id)).update().message("Something else.").await;

    assert!(result.is_err_and(|e| e.to_string().contains("append only")), "the table let a row change");
    let again = LedgerEntry::find_or_fail(row.id).await.unwrap();
    assert_eq!(again.message, row.message);
}

#[laravel::test]
async fn the_table_refuses_a_delete_that_skips_the_model(app: Application) {
    first_row(&app).await;
    let before = count("ledger_entries").await;

    let result = LedgerEntry::query().delete().await;

    assert!(result.is_err_and(|e| e.to_string().contains("append only")), "the table let rows be taken out");
    assert_eq!(count("ledger_entries").await, before);
}

#[laravel::test]
async fn a_retry_adds_rows_and_changes_none(app: Application) {
    run(&app, "").await;
    let normal = LedgerEntry::query().order_by(LedgerEntry::id).get().await.unwrap();

    run(&app, FAIL_AT).await;
    let after = LedgerEntry::query().order_by(LedgerEntry::id).get().await.unwrap();

    for (was, now) in normal.iter().zip(&after) {
        assert_eq!((was.id, &was.step, &was.message, &was.data), (now.id, &now.step, &now.message, &now.data));
    }
    let added: Vec<&str> = after[normal.len()..].iter().map(|row| row.step.as_str()).collect();
    assert_eq!(added, ["press", "request", "watch", "alert", "retry", "answer", "pick", "letter", "sign", "send"]);
}

#[laravel::test]
async fn every_row_has_a_short_plain_message_with_no_number(app: Application) {
    for options in ["", FAIL_AT, "--trouble=ehr-down", "--trouble=sent-twice", "--trouble=wrong-person", "--trouble=missing-field"] {
        run(&app, options).await;
    }

    let rows = LedgerEntry::query().get().await.unwrap();
    assert!(!rows.is_empty());
    for row in rows {
        let m = &row.message;
        assert!(
            !m.trim().is_empty() && m.len() <= 120 && !m.chars().any(|c| c.is_ascii_digit()) && m.ends_with('.'),
            "the {} row's message is not short and plain: {m}",
            row.step
        );
    }
}
