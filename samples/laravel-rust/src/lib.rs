//! The prior authorization sample in Laravel Rust. See README.md.

mod app;
mod config;
pub mod console;
pub mod data;
pub mod fakes;
pub mod fields;
pub mod models;
pub mod notifications;
pub mod policies;
pub mod priorauth;
pub mod schema;
pub mod testing;

pub use app::{configure, create};
