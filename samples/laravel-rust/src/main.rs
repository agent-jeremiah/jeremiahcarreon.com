//! The prior authorization sample in Laravel Rust. Run it with
//! "./app prior-auth:run". See README.md.

use std::process::ExitCode;

fn main() -> ExitCode {
    app::configure().run()
}
