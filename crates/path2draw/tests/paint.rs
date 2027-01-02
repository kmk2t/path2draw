//! That the steps are those of the JavaScript is checked in `check-wasm-painter.mjs`. Here is what an
//! app without JavaScript relies on.

use path2draw::paint::Painter;
use path2draw::paint::layers::{Frame, Placement, Step};
use path2draw::scene::history::Store;
use path2draw::scene::value::{Key, Object, Text, Value};

fn object<const N: usize>(properties: [(&str, Value); N]) -> Value {
    let properties = properties.map(|(name, value)| (Key::new(name.as_bytes()), value));
    Value::Object(Object::new(properties.into()))
}

fn text(text: &str) -> Value {
    Value::Text(Text::from(text))
}

/// Blurred, so that ten of them are enough to keep pictures
fn square(id: &str, x: f64) -> Value {
    object([
        ("type", text("path")),
        ("id", text(id)),
        ("z", text(&format!("{id}V"))),
        ("d", text("M0 0H10V10H0Z")),
        (
            "style",
            object([("fillStyle", text("red")), ("blur", Value::Number(1.0))]),
        ),
        (
            "transform",
            Value::Numbers([1.0, 0.0, 0.0, 1.0, x, 0.0].into()),
        ),
    ])
}

fn put(shape: Value) -> Value {
    object([("op", text("put")), ("shape", shape)])
}

fn store(count: usize) -> Store {
    let data = object([
        ("schema", Value::Number(2.0)),
        ("width", Value::Number(100.0)),
        ("height", Value::Number(100.0)),
        ("shapes", object([])),
    ]);
    let mut store = Store::new(&data, 10).unwrap();
    let id = |i| format!("s{i}");
    let shapes: Vec<Value> = (0..count)
        .map(|i| put(square(&id(i), 10.0 * i as f64)))
        .collect();
    store.apply(&shapes).unwrap();
    store
}

/// Each step as a word, with the ids of the shapes it paints
fn draw(painter: &mut Painter, store: &mut Store) -> Vec<String> {
    let frame = Frame {
        to: Placement {
            sx: 1.0,
            sy: 1.0,
            tx: 0.0,
            ty: 0.0,
        },
        width: 100.0,
        height: 100.0,
        view: [0.0, 0.0, 100.0, 100.0],
        is_sharp: false,
    };
    let mut steps = Vec::new();
    assert!(!painter.draw(&mut steps, store, &[], &frame));
    let word = |step: &Step| {
        let (name, items) = match step {
            Step::Paint { items, .. } => ("paint", &items[..]),
            Step::Direct { items, .. } => ("direct", &items[..]),
            Step::Forget => ("forget", &[][..]),
            Step::Show { x: 0.0, y: 0.0, .. } => ("show", &[][..]),
            Step::Show { x, y, .. } => return format!("show {x} {y} away"),
            Step::ShowParts(..) => ("show parts", &[][..]),
            Step::Around { items, .. } => ("around", &items[..]),
            Step::Merge(..) => ("merge", &[][..]),
            Step::Shift { x, y, .. } => return format!("shift {x} {y}"),
            Step::Swap => ("swap", &[][..]),
            _ => ("other", &[][..]),
        };
        let ids = items.iter().map(|item| str::from_utf8(item.shape.id()));
        let ids: Result<Vec<&str>, _> = ids.collect();
        format!("{name} {}", ids.unwrap().join(" "))
    };
    steps.iter().map(word).collect()
}

#[test]
fn a_light_drawing_is_painted_whole_and_without_what_is_out_of_view() {
    let (mut store, mut painter) = (store(2), Painter::default());
    store.apply(&[put(square("far", 900.0))]).unwrap();
    assert_eq!(draw(&mut painter, &mut store), ["forget ", "direct s0 s1"]);
}

#[test]
fn a_heavy_drawing_is_painted_once_and_then_only_what_changes() {
    let (mut store, mut painter) = (store(10), Painter::default());
    assert_eq!(
        draw(&mut painter, &mut store)[1..],
        ["paint s0 s1 s2 s3 s4 s5 s6 s7 s8 s9", "show "]
    );
    assert_eq!(draw(&mut painter, &mut store), ["show "]);

    store.press();
    store.apply(&[put(square("t", 5.0))]).unwrap();
    assert_eq!(draw(&mut painter, &mut store), ["show ", "direct t"]);
    store.release();
    assert_eq!(draw(&mut painter, &mut store), ["paint t", "show "]);
}

#[test]
fn a_draft_is_shown_and_not_written_and_leaves_frozen_shapes_alone() {
    let (mut store, mut painter) = (store(2), Painter::default());
    let move_to = |id: &str| {
        let to = Value::Numbers([1.0, 0.0, 0.0, 1.0, 7.0, 7.0].into());
        object([
            ("op", text("update")),
            ("id", text(id)),
            ("props", object([("transform", to)])),
        ])
    };
    painter.freeze(vec![Text::from("s1")]);
    painter.set_draft(vec![move_to("s0"), move_to("s1")], vec![Text::from("s1")]);
    let written = store.now().clone();
    let shown = painter.shown(&mut store);
    let is_changed =
        |number| shown.at(number).unwrap().serial != written.at(number).unwrap().serial;
    assert!(is_changed(0) && !is_changed(1));
    assert!(std::sync::Arc::ptr_eq(&written, store.now()));
    painter.set_draft(vec![], vec![]);
    assert!(std::sync::Arc::ptr_eq(&painter.shown(&mut store), &written));
}

/// Squares as the store has them, this much farther to the right
fn moved(squares: core::ops::Range<usize>, by: f64) -> Vec<Value> {
    let squares = squares.map(|i| {
        let to = Value::Numbers([1.0, 0.0, 0.0, 1.0, 10.0 * i as f64 + by, 0.0].into());
        object([
            ("op", text("update")),
            ("id", text(&format!("s{i}"))),
            ("props", object([("transform", to)])),
        ])
    });
    squares.collect()
}

#[test]
fn many_shapes_that_move_by_whole_pixels_are_painted_only_where_they_come_into_view() {
    let (mut store, mut painter) = (store(10), Painter::default());
    draw(&mut painter, &mut store);
    store.press();
    painter.set_draft(moved(0..10, -7.0), Vec::new());
    let first = draw(&mut painter, &mut store);
    assert_eq!(first, ["swap ", "show -7 0 away", "around s9"]);
    painter.set_draft(moved(0..10, 4.0), Vec::new());
    assert_eq!(
        draw(&mut painter, &mut store),
        ["show 4 0 away", "around s0"]
    );

    // By a part of a pixel they look another way
    painter.set_draft(moved(0..10, 4.5), Vec::new());
    let all = "direct s0 s1 s2 s3 s4 s5 s6 s7 s8 s9";
    assert_eq!(draw(&mut painter, &mut store), [all]);

    painter.set_draft(Vec::new(), Vec::new());
    store.apply(&moved(0..10, 4.0)).unwrap();
    store.release();
    assert_eq!(
        draw(&mut painter, &mut store),
        ["shift 4 0", "paint s0", "swap ", "show "]
    );
    assert_eq!(draw(&mut painter, &mut store), ["show "]);
}

#[test]
fn many_shapes_that_move_over_others_have_a_picture_of_their_own() {
    let (mut store, mut painter) = (store(10), Painter::default());
    store.apply(&[put(square("a", 0.0))]).unwrap();
    draw(&mut painter, &mut store);
    store.press();
    painter.set_draft(moved(0..10, 3.0), Vec::new());
    let first = draw(&mut painter, &mut store);
    assert_eq!(first[first.len() - 2..], ["show ", "show "]);
    painter.set_draft(moved(0..10, 5.0), Vec::new());
    assert_eq!(
        draw(&mut painter, &mut store)[..2],
        ["show ", "show 2 0 away"]
    );

    painter.set_draft(Vec::new(), Vec::new());
    store.apply(&moved(0..10, 5.0)).unwrap();
    store.release();
    let last = draw(&mut painter, &mut store);
    assert!(last.contains(&"merge ".to_string()), "{last:?}");
    assert_eq!(draw(&mut painter, &mut store), ["show "]);
}

#[test]
fn a_shape_under_others_is_drawn_with_them_where_it_moves() {
    let (mut store, mut painter) = (store(10), Painter::default());
    draw(&mut painter, &mut store);
    store.press();
    painter.set_draft(moved(3..4, 2.0), Vec::new());
    let first = draw(&mut painter, &mut store);
    assert!(first[0].starts_with("paint "), "{first:?}");
    assert_eq!(first[1], "show parts ");
    assert!(first[2].starts_with("around ") && first[2].contains("s3 s4"));
    painter.set_draft(moved(3..4, 3.0), Vec::new());
    assert_eq!(draw(&mut painter, &mut store)[0], "show parts ");
}
