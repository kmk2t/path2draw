//! What is drawn on one sheet: the main drawing, and others beside it.

use crate::field::Field;
use crate::morph::{Hull, Size};
use crate::pause::pause;
use alloc::vec;
use alloc::vec::Vec;
use path2draw::sort::sort;

pub struct Objects {
    /// The number of the object of each pixel, or 0
    pub object_at: Vec<u32>,
    /// The main one, and then the others from the largest
    pub kept: Vec<usize>,
}

const MAIN: usize = 1;

pub async fn objects_of(label: &[u8], field: &Field) -> Objects {
    const BRIDGE: f64 = 0.006;
    const NEAR: f64 = 0.015;
    const SPECK: f64 = 0.0002;
    const INSIDE_SHARE: f64 = 0.5;
    const AT_EDGE: isize = 2;
    let size @ Size { width, height } = field.size;
    let is_ink: Vec<bool> = label.iter().map(|own| *own != 0).collect();
    let mut silhouette = size.dilated(&is_ink, (size.long() * BRIDGE).max(2.0)).await;
    let around = size.holes_of(&silhouette).await;
    for (own, part) in silhouette.iter_mut().zip(&around.label) {
        *own |= !around.touches_border[*part as usize];
    }
    let parts = size.parts_of(&silhouette, true, true).await;
    if parts.sizes.len() < 2 {
        return Objects {
            object_at: vec![0; label.len()],
            kept: Vec::new(),
        };
    }
    let most = parts.sizes.iter().max();
    let main = parts.sizes.iter().position(|size| Some(size) == most);
    let main = main.unwrap_or(0) as u32;

    let mut rims = Vec::new();
    for (y, row) in parts.label.chunks(width).enumerate() {
        let is_main = |own: &u32| *own == main;
        if let (Some(left), Some(right)) =
            (row.iter().position(is_main), row.iter().rposition(is_main))
        {
            rims.extend([(left as f64, y as f64), (right as f64, y as f64)]);
        }
    }
    let hull = Hull::around(rims);
    pause().await;

    let is_other = |(ink, part): (&bool, &u32)| *ink && *part != 0 && *part != main;
    let others: Vec<bool> = is_ink.iter().zip(&parts.label).map(is_other).collect();
    let near = size.dilated(&others, size.long() * NEAR).await;
    let clusters = size.parts_of(&near, true, true).await;
    let mut inked = vec![0_u32; clusters.sizes.len()];
    let mut in_hull = vec![0_u32; clusters.sizes.len()];
    for at in 0..others.len() {
        let (x, y) = (at % width, at / width);
        if x == 0 {
            pause().await;
        }
        if others[at] {
            let cluster = clusters.label[at] as usize;
            inked[cluster] += 1;
            in_hull[cluster] += hull.contains((x as f64, y as f64)) as u32;
        }
    }
    let speck = size.pixels() as f64 * SPECK;
    let mut object_of = vec![0; parts.sizes.len()];
    object_of[main as usize] = MAIN;
    for at in (0..others.len()).filter(|at| others[*at]) {
        let cluster = clusters.label[at] as usize;
        let ink = inked[cluster] as f64;
        if ink >= speck {
            let is_of_main = in_hull[cluster] as f64 > ink * INSIDE_SHARE;
            object_of[parts.label[at] as usize] = if is_of_main { MAIN } else { MAIN + cluster };
        }
    }

    let count = MAIN + clusters.sizes.len();
    let mut ink = vec![0_u32; count];
    let mut is_at_edge = vec![false; count];
    let is_outside =
        |x: usize, y: usize| x >= width || y >= height || field.off_sheet[y * width + x];
    let mut object_at = Vec::with_capacity(label.len());
    for (at, part) in parts.label.iter().enumerate() {
        let (x, y) = (at % width, at / width);
        if x == 0 {
            pause().await;
        }
        let object = object_of[*part as usize];
        object_at.push(object as u32);
        if object != 0 && is_ink[at] {
            ink[object] += 1;
            is_at_edge[object] |= [-AT_EDGE, AT_EDGE].iter().any(|by| {
                is_outside(x.wrapping_add_signed(*by), y)
                    || is_outside(x, y.wrapping_add_signed(*by))
            });
        }
    }
    let is_kept = |object: &usize| ink[*object] > 0 && (*object == MAIN || !is_at_edge[*object]);
    let mut kept: Vec<usize> = (0..count).filter(is_kept).collect();
    let place = |object: usize| (object == MAIN, ink[object]);
    sort(&mut kept, |p, q| place(*q).cmp(&place(*p)));
    Objects { object_at, kept }
}
