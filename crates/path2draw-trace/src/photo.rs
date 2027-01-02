//! The few colors that a photo becomes.

use crate::color::{BOXES, Color, Sum, box_of, color_of};
use crate::ink::{Pixels, lay_on_backdrop};
use crate::layers::{COVERED, Colored, HALF_COVERED};
use crate::palette::nearest_of;
use crate::pause::pause;
use alloc::vec;
use alloc::vec::Vec;
use libm::{rint, sqrt};

/// An eye sees a change of green best
fn squared_to_eye(a: Color, b: Color) -> f64 {
    let [r, g, b] = [0, 1, 2].map(|c| a[c] - b[c]);
    2.0 * (r * r) + 4.0 * (g * g) + 3.0 * (b * b)
}

/// Takes the grain out, but leaves the edges
async fn even_out(pixels: &mut Pixels) {
    const ALIKE: u32 = 40;
    let Pixels { width, height, .. } = *pixels;
    for reach in [1, 2] {
        let from = pixels.data.as_chunks::<4>().0;
        let mut to = Vec::with_capacity(pixels.data.len());
        for (at, own) in from.iter().enumerate() {
            let (x, y) = (at % width, at / width);
            if x == 0 {
                pause().await;
            }
            let (mut sum, mut count) = ([0_u32; 3], 0);
            for down in [y.wrapping_sub(reach), y, y + reach] {
                if down >= height {
                    continue;
                }
                for across in [x.wrapping_sub(reach), x, x + reach] {
                    if across >= width {
                        continue;
                    }
                    let near = from[down * width + across];
                    let apart: u32 = (0..3).map(|c| near[c].abs_diff(own[c]) as u32).sum();
                    if apart <= ALIKE {
                        (0..3).for_each(|c| sum[c] += near[c] as u32);
                        count += 1;
                    }
                }
            }
            let [r, g, b] = sum.map(|sum| rint(sum as f64 / count as f64) as u8);
            to.extend_from_slice(&[r, g, b, own[3]]);
        }
        pixels.data = to;
    }
}

fn bins_of(pixels: &Pixels) -> Vec<(Color, f64)> {
    let mut sums = vec![Sum::default(); BOXES];
    for [r, g, b, _] in pixels.colors() {
        let own = [*r, *g, *b];
        sums[box_of(own)].add(Sum {
            count: 1.0,
            color: color_of(own),
        });
    }
    let used = sums.iter().filter(|sum| sum.count > 0.0);
    used.map(|sum| (sum.mean(), sum.count)).collect()
}

async fn palette_of(pixels: &Pixels, most: usize) -> Vec<Color> {
    const ROUNDS: usize = 10;
    let bins = bins_of(pixels);
    pause().await;
    let (mut next, mut count) = bins[0];
    for bin in &bins {
        if bin.1 > count {
            (next, count) = *bin;
        }
    }
    let mut palette = vec![next];
    let mut to_nearest = vec![f64::INFINITY; bins.len()];
    while palette.len() < most {
        let last = next;
        let mut most_worth = 0.0;
        for ((color, count), to_nearest) in bins.iter().zip(&mut to_nearest) {
            *to_nearest = to_nearest.min(squared_to_eye(*color, last));
            let worth = sqrt(*count) * *to_nearest;
            if worth > most_worth {
                (next, most_worth) = (*color, worth);
            }
        }
        if most_worth == 0.0 {
            break;
        }
        palette.push(next);
        pause().await;
    }
    for _ in 0..ROUNDS {
        let mut groups = vec![Sum::default(); palette.len()];
        for (color, count) in &bins {
            groups[nearest_of(&palette, *color, squared_to_eye)].add(Sum {
                count: *count,
                color: color.map(|c| c * count),
            });
        }
        let used = groups.iter().filter(|group| group.count > 0.0);
        palette = used.map(Sum::mean).collect();
        pause().await;
    }
    palette
}

/// Each pixel gets the label that most of the nine around it have
async fn settled(first: Vec<u8>, labels: usize, width: usize, height: usize) -> Vec<u8> {
    let mut out = first.clone();
    let mut count = vec![0_u8; labels + 1];
    for y in 1..height.max(1) - 1 {
        for at in y * width + 1..((y + 1) * width).max(1) - 1 {
            count.fill(0);
            let mut best = first[at] as usize;
            count[best] = 1;
            for row in [at - width, at, at + width] {
                for label in &first[row - 1..=row + 1] {
                    let label = *label as usize;
                    count[label] += 1;
                    if count[label] > count[best] {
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

pub async fn find_photo_colors(pixels: &mut Pixels, colors: usize) -> Colored {
    let Pixels { width, height, .. } = *pixels;
    lay_on_backdrop(pixels);
    let original = pixels.data.clone();
    even_out(pixels).await;
    let palette = palette_of(pixels, colors).await;
    // By the first 6 bits of each part of a color, the label, or 0 when it is not known yet
    let mut known = vec![0_u8; 64 * 64 * 64];
    let mut nearest = Vec::with_capacity(width * height);
    for (at, &[r, g, b, _]) in pixels.colors().enumerate() {
        let key = (r as usize >> 2) << 12 | (g as usize >> 2) << 6 | b as usize >> 2;
        if known[key] == 0 {
            let color = color_of([r, g, b]);
            known[key] = nearest_of(&palette, color, squared_to_eye) as u8 + 1;
        }
        nearest.push(known[key]);
        if at % width == 0 {
            pause().await;
        }
    }

    let first = settled(nearest, palette.len(), width, height).await;
    let mut second = first.clone();
    let mut share_of_first = vec![COVERED; first.len()];
    for y in 1..height.max(1) - 1 {
        for at in y * width + 1..((y + 1) * width).max(1) - 1 {
            let own = first[at];
            let around = [at - 1, at + 1, at - width, at + width];
            let Some(other) = around.into_iter().find(|near| first[*near] != own) else {
                continue;
            };
            second[at] = first[other];
            let color = color_of(pixels.color(at));
            let to = |label: u8| sqrt(squared_to_eye(palette[label as usize - 1], color));
            let (to_own, to_other) = (to(own), to(second[at]));
            let both = to_own + to_other;
            let share = to_other / if both == 0.0 { 1.0 } else { both };
            share_of_first[at] =
                (COVERED as f64 * share).clamp(HALF_COVERED as f64, COVERED as f64 - 1.0) as u8;
        }
        pause().await;
    }
    pixels.data = original;
    Colored {
        first,
        second,
        share_of_first,
        inks: palette.len(),
    }
}
