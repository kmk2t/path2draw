#![cfg_attr(target_arch = "wasm32", no_std)]
extern crate alloc;

#[cfg(target_arch = "wasm32")]
mod arena;
pub mod fit;
pub mod memory;
#[cfg(not(target_arch = "wasm32"))]
mod native;
pub mod num;
#[cfg(target_arch = "wasm32")]
mod once;
pub mod path;
