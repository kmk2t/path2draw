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
use path2draw_trace::trace::{Method, Options, cut_out, trace};
use path2draw_trace::{Cutout, Task, Traced};

#[global_allocator]
static ALLOCATOR: dlmalloc::GlobalDlmalloc = dlmalloc::GlobalDlmalloc;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

enum Work {
    Shapes(Task<Vec<Traced>>),
    Cutouts(Task<Vec<Cutout>>),
}

static PIXELS: OnlyThread<Vec<u8>> = OnlyThread::new(Vec::new());
static WORK: OnlyThread<Option<Work>> = OnlyThread::new(None);
static ANSWER: OnlyThread<Vec<u8>> = OnlyThread::new(Vec::new());

/// The address of room for the pixels, 4 bytes each
#[unsafe(no_mangle)]
extern "C" fn room(bytes: usize) -> *mut u8 {
    PIXELS.with(|pixels| {
        *pixels = alloc::vec![0; bytes];
        pixels.as_mut_ptr()
    })
}

/// Begins with the pixels in the room. `method` is the place in `METHODS` of `trace-module.ts`
#[unsafe(no_mangle)]
extern "C" fn begin(
    width: usize,
    height: usize,
    method: usize,
    colors: usize,
    detail: f64,
    scale: f64,
) {
    let pixels = PIXELS.with(core::mem::take);
    let options = Options {
        method: [Method::Areas, Method::Photo, Method::Lineart][method],
        colors,
        detail,
        scale,
    };
    let task = trace(pixels, width, height, options).map(Work::Shapes);
    WORK.with(|work| *work = task);
}

/// Begins with cutting out the drawings in the pixels in the room
#[unsafe(no_mangle)]
extern "C" fn begin_cutout(width: usize, height: usize) {
    let pixels = PIXELS.with(core::mem::take);
    let task = cut_out(pixels, width, height).map(Work::Cutouts);
    WORK.with(|work| *work = task);
}

/// Goes on a little. Gives the length of the answer once all is done, and before that 0
#[unsafe(no_mangle)]
extern "C" fn step() -> usize {
    WORK.with(|work| match work.as_mut().expect("begin comes first") {
        Work::Shapes(task) => task.step().map(|shapes| write_shapes(&shapes)),
        Work::Cutouts(task) => task.step().map(|cutouts| write_cutouts(&cutouts)),
    })
    .unwrap_or(0)
}

/// How many there are, and of each one the color, the width of its line (0 when it is filled), its
/// group from 1 (0 without one) and its path data
fn write_shapes(shapes: &[Traced]) -> usize {
    ANSWER.with(|out| {
        write_count(out, shapes.len());
        for shape in shapes {
            out.extend_from_slice(&shape.color);
            out.extend_from_slice(&shape.line_width.unwrap_or(0.0).to_le_bytes());
            write_count(out, shape.group.map_or(0, |group| group + 1));
            write_count(out, shape.d.len());
            out.extend_from_slice(shape.d.as_bytes());
        }
        out.len()
    })
}

/// How many there are, and of each one the left, the top, the width, the height and the pixels
fn write_cutouts(cutouts: &[Cutout]) -> usize {
    ANSWER.with(|out| {
        write_count(out, cutouts.len());
        for Cutout { left, top, pixels } in cutouts {
            for count in [*left, *top, pixels.width, pixels.height] {
                write_count(out, count);
            }
            out.extend_from_slice(&pixels.data);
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
