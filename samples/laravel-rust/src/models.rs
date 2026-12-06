//! The sample's models.

use laravel::model::{Changes, Hooks, create, model};
use laravel::time::Timestamp;

use crate::fields::Fields;

/// Someone who uses the sample: staff, a prescriber, or the front desk.
/// The role decides what they may do. The sample keeps no email address
/// and no password.
#[model]
pub struct User {
    pub id: i64,
    pub name: String,
    pub role: String,
    pub created_at: Option<Timestamp>,
    pub updated_at: Option<Timestamp>,
}

/// One prior authorization for one patient. Its status moves from started
/// to drafted, signed, and sent. It can also be stuck, failed, or waiting
/// for a person in needs_review.
#[model]
pub struct PriorAuthorization {
    pub id: i64,
    pub idempotency_key: String,
    pub member: String,
    pub started_by: i64,
    pub status: String,
    pub created_at: Option<Timestamp>,
    pub updated_at: Option<Timestamp>,
}

/// The letter to the plan. The job drafts it, and it stays a draft until a
/// prescriber signs it. Only a signed letter can be sent.
#[model]
pub struct Letter {
    pub id: i64,
    pub prior_authorization_id: i64,
    pub addressed_to: String,
    pub subject: String,
    pub text: String,
    pub send_by: String,
    pub state: String,
    pub signed_by: Option<i64>,
    pub created_at: Option<Timestamp>,
    pub updated_at: Option<Timestamp>,
}

impl Letter {
    /// Says whether a prescriber has signed the letter.
    pub fn is_signed(&self) -> bool {
        self.state == "signed" && self.signed_by.is_some()
    }
}

/// One row of the ledger: a step, its values as text, and a short plain
/// message. Rows are only ever added. The model refuses to change or
/// delete one, and the table refuses too.
#[model(hooks)]
pub struct LedgerEntry {
    pub id: i64,
    pub prior_authorization_id: Option<i64>,
    pub step: String,
    pub message: String,
    pub data: String,
    pub created_at: Option<Timestamp>,
}

/// The refusal for any try to change or delete a ledger row.
pub const APPEND_ONLY: &str = "The ledger is append only.";

impl Hooks for LedgerEntry {
    async fn updating(&mut self, _changes: &Changes<Self>) -> laravel::Result<()> {
        Err(laravel::Error::msg(APPEND_ONLY))
    }

    async fn deleting(&self) -> laravel::Result<()> {
        Err(laravel::Error::msg(APPEND_ONLY))
    }
}

/// Adds one row to the ledger. `for_` is None for a press that was
/// refused, because no prior authorization was started.
pub async fn log(for_: Option<&PriorAuthorization>, step: &str, data: Fields, message: impl Into<String>) -> laravel::Result<()> {
    let data = serde_json::to_string(&data).map_err(|e| laravel::Error::msg(e.to_string()))?;
    let message: String = message.into();
    create!(LedgerEntry {
        prior_authorization_id: for_.map(|pa| pa.id),
        step,
        message: message.as_str(),
        data: data.as_str(),
    })
    .await?;

    Ok(())
}

// trouble: sent-twice

/// Starts one prior authorization for this key, or finds the one the key
/// already started. The key column is unique, and first_or_create leans
/// on that. So two presses with the same key, even at the same moment,
/// get one row. Found or Created says which press came first.
pub async fn start_once(key: &str, member: &str, user: &User) -> laravel::Result<laravel::model::FoundOrCreated<PriorAuthorization>> {
    PriorAuthorization::first_or_create(
        PriorAuthorization::idempotency_key.eq(key),
        create!(PriorAuthorization { idempotency_key: key, member, started_by: user.id, status: "started" }),
    )
    .found_or_created()
    .await
}

// end trouble
