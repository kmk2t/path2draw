#![cfg(target_arch = "wasm32")]
#![no_std]
//! The functions that JavaScript calls, and nothing that computes.
//!
//! JavaScript asks for room with `room(bytes)`, writes the input there, and calls one function with
//! the length of it. What the function gives is at `answer()` until the next call, so JavaScript
//! copies it at once. The memory can move whenever a function runs: an address and a view of the
//! memory are good only until then.

extern crate alloc;

mod buffers;
mod codec;
mod drawing;
mod motion;
mod once;
mod paint;
mod rescue;
mod shapes;
mod svg;
mod tools;
mod update;

use buffers::{with_answer, with_input};
use path2draw::geometry::path;

#[global_allocator]
static ALLOCATOR: dlmalloc::GlobalDlmalloc = dlmalloc::GlobalDlmalloc;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

/// Reads path data. Answers with 6 numbers: the code of the fault (0 without one),
/// the index of its byte, and the box as x, y, width and height (NaN without one).
#[unsafe(no_mangle)]
extern "C" fn read_path(bytes: usize) {
    let (read, fault) = with_input(bytes, |input| {
        path::parse(codec::Reader(input).text().bytes())
    });
    let [x, y, width, height] = path::bounds(&read.list).unwrap_or([f64::NAN; 4]);
    let (code, index) = fault.map_or((0, 0), |fault| (fault.code, fault.index));
    with_answer(|out| {
        for n in [code as f64, index as f64, x, y, width, height] {
            codec::write_number(out, n);
        }
    });
}
