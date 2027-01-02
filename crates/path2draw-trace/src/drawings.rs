//! Drawings on a sheet of paper: what is ink, in which color, and of which drawing.

use crate::areas::find_areas;
use crate::field::{Field, field_of};
use crate::fills::{Fills, find_fills};
use crate::ink::{Ink, Pixels, flat_border, lay_on_backdrop};
use crate::inks::{INK_LEVEL, Inked, drop_faint_gray, label_inks, score_ink};
use crate::layers::{COVERED, Colored, HALF_COVERED, trace_layers};
use crate::limits::{MOST_SHAPES, Traced, within_limit};
use crate::lines::find_lines;
use crate::morph::Size;
use crate::objects::{Objects, objects_of};
use crate::outline::find_outlines;
use crate::pause::pause;
use crate::pieces::{Fineness, Tracing};
use alloc::vec;
use alloc::vec::Vec;
use libm::floor;
use path2draw::geometry::fit::Point;
use path2draw::sort::sort;

pub struct Drawings {
    pub field: Field,
    pub inked: Inked,
    pub objects: Objects,
}

pub async fn find_drawings(mut pixels: Pixels, colors: usize, smallest: f64) -> Drawings {
    lay_on_backdrop(&mut pixels);
    pause().await;
    let field = field_of(&pixels, flat_border(&pixels)).await;
    let width = pixels.width;
    drop(pixels);
    let ink = Ink {
        level: score_ink(&field).await,
        threshold: INK_LEVEL,
    };
    let areas = find_areas(&ink, width, smallest, None).await;
    let mut inked = label_inks(&field, ink.level, &areas.label, colors).await;
    drop_faint_gray(&mut inked, &field).await;
    let objects = objects_of(&inked.label, &field).await;
    let count = objects.object_at.iter().max().map_or(0, |last| last + 1);
    let mut is_kept = vec![false; count as usize];
    for object in &objects.kept {
        is_kept[*object] = true;
    }
    for (own, object) in inked.label.iter_mut().zip(&objects.object_at) {
        if !is_kept[*object as usize] {
            *own = 0;
        }
    }
    Drawings {
        field,
        inked,
        objects,
    }
}

const LAYERS_OF_FACES: usize = 32;
/// Of each drawing: its faces, the lines on them, and both of the black ink above all
const LAYERS: usize = 4 * LAYERS_OF_FACES;
const LAYER_OF_BLACK: usize = 2 * LAYERS_OF_FACES;

impl Drawings {
    /// The drawing at the point or just beside it, by its place among the kept ones
    fn rank_at(&self, Point { x, y }: Point) -> usize {
        const NEAR: isize = 3;
        let Size { width, height } = self.field.size;
        let middle = [x, y].map(|n| floor(n + 0.5) as isize);
        let near = |reach: isize, middle: isize, end: usize| {
            (middle - reach).max(0)..(middle + reach + 1).min(end as isize)
        };
        for reach in 0..=NEAR {
            for y in near(reach, middle[1], height) {
                for x in near(reach, middle[0], width) {
                    let object = self.objects.object_at[y as usize * width + x as usize] as usize;
                    let rank = self.objects.kept.iter().position(|own| *own == object);
                    if let Some(rank) = rank {
                        return rank;
                    }
                }
            }
        }
        0
    }

    async fn trace_faces(&self, owner: Vec<u8>, fineness: Fineness, scale: f64) -> Vec<Traced> {
        let Inked { colors, black, .. } = &self.inked;
        let inks = colors.len() - 1;
        let colored = Colored {
            second: owner.clone(),
            share_of_first: vec![COVERED; owner.len()],
            first: owner,
            inks,
        };
        let fineness = Fineness {
            smallest: fineness.smallest.max(12.0),
            tolerance: fineness.tolerance.max(0.8),
        };
        let size = self.field.size;
        let size = (size.width, size.height);
        let mut faces = trace_layers(&colored, colors, size, fineness, scale, *black).await;
        for face in &mut faces {
            if *black != 0 && face.layer == inks - 1 {
                face.layer = LAYER_OF_BLACK;
            }
        }
        faces
    }

    /// Lines, and what is too thick for a line but was no face
    async fn trace_lines(
        &self,
        ink: usize,
        mask: &[bool],
        fineness: Fineness,
        scale: f64,
        traced: &mut Vec<Traced>,
    ) {
        let size @ Size { width, height } = self.field.size;
        let level = |own: &bool| if *own { COVERED } else { 0 };
        let own = Ink {
            level: mask.iter().map(level).collect(),
            threshold: HALF_COVERED as f64,
        };
        let areas = find_areas(&own, width, fineness.smallest.max(8.0), None).await;
        let count = areas.pixels.len();
        if count < 2 {
            return;
        }
        let tolerance = (2.0 * fineness.tolerance).max(0.8);
        let (strokes, thick) = find_lines(&areas, size, tolerance, scale).await;
        let color = self.inked.colors[ink];
        let layer = if ink == self.inked.black {
            LAYER_OF_BLACK + 1
        } else {
            LAYERS_OF_FACES + 2 * ink
        };
        if !thick.is_empty() {
            let size = (width, height);
            let smallest = fineness.smallest;
            let outlines = find_outlines(&own, &areas.label, count, size, smallest).await;
            let tracing = Tracing {
                ink: &own,
                label: &areas.label,
                width,
                fineness,
                scale,
            };
            for area in thick {
                let size = areas.pixels[area] as f64;
                let found = tracing.shapes_of_area(area, &outlines[area], color, layer, size);
                traced.extend(found.await);
            }
        }
        traced.extend(strokes.into_iter().map(|stroke| Traced {
            d: stroke.d,
            color,
            line_width: Some(stroke.line_width),
            group: None,
            layer: layer + 1,
            size: stroke.length as f64,
            start: stroke.start,
        }));
    }
}

/// A drawing as lines with a width, and filled outlines where it is painted
pub async fn trace_lineart(
    pixels: Pixels,
    colors: usize,
    fineness: Fineness,
    scale: f64,
) -> Vec<Traced> {
    const MOST_GROUPS: usize = 50;
    let drawings = find_drawings(pixels, colors, fineness.smallest).await;
    let Fills { owner, lines } = find_fills(&drawings.inked, &drawings.field).await;
    let mut traced = drawings.trace_faces(owner, fineness, scale).await;
    for (ink, mask) in &lines {
        drawings
            .trace_lines(*ink, mask, fineness, scale, &mut traced)
            .await;
    }
    for shape in &mut traced {
        shape.layer += drawings.rank_at(shape.start).min(MOST_GROUPS - 1) * LAYERS;
    }
    sort(&mut traced, |a, b| a.layer.cmp(&b.layer));
    let mut kept = within_limit(traced, MOST_SHAPES);
    let mut in_group = [0; MOST_GROUPS];
    for shape in &kept {
        in_group[shape.layer / LAYERS] += 1;
    }
    for shape in &mut kept {
        let group = shape.layer / LAYERS;
        shape.group = (in_group[group] > 1).then_some(group);
    }
    kept
}
