//! Path data as a flat list of numbers: the code of each command, then its numbers.
//!
//! All commands use absolute coordinates, and there are six kinds. The rotation of `A` is in
//! degrees, and its two flags are 0 or 1, as in SVG.

use super::num::{TAU, atan2, ceil, cos, floor, read, round2, sin, sqrt, tan, write};
use alloc::string::String;
use alloc::vec::Vec;
use core::f64::consts::PI;

pub const M: u32 = 0;
pub const L: u32 = 1;
pub const Q: u32 = 2;
pub const C: u32 = 3;
pub const A: u32 = 4;
pub const Z: u32 = 5;

const COUNT: [u8; 6] = [2, 2, 4, 6, 7, 0];
const LETTERS: [u8; 6] = *b"MLQCAZ";

/// The commands of a list: the code of each, and its numbers
pub struct Commands<'a>(pub &'a [f64]);

impl<'a> Iterator for Commands<'a> {
    type Item = (u32, &'a [f64]);

    fn next(&mut self) -> Option<Self::Item> {
        let (code, rest) = self.0.split_first()?;
        let code = (*code as u32).min(Z);
        let (numbers, rest) = rest.split_at_checked(COUNT[code as usize] as usize)?;
        self.0 = rest;
        Some((code, numbers))
    }
}

#[derive(Default)]
pub struct Path {
    pub list: Vec<f64>,
    last: Option<usize>,
}

impl Path {
    pub fn push(&mut self, code: u32, numbers: &[f64]) {
        let last = self.last.map(|at| (at, self.list[at] as u32));
        match last {
            Some((at, M)) if code == M => self.list.truncate(at),
            Some((_, Z)) | None if code == Z => return,
            _ => {}
        }
        self.last = Some(self.list.len());
        self.list.push(code as f64);
        self.list.extend_from_slice(numbers);
    }
}

pub struct Fault {
    pub code: u32,
    pub index: usize,
}

const NO_M: u32 = 1;
const NO_LETTER: u32 = 2;
const NO_FLAG: u32 = 3;
const NO_NUMBER: u32 = 4;
const NO_NUMBER_AFTER_COMMA: u32 = 5;

fn is_number_start(c: u8) -> bool {
    matches!(c, b'+' | b'-' | b'.' | b'0'..=b'9')
}

/// Reads SVG 1.1 path data. At a fault it stops, and gives what it read before, as a browser does.
pub fn parse(d: &[u8]) -> (Path, Option<Fault>) {
    let mut path = Path::default();
    // About as many numbers as path data of this length has
    path.list.reserve(d.len() / 4 + 8);
    let code = parse_into(&mut path, d);
    (path, code.err())
}

fn parse_into(path: &mut Path, d: &[u8]) -> Result<(), Fault> {
    let at = |i: usize| d.get(i).copied().unwrap_or(0);
    let skip = |mut i: usize| {
        while matches!(at(i), b' ' | b'\t' | b'\n' | b'\r' | 0x0c) {
            i += 1;
        }
        i
    };
    let mut i = skip(0);
    if i < d.len() && at(i) | 32 != b'm' {
        return Err(Fault {
            code: NO_M,
            index: i,
        });
    }
    let (mut x, mut y, mut start_x, mut start_y) = (0.0, 0.0, 0.0, 0.0);
    let mut control = (0.0, 0.0);
    let mut control_of = Z;

    while i < d.len() {
        let letter = at(i);
        let upper = letter & !32;
        let arity = match upper {
            b'M' | b'L' | b'T' => 2,
            b'H' | b'V' => 1,
            b'C' => 6,
            b'S' | b'Q' => 4,
            b'A' => 7,
            b'Z' => 0,
            _ => {
                return Err(Fault {
                    code: NO_LETTER,
                    index: i,
                });
            }
        };
        i += 1;
        if arity == 0 {
            path.push(Z, &[]);
            (x, y) = (start_x, start_y);
            control_of = Z;
            i = skip(i);
            continue;
        }
        let relative = letter != upper;
        let mut first = true;
        loop {
            let mut a = [0.0; 7];
            i = skip(i);
            for (k, slot) in a.iter_mut().enumerate().take(arity) {
                if k > 0 {
                    i = skip(i);
                    if at(i) == b',' {
                        i += 1;
                    }
                    i = skip(i);
                }
                if arity == 7 && (k == 3 || k == 4) {
                    if at(i) & !1 != b'0' {
                        return Err(Fault {
                            code: NO_FLAG,
                            index: i,
                        });
                    }
                    *slot = (at(i) - b'0') as f64;
                    i += 1;
                    continue;
                }
                match read(&d[i.min(d.len())..]) {
                    Some((value, length)) => {
                        *slot = value;
                        i += length;
                    }
                    None => {
                        return Err(Fault {
                            code: NO_NUMBER,
                            index: i,
                        });
                    }
                }
            }
            let (ox, oy) = if relative { (x, y) } else { (0.0, 0.0) };
            let (mut to_x, mut to_y) = (x, y);
            match upper {
                b'V' => to_y = oy + a[0],
                b'H' => to_x = ox + a[0],
                _ => {
                    to_x = ox + a[arity - 2];
                    to_y = oy + a[arity - 1];
                }
            }
            let mut kind = Z;
            match upper {
                b'M' if first => {
                    path.push(M, &[to_x, to_y]);
                    (start_x, start_y) = (to_x, to_y);
                }
                b'C' | b'S' | b'Q' | b'T' => {
                    kind = if matches!(upper, b'C' | b'S') { C } else { Q };
                    let reflected = if control_of == kind {
                        (2.0 * x - control.0, 2.0 * y - control.1)
                    } else {
                        (x, y)
                    };
                    let given = (ox + a[0], oy + a[1]);
                    let c1 = if matches!(upper, b'C' | b'Q') {
                        given
                    } else {
                        reflected
                    };
                    if kind == C {
                        control = (ox + a[arity - 4], oy + a[arity - 3]);
                        path.push(C, &[c1.0, c1.1, control.0, control.1, to_x, to_y]);
                    } else {
                        control = c1;
                        path.push(Q, &[c1.0, c1.1, to_x, to_y]);
                    }
                }
                b'A' => {
                    let (rx, ry) = (a[0].abs(), a[1].abs());
                    if to_x != x || to_y != y {
                        if rx == 0.0 || ry == 0.0 {
                            path.push(L, &[to_x, to_y]);
                        } else {
                            path.push(A, &[rx, ry, a[2], a[3], a[4], to_x, to_y]);
                        }
                    }
                }
                _ => path.push(L, &[to_x, to_y]),
            }
            control_of = kind;
            (x, y) = (to_x, to_y);
            first = false;

            i = skip(i);
            if at(i) == b',' {
                i = skip(i + 1);
                if !is_number_start(at(i)) {
                    return Err(Fault {
                        code: NO_NUMBER_AFTER_COMMA,
                        index: i,
                    });
                }
            } else if !is_number_start(at(i)) {
                break;
            }
        }
    }
    Ok(())
}

/// What is written here is ASCII
fn text(bytes: Vec<u8>) -> String {
    String::from_utf8(bytes).unwrap_or_default()
}

/// A number follows the letter of its command directly: `M0 0L10 10Z`
pub fn serialize(list: &[f64], precision: u32) -> String {
    let mut out = Vec::new();
    for (code, numbers) in Commands(list) {
        out.push(LETTERS[code as usize]);
        for (i, n) in numbers.iter().enumerate() {
            if i > 0 {
                out.push(b' ');
            }
            write(&mut out, *n, precision);
        }
    }
    text(out)
}

/// The text that `strokeToPathData` gives: `M 0 0 L 10 10`
pub fn serialize_spaced(list: &[f64]) -> String {
    let mut out = Vec::new();
    for (code, numbers) in Commands(list) {
        if !out.is_empty() {
            out.push(b' ');
        }
        out.push(LETTERS[code as usize]);
        for n in numbers {
            out.push(b' ');
            write(&mut out, *n, 2);
        }
    }
    text(out)
}

/// The short text that the pen saves: 2 decimals, each command from the end of the one before
pub fn serialize_relative(list: &[f64]) -> String {
    let mut out = Vec::new();
    let (mut x, mut y, mut start_x, mut start_y) = (0.0, 0.0, 0.0, 0.0);
    for (code, numbers) in Commands(list) {
        if code == Z {
            out.push(b'z');
            (x, y) = (start_x, start_y);
            continue;
        }
        out.push(if code == M {
            b'M'
        } else {
            LETTERS[code as usize] | 32
        });
        let (from_x, from_y) = if code == M { (0.0, 0.0) } else { (x, y) };
        for (i, n) in numbers.iter().enumerate() {
            if i > 0 {
                out.push(b' ');
            }
            let n = round2(*n);
            if i % 2 == 0 {
                x = n;
                write(&mut out, n - from_x, 2);
            } else {
                y = n;
                write(&mut out, n - from_y, 2);
            }
        }
        if code == M {
            (start_x, start_y) = (x, y);
        }
    }
    text(out)
}

/// `m` is the matrix of the canvas, `[a, b, c, d, e, f]`. An arc becomes one of the moved ellipse
pub fn transform(list: &[f64], m: &[f64; 6]) -> Vec<f64> {
    let [a, b, c, d, e, f] = *m;
    let flip = a * d - b * c < 0.0;
    let mut out = Vec::with_capacity(list.len());
    for (code, numbers) in Commands(list) {
        out.push(code as f64);
        let points = if code == A { &numbers[5..] } else { numbers };
        if code == A {
            let (rx, ry, turn) = (numbers[0], numbers[1], numbers[2] * PI / 180.0);
            let (cos, sin) = (cos(turn), sin(turn));
            let p = a * rx * cos + c * rx * sin;
            let r = b * rx * cos + d * rx * sin;
            let q = -a * ry * sin + c * ry * cos;
            let s = -b * ry * sin + d * ry * cos;
            let aa = p * p + q * q;
            let bb = p * r + q * s;
            let cc = r * r + s * s;
            let root = sqrt((aa - cc) * (aa - cc) + 4.0 * bb * bb);
            let big = (aa + cc + root) / 2.0;
            let small = ((aa + cc - root) / 2.0).max(0.0);
            if small <= big * 1e-24 {
                if let Some(code) = out.last_mut() {
                    *code = L as f64;
                }
            } else {
                let sweep = (numbers[4] != 0.0) != flip;
                out.extend_from_slice(&[
                    sqrt(big),
                    sqrt(small),
                    0.5 * atan2(2.0 * bb, aa - cc) * 180.0 / PI,
                    numbers[3],
                    sweep as u32 as f64,
                ]);
            }
        }
        for point in points.as_chunks::<2>().0 {
            let (x, y) = (point[0], point[1]);
            out.push(a * x + c * y + e);
            out.push(b * x + d * y + f);
        }
    }
    out
}

pub struct Ellipse {
    cx: f64,
    cy: f64,
    rx: f64,
    ry: f64,
    cos: f64,
    sin: f64,
    theta: f64,
    delta: f64,
}

/// SVG 1.1, F.6.5: an arc by its ends (`arc` is the numbers of an `A`) as one by its center. Radii
/// that are too small grow.
fn ellipse(x1: f64, y1: f64, arc: &[f64]) -> Ellipse {
    let (x2, y2) = (arc[5], arc[6]);
    let phi = arc[2] * PI / 180.0;
    let (large, sweep) = (arc[3], arc[4]);
    let (cos, sin) = (cos(phi), sin(phi));
    let dx = (x1 - x2) / 2.0;
    let dy = (y1 - y2) / 2.0;
    let px = cos * dx + sin * dy;
    let py = -sin * dx + cos * dy;
    let (mut rx, mut ry) = (arc[0], arc[1]);
    let lambda = (px * px) / (rx * rx) + (py * py) / (ry * ry);
    if lambda > 1.0 {
        rx *= sqrt(lambda);
        ry *= sqrt(lambda);
    }
    let den = rx * rx * py * py + ry * ry * px * px;
    let num = rx * rx * ry * ry - den;
    let size = if den == 0.0 {
        0.0
    } else {
        sqrt((num / den).max(0.0))
    };
    let coef = size * if large == sweep { -1.0 } else { 1.0 };
    let cxp = coef * rx * py / ry;
    let cyp = -coef * ry * px / rx;
    let (ux, uy) = ((px - cxp) / rx, (py - cyp) / ry);
    let (vx, vy) = ((-px - cxp) / rx, (-py - cyp) / ry);
    let mut delta = atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    if sweep == 0.0 && delta > 0.0 {
        delta -= TAU;
    }
    if sweep != 0.0 && delta < 0.0 {
        delta += TAU;
    }
    Ellipse {
        cx: cos * cxp - sin * cyp + (x1 + x2) / 2.0,
        cy: sin * cxp + cos * cyp + (y1 + y2) / 2.0,
        rx,
        ry,
        cos,
        sin,
        theta: atan2(uy, ux),
        delta,
    }
}

impl Ellipse {
    fn at(&self, ux: f64, uy: f64) -> (f64, f64) {
        (
            self.cx + self.cos * self.rx * ux - self.sin * self.ry * uy,
            self.cy + self.sin * self.rx * ux + self.cos * self.ry * uy,
        )
    }
}

pub fn arc_to_cubics(x: f64, y: f64, arc: &[f64], turn: f64, mut add: impl FnMut([f64; 6])) {
    let e = ellipse(x, y, arc);
    let pieces = ceil(e.delta.abs() / turn - 1e-9).max(1.0) as u32;
    let step = e.delta / pieces as f64;
    let k = 4.0 / 3.0 * tan(step / 4.0);
    for i in 1..=pieces {
        let a = e.theta + step * (i - 1) as f64;
        let b = a + step;
        let (cos_a, sin_a, cos_b, sin_b) = (cos(a), sin(a), cos(b), sin(b));
        let c1 = e.at(cos_a - k * sin_a, sin_a + k * cos_a);
        let c2 = e.at(cos_b + k * sin_b, sin_b - k * cos_b);
        let to = if i == pieces {
            (arc[5], arc[6])
        } else {
            e.at(cos_b, sin_b)
        };
        add([c1.0, c1.1, c2.0, c2.1, to.0, to.1]);
    }
}

/// `turn`: the most that one of the curves in the place of an arc turns
pub fn without_arcs(list: &[f64], turn: f64) -> Vec<f64> {
    let mut out = Path::default();
    let (mut x, mut y, mut start) = (0.0, 0.0, (0.0, 0.0));
    for (code, numbers) in Commands(list) {
        if code == Z {
            out.push(Z, numbers);
            (x, y) = start;
            continue;
        }
        let end = (numbers[numbers.len() - 2], numbers[numbers.len() - 1]);
        if code != A {
            out.push(code, numbers);
        } else {
            let (dx, dy) = (x - end.0, y - end.1);
            if dx * dx + dy * dy == 0.0 {
                out.push(L, &numbers[5..]);
            } else {
                arc_to_cubics(x, y, numbers, turn, |cubic| out.push(C, &cubic));
            }
        }
        (x, y) = end;
        if code == M {
            start = end;
        }
    }
    out.list
}

/// The box of the lines themselves, not of their control points: x, y, width and height
pub fn bounds(list: &[f64]) -> Option<[f64; 4]> {
    let mut low = (f64::INFINITY, f64::INFINITY);
    let mut high = (f64::NEG_INFINITY, f64::NEG_INFINITY);
    let mut add = |x: f64, y: f64| {
        low = (low.0.min(x), low.1.min(y));
        high = (high.0.max(x), high.1.max(y));
    };
    let (mut x, mut y, mut start) = (0.0, 0.0, (0.0, 0.0));
    for (code, n) in Commands(list) {
        if code == Z {
            (x, y) = start;
            continue;
        }
        let end = (n[n.len() - 2], n[n.len() - 1]);
        if code == M {
            (x, y) = end;
            start = end;
            continue;
        }
        add(x, y);
        add(end.0, end.1);
        if code == Q {
            let at = |a: f64, b: f64, c: f64, t: f64| {
                let u = 1.0 - t;
                u * u * a + 2.0 * u * t * b + t * t * c
            };
            for (a, b, c) in [(x, n[0], n[2]), (y, n[1], n[3])] {
                let t = (a - b) / (a - 2.0 * b + c);
                if t > 0.0 && t < 1.0 {
                    add(at(x, n[0], n[2], t), at(y, n[1], n[3], t));
                }
            }
        } else if code == C {
            let at = |a: f64, b: f64, c: f64, d: f64, t: f64| {
                let u = 1.0 - t;
                u * u * u * a + 3.0 * u * u * t * b + 3.0 * u * t * t * c + t * t * t * d
            };
            for (p0, p1, p2, p3) in [(x, n[0], n[2], n[4]), (y, n[1], n[3], n[5])] {
                let a = -p0 + 3.0 * p1 - 3.0 * p2 + p3;
                let b = 2.0 * (p0 - 2.0 * p1 + p2);
                let c = p1 - p0;
                let roots = if a.abs() < 1e-12 {
                    let root = if b.abs() > 1e-12 { -c / b } else { -1.0 };
                    [root, root]
                } else {
                    let root = sqrt(b * b - 4.0 * a * c);
                    [(-b + root) / (2.0 * a), (-b - root) / (2.0 * a)]
                };
                for t in roots {
                    if t > 0.0 && t < 1.0 {
                        add(at(x, n[0], n[2], n[4], t), at(y, n[1], n[3], n[5], t));
                    }
                }
            }
        } else if code == A {
            let e = ellipse(x, y, n);
            let tx = atan2(-e.ry * e.sin, e.rx * e.cos);
            let ty = atan2(e.ry * e.cos, e.rx * e.sin);
            for t in [tx, tx + PI, ty, ty + PI] {
                let turn = if e.delta >= 0.0 {
                    t - e.theta
                } else {
                    e.theta - t
                };
                if turn - floor(turn / TAU) * TAU <= e.delta.abs() {
                    let (cos_t, sin_t) = (cos(t), sin(t));
                    add(
                        e.cx + e.rx * cos_t * e.cos - e.ry * sin_t * e.sin,
                        e.cy + e.rx * cos_t * e.sin + e.ry * sin_t * e.cos,
                    );
                }
            }
        }
        (x, y) = end;
    }
    (low.0 <= high.0).then_some([low.0, low.1, high.0 - low.0, high.1 - low.1])
}
