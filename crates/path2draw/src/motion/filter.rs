//! What a filter does to the picture of a shape or of a group.

use super::times::{Moment, Times, To};
use crate::geometry::Box4;
use crate::geometry::num::{ceil, floor};
use crate::paint::color::round;
use crate::scene::value::{Object, Value, key};
use alloc::vec::Vec;

/// A copy of the picture so far: moved, in one color, or only a band of it. Lengths are in units of
/// the drawing
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Copy {
    /// To the right
    pub dx: f64,
    /// An index in `COLORS`: painted in this color, and not in its own
    pub color: Option<usize>,
    pub opacity: f64,
    /// Only what is this far from the top of the box, and this high. It moves too
    pub band: Option<[f64; 2]>,
}

/// What is done to the picture so far
#[derive(Clone, Debug, PartialEq)]
pub enum Stage {
    /// The copies, each on top of those before it
    Copies(Vec<Copy>),
    /// Squares of one color, this wide: an odd number
    Blocks(f64),
}

pub const COLORS: [&str; 2] = ["#ff00ff", "#00ffff"];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Filter {
    pub is_glitch: bool,
    amount: f64,
    pub times: Times,
    /// It comes or goes
    pub has_to: bool,
}

impl Filter {
    fn of(filter: &Object) -> Self {
        const AMOUNT: f64 = 16.0;
        Filter {
            is_glitch: filter.get(&key::TYPE).is("glitch"),
            amount: filter.get(&key::AMOUNT).number().unwrap_or(AMOUNT),
            times: Times::eased(filter, To::Out),
            has_to: !filter.get(&key::TO).is_undefined(),
        }
    }

    pub fn all_of(filters: &Value) -> Vec<Filter> {
        let items = filters.items().unwrap_or_default();
        let objects = items.iter().filter_map(Value::object);
        objects.map(Filter::of).collect()
    }
}

/// The frames after which the pattern of a glitch is the same again
const FRAMES_OF_THE_PATTERN: f64 = 24.0;
/// The frames in which the picture breaks up; it is whole in the others. Every 12 frames, which is
/// once in a second
const BURSTS: [[f64; 2]; 2] = [[2.0, 5.0], [14.0, 19.0]];
/// A burst begins only this long before the clock starts again. With the first one 2 frames after
/// that, there are always 4 frames (a third of a second) from one to the next, however short the
/// rounds are: WCAG 2.3.1 allows 3 flashes in a second
const FRAMES_AFTER_A_START: f64 = 2.0;
const FRAME_THAT_STAYS: f64 = 16.0;
const BANDS_IN_THE_HEIGHT: f64 = 9.0;
const MOST_BANDS: f64 = 30.0;
const MOST_COLOR_SHIFT: f64 = 0.5;
const MOST_BAND_SHIFT: f64 = 0.75;
/// Finer squares cannot be seen, and leave gaps in an SVG that is made smaller
const SMALLEST_SQUARE: f64 = 5.0;

/// A number from 0 to 1 that is always the same for the same two integers
fn scattered(a: u32, b: u32) -> f64 {
    let mut bits =
        (a ^ 0x9e37_79b9).wrapping_mul(0x85eb_ca6b) ^ b.wrapping_add(1).wrapping_mul(0xc2b2_ae35);
    bits = (bits ^ (bits >> 15)).wrapping_mul(0x2c1b_3c6d);
    bits ^= bits >> 12;
    bits as f64 / 4_294_967_296.0
}

fn bands_of(height: f64, height_at_rest: f64) -> Vec<[f64; 2]> {
    let usual = (height_at_rest / BANDS_IN_THE_HEIGHT).max(height / MOST_BANDS);
    let mut bands = Vec::new();
    let mut top = 0.0;
    while top < height {
        let value = top + usual * (0.5 + scattered(99, bands.len() as u32));
        // Between two units, the browsers do not agree on the edge
        let next = if usual < 2.0 {
            value
        } else {
            round(value).max(top + 1.0)
        };
        let bottom = if height - next < usual / 4.0 {
            height
        } else {
            next
        };
        bands.push([top, bottom - top]);
        top = bottom;
    }
    bands
}

fn is_in_a_burst([frame, frames]: [f64; 2]) -> bool {
    let in_pattern = frame % FRAMES_OF_THE_PATTERN;
    BURSTS.iter().any(|[first, end]| {
        let start = frame - in_pattern + first;
        in_pattern >= *first && in_pattern < *end && start + FRAMES_AFTER_A_START <= frames
    })
}

/// The widths of the squares one after the other, each about half of the one before: odd numbers
fn squares_of(amount: f64) -> Vec<f64> {
    let mut sizes = Vec::new();
    let mut size = 2.0 * floor(amount / 2.0) + 1.0;
    while size >= SMALLEST_SQUARE {
        sizes.push(size);
        size = 2.0 * floor(size / 4.0) + 1.0;
    }
    if sizes.is_empty() && size >= 3.0 {
        sizes.push(size);
    }
    sizes
}

/// A filter with the box in which the picture is after it
#[derive(Clone, Debug)]
pub struct Placed {
    pub filter: Filter,
    pub area: Box4,
    /// Of a glitch
    bands: Vec<[f64; 2]>,
    /// Of a mosaic
    squares: Vec<f64>,
}

impl Placed {
    fn new(filter: Filter, [x, y, width, height]: Box4, height_at_rest: f64) -> Self {
        if filter.is_glitch {
            let reach = ceil(filter.amount * (MOST_COLOR_SHIFT + MOST_BAND_SHIFT));
            return Placed {
                filter,
                area: [x - reach, y, width + 2.0 * reach, height],
                bands: bands_of(height, height_at_rest),
                squares: Vec::new(),
            };
        }
        // Whole squares of the coarsest, with room for the finer one in which the picture ends
        let squares = squares_of(filter.amount);
        let most = squares.first().copied().unwrap_or(1.0);
        let finer = squares.get(1).copied().unwrap_or(0.0);
        let whole = |size: f64| ceil((size + finer) / most) * most;
        Placed {
            filter,
            area: [x, y, whole(width), whole(height)],
            bands: Vec::new(),
            squares,
        }
    }

    /// Nothing when the picture is as it is. All that a filter ever gives have the same build, so
    /// that an SVG changes only the numbers
    pub fn stages(&self, Moment { strength, clock }: Moment) -> Vec<Stage> {
        let amount = self.filter.amount;
        if !self.filter.is_glitch {
            let at = floor((1.0 - strength) * self.squares.len() as f64 + 1e-6);
            let size = self.squares.get(at as usize);
            return size.map(|size| Stage::Blocks(*size)).into_iter().collect();
        }
        if clock.is_some_and(|clock| !is_in_a_burst(clock)) {
            return Vec::new();
        }
        // The browsers do not draw a part of a unit in the same way, but a small drawing needs it
        let parts = if amount < 8.0 { 10.0 } else { 1.0 };
        let rounded = |value: f64| round(value * parts) / parts;
        let i = clock.map_or(FRAME_THAT_STAYS, |[frame, _]| frame % FRAMES_OF_THE_PATTERN) as u32;
        let most = amount * strength;
        let shift = rounded((0.25 + 0.25 * scattered(i, 1)) * most);
        let whole = Copy {
            dx: 0.0,
            color: None,
            opacity: 1.0,
            band: None,
        };
        let colored = |color: usize, dx| Copy {
            dx,
            color: Some(color),
            opacity: 0.8,
            ..whole
        };
        let slipped = self.bands.iter().zip(0_u32..).map(|(band, k)| {
            let slips = scattered(i, 10 + k) < 0.5;
            let dx = if slips {
                (2.0 * scattered(i, 90 + k) - 1.0) * MOST_BAND_SHIFT * most
            } else {
                0.0
            };
            Copy {
                dx: rounded(dx),
                band: Some(*band),
                ..whole
            }
        });
        Vec::from([
            Stage::Copies(Vec::from([colored(0, shift), colored(1, -shift), whole])),
            Stage::Copies(slipped.collect()),
        ])
    }
}

/// The filters in their order, each in the box that the one before it leaves. `drawn` is the box of
/// all that is drawn while it plays
pub fn place(filters: &[Filter], drawn: Box4, height_at_rest: f64) -> Vec<Placed> {
    let (x, y) = (floor(drawn[0]), floor(drawn[1]));
    let mut area = [
        x,
        y,
        ceil(drawn[0] + drawn[2]) - x,
        ceil(drawn[1] + drawn[3]) - y,
    ];
    let mut placed = Vec::new();
    for filter in filters {
        let next = Placed::new(*filter, area, height_at_rest);
        area = next.area;
        placed.push(next);
    }
    placed
}
