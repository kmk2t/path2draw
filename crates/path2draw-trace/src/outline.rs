//! The outlines of the areas, between the pixels: where the ink has the level that counts.

use crate::ink::Ink;
use crate::pause::pause;
use alloc::vec;
use alloc::vec::Vec;
use path2draw::geometry::fit::{Point, point};

const UP: usize = 0;
/// For each direction, which are up, right, down and left: the step, and from the corner where it is
/// the pixels on the right and on the left
const STEP: [[isize; 2]; 4] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const RIGHT_PIXEL: [[isize; 2]; 4] = [[0, -1], [0, 0], [-1, 0], [-1, -1]];
const LEFT_PIXEL: [[isize; 2]; 4] = [[-1, -1], [0, -1], [0, 0], [-1, 0]];

struct Map<'a> {
    ink: &'a Ink,
    label: &'a [u32],
    width: usize,
    height: usize,
}

impl Map<'_> {
    fn at(&self, [x, y]: [isize; 2]) -> Option<usize> {
        let is_in = x >= 0 && y >= 0 && x < self.width as isize && y < self.height as isize;
        is_in.then(|| y as usize * self.width + x as usize)
    }

    /// Goes around with the ink on the right. `None` for a hole smaller than `smallest`
    fn follow(
        &self,
        passed: &mut [bool],
        start: [usize; 2],
        area: u32,
        smallest: f64,
    ) -> Option<Vec<Point>> {
        let add = |[x, y]: [isize; 2], [by_x, by_y]: [isize; 2]| [x + by_x, y + by_y];
        let is_area = |place| self.at(place).is_some_and(|at| self.label[at] == area);
        let Ink { level, threshold } = self.ink;
        let mut points = Vec::new();
        let mut twice_area = 0;
        let start = [start[0] as isize, start[1] as isize + 1];
        let mut place = start;
        let mut direction = UP;
        loop {
            let (right, left) = (RIGHT_PIXEL[direction], LEFT_PIXEL[direction]);
            let own = add(place, right);
            let to = [left[0] - right[0], left[1] - right[1]];
            let at = self.at(own)?;
            if direction == UP {
                passed[at] = true;
            }
            let mut part = 0.5;
            if let Some(other) = self.at(add(own, to)) {
                let (ink, other) = (level[at] as f64, level[other] as f64);
                if other < *threshold {
                    part = (ink - threshold) / (ink - other);
                }
            }
            points.push(point(
                own[0] as f64 + 0.5 + to[0] as f64 * part,
                own[1] as f64 + 0.5 + to[1] as f64 * part,
            ));
            let step = STEP[direction];
            twice_area += place[0] * step[1] - place[1] * step[0];
            place = add(place, step);
            if is_area(add(place, left)) {
                direction = (direction + 3) % 4;
            } else if !is_area(add(place, right)) {
                direction = (direction + 1) % 4;
            }
            if place == start && direction == UP {
                break;
            }
        }
        let is_small_hole = twice_area < 0 && (-twice_area as f64) < smallest * 2.0;
        (!is_small_hole).then_some(points)
    }
}

/// For each of the areas its outlines, the one around it and those of its holes. The first is none
pub async fn find_outlines(
    ink: &Ink,
    label: &[u32],
    areas: usize,
    (width, height): (usize, usize),
    smallest_hole: f64,
) -> Vec<Vec<Vec<Point>>> {
    let map = Map {
        ink,
        label,
        width,
        height,
    };
    let mut outlines = vec![Vec::new(); areas];
    let mut passed = vec![false; label.len()];
    for y in 0..height {
        for x in 0..width {
            let at = y * width + x;
            let area = label[at];
            if area == 0 || passed[at] || x > 0 && label[at - 1] == area {
                continue;
            }
            outlines[area as usize].extend(map.follow(&mut passed, [x, y], area, smallest_hole));
        }
        pause().await;
    }
    outlines
}
