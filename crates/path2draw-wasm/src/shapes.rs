//! What JavaScript asks of shapes that need not be those of the drawing.
//! `packages/path2draw/src/wasm/shapes.ts` calls these.

use crate::buffers::{with_answer, with_input};
use crate::codec::{Reader, write_number, write_numbers, write_text};
use crate::drawing::write_issues;
use crate::once::OnlyThread;
use alloc::sync::Arc;
use alloc::vec::Vec;
use path2draw::geometry::{Box4, path, pen};
use path2draw::paint::order::{Item, Ordered};
use path2draw::scene::check_patch as issues_of;
use path2draw::scene::reach;
use path2draw::scene::table::Shape;
use path2draw::scene::value::Value;
use path2draw::svg;
use path2draw::tools::hit;

/// Whether a point hits a shape that need not be one of the drawing. The input is the shape
#[unsafe(no_mangle)]
extern "C" fn is_hit(bytes: usize, x: f64, y: f64, tolerance: f64) -> bool {
    let shape = with_input(bytes, |input| Reader(input).object());
    hit::hits_alone(&shape, [x, y], tolerance)
}

/// Shapes of the page, which are kept because it often asks for the same ones again
struct Looked {
    kept: Vec<Arc<Shape>>,
    ordered: Ordered,
}

static LOOKED: OnlyThread<Option<Looked>> = OnlyThread::new(None);

/// `topmost_at` and `box_around` are about these shapes. The input is whether to forget those that
/// are kept, more shapes to keep, and the shapes from the lowest, each as its place among those that
/// are kept
#[unsafe(no_mangle)]
extern "C" fn look_at(bytes: usize) {
    let (forgets, more, places) = with_input(bytes, |input| {
        let mut from = Reader(input);
        let forgets = from.byte() != 0;
        let more: Vec<_> = (0..from.count()).map(|_| from.object()).collect();
        let places: Vec<_> = (0..from.count()).map(|_| from.count()).collect();
        (forgets, more, places)
    });
    LOOKED.with(|looked| {
        let mut kept = looked.take().map_or_else(Vec::new, |looked| looked.kept);
        if forgets {
            kept.clear();
        }
        let keep = |value| Arc::new(Shape::alone(value));
        kept.extend(more.into_iter().map(keep));
        let ordered = Ordered::of(places.into_iter().map(|at| kept[at].clone()));
        *looked = Some(Looked { kept, ordered });
    });
}

/// 1 more than the place of the topmost shape that is hit, and is neither hidden nor locked, or 0
#[unsafe(no_mangle)]
extern "C" fn topmost_at(x: f64, y: f64, tolerance: f64) -> u32 {
    LOOKED.with(|looked| {
        let is_hit = |item: &&Item| {
            hit::hits_item(item, hit::Ends::OfStyle, [x, y], tolerance) && item.shape.is_touchable()
        };
        let looked = looked.as_ref();
        let found = looked.and_then(|looked| looked.ordered.pressable(&[]).find(is_hit));
        found.map_or(0, |item| item.number + 1)
    })
}

/// The box that an export of the shapes shows
#[unsafe(no_mangle)]
extern "C" fn box_around() {
    let around = LOOKED.with(|looked| {
        let seen = looked.as_ref().map(|looked| looked.ordered.seen(&[]));
        svg::box_around(&seen.unwrap_or_default())
    });
    write_box(Some(around));
}

fn write_box(one: Option<Box4>) {
    with_answer(|out| {
        for n in one.unwrap_or([f64::NAN; 4]) {
            write_number(out, n);
        }
    });
}

const WITH_THE_LINE: u32 = 1;
const WITH_EFFECTS: u32 = 2;

/// The box of a shape: of its curve, with the line too, or also with its shadow and its blur. NaN
/// when there is none
#[unsafe(no_mangle)]
extern "C" fn box_of(bytes: usize, of_what: u32) {
    let shape = Shape::alone(with_input(bytes, |input| Reader(input).object()));
    write_box(match of_what {
        WITH_THE_LINE => reach::without_effects(&shape.value, &shape.reach),
        WITH_EFFECTS => shape.reach.drawn,
        _ => reach::path_box_of(&shape.value, &shape.reach),
    });
}

/// The path data of a shape as it is drawn, after its transform
#[unsafe(no_mangle)]
extern "C" fn drawn_path(bytes: usize) {
    const DECIMALS: u32 = 2;
    let shape = with_input(bytes, |input| Reader(input).object());
    let list = reach::drawn_outline(&shape);
    with_answer(|out| write_text(out, path::serialize(&list, DECIMALS).as_bytes()));
}

/// The commands of a line of the pen while it is drawn. The input is the numbers of its points
#[unsafe(no_mangle)]
extern "C" fn pen_line(bytes: usize) {
    let points = with_input(bytes, |input| Reader(input).all_numbers());
    let list = pen::trace(&points, &pen::Smoothing::default());
    with_answer(|out| write_numbers(out, &list));
}

/// The issues of a patch, which need not be one
#[unsafe(no_mangle)]
extern "C" fn check_patch(bytes: usize) {
    let patch: Value = with_input(bytes, |input| Reader(input).value());
    let issues = issues_of(&patch).err().unwrap_or_default();
    with_answer(|out| write_issues(out, &issues));
}
