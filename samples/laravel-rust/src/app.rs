use laravel::Application;
use laravel::foundation::ApplicationBuilder;

use crate::fakes::Fakes;

laravel::db::migrations!(fn migrations = "database/migrations");

/// The app's parts. The sample has no web pages. It is one console
/// command and its tests.
pub fn configure() -> ApplicationBuilder {
    Application::configure()
        .with_migrations(migrations())
        // One of each fake for the whole run, so the command and the tests
        // see what each fake recorded.
        .with_services(|app| {
            app.instance(Fakes::default());
        })
}

pub fn create() -> Application {
    configure().create()
}
