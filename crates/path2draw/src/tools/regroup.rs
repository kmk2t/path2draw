//! What an app does with several shapes at once, by their ids and those of groups: to group them,
//! to copy, align and remove them. Each writes into an `Update` and gives ids.

use super::frame::Frame;
use super::groups::is_selectable;
use crate::scene::ids::Ids;
use crate::scene::reach::{Reach, matrix_of};
use crate::scene::table::Shape;
use crate::scene::update::{Fault, Update, ids_of, path_of_shape};
use crate::scene::value::{Key, Object, Text, Value, key};
use crate::sort::sort;
use alloc::sync::Arc;
use alloc::vec::Vec;

type Written = Result<Vec<Text>, Fault>;

/// A group by its path: its id after those of the groups around it, with "/" between them, which is
/// in no id
type Path = Text;

fn join(around: Option<&Path>, id: &Text) -> Path {
    match around {
        None => id.clone(),
        Some(around) => Text::new(&[around.bytes(), b"/", id.bytes()].concat()),
    }
}

fn id_of(path: &Path) -> Text {
    let id = path.bytes().rsplit(|c| *c == b'/').next();
    Text::new(id.unwrap_or_default())
}

/// The groups of a shape, from the outermost in
fn paths_of(shape: &Shape) -> Vec<Path> {
    let mut paths: Vec<Path> = Vec::new();
    for id in ids_of(shape.value.get(&key::GROUPS)) {
        paths.push(join(paths.last(), &id));
    }
    paths
}

/// The ids with that of a group replaced by those of its shapes, without the hidden and locked ones
/// for `only_selectable`. It stays when there are none. An id that a shape has means the shape.
pub fn shape_ids(shapes: &[Arc<Shape>], ids: &[Text], only_selectable: bool) -> Vec<Text> {
    let mut own = Ids::default();
    let id_of = |shape: &Shape| Text::new(shape.id());
    shapes.iter().for_each(|shape| {
        own.find_or_add(&id_of(shape));
    });
    let (mut listed, mut by_group) = (Ids::default(), Ids::default());
    let mut all = Vec::new();
    for id in ids {
        let is_member = |shape: &&Arc<Shape>| {
            (!only_selectable || is_selectable(shape))
                && ids_of(shape.value.get(&key::GROUPS)).any(|own| own == *id)
        };
        let mut members = Vec::new();
        if own.find(id.bytes()).is_none() {
            members.extend(shapes.iter().filter(is_member).map(|shape| id_of(shape)));
        }
        if members.is_empty() {
            listed.find_or_add(id);
            if by_group.find(id.bytes()).is_none() {
                all.push(id.clone());
            }
        }
        for member in members {
            if listed.find(member.bytes()).is_none() {
                listed.find_or_add(&member);
                by_group.find_or_add(&member);
                all.push(member);
            }
        }
    }
    all
}

/// The shapes that are given, and which groups are given whole: those whose shapes that can be
/// selected are all given. Their hidden and locked shapes are given too.
pub struct Given {
    shapes: Vec<Arc<Shape>>,
    paths: Ids,
    /// By the number of the path
    groups: Vec<Group>,
}

struct Group {
    members: Vec<usize>,
    is_whole: bool,
}

impl Given {
    pub fn new(all: &[Arc<Shape>], ids: &[Text]) -> Self {
        let mut asked = Ids::default();
        ids.iter().for_each(|id| {
            asked.find_or_add(id);
        });
        let is_asked = |shape: &Arc<Shape>| asked.find(shape.id()).is_some();
        let mut is_given: Vec<bool> = all.iter().map(is_asked).collect();
        let mut paths = Ids::default();
        let mut groups: Vec<Group> = Vec::new();
        for (place, shape) in all.iter().enumerate() {
            for path in paths_of(shape) {
                let number = paths.find_or_add(&path) as usize;
                if number == groups.len() {
                    groups.push(Group {
                        members: Vec::new(),
                        is_whole: false,
                    });
                }
                groups[number].members.push(place);
            }
        }
        let is_whole = |group: &Group, is_given: &[bool]| {
            let can_be_selected = |at: &&usize| is_selectable(&all[**at]);
            let has_any = group.members.iter().any(|at| can_be_selected(&at));
            let mut counted = group
                .members
                .iter()
                .filter(|at| !has_any || can_be_selected(at));
            counted.all(|at| is_given[*at])
        };
        // A group comes before those in it
        for group in &groups {
            if is_whole(group, &is_given) {
                group.members.iter().for_each(|at| is_given[*at] = true);
            }
        }
        for group in &mut groups {
            group.is_whole = is_whole(group, &is_given);
        }
        let given = all.iter().zip(&is_given).filter(|(_, is_given)| **is_given);
        Given {
            shapes: given.map(|(shape, _)| shape.clone()).collect(),
            paths,
            groups,
        }
    }

    fn group(&self, path: &Path) -> Option<&Group> {
        self.paths
            .find(path.bytes())
            .map(|at| &self.groups[at as usize])
    }

    fn is_whole(&self, path: &Path) -> bool {
        self.group(path).is_some_and(|group| group.is_whole)
    }
}

/// Gives the groups for a shape of which some are kept, in another one around. Two groups that would
/// become one, as they get the same path, stay two: the later one gets a new id.
struct Regrouping<'a> {
    given: &'a Given,
    /// The paths that came, and for each path that was the one it has now
    taken: Ids,
    before: Ids,
    now: Vec<Path>,
}

impl<'a> Regrouping<'a> {
    fn new(given: &'a Given) -> Self {
        Regrouping {
            given,
            taken: Ids::default(),
            before: Ids::default(),
            now: Vec::new(),
        }
    }

    fn groups(
        &mut self,
        update: &mut Update,
        kept: &[Path],
        around: Option<&Path>,
    ) -> Result<Vec<Text>, Fault> {
        let mut parent = around.cloned();
        for path in kept {
            let number = self.before.find_or_add(path) as usize;
            if number == self.now.len() {
                let mut next = join(parent.as_ref(), &id_of(path));
                let is_taken = self.taken.find(next.bytes()).is_some();
                if next != *path && (is_taken || self.given.group(&next).is_some()) {
                    next = join(parent.as_ref(), &update.new_id()?);
                }
                self.taken.find_or_add(&next);
                self.now.push(next);
            }
            parent = Some(self.now[number].clone());
        }
        let ids = parent
            .iter()
            .flat_map(|path| path.bytes().split(|c| *c == b'/'));
        Ok(ids.map(Text::new).collect())
    }
}

/// The groups for an item, with the motions and the filters of them, after `kept` became the last
/// ones of `next`
fn set_groups(item: &mut Object, shape: &Shape, next: &[Text], kept: &[Path]) {
    let around = next.len() - kept.len();
    for name in [key::GROUP_MOTIONS, key::GROUP_FILTERS] {
        let Some(all) = shape.value.get(&name).object() else {
            continue;
        };
        let mut own = Object::default();
        for (i, id) in next.iter().enumerate() {
            let before = match i.checked_sub(around) {
                None => id.clone(),
                Some(i) => id_of(&kept[i]),
            };
            let one = all.get(&Key::new(before.bytes()));
            if !one.is_undefined() {
                own.set(Key::new(id.bytes()), one.clone());
            }
        }
        item.remove(&name);
        if !own.properties().is_empty() {
            item.set(name, Value::Object(own));
        }
    }
    let groups = next.iter().cloned().map(Value::Text).collect();
    item.set(key::GROUPS, Value::List(groups));
}

fn beside(side: &str, shape: &Shape) -> (Key, Value) {
    let target = shape.value.get(&key::ID).clone();
    let beside = Object::new([(Key::new(side.as_bytes()), target)].into());
    (key::Z, Value::Object(beside))
}

fn with_id(shape: &Shape) -> Object {
    Object::new([(key::ID, shape.value.get(&key::ID).clone())].into())
}

/// The id of the group, which may be there already, or none when there are fewer than two shapes
pub fn group(update: &mut Update, given: &Given) -> Written {
    let [first, _, ..] = &given.shapes[..] else {
        return Ok(Vec::new());
    };
    let paths: Vec<Vec<Path>> = given.shapes.iter().map(|shape| paths_of(shape)).collect();
    let is_shared =
        |(depth, path): &(usize, Path)| paths.iter().all(|own| own.get(*depth) == Some(path));
    let shared: Vec<_> = paths_of(first)
        .into_iter()
        .enumerate()
        .take_while(is_shared)
        .collect();
    let around = shared.last().map(|(_, path)| path);
    if let Some(around) = around
        && given.is_whole(around)
    {
        return Ok([id_of(around)].into());
    }
    let id = update.new_id()?;
    let inside = join(around, &id);
    let mut regrouping = Regrouping::new(given);
    let mut items = Vec::new();
    for (at, shape) in given.shapes.iter().enumerate() {
        let own = paths[at].iter().skip(shared.len());
        let kept: Vec<Path> = own.filter(|path| given.is_whole(path)).cloned().collect();
        let next = regrouping.groups(update, &kept, Some(&inside))?;
        let mut item = with_id(shape);
        set_groups(&mut item, shape, &next, &kept);
        if let Some(above) = given.shapes.get(at + 1) {
            let (z, below) = beside("below", above);
            item.set(z, below);
        }
        items.push(item);
    }
    for item in items.iter().rev() {
        update.item(item)?;
    }
    Ok([id].into())
}

/// The ids of the groups that are no more
pub fn ungroup(update: &mut Update, given: &Given) -> Written {
    let mut regrouping = Regrouping::new(given);
    let mut undone = Vec::new();
    let mut items = Vec::new();
    let size_of = |path: &Path| given.group(path).map_or(0, |group| group.members.len());
    for shape in &given.shapes {
        let mut kept = paths_of(shape);
        let size = kept
            .iter()
            .find(|path| given.is_whole(path))
            .map_or(0, size_of);
        if size < 2 {
            continue;
        }
        kept.retain(|path| {
            let is_undone = given.is_whole(path) && size_of(path) == size;
            if is_undone && !undone.contains(&id_of(path)) {
                undone.push(id_of(path));
            }
            !is_undone
        });
        let next = regrouping.groups(update, &kept, None)?;
        let mut item = with_id(shape);
        set_groups(&mut item, shape, &next, &kept);
        items.push(item);
    }
    items
        .iter()
        .try_for_each(|item| update.item(item).map(drop))?;
    Ok(undone)
}

/// The ids of the copies from the lowest. They are right above the topmost shape that is copied. A
/// group that is given whole, and those in it, get a new id
pub fn duplicate(update: &mut Update, given: &Given, by: [f64; 2]) -> Written {
    let Some(top) = given.shapes.last() else {
        return Ok(Vec::new());
    };
    let (mut numbers, mut new_ids) = (Ids::default(), Vec::new());
    let mut items = Vec::new();
    for shape in given.shapes.iter().rev() {
        let mut item = path_of_shape(shape);
        item.set(key::ID, Value::Text(update.new_id()?));
        let paths = paths_of(shape);
        let mut groups = Vec::new();
        for path in &paths {
            if !given.is_whole(path) {
                groups.push(id_of(path));
                continue;
            }
            let number = numbers.find_or_add(path) as usize;
            if number == new_ids.len() {
                new_ids.push(update.new_id()?);
            }
            groups.push(new_ids[number].clone());
        }
        if !paths.is_empty() {
            set_groups(&mut item, shape, &groups, &paths);
        }
        let [a, b, c, d, e, f] = *matrix_of(&shape.value);
        let matrix = [a, b, c, d, e + by[0], f + by[1]];
        item.set(key::TRANSFORM, Value::Numbers(Arc::new(matrix)));
        let (z, above) = beside("above", top);
        item.set(z, above);
        items.push(item);
    }
    let ids = items.iter().rev().map(|item| item.get(&key::ID).text());
    let ids = ids.flatten().cloned().collect();
    items
        .iter()
        .try_for_each(|item| update.item(item).map(drop))?;
    Ok(ids)
}

/// The ids that were removed: those given, and the hidden and locked shapes of their groups
pub fn remove(update: &mut Update, given: &Given, ids: &[Text]) -> Written {
    let (mut is_given, mut removed) = (Ids::default(), Ids::default());
    let mut all = Vec::new();
    let along = given.shapes.iter().map(|shape| Text::new(shape.id()));
    along.clone().for_each(|id| {
        is_given.find_or_add(&id);
    });
    for id in ids.iter().cloned().chain(along) {
        let is_given = is_given.find(id.bytes()).is_some();
        if removed.find(id.bytes()).is_none() && is_given {
            removed.find_or_add(&id);
            update.delete(&id)?;
            all.push(id);
        }
    }
    Ok(all)
}

/// A group that is given whole or a shape beside them, along one axis
struct Part {
    shapes: Vec<Arc<Shape>>,
    low: f64,
    high: f64,
}

impl Part {
    fn size(&self) -> f64 {
        self.high - self.low
    }
}

/// Of a line that is kept as points, around the path that it becomes
fn frame_of(shape: &Shape) -> Option<Frame> {
    if !shape.is_stroke() {
        return Frame::of(shape, 1.0);
    }
    let value = path_of_shape(shape);
    let path = Shape {
        serial: shape.serial,
        born: shape.born,
        reach: Reach::of(&value, None),
        value,
    };
    Frame::of(&path, 1.0)
}

fn parts_along(axis: usize, given: &Given, is_frozen: impl Fn(&Shape) -> bool) -> Vec<Part> {
    let mut numbers = Ids::default();
    let mut places = Vec::new();
    let mut parts: Vec<Part> = Vec::new();
    for shape in &given.shapes {
        let group = paths_of(shape)
            .into_iter()
            .find(|path| given.is_whole(path));
        let known = group.map(|path| numbers.find_or_add(&path) as usize);
        let place = known.and_then(|known| places.get(known).copied());
        let place = place.unwrap_or_else(|| {
            if known.is_some() {
                places.push(parts.len());
            }
            parts.push(Part {
                shapes: Vec::new(),
                low: f64::INFINITY,
                high: f64::NEG_INFINITY,
            });
            parts.len() - 1
        });
        let part = &mut parts[place];
        part.shapes.push(shape.clone());
        let frame = is_selectable(shape).then(|| frame_of(shape)).flatten();
        for corner in frame.iter().flat_map(|frame| frame.corners(0.0)) {
            let n = [corner.x, corner.y][axis];
            (part.low, part.high) = (part.low.min(n), part.high.max(n));
        }
    }
    parts.retain(|part| part.low <= part.high && !part.shapes.iter().any(|shape| is_frozen(shape)));
    parts
}

fn moves_to(place: f64, parts: &[Part]) -> Vec<f64> {
    let low = parts
        .iter()
        .fold(f64::INFINITY, |low, part| low.min(part.low));
    let high = parts
        .iter()
        .fold(f64::NEG_INFINITY, |high, part| high.max(part.high));
    let to = |part: &Part| low - part.low + (high - low - part.size()) * place;
    parts.iter().map(to).collect()
}

/// The outer ones stay, and the gaps between all become the same
fn moves_apart(parts: &[Part]) -> Vec<f64> {
    let mut moves = alloc::vec![0.0; parts.len()];
    let mut others: Vec<usize> = (0..parts.len()).collect();
    let lowest = |a: usize, b: usize| if parts[b].low < parts[a].low { b } else { a };
    let highest = |a: usize, b: usize| if parts[b].high > parts[a].high { b } else { a };
    let first = others.iter().copied().reduce(lowest).unwrap_or(0);
    others.retain(|at| *at != first);
    let last = others.iter().copied().reduce(highest).unwrap_or(0);
    others.retain(|at| *at != last);
    let middle = |at: &usize| parts[*at].low + parts[*at].high;
    sort(&mut others, |a, b| middle(a).total_cmp(&middle(b)));
    let room = parts[last].low - parts[first].high;
    let room = others
        .iter()
        .fold(room, |room, at| room - parts[*at].size());
    let gap = room / (others.len() + 1) as f64;
    let mut end = parts[first].high;
    for at in others {
        moves[at] = end + gap - parts[at].low;
        end += gap + parts[at].size();
    }
    moves
}

/// Moves the parts along an axis: to a place between 0 and 1 of the room that all take, or without
/// one apart from each other. The ids of the shapes that move
pub fn align(
    update: &mut Update,
    given: &Given,
    axis: usize,
    place: Option<f64>,
    is_frozen: impl Fn(&Shape) -> bool,
) -> Written {
    const ROUNDING_ERROR_NOT_A_MOVE: f64 = 1e-6;
    let parts = parts_along(axis, given, is_frozen);
    if parts.len() < if place.is_some() { 2 } else { 3 } {
        return Ok(Vec::new());
    }
    let moves = place.map_or_else(|| moves_apart(&parts), |place| moves_to(place, &parts));
    let mut ids = Vec::new();
    for (part, by) in parts.iter().zip(moves) {
        if by.abs() < ROUNDING_ERROR_NOT_A_MOVE {
            continue;
        }
        let mut matrix = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];
        matrix[4 + axis] = by;
        let matrix = Value::Numbers(Arc::new(matrix));
        for shape in &part.shapes {
            let mut item = with_id(shape);
            item.set(Key::new(b"transformBy"), matrix.clone());
            ids.push(update.item(&item)?);
        }
    }
    Ok(ids)
}
