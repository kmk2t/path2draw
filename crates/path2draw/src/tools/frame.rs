//! The frame around what is selected, and its handles.

use super::groups::{Groups, Places, levels_around};
use crate::geometry::fit::{Point, point};
use crate::geometry::num::{hypot, sqrt};
use crate::paint::order::Item;
use crate::scene::reach::IDENTITY;
use crate::scene::table::Shape;
use crate::scene::value::key;
use alloc::vec::Vec;

const GAP_CSS_PX: f64 = 4.0;
const SMALLEST_RESIZED_SIDE_CSS_PX: f64 = 4.0;
const HANDLE_SIZE_CSS_PX: f64 = 8.0;
const ROTATE_HANDLE_FROM_FRAME_CSS_PX: f64 = 24.0;
const HANDLES_GO_OUTSIDE_A_SHAPE_SMALLER_THAN_CSS_PX: f64 = 24.0;

#[derive(Clone)]
pub struct Frame {
    /// From the coordinates of the box to those of the drawing
    pub matrix: [f64; 6],
    pub scale: f64,
    pub low: [f64; 2],
    pub high: [f64; 2],
    /// Between the box and the line around it
    pub gap: f64,
}

fn at([a, b, c, d, e, f]: &[f64; 6], x: f64, y: f64) -> Point {
    point(a * x + c * y + e, b * x + d * y + f)
}

fn middle(a: Point, b: Point) -> Point {
    point((a.x + b.x) / 2.0, (a.y + b.y) / 2.0)
}

impl Frame {
    /// Around a shape, in its own coordinates
    pub(super) fn of(shape: &Shape, units_per_css_px: f64) -> Option<Self> {
        let (low, high) = if shape.reach.has_points {
            let points = shape.value.get(&key::POINTS).numbers()?;
            box_of(points.as_chunks::<2>().0.iter().copied())?
        } else {
            let [x, y, width, height] = shape.reach.path?;
            ([x, y], [x + width, y + height])
        };
        let matrix = shape.reach.matrix;
        let [a, b, c, d, ..] = matrix;
        let scale = sqrt((a * d - b * c).abs());
        let scale = if scale == 0.0 { 1.0 } else { scale };
        let half_line = shape.reach.half_line;
        Some(Frame {
            matrix,
            scale,
            low: low.map(|n| n - half_line),
            high: high.map(|n| n + half_line),
            gap: GAP_CSS_PX * units_per_css_px / scale,
        })
    }

    /// Around one shape in its own coordinates, or around several along the axes
    pub fn around(items: &[Item], places: &[usize], units_per_css_px: f64) -> Option<Self> {
        if let [only] = places {
            return Frame::of(&items[*only].shape, units_per_css_px);
        }
        let frames = places
            .iter()
            .filter_map(|at| Frame::of(&items[*at].shape, units_per_css_px));
        Frame::around_all(frames, units_per_css_px)
    }

    fn around_all(frames: impl Iterator<Item = Self>, units_per_css_px: f64) -> Option<Self> {
        let corners = frames.flat_map(|frame| frame.corners(0.0));
        let (low, high) = box_of(corners.map(|corner| [corner.x, corner.y]))?;
        Some(Frame {
            matrix: IDENTITY,
            scale: 1.0,
            low,
            high,
            gap: GAP_CSS_PX * units_per_css_px,
        })
    }

    /// From the top left one, clockwise
    pub fn corners(&self, gap: f64) -> [Point; 4] {
        let ([x0, y0], [x1, y1]) = (self.low, self.high);
        [
            [x0 - gap, y0 - gap],
            [x1 + gap, y0 - gap],
            [x1 + gap, y1 + gap],
            [x0 - gap, y1 + gap],
        ]
        .map(|[x, y]| at(&self.matrix, x, y))
    }

    pub fn middle(&self) -> Point {
        let ([x0, y0], [x1, y1]) = (self.low, self.high);
        at(&self.matrix, (x0 + x1) / 2.0, (y0 + y1) / 2.0)
    }

    fn sides(&self) -> [f64; 2] {
        [0, 1].map(|axis| (self.high[axis] - self.low[axis]) * self.scale)
    }

    pub fn has(&self, p: Point) -> bool {
        let [a, b, c, d, e, f] = self.matrix;
        let size = a * d - b * c;
        if !size.is_finite() || size.abs() < 1e-12 {
            return false;
        }
        let x = d / size * p.x + -c / size * p.y + (c * f - d * e) / size;
        let y = -b / size * p.x + a / size * p.y + (b * e - a * f) / size;
        [x, y]
            .iter()
            .enumerate()
            .all(|(axis, n)| (self.low[axis] - self.gap..=self.high[axis] + self.gap).contains(n))
    }

    /// How small a resize may make what is in the frame
    pub fn smallest_factor(&self, units_per_css_px: f64) -> f64 {
        let [width, height] = self.sides();
        (SMALLEST_RESIZED_SIDE_CSS_PX * units_per_css_px / width.max(height)).min(1.0)
    }

    pub fn rotate_handle(&self, units_per_css_px: f64) -> Point {
        let corners = self.corners(self.gap);
        let top = middle(corners[0], corners[1]);
        let up = top - middle(corners[2], corners[3]);
        let length = hypot(up.x, up.y);
        let length = if length == 0.0 { 1.0 } else { length };
        let out = ROTATE_HANDLE_FROM_FRAME_CSS_PX * units_per_css_px / length;
        point(top.x + up.x * out, top.y + up.y * out)
    }

    /// The handles at the corners, and whether they are outside the frame, which is too small for them
    fn corner_handles(&self, units_per_css_px: f64) -> ([Point; 4], bool) {
        let corners = self.corners(self.gap);
        let [width, height] = self.sides();
        let shorter = width.min(height) / units_per_css_px;
        if shorter >= HANDLES_GO_OUTSIDE_A_SHAPE_SMALLER_THAN_CSS_PX {
            return (corners, false);
        }
        let center = middle(corners[0], corners[2]);
        let outside = corners.map(|corner| {
            let length = hypot(corner.x - center.x, corner.y - center.y);
            let length = if length == 0.0 { 1.0 } else { length };
            let away = HANDLE_SIZE_CSS_PX * units_per_css_px / length;
            point(
                corner.x + (corner.x - center.x) * away,
                corner.y + (corner.y - center.y) * away,
            )
        });
        (outside, true)
    }

    /// The handle within `range` of a point: a corner, or 4 for the one that turns
    pub fn grabbed(
        &self,
        p: Point,
        range: f64,
        units_per_css_px: f64,
        has: Handles,
    ) -> Option<u32> {
        let (corners, is_outside) = self.corner_handles(units_per_css_px);
        if is_outside && self.has(p) {
            return None;
        }
        let mut nearest = range;
        let mut is_nearest = |handle: Point| {
            let distance = hypot(handle.x - p.x, handle.y - p.y);
            let is_nearer = distance <= nearest;
            if is_nearer {
                nearest = distance;
            }
            is_nearer
        };
        let mut corner = None;
        if has.resize {
            for (i, handle) in corners.into_iter().enumerate() {
                if is_nearest(handle) {
                    corner = Some(i as u32);
                }
            }
        }
        if corner.is_none() && has.rotate && is_nearest(self.rotate_handle(units_per_css_px)) {
            corner = Some(ROTATE);
        }
        corner
    }
}

pub const ROTATE: u32 = 4;

#[derive(Clone, Copy)]
pub struct Handles {
    pub resize: bool,
    pub rotate: bool,
}

fn box_of(points: impl Iterator<Item = [f64; 2]>) -> Option<([f64; 2], [f64; 2])> {
    points.fold(None, |found, p| {
        let (low, high) = found.unwrap_or((p, p));
        Some((
            [low[0].min(p[0]), low[1].min(p[1])],
            [high[0].max(p[0]), high[1].max(p[1])],
        ))
    })
}

/// What is drawn around what is selected
pub struct Frames {
    /// With the handles
    pub all: Option<Frame>,
    /// The group that the selection is a part of
    pub around: Option<Frame>,
    /// Each group and each shape beside them, when there are several
    pub parts: Vec<Frame>,
}

impl Frames {
    pub fn new(items: &[Item], selected: &Places, units_per_css_px: f64) -> Self {
        let mut frames = Frames {
            all: None,
            around: None,
            parts: Vec::new(),
        };
        let Some(first) = selected.first() else {
            return frames;
        };
        let groups = Groups::new(items);
        let frame = |places: &Places| Frame::around(items, places, units_per_css_px);
        let levels = groups.levels(*first);
        if let Some(around) = levels_around(&levels, selected).checked_sub(1) {
            frames.around = frame(&levels[around]);
        }
        if selected.len() == 1 {
            frames.all = frame(selected);
            return frames;
        }
        let own = |at: &usize| Frame::of(&items[*at].shape, units_per_css_px);
        let own: Vec<Frame> = selected.iter().filter_map(own).collect();
        frames.all = Frame::around_all(own.iter().cloned(), units_per_css_px);
        if groups.is_empty() {
            frames.parts = own;
            return frames;
        }
        let parts = groups.parts(selected);
        if parts.len() > 1 {
            frames.parts = parts.iter().filter_map(frame).collect();
        }
        frames
    }
}
