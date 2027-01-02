//! Whether a point hits a shape: what it fills and its line, without dashes and effects.

use super::outline::{Cap, Join, Pen, is_in_fill};
use crate::geometry::fit::point;
use crate::geometry::{num, path, pen};
use crate::scene::reach::{Reach, Style, line_reach, matrix_of};
use crate::scene::table::Shape;
use crate::scene::value::{Object, key};
use alloc::vec::Vec;
use core::f64::consts::PI;

/// Small enough that a curve is the arc of a circle
const TURN: f64 = PI / 8.0;

/// How the ends and the corners of a line are
#[derive(Clone, Copy, PartialEq)]
pub enum Ends {
    OfStyle,
    Round,
}

/// `tolerance` is how far from the shape is still a hit, in units of the drawing
pub fn hits(shape: &Shape, ends: Ends, at: [f64; 2], tolerance: f64) -> bool {
    is_hit(&shape.value, &shape.reach, ends, at, tolerance)
}

/// As `hits`, for a shape that is in no drawing
pub fn hits_alone(shape: &Object, at: [f64; 2], tolerance: f64) -> bool {
    is_hit(shape, &Reach::of(shape, None), Ends::OfStyle, at, tolerance)
}

fn is_hit(shape: &Object, reach: &Reach, ends: Ends, [x, y]: [f64; 2], tolerance: f64) -> bool {
    let Some([left, top, width, height]) = reach.path else {
        return false;
    };
    let style = Style::of(shape);
    let has_image = !shape.get(&key::IMAGE).is_undefined();
    let is_filled = has_image || style.has(&key::FILL_STYLE);
    let has_line = !has_image && style.has(&key::STROKE_STYLE);
    let [a, b, c, d, e, f] = *matrix_of(shape);
    let size = a * d - b * c;
    if !(is_filled || has_line) || size == 0.0 {
        return false;
    }
    let (x, y) = (x - e, y - f);
    let p = point((d * x - c * y) / size, (a * y - b * x) / size);
    let tolerance = tolerance / num::sqrt(size.abs());
    let of_line = match ends {
        _ if !has_line => 0.0,
        Ends::OfStyle => line_reach(&style),
        Ends::Round => style.number(&key::LINE_WIDTH, 1.0) / 2.0,
    };
    let reach = tolerance + of_line;
    let is_near = p.x >= left - reach
        && p.x <= left + width + reach
        && p.y >= top - reach
        && p.y <= top + height + reach;
    if !is_near {
        return false;
    }
    let list = path::without_arcs(&outline(shape), TURN);
    if has_line && line_of(&style, ends, tolerance).is_on(&list, p) {
        return true;
    }
    let around = Pen {
        half: tolerance,
        cap: Cap::Butt,
        join: Join::Round,
    };
    let is_even_odd = !has_image && style.get(&key::FILL_RULE).is("evenodd");
    is_filled && (is_in_fill(&list, p, is_even_odd) || tolerance > 0.0 && around.is_on(&list, p))
}

pub(super) fn outline(shape: &Object) -> Vec<f64> {
    match (shape.get(&key::POINTS).numbers(), shape.get(&key::D).text()) {
        (Some(points), _) => pen::trace(points, &pen::Smoothing::default()),
        (None, Some(d)) => path::parse(d.bytes()).0.list,
        _ => Vec::new(),
    }
}

/// The line of the style, `more` wider on each side
fn line_of(style: &Style, ends: Ends, more: f64) -> Pen {
    let (cap, join) = (style.get(&key::LINE_CAP), style.get(&key::LINE_JOIN));
    Pen {
        half: style.number(&key::LINE_WIDTH, 1.0) / 2.0 + more,
        cap: if ends == Ends::Round || cap.is("round") {
            Cap::Round
        } else if cap.is("square") {
            Cap::Square
        } else {
            Cap::Butt
        },
        join: if ends == Ends::Round || join.is("round") {
            Join::Round
        } else if join.is("bevel") {
            Join::Bevel
        } else {
            Join::Miter(style.number(&key::MITER_LIMIT, 10.0))
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::scene::value::{Key, Value};
    use alloc::string::ToString;

    fn shape(d: &str, style: &[(Key, Value)], transform: [f64; 6]) -> Object {
        Object::new(Vec::from([
            (key::D, Value::Text(d.into())),
            (key::STYLE, Value::Object(Object::new(style.into()))),
            (key::TRANSFORM, Value::Numbers(transform.into())),
        ]))
    }

    fn line(width: f64, more: &[(Key, &str)]) -> Vec<(Key, Value)> {
        let mut style = Vec::from([
            (key::STROKE_STYLE, Value::Text("#000".into())),
            (key::LINE_WIDTH, Value::Number(width)),
        ]);
        let more = more.iter();
        style.extend(more.map(|(key, value)| (key.clone(), Value::Text((*value).into()))));
        style
    }

    /// The rows of a grid of points from `from`, `step` apart: `#` where the shape is hit
    fn map(
        shape: &Object,
        from: [f64; 2],
        step: f64,
        tolerance: f64,
    ) -> [alloc::string::String; 5] {
        core::array::from_fn(|row| {
            let at = |column| [from[0] + step * column as f64, from[1] + step * row as f64];
            let sign = |column| {
                if hits_alone(shape, at(column), tolerance) {
                    '#'
                } else {
                    '.'
                }
            };
            (0..9).map(sign).collect()
        })
    }

    #[test]
    fn caps() {
        let of = |cap| {
            let line = shape("M10 10H30", &line(10.0, &[(key::LINE_CAP, cap)]), IDENTITY);
            map(&line, [3.5, 5.5], 4.0, 0.0)
        };
        assert_eq!(of("butt")[0], "..#####..");
        assert_eq!(of("round")[0], "..######.");
        assert_eq!(of("round")[1], ".#######.");
        assert_eq!(of("square")[0], ".#######.");
    }

    const IDENTITY: [f64; 6] = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];

    #[test]
    fn corners() {
        let hit = |join, [x, y]: [f64; 2]| {
            let style = line(20.0, &[(key::LINE_JOIN, join)]);
            hits_alone(&shape("M0 50H50V0", &style, IDENTITY), [x, y], 0.0)
        };
        let [tip, side, near] = [[59.0, 59.0], [56.0, 56.0], [54.0, 54.0]];
        assert_eq!([tip, side, near].map(|at| hit("miter", at)), [true; 3]);
        assert_eq!(
            [tip, side, near].map(|at| hit("round", at)),
            [false, true, true]
        );
        assert_eq!(
            [tip, side, near].map(|at| hit("bevel", at)),
            [false, false, true]
        );
    }

    #[test]
    fn a_dot_and_no_line() {
        let round = line(10.0, &[(key::LINE_CAP, "round")]);
        let flat = line(10.0, &[]);
        let hit = |d, style: &[_]| hits_alone(&shape(d, style, IDENTITY), [13.0, 10.0], 0.0);
        assert!(hit("M10 10L10 10", &round));
        assert!(!hit("M10 10L10 10", &flat));
        assert!(!hit("M10 10", &round));
    }

    #[test]
    fn fills() {
        let twice = "M0 0H40V40H0ZM10 10H30V30H10Z";
        let hit = |rule: &str, at| {
            let style = [key::FILL_STYLE, key::FILL_RULE]
                .into_iter()
                .zip(["#000", rule]);
            let style: Vec<_> = style.map(|(k, v)| (k, Value::Text(v.into()))).collect();
            hits_alone(&shape(twice, &style, IDENTITY), at, 0.0)
        };
        assert!(hit("nonzero", [20.0, 20.0]));
        assert!(!hit("evenodd", [20.0, 20.0]));
        assert!(hit("evenodd", [5.0, 20.0]));
    }

    #[test]
    fn a_curve_and_a_line_that_the_transform_makes_wider_one_way() {
        let circle = "M0 50A50 50 0 0 1 100 50A50 50 0 0 1 0 50Z";
        let wide = [4.0, 0.0, 0.0, 1.0, 0.0, 0.0];
        let hit = |at, tolerance| hits_alone(&shape(circle, &line(2.0, &[]), wide), at, tolerance);
        // At the left the line is 4 on each side of 0, and at the top 1 on each side of 0
        assert_eq!([3.9, 4.1].map(|x| hit([x, 50.0], 0.0)), [true, false]);
        assert_eq!([0.9, 1.1].map(|y| hit([200.0, y], 0.0)), [true, false]);
        // A tolerance of 2 is 1 in the units of the shape
        assert_eq!([1.9, 2.1].map(|y| hit([200.0, y], 2.0)), [true, false]);
    }

    #[test]
    fn the_ends_of_a_curve_are_on_it() {
        let hit = |d: &str, at| hits_alone(&shape(d, &line(6.0, &[]), IDENTITY), at, 0.0);
        let open = "M100 300C150 100 250 100 300 300C350 500 450 500 500 300";
        for x in [100.0, 300.0, 500.0] {
            assert!(hit(open, [x, 300.0]), "{x}");
        }
        let round = "M460 120A60 60 0 0 1 340 120A60 60 0 0 1 460 120";
        assert!(hit(round, [460.0, 120.0]) && hit(round, [340.0, 120.0]));
    }

    #[test]
    fn a_wide_line_on_a_sharp_curve_and_numbers_that_are_too_large_come_to_an_end() {
        let style = line(30.0, &[]);
        let hit = |d: &str, at| hits_alone(&shape(d, &style, IDENTITY), at, 0.0);
        assert!(hit("M0 0C100 0 -50 0 30 0", [15.0, 10.0]));
        assert!(!hit("M0 0C100 0 -50 0 30 0", [15.0, 16.0]));
        // The middle of a circle is as far from each of its points
        let circle = "M35 20C35 28.28 28.28 35 20 35C11.72 35 5 28.28 5 20C5 11.72 11.72 5 20 5Z";
        hit(circle, [20.0, 20.0]);
        let large = "M0 0C1e300 1e300 -1e300 1e300 0 0Q1e308 -1e308 5 5".to_string();
        hit(&large, [1.0, 1.0]);
    }
}
