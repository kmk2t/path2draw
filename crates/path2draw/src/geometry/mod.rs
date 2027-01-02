//! Path data, its box, its transform, and the curves of the pen.

mod big;
pub mod fit;
pub mod num;
pub mod path;
pub mod pen;

/// x, y, width and height
pub type Box4 = [f64; 4];
