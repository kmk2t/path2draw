//! That the numbers are those of the JavaScript is checked in `check-wasm-tools.mjs`. Here is what an
//! app without JavaScript relies on.

use path2draw::scene::history::Store;
use path2draw::scene::table::Shape;
use path2draw::scene::update::{Fault, Update, ids_of};
use path2draw::scene::value::{Key, Object, Text, Value, key};
use path2draw::tools::regroup::{self, Given};
use std::sync::Arc;

fn object<const N: usize>(properties: [(&str, Value); N]) -> Object {
    let properties = properties.map(|(name, value)| (Key::new(name.as_bytes()), value));
    Object::new(properties.into())
}

fn text(text: &str) -> Value {
    Value::Text(Text::from(text))
}

/// Squares of 10, each 20 farther to the right than the one before
fn drawing(ids: &[&str]) -> Store {
    let data = object([
        ("schema", Value::Number(2.0)),
        ("infinite", Value::Bool(true)),
        ("shapes", Value::Object(object([]))),
    ]);
    let mut store = Store::new(&Value::Object(data), 10).unwrap();
    write(&mut store, |update| {
        for (at, id) in ids.iter().enumerate() {
            let x = at * 20;
            let d = format!("M{x} 0h10v10h-10z");
            let fill = object([("fillStyle", text("red"))]);
            let item = object([
                ("id", text(id)),
                ("d", text(&d)),
                ("style", Value::Object(fill)),
            ]);
            update.item(&item)?;
        }
        Ok(Vec::new())
    });
    store
}

fn new_ids() -> Vec<Text> {
    (0..20)
        .map(|at| format!("new{at}").as_str().into())
        .collect()
}

fn write(
    store: &mut Store,
    work: impl FnOnce(&mut Update) -> Result<Vec<Text>, Fault>,
) -> Vec<String> {
    let mut update = store.update(new_ids());
    let ids = work(&mut update).unwrap_or_else(|_| panic!("refused"));
    let patches = update.done();
    store.apply(&patches).unwrap();
    ids.iter().map(name).collect()
}

fn name(id: &Text) -> String {
    String::from_utf8(id.bytes().to_vec()).unwrap()
}

fn with(ids: &[&str], update: &mut Update) -> Given {
    let ids: Vec<Text> = ids.iter().map(|id| Text::from(*id)).collect();
    let shapes = update.order().to_vec();
    Given::new(&shapes, &regroup::shape_ids(&shapes, &ids, false))
}

/// From the lowest: the id of each shape, and its groups
fn order(store: &mut Store) -> Vec<String> {
    let of = |shape: &Arc<Shape>| {
        let groups = ids_of(shape.value.get(&key::GROUPS)).map(|id| format!("/{}", name(&id)));
        name(&Text::new(shape.id())) + &groups.collect::<String>()
    };
    store.update(Vec::new()).order().iter().map(of).collect()
}

#[test]
fn new_shapes_are_on_top_of_each_other() {
    assert_eq!(order(&mut drawing(&["c", "a", "b"])), ["c", "a", "b"]);
}

#[test]
fn a_group_is_together_and_comes_apart_again() {
    let mut store = drawing(&["a", "b", "c", "d"]);
    let group = write(&mut store, |update| {
        let given = with(&["a", "c"], update);
        regroup::group(update, &given)
    });
    assert_eq!(group, ["new0"]);
    assert_eq!(order(&mut store), ["b", "a/new0", "c/new0", "d"]);

    let undone = write(&mut store, |update| {
        let given = with(&["new0"], update);
        regroup::ungroup(update, &given)
    });
    assert_eq!(undone, ["new0"]);
    assert_eq!(order(&mut store), ["b", "a", "c", "d"]);
}

#[test]
fn a_copy_of_a_group_is_another_group() {
    let mut store = drawing(&["a", "b", "c"]);
    let group = |update: &mut Update| {
        let given = with(&["a", "b"], update);
        regroup::group(update, &given)
    };
    write(&mut store, group);
    let copies = write(&mut store, |update| {
        let given = with(&["new0"], update);
        regroup::duplicate(update, &given, [5.0, 5.0])
    });
    assert_eq!(copies.len(), 2);
    let order = order(&mut store);
    assert_eq!(order[0..2], ["a/new0", "b/new0"]);
    assert_eq!(order[4], "c");
    let groups: Vec<_> = order[2..4]
        .iter()
        .map(|one| one.split('/').nth(1))
        .collect();
    assert!(
        groups[0] == groups[1] && groups[0] != Some("new0"),
        "{order:?}"
    );
}

#[test]
fn shapes_are_spaced_evenly_and_a_frozen_one_stays() {
    let mut store = drawing(&["a", "b", "c"]);
    write(&mut store, |update| {
        let to = Value::Numbers(Arc::new([1.0, 0.0, 0.0, 1.0, 6.0, 0.0]));
        update
            .item(&object([("id", text("b")), ("transformBy", to)]))
            .map(|id| vec![id])
    });
    let apart = |store: &mut Store, frozen: &str| {
        write(store, |update| {
            let given = with(&["a", "b", "c"], update);
            let is_frozen = |shape: &Shape| shape.id() == frozen.as_bytes();
            regroup::align(update, &given, 0, None, is_frozen)
        })
    };
    assert!(apart(&mut store, "a").is_empty());
    assert_eq!(apart(&mut store, ""), ["b"]);
    let b = store.find(b"b").unwrap();
    assert!(
        b.value.get(&key::TRANSFORM).is_undefined(),
        "It is where it was"
    );
}

#[test]
fn what_cannot_be_written_says_why() {
    let mut store = drawing(&["a", "b"]);
    let mut update = store.update(Vec::new());
    let unknown = update.item(&object([("id", text("x"))]));
    assert!(matches!(unknown, Err(Fault::NeedsPath)));
    let nameless = update.item(&object([("d", text("M0 0"))]));
    assert!(matches!(nameless, Err(Fault::NeedsIds)));
    let above = Value::Object(object([("above", text("x"))]));
    let above = update.item(&object([("id", text("a")), ("z", above)]));
    assert!(matches!(above, Err(Fault::NoSuchShape(_))));
}
