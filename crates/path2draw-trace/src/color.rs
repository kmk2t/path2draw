//! Colors as three numbers from 0 to 255.

use crate::ink::{Pixels, Rgb};
use alloc::vec;
use alloc::vec::Vec;
use libm::floor;

pub type Color = [f64; 3];

pub fn color_of([r, g, b]: Rgb) -> Color {
    [r as f64, g as f64, b as f64]
}

pub fn squared(a: Color, b: Color) -> f64 {
    let [r, g, b] = [0, 1, 2].map(|c| a[c] - b[c]);
    r * r + g * g + b * b
}

/// A mean of some pixels
#[derive(Clone, Copy, Default)]
pub struct Sum {
    pub count: f64,
    pub color: Color,
}

impl Sum {
    pub fn add(&mut self, Sum { count, color }: Sum) {
        self.count += count;
        (0..3).for_each(|c| self.color[c] += color[c]);
    }

    pub fn mean(&self) -> Color {
        self.color.map(|sum| sum / self.count)
    }

    /// Black when it is the mean of nothing
    pub fn rounded(&self) -> Rgb {
        let count = self.count.max(1.0);
        self.color.map(|sum| floor(sum / count + 0.5) as u8)
    }
}

/// The 32 x 32 x 32 boxes of alike colors: the number of the one that the color is in
pub fn box_of([r, g, b]: Rgb) -> usize {
    ((r as usize >> 3) << 10) | ((g as usize >> 3) << 5) | (b as usize >> 3)
}

pub const BOXES: usize = 32 * 32 * 32;

/// For each label from 0, the mean color of its pixels that are sure, or else of all of them. The
/// one of label 0, which is none, is black
pub fn mean_colors(
    pixels: &Pixels,
    labels: usize,
    label_at: impl Fn(usize) -> usize,
    is_sure: impl Fn(usize) -> bool,
) -> Vec<Rgb> {
    let mut sums = vec![[Sum::default(); 2]; labels + 1];
    for (at, [r, g, b, _]) in pixels.colors().enumerate() {
        let label = label_at(at);
        if label != 0 {
            let color = color_of([*r, *g, *b]);
            sums[label][is_sure(at) as usize].add(Sum { count: 1.0, color });
        }
    }
    let mean = |[unsure, sure]: &[Sum; 2]| if sure.count > 0.0 { sure } else { unsure }.rounded();
    sums.iter().map(mean).collect()
}
