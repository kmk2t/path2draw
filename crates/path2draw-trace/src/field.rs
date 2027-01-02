//! A drawing on paper as if the light on it were even and the paper white, and which pixels are off
//! the sheet.

use crate::ink::{Pixels, Rgb, quantile, tile_size};
use crate::morph::{Hull, Size};
use crate::pause::pause;
use alloc::vec;
use alloc::vec::Vec;
use libm::{cbrt, floor, pow, rint};
use path2draw::sort::sort;

pub struct Field {
    pub size: Size,
    /// The color of each pixel on white paper
    pub whitened: Vec<Rgb>,
    /// The same as Oklab: how light it is, and its color as `a` and `b`
    pub light: Vec<f32>,
    pub a: Vec<f32>,
    pub b: Vec<f32>,
    pub off_sheet: Vec<bool>,
}

type Tint = [f32; 3];

struct Surface {
    /// The side of a tile
    side: usize,
    tiles: Size,
    colors: Vec<Tint>,
    is_outside: Vec<bool>,
}

fn luma_of([r, g, b]: [f64; 3]) -> f64 {
    (r + 2.0 * g + b) / 4.0
}

/// The color of the paper in each tile, and whether the tile is mostly paper
async fn measure_tiles(pixels: &Pixels, side: usize, tiles: Size) -> (Vec<Tint>, Vec<bool>) {
    const PAPER_SHARE: f64 = 0.75;
    const MOSTLY_PAPER: f64 = 0.8;
    let Pixels { width, height, .. } = *pixels;
    let luma = |[r, g, b, _]: &[u8; 4]| (*r as usize + 2 * *g as usize + *b as usize) / 4;
    let (mut colors, mut is_mostly_paper) = (Vec::new(), Vec::new());
    for row in 0..tiles.height {
        for column in 0..tiles.width {
            let across = column * side..width.min((column + 1) * side);
            let own = || {
                let rows = row * side..height.min((row + 1) * side);
                rows.flat_map(|y| {
                    &pixels.data.as_chunks::<4>().0
                        [y * width + across.start..y * width + across.end]
                })
            };
            let mut histogram = [0_u32; 256];
            let mut count = 0;
            for color in own() {
                histogram[luma(color)] += 1;
                count += 1;
            }
            let light = quantile(&histogram, count, PAPER_SHARE);
            let middle = quantile(&histogram, count, 0.5);
            is_mostly_paper.push(middle as f64 >= light as f64 * MOSTLY_PAPER);
            let (mut sum, mut count) = ([0_u32; 3], 0);
            for color in own().filter(|color| luma(color) >= light) {
                (0..3).for_each(|c| sum[c] += color[c] as u32);
                count += 1;
            }
            colors.push(sum.map(|sum| (sum as f64 / count as f64) as f32));
        }
        pause().await;
    }
    (colors, is_mostly_paper)
}

/// The tile and the eight around it. `None` is beyond the border
fn around_3x3(tile: usize, tiles: Size) -> impl Iterator<Item = Option<usize>> {
    let Size { width, height } = tiles;
    let (x, y) = (tile % width, tile / width);
    (0..9).map(move |n| {
        // One more, so that it is never below 0
        let (across, down) = (x + n % 3, y + n / 3);
        let is_in = across > 0 && down > 0 && across <= width && down <= height;
        is_in.then(|| (down - 1) * width + across - 1)
    })
}

/// The color of the paper, and which tiles are paper
fn paper_tiles(colors: &[Tint], is_mostly_paper: &[bool], tiles: Size) -> ([f64; 3], Vec<bool>) {
    const SAME_TINT: f64 = 0.2;
    const DARKEST_PAPER: f64 = 0.4;
    const LEAST_PAPER_AROUND: usize = 5;
    let luma: Vec<f32> = colors
        .iter()
        .map(|color| luma_of(color.map(f64::from)) as f32)
        .collect();
    let mut brightest: Vec<usize> = (0..colors.len()).collect();
    sort(&mut brightest, |p, q| luma[*q].total_cmp(&luma[*p]));
    brightest.truncate((floor(colors.len() as f64 / 10.0 + 0.5) as usize).max(1));
    let paper = [0, 1, 2].map(|c| {
        let sum = brightest
            .iter()
            .fold(0.0, |sum, tile| sum + colors[*tile][c] as f64);
        sum / brightest.len() as f64
    });

    let is_like_paper = |(color, is_mostly_paper): (&Tint, &bool)| {
        let [r, g, b] = [0, 1, 2].map(|c| color[c] as f64 / paper[c].max(1.0));
        let strongest = r.max(g).max(b);
        let whole = if strongest == 0.0 { 1.0 } else { strongest };
        let tint = 1.0 - r.min(g).min(b) / whole;
        *is_mostly_paper && tint < SAME_TINT && strongest >= DARKEST_PAPER
    };
    let is_like_paper: Vec<bool> = colors
        .iter()
        .zip(is_mostly_paper)
        .map(is_like_paper)
        .collect();
    let is_paper = |tile: usize| {
        let near = around_3x3(tile, tiles);
        let alike = near.filter(|near| near.is_none_or(|near| is_like_paper[near]));
        is_like_paper[tile] && alike.count() >= LEAST_PAPER_AROUND
    };
    (paper, (0..colors.len()).map(is_paper).collect())
}

/// What is not inside the outline of the paper, and the tiles beside it
async fn off_the_sheet(is_paper: &[bool], tiles: Size) -> Vec<bool> {
    const PART_OF_SHEET: f64 = 0.02;
    let sheet = tiles.parts_of(is_paper, true, true).await;
    let largest = sheet.sizes.iter().copied().max().unwrap_or(0);
    let least = tiles.pixels() as f64 * PART_OF_SHEET;
    let place = |tile: usize| ((tile % tiles.width) as f64, (tile / tiles.width) as f64);
    let mut corners = Vec::new();
    for (tile, part) in sheet.label.iter().enumerate() {
        let size = sheet.sizes[*part as usize];
        if *part != 0 && (size == largest || size as f64 >= least) {
            let (x, y) = place(tile);
            corners.extend([(x, y), (x + 1.0, y), (x, y + 1.0), (x + 1.0, y + 1.0)]);
        }
    }
    let hull = Hull::around(corners);
    let is_off = |tile| {
        let (x, y) = place(tile);
        !hull.contains((x + 0.5, y + 0.5))
    };
    let is_off: Vec<bool> = (0..tiles.pixels()).map(is_off).collect();
    (0..tiles.pixels())
        .map(|tile| around_3x3(tile, tiles).flatten().any(|near| is_off[near]))
        .collect()
}

/// The color of the paper also where there is no paper to see, from the tiles around, and smooth
fn spread_from_paper(
    mut surface: Vec<Tint>,
    mut is_known: Vec<bool>,
    paper: [f64; 3],
    tiles: Size,
) -> Vec<Tint> {
    let mut waiting: Vec<usize> = (0..surface.len()).filter(|tile| !is_known[*tile]).collect();
    while !waiting.is_empty() {
        let mut filled = Vec::new();
        waiting.retain(|tile| {
            let (mut sum, mut count) = ([0.0; 3], 0);
            for near in around_3x3(*tile, tiles).flatten() {
                if is_known[near] {
                    (0..3).for_each(|c| sum[c] += surface[near][c] as f64);
                    count += 1;
                }
            }
            if count > 0 {
                filled.push((*tile, sum.map(|sum| (sum / count as f64) as f32)));
            }
            count == 0
        });
        if filled.is_empty() {
            for tile in &waiting {
                surface[*tile] = paper.map(|c| c as f32);
            }
            break;
        }
        for (tile, color) in filled {
            surface[tile] = color;
            is_known[tile] = true;
        }
    }
    let smooth = |tile: usize| {
        let (x, y) = (tile % tiles.width, tile / tiles.width);
        let near = [
            (x > 0).then(|| tile - 1),
            (x + 1 < tiles.width).then_some(tile + 1),
            (y > 0).then(|| tile - tiles.width),
            (y + 1 < tiles.height).then_some(tile + tiles.width),
        ];
        [0, 1, 2].map(|c| {
            let (mut sum, mut count) = (0.0, 2);
            for near in near.iter().flatten() {
                sum += surface[*near][c] as f64;
                count += 1;
            }
            ((2.0 * surface[tile][c] as f64 + sum) / count as f64) as f32
        })
    };
    (0..surface.len()).map(smooth).collect()
}

async fn surface_of_paper(pixels: &Pixels) -> Surface {
    let side = tile_size(pixels);
    let tiles = Size {
        width: pixels.width.div_ceil(side),
        height: pixels.height.div_ceil(side),
    };
    let (colors, is_mostly_paper) = measure_tiles(pixels, side, tiles).await;
    let (paper, is_paper) = paper_tiles(&colors, &is_mostly_paper, tiles);
    pause().await;
    let is_outside = off_the_sheet(&is_paper, tiles).await;
    Surface {
        side,
        tiles,
        colors: spread_from_paper(colors, is_paper, paper, tiles),
        is_outside,
    }
}

/// `flat`: the color of the paper when it is the same all over
pub async fn field_of(pixels: &Pixels, flat: Option<Rgb>) -> Field {
    let Pixels { width, height, .. } = *pixels;
    let Surface {
        side,
        tiles,
        colors,
        is_outside,
    } = match flat {
        Some(color) => Surface {
            side: width.max(height),
            tiles: Size {
                width: 1,
                height: 1,
            },
            colors: vec![color.map(f32::from)],
            is_outside: vec![false],
        },
        None => surface_of_paper(pixels).await,
    };
    let linear: Vec<f32> = (0..256)
        .map(|v| {
            let c = v as f64 / 255.0;
            let linear = if c <= 0.04045 {
                c / 12.92
            } else {
                pow((c + 0.055) / 1.055, 2.4)
            };
            linear as f32
        })
        .collect();
    let size = Size { width, height };
    let count = size.pixels();
    let mut field = Field {
        size,
        whitened: Vec::with_capacity(count),
        light: Vec::with_capacity(count),
        a: Vec::with_capacity(count),
        b: Vec::with_capacity(count),
        off_sheet: Vec::with_capacity(count),
    };
    let mut line = vec![[0.0_f32; 3]; tiles.width + 1];
    for (y, row) in pixels.data.as_chunks::<4>().0.chunks(width).enumerate() {
        let down = ((y as f64 + 0.5) / side as f64 - 0.5)
            .min(tiles.height as f64 - 1.0)
            .max(0.0);
        let above = down as usize;
        let under = (above + 1).min(tiles.height - 1);
        for (c, own) in line.iter_mut().enumerate() {
            let column = c.min(tiles.width - 1);
            let p = colors[above * tiles.width + column];
            let q = colors[under * tiles.width + column];
            *own = [0, 1, 2].map(|k| {
                let p = p[k] as f64;
                (p + (q[k] as f64 - p) * (down - above as f64)) as f32
            });
        }
        let tile_row = (y / side).min(tiles.height - 1) * tiles.width;
        for (x, color) in row.iter().enumerate() {
            let across = ((x as f64 + 0.5) / side as f64 - 0.5).max(0.0);
            let first = across as usize;
            let part = across - first as f64;
            let whitened = [0, 1, 2].map(|k| {
                let p = line[first][k] as f64;
                let paper = p + (line[first + 1][k] as f64 - p) * part;
                rint(color[k] as f64 * 255.0 / paper.max(1.0)) as u8
            });
            let [r, g, b] = whitened.map(|c| linear[c as usize] as f64);
            let l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
            let m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
            let s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
            let light = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
            let a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
            let b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
            field.whitened.push(whitened);
            field.light.push(light as f32);
            field.a.push(a as f32);
            field.b.push(b as f32);
            let column = (x / side).min(tiles.width - 1);
            field.off_sheet.push(is_outside[tile_row + column]);
        }
        pause().await;
    }
    field
}

impl Field {
    /// How strong the color is, whichever it is
    pub fn chroma(&self, at: usize) -> f64 {
        path2draw::geometry::num::hypot(self.a[at] as f64, self.b[at] as f64)
    }

    pub fn dark(&self, at: usize) -> f64 {
        1.0 - self.light[at] as f64
    }
}
