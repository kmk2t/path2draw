//! What is ink and what is paper in a picture of one ink.

use crate::pause::pause;
use alloc::collections::BTreeMap;
use alloc::vec;
use alloc::vec::Vec;
use libm::{floor, rint};

/// The colors of a picture from the top left: red, green, blue and alpha of each pixel
#[derive(Clone)]
pub struct Pixels {
    pub data: Vec<u8>,
    pub width: usize,
    pub height: usize,
}

/// How much ink there is at each pixel, and from where on it counts
pub struct Ink {
    pub level: Vec<u8>,
    pub threshold: f64,
}

pub type Rgb = [u8; 3];

pub const LEAST_CONTRAST: usize = 24;

impl Pixels {
    pub fn colors(&self) -> impl Iterator<Item = &[u8; 4]> {
        self.data.as_chunks::<4>().0.iter()
    }

    pub fn color(&self, at: usize) -> Rgb {
        let [r, g, b, _] = self.data.as_chunks::<4>().0[at];
        [r, g, b]
    }
}

/// A picture that one can see through gets black or white behind it, whichever shows it better
pub fn lay_on_backdrop(pixels: &mut Pixels) {
    const SHARE_OF_DARK: f64 = 0.05;
    const LIGHT: u8 = 170;
    let (mut seen, mut dark, mut is_opaque) = (0, 0, true);
    for &[r, g, b, alpha] in pixels.colors() {
        is_opaque &= alpha == 255;
        if alpha >= 128 {
            seen += 1;
            dark += (r.min(g).min(b) < LIGHT) as u32;
        }
    }
    if is_opaque {
        return;
    }
    let is_light = (dark as f64) < seen as f64 * SHARE_OF_DARK;
    let backdrop = if is_light { 0.0 } else { 255.0 };
    for [colors @ .., alpha] in pixels.data.as_chunks_mut::<4>().0 {
        let alpha = *alpha as f64 / 255.0;
        if alpha < 1.0 {
            for color in colors {
                *color = rint(*color as f64 * alpha + backdrop * (1.0 - alpha)) as u8;
            }
        }
    }
}

/// How far the color is from another one in the channel where it is the farthest
pub fn apart_from(own: Rgb, other: Rgb) -> u8 {
    let [r, g, b] = [0, 1, 2].map(|c| own[c].abs_diff(other[c]));
    r.max(g).max(b)
}

/// The places of the pixels at the border
pub fn border_of(width: usize, height: usize) -> impl Iterator<Item = usize> {
    let across = (0..width).flat_map(move |x| [x, (height - 1) * width + x]);
    let down = (1..height.max(1) - 1).flat_map(move |y| [y * width, y * width + width - 1]);
    across.chain(down)
}

/// The color that most of the border has
pub fn flat_border(pixels: &Pixels) -> Option<Rgb> {
    const FLAT_SHARE: f64 = 0.6;
    const SAME_COLOR: u8 = 4;
    let border: Vec<Rgb> = border_of(pixels.width, pixels.height)
        .map(|at| pixels.color(at))
        .collect();
    let mut counts = BTreeMap::new();
    let (mut most, mut color) = (0, [255; 3]);
    for own in &border {
        let count = counts.entry(*own).or_insert(0);
        *count += 1;
        if *count > most {
            (most, color) = (*count, *own);
        }
    }
    let same = border
        .iter()
        .filter(|own| apart_from(**own, color) <= SAME_COLOR);
    (same.count() as f64 >= border.len() as f64 * FLAT_SHARE).then_some(color)
}

/// The brightness that parts the two kinds of pixels best (Otsu)
fn otsu_threshold(histogram: &[u32; 256]) -> f64 {
    let (mut total, mut sum) = (0.0, 0.0);
    for (v, count) in histogram.iter().enumerate() {
        total += *count as f64;
        sum += v as f64 * *count as f64;
    }
    let (mut below, mut sum_below, mut best, mut from, mut to) = (0.0, 0.0, 0.0, 0, 0);
    for (v, count) in histogram.iter().enumerate() {
        below += *count as f64;
        sum_below += v as f64 * *count as f64;
        if below == 0.0 || below == total {
            continue;
        }
        let apart = sum_below / below - (sum - sum_below) / (total - below);
        let between = below * (total - below) * apart * apart;
        if between > best {
            (best, from) = (between, v);
        }
        if between == best {
            to = v;
        }
    }
    (from + to + 1) as f64 / 2.0
}

async fn ink_on_flat(pixels: &Pixels, color: Rgb) -> Option<Ink> {
    let mut level = Vec::with_capacity(pixels.width * pixels.height);
    let mut histogram = [0; 256];
    for row in pixels.data.as_chunks::<4>().0.chunks(pixels.width) {
        for &[r, g, b, _] in row {
            let apart = apart_from([r, g, b], color);
            level.push(apart);
            histogram[apart as usize] += 1;
        }
        pause().await;
    }
    let most = histogram.iter().rposition(|count| *count > 0);
    if most.is_none_or(|most| most < LEAST_CONTRAST) {
        return None;
    }
    let threshold = otsu_threshold(&histogram).max(LEAST_CONTRAST as f64 / 2.0);
    Some(Ink { level, threshold })
}

pub fn is_mostly_light(pixels: &Pixels) -> bool {
    let sum = |[r, g, b, _]: &[u8; 4]| *r as u32 + *g as u32 + *b as u32;
    let light = pixels.colors().filter(|color| sum(color) > 3 * 128).count();
    light * 8 > pixels.data.len()
}

/// Smooth, so that the grain of the paper does not count
async fn brightness(pixels: &Pixels) -> Vec<u8> {
    let Pixels { width, height, .. } = *pixels;
    let value = |&[r, g, b, _]: &[u8; 4]| {
        let darkest = r.min(g).min(b) as u32;
        ((2 * darkest + r as u32 + 2 * g as u32 + b as u32 + 3) / 6) as u8
    };
    let mut raw: Vec<u8> = pixels.colors().map(value).collect();
    pause().await;
    let mut across = Vec::with_capacity(raw.len());
    for row in raw.chunks(width) {
        for x in 0..width {
            let left = row[x.saturating_sub(1)] as u16;
            let right = row[(x + 1).min(width - 1)] as u16;
            across.push(left + 2 * row[x] as u16 + right);
        }
        pause().await;
    }
    for (y, row) in raw.chunks_mut(width).enumerate() {
        let of = |y: usize| &across[y * width..(y + 1) * width];
        let (above, middle, under) = (of(y.saturating_sub(1)), of(y), of((y + 1).min(height - 1)));
        for (x, own) in row.iter_mut().enumerate() {
            *own = ((above[x] + 2 * middle[x] + under[x]) >> 4) as u8;
        }
        pause().await;
    }
    raw
}

struct Tiles {
    columns: usize,
    rows: usize,
    paper: Vec<f32>,
    ink_is_lighter: bool,
}

const TILES_ALONG: f64 = 128.0;
const SMALLEST_TILE: f64 = 8.0;

/// The first value that this share of all is not above
pub fn quantile<T: Copy + Into<f64>>(histogram: &[T], count: usize, share: f64) -> usize {
    let mut left = count as f64 * share;
    let found = histogram.iter().position(|n| {
        left -= (*n).into();
        left <= 0.0
    });
    found.unwrap_or(0)
}

/// The side of a tile
pub fn tile_size(pixels: &Pixels) -> usize {
    let long = pixels.width.max(pixels.height) as f64;
    floor(long / TILES_ALONG + 0.5).max(SMALLEST_TILE) as usize
}

async fn measure_tiles(
    value: &[u8],
    (width, height): (usize, usize),
    size: usize,
    may_be_lighter: bool,
) -> Tiles {
    const PAPER_SHARE: f64 = 0.9;
    let (columns, rows) = (width.div_ceil(size), height.div_ceil(size));
    let (mut lightest, mut darkest) = (Vec::new(), Vec::new());
    let mut light_ink_evidence = 0.0;
    for row in 0..rows {
        for column in 0..columns {
            let mut histogram = [0_u32; 256];
            let mut count = 0;
            for y in row * size..height.min((row + 1) * size) {
                let of_row = &value[y * width..(y + 1) * width];
                for own in &of_row[column * size..width.min((column + 1) * size)] {
                    histogram[*own as usize] += 1;
                    count += 1;
                }
            }
            let at = |share| quantile(&histogram, count, share) as f64;
            let light = at(PAPER_SHARE);
            let dark = at(1.0 - PAPER_SHARE);
            lightest.push(light as f32);
            darkest.push(dark as f32);
            light_ink_evidence += light + dark - (at(0.5) + at(0.5 + 1.0 / count as f64));
        }
        pause().await;
    }
    let ink_is_lighter = may_be_lighter && light_ink_evidence > 0.0;
    let paper = if ink_is_lighter {
        darkest.iter().map(|v| 255.0 - v).collect()
    } else {
        lightest
    };
    Tiles {
        columns,
        rows,
        paper,
        ink_is_lighter,
    }
}

impl Tiles {
    fn around(&self, at: usize) -> impl Iterator<Item = usize> + use<> {
        let Tiles { columns, rows, .. } = *self;
        let (x, y) = (at % columns, at / columns);
        let left = (x > 0).then(|| at - 1);
        let right = (x + 1 < columns).then_some(at + 1);
        let above = (y > 0).then(|| at - columns);
        let under = (y + 1 < rows).then_some(at + columns);
        [left, right, above, under].into_iter().flatten()
    }

    /// The paper under the ink too: it goes from the brightest tile to its neighbors, and where one
    /// is suddenly darker, there is ink on it
    fn spread_paper(&self) -> Vec<f32> {
        const STILL_PAPER: f64 = 0.8;
        let paper = &self.paper;
        let mut surface = vec![0.0_f32; paper.len()];
        let mut before = vec![0.0_f32; paper.len()];
        let mut is_darker = vec![false; paper.len()];
        // By the brightness of the surface there
        let mut waiting: Vec<Vec<usize>> = vec![Vec::new(); 256];
        let most = paper.iter().copied().fold(0.0, f32::max);
        let first = paper.iter().position(|own| *own == most).unwrap_or(0);
        surface[first] = most.max(1.0);
        before[first] = most;
        let mut brightest = surface[first] as usize;
        waiting[brightest].push(first);
        while brightest > 0 {
            let Some(at) = waiting[brightest].pop() else {
                brightest -= 1;
                continue;
            };
            let from = surface[at];
            for next in self.around(at) {
                if surface[next] != 0.0 {
                    continue;
                }
                let own = paper[next];
                is_darker[next] = (own as f64) < from.max(before[at]) as f64 * STILL_PAPER;
                surface[next] = if is_darker[next] { from } else { own }.max(1.0);
                before[next] = from;
                let level = surface[next] as usize;
                waiting[level].push(next);
                brightest = brightest.max(level);
            }
        }
        self.restore_shadows(&mut surface, &is_darker);
        surface
    }

    /// What is dark up to the border is a shadow, and no ink
    fn restore_shadows(&self, surface: &mut [f32], is_darker: &[bool]) {
        const DARKEST_SHADOW: f64 = 0.4;
        let paper = &self.paper;
        let in_shadow: Vec<bool> = (0..paper.len())
            .map(|at| is_darker[at] && paper[at] as f64 >= surface[at] as f64 * DARKEST_SHADOW)
            .collect();
        let mut is_reached = vec![false; paper.len()];
        let is_at_border = |at: &usize| self.around(*at).count() < 4;
        let mut waiting: Vec<usize> = (0..paper.len())
            .filter(|at| in_shadow[*at] && is_at_border(at))
            .collect();
        while let Some(at) = waiting.pop() {
            if !core::mem::replace(&mut is_reached[at], true) {
                surface[at] = paper[at];
                let others = self.around(at);
                waiting.extend(others.filter(|next| in_shadow[*next] && !is_reached[*next]));
            }
        }
    }
}

/// Where the brightness changes the most, there is an edge of the ink: the level in its middle
async fn threshold_at_edges(level: &[u8], width: usize, height: usize) -> f64 {
    const GRAINS: usize = 7;
    let mut counts = [0_u32; 511];
    let mut levels = [0.0_f64; 511];
    for y in 1..height.max(1) - 1 {
        for at in y * width + 1..((y + 1) * width).max(1) - 1 {
            let across = level[at + 1].abs_diff(level[at - 1]) as usize;
            let down = level[at + width].abs_diff(level[at - width]) as usize;
            counts[across + down] += 1;
            levels[across + down] += level[at] as f64;
        }
        pause().await;
    }
    let mut half = (width * height) as f64 / 2.0;
    let grain = counts.iter().position(|count| {
        half -= *count as f64;
        half <= 0.0
    });
    // With a border of most of the picture, nothing is found, which counts as no grain
    let least = LEAST_CONTRAST.max(grain.unwrap_or(0) * GRAINS);
    let (mut weight, mut sum) = (0.0, 0.0);
    for step in least..counts.len() {
        let square = (step * step) as f64;
        weight += square * counts[step] as f64;
        sum += square * levels[step];
    }
    if weight == 0.0 { 0.0 } else { sum / weight }
}

/// Gives also whether the ink is lighter than the paper. `papers` gets how light the paper is at each
/// pixel, or how dark when the ink is lighter
pub async fn ink_on_paper(
    pixels: &Pixels,
    may_be_lighter: bool,
    mut papers: Option<&mut Vec<u8>>,
) -> Option<(Ink, bool)> {
    let Pixels { width, height, .. } = *pixels;
    let mut value = brightness(pixels).await;
    let size = tile_size(pixels);
    let tiles = measure_tiles(&value, (width, height), size, may_be_lighter).await;
    if tiles.ink_is_lighter {
        value.iter_mut().for_each(|own| *own = 255 - *own);
    }
    let Tiles { columns, rows, .. } = tiles;
    let spread = tiles.spread_paper();
    let smooth = |(at, own): (usize, &f32)| {
        let (mut sum, mut count) = (*own as f64 * 2.0, 2);
        for near in tiles.around(at) {
            sum += spread[near] as f64;
            count += 1;
        }
        (sum / count as f64) as f32
    };
    let surface: Vec<f32> = spread.iter().enumerate().map(smooth).collect();
    let size = size as f64;
    let mut line = vec![0.0_f32; columns + 1];
    for (y, row) in value.chunks_mut(width).enumerate() {
        let down = ((y as f64 + 0.5) / size - 0.5)
            .min(rows as f64 - 1.0)
            .max(0.0);
        let above = down as usize;
        let under = (above + 1).min(rows - 1);
        for (c, own) in line.iter_mut().enumerate() {
            let column = c.min(columns - 1);
            let a = surface[above * columns + column] as f64;
            let b = surface[under * columns + column] as f64;
            *own = (a + (b - a) * (down - above as f64)) as f32;
        }
        for (x, own) in row.iter_mut().enumerate() {
            let across = ((x as f64 + 0.5) / size - 0.5).max(0.0);
            let first = across as usize;
            let a = line[first] as f64;
            let paper = a + (line[first + 1] as f64 - a) * (across - first as f64);
            if let Some(papers) = &mut papers {
                papers.push(paper as u8);
            }
            let value = *own as f64;
            *own = if value >= paper {
                0
            } else {
                (255.0 - 255.0 * value / paper) as u8
            };
        }
        pause().await;
    }
    let threshold = threshold_at_edges(&value, width, height).await;
    let ink = Ink {
        level: value,
        threshold,
    };
    (threshold >= LEAST_CONTRAST as f64 / 2.0).then_some((ink, tiles.ink_is_lighter))
}

/// `None` when the picture is all paper
pub async fn find_ink(pixels: &mut Pixels) -> Option<Ink> {
    lay_on_backdrop(pixels);
    pause().await;
    match flat_border(pixels) {
        Some(color) => ink_on_flat(pixels, color).await,
        None => {
            let found = ink_on_paper(pixels, !is_mostly_light(pixels), None).await;
            found.map(|(ink, _)| ink)
        }
    }
}
