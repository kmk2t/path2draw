//! The shapes of a version from the lowest, which is drawn first, kept from one version to the next.

use crate::scene::table::{Shape, Table};
use crate::scene::value::{Object, Text, Value, key};
use crate::sort::sort;
use alloc::sync::Arc;
use alloc::vec::Vec;
use core::cmp::Ordering;

#[derive(Clone)]
pub struct Item {
    pub number: u32,
    pub shape: Arc<Shape>,
    /// The form of a morph that is not selected, while the other one is
    pub is_faint: bool,
}

impl Item {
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

#[derive(Default)]
pub struct Ordered {
    version: Option<Arc<Table>>,
    items: Vec<Item>,
    morphs: Vec<Morph>,
}

impl Ordered {
    /// These shapes from the lowest, which need not be those of a drawing. Their numbers are their places
    pub fn of(shapes: impl Iterator<Item = Arc<Shape>>) -> Self {
        let item = |(number, shape): (usize, _)| Item {
            number: number as u32,
            shape,
            is_faint: false,
        };
        let items = shapes.enumerate().map(item).collect();
        let mut ordered = Ordered {
            items,
            ..Ordered::default()
        };
        ordered.morphs = ordered.find_morphs();
        ordered
    }

    pub fn show(&mut self, version: &Arc<Table>) {
        const MOST_MOVED_ONE_BY_ONE: usize = 32;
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
        let item = |number, shape: &Arc<Shape>| Item {
            number,
            shape: shape.clone(),
            is_faint: false,
        };
        // What is new, or has another place in the order
        let mut come = Vec::new();
        self.items.retain_mut(|known| {
            let Some(shape) = version.at(known.number) else {
                return false;
            };
            if Arc::ptr_eq(shape, &known.shape) {
                return true;
            }
            let next = item(known.number, shape);
            let is_in_place = known.shape.has_place_of(shape);
            if is_in_place {
                *known = next;
            } else {
                come.push(next);
            }
            is_in_place
        });
        version.changes(before, |number, old, new| {
            come.extend(new.filter(|_| old.is_none()).map(|new| item(number, new)));
        });
        if come.len() <= MOST_MOVED_ONE_BY_ONE {
            for item in come {
                let (Ok(at) | Err(at)) = self.place(&item.shape);
                self.items.insert(at, item);
            }
        } else {
            self.items.append(&mut come);
            sort(&mut self.items, Item::compare);
        }
        self.morphs = self.find_morphs();
    }

    pub fn version(&self) -> Option<&Arc<Table>> {
        self.version.as_ref()
    }

    fn place(&self, shape: &Shape) -> Result<usize, usize> {
        self.items
            .binary_search_by(|item| item.shape.compare(shape))
    }

    /// A group with a morph and exactly two shapes, which are both paths that are not hidden. Any
    /// other group with one is drawn as if it had none.
    fn find_morphs(&self) -> Vec<Morph> {
        let mut morphs: Vec<Morph> = Vec::new();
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
    pub fn seen(&self, selected: &[Text]) -> Vec<Item> {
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
        seen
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
