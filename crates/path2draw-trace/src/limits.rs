//! No more shapes than can be dragged without a wait: small ones share a path.

use crate::curves::LONGEST_PATH;
use alloc::string::String;
use alloc::vec;
use alloc::vec::Vec;
use path2draw::geometry::fit::Point;
use path2draw::sort::sort;

/// More than these cannot be dragged at 30 pictures a second
pub const MOST_SHAPES: usize = 500;

/// A shape: closed outlines that are filled, or lines when it has a width
#[derive(Clone, PartialEq)]
pub struct Traced {
    pub d: String,
    pub color: [u8; 3],
    pub line_width: Option<f64>,
    /// Shapes with the same number belong together
    pub group: Option<usize>,
    /// Those of a lower layer are below
    pub(crate) layer: usize,
    /// How many pixels it has
    pub(crate) size: f64,
    pub(crate) start: Point,
}

fn joined(shapes: &[&Traced]) -> Traced {
    let mut widths: Vec<f64> = shapes
        .iter()
        .map(|shape| shape.line_width.unwrap_or(0.0))
        .collect();
    sort(&mut widths, f64::total_cmp);
    let width = widths[widths.len() / 2];
    Traced {
        d: shapes.iter().map(|shape| shape.d.as_str()).collect(),
        line_width: if width > 0.0 {
            Some(width)
        } else {
            shapes[0].line_width
        },
        ..shapes[0].clone()
    }
}

fn in_few_paths<'a>(shapes: impl Iterator<Item = &'a Traced>) -> impl Iterator<Item = Traced> {
    let mut parts: Vec<Vec<&Traced>> = Vec::new();
    let mut length = 0;
    for shape in shapes {
        length += shape.d.len();
        match parts.last_mut() {
            Some(part) if length <= LONGEST_PATH => part.push(shape),
            _ => {
                length = shape.d.len();
                parts.push(Vec::from([shape]));
            }
        }
    }
    parts.into_iter().map(|part| joined(&part))
}

pub fn within_limit(mut traced: Vec<Traced>, most: usize) -> Vec<Traced> {
    loop {
        if traced.len() <= most {
            return traced;
        }
        let mut smallest_first: Vec<usize> = (0..traced.len()).collect();
        sort(&mut smallest_first, |a, b| {
            traced[*a].size.total_cmp(&traced[*b].size)
        });
        let mut layers = Vec::new();
        for Traced { layer, .. } in &traced {
            if !layers.contains(layer) {
                layers.push(*layer);
            }
        }
        let mut count = traced.len();
        let mut small = 0;
        while small < traced.len() {
            small += count - most;
            let mut is_shared = vec![false; traced.len()];
            for at in smallest_first.iter().take(small) {
                is_shared[*at] = true;
            }
            let mut out = Vec::new();
            for layer in &layers {
                let of_layer = |is_small: bool| {
                    let own = traced.iter().zip(&is_shared);
                    own.filter(move |(shape, is_shared)| {
                        shape.layer == *layer && **is_shared == is_small
                    })
                    .map(|(shape, _)| shape)
                };
                out.extend(of_layer(false).cloned());
                out.extend(in_few_paths(of_layer(true)));
            }
            count = out.len();
            if count <= most {
                return out;
            }
        }
        // Even so there are too many: the smaller half goes
        let mut is_larger = vec![false; traced.len()];
        for at in &smallest_first[traced.len() / 2..] {
            is_larger[*at] = true;
        }
        let mut is_larger = is_larger.into_iter();
        traced.retain(|_| is_larger.next() == Some(true));
    }
}
