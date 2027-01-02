//! Outlines as path data: straight lines and curves between the corners.

use crate::pause::pause;
use alloc::string::String;
use alloc::vec::Vec;
use path2draw::geometry::fit::{Point, fit, point};
use path2draw::geometry::num::hypot;
use path2draw::geometry::path::{C, L, M, Path, Z, serialize_relative};

pub const LONGEST_PATH: usize = 60_000;

const DIRECTION_SPAN_POINTS: usize = 3;

/// The place `by` steps away, around the outline
fn round(at: usize, by: isize, count: usize) -> usize {
    (at as isize + by).rem_euclid(count as isize) as usize
}

fn cos_at(points: &[Point], i: usize, reach: isize) -> f64 {
    let at = |by| points[round(i, by, points.len())];
    let (u, v) = (at(0) - at(-reach), at(reach) - at(0));
    let length = u.len() * v.len();
    u.dot(v) / if length == 0.0 { 1.0 } else { length }
}

fn find_corners(points: &[Point]) -> Vec<usize> {
    /// `cos(42°)`: an outline that turns more than this has a corner there
    const CORNER_COS: f64 = 0.7431448254773942;
    let span = DIRECTION_SPAN_POINTS as isize;
    let count = points.len();
    if count < 4 * DIRECTION_SPAN_POINTS {
        return Vec::new();
    }
    let near_and_far = |i| cos_at(points, i, span).max(cos_at(points, i, 2 * span));
    let cos: Vec<f64> = (0..count).map(near_and_far).collect();
    let is_corner = |i: &usize| {
        let own = cos[*i];
        own <= CORNER_COS
            && (1..=span)
                .all(|k| cos[round(*i, k, count)] >= own && cos[round(*i, -k, count)] > own)
    };
    (0..count).filter(is_corner).collect()
}

/// Where the line through the first two meets the one through the others
pub fn meeting_point(a: Point, b: Point, c: Point, d: Point) -> Point {
    let (ab, cd, ac) = (b - a, d - c, c - a);
    let cross = ab.x * cd.y - ab.y * cd.x;
    let t = (ac.x * cd.y - ac.y * cd.x) / cross;
    a + ab * t
}

/// The pixels cut off the tip of a corner
fn tip_of(points: &[Point], i: usize) -> Point {
    let farthest = (points.len() as f64 * 0.03).min(2.5);
    let far = DIRECTION_SPAN_POINTS as isize + 1;
    let at = |by| points[round(i, by, points.len())];
    let own = at(0);
    let tip = meeting_point(at(-far), at(-2), at(2), at(far));
    if (tip - own).len() <= farthest {
        tip
    } else {
        own
    }
}

pub fn direction(from: Point, to: Point) -> Point {
    let length = hypot(to.x - from.x, to.y - from.y);
    let length = if length == 0.0 { 1.0 } else { length };
    point((to.x - from.x) / length, (to.y - from.y) / length)
}

pub fn is_straight(run: &[Point], tolerance: f64) -> bool {
    let (a, along) = (run[0], direction(run[0], run[run.len() - 1]));
    run.iter()
        .all(|p| ((p.x - a.x) * along.y - (p.y - a.y) * along.x).abs() <= tolerance)
}

pub fn without_pixel_steps(run: &[Point]) -> Vec<Point> {
    let mut smooth = run.to_vec();
    for (own, near) in smooth[1..].iter_mut().zip(run.windows(3)) {
        let [a, p, b] = [near[0], near[1], near[2]];
        *own = point((a.x + 2.0 * p.x + b.x) / 4.0, (a.y + 2.0 * p.y + b.y) / 4.0);
    }
    smooth
}

/// Adds the outline to the path, `scale` times as large
fn write_outline(path: &mut Path, points: &[Point], farthest: f64, scale: f64) {
    const LENGTH_TO_TOLERANCE: f64 = 1.0 / 150.0;
    let mut push = |code, at: &[Point]| {
        let mut numbers = [0.0; 6];
        for (place, p) in numbers.as_chunks_mut::<2>().0.iter_mut().zip(at) {
            *place = [p.x * scale, p.y * scale];
        }
        path.push(code, &numbers[..2 * at.len()]);
    };
    let count = points.len();
    let span = DIRECTION_SPAN_POINTS as isize;
    let tolerance = farthest.min(count as f64 * LENGTH_TO_TOLERANCE);
    let corners = find_corners(points);
    let is_tip = |i: usize| corners.binary_search(&i).is_ok();
    let place_of = |i: usize| {
        if is_tip(i) {
            tip_of(points, i)
        } else {
            points[i]
        }
    };
    let passing = |i: usize, way: isize| {
        let at = |by| points[round(i, by, count)];
        direction(at(-way * span), at(way * span))
    };
    let first = corners.first().copied().unwrap_or(0);
    let halves = [first, (first + count / 2) % count];
    let breaks = if corners.len() > 1 {
        &corners[..]
    } else {
        &halves
    };

    push(M, &[place_of(first)]);
    for (k, &from) in breaks.iter().enumerate() {
        let to = breaks[(k + 1) % breaks.len()];
        let length = match (to + count - from) % count {
            0 => count,
            length => length,
        };
        let end = place_of(to);
        let mut run = Vec::from([place_of(from)]);
        for j in 1 + is_tip(from) as usize..=length.saturating_sub(1 + is_tip(to) as usize) {
            run.push(points[(from + j) % count]);
        }
        run.push(end);
        if is_straight(&run, tolerance) {
            push(L, &[end]);
            continue;
        }
        let smooth = without_pixel_steps(&run);
        let near = DIRECTION_SPAN_POINTS.min(smooth.len() - 1);
        let leaving = if is_tip(from) {
            direction(smooth[0], smooth[near])
        } else {
            passing(from, 1)
        };
        let arriving = if is_tip(to) {
            direction(end, smooth[smooth.len() - 1 - near])
        } else {
            passing(to, -1)
        };
        let mut cubics = Vec::new();
        fit(
            &smooth,
            leaving,
            arriving,
            tolerance,
            DIRECTION_SPAN_POINTS,
            &mut cubics,
        );
        for cubic in &cubics {
            push(C, &cubic[1..]);
        }
    }
    push(Z, &[]);
}

/// The middles of every few points, but for a short outline
pub fn with_fewer_points(outline: &[Point], every: usize) -> Vec<Point> {
    const FEWEST: usize = 12;
    let step = every.min(outline.len() / FEWEST);
    if step < 2 {
        return outline.to_vec();
    }
    let middle = |near: &[Point]| {
        let sum = near.iter().fold(point(0.0, 0.0), |sum, p| sum + *p);
        let count = near.len() as f64;
        point(sum.x / count, sum.y / count)
    };
    outline.chunks(step).map(middle).collect()
}

pub async fn path_of_outlines(
    outlines: impl Iterator<Item = Vec<Point>>,
    tolerance: f64,
    scale: f64,
) -> String {
    let mut path = Path::default();
    for outline in outlines {
        write_outline(&mut path, &outline, tolerance, scale);
        pause().await;
    }
    serialize_relative(&path.list)
}
