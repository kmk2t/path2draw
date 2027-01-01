//! Cubic Bézier curves near a run of points.

use super::num::{clamp01, hypot};
use alloc::vec::Vec;
use core::ops::{Add, Mul, Sub};

#[derive(Clone, Copy, PartialEq)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

pub const fn point(x: f64, y: f64) -> Point {
    Point { x, y }
}

impl Add for Point {
    type Output = Point;
    fn add(self, b: Point) -> Point {
        point(self.x + b.x, self.y + b.y)
    }
}

impl Sub for Point {
    type Output = Point;
    fn sub(self, b: Point) -> Point {
        point(self.x - b.x, self.y - b.y)
    }
}

impl Mul<f64> for Point {
    type Output = Point;
    fn mul(self, s: f64) -> Point {
        point(self.x * s, self.y * s)
    }
}

impl Point {
    pub fn dot(self, b: Point) -> f64 {
        self.x * b.x + self.y * b.y
    }

    pub fn len(self) -> f64 {
        hypot(self.x, self.y)
    }

    pub fn unit(self) -> Point {
        let len = self.len();
        if len != 0.0 {
            self * (1.0 / len)
        } else {
            point(0.0, 0.0)
        }
    }
}

pub type Cubic = [Point; 4];

pub fn cubic_at(p: &Cubic, t: f64) -> Point {
    let u = 1.0 - t;
    (p[0] * (u * u * u) + p[1] * (3.0 * u * u * t))
        + (p[2] * (3.0 * u * t * t) + p[3] * (t * t * t))
}

fn slope(p: &Cubic, t: f64) -> Point {
    let u = 1.0 - t;
    ((p[1] - p[0]) * (3.0 * u * u) + (p[2] - p[1]) * (6.0 * u * t)) + (p[3] - p[2]) * (3.0 * t * t)
}

fn curvature(p: &Cubic, t: f64) -> Point {
    ((p[2] - p[1] * 2.0) + p[0]) * (6.0 * (1.0 - t)) + ((p[3] - p[2] * 2.0) + p[1]) * (6.0 * t)
}

fn fit_handles(points: &[Point], at: &[f64], t1: Point, t2: Point) -> Cubic {
    let a = points[0];
    let b = points[points.len() - 1];
    let (mut c00, mut c01, mut c11, mut x0, mut x1) = (0.0, 0.0, 0.0, 0.0, 0.0);
    for (&t, &p) in at.iter().zip(points) {
        let u = 1.0 - t;
        let a1 = t1 * (3.0 * t * (u * u));
        let a2 = t2 * (3.0 * t * t * u);
        c00 += a1.dot(a1);
        c01 += a1.dot(a2);
        c11 += a2.dot(a2);
        let rest = p - cubic_at(&[a, a, b, b], t);
        x0 += a1.dot(rest);
        x1 += a2.dot(rest);
    }
    let det = c00 * c11 - c01 * c01;
    let chord = (b - a).len();
    let (mut l, mut r) = if det != 0.0 {
        ((x0 * c11 - x1 * c01) / det, (c00 * x1 - c01 * x0) / det)
    } else {
        (0.0, 0.0)
    };
    let run = points.windows(2).map(|pair| (pair[1] - pair[0]).len());
    let run = run.fold(0.0, |sum, len| sum + len);
    let is_flung_off = l > run || r > run;
    if l < chord * 1e-6 || r < chord * 1e-6 || is_flung_off {
        l = chord / 3.0;
        r = l;
    }
    [a, a + t1 * l, b + t2 * r, b]
}

fn along(points: &[Point]) -> Vec<f64> {
    let mut at = Vec::with_capacity(points.len());
    let mut total = 0.0;
    at.push(0.0);
    for pair in points.windows(2) {
        total += (pair[1] - pair[0]).len();
        at.push(total);
    }
    if total != 0.0 {
        for v in &mut at {
            *v /= total;
        }
    }
    at
}

pub fn join(a: &Cubic, b: &Cubic) -> Cubic {
    const SAMPLES_OF_EACH: usize = 8;
    let mut points = Vec::with_capacity(2 * SAMPLES_OF_EACH + 1);
    for i in 0..SAMPLES_OF_EACH {
        points.push(cubic_at(a, i as f64 / SAMPLES_OF_EACH as f64));
    }
    for i in 0..=SAMPLES_OF_EACH {
        points.push(cubic_at(b, i as f64 / SAMPLES_OF_EACH as f64));
    }
    let direction = |from: Point, to: Point, far: Point| {
        let v = to - from;
        (if v.len() != 0.0 { v } else { far - from }).unit()
    };
    fit_handles(
        &points,
        &along(&points),
        direction(a[0], a[1], b[3]),
        direction(b[3], b[2], a[0]),
    )
}

pub fn fit(
    points: &[Point],
    t1: Point,
    t2: Point,
    tolerance: f64,
    reach: usize,
    out: &mut Vec<Cubic>,
) {
    let mut at = along(points);
    let mut cubic = fit_handles(points, &at, t1, t2);
    let mut tries = 0;
    loop {
        let mut worst = 0.0;
        let mut far = 1;
        for i in 1..points.len().max(1) - 1 {
            let gap = (cubic_at(&cubic, at[i]) - points[i]).len();
            if gap > worst {
                worst = gap;
                far = i;
            }
        }
        if worst <= tolerance || points.len() < 3 {
            out.push(cubic);
            return;
        }
        if tries > 3 || worst > tolerance * 4.0 {
            let before = points[far.saturating_sub(reach)];
            let after = points[(far + reach).min(points.len() - 1)];
            let middle = (before - after).unit();
            fit(&points[..=far], t1, middle, tolerance, reach, out);
            fit(&points[far..], middle * -1.0, t2, tolerance, reach, out);
            return;
        }
        for (t, &p) in at.iter_mut().zip(points) {
            let off = cubic_at(&cubic, *t) - p;
            let v = slope(&cubic, *t);
            let den = v.dot(v) + off.dot(curvature(&cubic, *t));
            if den != 0.0 {
                *t = clamp01(*t - off.dot(v) / den);
            }
        }
        cubic = fit_handles(points, &at, t1, t2);
        tries += 1;
    }
}
