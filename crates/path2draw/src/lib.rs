#![no_std]
#![forbid(unsafe_code)]
//! What path2draw computes, for every place it runs in. It knows nothing of JavaScript, of
//! WebAssembly or of a screen: it takes values and gives values.

extern crate alloc;

mod drawing;
pub mod geometry;
pub mod motion;
pub mod paint;
pub mod scene;
pub mod sort;
pub mod svg;
pub mod tools;

pub use drawing::{Drawing, Error};
