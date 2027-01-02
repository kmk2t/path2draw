//! The drawing of the module: one module has one. `packages/path2draw/src/wasm/store.ts` calls
//! these.

use crate::buffers::{with_answer, with_input};
use crate::codec::{
    Reader, write_count, write_names, write_number, write_object_after, write_text, write_value,
};
use crate::once::OnlyThread;
use alloc::sync::Arc;
use alloc::vec::Vec;
use path2draw::paint::Painter;
use path2draw::scene::Issue;
use path2draw::scene::history::{Given, Outcome, Store};
use path2draw::scene::order::z_between;
use path2draw::scene::table::{Shape, Table};
use path2draw::scene::value::{Object, Text, Value, key};
use path2draw::sort::sort;
use path2draw::tools::drag::Drag;
use path2draw::tools::erase::Eraser;
use path2draw::tools::select::Selected;

pub struct Drawing {
    pub store: Store,
    pub painter: Painter,
    pub eraser: Option<Eraser>,
    pub drag: Option<Drag>,
    pub selected: Selected,
    /// The version that JavaScript knows
    known: Option<Arc<Table>>,
    pub sent: Sent,
    /// The version that the listeners of the changes know, and what they saw of a press since
    told: Arc<Table>,
    /// The version of the last `since_kept`
    kept: Option<Arc<Table>>,
    told_of_press: Option<Arc<Table>>,
}

/// The shapes that JavaScript has
#[derive(Default)]
pub struct Sent {
    /// For each number the shape of the drawing that it got last
    written: Vec<Option<Arc<Shape>>>,
    /// And the one that only a draft has
    drafted: Vec<Option<Arc<Shape>>>,
}

fn at(shapes: &[Option<Arc<Shape>>], number: u32) -> Option<&Arc<Shape>> {
    shapes.get(number as usize)?.as_ref()
}

fn put(shapes: &mut Vec<Option<Arc<Shape>>>, number: u32, shape: &Arc<Shape>) {
    let number = number as usize;
    if shapes.len() <= number {
        shapes.resize(number + 1, None);
    }
    shapes[number] = Some(shape.clone());
}

fn is_same(a: Option<&Arc<Shape>>, b: Option<&Arc<Shape>>) -> bool {
    a.map(Arc::as_ptr) == b.map(Arc::as_ptr)
}

/// Whether the number is that of another shape now, or of none
fn is_gone(old: &Shape, new: Option<&Arc<Shape>>) -> bool {
    new.is_none_or(|new| new.id() != old.id())
}

fn write_ids(out: &mut Vec<u8>, shapes: &[Arc<Shape>]) {
    write_count(out, shapes.len());
    shapes.iter().for_each(|shape| write_text(out, shape.id()));
}

impl Sent {
    pub fn has(&self, number: u32, shape: &Arc<Shape>) -> bool {
        [&self.written, &self.drafted]
            .iter()
            .any(|sent| is_same(at(sent, number), Some(shape)))
    }

    /// Whether the shape is the one of a draft
    pub fn is_draft(&self, number: u32, shape: &Arc<Shape>) -> bool {
        !is_same(at(&self.written, number), Some(shape))
    }

    /// The number, the serial and the order of the shape, whether JavaScript lacks it (1) and it is
    /// of a draft (2), and the value if it lacks it
    pub fn write(&mut self, out: &mut Vec<u8>, number: u32, shape: &Arc<Shape>, now: &Table) {
        let is_draft = !is_same(now.at(number), Some(shape));
        let sent = if is_draft {
            &self.drafted
        } else {
            &self.written
        };
        let is_new = !is_same(at(sent, number), Some(shape));
        write_count(out, number as usize);
        write_number(out, shape.serial as f64);
        write_number(out, shape.born as f64);
        out.push(is_new as u8 | (is_draft as u8) << 1);
        if is_new {
            let empty = Object::default();
            let before = at(&self.written, number).map_or(&empty, |before| &before.value);
            write_object_after(out, &shape.value, before);
            let sent = if is_draft {
                &mut self.drafted
            } else {
                &mut self.written
            };
            put(sent, number, shape);
        }
    }
}

static DRAWING: OnlyThread<Option<Drawing>> = OnlyThread::new(None);

pub fn with_drawing<T>(work: impl FnOnce(&mut Drawing) -> T) -> T {
    DRAWING.with(|drawing| match drawing {
        Some(drawing) => work(drawing),
        None => core::arch::wasm32::unreachable(),
    })
}

fn with_store<T>(work: impl FnOnce(&mut Store) -> T) -> T {
    with_drawing(|drawing| work(&mut drawing.store))
}

const UNCHANGED: u32 = 0;
const CHANGED: u32 = 1;
/// What is wrong is in the answer
const REFUSED: u32 = 2;

pub fn write_issues(out: &mut Vec<u8>, issues: &[Issue]) {
    write_count(out, issues.len());
    for issue in issues {
        write_text(out, &issue.path);
        write_text(out, issue.code.as_bytes());
        write_text(out, &issue.message);
    }
}

fn refuse(issues: &[Issue]) -> u32 {
    with_answer(|out| write_issues(out, issues));
    REFUSED
}

pub fn answer_to(outcome: Outcome) -> u32 {
    match outcome {
        Ok(false) => UNCHANGED,
        Ok(true) => CHANGED,
        Err(issues) => refuse(&issues),
    }
}

#[unsafe(no_mangle)]
extern "C" fn names() {
    with_answer(write_names);
}

/// Starts the drawing from a value. `is_file`: it may be from another version of path2draw
#[unsafe(no_mangle)]
extern "C" fn open(bytes: usize, is_file: bool, limit: usize) -> u32 {
    let data = with_input(bytes, |input| Reader(input).value());
    let store = if is_file {
        Store::open(&data, limit)
    } else {
        Store::new(&data, limit)
    };
    match store {
        Err(issues) => refuse(&issues),
        Ok(store) => {
            let now = store.now().clone();
            let mut sent = Sent::default();
            // JavaScript keeps the shapes that it gave, in the order of their numbers, but for those
            // that were changed here
            let given = data
                .object()
                .and_then(|data| data.get(&key::SHAPES).object());
            let given = given.map_or(&[][..], |shapes| shapes.properties());
            for (number, (_, value)) in given.iter().enumerate() {
                if let (Some(shape), Some(value)) = (now.at(number as u32), value.object())
                    && shape.value.is_shared_with(value)
                {
                    put(&mut sent.written, number as u32, shape);
                }
            }
            let drawing = Drawing {
                store,
                told: now,
                told_of_press: None,
                kept: None,
                painter: Painter::default(),
                eraser: None,
                drag: None,
                selected: Selected::default(),
                known: None,
                sent,
            };
            DRAWING.with(|place| *place = Some(drawing));
            CHANGED
        }
    }
}

/// Writes a list of patches. `is_own_step`: they stay when the open step is cancelled
#[unsafe(no_mangle)]
extern "C" fn apply(bytes: usize, is_own_step: bool) -> u32 {
    let patches = with_input(bytes, |input| Reader(input).values());
    answer_to(with_store(|store| {
        if is_own_step {
            store.apply_as_own_step(&patches)
        } else {
            store.apply(&patches)
        }
    }))
}

/// The input is the id, whether there are pressures, the points, and the pressures
#[unsafe(no_mangle)]
extern "C" fn append_points(bytes: usize) -> u32 {
    let (id, points, pressures) = with_input(bytes, |input| {
        let mut input = Reader(input);
        let id = input.text();
        let has_pressures = input.byte() != 0;
        let mut list = || {
            let count = input.count();
            input.numbers(count).collect::<Vec<f64>>()
        };
        (id, list(), has_pressures.then(list))
    });
    answer_to(with_store(|store| {
        store.append_points(id.bytes(), &points, pressures.as_deref())
    }))
}

/// The number of the step, or 0 when one is open
#[unsafe(no_mangle)]
extern "C" fn begin_step() -> u32 {
    with_store(|store| store.begin_step().unwrap_or(0))
}

#[unsafe(no_mangle)]
extern "C" fn commit_step(step: u32) -> u32 {
    with_store(|store| store.commit_step(step)) as u32
}

#[unsafe(no_mangle)]
extern "C" fn cancel_step(step: u32) -> u32 {
    with_store(|store| store.cancel_step(step)) as u32
}

#[unsafe(no_mangle)]
extern "C" fn undo() -> u32 {
    with_store(Store::undo) as u32
}

#[unsafe(no_mangle)]
extern "C" fn redo() -> u32 {
    with_store(Store::redo) as u32
}

/// 1 for undo, and 2 for redo
#[unsafe(no_mangle)]
extern "C" fn can_travel() -> u32 {
    with_store(|store| store.can_undo() as u32 | (store.can_redo() as u32) << 1)
}

/// The input is a list of an id, and 0 to remove it, 1 and the serial of a shape, or 2 and a shape
#[unsafe(no_mangle)]
extern "C" fn write_outside_history(bytes: usize) -> u32 {
    let changes = with_input(bytes, |input| {
        let mut input = Reader(input);
        let count = input.count();
        (0..count)
            .map(|_| {
                let id = input.text();
                let given = match input.byte() {
                    0 => None,
                    1 => input.numbers(1).next().map(|n| Given::Known(n as u64)),
                    _ => Some(Given::New(input.object())),
                };
                (id, given)
            })
            .collect()
    });
    with_store(|store| store.write_outside_history(changes)) as u32
}

/// What is not as JavaScript knows it: the numbers of the shapes that are gone, then the shapes that
/// are new
#[unsafe(no_mangle)]
extern "C" fn changes() {
    with_drawing(|drawing| {
        let now = drawing.store.now().clone();
        let (mut gone, mut made) = (Vec::new(), Vec::new());
        let empty = Table::new(None, now.background.clone());
        let known = drawing.known.as_deref().unwrap_or(&empty);
        now.changes(known, &mut |number, _, new| match new {
            Some(new) => made.push((number, new)),
            None => gone.push(number),
        });
        with_answer(|out| {
            write_count(out, gone.len());
            gone.iter()
                .for_each(|number| write_count(out, *number as usize));
            write_count(out, made.len());
            for (number, shape) in made {
                drawing.sent.write(out, number, shape, &now);
            }
        });
        drawing.known = Some(now);
    });
}

/// A `z` above those of all shapes
#[unsafe(no_mangle)]
extern "C" fn top_z() {
    with_store(|store| {
        with_answer(|out| {
            if let Some(z) = z_between(store.now().top_z(), None) {
                write_text(out, &z);
            }
        });
    });
}

/// The ids of the shapes that came into the drawing since the press
#[unsafe(no_mangle)]
extern "C" fn added_by_press() {
    with_store(|store| {
        let mut added = Vec::new();
        store.now().changes(store.pressed_on(), &mut |_, old, new| {
            if let (None, Some(new)) = (old, new) {
                added.push(new.clone());
            }
        });
        with_answer(|out| write_ids(out, &added));
    });
}

/// What the listeners of the changes do not know yet, as `changes` gives it, but with ids in the
/// place of the numbers of those that are gone
struct News {
    gone: Vec<Arc<Shape>>,
    made: Vec<(u32, Arc<Shape>)>,
}

impl News {
    fn new() -> Self {
        News {
            gone: Vec::new(),
            made: Vec::new(),
        }
    }

    fn add(&mut self, number: u32, old: Option<&Arc<Shape>>, new: Option<&Arc<Shape>>) {
        if let Some(old) = old.filter(|old| is_gone(old, new)) {
            self.gone.push(old.clone());
        }
        if let Some(new) = new {
            self.made.push((number, new.clone()));
        }
    }

    /// In the order in which the shapes are drawn
    fn sorted(mut self) -> Self {
        sort(&mut self.made, |(_, a), (_, b)| a.compare(b));
        self
    }

    fn write(self, sent: &mut Sent, now: &Table) {
        with_answer(|out| {
            write_ids(out, &self.gone);
            write_count(out, self.made.len());
            for (number, shape) in &self.made {
                sent.write(out, *number, shape, now);
            }
        });
    }
}

/// What the draft changes, in the form of `news`
#[unsafe(no_mangle)]
extern "C" fn drafted() {
    with_drawing(|drawing| {
        let now = drawing.store.now().clone();
        let mut news = News::new();
        let shown = drawing.painter.shown(&mut drawing.store);
        shown.changes(&now, &mut |number, old, new| news.add(number, old, new));
        news.write(&mut drawing.sent, &now);
    });
}

/// For what is kept of the shapes that are shown: the ids of those that are gone since the last time.
/// Whether an image is another one
#[unsafe(no_mangle)]
extern "C" fn since_kept() -> bool {
    with_drawing(|drawing| {
        let shown = drawing.painter.shown(&mut drawing.store);
        let empty = Table::new(None, Value::Undefined);
        let kept = drawing.kept.as_deref().unwrap_or(&empty);
        let mut is_image_changed = false;
        let mut gone = Vec::new();
        shown.changes(kept, &mut |_, old, new| {
            let [was, is] = [old, new]
                .map(|shape| shape.map_or(&Value::Undefined, |shape| shape.value.get(&key::IMAGE)));
            is_image_changed |= was != is;
            if let Some(old) = old.filter(|old| is_gone(old, new)) {
                gone.push(old.clone());
            }
        });
        with_answer(|out| write_ids(out, &gone));
        drawing.kept = Some(shown);
        is_image_changed
    })
}

/// The listeners are told from now on
#[unsafe(no_mangle)]
extern "C" fn skip_news() {
    with_drawing(|drawing| {
        drawing.told = drawing.store.now().clone();
        drawing.told_of_press = None;
    });
}

/// What changed for the listeners since they were told last
#[unsafe(no_mangle)]
extern "C" fn news() {
    with_drawing(|drawing| {
        let now = drawing.store.now().clone();
        let mut news = News::new();
        now.changes(&drawing.told, &mut |number, old, new| {
            news.add(number, old, new)
        });
        // What was told of a press is told again as it is now, also when it is as it was before
        if let Some(seen) = drawing.told_of_press.take() {
            seen.changes(&drawing.told, &mut |number, old, seen| {
                let now = now.at(number);
                if is_same(old, now) {
                    news.add(number, seen, now);
                }
            });
        }
        news.sorted().write(&mut drawing.sent, &now);
        drawing.told = now;
    });
}

/// As `news`, for what a press shows now. The input is the id of a shape that is not told of
#[unsafe(no_mangle)]
extern "C" fn news_of_press(bytes: usize) {
    let hidden = with_input(bytes, |input| Reader(input).text());
    with_drawing(|drawing| {
        let now = drawing.store.now().clone();
        let shown = drawing.painter.shown(&mut drawing.store);
        let before = drawing.told_of_press.as_ref().unwrap_or(&drawing.told);
        let mut news = News::new();
        let is_told = |shape: &&Arc<Shape>| shape.id() != hidden.bytes();
        shown.changes(before, &mut |number, old, new| {
            news.add(number, old.filter(is_told), new.filter(is_told));
        });
        news.sorted().write(&mut drawing.sent, &now);
        drawing.told_of_press = Some(shown);
    });
}

/// As `news`, for the shapes with these ids only, which were written from outside
#[unsafe(no_mangle)]
extern "C" fn news_of(bytes: usize) {
    let ids: Vec<Text> = with_input(bytes, |input| {
        let mut input = Reader(input);
        (0..input.count()).map(|_| input.text()).collect()
    });
    with_drawing(|drawing| {
        let now = drawing.store.now().clone();
        let mut news = News::new();
        let mut told = Table::clone(&drawing.told);
        let mut of_press = drawing.told_of_press.as_deref().cloned();
        now.changes(&drawing.told, &mut |number, old, new| {
            let is_asked = |shape: &Arc<Shape>| ids.iter().any(|id| id.bytes() == shape.id());
            if [old, new].into_iter().flatten().any(is_asked) {
                news.add(number, old, new);
                for table in [Some(&mut told), of_press.as_mut()].into_iter().flatten() {
                    table.set(number, new.cloned());
                }
            }
        });
        news.sorted().write(&mut drawing.sent, &now);
        drawing.told = Arc::new(told);
        drawing.told_of_press = of_press.map(Arc::new);
    });
}

/// The width and the height, 0 for an infinite canvas, and the background
#[unsafe(no_mangle)]
extern "C" fn sheet() {
    with_store(|store| {
        let now = store.now();
        with_answer(|out| {
            let [width, height] = now.size.unwrap_or_default();
            write_number(out, width);
            write_number(out, height);
            write_value(out, &now.background);
        });
    });
}
