//! The shapes of a version from the lowest, which is drawn first, kept from one version to the next.

use crate::scene::order::compare;
use crate::scene::reach::Near;
use crate::scene::table::{Shape, Table};
use crate::scene::value::{Object, Text, Value, key};
use crate::sort::sort;
use alloc::borrow::Cow;
use alloc::sync::Arc;
use alloc::vec::Vec;
use core::cmp::Ordering;

#[derive(Clone)]
pub struct Item {
    /// That of the shape, beside the others in the list: most questions end with it
    pub near: Near,
    pub number: u32,
    pub shape: Arc<Shape>,
    /// The form of a morph that is not selected, while the other one is
    pub is_faint: bool,
    pub is_in_groups: bool,
}

impl Item {
    pub fn new(number: u32, shape: Arc<Shape>) -> Self {
        Item {
            near: shape.reach.near,
            number,
            is_faint: false,
            is_in_groups: shape.reach.is_in_groups,
            shape,
        }
    }

    /// Whether both are drawn alike. What a draft leaves as it was is another shape all the same
    pub fn is(&self, other: &Item) -> bool {
        let (own, its) = (&self.shape, &other.shape);
        self.is_faint == other.is_faint && (Arc::ptr_eq(own, its) || own.value.is_alike(&its.value))
    }

    pub fn compare(&self, other: &Item) -> Ordering {
        self.shape.compare(&other.shape)
    }
}

/// The two shapes of a group that one turns into the other, by their places in the order
pub struct Morph {
    pub lower: usize,
    pub upper: usize,
    /// The id of the group
    pub group: Text,
    pub motion: Object,
}

/// The number of a shape, the one that there was and the one that there is
type Change<'a> = (u32, Option<&'a Arc<Shape>>, Option<&'a Arc<Shape>>);

#[derive(Default)]
pub struct Ordered {
    version: Option<Arc<Table>>,
    items: Vec<Item>,
    /// How many of them have motions of their groups: only those can make a morph
    with_group_motions: usize,
    morphs: Vec<Morph>,
}

fn has_group_motions(shape: &Shape) -> usize {
    !shape.value.get(&key::GROUP_MOTIONS).is_undefined() as usize
}

impl Ordered {
    /// These shapes from the lowest, which need not be those of a drawing. Their numbers are their places
    pub fn of(shapes: impl Iterator<Item = Arc<Shape>>) -> Self {
        let item = |(number, shape): (usize, _)| Item::new(number as u32, shape);
        let mut ordered = Ordered {
            items: shapes.enumerate().map(item).collect(),
            ..Ordered::default()
        };
        ordered.count_group_motions();
        ordered.morphs = ordered.find_morphs();
        ordered
    }

    pub fn show(&mut self, version: &Arc<Table>) {
        // So many changes are quicker to find one by one in the order than by a look at each shape
        const SHAPES_FOR_ONE_SEARCH: usize = 64;
        let before = self.version.replace(version.clone());
        if before.as_ref().is_some_and(|b| Arc::ptr_eq(b, version)) {
            return;
        }
        let empty;
        let before = match &before {
            Some(before) => before,
            None => {
                empty = Table::new(None, Value::Undefined);
                &empty
            }
        };
        let mut changes = Vec::new();
        version.changes(before, |number, old, new| changes.push((number, old, new)));
        if changes.len() * SHAPES_FOR_ONE_SEARCH <= self.items.len() {
            self.change_some(&changes);
        } else {
            self.change_many(version, &changes);
        }
        self.morphs = self.find_morphs();
    }

    fn change_some(&mut self, changes: &[Change]) {
        let (mut gone, mut come) = (Vec::new(), Vec::new());
        for (number, old, new) in changes {
            if let Some(old) = old
                && let Ok(at) = self.place(old)
            {
                self.with_group_motions -= has_group_motions(old);
                match new {
                    Some(new) if old.has_place_of(new) => {
                        self.with_group_motions += has_group_motions(new);
                        self.items[at] = Item::new(*number, Arc::clone(new));
                        continue;
                    }
                    _ => gone.push(at),
                }
            }
            come.extend(new.map(|new| Item::new(*number, new.clone())));
        }
        if !gone.is_empty() {
            sort(&mut gone, usize::cmp);
            let (mut at, mut gone) = (0, gone.into_iter().peekable());
            self.items.retain(|_| {
                at += 1;
                gone.next_if_eq(&(at - 1)).is_none()
            });
        }
        sort(&mut come, Item::compare);
        if let Some(lowest) = come.first() {
            // All that is above the lowest one moves once, however many there are
            let (Ok(at) | Err(at)) = self.place(&lowest.shape);
            let mut above = self.items.split_off(at).into_iter().peekable();
            for item in come {
                self.with_group_motions += has_group_motions(&item.shape);
                while let Some(below) = above.next_if(|other| other.compare(&item).is_lt()) {
                    self.items.push(below);
                }
                self.items.push(item);
            }
            self.items.extend(above);
        }
    }

    fn change_many(&mut self, version: &Table, changes: &[Change]) {
        // What is new, or has another place in the order
        let mut come = Vec::new();
        self.items.retain_mut(|known| {
            let Some(shape) = version.at(known.number) else {
                return false;
            };
            if Arc::ptr_eq(shape, &known.shape) {
                return true;
            }
            let next = Item::new(known.number, shape.clone());
            let is_in_place = known.shape.has_place_of(shape);
            if is_in_place {
                *known = next;
            } else {
                come.push(next);
            }
            is_in_place
        });
        let new = changes.iter().filter(|(_, old, _)| old.is_none());
        come.extend(
            new.filter_map(|(number, _, new)| Some(Item::new(*number, Arc::clone((*new)?)))),
        );
        if !come.is_empty() {
            self.items.append(&mut come);
            sort(&mut self.items, Item::compare);
        }
        self.count_group_motions();
    }

    fn count_group_motions(&mut self) {
        let all = self.items.iter();
        self.with_group_motions = all.map(|item| has_group_motions(&item.shape)).sum();
    }

    pub fn version(&self) -> Option<&Arc<Table>> {
        self.version.as_ref()
    }

    /// The lowest `z` above that of the shape
    pub fn z_above(&self, shape: &Shape) -> Option<&[u8]> {
        let is_not_above = |item: &Item| compare(item.shape.z(), shape.z()).is_le();
        let at = self.items.partition_point(is_not_above);
        Some(self.items.get(at)?.shape.z())
    }

    fn place(&self, shape: &Shape) -> Result<usize, usize> {
        self.items
            .binary_search_by(|item| item.shape.compare(shape))
    }

    /// A group with a morph and exactly two shapes, which are both paths that are not hidden. Any
    /// other group with one is drawn as if it had none.
    fn find_morphs(&self) -> Vec<Morph> {
        let mut morphs: Vec<Morph> = Vec::new();
        if self.with_group_motions == 0 {
            return morphs;
        }
        for item in &self.items {
            let Some(motions) = item.shape.value.get(&key::GROUP_MOTIONS).object() else {
                continue;
            };
            if !motions.properties().iter().any(|(_, one)| is_morph(one)) {
                continue;
            }
            let groups = item
                .shape
                .value
                .get(&key::GROUPS)
                .items()
                .unwrap_or_default();
            for depth in 1..=groups.len() {
                if let Some(morph) = self.morph_of(&groups[..depth])
                    && !morphs.iter().any(|known| known.lower == morph.lower)
                {
                    morphs.push(morph);
                }
            }
        }
        morphs
    }

    fn morph_of(&self, path: &[Value]) -> Option<Morph> {
        let mut members = self.items.iter().enumerate().filter(|(_, item)| {
            let groups = item.shape.value.get(&key::GROUPS).items();
            groups.is_some_and(|groups| groups.starts_with(path))
        });
        let (Some((lower, one)), Some((upper, two)), None) =
            (members.next(), members.next(), members.next())
        else {
            return None;
        };
        let id = path.last()?.text()?;
        let motion = [one, two].into_iter().find_map(|item| {
            let motions = item.shape.value.get(&key::GROUP_MOTIONS).object()?;
            let own = motions.properties().iter();
            own.filter(|(group, _)| group.bytes() == id.bytes())
                .map(|(_, motion)| motion)
                .next()
        });
        let are_forms = is_form(&one.shape) && is_form(&two.shape);
        let motion = motion.filter(|motion| are_forms && is_morph(motion))?;
        Some(Morph {
            lower,
            upper,
            group: id.clone(),
            motion: motion.object()?.clone(),
        })
    }

    /// The items as they are seen at rest: of each morph only the lower shape. While one of the two
    /// alone is selected, that one is there, and the other one is faint.
    pub fn seen(&self, selected: &[Text]) -> Cow<'_, [Item]> {
        if self.morphs.is_empty() {
            return Cow::Borrowed(&self.items);
        }
        let mut seen = self.items.clone();
        let mut unseen = Vec::new();
        for (other, is_faint) in self.other_forms(selected) {
            if is_faint {
                seen[other].is_faint = true;
            } else {
                unseen.push(other);
            }
        }
        let mut at = 0;
        seen.retain(|_| {
            at += 1;
            !unseen.contains(&(at - 1))
        });
        Cow::Owned(seen)
    }

    /// The lower and the upper shape of each morph
    pub fn pairs(&self) -> impl Iterator<Item = [&Shape; 2]> {
        let shape = |at: &usize| &*self.items[*at].shape;
        self.morphs
            .iter()
            .map(move |morph| [&morph.lower, &morph.upper].map(shape))
    }

    pub fn morphs(&self) -> &[Morph] {
        &self.morphs
    }

    /// The items from the topmost that a press can meet: of a morph only the form that is to be seen
    pub fn pressable(&self, selected: &[Text]) -> impl Iterator<Item = &Item> {
        let unseen = self.unseen(selected);
        let all = self.items.iter().enumerate().rev();
        all.filter(move |(at, _)| !unseen.contains(at))
            .map(|(_, item)| item)
    }

    /// The places that a press cannot meet
    pub fn unseen(&self, selected: &[Text]) -> Vec<usize> {
        self.other_forms(selected).map(|(other, _)| other).collect()
    }

    /// From the lowest
    pub fn items(&self) -> &[Item] {
        &self.items
    }

    /// Of each morph the form that is not the one to see, and whether it is there but faint
    fn other_forms(&self, selected: &[Text]) -> impl Iterator<Item = (usize, bool)> {
        let is_selected = |at: usize| {
            let id = self.items[at].shape.id();
            selected.iter().any(|one| one.bytes() == id)
        };
        self.morphs.iter().map(move |morph| {
            let (one, two) = (is_selected(morph.lower), is_selected(morph.upper));
            let other = if two && !one {
                morph.lower
            } else {
                morph.upper
            };
            (other, one != two)
        })
    }
}

fn is_morph(motion: &Value) -> bool {
    motion
        .object()
        .is_some_and(|motion| motion.get(&key::TYPE).is("morph"))
}

fn is_form(shape: &Shape) -> bool {
    !shape.is_stroke()
        && [key::TEXT, key::IMAGE, key::HIDDEN]
            .iter()
            .all(|key| shape.value.get(key).is_undefined())
}
