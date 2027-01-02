//! The groups of a drawing. The shapes name them: a shape has the ids of its groups from the
//! outermost in, and a group is known by all ids up to its own.

use crate::paint::order::Item;
use crate::scene::table::Shape;
use crate::scene::value::{Text, Value, key};
use crate::sort::sort;
use alloc::sync::Arc;
use alloc::vec::Vec;

/// Places in the order in which the shapes are drawn, from the lowest
pub type Places = Vec<usize>;

pub fn path_of(shape: &Shape) -> Arc<[Value]> {
    let path = shape.value.get(&key::GROUPS).items();
    path.unwrap_or_else(|| Arc::new([]))
}

pub fn is_selectable(shape: &Shape) -> bool {
    !shape.reach.is_hidden && shape.value.get(&key::LOCKED).is_undefined()
}

#[derive(Clone)]
struct Member {
    path: Arc<[Value]>,
    place: usize,
}

fn ids(path: &[Value]) -> impl Iterator<Item = &[u8]> {
    path.iter()
        .map(|id| id.text().map_or(&b""[..], Text::bytes))
}

pub struct Groups<'a> {
    items: &'a [Item],
    /// The shapes that are in a group. Those of a group are beside each other
    members: Vec<Member>,
}

impl<'a> Groups<'a> {
    pub fn new(items: &'a [Item]) -> Self {
        let member = |(place, item): (usize, &Item)| {
            if item.shape.value.get(&key::GROUPS).is_undefined() {
                return None;
            }
            let path = path_of(&item.shape);
            (!path.is_empty()).then_some(Member { path, place })
        };
        let mut members = items.iter().enumerate().filter_map(member).collect();
        sort(&mut members, |a: &Member, b| ids(&a.path).cmp(ids(&b.path)));
        Groups { items, members }
    }

    fn is_selectable(&self, place: usize) -> bool {
        is_selectable(&self.items[place].shape)
    }

    /// What presses on a shape select, from the outermost group in to the shape alone: of each level
    /// the shapes that can be selected, without a level that has the same ones as the one around it
    pub fn levels(&self, place: usize) -> Vec<Places> {
        let path = path_of(&self.items[place].shape);
        let mut levels: Vec<Places> = Vec::new();
        let mut add = |level: Places| {
            if levels.last().is_none_or(|last| last.len() != level.len()) {
                levels.push(level);
            }
        };
        let mut members = &self.members[..];
        for (depth, id) in path.iter().enumerate() {
            let id = ids(core::slice::from_ref(id)).next();
            let own = |member: &Member| ids(&member.path).nth(depth).cmp(&id);
            let start = members.partition_point(|member| own(member).is_lt());
            let end = members.partition_point(|member| own(member).is_le());
            members = &members[start..end];
            let places = members.iter().map(|member| member.place);
            let mut level = places.filter(|at| self.is_selectable(*at)).collect();
            sort(&mut level, usize::cmp);
            add(level);
        }
        add(Vec::from([place]));
        levels
    }

    /// The parts of a selection: each group that is selected whole, and each shape beside them
    pub fn parts(&self, selected: &[usize]) -> Vec<Places> {
        let mut is_left = self.marked(selected);
        let mut parts = Vec::new();
        for place in selected {
            if !is_left[*place] {
                continue;
            }
            let is_whole = |level: &Places| level.iter().all(|at| is_left[*at]);
            if let Some(part) = self.levels(*place).into_iter().find(is_whole) {
                part.iter().for_each(|at| is_left[*at] = false);
                parts.push(part);
            }
        }
        parts
    }

    /// The hidden and locked shapes that go along with the selected ones: those of each group whose
    /// other shapes are all selected
    pub fn going_along(&self, selected: &[usize]) -> Places {
        if self.members.is_empty() {
            return Places::new();
        }
        let is_selected = self.marked(selected);
        let mut goes = self.marked(&[]);
        let mut before: &[Value] = &[];
        for (first, member) in self.members.iter().enumerate() {
            let path = &member.path[..];
            let shared = ids(before).zip(ids(path)).take_while(|(a, b)| a == b);
            // The groups of which this is the first shape
            for depth in shared.count()..path.len() {
                let group = &path[..=depth];
                let is_in = |other: &&Member| {
                    other.path.len() > depth && ids(&other.path[..=depth]).eq(ids(group))
                };
                let places = || {
                    let members = self.members[first..].iter().take_while(is_in);
                    members.map(|member| member.place)
                };
                let mut selectable = places().filter(|at| self.is_selectable(*at)).peekable();
                if selectable.peek().is_some() && selectable.all(|at| is_selected[at]) {
                    places()
                        .filter(|at| !self.is_selectable(*at))
                        .for_each(|at| goes[at] = true);
                }
            }
            before = path;
        }
        (0..goes.len()).filter(|at| goes[*at]).collect()
    }

    fn marked(&self, places: &[usize]) -> Vec<bool> {
        let mut marked = alloc::vec![false; self.items.len()];
        places.iter().for_each(|at| marked[*at] = true);
        marked
    }
}

/// How many of the levels there are down to the innermost that has all of the places and more
pub fn levels_around(levels: &[Places], selected: &[usize]) -> usize {
    let is_around = |level: &Places| {
        level.len() > selected.len() && selected.iter().all(|at| level.binary_search(at).is_ok())
    };
    if selected.is_empty() {
        return 0;
    }
    levels.iter().rposition(is_around).map_or(0, |at| at + 1)
}
