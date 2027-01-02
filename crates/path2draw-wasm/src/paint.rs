//! What a canvas shows of the drawing. `packages/path2draw/src/wasm/painter.ts` calls these.

use crate::buffers::{with_answer, with_input};
use crate::codec::{Reader, write_count, write_number};
use crate::drawing::{Drawing, Sent, with_drawing};
use crate::motion::{NEEDS_COLORS, answer_missing, write_nodes};
use alloc::vec::Vec;
use path2draw::paint::layers::{Frame, Pixels, Placement, Step};
use path2draw::paint::order::Item;
use path2draw::scene::table::Table;

/// A tool is pressed, or it is let go
#[unsafe(no_mangle)]
extern "C" fn press(is_pressed: bool) {
    with_drawing(|Drawing { store, .. }| {
        if is_pressed {
            store.press();
        } else {
            store.release();
        }
    });
}

/// The input is the patches to show, and the ids of the shapes that go along with others
#[unsafe(no_mangle)]
extern "C" fn set_draft(bytes: usize) {
    let (draft, going_along) = with_input(bytes, |input| {
        let mut input = Reader(input);
        (input.values(), input.texts())
    });
    with_drawing(|drawing| drawing.painter.set_draft(draft, going_along));
}

/// The input is the patches to show also while the draft changes
#[unsafe(no_mangle)]
extern "C" fn hold_draft(bytes: usize) {
    let held = with_input(bytes, |input| Reader(input).values());
    with_drawing(|drawing| drawing.painter.hold_draft(held));
}

/// The input is the ids
#[unsafe(no_mangle)]
extern "C" fn freeze(bytes: usize) {
    let ids = with_input(bytes, |input| Reader(input).texts());
    with_drawing(|drawing| drawing.painter.freeze(ids));
}

#[unsafe(no_mangle)]
extern "C" fn forget_pictures() {
    with_drawing(|drawing| drawing.painter.forget_pictures());
}

/// The input is the size of the canvas, the placement, the view, whether the zoom rests, and the ids
/// of the selected shapes. The answer is the shapes that JavaScript lacks, and the steps. Gives
/// whether the shapes are shown scaled (1), or that colors are missing (2): then the answer is those,
/// and nothing was done.
#[unsafe(no_mangle)]
extern "C" fn draw(bytes: usize) -> u32 {
    let (frame, selected) = with_input(bytes, |input| {
        let mut input = Reader(input);
        let mut number = || input.numbers(1).next().unwrap_or(0.0);
        let frame = Frame {
            width: number(),
            height: number(),
            to: Placement {
                sx: number(),
                sy: number(),
                tx: number(),
                ty: number(),
            },
            view: [number(), number(), number(), number()],
            is_sharp: number() != 0.0,
        };
        (frame, input.texts())
    });
    with_drawing(|drawing| {
        let Drawing {
            store,
            painter,
            sent,
            ..
        } = drawing;
        if painter.is_live() {
            painter.motions(store, true);
            if answer_missing(painter.missing_colors()) {
                return NEEDS_COLORS;
            }
        }
        let mut steps = Vec::new();
        let now = store.now().clone();
        let is_scaled = painter.draw(&mut steps, store, &selected, &frame);
        // What moves is not as the drawing has it
        let frames = steps.iter().map(|step| match step {
            Step::Direct { items, .. } if painter.is_live() => Some(painter.live_frame(items)),
            _ => None,
        });
        let frames: Vec<_> = frames.collect();
        with_answer(|out| {
            write_lacking(out, steps.iter().flat_map(items_of), sent, &now);
            write_count(out, steps.len());
            for (step, frame) in steps.iter().zip(&frames) {
                match (step, frame) {
                    (Step::Direct { at, .. }, Some(nodes)) => {
                        out.push(9);
                        write_numbers(out, &[at.sx, at.sy, at.tx, at.ty]);
                        write_nodes(out, nodes, sent);
                    }
                    _ => write_step(out, step, sent),
                }
            }
        });
        is_scaled as u32
    })
}

/// What an export shows: the part of the drawing, and with `has_shapes` the shapes that JavaScript
/// lacks and then all of them from the lowest
#[unsafe(no_mangle)]
extern "C" fn at_rest(has_shapes: bool) {
    with_drawing(
        |Drawing {
             store,
             painter,
             sent,
             ..
         }| {
            let (area, items) = painter.at_rest(store);
            with_answer(|out| {
                write_numbers(out, &area);
                if has_shapes {
                    write_lacking(out, items.iter(), sent, store.now());
                    write_count(out, items.len());
                    items.iter().for_each(|item| write_item(out, item, sent));
                }
            });
        },
    );
}

/// The shapes that JavaScript does not have
pub fn write_lacking<'a>(
    out: &mut Vec<u8>,
    items: impl Iterator<Item = &'a Item>,
    sent: &mut Sent,
    now: &Table,
) {
    write_count(out, 0);
    let mut count = 0;
    for item in items {
        if !sent.has(item.number, &item.shape) {
            sent.write(out, item.number, &item.shape, now);
            count += 1;
        }
    }
    out[..4].copy_from_slice(&u32::to_le_bytes(count));
}

fn items_of(step: &Step) -> &[Item] {
    match step {
        Step::Paint { items, .. } | Step::Direct { items, .. } | Step::Around { items, .. } => {
            items
        }
        _ => &[],
    }
}

fn write_step(out: &mut Vec<u8>, step: &Step, sent: &Sent) {
    match step {
        Step::Forget => out.push(0),
        Step::Erase(which) => out.extend([1, *which as u8]),
        Step::Paint {
            on,
            is_anew,
            parts,
            at,
            items,
        } => {
            out.extend([2, *on as u8, *is_anew as u8]);
            write_parts(out, parts);
            write_items(out, at, items, sent);
        }
        Step::Shift { which, x, y } => {
            out.extend([3, *which as u8]);
            write_numbers(out, &[*x, *y]);
        }
        Step::Merge(which) => out.extend([4, *which as u8]),
        Step::Show { which, x, y } => {
            out.extend([5, *which as u8]);
            write_numbers(out, &[*x, *y]);
        }
        Step::Swap => out.push(10),
        Step::ShowParts(parts) => {
            out.push(11);
            write_parts(out, parts);
        }
        Step::Direct { at, items } => {
            out.push(6);
            write_items(out, at, items, sent);
        }
        Step::Scaled { to, inner, has } => {
            out.extend([7, has[0] as u8, has[1] as u8]);
            write_numbers(out, to);
            write_numbers(out, inner);
        }
        Step::Around { parts, at, items } => {
            out.push(8);
            write_parts(out, parts);
            write_items(out, at, items, sent);
        }
    }
}

pub fn write_numbers(out: &mut Vec<u8>, numbers: &[f64]) {
    numbers.iter().for_each(|n| write_number(out, *n));
}

fn write_parts(out: &mut Vec<u8>, parts: &[Pixels]) {
    write_count(out, parts.len());
    parts.iter().for_each(|part| write_numbers(out, part));
}

/// A shape is its number times 4, 1 more when it is faint, and 2 more when it is of a draft
fn write_items(out: &mut Vec<u8>, at: &Placement, items: &[Item], sent: &Sent) {
    write_numbers(out, &[at.sx, at.sy, at.tx, at.ty]);
    write_count(out, items.len());
    items.iter().for_each(|item| write_item(out, item, sent));
}

pub fn write_item(out: &mut Vec<u8>, item: &Item, sent: &Sent) {
    let is_draft = sent.is_draft(item.number, &item.shape);
    write_count(
        out,
        item.number as usize * 4 + is_draft as usize * 2 + item.is_faint as usize,
    );
}
