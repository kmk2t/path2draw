//! What the tools ask of the module. `packages/path2draw/src/wasm/store.ts` calls these.

use crate::buffers::with_input;
use crate::codec::Reader;
use crate::drawing::{Drawing, with_drawing};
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
