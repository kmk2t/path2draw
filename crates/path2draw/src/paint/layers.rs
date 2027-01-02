//! Shapes that stay as they are, kept in pictures of the size of the canvas, so that a redraw of a
//! drawing with many shapes paints only what changed. A shape that is being drawn or moved is
//! painted on each redraw, between the picture of the shapes under it and the one of those over it.
//!
//! A pan moves the pictures by whole pixels, so the shapes can be up to half a pixel from their
//! place until the pictures are painted anew. A zoom scales them, until it rests.

use super::order::Item;
use crate::geometry::Box4;
use crate::geometry::num::{ceil, floor};
use crate::scene::reach::overlap;
use alloc::vec;
use alloc::vec::Vec;

/// From about the path data of 120 lines of the pen. Below it, a redraw paints every shape
const HEAVY: usize = 40_000;
/// Repainting more than this share of the canvas in parts is no cheaper than painting all of it
const MOST_IN_PARTS: f64 = 0.5;
const MOST_PARTS: usize = 64;
/// How much smaller and larger the pictures are shown while the zoom changes
const SMALLEST_SCALE: f64 = 0.75;
const LARGEST_SCALE: f64 = 1.75;

/// Where the drawing is on the canvas: its point (x, y) is at the pixel (x * sx + tx, y * sy + ty)
#[derive(Clone, Copy, Default, PartialEq)]
pub struct Placement {
    pub sx: f64,
    pub sy: f64,
    pub tx: f64,
    pub ty: f64,
}

/// Whole pixels: left, top, right and bottom
pub type Pixels = [f64; 4];

#[derive(Clone, Copy, PartialEq)]
pub enum Which {
    Under = 0,
    Over = 1,
}

/// What to do on the canvas and on the pictures, in this order
pub enum Step {
    /// Let go of the pictures
    Forget,
    /// Make the picture empty. One that is not there yet is made by what first paints on it
    Erase(Which),
    /// Paint the shapes on a picture, in these parts only, after clearing them if `is_anew`
    Paint {
        on: Which,
        is_anew: bool,
        parts: Vec<Pixels>,
        at: Placement,
        items: Vec<Item>,
    },
    /// Move a picture by whole pixels
    Shift { which: Which, x: f64, y: f64 },
    /// Lay the picture `Over` on the picture `Under`
    Merge,
    /// Lay a picture on the canvas
    Show(Which),
    /// Paint the shapes on the canvas
    Direct { at: Placement, items: Vec<Item> },
    /// Lay both pictures on the canvas in this box (x, y, width, height), in the part `inner` only
    Scaled {
        to: Box4,
        inner: Pixels,
        has: [bool; 2],
    },
    /// Paint the shapes on the canvas, in these parts only
    Around {
        parts: Vec<Pixels>,
        at: Placement,
        items: Vec<Item>,
    },
}

/// What a redraw is for
pub struct Frame {
    pub to: Placement,
    pub width: f64,
    pub height: f64,
    /// The part of the drawing that the canvas shows
    pub view: Box4,
    /// The zoom rests: the pictures are painted anew and not scaled
    pub is_sharp: bool,
}

#[derive(Default)]
pub struct Layers {
    /// What each picture shows, by `Which`
    layers: [Option<Vec<Item>>; 2],
    at: Placement,
    width: f64,
    height: f64,
}

fn area([left, top, right, bottom]: &Pixels) -> f64 {
    (right - left) * (bottom - top)
}

fn same(a: &[Item], b: &[Item]) -> bool {
    a.len() == b.len() && a.iter().zip(b).all(|(a, b)| a.is(b))
}

/// What is left of the canvas around `inner`
fn around([left, top, right, bottom]: Pixels, width: f64, height: f64) -> Vec<Pixels> {
    let mut parts = vec![
        [0.0, 0.0, width, top],
        [0.0, bottom, width, height],
        [0.0, top, left, bottom],
        [right, top, width, bottom],
    ];
    parts.retain(|[left, top, right, bottom]| right > left && bottom > top);
    parts
}

/// `Math.round`
fn round(n: f64) -> f64 {
    floor(n + 0.5)
}

fn is_heavy<'a>(items: impl Iterator<Item = &'a Item>) -> bool {
    let mut weight = 0;
    for item in items {
        weight += item.shape.reach.weight;
        if weight >= HEAVY {
            return true;
        }
    }
    false
}

/// Where the live shapes begin and end, and whether the others between them are many
fn live_range(items: &[Item], is_live: &dyn Fn(&Item) -> bool) -> Option<(usize, usize, bool)> {
    let first = items.iter().position(is_live)?;
    let end = items.iter().rposition(is_live).unwrap_or(first) + 1;
    let others = items[first..end].iter().filter(|item| !is_live(item));
    Some((first, end, is_heavy(others)))
}

/// Whether a shape is not where the drawing has it. Without one, all are
type Moves<'a> = Option<&'a dyn Fn(&Item) -> bool>;

/// Those that show in the view of the frame
fn in_view(items: &[Item], view: &Box4, moves: Moves) -> Vec<Item> {
    let shows = |item: &&Item| {
        let reach = &item.shape.reach;
        let is_near = || reach.drawn.is_none_or(|drawn| overlap(&drawn, view));
        reach.is_seen && (is_near() || moves.is_some_and(|moves| moves(item)))
    };
    items.iter().filter(shows).cloned().collect()
}

/// Those that show in one of the parts of the canvas
fn in_parts(items: &[Item], parts: &[Pixels], at: &Placement) -> Vec<Item> {
    let to_drawing = |[left, top, right, bottom]: &Pixels| {
        [
            (left - at.tx) / at.sx,
            (top - at.ty) / at.sy,
            (right - left) / at.sx,
            (bottom - top) / at.sy,
        ]
    };
    let boxes: Vec<Box4> = parts.iter().map(to_drawing).collect();
    let shows = |item: &&Item| {
        let is_near = |own: Box4| boxes.iter().any(|part| overlap(&own, part));
        item.shape.reach.is_seen && item.shape.reach.with_letters.is_none_or(is_near)
    };
    items.iter().filter(shows).cloned().collect()
}

impl Layers {
    /// The pictures are gone
    pub fn forget(&mut self) {
        self.layers = [None, None];
    }

    fn shapes(&self, which: Which) -> &[Item] {
        self.layers[which as usize].as_deref().unwrap_or_default()
    }

    /// Adds to `steps` what to do to show `items`. Whether they are shown scaled, and so are not
    /// sharp. `is_live`: whether the shape is being drawn or moved
    pub fn draw(
        &mut self,
        steps: &mut Vec<Step>,
        items: &[Item],
        frame: &Frame,
        is_live: &dyn Fn(&Item) -> bool,
        moves: Moves,
    ) -> bool {
        let to = frame.to;
        if !is_heavy(items.iter()) {
            self.forget();
            steps.push(Step::Forget);
            let items = in_view(items, &frame.view, moves);
            steps.push(Step::Direct { at: to, items });
            return false;
        }
        // Where a shape moves, the places it was over cannot be told from the drawing
        if moves.is_some() && live_range(items, is_live).is_some_and(|(_, _, is_heavy)| is_heavy) {
            let items = in_view(items, &frame.view, moves);
            steps.push(Step::Direct { at: to, items });
            return false;
        }
        if (frame.width, frame.height) != (self.width, self.height) {
            self.forget();
            steps.push(Step::Forget);
        }
        (self.width, self.height) = (frame.width, frame.height);

        let (first, end) = self.split(items, is_live);
        let (under, rest) = items.split_at(first);
        let (moving, over) = rest.split_at(end - first);
        if self.layers[0].is_some() && (to.sx, to.sy) != (self.at.sx, self.at.sy) {
            let is_as_painted = moving.is_empty()
                && same(self.shapes(Which::Under), under)
                && same(self.shapes(Which::Over), over);
            if !frame.is_sharp && is_as_painted && self.draw_scaled(steps, items, to) {
                return true;
            }
            self.empty(steps, Which::Under);
            self.empty(steps, Which::Over);
        }
        if self.layers[0].is_some() {
            self.pan(steps, to);
        }
        if self.shapes(Which::Under).is_empty() && self.shapes(Which::Over).is_empty() {
            self.at = to;
        }

        let alone = under.len().checked_sub(self.shapes(Which::Over).len());
        let is_merged = over.is_empty() && !self.shapes(Which::Over).is_empty();
        if let Some(alone) = alone
            && is_merged
            && same(&under[alone..], self.shapes(Which::Over))
        {
            self.update(steps, Which::Under, &under[..alone]);
            steps.push(Step::Merge);
            self.layers[0] = Some(under.to_vec());
        } else {
            self.update(steps, Which::Under, under);
        }
        if over.is_empty() {
            self.empty(steps, Which::Over);
        } else {
            self.update(steps, Which::Over, over);
        }

        self.show(steps, Which::Under);
        let moving = in_view(moving, &frame.view, moves);
        if !moving.is_empty() {
            steps.push(Step::Direct {
                at: self.at,
                items: moving,
            });
        }
        self.show(steps, Which::Over);
        false
    }

    fn show(&self, steps: &mut Vec<Step>, which: Which) {
        if !self.shapes(which).is_empty() {
            steps.push(Step::Show(which));
        }
    }

    /// Where the items that are painted on each redraw begin and end. The pictures are of those
    /// before and after them
    fn split(&self, items: &[Item], is_live: &dyn Fn(&Item) -> bool) -> (usize, usize) {
        // With many shapes between those that move, only the places they move over are painted
        if let Some((first, end, false)) = live_range(items, is_live) {
            return (first, end);
        }
        // The pictures stay split where they are, so that the next move of a shape is quick too
        let lowest = self.shapes(Which::Over).first();
        let at = lowest.map(|lowest| items.partition_point(|item| item.compare(lowest).is_lt()));
        let at = at.unwrap_or(items.len());
        (at, at)
    }

    fn empty(&mut self, steps: &mut Vec<Step>, which: Which) {
        if let Some(shapes) = &mut self.layers[which as usize]
            && !shapes.is_empty()
        {
            shapes.clear();
            steps.push(Step::Erase(which));
        }
    }

    fn whole(&self) -> Pixels {
        [0.0, 0.0, self.width, self.height]
    }

    fn paint(
        &self,
        steps: &mut Vec<Step>,
        on: Which,
        is_anew: bool,
        parts: Vec<Pixels>,
        items: &[Item],
    ) {
        let items = in_parts(items, &parts, &self.at);
        if is_anew || !items.is_empty() {
            steps.push(Step::Paint {
                on,
                is_anew,
                parts,
                at: self.at,
                items,
            });
        }
    }

    fn repaint(&self, steps: &mut Vec<Step>, which: Which, parts: Vec<Pixels>) {
        if !parts.is_empty() {
            self.paint(steps, which, true, parts, self.shapes(which));
        }
    }

    fn in_pixels(&self, [x, y, width, height]: Box4) -> Pixels {
        const EDGE: f64 = 1.0;
        let Placement { sx, sy, tx, ty } = self.at;
        [
            (floor(x * sx + tx) - EDGE).max(0.0),
            (floor(y * sy + ty) - EDGE).max(0.0),
            (ceil((x + width) * sx + tx) + EDGE).min(self.width),
            (ceil((y + height) * sy + ty) + EDGE).min(self.height),
        ]
    }

    /// Makes a picture show `next`, painting only where it differs from what it shows
    fn update(&mut self, steps: &mut Vec<Step>, which: Which, next: &[Item]) {
        let before = self.layers[which as usize].get_or_insert_default();
        if same(before, next) {
            return;
        }
        let before = core::mem::replace(before, next.to_vec());
        let (removed, added) = differences(&before, next);
        let is_all_on_top = removed.is_empty()
            && next.len() == before.len() + added.len()
            && added.first().is_some_and(|one| one.is(&next[before.len()]));
        if is_all_on_top {
            return self.paint(steps, which, false, vec![self.whole()], &added);
        }
        let changed = removed
            .iter()
            .chain(&added)
            .filter(|item| !item.shape.reach.is_hidden);
        let count = changed.clone().count();
        let mut parts = Vec::new();
        let mut covered = 0.0;
        for item in changed {
            let reach = match item.shape.reach.with_letters {
                Some(reach) if count <= MOST_PARTS => reach,
                _ => return self.repaint(steps, which, vec![self.whole()]),
            };
            let part = self.in_pixels(reach);
            if part[2] > part[0] && part[3] > part[1] {
                covered += area(&part);
                parts.push(part);
            }
        }
        if covered > MOST_IN_PARTS * self.width * self.height {
            parts = vec![self.whole()];
        }
        self.repaint(steps, which, parts);
    }

    /// Moves the pictures to `to`, which has the scale they have, by whole pixels
    fn pan(&mut self, steps: &mut Vec<Step>, to: Placement) {
        let (x, y) = (round(to.tx - self.at.tx), round(to.ty - self.at.ty));
        if x == 0.0 && y == 0.0 {
            return;
        }
        let (width, height) = (self.width, self.height);
        let stays = [
            x.max(0.0).min(width),
            y.max(0.0).min(height),
            (width + x).min(width).max(0.0),
            (height + y).min(height).max(0.0),
        ];
        let is_seen_before = area(&stays) >= (1.0 - MOST_IN_PARTS) * width * height;
        self.at = if is_seen_before {
            Placement {
                tx: self.at.tx + x,
                ty: self.at.ty + y,
                ..to
            }
        } else {
            to
        };
        for which in [Which::Under, Which::Over] {
            if self.shapes(which).is_empty() {
                continue;
            }
            if is_seen_before {
                steps.push(Step::Shift { which, x, y });
                self.repaint(steps, which, around(stays, width, height));
            } else {
                self.repaint(steps, which, vec![self.whole()]);
            }
        }
    }

    /// Shows the pictures at another scale, and paints the shapes only around them. `false` when
    /// that is not worth it
    fn draw_scaled(&self, steps: &mut Vec<Step>, items: &[Item], to: Placement) -> bool {
        let (by_x, by_y) = (to.sx / self.at.sx, to.sy / self.at.sy);
        if by_x.min(by_y) < SMALLEST_SCALE || by_x.max(by_y) > LARGEST_SCALE {
            return false;
        }
        let (width, height) = (self.width, self.height);
        let (x, y) = (to.tx - self.at.tx * by_x, to.ty - self.at.ty * by_y);
        let inner = [
            ceil(x).max(0.0).min(width),
            ceil(y).max(0.0).min(height),
            floor(x + width * by_x).min(width).max(0.0),
            floor(y + height * by_y).min(height).max(0.0),
        ];
        if inner[2] <= inner[0] || inner[3] <= inner[1] {
            return false;
        }
        if area(&inner) < (1.0 - MOST_IN_PARTS) * width * height {
            return false;
        }
        steps.push(Step::Scaled {
            to: [x, y, width * by_x, height * by_y],
            inner,
            has: [Which::Under, Which::Over].map(|which| !self.shapes(which).is_empty()),
        });
        let parts = around(inner, width, height);
        if !parts.is_empty() {
            let items = in_parts(items, &parts, &to);
            steps.push(Step::Around {
                parts,
                at: to,
                items,
            });
        }
        true
    }
}

/// What is only in `before`, and what is only in `next`
fn differences(before: &[Item], next: &[Item]) -> (Vec<Item>, Vec<Item>) {
    let most = before.iter().chain(next).map(|item| item.number).max();
    let mut places: Vec<Option<&Item>> = vec![None; most.map_or(0, |most| most as usize + 1)];
    for item in before {
        places[item.number as usize] = Some(item);
    }
    let mut added = Vec::new();
    for item in next {
        let place = &mut places[item.number as usize];
        if place.is_some_and(|known| known.is(item)) {
            *place = None;
        } else {
            added.push(item.clone());
        }
    }
    let is_removed = |item: &&Item| places[item.number as usize].is_some();
    (before.iter().filter(is_removed).cloned().collect(), added)
}
