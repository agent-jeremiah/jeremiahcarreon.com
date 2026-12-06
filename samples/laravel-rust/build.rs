// The migrations! macro reads database/migrations when the crate builds.
// This tells Cargo to build again when a migration changes.
fn main() {
    println!("cargo::rerun-if-changed=database/migrations");
}
