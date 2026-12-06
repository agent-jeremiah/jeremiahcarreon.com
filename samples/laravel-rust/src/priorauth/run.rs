//! The prior authorization job, from one button press to a sent letter.
//!
//! `press` runs when staff click the button. It checks who they are and
//! queues the `Run` job. The queue then runs `handle`: ask the EHR, pick
//! the fields, draft the letter. A prescriber signs it with `sign`, and
//! `send` sends it.
//!
//! The site's code view shows this file. The "step:" comments mark the
//! lines of each step, so the view can light them as the job moves. Every
//! step adds one row to the ledger, and the trace is built from those
//! rows.

use laravel::auth::{Ability, Access};
use laravel::model::{FoundOrCreated, create, update};
use laravel::notification;
use laravel::queue::{Attempt, Queueable, job};

use crate::fakes::Fakes;
use crate::fields::{self, Fields};
use crate::models::{Letter, PriorAuthorization, User, log};
use crate::notifications::{CHANNELS, Staff, StepStuck};
use crate::policies::PriorAuthorizationPolicy;
use crate::priorauth::{EHR_NAME, Ehr, NO_ANSWER, draft_letter, recorded_model_reply};

/// The refusal to send a letter no prescriber has signed.
pub const NOT_SIGNED: &str = "Only a signed letter can be sent.";

/// How many times the queue runs the job. It matches `tries` below.
const TRIES: u32 = 2;

/// The queued job for one prior authorization.
#[derive(Queueable)]
pub struct Run {
    pub prior_authorization_id: i64,
}

/// Starts a prior authorization for one patient. `key` is the press's
/// idempotency key.
pub async fn press(user: Option<&User>, member: &str, key: &str) -> laravel::Result<PriorAuthorization> {
    // step: press
    // Staff clicked one button for one patient. First, may they? The
    // policy decides, before the EHR is asked or any model reply read.
    let may = PriorAuthorizationPolicy::start.check(user, ()).await?;
    if !may.allowed() {
        let by = user.map_or("guest", |user| user.role.as_str());
        log(None, "press", fields::of(&[("member", member), ("by", by), ("result", "refused")]), format!("Refused. {}", denial(may.clone()))).await?;
        may.authorize()?;
    }
    let user = user.expect("the policy refuses a guest");

    // The same key always finds the same prior authorization. A second
    // press starts nothing and gets the first one back.
    let pa = match crate::models::start_once(key, member, user).await? {
        FoundOrCreated::Found(pa) => {
            log(Some(&pa), "press", fields::of(&[("member", member), ("by", &user.role), ("result", "same key, nothing new started"), ("state", &pa.status)]), "Same key as before. Nothing new was started.").await?;
            return Ok(pa);
        }
        FoundOrCreated::Created(pa) => pa,
    };

    log(Some(&pa), "press", fields::of(&[("member", member), ("by", &user.role)]), "Staff started a prior authorization for one patient.").await?;
    Run { prior_authorization_id: pa.id }.dispatch().await?;

    Ok(pa)
    // end step
}

// The queue runs this job up to twice. After a failed try it waits the
// backoff and then runs it again. The wait is short so the sample runs
// fast. A real system would wait longer.
#[job(tries = 2, backoff = 1.seconds())]
impl Run {
    async fn handle(self, attempt: &Attempt) -> laravel::Result<()> {
        let mut pa = PriorAuthorization::find_or_fail(self.prior_authorization_id).await?;
        let attempt = attempt.number();
        let ehr = Ehr::new().await?;

        // step: request
        // Ask the EHR for the patient's record, through Laravel Rust's HTTP
        // client. A timeout is what "no answer" means here.
        let record = match ehr.patient(&pa.member).await {
            Err(error) if error.to_string() == NO_ANSWER => return no_answer(&mut pa, attempt, error).await,
            other => other?,
        };
        if attempt == 1 {
            log(Some(&pa), "request", fields::of(&[("ehr", EHR_NAME), ("member", &pa.member), ("result", "answered")]), "The EHR answered.").await?;
        }
        // end step

        // step: retry
        // This is the queue's second try at the job, set up by `tries` and
        // `backoff` above. No retry is written by hand.
        if attempt > 1 {
            log(Some(&pa), "retry", fields::of(&[("step", "request"), ("result", "answered")]), "The queue tried again, and the EHR answered.").await?;
        }
        // end step

        // step: answer
        // The patient's record came back.
        log(Some(&pa), "answer", record.clone(), "The patient's record came back.").await?;
        // end step

        // step: pick
        // The agent picks the fields the letter needs. The pick is a
        // recorded model reply. No model is called.
        let wanted = recorded_model_reply()?;
        let missing: Vec<&str> = wanted.iter().map(String::as_str).filter(|field| fields::get(&record, field).is_none()).collect();
        if !missing.is_empty() {
            return needs_review(&mut pa, &wanted, &missing).await;
        }
        let mut picked = Fields::new();
        for field in &wanted {
            picked.insert(field.clone(), record[field].clone());
        }
        let mut data = fields::of(&[("source", "recorded model reply"), ("fields", &wanted.join(", "))]);
        data.extend(picked.clone());
        log(Some(&pa), "pick", data, "The recorded model reply picked the fields for the letter.").await?;
        // end step

        // step: letter
        // Fill the blanks of the letter template with the picked values. The
        // letter is a draft until a prescriber signs it.
        let draft = draft_letter(&picked)?;
        let letter = create!(Letter {
            prior_authorization_id: pa.id,
            addressed_to: draft.to.as_str(),
            subject: draft.subject.as_str(),
            text: draft.text.as_str(),
            send_by: fields::get(&record, "plan_takes").unwrap_or_default(),
            state: "drafted",
        })
        .await?;
        update!(pa { status: "drafted" }).await?;
        log(Some(&pa), "letter", fields::of(&[("to", &letter.addressed_to), ("subject", &letter.subject), ("text", &letter.text)]), "The letter was drafted. It waits for a signature.").await
        // end step
    }

    // trouble: ehr-down

    /// The queue calls this when the job has failed on its last try.
    async fn failed(self, error: &laravel::Error) -> laravel::Result<()> {
        // Every try timed out. The job stops, says so in the ledger, and
        // tells staff that a person needs to finish it.
        let mut pa = PriorAuthorization::find_or_fail(self.prior_authorization_id).await?;
        let reason = if error.to_string() == NO_ANSWER { "The EHR gave no answer on any try." } else { "The EHR call failed." };
        let stopped = StepStuck { step: "request".into(), reason: reason.into(), will_retry: false };
        update!(pa { status: "failed" }).await?;
        log(Some(&pa), "watch", fields::of(&[("step", &stopped.step), ("state", "stopped"), ("reason", &stopped.reason)]), "The request step failed on every try. The job stopped.").await?;
        let message = stopped.message();
        notification::to(&Staff).send(stopped).await?;
        log(Some(&pa), "alert", fields::of(&[("channels", &CHANNELS.join(", ")), ("message", &message)]), "Staff were told a person needs to finish it.").await
    }

    // end trouble
}

/// Has a person sign the letter.
pub async fn sign(pa: &mut PriorAuthorization, user: Option<&User>) -> laravel::Result<()> {
    // step: sign
    // A person reads the letter and signs it. Only a prescriber may.
    let may = PriorAuthorizationPolicy::sign.check(user, &*pa).await?;
    if !may.allowed() {
        let by = user.map_or("guest", |user| user.role.as_str());
        log(Some(pa), "sign", fields::of(&[("by", by), ("result", "refused")]), format!("Refused. {}", denial(may.clone()))).await?;
        may.authorize()?;
    }
    let user = user.expect("the policy refuses a guest");
    let mut letter = letter_of(pa).await?;
    update!(letter { state: "signed", signed_by: user.id }).await?;
    update!(pa { status: "signed" }).await?;
    log(Some(pa), "sign", fields::of(&[("by", &user.role), ("state", "signed")]), "A prescriber signed the letter.").await
    // end step
}

/// Sends the signed letter.
pub async fn send(pa: &mut PriorAuthorization) -> laravel::Result<()> {
    // step: send
    // Send the letter the way the plan takes it. An unsigned letter is
    // never sent. Each way is a fake that records the letter. Nothing
    // leaves the machine.
    let letter = letter_of(pa).await?;
    if !letter.is_signed() {
        return Err(laravel::Error::msg(NOT_SIGNED));
    }
    let fakes = laravel::resolve::<Fakes>().await?;
    let by = letter.send_by.clone();
    fakes.sender(&by)?.send(letter.clone());
    update!(pa { status: "sent" }).await?;
    log(Some(pa), "send", fields::of(&[("by", &by), ("to", &letter.addressed_to), ("result", "recorded by the fake, nothing sent")]), format!("The letter was sent by {by} to a fake. Nothing left the machine.")).await
    // end step
}

/// The EHR gave no answer. Mark the step stuck, tell staff, and let the
/// queue try again.
async fn no_answer(pa: &mut PriorAuthorization, attempt: u32, no_answer: laravel::Error) -> laravel::Result<()> {
    if attempt == 1 {
        log(Some(pa), "request", fields::of(&[("ehr", EHR_NAME), ("member", &pa.member), ("result", "no answer")]), "The EHR gave no answer in time.").await?;
    } else {
        log(Some(pa), "retry", fields::of(&[("step", "request"), ("result", "no answer")]), "The queue tried again, and the EHR gave no answer.").await?;
    }

    if attempt < TRIES {
        // step: watch
        // The watch catches a step with no answer and marks it stuck.
        let stuck = StepStuck { step: "request".into(), reason: NO_ANSWER.into(), will_retry: true };
        update!(pa { status: "stuck" }).await?;
        log(Some(pa), "watch", fields::of(&[("step", &stuck.step), ("state", "stuck"), ("reason", &stuck.reason)]), "The request step is stuck.").await?;
        // end step

        // step: alert
        // One alert goes to staff on Slack, mail, and text at once.
        let message = stuck.message();
        notification::to(&Staff).send(stuck).await?;
        log(Some(pa), "alert", fields::of(&[("channels", &CHANNELS.join(", ")), ("message", &message)]), "Staff were alerted on Slack, mail, and text.").await?;
        // end step
    }

    // The queue sees this error, waits the backoff, and runs the job
    // again. After the last try it calls `failed` above.
    Err(no_answer)
}

/// A field the letter needs is not in the record. A person must look.
async fn needs_review(pa: &mut PriorAuthorization, wanted: &[String], missing: &[&str]) -> laravel::Result<()> {
    // trouble: missing-field
    // No letter is drafted from a record with a gap. The run stops and
    // waits for a person, and the ledger says which field is missing.
    update!(pa { status: "needs_review" }).await?;
    log(
        Some(pa),
        "pick",
        fields::of(&[("source", "recorded model reply"), ("fields", &wanted.join(", ")), ("missing", &missing.join(", ")), ("state", "needs review")]),
        format!("The record has no {}. A person needs to review it.", missing.join(" or ")),
    )
    .await
    // end trouble
}

async fn letter_of(pa: &PriorAuthorization) -> laravel::Result<Letter> {
    Letter::query()
        .filter(Letter::prior_authorization_id.eq(pa.id))
        .first()
        .await?
        .ok_or_else(|| laravel::Error::msg(format!("Prior authorization {} has no letter.", pa.id)))
}

/// The message a policy gave when it refused.
fn denial(access: Access) -> String {
    access.authorize().err().map(|error| error.to_string()).unwrap_or_default()
}

/// Says whether an error is a policy's refusal. A refusal from
/// `Access::authorize` carries the status 403, Forbidden.
pub fn is_refusal(error: &laravel::Error) -> bool {
    error.status().as_u16() == 403
}
