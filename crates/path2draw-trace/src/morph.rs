//! Shapes of pixels: how far it is to them, wider and narrower ones, and the parts that touch.

use crate::pause::pause;
use alloc::vec;
use alloc::vec::Vec;
use path2draw::sort::sort;

pub const THIRDS_OF_PIXEL: f64 = 3.0;
const FAR: u16 = u16::MAX;

#[derive(Clone, Copy)]
pub struct Size {
    pub width: usize,
    pub height: usize,
}

pub struct Parts {
    /// The number of the part of each pixel, or 0
    pub label: Vec<u32>,
    /// How many pixels each part has. The first one is none
    pub sizes: Vec<usize>,
    pub touches_border: Vec<bool>,
}

impl Parts {
    /// For each pixel, whether its part is one of those
    pub fn pixels_of(&self, is_one: &[bool]) -> Vec<bool> {
        self.label
            .iter()
            .map(|part| is_one[*part as usize])
            .collect()
    }
}

/// One way along a row, from the one before it. `to_before` is 0 in the first row
fn sweep(d: &mut [u16], from: usize, width: usize, step: isize, to_before: isize) {
    let (mut before, mut aside_before) = (FAR, FAR);
    let mut at = from;
    let mut aside = d[at.wrapping_add_signed(to_before)];
    for n in 1..=width {
        let next = at.wrapping_add_signed(step);
        let aside_after = if n < width {
            d[next.wrapping_add_signed(to_before)]
        } else {
            FAR
        };
        let straight = before.min(aside).saturating_add(3);
        let slanted = aside_before.min(aside_after).saturating_add(4);
        before = d[at].min(straight).min(slanted);
        d[at] = before;
        (aside_before, aside) = (aside, aside_after);
        at = next;
    }
}

impl Size {
    pub fn pixels(self) -> usize {
        self.width * self.height
    }

    pub fn long(self) -> f64 {
        self.width.max(self.height) as f64
    }

    /// From each pixel to the nearest one that is `of` in the mask, in thirds of a pixel
    pub async fn distance_to(self, mask: &[bool], of: bool) -> Vec<u16> {
        let Size { width, height } = self;
        let start = |own: &bool| if *own == of { 0 } else { FAR };
        let mut d: Vec<u16> = mask.iter().map(start).collect();
        let along = width as isize;
        for y in 0..height {
            sweep(&mut d, y * width, width, 1, if y > 0 { -along } else { 0 });
            pause().await;
        }
        for y in (0..height).rev() {
            let to_before = if y + 1 < height { along } else { 0 };
            sweep(&mut d, (y + 1) * width - 1, width, -1, to_before);
            pause().await;
        }
        d
    }

    pub async fn dilated(self, mask: &[bool], radius: f64) -> Vec<bool> {
        let reach = radius * THIRDS_OF_PIXEL;
        let d = self.distance_to(mask, true).await;
        d.iter().map(|d| *d as f64 <= reach).collect()
    }

    pub async fn eroded(self, mask: &[bool], radius: f64) -> Vec<bool> {
        let reach = radius * THIRDS_OF_PIXEL;
        let d = self.distance_to(mask, false).await;
        d.iter().map(|d| *d as f64 > reach).collect()
    }

    pub async fn closed(self, mask: &[bool], radius: f64) -> Vec<bool> {
        let wider = self.dilated(mask, radius).await;
        self.eroded(&wider, radius).await
    }

    pub async fn opened(self, mask: &[bool], radius: f64) -> Vec<bool> {
        let narrower = self.eroded(mask, radius).await;
        self.dilated(&narrower, radius).await
    }

    /// The parts of the pixels that are `of` in the mask. `diagonal`: also pixels that touch only at
    /// a corner are of one part
    pub async fn parts_of(self, mask: &[bool], of: bool, diagonal: bool) -> Parts {
        const STEPS_AT_ONCE: usize = 65536;
        let Size { width, height } = self;
        let mut label = vec![0_u32; mask.len()];
        let mut sizes = vec![0];
        let mut touches_border = vec![false];
        let mut waiting = Vec::new();
        let mut steps = 0;
        for start in 0..mask.len() {
            if start % width == 0 {
                pause().await;
            }
            if mask[start] != of || label[start] != 0 {
                continue;
            }
            let own = sizes.len() as u32;
            let (mut size, mut touches) = (0, false);
            waiting.push(start);
            label[start] = own;
            while let Some(at) = waiting.pop() {
                steps += 1;
                if steps % STEPS_AT_ONCE == 0 {
                    pause().await;
                }
                size += 1;
                let (x, y) = (at % width, at / width);
                touches |= x == 0 || y == 0 || x == width - 1 || y == height - 1;
                for down in y.saturating_sub(1)..=(y + 1).min(height - 1) {
                    for across in x.saturating_sub(1)..=(x + 1).min(width - 1) {
                        let next = down * width + across;
                        let is_beside = diagonal || across == x || down == y;
                        if is_beside && mask[next] == of && label[next] == 0 {
                            label[next] = own;
                            waiting.push(next);
                        }
                    }
                }
            }
            sizes.push(size);
            touches_border.push(touches);
        }
        Parts {
            label,
            sizes,
            touches_border,
        }
    }

    pub async fn holes_of(self, mask: &[bool]) -> Parts {
        self.parts_of(mask, false, false).await
    }
}

/// Fills the holes that do not stay open. What touches the border is no hole
pub fn fill_holes(mask: &mut [bool], holes: &Parts, stays_open: impl Fn(usize) -> bool) {
    let is_filled: Vec<bool> = (0..holes.sizes.len())
        .map(|hole| hole > 0 && !holes.touches_border[hole] && !stays_open(hole))
        .collect();
    for (own, hole) in mask.iter_mut().zip(&holes.label) {
        *own |= is_filled[*hole as usize];
    }
}

pub type Dot = (f64, f64);

/// Which side of the line from `a` to `b` the dot is on: more than 0 is inside a hull
fn side((a_x, a_y): Dot, (b_x, b_y): Dot, (x, y): Dot) -> f64 {
    (b_x - a_x) * (y - a_y) - (b_y - a_y) * (x - a_x)
}

pub struct Hull(Vec<Dot>);

impl Hull {
    pub fn around(mut dots: Vec<Dot>) -> Self {
        sort(&mut dots, |p, q| {
            p.0.total_cmp(&q.0).then(p.1.total_cmp(&q.1))
        });
        let mut hull: Vec<Dot> = Vec::new();
        if dots.len() >= 3 {
            for _ in 0..2 {
                let start = hull.len();
                for dot in &dots {
                    while let [.., before, last] = hull[start..]
                        && side(before, last, *dot) <= 0.0
                    {
                        hull.pop();
                    }
                    hull.push(*dot);
                }
                hull.pop();
                dots.reverse();
            }
        }
        Hull(hull)
    }

    pub fn contains(&self, dot: Dot) -> bool {
        let Hull(hull) = self;
        let next = hull.iter().cycle().skip(1);
        hull.len() >= 3 && hull.iter().zip(next).all(|(a, b)| side(*a, *b, dot) >= 0.0)
    }
}
