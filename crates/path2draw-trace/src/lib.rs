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
mod ink;
mod layers;
mod limits;
mod outline;
mod palette;
mod pause;
mod photo;
mod pieces;
pub mod trace;

pub use limits::Traced;
pub use pause::Task;
