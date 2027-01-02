//! The areas of ink: pixels that touch, also at a corner.

use crate::ink::Ink;
use crate::pause::pause;
use alloc::vec;
use alloc::vec::Vec;

pub struct Areas {
    /// The number of the area of each pixel, or 0
    pub label: Vec<u32>,
    /// How many pixels each area has. The first one is none
    pub pixels: Vec<u32>,
}

struct Group {
    parent: usize,
    count: u32,
    peak: u8,
}

fn root_of(groups: &mut [Group], at: usize) -> usize {
    let mut root = at;
    while groups[root].parent != root {
        groups[root].parent = groups[groups[root].parent].parent;
        root = groups[root].parent;
    }
    root
}

/// Leaves out those of fewer pixels than `smallest`, and those that are nowhere clearly ink.
/// `counted`: only these pixels count for the size
pub async fn find_areas(
    Ink { level, threshold }: &Ink,
    width: usize,
    smallest: f64,
    counted: Option<&[bool]>,
) -> Areas {
    const CLEARLY_INK: f64 = 1.2;
    let mut label = vec![0_u32; level.len()];
    let none = Group {
        parent: 0,
        count: 0,
        peak: 0,
    };
    let mut groups = Vec::from([none]);
    let is_ink = |at: usize| level[at] as f64 >= *threshold;
    for row in (0..level.len()).step_by(width) {
        let end = row + width;
        let mut at = row;
        while at < end {
            if !is_ink(at) {
                at += 1;
                continue;
            }
            let start = at;
            while at < end && is_ink(at) {
                at += 1;
            }
            let peak = level[start..at].iter().copied().max().unwrap_or(0);
            let count = match counted {
                Some(counted) => counted[start..at].iter().filter(|own| **own).count(),
                None => at - start,
            };
            let mut own = 0;
            if row > 0 {
                let last = (at - row).min(width - 1);
                for above in (start - row).saturating_sub(1)..=last {
                    let touching = label[row - width + above] as usize;
                    if touching == 0 {
                        continue;
                    }
                    let root = root_of(&mut groups, touching);
                    if own == 0 {
                        own = root;
                    } else if root != own {
                        let Group { count, peak, .. } = groups[root];
                        groups[root].parent = own;
                        groups[own].count += count;
                        groups[own].peak = groups[own].peak.max(peak);
                    }
                }
            }
            if own == 0 {
                own = groups.len();
                groups.push(Group {
                    parent: own,
                    count: 0,
                    peak: 0,
                });
            }
            groups[own].count += count as u32;
            groups[own].peak = groups[own].peak.max(peak);
            label[start..at].fill(own as u32);
        }
        pause().await;
    }

    let clear = (threshold * CLEARLY_INK).min(255.0);
    let mut pixels = Vec::from([0]);
    let mut number = vec![0; groups.len()];
    for (at, group) in groups.iter().enumerate().skip(1) {
        if group.parent == at && group.count as f64 >= smallest && group.peak as f64 >= clear {
            number[at] = pixels.len() as u32;
            pixels.push(group.count);
        }
    }
    for row in label.chunks_mut(width) {
        for own in row.iter_mut().filter(|own| **own != 0) {
            *own = number[root_of(&mut groups, *own as usize)];
        }
        pause().await;
    }
    Areas { label, pixels }
}
