//! The line of the pen: from the points of the pointer to path data.

use super::fit::{Cubic, Point, cubic_at, fit, point};
use super::num::{atan2, clamp01, cos, hypot, round2, sin, sqrt};
use super::path::{C, Commands, L, M, Path, serialize_relative};
use alloc::string::String;
use alloc::vec::Vec;

const DOT_LENGTH: f64 = 0.01;
const SMOOTH_COS: f64 = core::f64::consts::FRAC_1_SQRT_2;
const LONGEST_HANDLE: f64 = 0.5;

pub struct Smoothing {
    pub curved: bool,
    pub clamp: bool,
    pub ratio: f64,
}

impl Default for Smoothing {
    fn default() -> Self {
        Smoothing {
            curved: true,
            clamp: true,
            ratio: 0.2,
        }
    }
}

fn smoothness(a: Point, b: Point, c: Point) -> f64 {
    let (u, v) = (b - a, c - b);
    let len = u.len() * v.len();
    if len == 0.0 {
        1.0
    } else {
        clamp01(u.dot(v) / len / SMOOTH_COS)
    }
}

fn handle(prev: Point, start: Point, next: Point, ratio: f64, limit: f64) -> Point {
    let d = next - prev;
    let length = (sqrt(d.x * d.x + d.y * d.y) * ratio).min(limit);
    let angle = atan2(d.y, d.x);
    point(start.x + cos(angle) * length, start.y + sin(angle) * length)
}

/// A curve through the points, `[x, y, x, y, …]`, as the line looks while it is drawn
pub fn trace(xy: &[f64], how: &Smoothing) -> Vec<f64> {
    let points: Vec<Point> = xy
        .as_chunks::<2>()
        .0
        .iter()
        .map(|p| point(p[0], p[1]))
        .collect();
    let mut path = Path::default();
    let Some(&first) = points.first() else {
        return path.list;
    };
    let (x, y) = (round2(first.x), round2(first.y));
    path.push(M, &[x, y]);
    if points.len() > 1 && points.iter().all(|p| *p == first) {
        // A line of length 0 is drawn by no browser on a canvas
        path.push(L, &[round2(x + DOT_LENGTH), y]);
        return path.list;
    }
    let n = points.len();
    for i in 1..n {
        let (b, c) = (points[i - 1], points[i]);
        let end = [round2(c.x), round2(c.y)];
        if !how.curved || n < 3 {
            path.push(L, &end);
            continue;
        }
        let a = points[i.saturating_sub(2)];
        let d = points[(i + 1).min(n - 1)];
        let (mut limit, mut r1, mut r2) = (f64::INFINITY, how.ratio, how.ratio);
        if how.clamp {
            limit = hypot(c.x - b.x, c.y - b.y) * LONGEST_HANDLE;
            r1 *= smoothness(a, b, c);
            r2 *= smoothness(b, c, d);
        }
        let c1 = handle(a, b, c, r1, limit);
        let c2 = handle(d, c, b, r2, limit);
        path.push(
            C,
            &[
                round2(c1.x),
                round2(c1.y),
                round2(c2.x),
                round2(c2.y),
                end[0],
                end[1],
            ],
        );
    }
    path.list
}

/// How far the saved line may be from the drawn one, for its width and the size of a pixel
pub fn tolerance(line_width: f64, pixel: f64) -> f64 {
    (line_width / 4.0).min(pixel).max(0.5 * pixel)
}

/// The path data that the pen saves when it leaves the paper
pub fn fitted(xy: &[f64], tolerance: f64) -> String {
    let traced = trace(xy, &Smoothing::default());
    let mut curves: Vec<Cubic> = Vec::new();
    let mut from = point(0.0, 0.0);
    for (code, n) in Commands(&traced) {
        if code == C {
            curves.push([
                from,
                point(n[0], n[1]),
                point(n[2], n[3]),
                point(n[4], n[5]),
            ]);
        }
        from = point(n[n.len() - 2], n[n.len() - 1]);
    }
    let Some(first) = curves.first() else {
        return serialize_relative(&traced);
    };
    let mut run = alloc::vec![first[0]];
    let mut out: Vec<Cubic> = Vec::new();
    for (i, curve) in curves.iter().enumerate() {
        for k in 1..=4 {
            run.push(cubic_at(curve, k as f64 / 4.0));
        }
        let goes_on = curves
            .get(i + 1)
            .is_some_and(|next| curve[3] != curve[2] && next[1] != next[0]);
        if !goes_on {
            let end = run.len() - 1;
            let leaving = (run[1] - run[0]).unit();
            let arriving = (run[end - 1] - run[end]).unit();
            fit(&run, leaving, arriving, tolerance, 1, &mut out);
            run.clear();
            run.push(curve[3]);
        }
    }
    let mut path = Path::default();
    path.push(M, &[out[0][0].x, out[0][0].y]);
    for [_, a, b, c] in &out {
        path.push(C, &[a.x, a.y, b.x, b.y, c.x, c.y]);
    }
    serialize_relative(&path.list)
}
