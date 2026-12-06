//! The fakes for everything that would leave the machine: the EHR, the
//! three ways to send a letter, and the alert outbox.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::OnceCell;

use crate::data;
use crate::fields::{self, Fields};
use crate::models::Letter;

/// The fakes, one of each for the app.
#[derive(Default)]
pub struct Fakes {
    pub ehr: FakeEhr,
    pub mail: Sender,
    pub fax: Sender,
    pub email: Sender,
    pub outbox: Outbox,
}

impl Fakes {
    /// The sender with this name.
    pub fn sender(&self, name: &str) -> laravel::Result<&Sender> {
        match name {
            "mail" => Ok(&self.mail),
            "fax" => Ok(&self.fax),
            "email" => Ok(&self.email),
            _ => Err(laravel::Error::msg(format!("There is no way to send a letter by {name}."))),
        }
    }
}

#[derive(Default)]
struct EhrModes {
    no_answer_next: bool,
    no_answer_ever: bool,
    leave_out: Option<String>,
    asked: u32,
}

/// The fake EHR: a small HTTP server on this machine, at localhost. It
/// answers from data/ehr.json. It can be told to give no answer, or to
/// leave a field out of the record.
///
/// When it gives no answer, it truly gives none: it holds the request
/// until the client gives up. So "no answer" is the HTTP client's own
/// timeout.
#[derive(Default)]
pub struct FakeEhr {
    modes: Arc<Mutex<EhrModes>>,
    address: OnceCell<String>,
}

impl FakeEhr {
    /// Answers every request from the file again.
    pub fn answer_normally(&self) {
        let mut modes = self.modes.lock().unwrap();
        *modes = EhrModes { asked: modes.asked, ..EhrModes::default() };
    }

    /// Gives no answer to the next request only.
    pub fn give_no_answer_on_first_try(&self) {
        self.modes.lock().unwrap().no_answer_next = true;
    }

    /// Gives no answer to any request, as if the EHR were down.
    pub fn give_no_answer_ever(&self) {
        self.modes.lock().unwrap().no_answer_ever = true;
    }

    /// Leaves this field out of every record.
    pub fn leave_out(&self, field: &str) {
        self.modes.lock().unwrap().leave_out = Some(field.to_owned());
    }

    /// How many requests reached the fake EHR.
    pub fn asked(&self) -> u32 {
        self.modes.lock().unwrap().asked
    }

    /// The fake's address, such as "http://localhost:<port>". It starts
    /// the server the first time it is asked.
    pub async fn url(&self) -> laravel::Result<String> {
        let modes = self.modes.clone();
        self.address
            .get_or_try_init(|| async move {
                let listener = TcpListener::bind("localhost:0").await.map_err(to_error)?;
                let port = listener.local_addr().map_err(to_error)?.port();
                tokio::spawn(async move {
                    while let Ok((stream, _)) = listener.accept().await {
                        tokio::spawn(answer(stream, modes.clone()));
                    }
                });

                Ok(format!("http://localhost:{port}"))
            })
            .await
            .cloned()
    }
}

/// Answers one request.
async fn answer(mut stream: TcpStream, modes: Arc<Mutex<EhrModes>>) {
    let mut request = Vec::new();
    let mut buffer = [0; 1024];
    while !request.windows(4).any(|w| w == b"\r\n\r\n") {
        match stream.read(&mut buffer).await {
            Ok(0) | Err(_) => return,
            Ok(n) => request.extend_from_slice(&buffer[..n]),
        }
    }

    let (silent, leave_out) = {
        let mut modes = modes.lock().unwrap();
        modes.asked += 1;
        let silent = modes.no_answer_ever || modes.no_answer_next;
        modes.no_answer_next = false;
        (silent, modes.leave_out.clone())
    };
    if silent {
        // Say nothing. The client gives up at its timeout.
        tokio::time::sleep(Duration::from_secs(60)).await;
        return;
    }

    let line = String::from_utf8_lossy(&request);
    let path = line.split_whitespace().nth(1).unwrap_or_default();
    let member = path.rsplit('/').next().unwrap_or_default();
    let (status, body) = match patient(member) {
        Some(mut record) => {
            if let Some(field) = leave_out {
                record.shift_remove(&field);
            }
            ("200 OK", serde_json::to_string(&record).unwrap_or_default())
        }
        None => ("404 Not Found", r#"{"message":"No such patient."}"#.to_owned()),
    };
    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes()).await;
}

fn patient(member: &str) -> Option<Fields> {
    let file: serde_json::Value = serde_json::from_str(data::EHR).ok()?;
    let record = file.get("patients")?.get(member)?;

    fields::parse(&record.to_string()).ok()
}

fn to_error(error: std::io::Error) -> laravel::Error {
    laravel::Error::msg(error.to_string())
}

/// Stands in for one way to send a letter: mail, fax, or email. It only
/// records the letter. Nothing leaves the machine.
#[derive(Default)]
pub struct Sender {
    sent: Mutex<Vec<Letter>>,
}

impl Sender {
    /// Records the letter.
    pub fn send(&self, letter: Letter) {
        self.sent.lock().unwrap().push(letter);
    }

    /// The letters this fake recorded.
    pub fn sent(&self) -> Vec<Letter> {
        self.sent.lock().unwrap().clone()
    }
}

/// Where the alert channels write in this sample. Nothing in it is sent.
#[derive(Default)]
pub struct Outbox {
    messages: Mutex<Vec<(String, String)>>,
}

impl Outbox {
    /// Puts one message in the outbox.
    pub fn add(&self, channel: &str, text: &str) {
        self.messages.lock().unwrap().push((channel.to_owned(), text.to_owned()));
    }

    /// What the outbox holds, in order, as (channel, text).
    pub fn messages(&self) -> Vec<(String, String)> {
        self.messages.lock().unwrap().clone()
    }
}
