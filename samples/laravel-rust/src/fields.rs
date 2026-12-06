//! Named text values, kept in the order they came in. The traces show
//! values in order.

use serde_json::{Map, Value};

/// A list of named text values in order. serde_json keeps the order,
/// with its preserve_order feature.
pub type Fields = Map<String, Value>;

/// Builds a list from key and value pairs.
pub fn of(pairs: &[(&str, &str)]) -> Fields {
    pairs.iter().map(|(key, value)| ((*key).to_owned(), Value::String((*value).to_owned()))).collect()
}

/// The text value for key.
pub fn get<'a>(fields: &'a Fields, key: &str) -> Option<&'a str> {
    fields.get(key).and_then(Value::as_str)
}

/// Reads a JSON object whose values are all text.
pub fn parse(json: &str) -> laravel::Result<Fields> {
    let fields: Fields = serde_json::from_str(json).map_err(|e| laravel::Error::msg(e.to_string()))?;
    if fields.values().all(Value::is_string) {
        Ok(fields)
    } else {
        Err(laravel::Error::msg("every value must be text"))
    }
}
