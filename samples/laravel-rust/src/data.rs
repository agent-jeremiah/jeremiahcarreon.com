//! The invented sample data, built into the program so it runs from any
//! folder.

/// The fake EHR's records.
pub const EHR: &str = include_str!("../data/ehr.json");

/// The recorded model reply. No model is called.
pub const RECORDED_PICK: &str = include_str!("../data/recorded-pick.json");

/// The letter template.
pub const LETTER: &str = include_str!("../data/letter.txt");
