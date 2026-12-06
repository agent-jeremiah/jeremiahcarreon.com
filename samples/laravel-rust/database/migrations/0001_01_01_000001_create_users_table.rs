// The table code lives in src/schema.rs, so the run command can build the
// same tables. See that file.
use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    crate::schema::create_users_table(tx).await
}
