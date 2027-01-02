//! How far a shape reaches once it is drawn, and how much work it is to draw.

use super::table::Shape;
use super::value::{Key, Object, Value, key};
use crate::geometry::{Box4, num, path, pen};
use alloc::vec::Vec;
use core::f64::consts::SQRT_2;

const BLUR_REACH_IN_SIGMAS: f64 = 3.0;
pub(crate) const IDENTITY: [f64; 6] = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];

const WEIGHT_OF_A_SHAPE: usize = 100;
const WEIGHT_OF_AN_EFFECT: usize = 5_000;

/// A box around all that a shape draws, as `with_letters`, a little larger than it has to be. It is small, so that a
/// list of them tells quickly which shapes are far from a place
#[derive(Clone, Copy, Debug)]
pub struct Near {
    low: [f32; 2],
    high: [f32; 2],
    /// How much farther a tolerance can go than it says, where the transform makes the shape longer
    stretch: f32,
}

impl Near {
    fn new(drawn: Option<Box4>, [a, b, c, d, ..]: &[f64; 6]) -> Self {
        const MORE: f64 = 1e-6;
        // Without a box nothing is far from it
        let [x, y, width, height] = drawn.unwrap_or([f64::NAN; 4]);
        let longest = (a.abs() + c.abs()).max(b.abs() + d.abs());
        Near {
            low: [x, y].map(|n| ((n - MORE) as f32).next_down()),
            high: [x + width, y + height].map(|n| ((n + MORE) as f32).next_up()),
            stretch: ((longest / num::sqrt((a * d - b * c).abs())) as f32).next_up(),
        }
    }

    /// Whether the shape is farther than `by` from the whole box between two corners
    pub fn is_far(&self, low: [f64; 2], high: [f64; 2], by: f64) -> bool {
        let by = by * self.stretch as f64;
        self.low[0] as f64 > high[0] + by
            || self.low[1] as f64 > high[1] + by
            || (self.high[0] as f64) < low[0] - by
            || (self.high[1] as f64) < low[1] - by
    }
}

#[derive(Debug)]
pub struct Reach {
    /// Of the path itself, before its transform
    pub path: Option<Box4>,
    pub matrix: [f64; 6],
    /// With the line, the shadow and the blur. `None`: it cannot be told, so the shape is always drawn
    pub drawn: Option<Box4>,
    pub near: Near,
    /// From the path to the farthest point of its line
    line: f64,
    effects: Option<Effects>,
    letter_size: Option<f64>,
    /// Half of the width of its line, which makes its frame larger
    pub half_line: f64,
    /// About the characters of path data that take as long to draw
    pub weight: usize,
    /// Whether anything of the shape is drawn at all. A hidden one is not
    pub is_seen: bool,
    pub is_hidden: bool,
    pub is_locked: bool,
    pub is_in_groups: bool,
    /// Whether it is kept as points, as a line that is being drawn
    pub has_points: bool,
}

pub(crate) struct Style<'a>(pub Option<&'a Object>);

impl<'a> Style<'a> {
    pub fn of(shape: &'a Object) -> Self {
        Style(shape.get(&key::STYLE).object())
    }

    pub fn get(&self, key: &Key) -> &Value {
        self.0.map_or(&Value::Undefined, |style| style.get(key))
    }

    pub fn has(&self, key: &Key) -> bool {
        !self.get(key).is_undefined()
    }

    pub fn number(&self, key: &Key, without: f64) -> f64 {
        self.get(key).number().unwrap_or(without)
    }
}

impl Reach {
    /// `before`: the shape that had this id, whose path may be the same
    pub fn of(value: &Object, before: Option<&Shape>) -> Self {
        let style = Style::of(value);
        let [has_text, has_image] =
            [key::TEXT, key::IMAGE].map(|key| !value.get(&key).is_undefined());
        let d = value.get(&key::D);
        let points = value.get(&key::POINTS);
        let same = before.filter(|shape| {
            let before = &shape.value;
            d == before.get(&key::D) && points == before.get(&key::POINTS)
        });
        let path = same.map_or_else(|| path_box(d, points), |shape| shape.reach.path);
        let length = d.text().map_or(0, |d| d.bytes().len())
            + points.numbers().map_or(0, |points| points.len() * 5);
        let has_effect = style.number(&key::BLUR, 0.0) != 0.0 || style.has(&key::SHADOW_COLOR);
        let is_hidden = !value.get(&key::HIDDEN).is_undefined();
        let has_line = style.has(&key::STROKE_STYLE) && !has_text;
        let size = value.get(&key::TEXT).object();
        Reach {
            path,
            matrix: IDENTITY,
            drawn: None,
            near: Near::new(None, &IDENTITY),
            line: line_around(value, &style),
            effects: Effects::of(&style),
            letter_size: size.and_then(|text| text.get(&key::SIZE).number()),
            half_line: if style.has(&key::STROKE_STYLE) {
                style.number(&key::LINE_WIDTH, 1.0) / 2.0
            } else {
                0.0
            },
            weight: WEIGHT_OF_A_SHAPE + length + has_effect as usize * WEIGHT_OF_AN_EFFECT,
            is_hidden,
            is_locked: !value.get(&key::LOCKED).is_undefined(),
            has_points: points.numbers().is_some(),
            is_in_groups: !value.get(&key::GROUPS).is_undefined(),
            is_seen: !is_hidden && (has_image || has_line || style.has(&key::FILL_STYLE)),
        }
        .placed(matrix_of(value))
    }

    /// Of the same shape with another transform
    pub(super) fn placed(&self, matrix: &[f64; 6]) -> Self {
        let drawn = self.path.map(|path| {
            let drawn = around(path, self.line, matrix);
            self.effects.as_ref().map_or(drawn, |one| one.around(drawn))
        });
        Reach {
            matrix: *matrix,
            drawn,
            ..*self
        }
        .with_near()
    }

    fn with_near(self) -> Self {
        Reach {
            near: Near::new(self.with_letters(), &self.matrix),
            ..self
        }
    }

    /// As `drawn`. A letter can reach over the box of its font
    pub fn with_letters(&self) -> Option<Box4> {
        let Some(size) = self.letter_size else {
            return self.drawn;
        };
        let over = size / 2.0 * scale_of(&self.matrix);
        let both = 2.0 * over;
        self.drawn
            .map(|[x, y, width, height]| [x - over, y - over, width + both, height + both])
    }
}

fn line_around(value: &Object, style: &Style) -> f64 {
    let has_image = !value.get(&key::IMAGE).is_undefined();
    if style.has(&key::STROKE_STYLE) && !has_image {
        line_reach(style)
    } else {
        0.0
    }
}

/// The box of what is drawn of a shape, without its shadow and its blur
pub fn without_effects(value: &Object, reach: &Reach) -> Option<Box4> {
    let line = line_around(value, &Style::of(value));
    reach.path.map(|path| around(path, line, matrix_of(value)))
}

/// The box of the path itself after its transform
pub fn path_box_of(value: &Object, reach: &Reach) -> Option<Box4> {
    if value.get(&key::TRANSFORM).is_undefined() {
        return reach.path;
    }
    path::bounds(&drawn_outline(value))
}

/// The commands of a shape as it is drawn
pub fn drawn_outline(shape: &Object) -> Vec<f64> {
    let outline = outline(shape);
    if shape.get(&key::TRANSFORM).is_undefined() {
        return outline;
    }
    path::transform(&outline, matrix_of(shape))
}

/// The commands of a shape before its transform
pub(crate) fn outline(shape: &Object) -> Vec<f64> {
    match (shape.get(&key::POINTS).numbers(), shape.get(&key::D).text()) {
        (Some(points), _) => pen::trace(points, &pen::Smoothing::default()),
        (None, Some(d)) => path::parse(d.bytes()).0.list,
        _ => Vec::new(),
    }
}

/// How many units of the drawing are one of the shape
pub(crate) fn scale_of([a, b, c, d, ..]: &[f64; 6]) -> f64 {
    let scale = num::sqrt((a * d - b * c).abs());
    if scale == 0.0 { 1.0 } else { scale }
}

pub(crate) fn matrix_of(shape: &Object) -> &[f64; 6] {
    let matrix = shape.get(&key::TRANSFORM).numbers();
    matrix.and_then(|m| m.try_into().ok()).unwrap_or(&IDENTITY)
}

/// First `n`, then `m`
pub(crate) fn multiply(m: &[f64; 6], n: &[f64; 6]) -> [f64; 6] {
    let [a1, b1, c1, d1, e1, f1] = *m;
    let [a2, b2, c2, d2, e2, f2] = *n;
    [
        a1 * a2 + c1 * b2,
        b1 * a2 + d1 * b2,
        a1 * c2 + c1 * d2,
        b1 * c2 + d1 * d2,
        a1 * e2 + c1 * f2 + e1,
        b1 * e2 + d1 * f2 + f1,
    ]
}

pub(crate) fn path_box(d: &Value, points: &Value) -> Option<Box4> {
    match points.numbers() {
        Some(points) => path::bounds(&pen::trace(points, &pen::Smoothing::default())),
        None => path::bounds(&path::parse(d.text()?.bytes()).0.list),
    }
}

/// From the middle of the line to the farthest point of its ends and corners
pub(crate) fn line_reach(style: &Style) -> f64 {
    let mut times: f64 = 1.0;
    if style.get(&key::LINE_CAP).is("square") {
        times = SQRT_2;
    }
    let join = style.get(&key::LINE_JOIN);
    if join.is_undefined() || join.is("miter") {
        times = times.max(style.number(&key::MITER_LIMIT, 10.0));
    }
    style.number(&key::LINE_WIDTH, 1.0) / 2.0 * times
}

/// The box around a box that `line` makes larger on each side and `matrix` turns
fn around([x, y, width, height]: Box4, line: f64, [a, b, c, d, e, f]: &[f64; 6]) -> Box4 {
    let (half_width, half_height) = (width / 2.0 + line, height / 2.0 + line);
    let (middle_x, middle_y) = (x + width / 2.0, y + height / 2.0);
    let w = a.abs() * half_width + c.abs() * half_height;
    let h = b.abs() * half_width + d.abs() * half_height;
    [
        a * middle_x + c * middle_y + e - w,
        b * middle_x + d * middle_y + f - h,
        2.0 * w,
        2.0 * h,
    ]
}

/// A shadow and a blur
#[derive(Clone, Copy, Debug)]
struct Effects {
    shadow: [f64; 2],
    reach: f64,
}

impl Effects {
    fn of(style: &Style) -> Option<Self> {
        let blur = style.number(&key::BLUR, 0.0);
        let mut shadow = [key::SHADOW_OFFSET_X, key::SHADOW_OFFSET_Y, key::SHADOW_BLUR]
            .map(|key| style.number(&key, 0.0));
        if !style.has(&key::SHADOW_COLOR) {
            shadow = [0.0; 3];
        }
        let [x, y, shadow_blur] = shadow;
        (blur != 0.0 || shadow != [0.0; 3]).then(|| Effects {
            shadow: [x, y],
            reach: BLUR_REACH_IN_SIGMAS * num::hypot(blur, shadow_blur / 2.0),
        })
    }

    fn around(&self, drawn: Box4) -> Box4 {
        let Effects {
            shadow: [x, y],
            reach,
        } = self;
        [
            drawn[0] + x.min(0.0) - reach,
            drawn[1] + y.min(0.0) - reach,
            drawn[2] + x.abs() + 2.0 * reach,
            drawn[3] + y.abs() + 2.0 * reach,
        ]
    }
}

pub(crate) fn with_effects(drawn: Box4, style: &Style) -> Box4 {
    Effects::of(style).map_or(drawn, |effects| effects.around(drawn))
}

/// Whether the boxes share an area or touch. A box with a NaN does, so that the shape is drawn
pub fn overlap(a: &Box4, b: &Box4) -> bool {
    !(a[0] > b[0] + b[2] || b[0] > a[0] + a[2] || a[1] > b[1] + b[3] || b[1] > a[1] + a[3])
}
