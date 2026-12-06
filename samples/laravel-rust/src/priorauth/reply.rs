use crate::data;

/// The fields the letter needs, in order. In a live system a model would
/// make this pick. Here it is a recorded model reply, read from
/// data/recorded-pick.json. No model is called and no API key is used.
pub fn recorded_model_reply() -> laravel::Result<Vec<String>> {
    let reply: serde_json::Value = serde_json::from_str(data::RECORDED_PICK).map_err(|e| laravel::Error::msg(e.to_string()))?;

    Ok(reply["reply"]["fields"]
        .as_array()
        .map(|fields| fields.iter().filter_map(|f| f.as_str().map(str::to_owned)).collect())
        .unwrap_or_default())
}
