//! A line with a round hole in it: what the eraser leaves.

use super::outline::halves_at;
use crate::geometry::fit::{Cubic, Point, point};
use crate::geometry::num::{hypot, round2, sqrt};
use crate::geometry::path::{C, Commands, L, M, Q, Z};
use alloc::vec::Vec;
use core::f64::consts::PI;
use core::mem::take;

/// The most that one of the curves in the place of an arc turns
pub const TURN: f64 = PI / 4.0;

#[derive(Clone, Copy)]
pub enum Piece {
    Line([Point; 2]),
    Curve(Cubic),
}

impl Piece {
    pub fn points(&self) -> &[Point] {
        match self {
            Piece::Line(points) => points,
            Piece::Curve(points) => points,
        }
    }

    pub fn start(&self) -> Point {
        self.points()[0]
    }

    pub fn end(&self) -> Point {
        self.points()[self.points().len() - 1]
    }

    fn split(&self, t: f64) -> [Piece; 2] {
        match self {
            Piece::Line(line) => halves_at(*line, t).map(Piece::Line),
            Piece::Curve(curve) => halves_at(*curve, t).map(Piece::Curve),
        }
    }

    fn part(&self, from: f64, to: f64) -> Piece {
        let mut part = *self;
        if from > 0.0 {
            [_, part] = part.split(from);
        }
        if to < 1.0 {
            [part, _] = part.split((to - from) / (1.0 - from));
        }
        part
    }

    /// Adds the ranges, from 0 to 1, that are in the circle
    fn inside(&self, middle: Point, radius: f64, ranges: &mut Vec<[f64; 2]>) {
        match self {
            Piece::Line([start, end]) => {
                let (d, f) = (*end - *start, *start - middle);
                let (a, b) = (d.dot(d), f.dot(d));
                // No number when the line passes beside the circle
                let root = sqrt(b * b - a * (f.dot(f) - radius * radius));
                let (from, to) = ((-b - root) / a, (-b + root) / a);
                if from < 1.0 && to > 0.0 {
                    ranges.push([from.max(0.0), to.min(1.0)]);
                }
            }
            Piece::Curve(curve) => curve_inside(curve, middle, radius, ranges),
        }
    }
}

fn curve_inside(curve: &Cubic, middle: Point, radius: f64, ranges: &mut Vec<[f64; 2]>) {
    const SAMPLES: u32 = 16;
    const STEP: f64 = 0.001;
    let is_near = |t: f64| (halves_at(*curve, t)[0][3] - middle).len() <= radius;
    let mut was = is_near(0.0);
    let mut from = 0.0;
    for i in 1..=SAMPLES {
        let [mut low, mut high] = [i - 1, i].map(|i| i as f64 / SAMPLES as f64);
        let is = is_near(high);
        if is == was {
            continue;
        }
        while high - low > STEP {
            let between = (low + high) / 2.0;
            if is_near(between) == was {
                low = between;
            } else {
                high = between;
            }
        }
        if is {
            from = low;
        } else {
            ranges.push([from, high]);
        }
        was = is;
    }
    if was {
        ranges.push([from, 1.0]);
    }
}

/// Pieces that go on from each other. There is at least one
#[derive(Clone)]
pub struct Chain {
    pub pieces: Vec<Piece>,
    /// The box around their points, by its corners
    low: Point,
    high: Point,
}

impl Chain {
    fn new(pieces: Vec<Piece>) -> Self {
        let (mut low, mut high) = (
            point(f64::INFINITY, f64::INFINITY),
            point(f64::NEG_INFINITY, f64::NEG_INFINITY),
        );
        for at in pieces.iter().flat_map(Piece::points) {
            low = point(low.x.min(at.x), low.y.min(at.y));
            high = point(high.x.max(at.x), high.y.max(at.y));
        }
        Chain { pieces, low, high }
    }

    pub fn start(&self) -> Point {
        self.pieces[0].start()
    }

    /// Whether it ends where it starts, as it is written
    pub fn is_closed(&self) -> bool {
        let rounded = |at: Point| point(round2(at.x), round2(at.y));
        let end = self.pieces.last().map(Piece::end);
        end.map(rounded) == Some(rounded(self.start()))
    }

    /// Adds what is left without the circle to `left`. Whether the circle touches it
    pub fn cut(&self, middle: Point, radius: f64, left: &mut Vec<Chain>) -> bool {
        let is_near = middle.x + radius >= self.low.x
            && middle.x - radius <= self.high.x
            && middle.y + radius >= self.low.y
            && middle.y - radius <= self.high.y;
        let mut parts: Vec<Vec<Piece>> = Vec::new();
        let mut run = Vec::new();
        let mut ranges = Vec::new();
        let (mut is_start_kept, mut is_touched) = (true, false);
        for (i, piece) in self.pieces.iter().enumerate() {
            ranges.clear();
            if is_near {
                piece.inside(middle, radius, &mut ranges);
            }
            let mut from = 0.0;
            for &[low, high] in &ranges {
                is_touched = true;
                if i == 0 && low <= 0.0 {
                    is_start_kept = false;
                }
                if low > from {
                    run.push(piece.part(from, low));
                }
                if !run.is_empty() {
                    parts.push(take(&mut run));
                }
                from = high;
            }
            if from < 1.0 {
                run.push(piece.part(from, 1.0));
            }
        }
        if !is_touched {
            left.push(self.clone());
            return false;
        }
        if !run.is_empty() {
            match parts.first_mut() {
                // The end goes on into the start
                Some(first) if is_start_kept && self.is_closed() => {
                    run.append(first);
                    *first = run;
                }
                _ => parts.push(run),
            }
        }
        left.extend(parts.into_iter().map(Chain::new));
        true
    }
}

/// The lines of path data without arcs
pub fn chains(list: &[f64]) -> Vec<Chain> {
    let mut all = Vec::new();
    let mut pieces = Vec::new();
    let (mut at, mut start) = (point(0.0, 0.0), point(0.0, 0.0));
    for (code, n) in Commands(list) {
        let to = match n {
            [.., x, y] => point(*x, *y),
            _ => start,
        };
        match code {
            L => pieces.push(Piece::Line([at, to])),
            Z if at != start => pieces.push(Piece::Line([at, start])),
            C => pieces.push(Piece::Curve([at, point(n[0], n[1]), point(n[2], n[3]), to])),
            Q => {
                let third = |from: f64, to: f64| from + (to - from) * 2.0 / 3.0;
                let near = |end: Point| point(third(end.x, n[0]), third(end.y, n[1]));
                pieces.push(Piece::Curve([at, near(at), near(to), to]));
            }
            _ => {}
        }
        if (code == M || code == Z) && !pieces.is_empty() {
            all.push(Chain::new(take(&mut pieces)));
        }
        if code == M {
            start = to;
        }
        at = to;
    }
    if !pieces.is_empty() {
        all.push(Chain::new(pieces));
    }
    all
}

/// A line through points that are rounded, none of them twice in a row
#[derive(Default)]
pub struct Rounded(pub Vec<f64>);

impl Rounded {
    pub fn add(&mut self, at: Point) {
        let (x, y) = (round2(at.x), round2(at.y));
        if !self.0.ends_with(&[x, y]) {
            self.0.extend([x, y]);
        }
    }
}

/// A line of the pen as straight pieces that are about one unit long
pub fn chain_of_trace(list: &[f64]) -> Option<Chain> {
    let mut line = Rounded::default();
    for (code, n) in Commands(list) {
        let &[.., x, y] = n else { continue };
        let &[.., from_x, from_y] = &line.0[..] else {
            line.add(point(x, y));
            continue;
        };
        if code != C {
            line.add(point(x, y));
            continue;
        }
        let count = crate::geometry::num::ceil(hypot(x - from_x, y - from_y));
        for i in 1..=count as u32 {
            let t = i as f64 / count;
            let u = 1.0 - t;
            let at = |p0: f64, p1: f64, p2: f64, p3: f64| {
                u * u * u * p0 + 3.0 * u * t * (u * p1 + t * p2) + t * t * t * p3
            };
            line.add(point(at(from_x, n[0], n[2], x), at(from_y, n[1], n[3], y)));
        }
    }
    let points = line.0.as_chunks::<2>().0;
    let pieces = points.windows(2).map(|two| {
        let [a, b] = [two[0], two[1]].map(|[x, y]| point(x, y));
        Piece::Line([a, b])
    });
    let pieces: Vec<Piece> = pieces.collect();
    (!pieces.is_empty()).then(|| Chain::new(pieces))
}
