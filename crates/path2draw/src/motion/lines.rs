//! The lines of a path as lengths that can be walked along.

use crate::geometry::num::{hypot, write};
use crate::geometry::path::{self, C, Commands, M, Q, Z};
use alloc::vec::Vec;
use core::f64::consts::FRAC_PI_4;

/// The numbers of the points of a line or a curve, from its start: 4, 6 or 8
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Segment {
    numbers: [f64; 8],
    length: usize,
}

impl Segment {
    pub fn new(numbers: &[f64]) -> Self {
        let mut all = [0.0; 8];
        all[..numbers.len()].copy_from_slice(numbers);
        Segment {
            numbers: all,
            length: numbers.len(),
        }
    }

    pub fn numbers(&self) -> &[f64] {
        &self.numbers[..self.length]
    }

    pub fn cubic(&self) -> [f64; 8] {
        let [x0, y0, x1, y1, x2, y2, ..] = self.numbers;
        let curve = |cx: f64, cy: f64, x: f64, y: f64| {
            let third = |from: f64, to: f64| from + (to - from) * 2.0 / 3.0;
            [
                x0,
                y0,
                third(x0, cx),
                third(y0, cy),
                third(x, cx),
                third(y, cy),
                x,
                y,
            ]
        };
        match self.length {
            8 => self.numbers,
            6 => curve(x1, y1, x2, y2),
            _ => curve((x0 + x1) / 2.0, (y0 + y1) / 2.0, x1, y1),
        }
    }

    /// The parts before and after `t`
    pub fn split(&self, t: f64) -> [Segment; 2] {
        let mut level = *self;
        let (mut left, mut right) = (*self, *self);
        let count = self.length / 2;
        for i in 0..count {
            let end = 2 * (count - 1 - i);
            for axis in 0..2 {
                left.numbers[2 * i + axis] = level.numbers[axis];
                right.numbers[end + axis] = level.numbers[end + axis];
                for k in 0..count - 1 - i {
                    let (from, to) = (level.numbers[2 * k + axis], level.numbers[2 * k + 2 + axis]);
                    level.numbers[2 * k + axis] = from + (to - from) * t;
                }
            }
        }
        [left, right]
    }

    pub fn end(&self) -> [f64; 2] {
        [self.numbers[self.length - 2], self.numbers[self.length - 1]]
    }

    pub fn at(&self, t: f64) -> [f64; 2] {
        self.split(t)[0].end()
    }
}

/// What a pen draws without leaving the paper
#[derive(Clone, Debug)]
pub struct Line {
    pub segments: Vec<Segment>,
    /// How far along the line each step of each segment ends
    steps: Vec<Vec<f64>>,
    pub length: f64,
    pub is_closed: bool,
}

impl Line {
    fn new(segments: Vec<Segment>, is_closed: bool) -> Self {
        const STEPS: usize = 16;
        let mut length = 0.0;
        let steps = segments
            .iter()
            .map(|segment| {
                let [mut x, mut y] = [segment.numbers[0], segment.numbers[1]];
                let count = if segment.length > 4 { STEPS } else { 1 };
                let ends = (1..=count).map(|i| {
                    let [to_x, to_y] = segment.at(i as f64 / count as f64);
                    length += hypot(to_x - x, to_y - y);
                    [x, y] = [to_x, to_y];
                    length
                });
                ends.collect()
            })
            .collect();
        Line {
            segments,
            steps,
            length,
            is_closed,
        }
    }

    /// How far along the line each segment ends
    pub fn ends(&self) -> impl Iterator<Item = f64> {
        self.steps
            .iter()
            .map(|ends| ends.last().copied().unwrap_or(0.0))
    }

    /// The segments of the first `share` (0 to 1) of the line
    pub fn start(&self, share: f64) -> Vec<Segment> {
        let goal = self.length * share;
        let Some(last) = self.ends().position(|end| end >= goal) else {
            return self.segments.clone();
        };
        let ends = &self.steps[last];
        let step = ends.iter().position(|end| *end >= goal).unwrap_or(0);
        let before = match step {
            0 => self.ends().take(last).last().unwrap_or(0.0),
            _ => ends[step - 1],
        };
        let size = ends[step] - before;
        let in_step = (goal - before) / if size == 0.0 { 1.0 } else { size };
        let mut segments = self.segments[..last].to_vec();
        let share = (step as f64 + in_step) / ends.len() as f64;
        segments.push(self.segments[last].split(share)[0]);
        segments
    }

    pub fn write(&self, out: &mut Vec<u8>) {
        write_path(out, &self.segments);
        if self.is_closed {
            out.push(b'Z');
        }
    }
}

const DECIMALS: u32 = 3;

pub fn write_numbers(out: &mut Vec<u8>, numbers: &[f64]) {
    for (i, n) in numbers.iter().enumerate() {
        if i > 0 {
            out.push(b' ');
        }
        write(out, *n, DECIMALS);
    }
}

pub fn write_path(out: &mut Vec<u8>, segments: &[Segment]) {
    if let Some(first) = segments.first() {
        out.push(b'M');
        write_numbers(out, &first.numbers[..2]);
    }
    segments.iter().for_each(|segment| write_way(out, segment));
}

/// Without where it starts
pub fn write_way(out: &mut Vec<u8>, segment: &Segment) {
    out.push(match segment.length {
        4 => b'L',
        6 => b'Q',
        _ => b'C',
    });
    write_numbers(out, &segment.numbers()[2..]);
}

/// The lines of path data
pub fn lines_of(d: &[u8]) -> Vec<Line> {
    lines_in(&path::parse(d).0.list)
}

pub fn lines_in(list: &[f64]) -> Vec<Line> {
    let list = path::without_arcs(list, FRAC_PI_4);
    let mut lines = Vec::new();
    let mut segments: Vec<Segment> = Vec::new();
    let (mut start, mut at) = ([0.0; 2], [0.0; 2]);
    let mut end = |segments: &mut Vec<Segment>, is_closed| {
        if !segments.is_empty() {
            lines.push(Line::new(core::mem::take(segments), is_closed));
        }
    };
    for (code, numbers) in Commands(&list) {
        if code == Z {
            if at != start {
                segments.push(Segment::new(&[at[0], at[1], start[0], start[1]]));
            }
            end(&mut segments, true);
            at = start;
            continue;
        }
        let to = [numbers[numbers.len() - 2], numbers[numbers.len() - 1]];
        if code == M {
            end(&mut segments, false);
            start = to;
        } else {
            let count = match code {
                C => 8,
                Q => 6,
                _ => 4,
            };
            let mut all = [0.0; 8];
            all[..2].copy_from_slice(&at);
            all[2..count].copy_from_slice(numbers);
            segments.push(Segment::new(&all[..count]));
        }
        at = to;
    }
    end(&mut segments, false);
    lines
}
