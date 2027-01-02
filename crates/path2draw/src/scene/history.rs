//! A drawing with its history. A change makes a whole new state beside the one there is, and then
//! takes its place at once: when a change stops halfway, nothing of it is there.

use super::SCHEMA;
use super::check::{Issue, check_patch, check_scene};
use super::ids::Ids;
use super::patch::{Edit, Names};
use super::table::{Shape, Table, Written};
use super::update::Update;
use super::value::{Object, Text, Value, key};
use crate::geometry::{num, pen};
use alloc::sync::Arc;
use alloc::vec;
use alloc::vec::Vec;

type Version = Arc<Table>;

#[derive(Clone)]
struct Step {
    number: u32,
    before: Version,
}

#[derive(Clone)]
struct State {
    now: Version,
    undone: Arc<Vec<Version>>,
    redone: Arc<Vec<Version>>,
    step: Option<Step>,
    /// The drawing that a press of a tool began on
    pressed_on: Option<Version>,
}

impl State {
    fn record(&mut self, before: Version, limit: usize) {
        let undone = Arc::make_mut(&mut self.undone);
        undone.push(before);
        if undone.len() > limit {
            undone.remove(0);
        }
        self.redone = Arc::default();
    }

    fn versions(&self) -> impl Iterator<Item = &Version> {
        let before = self.step.iter().map(|step| &step.before);
        [&self.now]
            .into_iter()
            .chain(before)
            .chain(&self.pressed_on)
            .chain(self.undone.iter())
            .chain(self.redone.iter())
    }
}

/// A shape from outside, to write into every version
pub enum Given {
    /// One that the store made, by its serial
    Known(u64),
    New(Object),
}

/// A patch that is only shown. The shape it puts stays the same one while the drawing under it changes
pub struct Shown {
    pub patch: Value,
    pub put: Option<Arc<Shape>>,
}

impl Shown {
    pub fn new(patch: Value) -> Self {
        Shown { patch, put: None }
    }
}

/// A shape that is only shown at another place
pub struct Moved {
    pub number: u32,
    /// As it was when the drag began: now it can be another one with the same id
    pub shape: Arc<Shape>,
    pub matrix: [f64; 6],
    /// It goes along with others, also when it is hidden or locked
    pub goes_along: bool,
}

/// Whether the drawing changed, or what is wrong with the change
pub type Outcome = Result<bool, Vec<Issue>>;

pub struct Store {
    names: Names,
    state: State,
    limit: usize,
    steps: u32,
}

impl Store {
    /// From a drawing as it is saved, which has to be valid
    pub fn new(data: &Value, limit: usize) -> Result<Self, Vec<Issue>> {
        check_scene(data)?;
        Ok(Self::from_checked(data, limit, |shape| shape))
    }

    /// As `new`, for a file that an earlier or a later version may have written. A line that the pen
    /// of an earlier version left as points becomes a path, as the pen writes it now.
    pub fn open(data: &Value, limit: usize) -> Result<Self, Vec<Issue>> {
        let fault = |path: &[u8], code, message| {
            Err(vec![Issue {
                path: path.to_vec(),
                code,
                message,
            }])
        };
        let Some(scene) = data.object() else {
            let message = b"the data must be an object, as returned by toJSON()";
            return fault(b"", "invalid_type", message.to_vec());
        };
        if let Value::Number(schema) = scene.get(&key::SCHEMA)
            && num::floor(*schema) == *schema
            && schema.is_finite()
            && *schema > SCHEMA as f64
        {
            let mut message = b"schema ".to_vec();
            num::write(&mut message, *schema, 0);
            message.extend_from_slice(b" is newer than this version of path2draw reads (up to ");
            num::write(&mut message, SCHEMA as f64, 0);
            message.push(b')');
            return fault(b"schema", "unsupported_schema", message);
        }
        check_scene(data)?;
        Ok(Self::from_checked(data, limit, |shape| {
            if shape.get(&key::TYPE).is("stroke") {
                stroke_as_path(&shape)
            } else {
                shape
            }
        }))
    }

    fn from_checked(data: &Value, limit: usize, read: impl Fn(Object) -> Object) -> Self {
        let empty = Object::default();
        let scene = data.object().unwrap_or(&empty);
        let [width, height] = [key::WIDTH, key::HEIGHT].map(|side| scene.get(&side).number());
        let size = width.zip(height).map(|(width, height)| [width, height]);
        let shapes = scene.get(&key::SHAPES).object().unwrap_or(&empty);
        let shapes = shapes.properties().iter();
        let shapes = shapes.filter_map(|(_, shape)| {
            let shape = shape.object()?;
            Some((shape.get(&key::ID).text()?.clone(), shape))
        });
        let (ids, shapes): (Vec<_>, Vec<_>) = shapes.unzip();
        let mut names = Names::new(Ids::of(ids));
        let mut table = Table::new(size, scene.get(&key::BACKGROUND).clone());
        for (number, shape) in shapes.into_iter().enumerate() {
            let shape = names.shape(read(shape.clone()), None);
            table.set(number as u32, Some(shape));
        }
        Store {
            names,
            state: State {
                now: Arc::new(table),
                undone: Arc::default(),
                redone: Arc::default(),
                step: None,
                pressed_on: None,
            },
            limit,
            steps: 0,
        }
    }

    /// The drawing as it is now, with what an open step has written
    pub fn now(&self) -> &Version {
        &self.state.now
    }

    /// The drawing before the open step, or as it is now without one
    pub fn settled(&self) -> &Version {
        let step = self.state.step.as_ref();
        step.map_or(&self.state.now, |step| &step.before)
    }

    /// Keeps the drawing as it is now until `release`. What `apply_as_own_step` and
    /// `write_outside_history` write is written into it too.
    pub fn press(&mut self) {
        self.state.pressed_on = Some(self.state.now.clone());
    }

    pub fn release(&mut self) {
        self.state.pressed_on = None;
    }

    /// The drawing that the press began on, or as it is now without one
    pub fn pressed_on(&self) -> &Version {
        self.state.pressed_on.as_ref().unwrap_or(&self.state.now)
    }

    /// The drawing with patches that are only shown, and not written. Those that `may_change` refuses
    /// and those that are not valid are left out.
    pub fn with_draft(
        &mut self,
        drafts: [&mut [Shown]; 2],
        may_change: impl Fn(&Object, Option<&Shape>) -> bool,
        moved: &[Moved],
        may_move: impl Fn(&Moved, &Shape) -> bool,
    ) -> Version {
        let mut edit = Edit::new(&mut self.names, &self.state.now);
        for Shown { patch, put } in drafts.into_iter().flatten() {
            let Some(object) = patch.object() else {
                continue;
            };
            let id = object.get(&key::ID).text();
            let shape = id.and_then(|id| edit.find(id.bytes()));
            if may_change(object, shape.map(|shape| &**shape)) {
                *put = edit.apply(patch, put.as_ref()).unwrap_or_default();
            }
        }
        for one in moved {
            let shape = edit.table().at(one.number);
            let is_it = |shape: &&Arc<Shape>| {
                Arc::ptr_eq(shape, &one.shape) || shape.id() == one.shape.id()
            };
            if shape
                .filter(is_it)
                .is_some_and(|shape| may_move(one, shape))
            {
                edit.place(one.number, one.matrix);
            }
        }
        edit.done().map_or_else(|| self.state.now.clone(), Arc::new)
    }

    pub fn find(&self, id: &[u8]) -> Option<&Arc<Shape>> {
        self.state.now.find(&self.names.ids, id)
    }

    /// Works out patches from the drawing as it is now, without writing them. `new_ids`: to take for
    /// what is new
    pub fn update(&mut self, new_ids: Vec<Text>) -> Update<'_> {
        Update::new(Edit::new(&mut self.names, &self.state.now), new_ids)
    }

    fn sweep(&mut self) {
        if self.names.ids.wants_sweep() {
            let state = &self.state;
            self.names
                .ids
                .sweep(|number| state.versions().any(|version| version.at(number).is_some()));
        }
    }

    fn commit(&mut self, next: State) {
        // What was there is dropped only after the new state is in its place
        drop(core::mem::replace(&mut self.state, next));
    }

    /// Writes all patches, or none when one is not valid. Under an open step they are a part of it;
    /// without one they are one step to undo.
    pub fn apply(&mut self, patches: &[Value]) -> Outcome {
        self.sweep();
        let mut edit = Edit::new(&mut self.names, &self.state.now);
        for patch in patches {
            edit.apply(patch, None)?;
        }
        let table = edit.done();
        Ok(self.write(table))
    }

    fn write(&mut self, table: Option<Table>) -> bool {
        let Some(table) = table else {
            return false;
        };
        let mut next = self.state.clone();
        let before = core::mem::replace(&mut next.now, Arc::new(table));
        if next.step.is_none() {
            next.record(before, self.limit);
        }
        self.commit(next);
        true
    }

    /// As `apply`, for shapes that only get another transform, by their numbers. What is wrong with
    /// one of those is in a patch for it
    pub fn place(
        &mut self,
        placed: &[(u32, [f64; 6])],
        patch: impl Fn(&Shape, [f64; 6]) -> Value,
    ) -> Outcome {
        for (number, matrix) in placed {
            let shape = self.state.now.at(*number);
            if let Some(shape) = shape.filter(|_| !matrix.iter().all(|n| n.is_finite())) {
                check_patch(&patch(shape, *matrix))?;
            }
        }
        let mut edit = Edit::new(&mut self.names, &self.state.now);
        for (number, matrix) in placed {
            edit.place(*number, *matrix);
        }
        let table = edit.done();
        Ok(self.write(table))
    }

    /// As `apply`, but always as one step to undo: under an open step the patches are written below
    /// it too, so that they stay when the step is cancelled or undone.
    pub fn apply_as_own_step(&mut self, patches: &[Value]) -> Outcome {
        self.sweep();
        let mut edit = Edit::new(&mut self.names, &self.state.now);
        let mut put = Vec::with_capacity(patches.len());
        for patch in patches {
            put.push(edit.apply(patch, None)?);
        }
        let Some(table) = edit.done() else {
            return Ok(false);
        };
        let mut below = |version: &Version| {
            let mut edit = Edit::new(&mut self.names, version);
            for (patch, shape) in patches.iter().zip(&put) {
                // A patch that only what the step wrote made valid is not written below it
                let _ = edit.apply(patch, shape.as_ref());
            }
            edit.done().map(Arc::new)
        };
        let mut next = self.state.clone();
        let before = core::mem::replace(&mut next.now, Arc::new(table));
        if let Some(pressed_on) = &mut next.pressed_on
            && let Some(below) = below(pressed_on)
        {
            *pressed_on = below;
        }
        match &mut next.step {
            None => next.record(before, self.limit),
            Some(step) => {
                if let Some(below) = below(&step.before) {
                    let before = core::mem::replace(&mut step.before, below);
                    next.record(before, self.limit);
                }
            }
        }
        self.commit(next);
        Ok(true)
    }

    /// Adds points to a line that is being drawn. `false` when there is no such line any more
    pub fn append_points(
        &mut self,
        id: &[u8],
        points: &[f64],
        pressures: Option<&[f64]>,
    ) -> Outcome {
        let Some(stroke) = self.find(id).filter(|shape| shape.is_stroke()) else {
            return Ok(false);
        };
        let now = [key::POINTS, key::PRESSURES].map(|key| stroke.value.get(&key).numbers());
        check_points(now[1].is_some(), points, pressures)?;
        let longer = |now: Option<&[f64]>, more: &[f64]| {
            Value::Numbers([now.unwrap_or_default(), more].concat().into())
        };
        let mut props = vec![(key::POINTS, longer(now[0], points))];
        if let Some(pressures) = pressures {
            props.push((key::PRESSURES, longer(now[1], pressures)));
        }
        let patch = Object::new(vec![
            (key::OP, Value::Text(Text::from("update"))),
            (key::ID, Value::Text(Text::new(id))),
            (key::PROPS, Value::Object(Object::new(props))),
        ]);
        self.apply(&[Value::Object(patch)])
    }

    /// Opens a step: all that is written until `commit_step` is undone at once. `None` when one is
    /// open already.
    pub fn begin_step(&mut self) -> Option<u32> {
        if self.state.step.is_some() {
            return None;
        }
        self.steps += 1;
        self.state.step = Some(Step {
            number: self.steps,
            before: self.state.now.clone(),
        });
        Some(self.steps)
    }

    fn close_step(&mut self, number: u32, end: impl Fn(&mut State, Version, usize)) -> bool {
        let Some(step) = self.state.step.clone().filter(|step| step.number == number) else {
            return false;
        };
        let mut next = self.state.clone();
        next.step = None;
        let is_changed = !Arc::ptr_eq(&step.before, &next.now);
        if is_changed {
            end(&mut next, step.before, self.limit);
        }
        self.commit(next);
        is_changed
    }

    /// Whether the step changed something. A step that is closed already changes nothing
    pub fn commit_step(&mut self, number: u32) -> bool {
        self.close_step(number, State::record)
    }

    /// Takes back what the step wrote, and leaves nothing of it in the history
    pub fn cancel_step(&mut self, number: u32) -> bool {
        self.close_step(number, |state, before, _| state.now = before)
    }

    /// Writes shapes (`None` removes one) into every version, as if they had always been there. The
    /// shapes have to be valid. Whether the drawing as it is now changed.
    pub fn write_outside_history(&mut self, changes: Vec<(Text, Option<Given>)>) -> bool {
        self.sweep();
        let mut next = self.state.clone();
        for (id, given) in changes {
            let shape = match given {
                None => None,
                Some(Given::New(value)) => {
                    let old = self.names.ids.find(id.bytes()).and_then(|n| next.now.at(n));
                    let old = old.cloned();
                    Some(self.names.shape(value, old.as_deref()))
                }
                Some(Given::Known(serial)) => {
                    let number = self.names.ids.find(id.bytes());
                    let mut versions = next.versions();
                    let shape = versions.find_map(|version| {
                        version.at(number?).filter(|shape| shape.serial == serial)
                    });
                    let Some(shape) = shape else { continue };
                    Some(shape.clone())
                }
            };
            if shape.is_none() && self.names.ids.find(id.bytes()).is_none() {
                continue;
            }
            let number = self.names.ids.find_or_add(&id);
            write_in_all(&mut next, number, shape.as_ref());
        }
        let is_changed = !Arc::ptr_eq(&next.now, &self.state.now);
        self.commit(next);
        is_changed
    }

    pub fn can_undo(&self) -> bool {
        self.state.step.is_none() && !self.state.undone.is_empty()
    }

    pub fn can_redo(&self) -> bool {
        self.state.step.is_none() && !self.state.redone.is_empty()
    }

    pub fn undo(&mut self) -> bool {
        self.travel(|state| (&mut state.undone, &mut state.redone))
    }

    pub fn redo(&mut self) -> bool {
        self.travel(|state| (&mut state.redone, &mut state.undone))
    }

    fn travel(
        &mut self,
        ways: impl Fn(&mut State) -> (&mut Arc<Vec<Version>>, &mut Arc<Vec<Version>>),
    ) -> bool {
        if self.state.step.is_some() {
            return false;
        }
        let mut next = self.state.clone();
        let now = next.now.clone();
        let (from, to) = ways(&mut next);
        let Some(version) = Arc::make_mut(from).pop() else {
            return false;
        };
        Arc::make_mut(to).push(now);
        next.now = version;
        self.commit(next);
        true
    }
}

fn write_in_all(state: &mut State, number: u32, shape: Option<&Arc<Shape>>) {
    let mut written = Written::new();
    let mut write = |version: &mut Version| {
        let is_same = version.at(number).map(Arc::as_ptr) == shape.map(Arc::as_ptr);
        if !is_same {
            Arc::make_mut(version).set_in_all(number, shape.cloned(), &mut written);
        }
    };
    // A step that has changed nothing yet still has not
    let is_step_empty = state
        .step
        .as_ref()
        .is_some_and(|step| Arc::ptr_eq(&step.before, &state.now));
    for list in [&mut state.undone, &mut state.redone] {
        Arc::make_mut(list).iter_mut().for_each(&mut write);
    }
    write(&mut state.now);
    state.pressed_on.iter_mut().for_each(&mut write);
    if let Some(step) = &mut state.step {
        if is_step_empty {
            step.before = state.now.clone();
        } else {
            write(&mut step.before);
        }
    }
}

fn check_points(
    has_pressures: bool,
    points: &[f64],
    pressures: Option<&[f64]>,
) -> Result<(), Vec<Issue>> {
    let mut issues = Vec::new();
    let mut fault = |path: &[u8], message: &[u8]| {
        issues.push(Issue {
            path: path.to_vec(),
            code: "invalid_value",
            message: message.to_vec(),
        });
    };
    let are_finite = |list: &[f64]| list.iter().all(|n| n.is_finite());
    if points.is_empty() || !points.len().is_multiple_of(2) || !are_finite(points) {
        fault(b"points", b"must be a non-empty list of finite x, y pairs");
    }
    match pressures {
        None if has_pressures => fault(
            b"pressures",
            b"the stroke has pressures, so they must be given",
        ),
        Some(_) if !has_pressures => fault(
            b"pressures",
            b"the stroke has no pressures, so they must not be given",
        ),
        Some(list) if list.len() * 2 != points.len() || !are_finite(list) => {
            fault(b"pressures", b"must be finite numbers, one for each point")
        }
        _ => {}
    }
    if issues.is_empty() {
        Ok(())
    } else {
        Err(issues)
    }
}

/// A line that the pen of an earlier version left as points, as the pen writes it now: the same
/// width, and no pressures
pub(super) fn stroke_as_path(stroke: &Object) -> Object {
    let points = stroke.get(&key::POINTS).numbers().unwrap_or_default();
    let width = stroke.get(&key::STYLE).object();
    let width = width.and_then(|style| style.get(&key::LINE_WIDTH).number());
    let tolerance = pen::tolerance(width.unwrap_or(1.0), 1.0);
    let d = if points.len() == 2 {
        pen::fitted(&[points, points].concat(), tolerance)
    } else {
        pen::fitted(points, tolerance)
    };
    let mut path = stroke.clone();
    for key in [key::TYPE, key::POINTS, key::PRESSURES] {
        path.remove(&key);
    }
    path.set(key::TYPE, Value::Text(Text::from("path")));
    path.set(key::D, Value::Text(Text::from(d.as_str())));
    path
}
