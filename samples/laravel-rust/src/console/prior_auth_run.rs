use laravel::Application;
use laravel::console::{Console, command};
use laravel::model::create;

use crate::fakes::Fakes;
use crate::models::{LedgerEntry, PriorAuthorization, User};
use crate::priorauth::{self, drain, is_refusal, press, send, sign};
use crate::schema;

/// The four troubles the command can show.
const TROUBLES: [&str; 4] = ["ehr-down", "sent-twice", "wrong-person", "missing-field"];

/// The one patient in the sample data.
const MEMBER: &str = "SAMPLE-0001";

/// Run the prior authorization job on the sample data and print its trace.
///
/// The command plays the people. Staff press the button, the queue works
/// the job, and a prescriber signs the letter. Each trouble changes one
/// thing, so the code view can show how the job handles it.
#[command("prior-auth:run")]
pub async fn prior_auth_run(
    /// Make this step give no answer on the first try. Only "request" can.
    #[arg(long)]
    fail_at: Option<String>,
    /// Show one trouble: ehr-down, sent-twice, wrong-person, or missing-field.
    #[arg(long)]
    trouble: Option<String>,
    console: &mut Console,
    app: &Application,
) -> laravel::Result<u8> {
    let fail_at = fail_at.as_deref();
    let trouble = trouble.as_deref();
    if fail_at.is_some_and(|step| step != "request") {
        console.error("Only the request step can be made to fail in this sample.");
        return Ok(2);
    }
    if trouble.is_some_and(|t| !TROUBLES.contains(&t)) {
        console.error(format!("The troubles are: {}.", TROUBLES.join(", ")));
        return Ok(2);
    }
    if fail_at.is_some() && trouble.is_some() {
        console.error("Choose --fail-at or --trouble, not both.");
        return Ok(2);
    }

    // The database lives in memory, so each run starts empty.
    schema::migrate().await?;
    let staff = create!(User { name: "Sample Staff", role: "staff" }).await?;
    let prescriber = create!(User { name: "Sample Prescriber", role: "prescriber" }).await?;
    let before = LedgerEntry::query().latest(LedgerEntry::id).first().await?.map_or(0, |row: LedgerEntry| row.id);

    let fakes = laravel::resolve::<Fakes>().await?;
    fakes.ehr.answer_normally();
    match (fail_at, trouble) {
        (Some("request"), _) => fakes.ehr.give_no_answer_on_first_try(),
        (_, Some("ehr-down")) => fakes.ehr.give_no_answer_ever(),
        (_, Some("missing-field")) => fakes.ehr.leave_out("condition"),
        _ => {}
    }

    if trouble == Some("wrong-person") {
        refused(press(None, MEMBER, &new_key()).await)?;
    }

    let key = new_key();
    let pa = press(Some(&staff), MEMBER, &key).await?;
    drain(app).await?;
    let mut pa = PriorAuthorization::find_or_fail(pa.id).await?;

    if pa.status == "drafted" {
        if trouble == Some("wrong-person") {
            refused(sign(&mut pa, Some(&staff)).await)?;
        }
        sign(&mut pa, Some(&prescriber)).await?;
        send(&mut pa).await?;
    }

    if trouble == Some("sent-twice") {
        press(Some(&staff), MEMBER, &key).await?;
    }

    for line in priorauth::trace(before).await? {
        console.line(line);
    }

    Ok(0)
}

/// Checks that the policy refused. The refusal is in the ledger.
fn refused<T>(result: laravel::Result<T>) -> laravel::Result<()> {
    match result {
        Err(error) if is_refusal(&error) => Ok(()),
        Err(error) => Err(error),
        Ok(_) => Err(laravel::Error::msg("The wrong person was let through.")),
    }
}

/// A fresh idempotency key for one press.
fn new_key() -> String {
    laravel::str::uuid().to_string()
}
