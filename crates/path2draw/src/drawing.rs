//! A drawing for an app or a server: it opens what `toJSON()` of the npm package gave, changes it,
//! goes back and forth in its history, and gives the same form again.
//!
//! ```
//! use path2draw::Drawing;
//!
//! # fn main() -> Result<(), path2draw::Error> {
//! let mut count = 0;
//! let new_id = move || {
//!     count += 1;
//!     format!("shape-{count}") // better random ones
//! };
//! let mut drawing = Drawing::new(800.0, 600.0, new_id)?;
//! let ids = drawing.update(r##"[{ "d": "M0 0L50 50", "style": { "strokeStyle": "#000" } }]"##)?;
//! drawing.remove(&[&ids[0]])?;
//! drawing.undo();
//! assert!(drawing.to_json().contains("M0 0L50 50"));
//! # Ok(())
//! # }
//! ```

use crate::scene::history::Store;
use crate::scene::table::Shape;
use crate::scene::update::{Fault, Update};
use crate::scene::value::{Key, Object, Text, Value, key};
use crate::scene::{Issue, SCHEMA, json};
use crate::sort::sort;
use crate::tools::regroup::{self, Given};
use alloc::borrow::Cow;
use alloc::boxed::Box;
use alloc::format;
use alloc::string::String;
use alloc::sync::Arc;
use alloc::vec;
use alloc::vec::Vec;
use core::fmt;

/// As many steps as the npm package goes back
const HISTORY_LIMIT: usize = 200;

/// Why a drawing was not opened or changed. Nothing of the change is there then
#[derive(Debug)]
pub enum Error {
    /// It is no JSON from this byte on
    Json { at: usize },
    /// The issues have all that is wrong
    Invalid(Vec<Issue>),
    /// What cannot be written, and why: its place in the list, or none when it is all of them
    Shape {
        place: Option<usize>,
        reason: String,
    },
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Json { at } => write!(f, "not valid JSON at byte {at}"),
            Error::Shape { place, reason } => match place {
                Some(place) => write!(f, "shapes[{place}]: {reason}"),
                None => write!(f, "shapes: {reason}"),
            },
            Error::Invalid(issues) => {
                for (i, issue) in issues.iter().enumerate() {
                    let path = lossy(&issue.path);
                    let path = if path.is_empty() { "(root)" } else { &path };
                    let between = if i > 0 { "; " } else { "" };
                    let message = lossy(&issue.message);
                    write!(f, "{between}{path}: {message}")?;
                }
                Ok(())
            }
        }
    }
}

impl core::error::Error for Error {}

type NewId = Box<dyn FnMut() -> String + Send>;

pub struct Drawing {
    store: Store,
    new_id: NewId,
}

fn texts(list: &[&str]) -> Vec<Text> {
    list.iter().map(|text| Text::from(*text)).collect()
}

fn lossy(text: &[u8]) -> Cow<'_, str> {
    String::from_utf8_lossy(text)
}

fn strings(list: Vec<Text>) -> Vec<String> {
    let string = |text: Text| lossy(text.bytes()).into_owned();
    list.into_iter().map(string).collect()
}

impl Drawing {
    /// An empty one. `new_id` gives an id that was never given before, such as 21 random letters:
    /// 1 to 64 of A to Z, a to z, 0 to 9, `_` and `-`
    pub fn new(
        width: f64,
        height: f64,
        new_id: impl FnMut() -> String + Send + 'static,
    ) -> Result<Self, Error> {
        let data = Value::Object(Object::new(vec![
            (key::SCHEMA, Value::Number(SCHEMA as f64)),
            (key::WIDTH, Value::Number(width)),
            (key::HEIGHT, Value::Number(height)),
            (key::SHAPES, Value::Object(Object::default())),
        ]));
        Self::from_value(&data, new_id)
    }

    /// From what `to_json()` gave, or `toJSON()` of the npm package, also of earlier versions.
    /// `new_id` as for `new`
    pub fn open(
        json: &str,
        new_id: impl FnMut() -> String + Send + 'static,
    ) -> Result<Self, Error> {
        let data = json::read(json).map_err(|at| Error::Json { at })?;
        Self::from_value(&data, new_id)
    }

    fn from_value(
        data: &Value,
        new_id: impl FnMut() -> String + Send + 'static,
    ) -> Result<Self, Error> {
        Ok(Drawing {
            store: Store::open(data, HISTORY_LIMIT).map_err(Error::Invalid)?,
            new_id: Box::new(new_id),
        })
    }

    /// The shapes are in their order, from the lowest
    pub fn to_json(&self) -> String {
        let now = self.store.now();
        let mut scene = vec![(key::SCHEMA, Value::Number(SCHEMA as f64))];
        match now.size {
            Some([width, height]) => scene.extend([
                (key::WIDTH, Value::Number(width)),
                (key::HEIGHT, Value::Number(height)),
            ]),
            None => scene.push((key::INFINITE, Value::Bool(true))),
        }
        scene.push((key::BACKGROUND, now.background.clone()));
        let shape = |shape: &Arc<Shape>| (Key::new(shape.id()), Value::Object(shape.value.clone()));
        let shapes = self.in_order().iter().map(shape).collect();
        scene.push((key::SHAPES, Value::Object(Object::new(shapes))));
        json::write(&Value::Object(Object::new(scene)))
    }

    fn in_order(&self) -> Vec<Arc<Shape>> {
        let mut shapes = self.store.now().shapes().cloned().collect();
        sort(&mut shapes, |a: &Arc<Shape>, b| a.compare(b));
        shapes
    }

    /// Writes the shapes of a JSON list, each with what is to change, as `drawing.update()` of the
    /// npm package takes them: one with the `id` of a shape or a group changes it, and another one is
    /// new and needs a `d`. It is one step to undo. Gives the id of each
    pub fn update(&mut self, shapes: &str) -> Result<Vec<String>, Error> {
        let shapes = json::read(shapes).map_err(|at| Error::Json { at })?;
        let shapes = shapes.items().ok_or_else(|| Error::Shape {
            place: None,
            reason: "must be a list".into(),
        })?;
        let item = |(place, shape): (usize, &'_ Value)| {
            shape.object().cloned().ok_or_else(|| Error::Shape {
                place: Some(place),
                reason: "must be an object".into(),
            })
        };
        let shapes: Vec<Object> = shapes
            .iter()
            .enumerate()
            .map(item)
            .collect::<Result<_, _>>()?;
        self.write(shapes.len(), |update| {
            let mut ids = Vec::with_capacity(shapes.len());
            for (place, shape) in shapes.iter().enumerate() {
                ids.push(update.item(shape).map_err(|fault| (Some(place), fault))?);
            }
            Ok(ids)
        })
    }

    /// Removes shapes, and groups with all that is in them. Gives the ids of those that were there
    pub fn remove(&mut self, ids: &[&str]) -> Result<Vec<String>, Error> {
        self.regroup(ids, regroup::remove)
    }

    /// Makes a group of shapes and groups. Gives its id, or none when there are fewer than two
    pub fn group(&mut self, ids: &[&str]) -> Result<Option<String>, Error> {
        let made = self.regroup(ids, |update, given, _| regroup::group(update, given))?;
        Ok(made.into_iter().next())
    }

    /// Gives the ids of the groups that are no more
    pub fn ungroup(&mut self, ids: &[&str]) -> Result<Vec<String>, Error> {
        self.regroup(ids, |update, given, _| regroup::ungroup(update, given))
    }

    /// Copies shapes and groups, moved by `[x, y]`. Gives the ids of the copies
    pub fn duplicate(&mut self, ids: &[&str], by: [f64; 2]) -> Result<Vec<String>, Error> {
        self.regroup(ids, |update, given, _| {
            regroup::duplicate(update, given, by)
        })
    }

    fn regroup(
        &mut self,
        ids: &[&str],
        work: impl Fn(&mut Update, &Given, &[Text]) -> Result<Vec<Text>, Fault>,
    ) -> Result<Vec<String>, Error> {
        let shapes = self.in_order();
        let ids = regroup::shape_ids(&shapes, &texts(ids), false);
        let given = Given::new(&shapes, &ids);
        self.write(1, |update| {
            update.know_order(shapes.clone());
            work(update, &given, &ids).map_err(|fault| (None, fault))
        })
    }

    /// Again with more new ids, until there are enough of them
    fn write(
        &mut self,
        new_ids: usize,
        work: impl Fn(&mut Update) -> Result<Vec<Text>, (Option<usize>, Fault)>,
    ) -> Result<Vec<String>, Error> {
        const MOST_MORE: usize = 1 << 17;
        let mut made = Vec::new();
        let mut more = 1;
        while more <= MOST_MORE {
            while made.len() < new_ids + more {
                made.push(Text::from((self.new_id)().as_str()));
            }
            let mut update = self.store.update(made.clone());
            let (place, fault) = match work(&mut update) {
                Ok(ids) => {
                    let patches = update.done();
                    let written = self.store.apply_as_own_step(&patches);
                    return written.map(|_| strings(ids)).map_err(Error::Invalid);
                }
                Err(found) => found,
            };
            let reason = match fault {
                Fault::NeedsIds => {
                    more *= 2;
                    continue;
                }
                Fault::Invalid(issues) => return Err(Error::Invalid(issues)),
                Fault::NeedsPath => "a new shape needs a path data in `d`".into(),
                Fault::NotOfAGroup(key) => {
                    format!("a group has no `{}` of its own", lossy(key.bytes()))
                }
                Fault::NoSuchShape(id) => format!("there is no shape `{}`", lossy(id.bytes())),
            };
            return Err(Error::Shape { place, reason });
        }
        Err(Error::Shape {
            place: None,
            reason: "new_id gives ids that are there already".into(),
        })
    }

    pub fn can_undo(&self) -> bool {
        self.store.can_undo()
    }

    pub fn can_redo(&self) -> bool {
        self.store.can_redo()
    }

    /// Whether there was something to undo
    pub fn undo(&mut self) -> bool {
        self.store.undo()
    }

    pub fn redo(&mut self) -> bool {
        self.store.redo()
    }
}
