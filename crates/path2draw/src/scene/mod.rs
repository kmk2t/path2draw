//! What a drawing is: its shapes, in versions that share what did not change, the check of what
//! comes in, and the history.
//!
//! What versions share is counted with `Arc`, so that an app can keep a drawing behind a lock.

mod check;
pub mod history;
pub(crate) mod ids;
pub mod json;
pub mod order;
pub mod patch;
pub mod reach;
pub mod table;
pub mod update;
pub mod value;

pub use check::{Issue, check_patch, check_scene, check_shape};

/// The number of the format that is written
pub const SCHEMA: u32 = 2;
