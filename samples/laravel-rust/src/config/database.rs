use laravel::config::database::{ConnectionConfig, Database};
use laravel::config::{self, Env};

/// One database: SQLite in memory, unless DATABASE_URL names a file. Each
/// run then starts empty, and nothing is kept after it ends. The queue
/// uses the same database. The queue worker service in compose.yaml sets
/// a SQLite file instead.
#[config::section]
fn database(env: &Env) -> Database {
    let url = env.get::<String>("DATABASE_URL").unwrap_or_else(|| "sqlite::memory:".to_owned());
    let mut connection = ConnectionConfig::new(url);
    // An in-memory database lives in one connection. Keep it open.
    connection.max_connections = 1;
    connection.idle_timeout = None;
    connection.max_lifetime = None;

    let mut database = Database { default: "sqlite".into(), connections: Default::default() };
    database.add_connection("sqlite", connection);

    database
}
