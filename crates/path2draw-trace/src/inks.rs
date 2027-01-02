//! The pens of a drawing on paper: one for each hue, and black.

use crate::color::{Sum, color_of};
use crate::field::Field;
use crate::ink::{Rgb, quantile};
use crate::layers::settled;
use crate::morph::Size;
use crate::pause::pause;
use alloc::vec;
use alloc::vec::Vec;
use libm::floor;
use path2draw::geometry::num::{TAU, atan2};
use path2draw::sort::sort;

pub struct Inked {
    /// The ink of each pixel, or 0
    pub label: Vec<u8>,
    pub level: Vec<u8>,
    /// By ink. The first is none
    pub colors: Vec<Rgb>,
    /// The ink that is black, or 0
    pub black: usize,
}

/// From this level on a pixel is ink
pub const INK_LEVEL: f64 = 80.0;
const HUES: usize = 120;

pub async fn score_ink(field: &Field) -> Vec<u8> {
    const CHROMA_OF_INK: f64 = 0.045;
    const DARKNESS_OF_INK: f64 = 0.2;
    let mut level = Vec::with_capacity(field.light.len());
    for at in 0..field.light.len() {
        if at % field.size.width == 0 {
            pause().await;
        }
        let chroma = field.chroma(at) / CHROMA_OF_INK;
        let score = chroma.max(field.dark(at) / DARKNESS_OF_INK) * INK_LEVEL;
        level.push(if field.off_sheet[at] { 0 } else { score as u8 });
    }
    level
}

/// How many hues it is from one to the other, the shorter way around
fn hues_between(one: usize, other: usize) -> usize {
    let apart = (one + HUES - other) % HUES;
    apart.min(HUES - apart)
}

fn hue_peaks(histogram: [f64; HUES], most: usize) -> Vec<usize> {
    const LEAST_SHARE: f64 = 0.01;
    const APART_HUES: usize = 28 * HUES / 360;
    const NEAR: usize = 5;
    const VALLEY: f64 = 0.6;
    let mut smooth = histogram;
    for _ in 0..3 {
        let from = smooth;
        for (i, own) in smooth.iter_mut().enumerate() {
            let sides = (from[(i + HUES - 1) % HUES], from[(i + 1) % HUES]);
            *own = (sides.0 + 2.0 * from[i] + sides.1) / 4.0;
        }
    }
    let total = smooth.iter().fold(0.0, |sum, v| sum + v);
    let mass_near = |i: usize| {
        let near = (i + HUES - NEAR..=i + HUES + NEAR).map(|i| smooth[i % HUES]);
        near.fold(0.0, |sum, v| sum + v)
    };
    let lowest = |from: usize, to: usize| {
        let count = (to + HUES - from) % HUES;
        let between = (from..from + count).map(|i| smooth[i % HUES]);
        between.fold(f64::INFINITY, f64::min)
    };
    let is_top = |i: &usize| {
        let own = smooth[*i];
        own > 0.0 && own >= smooth[(i + HUES - 1) % HUES] && own > smooth[(i + 1) % HUES]
    };
    let mut candidates: Vec<usize> = (0..HUES).filter(is_top).collect();
    sort(&mut candidates, |p, q| smooth[*q].total_cmp(&smooth[*p]));
    let mut peaks: Vec<usize> = Vec::new();
    for i in candidates {
        if peaks.len() >= most {
            break;
        }
        let is_own = |other: &usize| {
            hues_between(i, *other) > APART_HUES
                && lowest(*other, i).max(lowest(i, *other)) < smooth[i] * VALLEY
        };
        if mass_near(i) >= total * LEAST_SHARE && peaks.iter().all(is_own) {
            peaks.push(i);
        }
    }
    peaks
}

/// Of each ink, the mean of the stronger half of its pixels
async fn colors_of(field: &Field, label: &[u8], level: &[u8], inks: usize) -> Vec<Rgb> {
    let width = field.size.width;
    let mut levels = vec![[0_u32; 256]; inks + 1];
    for at in 0..label.len() {
        if at % width == 0 {
            pause().await;
        }
        if label[at] != 0 {
            levels[label[at] as usize][level[at] as usize] += 1;
        }
    }
    let median = |histogram: &[u32; 256]| {
        let count = histogram.iter().sum::<u32>();
        quantile(histogram, count as usize, 0.5)
    };
    let medians: Vec<usize> = levels.iter().map(median).collect();
    let mut sums = vec![Sum::default(); inks + 1];
    for at in 0..label.len() {
        if at % width == 0 {
            pause().await;
        }
        let own = label[at] as usize;
        if own != 0 && level[at] as usize >= medians[own] {
            sums[own].add(Sum {
                count: 1.0,
                color: color_of(field.whitened[at]),
            });
        }
    }
    sums.iter().map(Sum::rounded).collect()
}

/// `keep`: the areas that are large enough, where this is not 0
pub async fn label_inks(field: &Field, level: Vec<u8>, keep: &[u32], most_colors: usize) -> Inked {
    const ACHROMATIC: f64 = 0.03;
    const ACHROMATIC_PER_DARK: f64 = 0.12;
    const FEWEST_BLACK: f64 = 16.0;
    const SHARE_OF_BLACK: f64 = 0.002;
    let Size { width, height } = field.size;
    let is_black = |at: usize| field.chroma(at) < ACHROMATIC + ACHROMATIC_PER_DARK * field.dark(at);
    let hue = |at: usize| {
        let turn = atan2(field.b[at] as f64, field.a[at] as f64) / TAU;
        floor((turn - floor(turn)) * HUES as f64) as usize % HUES
    };
    let mut hues = [0.0; HUES];
    let (mut black_pixels, mut colored_pixels) = (0, 0);
    for at in 0..level.len() {
        if at % width == 0 {
            pause().await;
        }
        if keep[at] == 0 {
            continue;
        }
        if is_black(at) {
            black_pixels += 1;
        } else {
            colored_pixels += 1;
            hues[hue(at)] += field.chroma(at);
        }
    }
    let least_black = (black_pixels + colored_pixels) as f64 * SHARE_OF_BLACK;
    let has_black = black_pixels as f64 >= least_black.max(FEWEST_BLACK);
    let peaks = hue_peaks(hues, most_colors - has_black as usize);
    let has_black = has_black || peaks.is_empty();
    let black = if has_black { peaks.len() + 1 } else { 0 };
    let inks = peaks.len() + has_black as usize;

    let nearest_peak = |i: usize| {
        let peak = (0..peaks.len()).min_by_key(|n| hues_between(i, peaks[*n]));
        peak.map_or(black, |peak| peak + 1) as u8
    };
    let nearest_peak: Vec<u8> = (0..HUES).map(nearest_peak).collect();
    let mut raw = vec![0_u8; level.len()];
    for at in 0..level.len() {
        if at % width == 0 {
            pause().await;
        }
        if keep[at] != 0 {
            raw[at] = if peaks.is_empty() || is_black(at) {
                black.max(1) as u8
            } else {
                nearest_peak[hue(at)]
            };
        }
    }
    let label = settled(raw, inks, width, height).await;
    Inked {
        colors: colors_of(field, &label, &level, inks).await,
        label,
        level,
        black,
    }
}

/// What looks black only because it is faint: shadows and folds go, and small pieces at the edge of
/// a colored line get its color
pub async fn drop_faint_gray(inked: &mut Inked, field: &Field) {
    const FAINT_GRAY: f64 = 0.35;
    const SPECK_OF_COLOR: f64 = 0.00015;
    const TINTED: f64 = 0.035;
    const SHARE_OF_ONE_COLOR: f64 = 0.6;
    let Inked {
        label,
        black,
        colors,
        ..
    } = inked;
    let (black, inks) = (*black, colors.len());
    if black == 0 {
        return;
    }
    let Size { width, height } = field.size;
    let is_black: Vec<bool> = label.iter().map(|own| *own as usize == black).collect();
    let parts = field.size.parts_of(&is_black, true, true).await;
    let count = parts.sizes.len();
    let mut dark = vec![0.0; count];
    let mut chroma = vec![0.0; count];
    let mut touching = vec![0_u32; count * inks];
    for (at, part) in parts.label.iter().enumerate() {
        let (x, y) = (at % width, at / width);
        if x == 0 {
            pause().await;
        }
        let part = *part as usize;
        if part == 0 {
            continue;
        }
        dark[part] += field.dark(at);
        chroma[part] += field.chroma(at);
        let mut touch = |at: usize| touching[part * inks + label[at] as usize] += 1;
        if x > 0 {
            touch(at - 1);
        }
        if x + 1 < width {
            touch(at + 1);
        }
        if y > 0 {
            touch(at - width);
        }
        if y + 1 < height {
            touch(at + width);
        }
    }
    let speck = (width * height) as f64 * SPECK_OF_COLOR;
    let becomes = |part: usize| {
        let size = parts.sizes[part] as f64;
        let faint = (dark[part] < size * FAINT_GRAY).then_some(0);
        if size >= speck || chroma[part] < size * TINTED {
            return faint;
        }
        let touching = &touching[part * inks..(part + 1) * inks];
        let (mut most, mut others) = (0, 0);
        for (ink, own) in touching.iter().enumerate() {
            if ink == black {
                continue;
            }
            others += own;
            if ink != 0 && *own > touching[most] {
                most = ink;
            }
        }
        if most != 0 && touching[most] as f64 > others as f64 * SHARE_OF_ONE_COLOR {
            Some(most as u8)
        } else {
            faint
        }
    };
    let becomes: Vec<Option<u8>> = (0..count)
        .map(|part| if part > 0 { becomes(part) } else { None })
        .collect();
    for (own, part) in label.iter_mut().zip(&parts.label) {
        if let Some(to) = becomes[*part as usize] {
            *own = to;
        }
    }
}
