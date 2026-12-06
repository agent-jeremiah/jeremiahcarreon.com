//! The sample's tables. The migration files in database/migrations call
//! these. The database is SQLite in memory, and Laravel Rust 0.2.0 has no
//! public way to run the migrations from a command, so the run command
//! calls these itself when the tables are missing.

use laravel::db::AnyTransaction;

mod queue_tables {
    laravel::queue::tables!();
}

/// The queue's own tables: jobs, failed_jobs, and the batch tables.
pub async fn create_jobs_table(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    queue_tables::migrate(tx).await
}

/// The people who use the sample. Each has a name and a role, and
/// nothing else: no email address and no password.
pub async fn create_users_table(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("users", |table| {
            table.id();
            table.string("name");
            table.string("role");
            table.timestamps();
        })
        .await
}

/// One row for each prior authorization, and one letter for each. The
/// idempotency key is unique, so the same press can never start two.
pub async fn create_prior_authorizations_table(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("prior_authorizations", |table| {
            table.id();
            table.string("idempotency_key").unique();
            table.string("member");
            table.foreign_id("started_by").references("users");
            table.string("status");
            table.timestamps();
        })
        .await?;

    tx.schema()
        .create("letters", |table| {
            table.id();
            table.foreign_id("prior_authorization_id").unique().constrained();
            table.string("addressed_to");
            table.string("subject");
            table.text("text");
            // How the plan takes letters: mail, fax, or email.
            table.string("send_by");
            table.string("state");
            table.foreign_id("signed_by").nullable().references("users");
            table.timestamps();
        })
        .await
}

/// The ledger. Every beat of every run adds one row. A row is never
/// changed and never taken out. The LedgerEntry model refuses both. The
/// two triggers make the table refuse them too, so a query that skips the
/// model can't rewrite history either.
pub async fn create_ledger_entries_table(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("ledger_entries", |table| {
            table.id();
            // Empty for a press that was refused, because no prior
            // authorization was started.
            table.foreign_id("prior_authorization_id").nullable().constrained();
            table.string("step");
            table.string("message");
            table.json("data");
            table.timestamp("created_at").nullable();
        })
        .await?;

    tx.query(
        "CREATE TRIGGER ledger_entries_no_update BEFORE UPDATE ON ledger_entries \
         BEGIN SELECT RAISE(ABORT, 'The ledger is append only.'); END",
    )
    .statement()
    .await?;
    tx.query(
        "CREATE TRIGGER ledger_entries_no_delete BEFORE DELETE ON ledger_entries \
         BEGIN SELECT RAISE(ABORT, 'The ledger is append only.'); END",
    )
    .statement()
    .await?;

    Ok(())
}

/// Builds every table, unless the tables are there already.
pub async fn migrate() -> laravel::Result<()> {
    laravel::db::transaction(async |tx| {
        if tx.schema().has_table("ledger_entries").await? {
            return Ok(());
        }
        create_jobs_table(tx).await?;
        create_users_table(tx).await?;
        create_prior_authorizations_table(tx).await?;
        create_ledger_entries_table(tx).await
    })
    .await
}
