//! That the numbers stay the same is checked in `check-wasm-tools.mjs`. Here is what an
//! app without JavaScript relies on.

use path2draw::geometry::fit::{Point, point};
use path2draw::paint::Painter;
use path2draw::scene::history::Store;
use path2draw::scene::value::{Key, Object, Text, Value};
use path2draw::tools::drag::Drag;
use path2draw::tools::frame::{Frame, Frames, Handles, ROTATE};
use path2draw::tools::select::{Pressed, Selected, touched};

fn object<const N: usize>(properties: [(&str, Value); N]) -> Value {
    let properties = properties.map(|(name, value)| (Key::new(name.as_bytes()), value));
    Value::Object(Object::new(properties.into()))
}

fn text(text: &str) -> Value {
    Value::Text(Text::from(text))
}

/// Squares of 10 beside each other, 20 apart. A group is given by its path: "face/eye"
fn drawing(squares: &[(&str, &str)]) -> (Store, Painter) {
    let data = object([
        ("schema", Value::Number(2.0)),
        ("width", Value::Number(100.0)),
        ("height", Value::Number(100.0)),
        ("shapes", object([])),
    ]);
    let mut store = Store::new(&data, 10).unwrap();
    for (at, (id, groups)) in squares.iter().enumerate() {
        let x = at * 20;
        let mut shape = vec![
            (Key::new(b"type"), text("path")),
            (Key::new(b"id"), text(id)),
            (Key::new(b"z"), text(&format!("{id}V"))),
            (Key::new(b"d"), text(&format!("M{x} 0h10v10h-10Z"))),
            (Key::new(b"style"), object([("fillStyle", text("red"))])),
        ];
        if !groups.is_empty() {
            let groups = groups.split('/').map(text).collect();
            shape.push((Key::new(b"groups"), Value::List(groups)));
        }
        let shape = Value::Object(Object::new(shape));
        let put = object([("op", text("put")), ("shape", shape)]);
        store.apply(&[put]).unwrap();
    }
    let mut painter = Painter::default();
    painter.order(&mut store, false);
    (store, painter)
}

fn change(store: &mut Store, painter: &mut Painter, id: &str, name: &str, to: Value) {
    let props = object([(name, to)]);
    let update = object([("op", text("update")), ("id", text(id)), ("props", props)]);
    store.apply(&[update]).unwrap();
    painter.order(store, false);
}

fn ids(ids: &[&str]) -> Vec<Text> {
    ids.iter().map(|id| Text::from(*id)).collect()
}

fn names(painter: &Painter, places: &[usize]) -> String {
    let name = |at: &usize| {
        let id = painter.ordered().items()[*at].shape.id().to_vec();
        String::from_utf8(id).unwrap()
    };
    places.iter().map(name).collect::<Vec<_>>().join(" ")
}

/// What is written for each shape: its id, and how far it moved
fn moves(patches: &[Value]) -> Vec<(String, f64)> {
    let get = |value: &Value, name: &str| {
        value
            .object()
            .unwrap()
            .get(&Key::new(name.as_bytes()))
            .clone()
    };
    let of = |patch: &Value| {
        let id = get(patch, "id").text().unwrap().bytes().to_vec();
        let matrix = get(&get(patch, "props"), "transform");
        (String::from_utf8(id).unwrap(), matrix.numbers().unwrap()[4])
    };
    patches.iter().map(of).collect()
}

const FIRST: Point = Point { x: 0.0, y: 0.0 };

fn places(painter: &Painter, selected: &[&str]) -> Vec<usize> {
    Selected::new(ids(selected)).places(painter.ordered().items())
}

#[test]
fn what_is_selected_is_found_again_when_it_is_gone_and_comes_back() {
    let (mut store, mut painter) = drawing(&[("a", ""), ("b", ""), ("c", "")]);
    let mut selected = Selected::new(ids(&["c", "a"]));
    let mut names = |store: &mut Store, painter: &mut Painter| {
        painter.order(store, false);
        let items = painter.ordered().items();
        names(painter, &selected.places(items))
    };
    assert_eq!(names(&mut store, &mut painter), "a c");
    store
        .apply(&[object([("op", text("delete")), ("id", text("a"))])])
        .unwrap();
    assert_eq!(names(&mut store, &mut painter), "c");
    store.undo();
    assert_eq!(names(&mut store, &mut painter), "a c");
    change(&mut store, &mut painter, "c", "locked", Value::Bool(true));
    assert_eq!(names(&mut store, &mut painter), "a");
}

#[test]
fn a_press_selects_the_outermost_group_and_a_second_one_goes_into_it() {
    let (_, painter) = drawing(&[
        ("a", "face/eye"),
        ("b", "face/eye"),
        ("c", "face"),
        ("d", ""),
    ]);
    let press = |selected: &[&str], is_second| {
        let Pressed { whole, further } =
            Pressed::new(&painter, &places(&painter, selected), 0, is_second);
        let names = |places: Option<Vec<usize>>| names(&painter, &places.unwrap_or_default());
        (names(whole), names(further))
    };
    let both = |whole: &str, further: &str| (whole.to_string(), further.to_string());
    assert_eq!(press(&[], false), both("a b c", ""));
    assert_eq!(press(&["a", "b", "c"], true), both("a b c", "a b"));
    assert_eq!(press(&["a", "b"], true), both("a b", "a"));
    assert_eq!(press(&["a"], false), both("a", ""));
}

#[test]
fn a_box_selects_what_it_touches_with_its_group_unless_someone_holds_a_part_of_it() {
    let (mut store, mut painter) = drawing(&[("a", "g"), ("b", "g"), ("c", ""), ("d", "")]);
    change(&mut store, &mut painter, "d", "locked", Value::Bool(true));
    let all = |painter: &Painter| names(painter, &touched(painter, &[], [25.0, 5.0], [90.0, 6.0]));
    assert_eq!(all(&painter), "a b c");
    painter.freeze(ids(&["a"]));
    assert_eq!(all(&painter), "c");
}

#[test]
fn hidden_shapes_go_along_with_a_whole_group_only() {
    let (mut store, mut painter) = drawing(&[("a", "g"), ("b", "g"), ("c", "g")]);
    change(&mut store, &mut painter, "c", "hidden", Value::Bool(true));
    let moved = |selected: &[&str]| {
        let drag = Drag::moving(&painter, places(&painter, selected), FIRST);
        moves(&drag.end(&store, &painter, point(5.0, 0.0), false))
    };
    let by_5 = |id: &str| (id.to_string(), 5.0);
    assert_eq!(moved(&["a", "b"]), [by_5("a"), by_5("b"), by_5("c")]);
    assert_eq!(moved(&["a"]), [by_5("a")]);
}

#[test]
fn a_group_does_not_come_apart_when_someone_changes_a_shape_of_it_during_a_drag() {
    let (mut store, mut painter) = drawing(&[("a", "g"), ("b", "g"), ("c", "")]);
    let drag = Drag::moving(&painter, places(&painter, &["a", "b", "c"]), FIRST);
    let blue = object([("fillStyle", text("blue"))]);
    change(&mut store, &mut painter, "a", "style", blue);
    let patches = drag.end(&store, &painter, point(5.0, 0.0), false);
    assert_eq!(moves(&patches), [("c".to_string(), 5.0)]);
}

#[test]
fn a_drag_is_shown_and_stays_beside_what_is_held() {
    let (mut store, mut painter) = drawing(&[("a", ""), ("b", "")]);
    let delete = object([("op", text("delete")), ("id", text("b"))]);
    painter.hold_draft(vec![delete]);
    let mut drag = Drag::moving(&painter, places(&painter, &["a"]), FIRST);
    drag.show(&mut painter, point(5.0, 0.0), false);
    let written = store.now().clone();
    let shown = painter.shown(&mut store);
    assert!(shown.at(1).is_none());
    assert_ne!(shown.at(0).unwrap().serial, written.at(0).unwrap().serial);
    painter.set_draft(vec![], vec![]);
    let shown = painter.shown(&mut store);
    assert!(shown.at(1).is_none());
    assert_eq!(shown.at(0).unwrap().serial, written.at(0).unwrap().serial);
}

#[test]
fn the_frame_is_around_all_and_around_each_part_and_has_handles() {
    let (_, painter) = drawing(&[("a", "g"), ("b", "g"), ("c", "")]);
    let items = painter.ordered().items();
    let frames = |some: &[&str]| Frames::new(items, &places(&painter, some), 1.0);
    let sides = |frame: &Frame| (frame.low, frame.high);
    let Frames { all, around, parts } = frames(&["a", "b", "c"]);
    let all = all.unwrap();
    assert_eq!(sides(&all), ([0.0, 0.0], [50.0, 10.0]));
    assert!(around.is_none());
    let parts: Vec<_> = parts.iter().map(sides).collect();
    let expected = [([0.0, 0.0], [30.0, 10.0]), ([40.0, 0.0], [50.0, 10.0])];
    assert_eq!(parts, expected);
    let around = frames(&["a"]).around.unwrap();
    assert_eq!(sides(&around), ([0.0, 0.0], [30.0, 10.0]));

    let has = Handles {
        resize: true,
        rotate: true,
    };
    let at = |p: Point| all.grabbed(p, 3.0, 1.0, has);
    assert_eq!(at(all.rotate_handle(1.0)), Some(ROTATE));
    assert_eq!(at(point(25.0, 5.0)), None);
}
