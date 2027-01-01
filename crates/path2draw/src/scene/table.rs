//! One version of a drawing. Versions share the shapes, and the parts of the list of them, that are
//! the same, so that a version more takes little room.

use super::ids::Ids;
use super::value::{Object, Text, Value, key};
use alloc::sync::Arc;
use alloc::vec::Vec;

/// A shape never changes: a change makes another one
#[derive(Debug)]
pub struct Shape {
    /// No two shapes that were ever made in a store have the same one
    pub serial: u64,
    /// The serial that the shape had when its id came into the drawing: the order of the ids
    pub born: u64,
    pub value: Object,
}

impl Shape {
    fn text(&self, key: &super::value::Key) -> &[u8] {
        self.value.get(key).text().map_or(b"", Text::bytes)
    }

    pub fn id(&self) -> &[u8] {
        self.text(&key::ID)
    }

    pub fn z(&self) -> &[u8] {
        self.text(&key::Z)
    }

    pub fn is_stroke(&self) -> bool {
        self.value.get(&key::TYPE).is("stroke")
    }
}

const PART: usize = 64;
type Part = Arc<[Option<Arc<Shape>>; PART]>;

#[derive(Clone)]
pub struct Table {
    /// `None` on both sides for an infinite canvas
    pub size: Option<[f64; 2]>,
    pub background: Value,
    /// By the number that `Ids` gives
    parts: Vec<Part>,
}

/// Parts that were written, as they were and as they are
pub type Written = Vec<(Part, Part)>;

impl Table {
    pub fn new(size: Option<[f64; 2]>, background: Value) -> Self {
        Table {
            size,
            background,
            parts: Vec::new(),
        }
    }

    pub fn at(&self, number: u32) -> Option<&Arc<Shape>> {
        let number = number as usize;
        self.parts.get(number / PART)?[number % PART].as_ref()
    }

    pub fn find(&self, ids: &Ids, id: &[u8]) -> Option<&Arc<Shape>> {
        self.at(ids.find(id)?)
    }

    pub fn set(&mut self, number: u32, shape: Option<Arc<Shape>>) {
        let number = number as usize;
        while self.parts.len() <= number / PART {
            self.parts.push(Arc::new([const { None }; PART]));
        }
        Arc::make_mut(&mut self.parts[number / PART])[number % PART] = shape;
    }

    /// As `set`, for one change that is written into many versions: those that shared a part share
    /// the new one too
    pub fn set_in_all(&mut self, number: u32, shape: Option<Arc<Shape>>, written: &mut Written) {
        let at = number as usize / PART;
        let Some(before) = self.parts.get(at).cloned() else {
            return self.set(number, shape);
        };
        let same = written.iter().find(|(old, _)| Arc::ptr_eq(old, &before));
        if let Some((_, now)) = same {
            self.parts[at] = now.clone();
        } else {
            self.set(number, shape);
            written.push((before, self.parts[at].clone()));
        }
    }

    /// In no order that means something
    pub fn shapes(&self) -> impl Iterator<Item = &Arc<Shape>> {
        self.parts.iter().flat_map(|part| part.iter().flatten())
    }

    /// From the lowest, which is drawn first
    pub fn in_order(&self) -> Vec<Arc<Shape>> {
        let mut shapes: Vec<_> = self.shapes().cloned().collect();
        shapes.sort_unstable_by(|a, b| a.z().cmp(b.z()).then_with(|| a.id().cmp(b.id())));
        shapes
    }

    pub fn top_z(&self) -> Option<&[u8]> {
        self.shapes().map(|shape| shape.z()).max()
    }

    /// What is another shape here than in `before`: the shape there and the one here
    pub fn changes<'a>(
        &'a self,
        before: &'a Table,
        mut each: impl FnMut(Option<&'a Arc<Shape>>, Option<&'a Arc<Shape>>),
    ) {
        for at in 0..self.parts.len().max(before.parts.len()) {
            let [old, new] = [before.parts.get(at), self.parts.get(at)];
            if let (Some(old), Some(new)) = (old, new)
                && Arc::ptr_eq(old, new)
            {
                continue;
            }
            for i in 0..PART {
                let [old, new] = [old, new].map(|part| part.and_then(|part| part[i].as_ref()));
                if old.map(Arc::as_ptr) != new.map(Arc::as_ptr) {
                    each(old, new);
                }
            }
        }
    }
}
