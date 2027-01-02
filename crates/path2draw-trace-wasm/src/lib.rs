#![cfg(target_arch = "wasm32")]
#![no_std]
//! The functions that JavaScript calls to trace a picture, and nothing that computes.
//! `packages/path2draw/src/wasm/trace.ts` is the other side. A module traces one picture, and is
//! thrown away with all its memory.

extern crate alloc;

#[path = "../../path2draw-wasm/src/once.rs"]
mod once;

use alloc::vec::Vec;
use once::OnlyThread;
use path2draw_trace::trace::{Options, trace};
use path2draw_trace::{Task, Traced};

#[global_allocator]
static ALLOCATOR: dlmalloc::GlobalDlmalloc = dlmalloc::GlobalDlmalloc;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

static PIXELS: OnlyThread<Vec<u8>> = OnlyThread::new(Vec::new());
static TASK: OnlyThread<Option<Task<Vec<Traced>>>> = OnlyThread::new(None);
static ANSWER: OnlyThread<Vec<u8>> = OnlyThread::new(Vec::new());

/// The address of room for the pixels, 4 bytes each
#[unsafe(no_mangle)]
extern "C" fn room(bytes: usize) -> *mut u8 {
    PIXELS.with(|pixels| {
        *pixels = alloc::vec![0; bytes];
        pixels.as_mut_ptr()
    })
}

/// Begins with the pixels in the room
#[unsafe(no_mangle)]
extern "C" fn begin(
    width: usize,
    height: usize,
    is_photo: bool,
    colors: usize,
    detail: f64,
    scale: f64,
) {
    let pixels = PIXELS.with(core::mem::take);
    let options = Options {
        is_photo,
        colors,
        detail,
        scale,
    };
    TASK.with(|task| *task = trace(pixels, width, height, options));
}

/// Goes on a little. Gives the length of the answer once all is done, and before that 0. The answer
/// is how many shapes there are, and of each one the color, the width of its line (0 when it is
/// filled) and its path data
#[unsafe(no_mangle)]
extern "C" fn step() -> usize {
    let Some(traced) = TASK.with(|task| task.as_mut().expect("begin comes first").step()) else {
        return 0;
    };
    ANSWER.with(|out| {
        write_count(out, traced.len());
        for Traced {
            d,
            color,
            line_width,
            ..
        } in &traced
        {
            out.extend_from_slice(color);
            out.extend_from_slice(&line_width.unwrap_or(0.0).to_le_bytes());
            write_count(out, d.len());
            out.extend_from_slice(d.as_bytes());
        }
        out.len()
    })
}

fn write_count(out: &mut Vec<u8>, count: usize) {
    out.extend_from_slice(&(count as u32).to_le_bytes());
}

/// The address of the answer
#[unsafe(no_mangle)]
extern "C" fn answer() -> *const u8 {
    ANSWER.with(|answer| answer.as_ptr())
}
