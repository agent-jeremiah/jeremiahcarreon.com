use std::time::Duration;

use laravel::http::client::{self, Error};

use crate::fakes::Fakes;
use crate::fields::{self, Fields};

/// The name the trace shows for the EHR.
pub const EHR_NAME: &str = "Sample EHR";

/// How long the HTTP client waits for the EHR. It is short so the sample
/// runs fast. A real EHR would get a few seconds.
pub const EHR_TIMEOUT: Duration = Duration::from_millis(250);

/// The error when the EHR gives no answer before the timeout.
pub const NO_ANSWER: &str = "The EHR gave no answer.";

/// Asks the EHR over HTTP, with Laravel Rust's HTTP client. The client
/// waits a set time for an answer. If none comes, that is a timeout, and
/// `patient` says so with an error. It never hands back an empty record.
pub struct Ehr {
    base_url: String,
}

impl Ehr {
    /// The EHR at the fake's address on this machine.
    pub async fn new() -> laravel::Result<Self> {
        let fakes = laravel::resolve::<Fakes>().await?;

        Ok(Self { base_url: fakes.ehr.url().await? })
    }

    /// Asks for the patient's record.
    pub async fn patient(&self, member: &str) -> laravel::Result<Fields> {
        let response = client::base_url(&self.base_url)
            .accept_json()
            .get(format!("/patients/{member}"))
            .timeout(EHR_TIMEOUT)
            .await;

        match response {
            Err(Error::Connection(e)) if e.is_timeout() => Err(laravel::Error::msg(NO_ANSWER)),
            Err(e) => Err(laravel::Error::msg(e.to_string())),
            Ok(response) if response.status().as_u16() == 404 => {
                Err(laravel::Error::msg(format!("The EHR has no patient {member}.")))
            }
            Ok(response) if !response.status().is_success() => {
                Err(laravel::Error::msg(format!("The EHR answered with status {}.", response.status())))
            }
            Ok(response) => fields::parse(&response.text()),
        }
    }
}
