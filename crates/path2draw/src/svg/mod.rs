//! What is in the SVG of a drawing.

mod animate;
mod cycle;
pub mod element;
mod filter;
pub(crate) mod motions;
mod pen;
pub mod render;
mod theme;

pub use motions::box_around;
