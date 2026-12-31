use alloc::vec::Vec;
use geometry::fit::{Point, point};
use geometry::num::{ceil, hypot, round2, sqrt, write};
use geometry::path::{A, C, Commands, L, M, Path, Q, Z, arc_to_cubics, serialize_relative};

const EIGHTH_OF_A_TURN: f64 = core::f64::consts::FRAC_PI_4;

struct Pieces<'a>(&'a [f64]);

impl<'a> Iterator for Pieces<'a> {
    type Item = &'a [f64];

    fn next(&mut self) -> Option<&'a [f64]> {
        let (count, rest) = self.0.split_first()?;
        let (piece, rest) = rest.split_at_checked(*count as usize)?;
        self.0 = rest;
        Some(piece)
    }
}

struct Chains<'a>(&'a [f64]);

impl<'a> Iterator for Chains<'a> {
    type Item = &'a [f64];

    fn next(&mut self) -> Option<&'a [f64]> {
        let mut pieces = Pieces(self.0);
        let chain = pieces.next();
        self.0 = pieces.0;
        chain
    }
}

fn add_piece(chain: &mut Vec<f64>, piece: &[f64]) {
    chain.push(piece.len() as f64);
    chain.extend_from_slice(piece);
}

#[derive(Default)]
struct Maker {
    out: Vec<f64>,
    open: Option<usize>,
}

impl Maker {
    fn add(&mut self, piece: &[f64]) {
        let start = *self.open.get_or_insert_with(|| {
            self.out.push(0.0);
            self.out.len() - 1
        });
        add_piece(&mut self.out, piece);
        self.out[start] = (self.out.len() - start - 1) as f64;
    }
}

pub fn chains_of_path(list: &[f64]) -> Vec<f64> {
    let mut maker = Maker::default();
    let (mut x, mut y, mut start) = (0.0, 0.0, (0.0, 0.0));
    for (code, n) in Commands(list) {
        if code == Z {
            if (x, y) != start {
                maker.add(&[x, y, start.0, start.1]);
            }
            maker.open = None;
            (x, y) = start;
            continue;
        }
        let end = (n[n.len() - 2], n[n.len() - 1]);
        match code {
            M => {
                maker.open = None;
                start = end;
            }
            L => maker.add(&[x, y, end.0, end.1]),
            Q => {
                let third = |from: f64, to: f64| from + (to - from) * 2.0 / 3.0;
                maker.add(&[
                    x,
                    y,
                    third(x, n[0]),
                    third(y, n[1]),
                    third(end.0, n[0]),
                    third(end.1, n[1]),
                    end.0,
                    end.1,
                ]);
            }
            C => maker.add(&[x, y, n[0], n[1], n[2], n[3], n[4], n[5]]),
            A => {
                let (mut from_x, mut from_y) = (x, y);
                arc_to_cubics(x, y, n, EIGHTH_OF_A_TURN, |[a, b, c, d, to_x, to_y]| {
                    maker.add(&[from_x, from_y, a, b, c, d, to_x, to_y]);
                    (from_x, from_y) = (to_x, to_y);
                });
            }
            _ => {}
        }
        (x, y) = end;
    }
    maker.out
}

#[derive(Default)]
struct Line(Vec<Point>);

impl Line {
    fn add(&mut self, x: f64, y: f64) {
        let p = point(round2(x), round2(y));
        if self.0.last() != Some(&p) {
            self.0.push(p);
        }
    }
}

pub fn chains_of_stroke(traced: &[f64]) -> Vec<f64> {
    let mut line = Line::default();
    for (code, n) in Commands(traced) {
        if code != C {
            line.add(n[0], n[1]);
            continue;
        }
        let Some(&from) = line.0.last() else { continue };
        let pieces = ceil(hypot(n[4] - from.x, n[5] - from.y)) as u32;
        for i in 1..=pieces {
            let t = i as f64 / pieces as f64;
            let u = 1.0 - t;
            let at = |a: f64, b: f64, c: f64, d: f64| {
                u * u * u * a + 3.0 * u * t * (u * b + t * c) + t * t * t * d
            };
            line.add(at(from.x, n[0], n[2], n[4]), at(from.y, n[1], n[3], n[5]));
        }
    }
    let mut maker = Maker::default();
    for pair in line.0.windows(2) {
        maker.add(&[pair[0].x, pair[0].y, pair[1].x, pair[1].y]);
    }
    maker.out
}

pub fn box_of(flat: &[f64]) -> [f64; 4] {
    let mut b = [
        f64::INFINITY,
        f64::INFINITY,
        f64::NEG_INFINITY,
        f64::NEG_INFINITY,
    ];
    for piece in Chains(flat).flat_map(Pieces) {
        for p in piece.as_chunks::<2>().0 {
            b = [
                b[0].min(p[0]),
                b[1].min(p[1]),
                b[2].max(p[0]),
                b[3].max(p[1]),
            ];
        }
    }
    b
}

fn split(piece: &[f64], t: f64) -> ([f64; 8], [f64; 8]) {
    let n = piece.len();
    let (mut left, mut right, mut level) = ([0.0; 8], [0.0; 8], [0.0; 8]);
    level[..n].copy_from_slice(piece);
    let mut size = n;
    while size > 0 {
        let done = n - size;
        left[done] = level[0];
        left[done + 1] = level[1];
        right[size - 2] = level[size - 2];
        right[size - 1] = level[size - 1];
        size -= 2;
        for i in 0..size {
            level[i] += (level[i + 2] - level[i]) * t;
        }
    }
    (left, right)
}

fn point_at(piece: &[f64], t: f64) -> Point {
    let left = split(piece, t).0;
    point(left[piece.len() - 2], left[piece.len() - 1])
}

fn part(piece: &[f64], low: f64, high: f64) -> [f64; 8] {
    let n = piece.len();
    let mut out = [0.0; 8];
    out[..n].copy_from_slice(piece);
    if low > 0.0 {
        out = split(&out[..n], low).1;
    }
    if high < 1.0 {
        out = split(&out[..n], (high - low) / (1.0 - low)).0;
    }
    out
}

const SAMPLES: u32 = 16;
const T_STEP: f64 = 0.001;

fn ranges_inside(piece: &[f64], center: Point, radius: f64, mut found: impl FnMut(f64, f64)) {
    if piece.len() == 4 {
        let from = point(piece[0], piece[1]);
        let d = point(piece[2], piece[3]) - from;
        let f = from - center;
        let a = d.dot(d);
        let b = f.dot(d);
        let root = sqrt(b * b - a * (f.dot(f) - radius * radius));
        let low = (-b - root) / a;
        let high = (-b + root) / a;
        if low < 1.0 && high > 0.0 {
            found(low.max(0.0), high.min(1.0));
        }
        return;
    }
    let near = |t: f64| (point_at(piece, t) - center).len() <= radius;
    let mut was = near(0.0);
    let mut from = 0.0;
    for i in 1..=SAMPLES {
        let is = near(i as f64 / SAMPLES as f64);
        if is == was {
            continue;
        }
        let mut low = (i - 1) as f64 / SAMPLES as f64;
        let mut high = i as f64 / SAMPLES as f64;
        while high - low > T_STEP {
            let middle = (low + high) / 2.0;
            if near(middle) == was {
                low = middle;
            } else {
                high = middle;
            }
        }
        if is {
            from = low;
        } else {
            found(from, high);
        }
        was = is;
    }
    if was {
        found(from, 1.0);
    }
}

fn ends_where_it_starts(chain: &[f64]) -> bool {
    let n = chain.len();
    round2(chain[1]) == round2(chain[n - 2]) && round2(chain[2]) == round2(chain[n - 1])
}

fn cut_one(chain: &[f64], center: Point, radius: f64, out: &mut Vec<f64>) -> bool {
    let mut parts: Vec<Vec<f64>> = Vec::new();
    let mut run: Vec<f64> = Vec::new();
    let mut start_is_kept = true;
    let mut touched = false;
    for (i, piece) in Pieces(chain).enumerate() {
        let mut from = 0.0;
        let mut inside = false;
        ranges_inside(piece, center, radius, |low, high| {
            inside = true;
            if i == 0 && from == 0.0 && low <= 0.0 {
                start_is_kept = false;
            }
            if low > from {
                add_piece(&mut run, &part(piece, from, low)[..piece.len()]);
            }
            if !run.is_empty() {
                parts.push(core::mem::take(&mut run));
            }
            from = high;
        });
        touched |= inside;
        if !inside {
            add_piece(&mut run, piece);
        } else if from < 1.0 {
            add_piece(&mut run, &part(piece, from, 1.0)[..piece.len()]);
        }
    }
    if !touched {
        return false;
    }
    if !run.is_empty() {
        match parts.first_mut() {
            Some(first) if start_is_kept && ends_where_it_starts(chain) => {
                run.extend_from_slice(first);
                *first = run;
            }
            _ => parts.push(run),
        }
    }
    for part in parts {
        add_piece(out, &part);
    }
    true
}

pub fn cut(flat: &[f64], center: Point, radius: f64) -> Option<Vec<f64>> {
    let mut out = Vec::with_capacity(flat.len() + 32);
    let mut touched = false;
    for chain in Chains(flat) {
        if cut_one(chain, center, radius, &mut out) {
            touched = true;
        } else {
            add_piece(&mut out, chain);
        }
    }
    touched.then_some(out)
}

fn rounded_line(chain: &[f64]) -> Vec<Point> {
    let mut line = Line::default();
    line.add(chain[1], chain[2]);
    for piece in Pieces(chain) {
        line.add(piece[2], piece[3]);
    }
    line.0
}

pub fn points_of(flat: &[f64]) -> Vec<f64> {
    let mut out = Vec::new();
    for chain in Chains(flat) {
        let line = rounded_line(chain);
        if line.len() > 1 {
            out.push(2.0 * line.len() as f64);
            for p in line {
                out.extend_from_slice(&[p.x, p.y]);
            }
        }
    }
    out
}

pub fn data_of(flat: &[f64]) -> Vec<u8> {
    let mut out = Vec::new();
    for chain in Chains(flat) {
        if Pieces(chain).all(|piece| piece.len() == 4) {
            let line = rounded_line(chain);
            if line.len() < 2 {
                continue;
            }
            let closed = line.first() == line.last();
            for (i, p) in line[..line.len() - closed as usize].iter().enumerate() {
                out.push(if i == 0 { b'M' } else { b'L' });
                write(&mut out, p.x, 2);
                out.push(b' ');
                write(&mut out, p.y, 2);
            }
            if closed {
                out.push(b'Z');
            }
        } else {
            let mut path = Path::default();
            path.push(M, &chain[1..3]);
            for piece in Pieces(chain) {
                path.push(if piece.len() == 4 { L } else { C }, &piece[2..]);
            }
            if ends_where_it_starts(chain) {
                path.push(Z, &[]);
            }
            out.extend_from_slice(&serialize_relative(&path.list));
        }
        out.push(b'\n');
    }
    out
}

pub fn is_flat(flat: &[f64]) -> bool {
    const FLAT_TOLERANCE: f64 = 1e-6;
    let points = || {
        Chains(flat)
            .flat_map(Pieces)
            .flat_map(|p| p.as_chunks::<2>().0)
    };
    let Some(first) = points().next() else {
        return true;
    };
    let offsets = || points().map(|p| point(p[0] - first[0], p[1] - first[1]));
    let mut far = point(0.0, 0.0);
    let mut length = 0.0;
    for offset in offsets() {
        let len = offset.len();
        if len > length {
            (far, length) = (offset, len);
        }
    }
    length == 0.0 || offsets().all(|p| (far.x * p.y - far.y * p.x).abs() / length <= FLAT_TOLERANCE)
}

pub fn nearest(piece: &[f64], p: Point) -> f64 {
    const STEPS: u32 = 16;
    let (mut low, mut high, mut best) = (0.0f64, 1.0f64, 0.0);
    for _ in 0..6 {
        let step = (high - low) / STEPS as f64;
        let mut near = f64::INFINITY;
        for i in 0..=STEPS {
            let t = low + step * i as f64;
            let away = (point_at(piece, t) - p).len();
            if away < near {
                (near, best) = (away, t);
            }
        }
        (low, high) = ((best - step).max(0.0), (best + step).min(1.0));
    }
    best
}
