//! What the tools ask of the module. `packages/path2draw/src/wasm/store.ts` calls these.

use crate::buffers::{with_answer, with_input};
use crate::codec::{Reader, write_count, write_number, write_text, write_value};
use crate::drawing::{Drawing, with_drawing};
use alloc::vec::Vec;
use path2draw::geometry::fit::point;
use path2draw::paint::order::Item;
use path2draw::scene::value::Value;
use path2draw::tools::drag::Drag;
use path2draw::tools::erase::Eraser;
use path2draw::tools::frame::{Frame, Frames, Handles};
use path2draw::tools::hit;
use path2draw::tools::select::{Pressed, selected_in, touched};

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

fn write_frames(out: &mut Vec<u8>, frames: &[Frame]) {
    write_count(out, frames.len());
    for frame in frames {
        let Frame {
            matrix,
            scale,
            low,
            high,
            gap,
        } = frame;
        let numbers = matrix.iter().chain([scale]).chain(low).chain(high);
        numbers.chain([gap]).for_each(|n| write_number(out, *n));
    }
}

fn write_ids(out: &mut Vec<u8>, items: &[Item], places: &[usize]) {
    write_count(out, places.len());
    places
        .iter()
        .for_each(|at| write_text(out, items[*at].shape.id()));
}

/// The frames around the selected shapes as they are shown: the one with the handles, the one of the
/// group around, and those of the parts. Each is a list, which may be empty. The input is the ids
#[unsafe(no_mangle)]
extern "C" fn frames(bytes: usize, units_per_css_px: f64) {
    let selected = with_input(bytes, |input| Reader(input).texts());
    with_drawing(|drawing| {
        let painter = &mut drawing.painter;
        painter.order(&mut drawing.store, true);
        let items = painter.ordered().items();
        let frames = Frames::new(items, &selected_in(items, &selected), units_per_css_px);
        let turned = drawing.drag.as_ref().and_then(Drag::turned).cloned();
        with_answer(|out| {
            write_frames(out, turned.or(frames.all).as_slice());
            write_frames(out, frames.around.as_slice());
            write_frames(out, &frames.parts);
        });
    });
}

/// The handle of the frame around the selected shapes that is near a point: 1 to 4 for a corner, 5
/// for the one that turns, or 0. The input is the ids
#[unsafe(no_mangle)]
extern "C" fn grabbed(
    bytes: usize,
    x: f64,
    y: f64,
    range: f64,
    units_per_css_px: f64,
    resize: bool,
    rotate: bool,
) -> u32 {
    let selected = with_input(bytes, |input| Reader(input).texts());
    with_drawing(|Drawing { store, painter, .. }| {
        painter.order(store, false);
        let items = painter.ordered().items();
        let frame = Frame::around(items, &selected_in(items, &selected), units_per_css_px);
        let has = Handles { resize, rotate };
        let handle =
            frame.and_then(|frame| frame.grabbed(point(x, y), range, units_per_css_px, has));
        handle.map_or(0, |handle| handle + 1)
    })
}

/// What a press selects. The answer is two lists, each with the ids or empty: the shapes, and those
/// one level further in. The input is the ids of the selected shapes
#[unsafe(no_mangle)]
extern "C" fn press_at(bytes: usize, x: f64, y: f64, tolerance: f64, is_second: bool) {
    let selected = with_input(bytes, |input| Reader(input).texts());
    with_drawing(|Drawing { store, painter, .. }| {
        let picked = painter.pick(store, &selected, [x, y], tolerance);
        let pressed = picked.map(|number| Pressed::new(painter, &selected, number, is_second));
        let Pressed { whole, further } = pressed.unwrap_or_default();
        let items = painter.ordered().items();
        with_answer(|out| {
            write_ids(out, items, &whole.unwrap_or_default());
            write_ids(out, items, &further.unwrap_or_default());
        });
    });
}

/// The ids of the shapes that a box touches, with their groups. The input is the ids of the selected
/// shapes
#[unsafe(no_mangle)]
extern "C" fn touched_by(bytes: usize, left: f64, top: f64, right: f64, bottom: f64) {
    let selected = with_input(bytes, |input| Reader(input).texts());
    with_drawing(|Drawing { store, painter, .. }| {
        painter.order(store, false);
        let places = touched(painter, &selected, [left, top], [right, bottom]);
        with_answer(|out| write_ids(out, painter.ordered().items(), &places));
    });
}

const MOVES: u32 = 0;
const PINCHES: u32 = 6;

/// Starts to drag shapes. `handle`: what `grabbed` gave, 0 to move them, or 6 for two fingers, which
/// are both in the frame around them. Only then there is a second point. Whether there is a drag.
/// The input is the ids
#[unsafe(no_mangle)]
extern "C" fn drag_begin(
    bytes: usize,
    handle: u32,
    x: f64,
    y: f64,
    second_x: f64,
    second_y: f64,
    units_per_css_px: f64,
) -> bool {
    let ids = with_input(bytes, |input| Reader(input).texts());
    let first = point(x, y);
    with_drawing(
        |Drawing {
             store,
             painter,
             drag,
             ..
         }| {
            painter.order(store, false);
            *drag = match handle {
                MOVES => Some(Drag::moving(painter, &ids, first)),
                PINCHES => {
                    let fingers = [first, point(second_x, second_y)];
                    Drag::by_pinch(painter, &ids, fingers, units_per_css_px)
                }
                _ => Drag::by_handle(painter, &ids, first, handle - 1, units_per_css_px),
            };
            drag.is_some()
        },
    )
}

/// Shows the shapes as they are dragged, as the draft. Of a pinch `x` is how much farther the fingers
/// are from each other. `snaps`: it turns in steps
#[unsafe(no_mangle)]
extern "C" fn drag_to(x: f64, y: f64, snaps: bool) {
    with_drawing(|Drawing { painter, drag, .. }| {
        if let Some(drag) = drag {
            drag.show(painter, point(x, y), snaps);
        }
    });
}

/// The answer is the patches to write
#[unsafe(no_mangle)]
extern "C" fn drag_end(x: f64, y: f64, snaps: bool) {
    with_drawing(
        |Drawing {
             store,
             painter,
             drag,
             ..
         }| {
            let patches = drag
                .take()
                .map(|drag| drag.end(store, painter, point(x, y), snaps));
            answer_patches(&patches.unwrap_or_default());
        },
    );
}

#[unsafe(no_mangle)]
extern "C" fn drag_cancel() {
    with_drawing(|drawing| drawing.drag = None);
}
