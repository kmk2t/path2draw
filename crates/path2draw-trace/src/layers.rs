//! A picture of several inks: the areas of each one, which go on under those above it.

use crate::areas::find_areas;
use crate::color::mean_colors;
use crate::ink::{Ink, Pixels, Rgb};
use crate::limits::Traced;
use crate::outline::find_outlines;
use crate::pause::pause;
use crate::pieces::{Fineness, Tracing};
use alloc::vec;
use alloc::vec::Vec;
use core::cmp::Reverse;
use path2draw::sort::sort;

pub const HALF_COVERED: u8 = 128;
pub const COVERED: u8 = 255;

/// Which inks each pixel has, by number from 1. At an edge it has two
pub struct Colored {
    pub first: Vec<u8>,
    pub second: Vec<u8>,
    /// How much of the pixel has the first one
    pub share_of_first: Vec<u8>,
    pub inks: usize,
}

impl Colored {
    pub fn colors(&self, pixels: &Pixels) -> Vec<Rgb> {
        let label = |at: usize| self.first[at] as usize;
        let is_sure = |at: usize| self.share_of_first[at] == COVERED;
        mean_colors(pixels, self.inks, label, is_sure)
    }

    /// The ink with the most pixels is at the bottom, and `top` above all
    fn bottom_first(&self, top: usize) -> Vec<usize> {
        let mut pixels = vec![0_u32; self.inks + 1];
        for label in &self.first {
            pixels[*label as usize] += 1;
        }
        let mut order: Vec<usize> = (1..=self.inks).collect();
        let place = |ink: usize| (ink == top, Reverse(pixels[ink]));
        sort(&mut order, |a, b| place(*a).cmp(&place(*b)));
        order
    }
}

/// Each pixel gets the label that most of the nine around it have. What has
/// label 0 is none, and stays so
pub async fn settled(first: Vec<u8>, labels: usize, width: usize, height: usize) -> Vec<u8> {
    let mut out = first.clone();
    let mut count = vec![0_u8; labels + 1];
    for y in 1..height.max(1) - 1 {
        for at in y * width + 1..((y + 1) * width).max(1) - 1 {
            if first[at] == 0 {
                continue;
            }
            count.fill(0);
            let mut best = first[at] as usize;
            count[best] = 1;
            for row in [at - width, at, at + width] {
                for label in &first[row - 1..=row + 1] {
                    let label = *label as usize;
                    count[label] += 1;
                    if label != 0 && count[label] > count[best] {
                        best = label;
                    }
                }
            }
            out[at] = best as u8;
        }
        pause().await;
    }
    out
}

/// `top`: the ink that is above the others, or 0
pub async fn trace_layers(
    colored: &Colored,
    colors: &[Rgb],
    (width, height): (usize, usize),
    fineness: Fineness,
    scale: f64,
    top: usize,
) -> Vec<Traced> {
    let Colored {
        first,
        second,
        share_of_first,
        inks,
    } = colored;
    let order = colored.bottom_first(top);
    let mut layer_of = vec![-1_i8; inks + 1];
    for (layer, ink) in order.iter().enumerate() {
        layer_of[*ink] = layer as i8;
    }
    let mut ink = Ink {
        level: vec![0; width * height],
        threshold: HALF_COVERED as f64,
    };
    let mut is_own = vec![false; width * height];
    let mut traced = Vec::new();
    for (layer, &color) in order.iter().enumerate() {
        for at in 0..first.len() {
            let layers = [first[at], second[at]].map(|label| layer_of[label as usize]);
            let share = share_of_first[at];
            let of_first = if layers[0] >= layer as i8 { share } else { 0 };
            let of_second = if layers[1] >= layer as i8 {
                255 - share
            } else {
                0
            };
            ink.level[at] = of_first + of_second;
            is_own[at] = layers[0] == layer as i8;
        }
        pause().await;
        let areas = find_areas(&ink, width, fineness.smallest, Some(&is_own)).await;
        let count = areas.pixels.len();
        if count < 2 {
            continue;
        }
        let size = (width, height);
        let outlines = find_outlines(&ink, &areas.label, count, size, fineness.smallest).await;
        let tracing = Tracing {
            ink: &ink,
            label: &areas.label,
            width,
            fineness,
            scale,
        };
        for (area, outlines) in outlines.iter().enumerate().skip(1) {
            let size = areas.pixels[area] as f64;
            let found = tracing.shapes_of_area(area, outlines, colors[color], layer, size);
            traced.extend(found.await);
        }
    }
    traced
}
