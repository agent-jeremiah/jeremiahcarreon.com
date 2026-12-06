use crate::data;
use crate::fields::{self, Fields};

/// A drafted letter, before it is saved.
pub struct Draft {
    pub to: String,
    pub subject: String,
    pub text: String,
}

/// Fills each blank of data/letter.txt, such as {patient}, with a picked
/// value.
pub fn draft_letter(picked: &Fields) -> laravel::Result<Draft> {
    let mut text = String::new();
    let mut rest = data::LETTER;
    while let Some(start) = rest.find('{') {
        let end = rest[start..].find('}').map(|end| start + end).unwrap_or(rest.len());
        let blank = &rest[start + 1..end];
        let value = fields::get(picked, blank)
            .ok_or_else(|| laravel::Error::msg(format!("The letter needs {blank}, and it was not picked.")))?;
        text.push_str(&rest[..start]);
        text.push_str(value);
        rest = &rest[(end + 1).min(rest.len())..];
    }
    text.push_str(rest);

    Ok(Draft {
        to: fields::get(picked, "plan").unwrap_or_default().to_owned(),
        subject: format!("Prior authorization for {}", fields::get(picked, "requested").unwrap_or_default()),
        text,
    })
}
