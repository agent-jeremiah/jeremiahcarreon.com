//! The sample's tests, in one test program so they build once.

mod sample {
    pub mod helpers;
    mod alert;
    mod failing_run;
    mod ledger;
    mod normal_run;
    mod parts;
    mod site_files;
    mod traces;
    mod troubles;
}
