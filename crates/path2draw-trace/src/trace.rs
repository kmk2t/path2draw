//! From a picture to shapes.

use crate::areas::find_areas;
use crate::color::mean_colors;
use crate::cutout::{self, Cutout};
use crate::drawings::trace_lineart;
use crate::ink::{Pixels, find_ink};
use crate::layers::trace_layers;
use crate::limits::{MOST_SHAPES, Traced, within_limit};
use crate::outline::find_outlines;
use crate::palette::find_colors;
use crate::pause::Task;
use crate::photo::find_photo_colors;
use crate::pieces::{Fineness, Tracing};
use alloc::vec::Vec;
use libm::pow;

pub const MOST_COLORS: usize = 16;

/// What a picture becomes
#[derive(Clone, Copy, PartialEq)]
pub enum Method {
    /// Filled areas: of one ink, or of each color
    Areas,
    /// Filled areas of a few colors, which cover the picture
    Photo,
    /// Lines with a width, and filled areas where it is painted
    Lineart,
}

pub struct Options {
    pub method: Method,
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
    if !(2..=MOST_COLORS).contains(&options.colors) {
        return None;
    }
    let pixels = picture_of(data, width, height)?;
    let Options {
        method,
        colors,
        detail,
        scale,
    } = options;
    let fineness = Fineness {
        smallest: pow(2.0, 4.0 * (1.0 - detail)),
        tolerance: 1.5 * pow(0.1, detail),
    };
    Some(Task::new(async move {
        let traced = match method {
            Method::Lineart => return trace_lineart(pixels, colors, fineness, scale).await,
            Method::Areas if colors == 2 => trace_one_ink(pixels, fineness, scale).await,
            _ => trace_inks(pixels, method == Method::Photo, colors, fineness, scale).await,
        };
        let mut kept = within_limit(traced, MOST_SHAPES);
        if kept.len() > 1 {
            kept.iter_mut().for_each(|shape| shape.group = Some(0));
        }
        kept
    }))
}

/// Cuts the drawings out of the paper, from the main one
pub fn cut_out(data: Vec<u8>, width: usize, height: usize) -> Option<Task<Vec<Cutout>>> {
    let pixels = picture_of(data, width, height)?;
    Some(Task::new(cutout::cut_out(pixels)))
}

fn picture_of(data: Vec<u8>, width: usize, height: usize) -> Option<Pixels> {
    let bytes = width.checked_mul(height)?.checked_mul(4)?;
    (bytes > 0 && data.len() == bytes).then_some(Pixels {
        data,
        width,
        height,
    })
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
        let size = areas.pixels[area] as f64;
        let found = tracing.shapes_of_area(area, outlines, colors[1], 0, size);
        traced.extend(found.await);
    }
    traced
}
