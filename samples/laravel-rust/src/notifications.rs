//! The alert staff get when a step is stuck.
//!
//! Laravel Rust's own mail and SMS channels check the address and the
//! phone number before they send, even under their fakes. This sample
//! keeps no address and no number, and runs with no network. So the alert
//! goes out through three small channels of the sample's own, made with
//! `#[notification::channel]`. Each writes its message to the local
//! outbox. Nothing is sent.

use laravel::notification;
use laravel::notification::Receives;
use serde::{Deserialize, Serialize};

use crate::fakes::Fakes;

/// The alert's three channels, in the order they go out.
pub const CHANNELS: [&str; 3] = ["slack", "mail", "sms"];

/// The alert staff get when a step of the job is stuck. One notification
/// goes out on three channels at once: Slack, mail, and text (SMS).
///
/// Each channel carries the same short message. It names the step and
/// never the patient, because Slack and text are not the place for health
/// details.
pub struct StepStuck {
    pub step: String,
    pub reason: String,
    pub will_retry: bool,
}

impl StepStuck {
    /// The one short message every channel carries.
    pub fn message(&self) -> String {
        if self.will_retry {
            format!("Prior authorization is stuck at the {} step. {} The job is trying the step again.", self.step, self.reason)
        } else {
            format!("Prior authorization stopped at the {} step. {} A person needs to finish it.", self.step, self.reason)
        }
    }

    /// The mail's subject line.
    pub fn subject(&self) -> &'static str {
        if self.will_retry { "Prior authorization is stuck" } else { "Prior authorization stopped" }
    }
}

#[notification]
impl StepStuck {
    #[via(SlackOutbox)]
    fn slack(&self, _staff: &Staff) -> SlackText {
        SlackText { text: self.message() }
    }

    #[via(MailOutbox)]
    fn mail(&self, _staff: &Staff) -> MailText {
        MailText { subject: self.subject().to_owned(), text: self.message() }
    }

    #[via(SmsOutbox)]
    fn sms(&self, _staff: &Staff) -> SmsText {
        SmsText { body: self.message() }
    }
}

/// Who the alert goes to: the on-call staff. Each route is a name for the
/// outbox, not an address or a number.
pub struct Staff;

impl Receives<SlackOutbox> for Staff {
    fn route(&self) -> Option<String> {
        Some("#prior-auth".to_owned())
    }
}

impl Receives<MailOutbox> for Staff {
    fn route(&self) -> Option<String> {
        Some("on-call staff".to_owned())
    }
}

impl Receives<SmsOutbox> for Staff {
    fn route(&self) -> Option<String> {
        Some("on-call staff".to_owned())
    }
}

/// The alert as a Slack message.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct SlackText {
    pub text: String,
}

/// The alert as a mail.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct MailText {
    pub subject: String,
    pub text: String,
}

/// The alert as a text message.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct SmsText {
    pub body: String,
}

#[derive(Clone, Copy)]
pub struct SlackOutbox;

#[notification::channel(name = "slack-outbox")]
impl SlackOutbox {
    async fn send(_route: String, message: SlackText) -> laravel::Result<()> {
        laravel::resolve::<Fakes>().await?.outbox.add("slack", &message.text);
        Ok(())
    }
}

#[derive(Clone, Copy)]
pub struct MailOutbox;

#[notification::channel(name = "mail-outbox")]
impl MailOutbox {
    async fn send(_route: String, message: MailText) -> laravel::Result<()> {
        laravel::resolve::<Fakes>().await?.outbox.add("mail", &message.text);
        Ok(())
    }
}

#[derive(Clone, Copy)]
pub struct SmsOutbox;

#[notification::channel(name = "sms-outbox")]
impl SmsOutbox {
    async fn send(_route: String, message: SmsText) -> laravel::Result<()> {
        laravel::resolve::<Fakes>().await?.outbox.add("sms", &message.body);
        Ok(())
    }

    /// Keeps a text message to one SMS.
    fn check(message: &SmsText) -> laravel::Result<()> {
        if message.body.is_empty() || message.body.len() > 160 {
            return Err(laravel::Error::msg("a text message must hold one short message"));
        }
        Ok(())
    }
}
