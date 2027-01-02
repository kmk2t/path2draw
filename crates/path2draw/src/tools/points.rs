//! The points of a path that can be dragged, added and removed. A box, a rounded box and an ellipse
//! have handles of their own, which keep them what they are.

use crate::geometry::fit::{Cubic, Point, join, point};
use crate::geometry::num::{PI, cos, hypot, sin};
use crate::geometry::path::{self, A, C, Commands, L, M, Path, Z};
use crate::scene::reach::matrix_of;
use crate::scene::value::{Object, Text, key};
use crate::tools::outline::halves_at;
use alloc::string::String;
use alloc::vec::Vec;

/// A command with its code and its numbers
type Command = (u32, Vec<f64>);

/// A line or a curve between two points
pub struct Segment {
    command: usize,
    /// The handles at its ends
    pub from: usize,
    pub to: usize,
    pub cubic: Cubic,
    pub is_curved: bool,
}

/// From the left top to the right bottom
type Sides = [f64; 4];

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Rect,
    Rounded,
    Ellipse,
}

enum Form {
    Box {
        kind: Kind,
        sides: Sides,
        radius: f64,
        /// For each handle the side that it moves of both directions: -1, 0 or 1
        moves: Vec<[i8; 2]>,
    },
    Curve {
        commands: Vec<Command>,
        segments: Vec<Segment>,
        /// For each handle the `M` that it is of
        starts: Vec<Option<usize>>,
    },
}

/// In the coordinates of the path
pub struct Handles {
    pub spots: Vec<Point>,
    /// From here on they are in the middle of the sides of a box
    pub edge_from: Option<usize>,
    /// The one that makes the corners of a box round
    pub radius_at: Option<usize>,
    form: Form,
}

fn is_near(a: f64, b: f64, within: f64) -> bool {
    (a - b).abs() < within
}

fn last_of(numbers: &[f64]) -> Option<Point> {
    match numbers {
        [.., x, y] => Some(point(*x, *y)),
        _ => None,
    }
}

fn distance(a: Point, b: Point) -> f64 {
    hypot(a.x - b.x, a.y - b.y)
}

fn box_around(ends: &[Point]) -> Sides {
    let first = [
        f64::INFINITY,
        f64::INFINITY,
        f64::NEG_INFINITY,
        f64::NEG_INFINITY,
    ];
    ends.iter().fold(first, |[x0, y0, x1, y1], end| {
        [x0.min(end.x), y0.min(end.y), x1.max(end.x), y1.max(end.y)]
    })
}

/// A box of four lines
fn rect_of(ends: &[Point]) -> Option<Sides> {
    const WITHIN: f64 = 1e-3;
    let &[a, b, c, d] = ends else {
        return None;
    };
    let is_level = |a: Point, b: Point| is_near(a.y, b.y, WITHIN);
    let is_upright = |a: Point, b: Point| is_near(a.x, b.x, WITHIN);
    let sides_alternate = is_level(a, b) && is_upright(b, c) && is_level(c, d) && is_upright(d, a)
        || is_upright(a, b) && is_level(b, c) && is_upright(c, d) && is_level(d, a);
    let sides = box_around(&[a, c]);
    let [x0, y0, x1, y1] = sides;
    (sides_alternate && x1 - x0 > WITHIN && y1 - y0 > WITHIN).then_some(sides)
}

/// An ellipse of two arcs, or a box with an arc at each corner, and its radius
fn box_of_arcs(commands: &[Command], ends: &[Point], is_ellipse: bool) -> Option<(Sides, f64)> {
    const WITHIN: f64 = 0.02;
    let near = |a, b| is_near(a, b, WITHIN);
    let arcs = || commands.iter().filter(|(code, _)| *code == A);
    let (_, first) = arcs().next()?;
    let (rx, ry) = (first[0], first[1]);
    let are_alike = arcs()
        .all(|(_, n)| near(n[0], rx) && near(n[1], ry) && near(n[2], 0.0) && n[4] == first[4]);
    let (start, last) = (*ends.first()?, *ends.last()?);
    let is_closed = near(last.x, start.x) && near(last.y, start.y);
    let [x0, y0, x1, y1] = box_around(ends);
    let fits = if is_ellipse {
        near(ends[1].y, start.y) && near(x1 - x0, 2.0 * rx)
    } else {
        let are_sides = ends.windows(2).enumerate().all(|(i, pair)| {
            let across = (pair[1].x - pair[0].x).abs();
            let down = (pair[1].y - pair[0].y).abs();
            if i % 2 == 1 {
                near(across, rx) && near(down, rx)
            } else {
                near(across, 0.0) || near(down, 0.0)
            }
        });
        near(rx, ry) && are_sides && 2.0 * rx <= (x1 - x0).min(y1 - y0) + WITHIN
    };
    if !are_alike || !is_closed || !fits || rx < WITHIN || ry < WITHIN {
        return None;
    }
    Some(if is_ellipse {
        ([x0, start.y - ry, x1, start.y + ry], 0.0)
    } else {
        ([x0, y0, x1, y1], rx)
    })
}

const SMALLEST_RADIUS: f64 = 1.0;
const CORNERS: [[i8; 2]; 4] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const EDGES: [[i8; 2]; 4] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

fn box_handles(
    kind: Kind,
    sides: Sides,
    radius: f64,
    matrix: &[f64; 6],
    units_per_css_px: f64,
) -> Handles {
    const EDGE_HANDLE_NEEDS_CSS_PX: f64 = 44.0;
    const RADIUS_HANDLE_AT_LEAST_CSS_PX: f64 = 16.0;
    let [a, b, c, d, ..] = *matrix;
    let [x0, y0, x1, y1] = sides;
    let (scale_x, scale_y) = (hypot(a, b), hypot(c, d));
    let is_long =
        |scale: f64, length: f64| scale * length / units_per_css_px >= EDGE_HANDLE_NEEDS_CSS_PX;
    let (is_wide, is_tall) = (is_long(scale_x, x1 - x0), is_long(scale_y, y1 - y0));
    let edges = EDGES
        .iter()
        .filter(|[x, _]| if *x != 0 { is_tall } else { is_wide });
    let moves: Vec<[i8; 2]> = CORNERS.iter().chain(edges).copied().collect();
    let place = |low: f64, high: f64, side: i8| match side {
        -1 => low,
        1 => high,
        _ => (low + high) / 2.0,
    };
    let spot = |[x, y]: &[i8; 2]| point(place(x0, x1, *x), place(y0, y1, *y));
    let mut spots: Vec<Point> = moves.iter().map(spot).collect();
    let is_rounded = kind == Kind::Rounded && is_wide && is_tall;
    if is_rounded {
        let from = |low: f64, high: f64, scale: f64| {
            let least = RADIUS_HANDLE_AT_LEAST_CSS_PX * units_per_css_px / scale;
            low + ((high - low) / 2.0).min(radius.max(least))
        };
        spots.push(point(from(x0, x1, scale_x), from(y0, y1, scale_y)));
    }
    Handles {
        spots,
        edge_from: Some(CORNERS.len()),
        radius_at: is_rounded.then_some(moves.len()),
        form: Form::Box {
            kind,
            sides,
            radius,
            moves,
        },
    }
}

/// The two ends of a side after one of them, or none, was moved. It can turn over
fn moved_side(low: f64, high: f64, side: i8, by: f64) -> [f64; 2] {
    const SMALLEST: f64 = 2.0;
    let (stays, from) = match side {
        -1 => (high, low + by - high),
        1 => (low, high + by - low),
        _ => return [low, high],
    };
    let is_negative = if from == 0.0 { side < 0 } else { from < 0.0 };
    let length = from.abs().max(SMALLEST);
    let to = stays + if is_negative { -length } else { length };
    [stays.min(to), stays.max(to)]
}

fn lines(numbers: &[f64]) -> Path {
    let mut path = Path::default();
    for (i, end) in numbers.as_chunks::<2>().0.iter().enumerate() {
        path.push(if i == 0 { M } else { L }, end);
    }
    path
}

/// The points of path data that only goes from point to point, or none
pub fn points_of(d: &Text) -> Vec<f64> {
    let list = path::parse(d.bytes()).0.list;
    if Commands(&list).any(|(code, _)| code != M && code != L) {
        return Vec::new();
    }
    Commands(&list).flat_map(|(_, end)| end).copied().collect()
}

/// As `lines_data`, as short as the path data of the pen
pub fn short_lines_data(numbers: &[f64]) -> String {
    path::serialize_relative(&lines(numbers).list)
}

/// From point to point, `[x, y, x, y, …]`
pub fn lines_data(numbers: &[f64], is_closed: bool) -> String {
    let mut path = lines(numbers);
    if is_closed {
        path.push(Z, &[]);
    }
    path::serialize(&path.list, 3)
}

fn rect_data([x0, y0, x1, y1]: Sides) -> String {
    lines_data(&[x0, y0, x1, y0, x1, y1, x0, y1], true)
}

pub fn ellipse_data([x0, y0, x1, y1]: Sides) -> String {
    let (x, y) = ((x0 + x1) / 2.0, (y0 + y1) / 2.0);
    let (rx, ry) = ((x1 - x0).abs() / 2.0, (y1 - y0).abs() / 2.0);
    let mut path = Path::default();
    path.push(M, &[x + rx, y]);
    if rx == 0.0 || ry == 0.0 {
        // All the way round and back: what is left of the last angle is not 0
        let end = y + ry * sin(2.0 * PI);
        if end != y {
            path.push(L, &[x + rx, end]);
        }
    } else {
        for end in [PI, 2.0 * PI] {
            let to = [x + rx * cos(end), y + ry * sin(end)];
            path.push(A, &[rx, ry, 0.0, 0.0, 1.0, to[0], to[1]]);
        }
    }
    path.push(Z, &[]);
    path::serialize(&path.list, 3)
}

/// Between two opposite corners, in the order in which they are given
pub fn round_rect_data([x0, y0, x1, y1]: Sides, radius: f64) -> String {
    let (w, h) = (x1 - x0, y1 - y0);
    let mut r = radius;
    if r > 0.0 {
        r *= (w.abs() / (2.0 * r)).min(h.abs() / (2.0 * r)).min(1.0);
    }
    let (sx, sy) = (if w < 0.0 { -r } else { r }, if h < 0.0 { -r } else { r });
    let sweep = ((w < 0.0) == (h < 0.0)) as u8 as f64;
    let mut path = Path::default();
    path.push(M, &[x0 + sx, y0]);
    let mut side = |line: [f64; 2], corner: [f64; 2]| {
        path.push(L, &line);
        if r != 0.0 {
            path.push(A, &[r, r, 0.0, 0.0, sweep, corner[0], corner[1]]);
        }
    };
    side([x1 - sx, y0], [x1, y0 + sy]);
    side([x1, y1 - sy], [x1 - sx, y1]);
    side([x0 + sx, y1], [x0, y1 - sy]);
    if r != 0.0 {
        side([x0, y0 + sy], [x0 + sx, y0]);
    }
    path.push(Z, &[]);
    path::serialize(&path.list, 3)
}

fn quad_to_cubic(start: Point, control: Point, end: Point) -> Cubic {
    let third = |from: Point| {
        let by = |from: f64, to: f64| from + (to - from) * 2.0 / 3.0;
        point(by(from.x, control.x), by(from.y, control.y))
    };
    [start, third(start), third(end), end]
}

fn middle(a: Point, b: Point) -> Point {
    point((a.x + b.x) / 2.0, (a.y + b.y) / 2.0)
}

fn numbers_of(points: &[Point]) -> Vec<f64> {
    points.iter().flat_map(|p| [p.x, p.y]).collect()
}

fn curve_handles(commands: Vec<Command>) -> Handles {
    const WITHIN: f64 = 1e-3;
    let mut spots: Vec<Point> = Vec::new();
    let mut starts: Vec<Option<usize>> = Vec::new();
    let mut segments = Vec::new();
    let (mut at, mut start) = (point(0.0, 0.0), point(0.0, 0.0));
    let (mut here, mut first) = (0, 0);
    for (i, (code, n)) in commands.iter().enumerate() {
        let from = here;
        let Some(end) = last_of(n) else {
            if distance(at, start) >= WITHIN {
                segments.push(Segment {
                    command: i,
                    from,
                    to: first,
                    cubic: quad_to_cubic(at, middle(at, start), start),
                    is_curved: false,
                });
            }
            (at, here) = (start, first);
            continue;
        };
        let is_closing = *code != M
            && commands.get(i + 1).is_some_and(|(next, _)| *next == Z)
            && distance(end, start) < WITHIN;
        if *code == M {
            (start, first) = (end, spots.len());
        }
        here = if is_closing { first } else { spots.len() };
        if !is_closing {
            spots.push(end);
            starts.push((*code == M).then_some(i));
        }
        if *code != M {
            segments.push(Segment {
                command: i,
                from,
                to: here,
                cubic: match n[..] {
                    [ax, ay, bx, by, _, _] => [at, point(ax, ay), point(bx, by), end],
                    [x, y, _, _] => quad_to_cubic(at, point(x, y), end),
                    _ => quad_to_cubic(at, middle(at, end), end),
                },
                is_curved: *code != L,
            });
        }
        at = end;
    }
    Handles {
        spots,
        edge_from: None,
        radius_at: None,
        form: Form::Curve {
            commands,
            segments,
            starts,
        },
    }
}

fn relative(commands: &[Command]) -> String {
    let mut list = Vec::new();
    for (code, numbers) in commands {
        list.push(*code as f64);
        list.extend_from_slice(numbers);
    }
    path::serialize_relative(&list)
}

/// The commands with other numbers: two for the end, or six, which make it a curve
fn with_changes(commands: &[Command], changes: Vec<(usize, Vec<f64>)>) -> String {
    let mut next = Vec::with_capacity(commands.len() + 1);
    for (i, command) in commands.iter().enumerate() {
        match changes.iter().find(|(changed, _)| *changed == i) {
            None => next.push(command.clone()),
            Some((_, numbers)) => {
                let code = if numbers.len() < 3 { command.0 } else { C };
                next.push((code, numbers.clone()));
                if command.0 == Z {
                    next.push((Z, Vec::new()));
                }
            }
        }
    }
    relative(&next)
}

impl Handles {
    /// `None` when the path has nothing to drag: it is collapsed, a text, an image, or has arcs that
    /// are no box
    pub fn of(shape: &Object, units_per_css_px: f64) -> Option<Self> {
        let has = |key| !shape.get(&key).is_undefined();
        let matrix = matrix_of(shape);
        let [a, b, c, d, ..] = *matrix;
        let size = a * d - b * c;
        if !size.is_finite() || size.abs() < 1e-12 || has(key::TEXT) || has(key::IMAGE) {
            return None;
        }
        let list = path::parse(shape.get(&key::D).text()?.bytes()).0.list;
        let commands: Vec<Command> = Commands(&list)
            .map(|(code, numbers)| (code, numbers.to_vec()))
            .collect();
        let codes: Vec<u32> = commands.iter().map(|(code, _)| *code).collect();
        let ends: Vec<Point> = commands.iter().filter_map(|(_, n)| last_of(n)).collect();
        let found = match codes[..] {
            [M, L, L, L, Z] => rect_of(&ends).map(|sides| (Kind::Rect, sides, 0.0)),
            [M, A, A, Z] => box_of_arcs(&commands, &ends, true)
                .map(|(sides, radius)| (Kind::Ellipse, sides, radius)),
            [M, L, A, L, A, L, A, L, A, Z] => box_of_arcs(&commands, &ends, false)
                .map(|(sides, radius)| (Kind::Rounded, sides, radius)),
            _ => None,
        };
        if let Some((kind, sides, radius)) = found {
            return Some(box_handles(kind, sides, radius, matrix, units_per_css_px));
        }
        (!codes.contains(&A)).then(|| curve_handles(commands))
    }

    /// Those of a box are none
    pub fn segments(&self) -> &[Segment] {
        match &self.form {
            Form::Curve { segments, .. } => segments,
            Form::Box { .. } => &[],
        }
    }

    /// Whether points can be added and removed, and then whether the path is closed
    pub fn single_line(&self) -> Option<bool> {
        let Form::Curve {
            commands, starts, ..
        } = &self.form
        else {
            return None;
        };
        let is_single = starts.iter().flatten().count() == 1;
        is_single.then(|| commands.last().is_some_and(|(code, _)| *code == Z))
    }

    /// The path data after a handle was dragged
    pub fn moved(&self, handle: usize, by: Point) -> Option<String> {
        match &self.form {
            Form::Box {
                kind,
                sides,
                radius,
                moves,
            } => {
                let [x0, y0, x1, y1] = *sides;
                if handle == moves.len() {
                    let largest = (x1 - x0).min(y1 - y0) / 2.0;
                    let radius = (radius + (by.x + by.y) / 2.0).max(SMALLEST_RADIUS);
                    return Some(round_rect_data(*sides, radius.min(largest)));
                }
                let [x, y] = *moves.get(handle)?;
                let [x0, x1] = moved_side(x0, x1, x, by.x);
                let [y0, y1] = moved_side(y0, y1, y, by.y);
                let sides = [x0, y0, x1, y1];
                Some(match kind {
                    Kind::Rect => rect_data(sides),
                    Kind::Ellipse => ellipse_data(sides),
                    Kind::Rounded => round_rect_data(sides, *radius),
                })
            }
            Form::Curve {
                commands,
                segments,
                starts,
            } => {
                let mut changes = Vec::new();
                if let Some(start) = *starts.get(handle)? {
                    let end = last_of(&commands[start].1)? + by;
                    changes.push((start, numbers_of(&[end])));
                }
                for segment in segments {
                    let Segment { from, to, .. } = *segment;
                    if (from != handle && to != handle) || commands[segment.command].0 == Z {
                        continue;
                    }
                    let [_, a, b, end] = segment.cubic;
                    let a = if from == handle { a + by } else { a };
                    let [b, end] = if to == handle {
                        [b + by, end + by]
                    } else {
                        [b, end]
                    };
                    let numbers = if segment.is_curved {
                        numbers_of(&[a, b, end])
                    } else {
                        numbers_of(&[end])
                    };
                    changes.push((segment.command, numbers));
                }
                Some(with_changes(commands, changes))
            }
        }
    }

    /// The path data after the two control points of a segment were moved. The segment beside it
    /// turns with it where both met smoothly
    pub fn with_controls(&self, segment: usize, moves: [Point; 2]) -> Option<String> {
        let Form::Curve {
            commands, segments, ..
        } = &self.form
        else {
            return None;
        };
        let own = segments.get(segment)?;
        let cos_of_a_smooth_node = cos(10.0 * PI / 180.0);
        let [start, a, b, end] = own.cubic;
        let moved = [a + moves[0], b + moves[1]];
        let mut changes = Vec::from([(own.command, numbers_of(&[moved[0], moved[1], end]))]);
        for (which, by) in moves.iter().enumerate() {
            if by.x == 0.0 && by.y == 0.0 {
                continue;
            }
            let (node, at) = [(own.from, start), (own.to, end)][which];
            let is_beside = |(i, other): &(usize, &Segment)| {
                let has_node = other.from == node || other.to == node;
                *i != segment && other.is_curved && other.from != other.to && has_node
            };
            let Some((_, next)) = segments.iter().enumerate().find(is_beside) else {
                continue;
            };
            let turned = if next.to == node { 2 } else { 1 };
            let (before, now, far) = (own.cubic[which + 1], moved[which], next.cubic[turned]);
            let along = (before - at).len() * (at - far).len();
            let is_smooth = (before - at).dot(at - far) / along >= cos_of_a_smooth_node;
            let reach = (far - at).len() / (now - at).len();
            if !is_smooth || !reach.is_finite() {
                continue;
            }
            let known = changes.iter().position(|(i, _)| *i == next.command);
            let known = known.unwrap_or_else(|| {
                changes.push((next.command, numbers_of(&next.cubic[1..])));
                changes.len() - 1
            });
            let to = at - (now - at) * reach;
            let place = turned * 2 - 2;
            changes[known].1[place..place + 2].copy_from_slice(&[to.x, to.y]);
        }
        Some(with_changes(commands, changes))
    }

    /// The path data after the point at `t` of a segment was dragged
    pub fn bent(&self, segment: usize, t: f64, by: Point) -> Option<String> {
        let t = t.clamp(1.0 / 6.0, 5.0 / 6.0);
        let u = 1.0 - t;
        let k = 1.0 / (3.0 * t * u * (u * u + t * t));
        let share = |part: f64| point(by.x * part * k, by.y * part * k);
        self.with_controls(segment, [share(u), share(t)])
    }

    pub fn without(&self, handle: usize) -> Option<String> {
        let Form::Curve {
            commands, segments, ..
        } = &self.form
        else {
            return None;
        };
        let start_at_end_of = |segment: &Segment| (M, numbers_of(&segment.cubic[3..]));
        let before = segments.iter().find(|segment| segment.to == handle);
        let after = segments.iter().find(|segment| segment.from == handle);
        let mut next: Vec<Command>;
        match (before, after) {
            (None, None) => return None,
            (None, Some(after)) => {
                next = Vec::from([start_at_end_of(after)]);
                next.extend_from_slice(&commands[after.command + 1..]);
            }
            (Some(before), None) => {
                next = commands.clone();
                next.remove(before.command);
            }
            (Some(before), Some(after)) => {
                let wraps = before.command > after.command;
                let is_closed = wraps || commands[after.command].0 == Z;
                let mut joined = Vec::new();
                if before.is_curved || after.is_curved {
                    joined.push((C, numbers_of(&join(&before.cubic, &after.cubic)[1..])));
                } else if !is_closed {
                    joined.push((L, numbers_of(&after.cubic[3..])));
                }
                if is_closed {
                    joined.push((Z, Vec::new()));
                }
                if wraps {
                    next = Vec::from([start_at_end_of(after)]);
                    next.extend_from_slice(&commands[after.command + 1..before.command]);
                    next.append(&mut joined);
                } else {
                    next = commands.clone();
                    let end = commands.len().min(before.command + 2);
                    next.splice(before.command..end, joined);
                }
            }
        }
        Some(relative(&next))
    }

    /// The path data with one more point, at `t` of a segment
    pub fn with_point(&self, segment: usize, t: f64) -> Option<String> {
        let Form::Curve {
            commands, segments, ..
        } = &self.form
        else {
            return None;
        };
        let Segment {
            command,
            cubic,
            is_curved,
            ..
        } = segments.get(segment)?;
        let [left, right] = halves_at(*cubic, t).map(|half| {
            if *is_curved {
                (C, numbers_of(&half[1..]))
            } else {
                (L, numbers_of(&half[3..]))
            }
        });
        let mut next = commands.clone();
        let is_closing = commands[*command].0 == Z;
        let right = if is_closing { (Z, Vec::new()) } else { right };
        next.splice(command..=command, [left, right]);
        Some(relative(&next))
    }
}

/// How far along a curve the point is that is nearest to `p`, and how far away
pub fn nearest_on(cubic: &Cubic, p: Point) -> (f64, f64) {
    const STEPS: u32 = 16;
    const ROUNDS: u32 = 6;
    let (mut low, mut high, mut best) = (0.0_f64, 1.0_f64, 0.0);
    let mut away = f64::INFINITY;
    for _ in 0..ROUNDS {
        let step = (high - low) / STEPS as f64;
        away = f64::INFINITY;
        for i in 0..=STEPS {
            let t = low + step * i as f64;
            let at = distance(halves_at(*cubic, t)[0][3], p);
            if at < away {
                (away, best) = (at, t);
            }
        }
        (low, high) = ((best - step).max(0.0), (best + step).min(1.0));
    }
    (best, away)
}
