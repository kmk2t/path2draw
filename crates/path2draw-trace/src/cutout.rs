//! The drawings on a sheet, each cut out of the paper as a picture one can see through.

use crate::drawings::{Drawings, find_drawings};
use crate::ink::Pixels;
use crate::inks::INK_LEVEL;
use crate::pause::pause;
use alloc::vec;
use alloc::vec::Vec;
use libm::rint;

/// A part of the picture, and where its top left corner was
pub struct Cutout {
    pub left: usize,
    pub top: usize,
    pub pixels: Pixels,
}

const MOST_CUTOUTS: usize = 8;

pub async fn cut_out(pixels: Pixels) -> Vec<Cutout> {
    const COLORS: usize = 6;
    const SMALLEST: f64 = 4.0;
    const CLEAR_BELOW: f64 = 0.55 * INK_LEVEL;
    const SOLID_ABOVE: f64 = 1.5 * INK_LEVEL;
    const SOFT_EDGE: f64 = 2.0;
    const MARGIN: usize = 2;
    const LEAST_SHARE_OF_INK: f64 = 0.3;
    let Drawings {
        field,
        inked,
        mut objects,
    } = find_drawings(pixels, COLORS, SMALLEST).await;
    objects.kept.truncate(MOST_CUTOUTS);
    if objects.kept.is_empty() {
        return Vec::new();
    }
    let (width, height) = (field.size.width, field.size.height);
    let is_ink: Vec<bool> = inked.label.iter().map(|own| *own != 0).collect();
    let near = field.size.dilated(&is_ink, SOFT_EDGE).await;
    // From the left and the top to the right and the bottom
    let mut boxes = vec![[width, height, 0, 0]; objects.kept.len()];
    for at in 0..is_ink.len() {
        let (x, y) = (at % width, at / width);
        if x == 0 {
            pause().await;
        }
        let object = objects.object_at[at] as usize;
        let place = objects.kept.iter().position(|own| *own == object);
        if let Some(place) = place
            && is_ink[at]
        {
            let [left, top, right, bottom] = boxes[place];
            boxes[place] = [left.min(x), top.min(y), right.max(x), bottom.max(y)];
        }
    }
    let mut cutouts = Vec::new();
    for (object, [left, top, right, bottom]) in objects.kept.iter().zip(boxes) {
        let (left, top) = (left.saturating_sub(MARGIN), top.saturating_sub(MARGIN));
        let (right, bottom) = (right + 1 + MARGIN, bottom + 1 + MARGIN);
        let (right, bottom) = (right.min(width), bottom.min(height));
        let mut data = Vec::with_capacity((right - left) * (bottom - top) * 4);
        for y in top..bottom {
            for at in y * width + left..y * width + right {
                let level = inked.level[at] as f64;
                let alpha = (level - CLEAR_BELOW) / (SOLID_ABOVE - CLEAR_BELOW);
                let is_own = near[at] && objects.object_at[at] as usize == *object;
                if !is_own || alpha <= 0.0 {
                    data.extend([0; 4]);
                    continue;
                }
                // The paper that shines through goes out of the color
                let ink = alpha.clamp(LEAST_SHARE_OF_INK, 1.0);
                let pure = |c: u8| rint(255.0 - (255.0 - c as f64) / ink) as u8;
                data.extend(field.whitened[at].map(pure));
                data.push(rint(alpha * 255.0) as u8);
            }
            pause().await;
        }
        cutouts.push(Cutout {
            left,
            top,
            pixels: Pixels {
                data,
                width: right - left,
                height: bottom - top,
            },
        });
    }
    cutouts
}
