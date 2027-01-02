//! Shapes written as an app gives them: only what is to change, by the id of a shape or a group.
//! What comes out is patches.

use super::check::Issue;
use super::history::stroke_as_path;
use super::ids::Ids;
use super::order::{compare, z_between};
use super::patch::Edit;
use super::reach::{IDENTITY, matrix_of, multiply};
use super::table::{Shape, Table};
use super::value::{Key, Object, Text, Value, key};
use crate::sort::sort;
use alloc::sync::Arc;
use alloc::vec::Vec;

/// Why an item cannot be written
pub enum Fault {
    /// A new shape has no path
    NeedsPath,
    /// A group has no such property of its own
    NotOfAGroup(Key),
    /// There is no shape with this id to be above or below
    NoSuchShape(Text),
    Invalid(Vec<Issue>),
    /// It has to be done again with more new ids
    NeedsIds,
}

const NOT_OF_A_GROUP: [Key; 8] = [
    key::D,
    key::TRANSFORM,
    key::Z,
    key::GROUPS,
    key::TEXT,
    key::IMAGE,
    key::GROUP_MOTIONS,
    key::GROUP_FILTERS,
];

/// What the groups of a shape have, from `groupMotions` and `groupFilters`
type OfGroups = [Value; 2];

pub struct Update<'a> {
    edit: Edit<'a>,
    new_ids: alloc::vec::IntoIter<Text>,
    /// Those that were of a group at some point. Made when it is first asked for
    group_ids: Option<Ids>,
    /// The shapes from the lowest. Made when it is asked for
    order: Option<Vec<Arc<Shape>>>,
    top: Option<Arc<Shape>>,
    patches: Vec<Value>,
}

fn text(text: &str) -> Value {
    Value::Text(text.into())
}

pub fn ids_of(groups: &Value) -> impl Iterator<Item = Text> + use<> {
    let groups = groups.items().unwrap_or_default();
    (0..groups.len()).filter_map(move |at| groups[at].text().cloned())
}

/// A line that is kept as points becomes a path
pub fn path_of_shape(shape: &Shape) -> Object {
    if shape.is_stroke() {
        stroke_as_path(&shape.value)
    } else {
        shape.value.clone()
    }
}

/// The properties that `keep` takes. `undefined` when there is none
fn only(all: &Object, keep: impl Fn(&Key) -> bool) -> Value {
    let kept = all.properties().iter().filter(|(key, _)| keep(key));
    let kept: Vec<_> = kept.cloned().collect();
    if kept.is_empty() {
        Value::Undefined
    } else {
        Value::Object(Object::new(kept))
    }
}

/// Whether both hold the same, whatever the order of the properties
fn is_alike(a: &Value, b: &Value) -> bool {
    if a.is_shared_with(b) {
        return true;
    }
    match (a, b) {
        (Value::Object(a), Value::Object(b)) => {
            let has_all = |a: &Object, b: &Object| {
                let mut own = a.properties().iter();
                own.all(|(key, value)| is_alike(value, b.get(key)))
            };
            has_all(a, b) && has_all(b, a)
        }
        (Value::List(a), Value::List(b)) => {
            a.len() == b.len() && a.iter().zip(b.iter()).all(|(a, b)| is_alike(a, b))
        }
        _ => a == b,
    }
}

fn is_same_shape(a: &Object, b: &Object) -> bool {
    const COMPARED: [Key; 10] = [
        key::Z,
        key::GROUPS,
        key::D,
        key::STYLE,
        key::TEXT,
        key::IMAGE,
        key::MOTION,
        key::GROUP_MOTIONS,
        key::FILTER,
        key::GROUP_FILTERS,
    ];
    let has = |shape: &Object, flag| *shape.get(flag) == Value::Bool(true);
    COMPARED.iter().all(|key| is_alike(a.get(key), b.get(key)))
        && [key::HIDDEN, key::LOCKED]
            .iter()
            .all(|flag| has(a, flag) == has(b, flag))
        && matrix_of(a) == matrix_of(b)
}

/// The z at a place of `count` in order, which are all different
fn in_order(at: usize, count: usize) -> Text {
    let digit = |n: usize| b"0123456789abcdefghijklmnopqrstuvwxyz"[n % 36];
    let mut digits = Vec::from(*b"V");
    let (mut at, mut left) = (at, count);
    while left > 0 {
        digits.push(digit(at));
        (at, left) = (at / 36, left / 36);
    }
    digits.reverse();
    Text::new(&digits)
}

impl<'a> Update<'a> {
    pub fn new(edit: Edit<'a>, new_ids: Vec<Text>) -> Self {
        Update {
            edit,
            new_ids: new_ids.into_iter(),
            group_ids: None,
            order: None,
            top: None,
            patches: Vec::new(),
        }
    }

    pub fn done(self) -> Vec<Value> {
        self.patches
    }

    pub fn find(&self, id: &[u8]) -> Option<&Arc<Shape>> {
        self.edit.find(id)
    }

    /// Takes the shapes of the drawing from the lowest, where they are known in this order
    pub fn know_order(&mut self, shapes: Vec<Arc<Shape>>) {
        self.order = Some(shapes);
    }

    /// Whether the version has a shape with the id
    pub fn is_in(&self, version: &Table, id: &[u8]) -> bool {
        self.edit.is_in(version, id)
    }

    /// The shapes from the lowest
    pub fn order(&mut self) -> &[Arc<Shape>] {
        let Update { edit, order, .. } = self;
        order.get_or_insert_with(|| {
            let mut all = edit.table().shapes().cloned().collect();
            sort(&mut all, |a: &Arc<Shape>, b| a.compare(b));
            all
        })
    }

    /// An id that no shape and no group has
    pub fn new_id(&mut self) -> Result<Text, Fault> {
        self.get_group_ids_ready();
        let (edit, group_ids) = (&self.edit, self.group_ids.as_ref());
        let is_free = |id: &Text| {
            edit.find(id.bytes()).is_none()
                && group_ids.is_none_or(|ids| ids.find(id.bytes()).is_none())
        };
        self.new_ids.find(is_free).ok_or(Fault::NeedsIds)
    }

    fn get_group_ids_ready(&mut self) {
        let edit = &self.edit;
        self.group_ids.get_or_insert_with(|| {
            let mut ids = Ids::default();
            for shape in edit.table().shapes() {
                ids_of(shape.value.get(&key::GROUPS)).for_each(|id| {
                    ids.find_or_add(&id);
                });
            }
            ids
        });
    }

    fn write(&mut self, patch: Value) -> Result<(), Fault> {
        let id = patch.object().map(|patch| patch.get(&key::SHAPE).object());
        let id = id.flatten().and_then(|shape| shape.get(&key::ID).text());
        let old = id.and_then(|id| self.edit.find(id.bytes()).cloned());
        let put = self.edit.apply(&patch, None).map_err(Fault::Invalid)?;
        self.patches.push(patch);
        let Some(shape) = put else {
            (self.order, self.top) = (None, None);
            return Ok(());
        };
        if let Some(ids) = &mut self.group_ids {
            ids_of(shape.value.get(&key::GROUPS)).for_each(|id| {
                ids.find_or_add(&id);
            });
        }
        if let Some(order) = &mut self.order {
            let place = |order: &[Arc<Shape>], shape: &Shape| {
                order.binary_search_by(|other| other.compare(shape))
            };
            if let Some(Ok(at)) = old.as_ref().map(|old| place(order, old)) {
                order.remove(at);
            }
            let (Ok(at) | Err(at)) = place(order, &shape);
            order.insert(at, shape.clone());
        }
        let is_top = |top: &Arc<Shape>| compare(shape.z(), top.z()).is_ge();
        if self.top.as_ref().is_some_and(is_top) {
            self.top = Some(shape);
        } else if let (Some(top), Some(old)) = (&self.top, &old)
            && Arc::ptr_eq(top, old)
        {
            self.top = None;
        }
        Ok(())
    }

    fn z_above_all(&mut self) -> Option<Vec<u8>> {
        if self.top.is_none() {
            let shapes = self.edit.table().shapes();
            self.top = shapes.max_by(|a, b| compare(a.z(), b.z())).cloned();
        }
        z_between(self.top.as_ref().map(|top| top.z()), None)
    }

    /// The z right above or right below another shape. When shapes share the one it would have to go
    /// between, all get a new one
    fn z_beside(
        &mut self,
        id: &Text,
        old: Option<&Arc<Shape>>,
        target: &Text,
        is_above: bool,
    ) -> Result<Value, Fault> {
        let missing = || Fault::NoSuchShape(target.clone());
        let of = self
            .edit
            .find(target.bytes())
            .cloned()
            .ok_or_else(missing)?;
        if let Some(old) = old
            && id == target
        {
            return Ok(old.value.get(&key::Z).clone());
        }
        let order = self.order();
        let place = |shape: &Arc<Shape>| {
            let place = order.binary_search_by(|other| other.compare(shape));
            place.unwrap_or_else(|place| place)
        };
        let own = old.map(place);
        let is_over = |at: usize| own.is_some_and(|own| at >= own);
        // Without the shape itself
        let target = place(&of);
        let at = target - is_over(target) as usize + is_above as usize;
        if let Some(old) = old
            && own == Some(at)
        {
            return Ok(old.value.get(&key::Z).clone());
        }
        let other = |at: usize| order.get(at + is_over(at) as usize).map(|shape| shape.z());
        let lower = at.checked_sub(1).and_then(other);
        let upper = other(at);
        if lower.is_none() || lower != upper {
            return Ok(z_value(z_between(lower, upper)));
        }
        let count = order.len() + own.is_none() as usize;
        let mut patches = Vec::new();
        for (i, shape) in order.iter().enumerate() {
            if own == Some(i) {
                continue;
            }
            let i = i - is_over(i) as usize;
            let z = in_order(i + (i >= at) as usize, count);
            if shape.z() != z.bytes() {
                let props = Object::new([(key::Z, Value::Text(z))].into());
                patches.push(Value::Object(Object::new(
                    [
                        (key::OP, text("update")),
                        (key::ID, shape.value.get(&key::ID).clone()),
                        (key::PROPS, Value::Object(props)),
                    ]
                    .into(),
                )));
            }
        }
        patches
            .into_iter()
            .try_for_each(|patch| self.write(patch))?;
        Ok(Value::Text(in_order(at, count)))
    }

    /// Writes an item and gives its id. Its properties are those of a shape, `z` may be
    /// `{ above: id }` or `{ below: id }`, and `transformBy` comes after the transform of the shape
    pub fn item(&mut self, item: &Object) -> Result<Text, Fault> {
        let Some(id) = item.get(&key::ID).text().cloned() else {
            let id = self.new_id()?;
            self.shape(item, &id, None)?;
            return Ok(id);
        };
        if self.edit.find(id.bytes()).is_some() || !self.group(item, &id)? {
            self.shape(item, &id, None)?;
        }
        Ok(id)
    }

    /// Writes an item for every shape of a group. Whether there is such a group
    fn group(&mut self, item: &Object, id: &Text) -> Result<bool, Fault> {
        // With many new shapes, looking at all the others for each one would take long
        self.get_group_ids_ready();
        let known = self.group_ids.as_ref();
        if known.is_some_and(|ids| ids.find(id.bytes()).is_none()) {
            return Ok(false);
        }
        let shapes = self.edit.table().shapes();
        let is_in =
            |shape: &&Arc<Shape>| ids_of(shape.value.get(&key::GROUPS)).any(|own| own == *id);
        let mut members: Vec<Arc<Shape>> = shapes.filter(is_in).cloned().collect();
        if members.is_empty() {
            return Ok(false);
        }
        if let Some(wrong) = NOT_OF_A_GROUP
            .iter()
            .find(|key| !item.get(key).is_undefined())
        {
            return Err(Fault::NotOfAGroup(wrong.clone()));
        }
        sort(&mut members, |a, b| a.born.cmp(&b.born));
        let of_each = {
            let mut item = item.clone();
            item.remove(&key::MOTION);
            item.remove(&key::FILTER);
            item
        };
        let name = Key::new(id.bytes());
        for shape in &members {
            let with_own = |(all, own): (&Key, &Key)| {
                let (all, own) = (shape.value.get(all), item.get(own));
                if own.is_undefined() {
                    return all.clone();
                }
                let others = all.object().map(|all| only(all, |key| *key != name));
                if *own == Value::Null {
                    return others.unwrap_or(Value::Undefined);
                }
                let mut all = match others {
                    Some(Value::Object(others)) => others,
                    _ => Object::default(),
                };
                all.set(name.clone(), own.clone());
                Value::Object(all)
            };
            let of_groups = [
                (&key::GROUP_MOTIONS, &key::MOTION),
                (&key::GROUP_FILTERS, &key::FILTER),
            ];
            if let Some(id) = shape.value.get(&key::ID).text() {
                self.shape(&of_each, id, Some(of_groups.map(with_own)))?;
            }
        }
        Ok(true)
    }

    fn shape(
        &mut self,
        item: &Object,
        id: &Text,
        of_groups: Option<OfGroups>,
    ) -> Result<(), Fault> {
        let found = self.edit.find(id.bytes()).cloned();
        let old = match &found {
            Some(shape) => path_of_shape(shape),
            None if item.get(&key::D).is_undefined() => return Err(Fault::NeedsPath),
            None => Object::default(),
        };
        // `null` takes a property away
        let next = |key: &Key| match item.get(key) {
            Value::Undefined => old.get(key).clone(),
            Value::Null => Value::Undefined,
            value => value.clone(),
        };
        let z = match item.get(&key::Z) {
            Value::Object(beside) => {
                let (side, target) = match beside.properties() {
                    [(side, Value::Text(target))] => (side, target),
                    _ => return Err(Fault::NoSuchShape("".into())),
                };
                self.z_beside(id, found.as_ref(), target, side.bytes() == b"above")?
            }
            Value::Undefined if found.is_none() => z_value(self.z_above_all()),
            _ => next(&key::Z),
        };
        let mut style = old.get(&key::STYLE).object().cloned().unwrap_or_default();
        for (key, value) in item
            .get(&key::STYLE)
            .object()
            .iter()
            .flat_map(|own| own.properties())
        {
            style.set(key.clone(), value.clone());
        }
        if style
            .properties()
            .iter()
            .any(|(_, value)| value.is_undefined())
        {
            let all = style.properties().iter();
            style = Object::new(
                all.filter(|(_, value)| !value.is_undefined())
                    .cloned()
                    .collect(),
            );
        }
        let from = if item.get(&key::TRANSFORM).is_undefined() {
            &old
        } else {
            item
        };
        let by = item.get(&Key::new(b"transformBy")).numbers();
        let by: Option<&[f64; 6]> = by.and_then(|by| by.try_into().ok());
        let matrix = by.map_or(*matrix_of(from), |by| multiply(by, matrix_of(from)));
        let groups = next(&key::GROUPS);
        let of_its_groups = |at: usize, key: &Key| {
            let all = match (item.get(key), &of_groups) {
                (Value::Undefined, Some(of_groups)) => of_groups[at].clone(),
                _ => next(key),
            };
            match all.object() {
                Some(all)
                    if !item.get(&key::GROUPS).is_undefined() && !all.properties().is_empty() =>
                {
                    only(all, |key| {
                        ids_of(&groups).any(|id| id.bytes() == key.bytes())
                    })
                }
                _ => all,
            }
        };
        let flag = |key: &Key| match next(key) {
            Value::Bool(true) => Value::Bool(true),
            _ => Value::Undefined,
        };
        let properties = [
            (key::TYPE, text("path")),
            (key::ID, Value::Text(id.clone())),
            (key::Z, z),
            (key::D, next(&key::D)),
            (key::STYLE, Value::Object(style)),
            (
                key::TRANSFORM,
                if matrix == IDENTITY {
                    Value::Undefined
                } else {
                    Value::Numbers(Arc::new(matrix))
                },
            ),
            (key::HIDDEN, flag(&key::HIDDEN)),
            (key::LOCKED, flag(&key::LOCKED)),
            (key::TEXT, next(&key::TEXT)),
            (key::IMAGE, next(&key::IMAGE)),
            (
                key::GROUPS,
                if groups.items().is_some_and(|groups| groups.is_empty()) {
                    Value::Undefined
                } else {
                    groups.clone()
                },
            ),
            (key::MOTION, next(&key::MOTION)),
            (key::GROUP_MOTIONS, of_its_groups(0, &key::GROUP_MOTIONS)),
            (key::FILTER, next(&key::FILTER)),
            (key::GROUP_FILTERS, of_its_groups(1, &key::GROUP_FILTERS)),
        ];
        let is_there = |(_, value): &(Key, Value)| !value.is_undefined();
        let shape = Object::new(properties.into_iter().filter(is_there).collect());
        let now = self.edit.find(id.bytes());
        if now.is_some_and(|now| !now.is_stroke() && is_same_shape(&shape, &now.value)) {
            return Ok(());
        }
        let put = [(key::OP, text("put")), (key::SHAPE, Value::Object(shape))];
        self.write(Value::Object(Object::new(put.into())))
    }

    pub fn delete(&mut self, id: &Text) -> Result<(), Fault> {
        let delete = [
            (key::OP, text("delete")),
            (key::ID, Value::Text(id.clone())),
        ];
        self.write(Value::Object(Object::new(delete.into())))
    }
}

fn z_value(z: Option<Vec<u8>>) -> Value {
    Value::Text(Text::new(&z.unwrap_or_default()))
}
