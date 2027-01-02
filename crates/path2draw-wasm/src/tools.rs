//! What the tools ask of the module. `packages/path2draw/src/wasm/store.ts` calls these.

use crate::buffers::{with_answer, with_input};
use crate::codec::{Reader, write_count, write_number, write_numbers, write_text};
use crate::drawing::{Drawing, answer_to, with_drawing};
use alloc::vec::Vec;
use path2draw::geometry::fit::{Point, point};
use path2draw::geometry::pen;
use path2draw::paint::order::Item;
use path2draw::scene::table::Shape;
use path2draw::tools::drag::Drag;
use path2draw::tools::erase::Eraser;
use path2draw::tools::frame::{Frame, Frames, Handles};
use path2draw::tools::points;
use path2draw::tools::select::{Pressed, Selected, touched};

/// The selected shapes of all that follows. The input is their ids
#[unsafe(no_mangle)]
extern "C" fn select(bytes: usize) {
    let ids = with_input(bytes, |input| Reader(input).texts());
    with_drawing(|drawing| drawing.selected = Selected::new(ids));
}

/// Whether all selected shapes are known to be there, and may be changed
#[unsafe(no_mangle)]
extern "C" fn are_selectable() -> bool {
    with_drawing(|drawing| {
        let is_free = |shape: &Shape| drawing.painter.is_free(shape);
        drawing.selected.are(drawing.store.now(), is_free)
    })
}

/// 1 more than the number of the topmost shape that is hit and may be changed, or 0
#[unsafe(no_mangle)]
extern "C" fn pick(x: f64, y: f64, tolerance: f64) -> u32 {
    with_drawing(|drawing| {
        let selected = drawing.selected.ids();
        let picked = (drawing.painter).pick(&drawing.store, selected, [x, y], tolerance);
        picked.map_or(0, |number| number + 1)
    })
}

/// The eraser is pressed. `is_part`: it erases only what it touches of a line
#[unsafe(no_mangle)]
extern "C" fn erase_begin(radius: f64, is_part: bool) {
    with_drawing(|drawing| {
        let selected = drawing.selected.ids().to_vec();
        drawing.eraser = Some(Eraser::new(radius, is_part, selected));
    });
}

/// 0 when the eraser touched nothing more on its way to the point, or else 1 and the number of new
/// ids for `erase_show`
#[unsafe(no_mangle)]
extern "C" fn erase_to(x: f64, y: f64) -> usize {
    with_drawing(|drawing| {
        let Some(eraser) = &mut drawing.eraser else {
            return 0;
        };
        if drawing.painter.is_live() {
            drawing.painter.order(&mut drawing.store, false);
        }
        let is_changed = eraser.go_to(&drawing.store, &drawing.painter, point(x, y));
        if is_changed {
            1 + eraser.missing(&drawing.store)
        } else {
            0
        }
    })
}

/// Shows what the eraser did, as the draft. The input is the new ids
#[unsafe(no_mangle)]
extern "C" fn erase_show(bytes: usize) {
    let new_ids = with_input(bytes, |input| Reader(input).texts());
    with_drawing(|drawing| {
        if let Some(eraser) = &mut drawing.eraser {
            eraser.show(&drawing.store, &mut drawing.painter, new_ids);
        }
    });
}

/// The eraser is let go: what it did is written
#[unsafe(no_mangle)]
extern "C" fn erase_end() -> u32 {
    with_drawing(|drawing| {
        let eraser = drawing.eraser.take();
        let end = |mut eraser: Eraser| eraser.end(&mut drawing.store, &drawing.painter);
        answer_to(eraser.map_or(Ok(false), end))
    })
}

fn write_frames(out: &mut Vec<u8>, frames: &[Frame]) {
    write_count(out, frames.len());
    for Frame {
        matrix,
        scale,
        low,
        high,
        gap,
    } in frames
    {
        let [a, b, c, d, e, f] = *matrix;
        let ([left, top], [right, bottom]) = (*low, *high);
        let all = [a, b, c, d, e, f, *scale, left, top, right, bottom, *gap];
        out.extend_from_slice(all.map(f64::to_le_bytes).as_flattened());
    }
}

fn write_ids(out: &mut Vec<u8>, items: &[Item], places: &[usize]) {
    write_count(out, places.len());
    places
        .iter()
        .for_each(|at| write_text(out, items[*at].shape.id()));
}

/// The frames around the selected shapes as they are shown: the one with the handles, the one of the
/// group around, and those of the parts. Each is a list, which may be empty
#[unsafe(no_mangle)]
extern "C" fn frames(units_per_css_px: f64) {
    with_drawing(|drawing| {
        let painter = &mut drawing.painter;
        painter.order(&mut drawing.store, true);
        let items = painter.ordered().items();
        let frames = Frames::new(items, &drawing.selected.places(items), units_per_css_px);
        let turned = drawing.drag.as_ref().and_then(Drag::turned).cloned();
        with_answer(|out| {
            write_frames(out, turned.or(frames.all).as_slice());
            write_frames(out, frames.around.as_slice());
            write_frames(out, &frames.parts);
        });
    });
}

/// The handle of the frame around the selected shapes that is near a point: 1 to 4 for a corner, 5
/// for the one that turns, or 0
#[unsafe(no_mangle)]
extern "C" fn grabbed(
    x: f64,
    y: f64,
    range: f64,
    units_per_css_px: f64,
    resize: bool,
    rotate: bool,
) -> u32 {
    with_drawing(|drawing| {
        drawing.painter.order(&mut drawing.store, false);
        let items = drawing.painter.ordered().items();
        let frame = Frame::around(items, &drawing.selected.places(items), units_per_css_px);
        let has = Handles { resize, rotate };
        let handle =
            frame.and_then(|frame| frame.grabbed(point(x, y), range, units_per_css_px, has));
        handle.map_or(0, |handle| handle + 1)
    })
}

/// What a press selects. The answer is two lists, each with the ids or empty: the shapes, and those
/// one level further in
#[unsafe(no_mangle)]
extern "C" fn press_at(x: f64, y: f64, tolerance: f64, is_second: bool) {
    with_drawing(|drawing| {
        let Drawing {
            painter, selected, ..
        } = drawing;
        let picked = painter.pick(&drawing.store, selected.ids(), [x, y], tolerance);
        let pressed = picked.map(|number| {
            let selected = selected.places(painter.ordered().items());
            Pressed::new(painter, &selected, number, is_second)
        });
        let Pressed { whole, further } = pressed.unwrap_or_default();
        let items = painter.ordered().items();
        with_answer(|out| {
            write_ids(out, items, &whole.unwrap_or_default());
            write_ids(out, items, &further.unwrap_or_default());
        });
    });
}

/// The ids of the shapes that a box touches, with their groups
#[unsafe(no_mangle)]
extern "C" fn touched_by(left: f64, top: f64, right: f64, bottom: f64) {
    with_drawing(|drawing| {
        drawing.painter.order(&mut drawing.store, false);
        let (painter, selected) = (&drawing.painter, drawing.selected.ids());
        let places = touched(painter, selected, [left, top], [right, bottom]);
        with_answer(|out| write_ids(out, painter.ordered().items(), &places));
    });
}

const MOVES: u32 = 0;
const PINCHES: u32 = 6;

/// Starts to drag the selected shapes. `handle`: what `grabbed` gave, 0 to move them, or 6 for two fingers, which
/// are both in the frame around them. Only then there is a second point. Whether there is a drag
#[unsafe(no_mangle)]
extern "C" fn drag_begin(
    handle: u32,
    x: f64,
    y: f64,
    second_x: f64,
    second_y: f64,
    units_per_css_px: f64,
) -> bool {
    let first = point(x, y);
    with_drawing(
        |Drawing {
             store,
             painter,
             drag,
             selected,
             ..
         }| {
            painter.order(store, false);
            let selected = selected.places(painter.ordered().items());
            *drag = match handle {
                MOVES => Some(Drag::moving(painter, selected, first)),
                PINCHES => {
                    let fingers = [first, point(second_x, second_y)];
                    Drag::by_pinch(painter, selected, fingers, units_per_css_px)
                }
                _ => Drag::by_handle(painter, selected, first, handle - 1, units_per_css_px),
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

/// Writes the shapes where they are dragged to
#[unsafe(no_mangle)]
extern "C" fn drag_end(x: f64, y: f64, snaps: bool) -> u32 {
    with_drawing(
        |Drawing {
             store,
             painter,
             drag,
             ..
         }| {
            let end = |drag: Drag| drag.end(store, painter, point(x, y), snaps);
            answer_to(drag.take().map_or(Ok(false), end))
        },
    )
}

#[unsafe(no_mangle)]
extern "C" fn drag_cancel() {
    with_drawing(|drawing| drawing.drag = None);
}

/// What can be dragged of a path, which need not be one of the drawing. Whether there is something.
/// The answer is the points, the place of the first one on a side and of the one for the radius,
/// each plus 1 or 0, and for a curve its segments. The input is the shape
#[unsafe(no_mangle)]
extern "C" fn points_of(bytes: usize, units_per_css_px: f64) -> bool {
    let shape = with_input(bytes, |input| Reader(input).object());
    let Some(handles) = points::Handles::of(&shape, units_per_css_px) else {
        return false;
    };
    let place = |place: Option<usize>| place.map_or(0, |place| place + 1);
    with_answer(|out| {
        write_count(out, handles.spots.len() * 2);
        write_points(out, &handles.spots);
        write_count(out, place(handles.edge_from));
        write_count(out, place(handles.radius_at));
        // 0 when no point can be added or removed, or else 1, or 2 for a closed line
        write_count(
            out,
            handles
                .single_line()
                .map_or(0, |closed| 1 + closed as usize),
        );
        write_count(out, handles.segments().len());
        for segment in handles.segments() {
            write_count(out, segment.from);
            write_count(out, segment.to);
            write_count(out, segment.is_curved as usize);
            write_points(out, &segment.cubic);
        }
    });
    true
}

fn write_points(out: &mut Vec<u8>, points: &[Point]) {
    for point in points {
        write_number(out, point.x);
        write_number(out, point.y);
    }
}

/// The path data of a shape after one of its points or segments, `at`, was changed. `how`: 0 moves
/// the point by `a` and `b`, 1 moves the two controls of the segment by all four, 2 bends the segment
/// at `c` by `a` and `b`, 3 removes the point, and 4 adds one to the segment at `c`. The input is the
/// shape
#[unsafe(no_mangle)]
extern "C" fn reshape(
    bytes: usize,
    units_per_css_px: f64,
    how: u32,
    at: usize,
    a: f64,
    b: f64,
    c: f64,
    d: f64,
) {
    let shape = with_input(bytes, |input| Reader(input).object());
    let handles = points::Handles::of(&shape, units_per_css_px);
    let by = point(a, b);
    let path = handles.and_then(|handles| match how {
        0 => handles.moved(at, by),
        1 => handles.with_controls(at, [by, point(c, d)]),
        2 => handles.bent(at, c, by),
        3 => handles.without(at),
        _ => handles.with_point(at, c),
    });
    with_answer(|out| write_text(out, path.unwrap_or_default().as_bytes()));
}

/// 1 more than the place of the curve that is nearest to a point, or 0. The answer is how far along
/// it, and how far away. The input is the numbers of all curves, 8 for each
#[unsafe(no_mangle)]
extern "C" fn nearest(bytes: usize, x: f64, y: f64) -> usize {
    let numbers = with_input(bytes, |input| Reader(input).all_numbers());
    let (mut best, mut along, mut away) = (0, 0.0, f64::INFINITY);
    for (i, n) in numbers.as_chunks::<8>().0.iter().enumerate() {
        let cubic = [0, 2, 4, 6].map(|at| point(n[at], n[at + 1]));
        let (t, distance) = points::nearest_on(&cubic, point(x, y));
        if distance < away {
            (best, along, away) = (i + 1, t, distance);
        }
    }
    with_answer(|out| {
        write_number(out, along);
        write_number(out, away);
    });
    best
}

/// The points of path data that is one line from point to point, or none. The input is the path data
#[unsafe(no_mangle)]
extern "C" fn points_of_line(bytes: usize) {
    let numbers = with_input(bytes, |input| points::points_of(&Reader(input).text()));
    with_answer(|out| write_numbers(out, &numbers));
}

/// The path data of a new shape. `kind`: 0 for lines from point to point, 1 for closed ones, 2 for a
/// line of the pen with the width `by`, 3 for an ellipse between two corners, 4 for a box with
/// the radius `by`, and 5 for short path data from point to point. The input is the numbers of the points
#[unsafe(no_mangle)]
extern "C" fn path_of(bytes: usize, kind: u32, by: f64, pixel: f64) {
    let numbers = with_input(bytes, |input| Reader(input).all_numbers());
    let corners = || numbers.first_chunk().copied().unwrap_or_default();
    let path = match kind {
        0 | 1 => points::lines_data(&numbers, kind == 1),
        2 => pen::fitted(&numbers, pen::tolerance(by, pixel)),
        3 => points::ellipse_data(corners()),
        5 => points::short_lines_data(&numbers),
        _ => points::round_rect_data(corners(), by),
    };
    with_answer(|out| write_text(out, path.as_bytes()));
}
