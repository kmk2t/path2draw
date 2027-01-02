//! Whether a point is in what a canvas fills, or in the line that it draws: `isPointInPath` and
//! `isPointInStroke` without a canvas. The lists are those of `path`, without arcs.

use crate::geometry::fit::{Cubic, Point, point};
use crate::geometry::path::{C, Commands, M, Q, Z};

#[derive(Clone, Copy, PartialEq)]
pub enum Cap {
    Butt,
    Round,
    Square,
}

#[derive(Clone, Copy)]
pub enum Join {
    Round,
    Bevel,
    /// With its limit
    Miter(f64),
}

pub struct Pen {
    /// From the middle of the line to its side
    pub half: f64,
    pub cap: Cap,
    pub join: Join,
}

/// A point that halves of halves do not tell from its neighbors
const DEEPEST: u32 = 40;

fn cross(a: Point, b: Point) -> f64 {
    a.x * b.y - a.y * b.x
}

fn points_of<const N: usize>(numbers: &[f64]) -> Option<[Point; N]> {
    let points: &[[f64; 2]; N] = numbers.as_chunks::<2>().0.try_into().ok()?;
    Some(points.map(|[x, y]| point(x, y)))
}

/// A line or a curve as a cubic curve. `None` for the others
fn cubic_of(from: Point, code: u32, numbers: &[f64]) -> Option<Cubic> {
    let between = |a: Point, b: Point| a + (b - a) * (2.0 / 3.0);
    match code {
        C => points_of(numbers).map(|[a, b, to]| [from, a, b, to]),
        Q => points_of(numbers).map(|[a, to]| [from, between(from, a), between(to, a), to]),
        _ => None,
    }
}

/// Whether `p` is in the box around the points, made larger by `by` on each side
fn is_around(points: &[Point], p: Point, by: f64) -> bool {
    let is_within = |of: fn(&Point) -> f64, at: f64| {
        points.iter().any(|one| of(one) - by <= at) && points.iter().any(|one| of(one) + by >= at)
    };
    is_within(|one| one.x, p.x) && is_within(|one| one.y, p.y)
}

fn halves<const N: usize, T: Copy>(mut points: [T; N], middle: impl Fn(T, T) -> T) -> [[T; N]; 2] {
    let [mut first, mut second] = [points; 2];
    for (i, first) in first.iter_mut().enumerate() {
        let last = N - 1 - i;
        *first = points[0];
        second[last] = points[last];
        for k in 0..last {
            points[k] = middle(points[k], points[k + 1]);
        }
    }
    [first, second]
}

/// A curve, or a line, as the two that meet at `t`
pub fn halves_at<const N: usize>(points: [Point; N], t: f64) -> [[Point; N]; 2] {
    halves(points, |a, b| a + (b - a) * t)
}

/// How many times more the line from `a` to `b` goes around `p` one way than the other, as the
/// crossings of the ray from `p` to the right
fn crossing(a: Point, b: Point, p: Point) -> i32 {
    let side = cross(b - a, p - a);
    if a.y <= p.y && b.y > p.y && side > 0.0 {
        1
    } else if b.y <= p.y && a.y > p.y && side < 0.0 {
        -1
    } else {
        0
    }
}

fn crossing_of_curve(curve: &Cubic, p: Point, depth: u32) -> i32 {
    // A curve that stays on one side of the point goes around it as the line between its ends does
    if depth == DEEPEST || !is_around(curve, p, 0.0) {
        return crossing(curve[0], curve[3], p);
    }
    let parts = halves(*curve, |a, b| (a + b) * 0.5);
    let crossings = |part| crossing_of_curve(part, p, depth + 1);
    parts.iter().map(crossings).sum()
}

pub fn is_in_fill(list: &[f64], p: Point, is_even_odd: bool) -> bool {
    let mut around = 0;
    let (mut at, mut start) = (point(0.0, 0.0), point(0.0, 0.0));
    for (code, numbers) in Commands(list) {
        let to = match numbers {
            [.., x, y] => point(*x, *y),
            _ => start,
        };
        if code == M {
            around += crossing(at, start, p);
            start = to;
        } else if let Some(curve) = cubic_of(at, code, numbers) {
            around += crossing_of_curve(&curve, p, 0);
        } else {
            around += crossing(at, to, p);
        }
        at = to;
    }
    around += crossing(at, start, p);
    if is_even_odd {
        around % 2 != 0
    } else {
        around != 0
    }
}

/// The outline of a line goes around its points, once for each part of it that they are on. Where a
/// curve turns sharper than the line is wide, the inner side of the outline runs backwards and takes
/// one away: a canvas leaves out a point where nothing is left.
impl Pen {
    /// A line from `a` in the direction `along`, with flat ends
    fn is_on_line(&self, a: Point, along: Point, length: f64, p: Point) -> bool {
        let from_a = p - a;
        let far = from_a.dot(along);
        far >= 0.0 && far <= length && cross(along, from_a).abs() <= self.half
    }

    /// The point is on the line once for each point of the curve that it is across from: on a line
    /// that stands square on the curve there, and not farther than `half`
    fn around_curve(&self, curve: &Cubic, p: Point) -> i32 {
        if !is_around(curve, p, self.half) {
            return 0;
        }
        // How far along the curve its point at `t` is from `p`, times the speed: 0 when across
        let [d0, d1, d2] = [0, 1, 2].map(|i| (curve[i + 1] - curve[i]) * 3.0);
        let [p0, p1, p2, p3] = curve.map(|one| one - p);
        let mut along = [
            p0.dot(d0),
            (p0.dot(d1) * 2.0 + p1.dot(d0) * 3.0) / 5.0,
            (p0.dot(d2) + p1.dot(d1) * 6.0 + p2.dot(d0) * 3.0) / 10.0,
            (p1.dot(d2) * 3.0 + p2.dot(d1) * 6.0 + p3.dot(d0)) / 10.0,
            (p2.dot(d2) * 3.0 + p3.dot(d1) * 2.0) / 5.0,
            p3.dot(d2),
        ];
        // Across from an end itself is on the line. But a curve that comes to rest at its end is not
        // across from anything there
        let first = along.into_iter().find(|n| *n != 0.0).unwrap_or(0.0);
        let last = along.into_iter().rfind(|n| *n != 0.0).unwrap_or(0.0);
        let is_at_rest = |speed: Point| speed.dot(speed) == 0.0;
        if along[0] == 0.0 {
            along[0] = f64::EPSILON * if is_at_rest(d0) { first } else { -1.0 };
        }
        if along[5] == 0.0 {
            along[5] = f64::EPSILON * if is_at_rest(d2) { last } else { 1.0 };
        }
        self.around_part(curve, &along, p, 0)
    }

    fn around_part(&self, curve: &Cubic, along: &[f64; 6], p: Point, depth: u32) -> i32 {
        // Written so that it is true for what is no number
        if !(along.iter().any(|n| *n <= 0.0) && along.iter().any(|n| *n >= 0.0)) {
            return 0;
        }
        let curves = halves(*curve, |a, b| (a + b) * 0.5);
        let most = along.iter().fold(0.0, |most: f64, n| most.max(n.abs()));
        // The square of the distance hardly changes along what is left
        let change = 2.0 * most / (1u64 << depth) as f64;
        if depth == DEEPEST || change <= 1e-4 * self.half * self.half {
            let to = curves[1][0] - p;
            let is_near = to.dot(to) <= self.half * self.half;
            // The curve is nearest to `p` there, or farthest: then it turns around `p`, and sharper
            return is_near as i32 * ((along[5] >= 0.0) as i32 - (along[0] >= 0.0) as i32);
        }
        let alongs = halves(*along, |a, b| (a + b) * 0.5);
        let parts = curves.iter().zip(&alongs);
        let around = |(curve, along)| self.around_part(curve, along, p, depth + 1);
        parts.map(around).sum()
    }

    /// What is added where a line turns from the direction `a` to `b`, by where the point is from there
    fn is_on_corner(&self, a: Point, b: Point, p: Point) -> bool {
        // Between the ends of both lines, on the outer side
        if !(p.dot(a) >= 0.0 && p.dot(b) <= 0.0) {
            return false;
        }
        let side = if cross(a, b) > 0.0 { 1.0 } else { -1.0 };
        let out = |along: Point| point(along.y, -along.x) * side;
        let (out_a, out_b) = (out(a), out(b));
        // Twice the square of the cosine of half the turn
        let open = 1.0 + a.dot(b);
        match self.join {
            Join::Round => p.dot(p) <= self.half * self.half,
            Join::Miter(limit) if open * limit * limit >= 2.0 => {
                p.dot(out_a) <= self.half && p.dot(out_b) <= self.half
            }
            _ => open > 1e-12 && p.dot(out_a + out_b) <= self.half * open,
        }
    }

    /// What is added at an end, by where the point is from there
    fn is_on_cap(&self, out: Point, p: Point) -> bool {
        match self.cap {
            Cap::Butt => false,
            Cap::Round => p.dot(p) <= self.half * self.half,
            Cap::Square => {
                let far = p.dot(out);
                far >= 0.0 && far <= self.half && cross(out, p).abs() <= self.half
            }
        }
    }

    fn is_on_ends(&self, line: &Open, p: Point) -> bool {
        match line.directions {
            Some([first, last]) => {
                self.is_on_cap(first * -1.0, p - line.start) || self.is_on_cap(last, p - line.at)
            }
            // A line of no length is a dot
            None => {
                let to = p - line.at;
                let [right, left] = [1.0, -1.0].map(|x| self.is_on_cap(point(x, 0.0), to));
                line.is_drawn && (right || left)
            }
        }
    }

    pub fn is_on(&self, list: &[f64], p: Point) -> bool {
        let mut around = 0;
        let mut line = Open::at(point(0.0, 0.0));
        for (code, numbers) in Commands(list) {
            if code == M {
                around += self.is_on_ends(&line, p) as i32;
                if let [x, y] = numbers {
                    line = Open::at(point(*x, *y));
                }
                continue;
            }
            let curve = cubic_of(line.at, code, numbers);
            let to = match numbers {
                [.., x, y] => point(*x, *y),
                _ => line.start,
            };
            let ends = match &curve {
                Some(curve) => directions(curve),
                None => directions(&[line.at, line.at, to, to]),
            };
            if let Some([first, last]) = ends {
                around += match &curve {
                    Some(curve) => self.around_curve(curve, p),
                    None => self.is_on_line(line.at, first, (to - line.at).len(), p) as i32,
                };
                if let Some([_, end]) = line.directions {
                    around += self.is_on_corner(end, first, p - line.at) as i32;
                }
                let start = line.directions.map_or(first, |[start, _]| start);
                line.directions = Some([start, last]);
            }
            line.at = to;
            line.is_drawn = true;
            if code == Z {
                around += match line.directions {
                    Some([first, last]) => self.is_on_corner(last, first, p - to),
                    None => self.is_on_ends(&line, p),
                } as i32;
                line = Open::at(to);
            }
        }
        around + self.is_on_ends(&line, p) as i32 != 0
    }
}

/// A line that is not closed yet
struct Open {
    start: Point,
    at: Point,
    /// Of its start and its end, once it has a length
    directions: Option<[Point; 2]>,
    is_drawn: bool,
}

impl Open {
    fn at(start: Point) -> Self {
        Open {
            start,
            at: start,
            directions: None,
            is_drawn: false,
        }
    }
}

/// Those in which a curve starts and ends. `None` when it is a point
fn directions(&[a, b, c, d]: &Cubic) -> Option<[Point; 2]> {
    let first_of = |all: [Point; 3]| all.into_iter().find(|one| one.dot(*one) > 0.0);
    let first = first_of([b - a, c - a, d - a])?;
    let last = first_of([d - c, d - b, d - a])?;
    Some([first.unit(), last.unit()])
}
