//! How one form turns into another: both as lines of as many curves, so that every number of the one
//! becomes the number at its place in the other.

use super::lines::{Line, Segment, lines_of, write_numbers};
use crate::geometry::num::hypot;
use crate::sort::sort;
use alloc::vec::Vec;

type Cubic = [f64; 8];
type Spot = [f64; 2];

/// Curves, with the part (0 to 1) of the length of all at which each of them ends
#[derive(Clone)]
struct Way {
    curves: Vec<Cubic>,
    ends: Vec<f64>,
    is_closed: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Morph {
    pub from: Vec<f64>,
    pub to: Vec<f64>,
    /// Of each line how many curves it has, and whether it is closed
    pub lines: Vec<(usize, bool)>,
}

const POINTS: usize = 32;

fn way_of(line: &Line) -> Way {
    let whole = if line.length == 0.0 { 1.0 } else { line.length };
    let mut ends: Vec<f64> = line.ends().map(|end| end / whole).collect();
    if let Some(last) = ends.last_mut() {
        *last = 1.0;
    }
    Way {
        curves: line.segments.iter().map(Segment::cubic).collect(),
        ends,
        is_closed: line.is_closed,
    }
}

impl Way {
    fn inner_ends(&self) -> &[f64] {
        &self.ends[..self.ends.len() - 1]
    }

    fn reversed(&self) -> Way {
        let back =
            |[x0, y0, x1, y1, x2, y2, x3, y3]: &Cubic| [*x3, *y3, *x2, *y2, *x1, *y1, *x0, *y0];
        let ends = self.inner_ends().iter().rev().map(|end| 1.0 - end);
        Way {
            curves: self.curves.iter().rev().map(back).collect(),
            ends: ends.chain([1.0]).collect(),
            is_closed: self.is_closed,
        }
    }

    /// A line without an area as a closed one: there, and back the same way
    fn there_and_back(&self) -> Way {
        let back = self.reversed();
        let ends = self.ends.iter().map(|end| end / 2.0);
        Way {
            curves: [&self.curves[..], &back.curves].concat(),
            ends: ends
                .chain(back.ends.iter().map(|end| (1.0 + end) / 2.0))
                .collect(),
            is_closed: true,
        }
    }

    fn open(&self) -> Way {
        Way {
            is_closed: false,
            ..self.clone()
        }
    }

    /// The curves cut at `places`, which ascend to 1 and have every end of a curve among them
    fn cut(&self, places: &[f64]) -> Vec<Cubic> {
        let mut pieces = Vec::with_capacity(places.len());
        let mut i = 0;
        let mut rest = self.curves[0];
        let mut from = 0.0;
        for place in places {
            let end = self.ends.get(i).copied().unwrap_or(1.0);
            if *place >= end && i < self.curves.len() {
                pieces.push(rest);
                i += 1;
                rest = self.curves.get(i).copied().unwrap_or(rest);
            } else {
                let [before, after] = Segment::new(&rest).split((place - from) / (end - from));
                pieces.push(before.cubic());
                rest = after.cubic();
            }
            from = *place;
        }
        pieces
    }

    /// The closed line with its start at `start`, a part (0 to 1) of its length
    fn started_at(&self, start: f64) -> Way {
        if start == 0.0 {
            return self.clone();
        }
        let mut places = self.ends.clone();
        if !places.contains(&start) {
            places.insert(places.partition_point(|end| *end < start), start);
        }
        let mut curves = self.cut(&places);
        let first = places.partition_point(|place| *place < start) + 1;
        curves.rotate_left(first);
        let ends = places[first..].iter().map(|place| place - start);
        let ends = ends.chain(places[..first - 1].iter().map(|place| place + 1.0 - start));
        Way {
            ends: ends.chain([1.0]).collect(),
            curves,
            is_closed: true,
        }
    }

    /// Points at an even pace along the line
    fn points(&self) -> [Spot; POINTS] {
        let mut i = 0;
        let steps = if self.is_closed { POINTS } else { POINTS - 1 };
        core::array::from_fn(|k| {
            let place = k as f64 / steps as f64;
            while i < self.ends.len() - 1 && self.ends[i] < place {
                i += 1;
            }
            let from = if i == 0 { 0.0 } else { self.ends[i - 1] };
            let size = self.ends[i] - from;
            let share = (place - from) / if size == 0.0 { 1.0 } else { size };
            Segment::new(&self.curves[i]).at(share)
        })
    }
}

/// The middle, and the length from corner to corner
struct Around {
    x: f64,
    y: f64,
    size: f64,
}

impl Around {
    fn points<'a>(points: impl IntoIterator<Item = &'a Spot>) -> Self {
        let mut low = [f64::INFINITY; 2];
        let mut high = [f64::NEG_INFINITY; 2];
        for point in points {
            for axis in 0..2 {
                low[axis] = low[axis].min(point[axis]);
                high[axis] = high[axis].max(point[axis]);
            }
        }
        let [width, height] = [high[0] - low[0], high[1] - low[1]];
        let size = hypot(width, height);
        Around {
            x: low[0] + width / 2.0,
            y: low[1] + height / 2.0,
            size: if size == 0.0 { 1.0 } else { size },
        }
    }

    /// As if the box had its middle at 0, 0 and a size of 1
    fn inside(&self, [x, y]: Spot) -> Spot {
        [(x - self.x) / self.size, (y - self.y) / self.size]
    }
}

fn area_of(points: &[Spot]) -> f64 {
    let next = points.iter().cycle().skip(1);
    let parts = points.iter().zip(next);
    parts
        .map(|([x, y], [next_x, next_y])| (x * next_y - next_x * y) / 2.0)
        .sum()
}

/// The start and the direction of `to` with which its points have the shortest way from those of
/// `from`
fn turned_towards(from: &Way, to: &Way) -> Way {
    const EVEN_STARTS: usize = 16;
    let goal = from.points();
    let goal_box = Around::points(&goal);
    let goal = goal.map(|point| goal_box.inside(point));
    let own_box = Around::points(&to.points());
    let mut best = to.clone();
    let mut shortest = f64::INFINITY;
    let mut consider = |way: Way| {
        let square = |(point, [goal_x, goal_y]): (&Spot, &Spot)| {
            let [x, y] = own_box.inside(*point);
            (x - goal_x) * (x - goal_x) + (y - goal_y) * (y - goal_y)
        };
        let length: f64 = way.points().iter().zip(&goal).map(square).sum();
        if length < shortest - 1e-9 {
            (best, shortest) = (way, length);
        }
    };
    if !from.is_closed {
        consider(to.clone());
        consider(to.reversed());
        return best;
    }
    let even = (0..EVEN_STARTS).map(|i| i as f64 / EVEN_STARTS as f64);
    consider(to.clone());
    for start in to.inner_ends().iter().copied().chain(even.skip(1)) {
        consider(to.started_at(start));
    }
    best
}

/// Both lines cut into as many curves, so that the corners of each are ends of curves in both
fn cut_alike(from: &Way, to: &Way) -> [Vec<Cubic>; 2] {
    const SAME_WITHIN: f64 = 1e-3;
    const LEAST_STEP: f64 = 1e-9;
    let mut places: [Vec<f64>; 2] = [Vec::new(), Vec::new()];
    let [a, b] = [from, to].map(Way::inner_ends);
    let (mut i, mut j) = (0, 0);
    while i < a.len() || j < b.len() {
        let x = a.get(i).copied().unwrap_or(2.0);
        let y = b.get(j).copied().unwrap_or(2.0);
        let is_same = (x - y).abs() < SAME_WITHIN;
        let both = if is_same { [x, y] } else { [x.min(y); 2] };
        i += (is_same || x < y) as usize;
        j += (is_same || y <= x) as usize;
        for (places, at) in places.iter_mut().zip(both) {
            let least = places.last().copied().unwrap_or(0.0) + LEAST_STEP;
            places.push(at.max(least));
        }
    }
    let [mut in_from, mut in_to] = places;
    in_from.push(1.0);
    in_to.push(1.0);
    [from.cut(&in_from), to.cut(&in_to)]
}

struct Pair {
    curves: [Vec<Cubic>; 2],
    is_closed: bool,
}

fn pair_of(from: &Way, to: &Way, is_filled: bool) -> Pair {
    let as_closed = |way: &Way| {
        if way.is_closed {
            way.clone()
        } else {
            way.there_and_back()
        }
    };
    let [a, b] = match (from.is_closed == to.is_closed, is_filled) {
        (true, _) => [from, to].map(Way::clone),
        (false, true) => [from, to].map(Way::open),
        (false, false) => [from, to].map(as_closed),
    };
    Pair {
        curves: cut_alike(&a, &turned_towards(&a, &b)),
        is_closed: a.is_closed,
    }
}

/// The line, which has no other to go to, and the one point in its middle that it shrinks to
fn to_its_middle(way: &Way) -> [Vec<Cubic>; 2] {
    let Around { x, y, .. } = Around::points(&way.points());
    let middle = [x, y, x, y, x, y, x, y];
    [way.curves.clone(), alloc::vec![middle; way.curves.len()]]
}

/// The lines of both that go together: the closest ones in place and size first
fn matched(from: &[Way], to: &[Way]) -> Vec<(usize, usize)> {
    let in_whole = |ways: &[Way]| -> Vec<Around> {
        let points: Vec<_> = ways.iter().map(Way::points).collect();
        let whole = Around::points(points.iter().flatten());
        let inside = |points| {
            let around = Around::points(points);
            let [x, y] = whole.inside([around.x, around.y]);
            let size = around.size / whole.size;
            Around { x, y, size }
        };
        points.iter().map(inside).collect()
    };
    let [a, b] = [from, to].map(in_whole);
    let mut distances = Vec::new();
    for (i, one) in a.iter().enumerate() {
        for (j, other) in b.iter().enumerate() {
            let far = hypot(one.x - other.x, one.y - other.y)
                + (one.size - other.size).abs()
                + (from[i].is_closed != to[j].is_closed) as u32 as f64;
            distances.push((far, i, j));
        }
    }
    sort(&mut distances, |one, other| one.0.total_cmp(&other.0));
    let mut pairs: Vec<(usize, usize)> = Vec::new();
    for (_, i, j) in distances {
        if !pairs.iter().any(|pair| pair.0 == i || pair.1 == j) {
            pairs.push((i, j));
        }
    }
    pairs
}

/// Which way around the largest closed line goes: 1, -1, or 0 without one
fn direction_of(ways: &[Way]) -> f64 {
    let mut most = 0.0_f64;
    for way in ways.iter().filter(|way| way.is_closed) {
        let area = area_of(&way.points());
        if area.abs() > most.abs() {
            most = area;
        }
    }
    if most == 0.0 { 0.0 } else { most.signum() }
}

/// `None` when one of the two has no line. `is_filled`: a line that is not closed has an area too
pub fn morph_between(from: &[u8], to: &[u8], is_filled: bool) -> Option<Morph> {
    let ways = |d: &[u8]| -> Vec<Way> { lines_of(d).iter().map(way_of).collect() };
    let (a, mut b) = (ways(from), ways(to));
    if a.is_empty() || b.is_empty() {
        return None;
    }
    // All of them or none: a hole is one only while it goes the other way around
    if direction_of(&a) * direction_of(&b) < 0.0 {
        b = b.iter().map(Way::reversed).collect();
    }
    let matches = matched(&a, &b);
    let mut pairs = Vec::new();
    for (i, way) in a.iter().enumerate() {
        pairs.push(match matches.iter().find(|pair| pair.0 == i) {
            Some((_, j)) => pair_of(way, &b[*j], is_filled),
            None => Pair {
                curves: to_its_middle(way),
                is_closed: way.is_closed,
            },
        });
    }
    for (j, way) in b.iter().enumerate() {
        if !matches.iter().any(|pair| pair.1 == j) {
            let [curves, middle] = to_its_middle(way);
            pairs.push(Pair {
                curves: [middle, curves],
                is_closed: way.is_closed,
            });
        }
    }
    let numbers_of = |side: usize| {
        let mut numbers = Vec::new();
        for pair in &pairs {
            for (i, curve) in pair.curves[side].iter().enumerate() {
                numbers.extend_from_slice(if i == 0 { curve } else { &curve[2..] });
            }
        }
        numbers
    };
    Some(Morph {
        from: numbers_of(0),
        to: numbers_of(1),
        lines: pairs
            .iter()
            .map(|pair| (pair.curves[0].len(), pair.is_closed))
            .collect(),
    })
}

impl Morph {
    /// The path data when it has come this far (0 to 1) to the other form
    pub fn at(&self, share: f64) -> Vec<u8> {
        let mut out = Vec::new();
        let between = self.from.iter().zip(&self.to);
        let numbers: Vec<f64> = between
            .map(|(from, to)| from + (to - from) * share)
            .collect();
        write_form(&mut out, &numbers, &self.lines);
        out
    }
}

pub fn write_form(out: &mut Vec<u8>, numbers: &[f64], lines: &[(usize, bool)]) {
    let mut rest = numbers;
    let mut next = |out: &mut Vec<u8>, letter, count| {
        let (now, after) = rest.split_at(count);
        rest = after;
        out.push(letter);
        write_numbers(out, now);
    };
    for (curves, is_closed) in lines {
        next(out, b'M', 2);
        (0..*curves).for_each(|_| next(out, b'C', 6));
        if *is_closed {
            out.push(b'Z');
        }
    }
}
