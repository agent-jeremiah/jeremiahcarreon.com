use crate::models::LedgerEntry;

/// What a run did, beat by beat, built from its ledger rows after
/// `after_id`. The run command prints one JSON line for each row, and the
/// site's data panel reads those lines. The row's message is for the
/// logs, and is left out.
pub async fn trace(after_id: i64) -> laravel::Result<Vec<String>> {
    let rows = LedgerEntry::query()
        .filter(LedgerEntry::id.gt(after_id))
        .order_by(LedgerEntry::id)
        .get()
        .await?;

    Ok(rows
        .into_iter()
        .map(|row| format!(r#"{{"step":{},"data":{}}}"#, serde_json::Value::String(row.step), row.data))
        .collect())
}
