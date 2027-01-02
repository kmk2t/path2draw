//! From a picture to shapes.

use crate::areas::find_areas;
use crate::color::mean_colors;
use crate::ink::{Pixels, find_ink};
use crate::layers::trace_layers;
use crate::limits::{Traced, within_limit};
use crate::outline::find_outlines;
use crate::palette::find_colors;
use crate::pause::Task;
use crate::photo::find_photo_colors;
use crate::pieces::{Fineness, Tracing};
use alloc::vec::Vec;
use libm::pow;

const MOST_SHAPES: usize = 500;

pub const MOST_COLORS: usize = 16;

pub struct Options {
    pub is_photo: bool,
    /// How many colors there are with the paper, from 2 to `MOST_COLORS`
    pub colors: usize,
    /// From 0 to 1: how small a part still counts, and how near the curves are
    pub detail: f64,
    /// How much larger the shapes are than the pixels
    pub scale: f64,
}

/// `data`: red, green, blue and alpha of each pixel from the top left. `None` when its length is not
/// that of the size, or there are too few or too many colors
pub fn trace(
    data: Vec<u8>,
    width: usize,
    height: usize,
    options: Options,
) -> Option<Task<Vec<Traced>>> {
    let bytes = width.checked_mul(height)?.checked_mul(4)?;
    if bytes == 0 || data.len() != bytes || !(2..=MOST_COLORS).contains(&options.colors) {
        return None;
    }
    let pixels = Pixels {
        data,
        width,
        height,
    };
    let Options {
        is_photo,
        colors,
        detail,
        scale,
    } = options;
    let fineness = Fineness {
        smallest: pow(2.0, 4.0 * (1.0 - detail)),
        tolerance: 1.5 * pow(0.1, detail),
    };
    Some(Task::new(async move {
        let traced = if colors == 2 && !is_photo {
            trace_one_ink(pixels, fineness, scale).await
        } else {
            trace_inks(pixels, is_photo, colors, fineness, scale).await
        };
        within_limit(traced, MOST_SHAPES)
    }))
}

/// A photo has more pixels than a drawing needs, and grain
fn fineness_of_photo(of: Fineness, width: usize, height: usize) -> Fineness {
    const FULL_SIZE: f64 = 1000.0;
    let size = (width.max(height) as f64 / FULL_SIZE).min(1.0);
    let least_of_largest_color = (width * height) as f64 / MOST_COLORS as f64;
    let larger = (24.0 * (size * size)).max(1.0);
    Fineness {
        smallest: (of.smallest * larger).min(least_of_largest_color),
        tolerance: of.tolerance * (3.0 * size).max(1.0),
    }
}

async fn trace_inks(
    mut pixels: Pixels,
    is_photo: bool,
    colors: usize,
    fineness: Fineness,
    scale: f64,
) -> Vec<Traced> {
    let size = (pixels.width, pixels.height);
    let (colored, fineness) = if is_photo {
        let colored = find_photo_colors(&mut pixels, colors).await;
        (colored, fineness_of_photo(fineness, size.0, size.1))
    } else {
        let Some(found) = find_colors(pixels, colors, fineness.smallest).await else {
            return Vec::new();
        };
        pixels = found.1;
        (found.0, fineness)
    };
    let colors = colored.colors(&pixels);
    drop(pixels);
    trace_layers(&colored, &colors, size, fineness, scale, 0).await
}

async fn trace_one_ink(mut pixels: Pixels, fineness: Fineness, scale: f64) -> Vec<Traced> {
    const WELL_INSIDE: f64 = 1.5;
    let Some(ink) = find_ink(&mut pixels).await else {
        return Vec::new();
    };
    let Pixels { width, height, .. } = pixels;
    let areas = find_areas(&ink, width, fineness.smallest, None).await;
    if areas.pixels.len() < 2 {
        return Vec::new();
    }
    let colors = mean_colors(
        &pixels,
        1,
        |at| (areas.label[at] != 0) as usize,
        |at| ink.level[at] as f64 >= ink.threshold * WELL_INSIDE,
    );
    let size = (width, height);
    let count = areas.pixels.len();
    let outlines = find_outlines(&ink, &areas.label, count, size, fineness.smallest).await;
    let tracing = Tracing {
        ink: &ink,
        label: &areas.label,
        width,
        fineness,
        scale,
    };
    let mut traced = Vec::new();
    for (area, outlines) in outlines.iter().enumerate().skip(1) {
        for d in tracing.paths_of_area(area as u32, outlines).await {
            traced.push(Traced {
                d,
                color: colors[1],
                line_width: None,
                layer: 0,
                size: areas.pixels[area] as f64,
            });
        }
    }
    traced
}
