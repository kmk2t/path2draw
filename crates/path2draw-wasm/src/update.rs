//! What an app writes by itself: shapes as it gives them, and what it does with several at once.
//! `packages/path2draw/src/wasm/store.ts` calls these. The answer is the ids, and the patches to write
//! unless they are written here already, as one step to undo.

use crate::buffers::{with_answer, with_input};
use crate::codec::{Reader, write_count, write_text, write_value};
use crate::drawing::{Drawing, with_drawing, write_issues};
use alloc::sync::Arc;
use alloc::vec::Vec;
use path2draw::paint::Painter;
use path2draw::scene::history::Store;
use path2draw::scene::table::Shape;
use path2draw::scene::update::{Fault, Update};
use path2draw::scene::value::{Text, Value};
use path2draw::tools::regroup::{self, Given};

const DONE: u32 = 0;
/// It has to be called again with more new ids
const NEEDS_IDS: u32 = 1;
/// As `DONE`, and the drawing changed
const WRITTEN: u32 = 3;
/// The answer is the place of the item, what is wrong, and the name or the issues of it
const REFUSED: u32 = 2;

const NEEDS_PATH: u8 = 0;
const NOT_OF_A_GROUP: u8 = 1;
const NO_SUCH_SHAPE: u8 = 2;
const INVALID: u8 = 3;

fn finish(store: &mut Store, ids: &[Text], patches: &[Value], writes: bool) -> u32 {
    if !writes {
        return answer(ids, patches);
    }
    match store.apply_as_own_step(patches) {
        Ok(is_changed) => {
            answer(ids, &[]);
            if is_changed { WRITTEN } else { DONE }
        }
        Err(issues) => refuse(0, &Fault::Invalid(issues)),
    }
}

fn answer(ids: &[Text], patches: &[Value]) -> u32 {
    with_answer(|out| {
        write_count(out, ids.len());
        ids.iter().for_each(|id| write_text(out, id.bytes()));
        write_count(out, patches.len());
        patches.iter().for_each(|patch| write_value(out, patch));
    });
    DONE
}

fn refuse(place: usize, fault: &Fault) -> u32 {
    if matches!(fault, Fault::NeedsIds) {
        return NEEDS_IDS;
    }
    with_answer(|out| {
        write_count(out, place);
        match fault {
            Fault::NeedsPath | Fault::NeedsIds => out.push(NEEDS_PATH),
            Fault::NotOfAGroup(key) => {
                out.push(NOT_OF_A_GROUP);
                write_text(out, key.bytes());
            }
            Fault::NoSuchShape(id) => {
                out.push(NO_SUCH_SHAPE);
                write_text(out, id.bytes());
            }
            Fault::Invalid(issues) => {
                out.push(INVALID);
                write_issues(out, issues);
            }
        }
    });
    REFUSED
}

/// The input is the new ids, and the items as `Update::item` takes them
#[unsafe(no_mangle)]
extern "C" fn update(bytes: usize, writes: bool) -> u32 {
    let (new_ids, items) = with_input(bytes, |input| {
        let mut input = Reader(input);
        (input.texts(), input.values())
    });
    with_drawing(|Drawing { store, .. }| {
        let mut update = store.update(new_ids);
        let mut ids = Vec::new();
        for (place, item) in items.iter().enumerate() {
            match item.object().map(|item| update.item(item)) {
                Some(Ok(id)) => ids.push(id),
                Some(Err(fault)) => return refuse(place, &fault),
                None => {}
            }
        }
        let patches = update.done();
        finish(store, &ids, &patches, writes)
    })
}

/// The shapes from the lowest
fn in_order(store: &mut Store, painter: &mut Painter) -> Vec<Arc<Shape>> {
    painter.order(store, false);
    let items = painter.ordered().items().iter();
    items.map(|item| item.shape.clone()).collect()
}

/// With those of the shapes that are not made by a press that goes on
fn settled<'a>(
    store: &'a mut Store,
    new_ids: Vec<Text>,
    all: &[Arc<Shape>],
) -> (Update<'a>, Vec<Arc<Shape>>) {
    let pressed_on = store.pressed_on().clone();
    let update = store.update(new_ids);
    let is_settled = |shape: &&Arc<Shape>| update.is_in(&pressed_on, shape.id());
    let shapes = all.iter().filter(is_settled).cloned().collect();
    (update, shapes)
}

const GROUP: u32 = 0;
const UNGROUP: u32 = 1;
/// Moved by `a` and `b`
const DUPLICATE: u32 = 2;
const REMOVE: u32 = 3;

/// Does something with the shapes and groups with the ids. With any other `what` it aligns them along
/// the axis `a` to the place `b`, or apart from each other if that is not a number. The input is the new ids, and the ids
#[unsafe(no_mangle)]
extern "C" fn regroup(bytes: usize, writes: bool, what: u32, a: f64, b: f64) -> u32 {
    let (new_ids, ids) = with_input(bytes, |input| {
        let mut input = Reader(input);
        (input.texts(), input.texts())
    });
    with_drawing(|Drawing { store, painter, .. }| {
        let all = in_order(store, painter);
        let (mut update, shapes) = settled(store, new_ids, &all);
        update.know_order(all);
        let ids = regroup::shape_ids(&shapes, &ids, false);
        let given = Given::new(&shapes, &ids);
        let written = match what {
            GROUP => regroup::group(&mut update, &given),
            UNGROUP => regroup::ungroup(&mut update, &given),
            DUPLICATE => regroup::duplicate(&mut update, &given, [a, b]),
            REMOVE => regroup::remove(&mut update, &given, &ids),
            _ => {
                let place = (!b.is_nan()).then_some(b);
                let is_frozen = |shape: &_| painter.is_frozen(shape);
                regroup::align(&mut update, &given, a as usize, place, is_frozen)
            }
        };
        match written {
            Ok(ids) => {
                let patches = update.done();
                finish(store, &ids, &patches, writes)
            }
            Err(fault) => refuse(0, &fault),
        }
    })
}

/// The ids with those of groups replaced by those of their shapes. The input is the ids
#[unsafe(no_mangle)]
extern "C" fn shape_ids(bytes: usize, only_selectable: bool) {
    let ids = with_input(bytes, |input| Reader(input).texts());
    with_drawing(|Drawing { store, painter, .. }| {
        let all = in_order(store, painter);
        let (_, shapes) = settled(store, Vec::new(), &all);
        let ids = regroup::shape_ids(&shapes, &ids, only_selectable);
        answer(&ids, &[]);
    });
}
