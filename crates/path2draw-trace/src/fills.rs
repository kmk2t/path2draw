//! What is painted in a drawing, and what is only a line.

use crate::field::Field;
use crate::ink::quantile;
use crate::inks::Inked;
use crate::lines::WIDEST_LINE;
use crate::morph::{Parts, Size, THIRDS_OF_PIXEL, fill_holes};
use crate::pause::pause;
use alloc::vec;
use alloc::vec::Vec;
use path2draw::geometry::num::hypot;

pub struct Fills {
    /// The ink that each pixel is painted with, or 0
    pub owner: Vec<u8>,
    /// The inks that are there, and the pixels of the lines of each
    pub lines: Vec<(usize, Vec<bool>)>,
}

struct Drawn {
    ink: usize,
    mask: Vec<bool>,
    line_width: f64,
    /// Without the small gaps between its lines
    joined: Vec<bool>,
    is_paint: bool,
}

const FACE_TO_WIDTH: f64 = 2.5;

impl Drawn {
    /// Half as wide as what is no line any more
    fn radius_of_face(&self) -> f64 {
        (self.line_width * FACE_TO_WIDTH / 2.0).max(2.0)
    }
}

fn count_of(mask: &[bool]) -> usize {
    mask.iter().filter(|own| **own).count()
}

async fn line_width_of(mask: &[bool], size: Size) -> f64 {
    const SHARE_OF_THINNER: f64 = 0.3;
    const DEEPEST: usize = 4095;
    let Size { width, height } = size;
    let depth = size.distance_to(mask, false).await;
    let mut histogram = vec![0_u32; DEEPEST + 1];
    let mut middles = 0;
    for y in 1..height.max(1) - 1 {
        for at in y * width + 1..((y + 1) * width).max(1) - 1 {
            let own = depth[at];
            let around = [at - 1, at + 1, at - width, at + width];
            if own > 0 && around.iter().all(|near| own >= depth[*near]) {
                histogram[(own as usize).min(DEEPEST)] += 1;
                middles += 1;
            }
        }
    }
    pause().await;
    let usual = quantile(&histogram, middles, SHARE_OF_THINNER);
    (2.0 * usual as f64 / THIRDS_OF_PIXEL - 1.0).max(1.0)
}

/// `None` when the ink has no pixels
async fn drawn_with(ink: usize, inked: &Inked, size: Size) -> Option<Drawn> {
    const GAP_TO_WIDTH: f64 = 2.0;
    const WIDEST_GAP: f64 = 0.02;
    const WIDE_TO_WIDTH: f64 = 6.0;
    const PAINTED_SHARE: f64 = 0.25;
    const THICKEST_LINE: f64 = 0.015;
    const DRAWN_OVER: f64 = 0.5;
    let Inked { label, black, .. } = inked;
    let mut mask: Vec<bool> = label.iter().map(|own| *own as usize == ink).collect();
    if !mask.contains(&true) {
        return None;
    }
    pause().await;
    let line_width = line_width_of(&mask, size).await;
    let line_width = line_width.min(size.long() * WIDEST_LINE);
    if ink == *black {
        // Other inks may have been drawn over it
        let bridged = size.closed(&mask, line_width.max(1.5)).await;
        for (at, own) in mask.iter_mut().enumerate() {
            *own |= bridged[at] && label[at] != 0;
        }
        pause().await;
    }

    let closing = (line_width * GAP_TO_WIDTH / 2.0)
        .max(1.5)
        .min(size.long() * WIDEST_GAP);
    let mut joined = size.closed(&mask, closing).await;
    let wide = size.opened(&joined, line_width * WIDE_TO_WIDTH / 2.0).await;
    let in_wide = mask.iter().zip(&wide).filter(|(own, wide)| **own && **wide);
    let is_wide = in_wide.count() as f64 >= count_of(&mask) as f64 * PAINTED_SHARE;
    pause().await;
    let holes = size.holes_of(&joined).await;
    let mut drawn_over = vec![0_u32; holes.sizes.len()];
    for (own, hole) in label.iter().zip(&holes.label) {
        drawn_over[*hole as usize] += (*own != 0 && *own as usize != ink) as u32;
    }
    fill_holes(&mut joined, &holes, |hole| {
        let size = holes.sizes[hole] as f64;
        size > 4.0 * closing * closing && (drawn_over[hole] as f64) < size * DRAWN_OVER
    });
    Some(Drawn {
        ink,
        mask,
        line_width,
        joined,
        is_paint: is_wide || line_width >= size.long() * THICKEST_LINE,
    })
}

async fn faces_of(drawn: &Drawn, is_black: bool, size: Size) -> Option<Vec<bool>> {
    const LEAST_FACE: f64 = 2.0;
    const LEAST_COVERED: f64 = 0.4;
    let radius = drawn.radius_of_face();
    let core = size.eroded(&drawn.joined, radius).await;
    let reach = if is_black { radius } else { 2.0 * radius };
    let mut thick = size.dilated(&core, reach).await;
    for (own, joined) in thick.iter_mut().zip(&drawn.joined) {
        *own &= joined;
    }
    let faces = size.parts_of(&thick, true, true).await;
    let mut covered = vec![0_u32; faces.sizes.len()];
    for (own, face) in drawn.mask.iter().zip(&faces.label) {
        covered[*face as usize] += *own as u32;
    }
    let is_face = |face: usize| {
        let size = faces.sizes[face] as f64;
        face > 0
            && size >= LEAST_FACE * (4.0 * radius * radius)
            && covered[face] as f64 >= size * LEAST_COVERED
    };
    let is_face: Vec<bool> = (0..faces.sizes.len()).map(is_face).collect();
    pause().await;
    is_face.contains(&true).then(|| faces.pixels_of(&is_face))
}

/// The ink that each room between the black lines is painted with, or 0
async fn colors_of_rooms(
    rooms: &Parts,
    colors: &[&Drawn],
    inked: &Inked,
    field: &Field,
) -> Vec<usize> {
    const ROOM_PAINTED: f64 = 0.2;
    const ROOM_TINTED: f64 = 0.02;
    const SAME_HUE: f64 = 0.8;
    const SMALLEST_ROOM: f64 = 0.0003;
    let count = rooms.sizes.len();
    let inks = inked.colors.len();
    let mut drawn = vec![0_u32; count * inks];
    let mut tints = vec![(0.0, 0.0); count];
    let mut tints_of_inks = vec![(0.0, 0.0); inks];
    for (at, ink) in inked.label.iter().enumerate() {
        if at % field.size.width == 0 {
            pause().await;
        }
        let (ink, room) = (*ink as usize, rooms.label[at] as usize);
        for tint in [&mut tints_of_inks[ink], &mut tints[room]] {
            tint.0 += field.a[at] as f64;
            tint.1 += field.b[at] as f64;
        }
        drawn[room * inks + ink] += 1;
    }
    let mut joined_in = vec![0_u32; count * inks];
    for one in colors {
        for (own, room) in one.joined.iter().zip(&rooms.label) {
            joined_in[*room as usize * inks + one.ink] += *own as u32;
        }
        pause().await;
    }
    let paint = |room: usize| {
        let size = rooms.sizes[room] as f64;
        let least = field.size.pixels() as f64 * SMALLEST_ROOM;
        if room == 0 || rooms.touches_border[room] || size < least {
            return 0;
        }
        let mut most = colors[0].ink;
        for one in colors {
            if drawn[room * inks + one.ink] > drawn[room * inks + most] {
                most = one.ink;
            }
        }
        if joined_in[room * inks + most] as f64 >= size * ROOM_PAINTED {
            return most;
        }
        let (x, y) = tints[room];
        let tint = hypot(x, y);
        if tint < size * ROOM_TINTED {
            return 0;
        }
        let (mut alike, mut found) = (SAME_HUE, 0);
        for one in colors {
            let (ink_x, ink_y) = tints_of_inks[one.ink];
            let both = tint * hypot(ink_x, ink_y);
            let cos = (x * ink_x + y * ink_y) / if both == 0.0 { 1.0 } else { both };
            if cos >= alike {
                (alike, found) = (cos, one.ink);
            }
        }
        found
    };
    (0..count).map(paint).collect()
}

/// Rooms between black lines that are painted carelessly become all of that color. `covered` has
/// for each ink what is painted with it
async fn paint_rooms(
    outline: &[bool],
    colors: &[&Drawn],
    inked: &Inked,
    field: &Field,
    owner: &mut [u8],
    covered: &mut [Vec<bool>],
) {
    const UNDER_OUTLINE: f64 = 3.0;
    let size = field.size;
    let walls = size.dilated(outline, 1.0).await;
    let rooms = size.holes_of(&walls).await;
    let paint = colors_of_rooms(&rooms, colors, inked, field).await;
    for ink in colors.iter().map(|one| one.ink) {
        if !paint.contains(&ink) {
            continue;
        }
        let is_painted: Vec<bool> = paint.iter().map(|own| *own == ink).collect();
        let painted = rooms.pixels_of(&is_painted);
        let mut under = size.dilated(&painted, UNDER_OUTLINE).await;
        let holes = size.holes_of(&under).await;
        fill_holes(&mut under, &holes, |_| false);
        let own = &mut covered[ink];
        own.resize(size.pixels(), false);
        for at in 0..under.len() {
            if under[at] && (painted[at] || walls[at]) {
                own[at] = true;
                if owner[at] as usize != inked.black {
                    owner[at] = ink as u8;
                }
            }
        }
        pause().await;
    }
}

/// Gives the pixels of the lines. What is as thick as a blob goes to `owner`. `covered` is empty
/// when nothing is painted with the ink
async fn split_lines_from_blobs(
    drawn: &Drawn,
    covered: &[bool],
    size: Size,
    owner: &mut [u8],
) -> Vec<bool> {
    const LEAST_BLOB: f64 = 1.5;
    const SMALLEST_LINE: usize = 8;
    const SHORTER_WHEN_THINNED: f64 = 0.5;
    let line_width = drawn.line_width;
    let mut rest = drawn.mask.clone();
    for (own, is_covered) in rest.iter_mut().zip(covered) {
        *own &= !is_covered;
    }
    let radius = drawn.radius_of_face();
    let solid = size.opened(&rest, radius).await;
    let parts = size.parts_of(&solid, true, true).await;
    let least = LEAST_BLOB * (4.0 * radius * radius);
    let is_blob: Vec<bool> = parts
        .sizes
        .iter()
        .map(|size| *size as f64 >= least)
        .collect();
    let mut thin = rest;
    if is_blob.contains(&true) {
        let rim = (line_width / 2.0).max(2.0);
        let blobs = size.dilated(&parts.pixels_of(&is_blob), rim).await;
        for at in 0..thin.len() {
            if thin[at] && blobs[at] {
                owner[at] = drawn.ink as u8;
                thin[at] = false;
            }
        }
    }
    let pieces = size.parts_of(&thin, true, true).await;
    for (own, piece) in thin.iter_mut().zip(&pieces.label) {
        *own = pieces.sizes[*piece as usize] >= SMALLEST_LINE;
    }
    let reach = line_width.max(2.0) + line_width * SHORTER_WHEN_THINNED;
    let mut reaching = size.dilated(&thin, reach).await;
    for (own, mask) in reaching.iter_mut().zip(&drawn.mask) {
        *own &= mask;
    }
    reaching
}

pub async fn find_fills(inked: &Inked, field: &Field) -> Fills {
    let size = field.size;
    let black = inked.black;
    let mut owner = vec![0_u8; size.pixels()];
    let mut nearest = vec![u16::MAX; size.pixels()];
    let mut covered = vec![Vec::new(); inked.colors.len()];
    let mut drawings = Vec::new();
    for (ink, covered) in covered.iter_mut().enumerate().skip(1) {
        let Some(drawn) = drawn_with(ink, inked, size).await else {
            continue;
        };
        let faces = if drawn.is_paint {
            faces_of(&drawn, ink == black, size).await
        } else {
            None
        };
        if let Some(faces) = faces {
            let under_lines = (drawn.line_width / 2.0).max(2.0);
            *covered = size.dilated(&faces, under_lines).await;
            let to_ink = size.distance_to(&drawn.mask, true).await;
            for at in 0..faces.len() {
                if faces[at] && to_ink[at] < nearest[at] {
                    nearest[at] = to_ink[at];
                    owner[at] = ink as u8;
                }
            }
            pause().await;
        }
        drawings.push(drawn);
    }
    let outline = drawings.iter().find(|one| one.ink == black);
    let colors: Vec<&Drawn> = drawings.iter().filter(|one| one.ink != black).collect();
    if let Some(outline) = outline
        && !colors.is_empty()
    {
        let outline = &outline.mask;
        paint_rooms(outline, &colors, inked, field, &mut owner, &mut covered).await;
    }
    let mut lines = Vec::new();
    for drawn in &drawings {
        let covered = &covered[drawn.ink];
        let own = split_lines_from_blobs(drawn, covered, size, &mut owner).await;
        lines.push((drawn.ink, own));
    }
    Fills { owner, lines }
}
