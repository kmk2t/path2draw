//! Shapes that stay as they are, kept in pictures of the size of the canvas, so that a redraw of a
//! drawing with many shapes paints only what changed. A shape that is being drawn or moved is
//! painted on each redraw, between the picture of the shapes under it and the one of those over it.
//!
//! When many shapes are moved together, they are in a picture of their own, which is moved as long
//! as they move by whole pixels: then it shows what painting them again would.
//!
//! A pan moves the pictures by whole pixels, so the shapes can be up to half a pixel from their
//! place until the pictures are painted anew. A zoom scales them, until it rests.

use super::order::Item;
use crate::geometry::Box4;
use crate::geometry::num::{ceil, floor};
use crate::scene::reach::overlap;
use crate::scene::value::{Key, Object, Value, key};
use alloc::sync::Arc;
use alloc::vec;
use alloc::vec::Vec;

/// From about the path data of 120 lines of the pen. Below it, a redraw paints every shape
const HEAVY: usize = 40_000;
/// Repainting more than this share of the canvas in parts is no cheaper than painting all of it
const MOST_IN_PARTS: f64 = 0.5;
const MOST_PARTS: usize = 64;
/// A shape this close to a whole pixel looks the same there: no pixel changes by more than one step
/// of its 256
const SAME_PIXEL: f64 = 1.0 / 256.0;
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
    /// Shapes between the two that move together
    Moving = 2,
}

const ALL: [Which; 3] = [Which::Under, Which::Over, Which::Moving];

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
    /// Lay a picture on the picture `Under`
    Merge(Which),
    /// `Under` and `Moving` change places
    Swap,
    /// Lay a picture on the canvas, this far from its place
    Show { which: Which, x: f64, y: f64 },
    /// Lay the picture `Under` on the canvas, in these parts only
    ShowParts(Vec<Pixels>),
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
    layers: [Option<Vec<Item>>; 3],
    at: Placement,
    /// Where `Moving` was painted
    moving_at: Placement,
    width: f64,
    height: f64,
}

fn area([left, top, right, bottom]: &Pixels) -> f64 {
    (right - left) * (bottom - top)
}

fn same(a: &[Item], b: &[Item]) -> bool {
    a.len() == b.len() && a.iter().zip(b).all(|(a, b)| a.is(b))
}

/// How the shapes of a picture have moved since it was painted
enum Way {
    /// All by this many whole pixels
    Whole(f64, f64),
    /// In another way
    Other,
    /// It is not of these shapes
    OfOthers,
}

/// From `before`, painted at `from`, to `now` at `to`
fn way(before: &[Item], now: &[Item], from: &Placement, to: &Placement) -> Way {
    let is_same = |(a, b): (&Item, &Item)| a.number == b.number;
    let (Some(first), Some(first_now)) = (before.first(), now.first()) else {
        return Way::OfOthers;
    };
    if before.len() != now.len() || !before.iter().zip(now).all(is_same) {
        return Way::OfOthers;
    }
    let by = |a: &Item, b: &Item| {
        let [.., e, f] = a.shape.reach.matrix;
        let [.., to_e, to_f] = b.shape.reach.matrix;
        let x = (to_e - e) * to.sx + to.tx - from.tx;
        [x, (to_f - f) * to.sy + to.ty - from.ty]
    };
    let [x, y] = by(first, first_now).map(round);
    let is_near =
        |[by_x, by_y]: [f64; 2]| (by_x - x).abs() <= SAME_PIXEL && (by_y - y).abs() <= SAME_PIXEL;
    let is_moved = |(a, b): (&Item, &Item)| {
        a.is_faint == b.is_faint && is_near(by(a, b)) && is_only_moved(a, b)
    };
    if before.iter().zip(now).all(is_moved) {
        Way::Whole(x, y)
    } else {
        Way::Other
    }
}

/// Whether the shapes are alike but for their places
fn is_only_moved(a: &Item, b: &Item) -> bool {
    if Arc::ptr_eq(&a.shape, &b.shape) {
        return true;
    }
    if a.shape.reach.matrix[..4] != b.shape.reach.matrix[..4] {
        return false;
    }
    if a.shape.look != 0 && a.shape.look == b.shape.look {
        return true;
    }
    let (a, b) = (&a.shape.value, &b.shape.value);
    let count =
        |one: &Object| one.properties().len() - !one.get(&key::TRANSFORM).is_undefined() as usize;
    let is_there = |(key, own): &(Key, Value)| {
        let other = b.get(key);
        *key == key::TRANSFORM || own.is_shared_with(other) || own == other
    };
    count(a) == count(b) && a.properties().iter().all(is_there)
}

/// What is left of the canvas beside `inner`
fn beside([left, top, right, bottom]: Pixels, width: f64, height: f64) -> Vec<Pixels> {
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
    let is_far = |item: &Item| {
        let mut boxes = boxes.iter();
        boxes.all(|[x, y, width, height]| item.near.is_far([*x, *y], [x + width, y + height], 0.0))
    };
    let shows = |item: &&Item| {
        if is_far(item) {
            return false;
        }
        let is_near = |own: Box4| boxes.iter().any(|part| overlap(&own, part));
        item.shape.reach.is_seen && item.shape.reach.with_letters().is_none_or(is_near)
    };
    items.iter().filter(shows).cloned().collect()
}

impl Layers {
    /// The pictures are gone
    pub fn forget(&mut self) {
        self.layers = [None, None, None];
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

        let live = live_range(items, is_live);
        let (first, end) = self.split(items, live);
        let (under, rest) = items.split_at(first);
        let (moving, over) = rest.split_at(end - first);
        if self.layers[0].is_some() && (to.sx, to.sy) != (self.at.sx, self.at.sy) {
            let is_as_painted = moving.is_empty()
                && same(self.shapes(Which::Under), under)
                && same(self.shapes(Which::Over), over);
            if !frame.is_sharp && is_as_painted && self.draw_scaled(steps, items, to) {
                return true;
            }
            for which in ALL {
                self.empty(steps, which);
            }
        }
        if self.layers[0].is_some() {
            self.pan(steps, to);
        }
        if ALL.iter().all(|which| self.shapes(*which).is_empty()) {
            self.at = to;
        }
        if live.is_none() {
            self.put_down(steps, under);
        } else if moves.is_none() && self.draw_beside(steps, items, is_live, frame) {
            return false;
        }
        let is_all = under.is_empty() && over.is_empty();
        let carried = if moves.is_none() && is_heavy(moving.iter()) {
            self.pick_up(steps, moving, is_all)
        } else {
            None
        };

        let alone = under.len().checked_sub(self.shapes(Which::Over).len());
        let is_merged = over.is_empty() && !self.shapes(Which::Over).is_empty();
        if let Some(alone) = alone
            && is_merged
            && same(&under[alone..], self.shapes(Which::Over))
        {
            self.update(steps, Which::Under, &under[..alone]);
            steps.push(Step::Merge(Which::Over));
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
        if let Some(by) = carried {
            self.show_moving(steps, moving, by);
        } else {
            self.paint_directly(steps, in_view(moving, &frame.view, moves));
        }
        self.show(steps, Which::Over);
        false
    }

    fn paint_directly(&self, steps: &mut Vec<Step>, items: Vec<Item>) {
        if !items.is_empty() {
            steps.push(Step::Direct { at: self.at, items });
        }
    }

    fn show(&self, steps: &mut Vec<Step>, which: Which) {
        if !self.shapes(which).is_empty() {
            let (x, y) = (0.0, 0.0);
            steps.push(Step::Show { which, x, y });
        }
    }

    /// Where the items that are painted on each redraw begin and end. The pictures are of those
    /// before and after them
    fn split(&self, items: &[Item], live: Option<(usize, usize, bool)>) -> (usize, usize) {
        // With many shapes between those that move, only the places they move over are painted
        if let Some((first, end, false)) = live {
            return (first, end);
        }
        // The pictures stay split where they are, so that the next move of a shape is quick too
        let lowest = self.shapes(Which::Over).first();
        let at = lowest.map(|lowest| items.partition_point(|item| item.compare(lowest).is_lt()));
        let at = at.unwrap_or(items.len());
        (at, at)
    }

    /// Draws a few shapes that change with all others in one picture, so that nothing has to be
    /// painted when a drag begins. Where others lie over them, all that is there is painted on the
    /// canvas. `false` when that is too much: then the picture is split
    fn draw_beside(
        &mut self,
        steps: &mut Vec<Step>,
        items: &[Item],
        is_live: &dyn Fn(&Item) -> bool,
        frame: &Frame,
    ) -> bool {
        let is_split = [Which::Over, Which::Moving].map(|which| !self.shapes(which).is_empty());
        let changing = || items.iter().filter(|item| is_live(item));
        if is_split != [false; 2] || is_heavy(changing()) {
            return false;
        }
        let mut around = [f64::INFINITY, f64::INFINITY, 0.0, 0.0];
        for item in changing().filter(|item| item.shape.reach.is_seen) {
            let Some(reach) = item.shape.reach.with_letters() else {
                return false;
            };
            let [left, top, right, bottom] = self.in_pixels(reach);
            if right > left && bottom > top {
                let [x, y, to_x, to_y] = around;
                around = [x.min(left), y.min(top), to_x.max(right), to_y.max(bottom)];
            }
        }
        let parts = vec![around];
        let there = if around[0] < around[2] {
            in_parts(items, &parts, &self.at)
        } else {
            Vec::new()
        };
        let first = there.iter().position(is_live).unwrap_or(there.len());
        let is_covered = there[first..].iter().any(|item| !is_live(item));
        if is_covered && is_heavy(there.iter().filter(|item| !is_live(item))) {
            return false;
        }
        let before = self.shapes(Which::Under);
        let mut others = items.iter().filter(|item| !is_live(item));
        let is_same = before
            .iter()
            .all(|a| others.next().is_some_and(|b| a.is(b)));
        if !is_same || others.next().is_some() {
            let others = items.iter().filter(|item| !is_live(item));
            self.update(steps, Which::Under, &others.cloned().collect::<Vec<_>>());
        }
        if is_covered {
            steps.push(Step::ShowParts(beside(around, self.width, self.height)));
            steps.push(Step::Around {
                parts,
                at: self.at,
                items: there,
            });
        } else {
            self.show(steps, Which::Under);
            let changing: Vec<_> = changing().cloned().collect();
            self.paint_directly(steps, in_view(&changing, &frame.view, None));
        }
        true
    }

    /// Gets the picture of the shapes that move together ready, and gives how far they are from it.
    /// `None` when they do not move by whole pixels, or change in another way: then they are painted.
    /// `is_all`: there are no others
    fn pick_up(
        &mut self,
        steps: &mut Vec<Step>,
        moving: &[Item],
        is_all: bool,
    ) -> Option<[f64; 2]> {
        if is_all && self.shapes(Which::Moving).is_empty() {
            let way = way(self.shapes(Which::Under), moving, &self.at, &self.at);
            if let Way::Whole(x, y) = way {
                steps.push(Step::Swap);
                self.layers
                    .swap(Which::Under as usize, Which::Moving as usize);
                self.moving_at = self.at;
                return Some([x, y]);
            }
        }
        match way(
            self.shapes(Which::Moving),
            moving,
            &self.moving_at,
            &self.at,
        ) {
            Way::Whole(x, y) => Some([x, y]),
            Way::Other => None,
            Way::OfOthers => {
                self.layers[Which::Moving as usize] = Some(moving.to_vec());
                self.moving_at = self.at;
                self.repaint(steps, Which::Moving, vec![self.whole()]);
                Some([0.0; 2])
            }
        }
    }

    /// Shows the picture of the shapes that move where they are now
    fn show_moving(&mut self, steps: &mut Vec<Step>, moving: &[Item], [x, y]: [f64; 2]) {
        let which = Which::Moving;
        let parts = beside(self.stays(x, y), self.width, self.height);
        let items = in_parts(moving, &parts, &self.at);
        if is_heavy(items.iter()) {
            self.move_picture(steps, moving, x, y);
            return self.show(steps, which);
        }
        steps.push(Step::Show { which, x, y });
        if !items.is_empty() {
            let at = self.at;
            steps.push(Step::Around { parts, at, items });
        }
    }

    /// Moves the picture `Moving` to where its shapes are now
    fn move_picture(&mut self, steps: &mut Vec<Step>, moving: &[Item], x: f64, y: f64) {
        let which = Which::Moving;
        self.layers[which as usize] = Some(moving.to_vec());
        self.moving_at = self.at;
        if x != 0.0 || y != 0.0 {
            steps.push(Step::Shift { which, x, y });
            self.repaint(
                steps,
                which,
                beside(self.stays(x, y), self.width, self.height),
            );
        }
    }

    /// The shapes that were moved rest: their picture goes onto the one `Under`, whose shapes are to
    /// be `under`
    fn put_down(&mut self, steps: &mut Vec<Step>, under: &[Item]) {
        let (below, moved) = [Which::Under, Which::Moving]
            .map(|which| self.shapes(which))
            .into();
        if moved.is_empty() {
            return;
        }
        let is_below = under.len() == below.len() + moved.len();
        let (below_now, now) = under.split_at(if is_below { below.len() } else { 0 });
        let way = way(moved, now, &self.moving_at, &self.at);
        if let Way::Whole(x, y) = way
            && same(below, below_now)
        {
            self.move_picture(steps, now, x, y);
            if below_now.is_empty() {
                steps.push(Step::Swap);
                self.layers
                    .swap(Which::Under as usize, Which::Moving as usize);
            } else {
                steps.push(Step::Merge(Which::Moving));
                self.layers[Which::Under as usize] = Some(under.to_vec());
            }
        }
        self.empty(steps, Which::Moving);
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
        let before = core::mem::take(before);
        let count = before.len();
        let (removed, added) = differences(&before, next);
        self.layers[which as usize] = Some(changed_to(before, next, &added));
        let is_all_on_top = removed.is_empty()
            && next.len() == count + added.len()
            && added.first().is_some_and(|one| one.is(&next[count]));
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
            let reach = match item.shape.reach.with_letters() {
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

    /// What a picture still shows of the canvas once it is moved
    fn stays(&self, x: f64, y: f64) -> Pixels {
        let (width, height) = (self.width, self.height);
        [
            x.max(0.0).min(width),
            y.max(0.0).min(height),
            (width + x).min(width).max(0.0),
            (height + y).min(height).max(0.0),
        ]
    }

    /// Moves the pictures to `to`, which has the scale they have, by whole pixels
    fn pan(&mut self, steps: &mut Vec<Step>, to: Placement) {
        let (x, y) = (round(to.tx - self.at.tx), round(to.ty - self.at.ty));
        if x == 0.0 && y == 0.0 {
            return;
        }
        let (width, height) = (self.width, self.height);
        let stays = self.stays(x, y);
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
                self.repaint(steps, which, beside(stays, width, height));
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
        let parts = beside(inner, width, height);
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

/// The items of `next`, of which only `added` are not in `before`. The others are moved out of there:
/// to copy an item counts its shape once more, and all shapes together are far more than their list
fn changed_to(before: Vec<Item>, next: &[Item], added: &[Item]) -> Vec<Item> {
    let most = added.iter().map(|item| item.number as usize).max();
    let mut is_added = vec![false; most.map_or(0, |most| most + 1)];
    for item in added {
        is_added[item.number as usize] = true;
    }
    let mut before = before.into_iter();
    let mut known = |item: &Item| {
        if is_added.get(item.number as usize) == Some(&true) {
            return None;
        }
        let known = before.find(|known| known.number == item.number);
        known.filter(|known| Arc::ptr_eq(&known.shape, &item.shape))
    };
    let all = next
        .iter()
        .map(|item| known(item).unwrap_or_else(|| item.clone()));
    all.collect()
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
