//! The app for tests.

use laravel::Application;
use laravel::foundation::ApplicationBuilder;

/// A fresh app for a test, with its own empty database in memory.
pub fn create() -> Application {
    configure().create()
}

/// The queue is the database driver, so a failed job is tried again by
/// the worker, with the job's own tries and backoff. The sync driver runs
/// a job once and has no retry.
pub fn configure() -> ApplicationBuilder {
    crate::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_envs([
            ("APP_ENV", "testing"),
            ("CACHE_STORE", "memory"),
            ("QUEUE_CONNECTION", "database"),
            ("MAIL_MAILER", "log"),
            ("SMS_SENDER", "log"),
        ])
        .refresh_database()
}
