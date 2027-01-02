#![no_std]
#![forbid(unsafe_code)]
//! Turns the pixels of a picture into filled outlines. [`trace`](trace::trace) gives a [`Task`] that
//! goes on a little at a time, so that a page or an app can do other things in between, and stop it.
//!
//! `packages/path2draw/src/trace/` has the same in JavaScript, and both give the same shapes.

extern crate alloc;
#[cfg(test)]
extern crate std;

mod areas;
mod color;
mod curves;
mod cutout;
mod drawings;
mod field;
mod fills;
mod ink;
mod inks;
mod layers;
mod limits;
mod lines;
mod morph;
mod objects;
mod outline;
mod palette;
mod pause;
mod photo;
mod pieces;
pub mod trace;

pub use cutout::Cutout;
pub use ink::Pixels;
pub use limits::Traced;
pub use pause::Task;
