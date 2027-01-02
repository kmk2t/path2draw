//! The shapes of a version from the lowest, which is drawn first, kept from one version to the next.

use super::reach::Reach;
use crate::scene::table::{Shape, Table};
use crate::scene::value::{Text, Value, key};
use alloc::sync::Arc;
use alloc::vec::Vec;
use core::cmp::Ordering;

#[derive(Clone)]
pub struct Item {
    pub number: u32,
    pub shape: Arc<Shape>,
    pub reach: Arc<Reach>,
    /// The form of a morph that is not selected, while the other one is
    pub is_faint: bool,
}

impl Item {
    pub fn is(&self, other: &Item) -> bool {
        Arc::ptr_eq(&self.shape, &other.shape) && self.is_faint == other.is_faint
    }

    pub fn compare(&self, other: &Item) -> Ordering {
        compare(&self.shape, &other.shape)
    }
}

fn compare(a: &Shape, b: &Shape) -> Ordering {
    a.z().cmp(b.z()).then_with(|| a.id().cmp(b.id()))
}

/// The two shapes of a group that one turns into the other, by their places in the order
struct Morph {
    lower: usize,
    upper: usize,
}

#[derive(Default)]
pub struct Ordered {
    version: Option<Arc<Table>>,
    items: Vec<Item>,
    morphs: Vec<Morph>,
}

impl Ordered {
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
        let (mut gone, mut come) = (Vec::new(), Vec::new());
        version.changes(before, |number, old, new| {
            let at = old.and_then(|old| self.place(old).ok());
            let known = at.map(|at| &self.items[at]);
            let new = new.map(|shape| Item {
                number,
                shape: shape.clone(),
                reach: Arc::new(Reach::of(shape, known)),
                is_faint: false,
            });
            if let (Some(at), Some(known), Some(new)) = (at, known, &new)
                && known.compare(new) == Ordering::Equal
            {
                self.items[at] = new.clone();
                return;
            }
            gone.extend(known.cloned());
            come.extend(new);
        });
        if gone.len() + come.len() <= MOST_MOVED_ONE_BY_ONE {
            for item in gone {
                if let Ok(at) = self.place(&item.shape) {
                    self.items.remove(at);
                }
            }
            for item in come {
                let (Ok(at) | Err(at)) = self.place(&item.shape);
                self.items.insert(at, item);
            }
        } else {
            let most = self.items.iter().map(|item| item.number as usize + 1).max();
            let mut is_gone = alloc::vec![false; most.unwrap_or(0)];
            for item in gone {
                is_gone[item.number as usize] = true;
            }
            self.items.retain(|item| !is_gone[item.number as usize]);
            self.items.append(&mut come);
            self.items.sort_unstable_by(Item::compare);
        }
        self.morphs = self.find_morphs();
    }

    fn place(&self, shape: &Shape) -> Result<usize, usize> {
        self.items
            .binary_search_by(|item| compare(&item.shape, shape))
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
        (are_forms && motion.is_some_and(is_morph)).then_some(Morph { lower, upper })
    }

    /// The items as they are seen at rest: of each morph only the lower shape. While one of the two
    /// alone is selected, that one is there, and the other one is faint.
    pub fn seen(&self, selected: &[Text]) -> Vec<Item> {
        let mut seen = self.items.clone();
        let is_selected = |at: usize| {
            let id = self.items[at].shape.id();
            selected.iter().any(|one| one.bytes() == id)
        };
        let mut unseen = Vec::new();
        for Morph { lower, upper } in &self.morphs {
            let (one, two) = (is_selected(*lower), is_selected(*upper));
            let other = if two && !one { *lower } else { *upper };
            if one == two {
                unseen.push(other);
            } else {
                seen[other].is_faint = true;
            }
        }
        let mut at = 0;
        seen.retain(|_| {
            at += 1;
            !unseen.contains(&(at - 1))
        });
        seen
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
