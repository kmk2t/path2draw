//! What a press or a box selects.

use super::groups::{Groups, Places, is_selectable, levels_around, path_of};
use crate::paint::order::{Item, Ordered};
use crate::paint::{IdSet, Painter};
use crate::scene::reach::{overlap, path_box_of};
use crate::scene::table::Shape;
use crate::scene::value::{Text, key};
use alloc::vec::Vec;

/// The selected shapes that a tool can touch
pub fn selected_in(items: &[Item], ids: &[Text]) -> Places {
    let ids = IdSet::new(ids.to_vec());
    let is_in = |shape: &Shape| ids.has(shape.id()) && is_selectable(shape);
    let places = items.iter().enumerate();
    places
        .filter(|(_, item)| is_in(&item.shape))
        .map(|(at, _)| at)
        .collect()
}

/// What a press selects. `further`: one level further in, for the second of two presses
#[derive(Default)]
pub struct Pressed {
    pub whole: Option<Places>,
    pub further: Option<Places>,
}

fn is_free(painter: &Painter, items: &[Item], places: &Places) -> bool {
    places.iter().all(|at| painter.is_free(&items[*at].shape))
}

impl Pressed {
    /// `number`: that of the shape that is hit
    pub fn new(painter: &Painter, selected: &[Text], number: u32, is_second: bool) -> Self {
        let items = painter.ordered().items();
        let Some(place) = items.iter().position(|item| item.number == number) else {
            return Pressed::default();
        };
        let is_free = |level: &Places| is_free(painter, items, level);
        let mut levels = Groups::new(items).levels(place);
        let around = levels_around(&levels, &selected_in(items, selected));
        let mut levels = levels.drain(around..);
        let first = levels.next();
        let mut further = None;
        let whole = first.filter(is_free);
        if is_second {
            further = levels.find(is_free);
        }
        Pressed { whole, further }
    }
}

/// The shapes that can be selected whose box touches the box, each with its whole outermost group
pub fn touched(painter: &Painter, selected: &[Text], low: [f64; 2], high: [f64; 2]) -> Places {
    let ordered: &Ordered = painter.ordered();
    let items = ordered.items();
    let groups = Groups::new(items);
    let unseen = ordered.unseen(selected);
    let mut is_known = alloc::vec![false; items.len()];
    let mut all = Vec::new();
    let seeing = painter.seeing();
    for (place, Item { shape, number, .. }) in items.iter().enumerate() {
        let is_met = !is_known[place] && painter.is_free(shape) && !unseen.contains(&place);
        let moved = seeing.as_ref().filter(|_| is_met);
        let moved = moved.and_then(|seeing| seeing.shape(*number));
        if !is_met || !is_touched(moved.as_ref().unwrap_or(shape), low, high) {
            continue;
        }
        let whole = if path_of(shape).is_empty() {
            Vec::from([place])
        } else {
            groups.levels(place).swap_remove(0)
        };
        whole.iter().for_each(|at| is_known[*at] = true);
        if is_free(painter, items, &whole) {
            all.extend(whole);
        }
    }
    all
}

fn is_touched(shape: &Shape, low: [f64; 2], high: [f64; 2]) -> bool {
    let value = &shape.value;
    let Some(mut bounds) = shape.reach.path else {
        return false;
    };
    if !value.get(&key::TRANSFORM).is_undefined() {
        // The one that is known is larger, and not rounded as the other one
        let by = 1e-6 * (1.0 + high[0].abs().max(high[1].abs()));
        let near = [
            low[0] - by,
            low[1] - by,
            high[0] - low[0] + 2.0 * by,
            high[1] - low[1] + 2.0 * by,
        ];
        if shape
            .reach
            .drawn
            .is_some_and(|drawn| !overlap(&drawn, &near))
        {
            return false;
        }
        let Some(exact) = path_box_of(value, &shape.reach) else {
            return false;
        };
        bounds = exact;
    }
    let [x, y, width, height] = bounds;
    x <= high[0] && x + width >= low[0] && y <= high[1] && y + height >= low[1]
}
