//! What the tools ask of the module. `packages/path2draw/src/wasm/store.ts` calls these.

use crate::buffers::{with_answer, with_input};
use crate::codec::{Reader, write_count, write_value};
use crate::drawing::{Drawing, with_drawing};
use path2draw::geometry::fit::point;
use path2draw::scene::value::Value;
use path2draw::tools::erase::Eraser;
use path2draw::tools::hit;

/// Whether a point hits a shape that need not be one of the drawing. The input is the shape
#[unsafe(no_mangle)]
extern "C" fn is_hit(bytes: usize, x: f64, y: f64, tolerance: f64) -> bool {
    let shape = with_input(bytes, |input| Reader(input).object());
    hit::hits_alone(&shape, [x, y], tolerance)
}

/// 1 more than the number of the topmost shape that is hit and may be changed, or 0. The input is
/// the ids of the selected shapes
#[unsafe(no_mangle)]
extern "C" fn pick(bytes: usize, x: f64, y: f64, tolerance: f64) -> u32 {
    let selected = with_input(bytes, |input| Reader(input).texts());
    with_drawing(|Drawing { store, painter, .. }| {
        let picked = painter.pick(store, &selected, [x, y], tolerance);
        picked.map_or(0, |number| number + 1)
    })
}

fn answer_patches(patches: &[Value]) {
    with_answer(|out| {
        write_count(out, patches.len());
        patches.iter().for_each(|patch| write_value(out, patch));
    });
}

/// The eraser is pressed. `is_part`: it erases only what it touches of a line. The input is the ids
/// of the selected shapes
#[unsafe(no_mangle)]
extern "C" fn erase_begin(bytes: usize, radius: f64, is_part: bool) {
    let selected = with_input(bytes, |input| Reader(input).texts());
    with_drawing(|drawing| drawing.eraser = Some(Eraser::new(radius, is_part, selected)));
}

/// Whether the eraser touched something more on its way to the point. Then the answer is the patches
/// to show, in which an id that is to be made is empty
#[unsafe(no_mangle)]
extern "C" fn erase_to(x: f64, y: f64) -> bool {
    with_drawing(|drawing| {
        let Some(eraser) = &mut drawing.eraser else {
            return false;
        };
        let is_changed = eraser.go_to(&drawing.store, &drawing.painter, point(x, y));
        if is_changed {
            answer_patches(&eraser.patches(&drawing.store));
        }
        is_changed
    })
}

/// The eraser is let go. The answer is the patches to write
#[unsafe(no_mangle)]
extern "C" fn erase_end() {
    with_drawing(|drawing| {
        let patches = drawing.eraser.take();
        let patches = patches.map(|mut eraser| eraser.end(&drawing.store, &drawing.painter));
        answer_patches(&patches.unwrap_or_default());
    });
}
