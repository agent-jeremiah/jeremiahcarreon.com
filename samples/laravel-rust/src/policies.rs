//! Who may do what. The platform enforces this, not a prompt.

use laravel::auth::{Access, policy};

use crate::models::{PriorAuthorization, User};

pub struct PriorAuthorizationPolicy;

// trouble: wrong-person

#[policy]
impl PriorAuthorizationPolicy {
    /// Start a prior authorization: staff and prescribers may. A guest,
    /// with no user at all, is refused with its own message.
    pub fn start(user: Option<&User>) -> Access {
        match user {
            None => Access::deny("A guest may not start a prior authorization."),
            Some(user) if user.role == "staff" || user.role == "prescriber" => Access::allow(),
            Some(_) => Access::deny("Only staff may start a prior authorization."),
        }
    }

    /// Sign its letter: only a prescriber may.
    pub fn sign(user: Option<&User>, _prior_authorization: &PriorAuthorization) -> Access {
        match user {
            None => Access::deny("A guest may not sign the letter."),
            Some(user) if user.role == "prescriber" => Access::allow(),
            Some(_) => Access::deny("Only a prescriber may sign the letter."),
        }
    }
}

// end trouble
