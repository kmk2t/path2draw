//! What a press or a box selects.

use super::groups::{Groups, Places, levels_around, path_of};
use crate::paint::order::{Item, Ordered};
use crate::paint::{IdSet, Painter};
use crate::scene::reach::{overlap, path_box_of};
use crate::scene::table::{Shape, Table};
use crate::scene::value::{Text, key};
use alloc::vec::Vec;

/// The ids of the selected shapes, which stay from one question to the next
#[derive(Default)]
pub struct Selected {
    ids: Vec<Text>,
    /// By the number of a shape: what it had as `born` when it was found under one of the ids. No
    /// other shape ever has both
    found: Vec<u64>,
    count: usize,
}

impl Selected {
    pub fn new(ids: Vec<Text>) -> Self {
        Selected {
            ids,
            ..Selected::default()
        }
    }

    pub fn ids(&self) -> &[Text] {
        &self.ids
    }

    /// The selected shapes that a tool can touch
    pub fn places(&mut self, items: &[Item]) -> Places {
        let mut places = self.known_places(items);
        if places.len() < self.count || self.count < self.ids.len() {
            // Some are new, or are there again
            self.find(items);
            places = self.known_places(items);
        }
        places.retain(|at| items[*at].shape.is_touchable());
        places
    }

    /// Whether each of them is there and `is_free`. `false` too when they were not looked for yet
    pub fn are(&self, table: &Table, is_free: impl Fn(&Shape) -> bool) -> bool {
        let is_there = |(number, born): (usize, &u64)| {
            let shape = table.at(number as u32).filter(|_| *born != 0);
            shape.is_some_and(|shape| shape.born + 1 == *born && is_free(shape))
        };
        let there = self.found.iter().enumerate();
        there.filter(|one| is_there(*one)).count() == self.ids.len()
    }

    fn known_places(&self, items: &[Item]) -> Places {
        let is_known = |item: &Item| {
            let born = self.found.get(item.number as usize);
            born.is_some_and(|born| *born != 0 && *born == item.shape.born + 1)
        };
        let places = items.iter().enumerate();
        places
            .filter(|(_, item)| is_known(item))
            .map(|(at, _)| at)
            .collect()
    }

    fn find(&mut self, items: &[Item]) {
        // Most often the ids are in the order of the shapes
        let mut in_order = self.ids.iter().peekable();
        let mut all = None;
        self.found.clear();
        self.count = 0;
        for Item { shape, number, .. } in items {
            let is_next = in_order.next_if(|id| id.bytes() == shape.id()).is_some();
            if !is_next {
                let ids = all.get_or_insert_with(|| IdSet::new(self.ids.clone()));
                if !ids.has(shape.id()) {
                    continue;
                }
            }
            let number = *number as usize;
            if self.found.len() <= number {
                self.found.resize(number + 1, 0);
            }
            // 0 is for a shape that is not selected
            self.found[number] = shape.born + 1;
            self.count += 1;
        }
    }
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
    pub fn new(painter: &Painter, selected: &Places, number: u32, is_second: bool) -> Self {
        let items = painter.ordered().items();
        let Some(place) = items.iter().position(|item| item.number == number) else {
            return Pressed::default();
        };
        let is_free = |level: &Places| is_free(painter, items, level);
        let mut levels = Groups::new(items).levels(place);
        let around = levels_around(&levels, selected);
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
