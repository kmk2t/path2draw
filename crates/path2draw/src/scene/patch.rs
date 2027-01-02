//! Changes of a drawing: `put`, `update` and `delete`.

use super::check::{Issue, check_patch, check_shape};
use super::ids::Ids;
use super::reach::Reach;
use super::table::{Shape, Table};
use super::value::{Object, Value, key};
use alloc::sync::Arc;
use alloc::vec::Vec;

/// What every version of a drawing shares: the numbers of the ids, and the next serial
#[derive(Default)]
pub struct Names {
    pub ids: Ids,
    last_serial: u64,
}

impl Names {
    pub fn new(ids: Ids) -> Self {
        Names {
            ids,
            ..Names::default()
        }
    }

    pub fn shape(&mut self, value: Object, before: Option<&Shape>) -> Arc<Shape> {
        let reach = Reach::of(&value, before);
        let born = before.map(|before| before.born);
        self.made(value, reach, born, None)
    }

    /// The same shape with another transform
    fn placed(&mut self, shape: &Shape, matrix: [f64; 6]) -> Arc<Shape> {
        let mut reach = shape.reach.clone();
        reach.place(&matrix);
        let matrix = Value::Numbers(Arc::new(matrix));
        let value = shape.value.with(&key::TRANSFORM, matrix);
        self.made(value, reach, Some(shape.born), Some(shape.look))
    }

    fn made(
        &mut self,
        value: Object,
        reach: Reach,
        born: Option<u64>,
        look: Option<u64>,
    ) -> Arc<Shape> {
        self.last_serial += 1;
        Arc::new(Shape {
            serial: self.last_serial,
            born: born.unwrap_or(self.last_serial),
            look: look.unwrap_or(self.last_serial),
            reach,
            value,
        })
    }
}

/// Patches applied one after the other. A patch sees what those before it changed
pub struct Edit<'a> {
    names: &'a mut Names,
    table: Table,
    is_changed: bool,
}

impl<'a> Edit<'a> {
    pub fn new(names: &'a mut Names, table: &Table) -> Self {
        Edit {
            names,
            table: table.clone(),
            is_changed: false,
        }
    }

    /// A patch that is not valid changes nothing. A `put` gives the shape it wrote; `put_as` is the
    /// one to write for it, so that two versions get the same.
    pub fn apply(
        &mut self,
        patch: &Value,
        put_as: Option<&Arc<Shape>>,
    ) -> Result<Option<Arc<Shape>>, Vec<Issue>> {
        check_patch(patch)?;
        let Some(patch) = patch.object() else {
            return Ok(None);
        };
        if let Some(value) = patch.get(&key::SHAPE).object() {
            let Some(id) = value.get(&key::ID).text() else {
                return Ok(None);
            };
            let number = self.names.ids.find_or_add(id);
            let old = self.table.at(number).cloned();
            let shape = put_as
                .cloned()
                .unwrap_or_else(|| self.names.shape(value.clone(), old.as_deref()));
            self.set(number, Some(shape.clone()));
            return Ok(Some(shape));
        }
        let id = patch.get(&key::ID).text();
        let number = id.and_then(|id| self.names.ids.find(id.bytes()));
        let Some((number, old)) = number.and_then(|n| Some((n, self.table.at(n)?.clone()))) else {
            return Ok(None);
        };
        let Some(props) = patch.get(&key::PROPS).object() else {
            self.set(number, None);
            return Ok(None);
        };
        if let [(key::TRANSFORM, matrix)] = props.properties()
            && let Some(matrix) = matrix.numbers().and_then(|matrix| matrix.try_into().ok())
        {
            let shape = self.names.placed(&old, matrix);
            self.set(number, Some(shape));
            return Ok(None);
        }
        let mut next = old.value.clone();
        for (key, value) in props.properties() {
            match value {
                Value::Undefined => {}
                Value::Null => next.remove(key),
                _ => next.set(key.clone(), value.clone()),
            }
        }
        // These are right or wrong whatever the rest of the shape is, and the patch is checked
        let alone = [key::Z, key::TRANSFORM, key::STYLE, key::HIDDEN, key::LOCKED];
        if !props
            .properties()
            .iter()
            .all(|(key, _)| alone.contains(key))
        {
            let value = Value::Object(next.clone());
            check_shape(&value, &[b"shapes.", old.id()].concat())?;
        }
        let shape = self.names.shape(next, Some(&old));
        self.set(number, Some(shape));
        Ok(None)
    }

    /// As the update of a transform, which is right
    pub fn place(&mut self, number: u32, matrix: [f64; 6]) {
        if let Some(shape) = self.table.at(number) {
            let placed = self.names.placed(shape, matrix);
            self.set(number, Some(placed));
        }
    }

    fn set(&mut self, number: u32, shape: Option<Arc<Shape>>) {
        self.table.set(number, shape);
        self.is_changed = true;
    }

    pub fn find(&self, id: &[u8]) -> Option<&Arc<Shape>> {
        self.table.find(&self.names.ids, id)
    }

    pub fn is_in(&self, version: &Table, id: &[u8]) -> bool {
        version.find(&self.names.ids, id).is_some()
    }

    /// The drawing with the patches so far
    pub fn table(&self) -> &Table {
        &self.table
    }

    /// `None` when the patches changed nothing
    pub fn done(self) -> Option<Table> {
        self.is_changed.then_some(self.table)
    }
}
