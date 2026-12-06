use std::time::Duration;

use laravel::Application;
use laravel::testing::MakesConsoleRequests;

/// Works the queue until it is empty, with Laravel Rust's own queue
/// worker, the "queue:work" command. A job that fails waits out its
/// backoff on the queue, and the worker picks it up again. In a real
/// system a long running queue:work process does this.
///
/// Laravel Rust 0.2.0 has no public way to run the worker from inside a
/// command. So this runs "queue:work --stop-when-empty" through the
/// framework's own console runner, and runs it again while a job waits
/// out its backoff.
pub async fn drain(app: &Application) -> laravel::Result<()> {
    let queue = laravel::queue::manager();
    let connection = queue.default_connection().to_owned();
    loop {
        let worked = app.command("queue:work --stop-when-empty").await;
        if worked.exit_code() != 0 {
            return Err(laravel::Error::msg(format!("queue:work failed: {}", worked.error_output())));
        }
        let sizes = queue.sizes(&connection, "default").await?.unwrap_or_default();
        if sizes.pending + sizes.delayed + sizes.reserved == 0 {
            return Ok(());
        }
        // A job is waiting out its backoff. Look again soon.
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
}
