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
use path2draw::scene::table::{Shape, Table};
use path2draw::scene::value::Object;

pub struct Drawing {
    pub store: Store,
    pub painter: Painter,
    /// The version that JavaScript knows
    known: Option<Arc<Table>>,
    pub sent: Sent,
}

/// The shape that JavaScript got last for each number
#[derive(Default)]
pub struct Sent(Vec<Option<Arc<Shape>>>);

impl Sent {
    pub fn has(&self, number: u32, shape: &Arc<Shape>) -> bool {
        let sent = self.0.get(number as usize).and_then(Option::as_ref);
        sent.is_some_and(|sent| Arc::ptr_eq(sent, shape))
    }

    /// The number, the serial and the order of the shape, and its value if JavaScript lacks it
    pub fn write(&mut self, out: &mut Vec<u8>, number: u32, shape: &Arc<Shape>) {
        let is_new = !self.has(number, shape);
        write_count(out, number as usize);
        write_number(out, shape.serial as f64);
        write_number(out, shape.born as f64);
        out.push(is_new as u8);
        if is_new {
            let at = number as usize;
            if self.0.len() <= at {
                self.0.resize(at + 1, None);
            }
            let before = self.0[at].replace(shape.clone());
            let empty = Object::default();
            let before = before.as_ref().map_or(&empty, |before| &before.value);
            write_object_after(out, &shape.value, before);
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

fn refuse(issues: &[Issue]) -> u32 {
    with_answer(|out| {
        write_count(out, issues.len());
        for issue in issues {
            write_text(out, &issue.path);
            write_text(out, issue.code.as_bytes());
            write_text(out, &issue.message);
        }
    });
    REFUSED
}

fn answer_to(outcome: Outcome) -> u32 {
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
            let drawing = Drawing {
                store,
                painter: Painter::default(),
                known: None,
                sent: Sent::default(),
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
        now.changes(known, |number, _, new| match new {
            Some(new) => made.push((number, new)),
            None => gone.push(number),
        });
        with_answer(|out| {
            write_count(out, gone.len());
            gone.iter()
                .for_each(|number| write_count(out, *number as usize));
            write_count(out, made.len());
            for (number, shape) in made {
                drawing.sent.write(out, number, shape);
            }
        });
        drawing.known = Some(now);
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
