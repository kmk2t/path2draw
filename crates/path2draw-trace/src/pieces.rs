//! An area as one path, or as several that overlap where its path would be too long.

use crate::curves::{LONGEST_PATH, path_of_outlines, with_fewer_points};
use crate::ink::{Ink, Rgb};
use crate::limits::Traced;
use crate::outline::find_outlines;
use alloc::string::String;
use alloc::vec;
use alloc::vec::Vec;
use path2draw::geometry::fit::{Point, point};
use path2draw::geometry::num::{ceil, floor};

/// How small a part still counts, in pixels, and how far a curve may be from the outline
#[derive(Clone, Copy)]
pub struct Fineness {
    pub smallest: f64,
    pub tolerance: f64,
}

pub struct Tracing<'a> {
    pub ink: &'a Ink,
    pub label: &'a [u32],
    pub width: usize,
    pub fineness: Fineness,
    pub scale: f64,
}

/// From the left and the top to the right and the bottom, in whole pixels
#[derive(Clone, Copy)]
struct Part {
    from: [usize; 2],
    to: [usize; 2],
}

fn around(outlines: &[Vec<Point>]) -> Part {
    let mut from = [f64::INFINITY; 2];
    let mut to = [0.0_f64; 2];
    for p in outlines.iter().flatten() {
        from = [from[0].min(p.x), from[1].min(p.y)];
        to = [to[0].max(p.x), to[1].max(p.y)];
    }
    Part {
        from: from.map(|n| floor(n) as usize),
        to: to.map(|n| ceil(n) as usize),
    }
}

impl Part {
    /// Cut along the longer side
    fn split(self, parts: usize) -> impl DoubleEndedIterator<Item = Part> {
        const OVERLAP: usize = 8;
        let Part { from, to } = self;
        let is_wide = to[0] - from[0] > to[1] - from[1];
        let side = !is_wide as usize;
        let (first, last) = (from[side], to[side]);
        let cut = move |n: usize| {
            let along = (last - first) as f64 * n as f64 / parts as f64;
            floor(first as f64 + along + 0.5) as usize
        };
        (0..parts).map(move |n| {
            let mut part = self;
            let overlap = if n > 0 { OVERLAP } else { 0 };
            part.from[side] = cut(n).saturating_sub(overlap).max(first);
            part.to[side] = cut(n + 1);
            part
        })
    }
}

impl Tracing<'_> {
    async fn outlines_inside(&self, area: u32, Part { from, to }: Part) -> Vec<Vec<Point>> {
        let [left, top] = from;
        let (across, down) = (to[0] - left, to[1] - top);
        let mut level = Vec::with_capacity(across * down);
        let mut label = Vec::with_capacity(across * down);
        for y in top..to[1] {
            let row = y * self.width + left..y * self.width + to[0];
            level.extend_from_slice(&self.ink.level[row.clone()]);
            let of_row = self.label[row].iter();
            label.extend(of_row.map(|own| (*own == area) as u32));
        }
        let ink = Ink {
            level,
            threshold: self.ink.threshold,
        };
        let smallest = self.fineness.smallest;
        let found = find_outlines(&ink, &label, 2, (across, down), smallest).await;
        let mut outlines = found.into_iter().nth(1).unwrap_or_default();
        let by = point(left as f64, top as f64);
        for p in outlines.iter_mut().flatten() {
            *p = *p + by;
        }
        outlines
    }

    async fn path_of(&self, outlines: &[Vec<Point>], coarser: usize) -> String {
        let fewer = outlines
            .iter()
            .map(|outline| with_fewer_points(outline, coarser / 2));
        let tolerance = self.fineness.tolerance * coarser as f64;
        path_of_outlines(fewer, tolerance, self.scale).await
    }

    pub async fn shapes_of_area(
        &self,
        area: usize,
        outlines: &[Vec<Point>],
        color: Rgb,
        layer: usize,
        size: f64,
    ) -> Vec<Traced> {
        let first = outlines.first().and_then(|outline| outline.first());
        let start = first.copied().unwrap_or(point(0.0, 0.0));
        let paths = self.paths_of_area(area as u32, outlines).await;
        let shape = |d| Traced {
            d,
            color,
            line_width: None,
            group: None,
            layer,
            size,
            start,
        };
        paths.into_iter().map(shape).collect()
    }

    async fn paths_of_area(&self, area: u32, outlines: &[Vec<Point>]) -> Vec<String> {
        const COARSEST: usize = 8;
        const WORTH_IT: f64 = 0.8;
        const WELL_FILLED: f64 = 0.9 * LONGEST_PATH as f64;
        let mut coarser = 1;
        let mut whole = self.path_of(outlines, coarser).await;
        while whole.len() > LONGEST_PATH && coarser < COARSEST {
            let next = self.path_of(outlines, coarser * 2).await;
            if next.len() as f64 > whole.len() as f64 * WORTH_IT {
                break;
            }
            whole = next;
            coarser *= 2;
        }
        if whole.len() <= LONGEST_PATH {
            return vec![whole];
        }
        let parts_of = |length: usize| ceil(length as f64 / WELL_FILLED) as usize;
        let mut pieces = Vec::new();
        // The next one is the last
        let mut waiting: Vec<Part> = around(outlines)
            .split(parts_of(whole.len()))
            .rev()
            .collect();
        while let Some(part) = waiting.pop() {
            let outlines = self.outlines_inside(area, part).await;
            let d = self.path_of(&outlines, coarser).await;
            if d.len() > LONGEST_PATH {
                waiting.extend(part.split(parts_of(d.len())).rev());
            } else if !d.is_empty() {
                pieces.push(d);
            }
        }
        pieces
    }
}
