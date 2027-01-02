//! What an app without JavaScript relies on while a part of a line is erased. What is left of the
//! lines is checked in `check-wasm-tools.mjs`.

use path2draw::geometry::fit::point;
use path2draw::paint::Painter;
use path2draw::paint::layers::{Frame, Placement, Step};
use path2draw::scene::history::Store;
use path2draw::scene::value::{Key, Object, Text, Value};
use path2draw::tools::erase::Eraser;

fn object<const N: usize>(properties: [(&str, Value); N]) -> Value {
    let properties = properties.map(|(name, value)| (Key::new(name.as_bytes()), value));
    Value::Object(Object::new(properties.into()))
}

fn text(text: &str) -> Value {
    Value::Text(Text::from(text))
}

/// Blurred, so that few are enough to keep pictures. They are beside each other, from left to right,
/// every other one in the lower half
fn lines(count: usize) -> Store {
    let line = |i: usize| {
        let style = [("strokeStyle", text("red")), ("blur", Value::Number(1.0))];
        let shape = object([
            ("type", text("path")),
            ("id", text(&format!("s{i:03}"))),
            ("z", text(&format!("{i:03}V"))),
            ("d", text(&format!("M{} {}v80", 10 * i, 10 + i % 2 * 100))),
            ("style", object(style)),
        ]);
        object([("op", text("put")), ("shape", shape)])
    };
    let data = object([
        ("schema", Value::Number(2.0)),
        ("width", Value::Number(2000.0)),
        ("height", Value::Number(200.0)),
        ("shapes", object([])),
    ]);
    let mut store = Store::new(&data, 10).unwrap();
    let all: Vec<Value> = (0..count).map(line).collect();
    store.apply(&all).unwrap();
    store
}

/// How many shapes are painted to show the drawing
fn painted(painter: &mut Painter, store: &mut Store) -> usize {
    let frame = Frame {
        to: Placement {
            sx: 1.0,
            sy: 1.0,
            tx: 0.0,
            ty: 0.0,
        },
        width: 2000.0,
        height: 200.0,
        view: [0.0, 0.0, 2000.0, 200.0],
        is_sharp: false,
    };
    let mut steps = Vec::new();
    painter.draw(&mut steps, store, &[], &frame);
    let count = |step: &Step| match step {
        Step::Paint { items, .. } | Step::Direct { items, .. } | Step::Around { items, .. } => {
            items.len()
        }
        _ => 0,
    };
    steps.iter().map(count).sum()
}

#[test]
fn only_what_the_eraser_touches_now_is_painted_again() {
    let mut store = lines(200);
    let mut painter = Painter::default();
    assert_eq!(painted(&mut painter, &mut store), 200);
    store.press();
    let mut eraser = Eraser::new(4.0, true, Vec::new());
    let mut made = 0;
    for i in 0..100 {
        painter.order(&mut store, false);
        assert!(eraser.go_to(&store, &painter, point(20.0 * i as f64, 50.0)));
        let missing = eraser.missing(&store);
        assert_eq!(missing, 1, "what is left below the eraser");
        made += missing;
        let id = Text::from(format!("new{made}").as_str());
        eraser.show(&store, &mut painter, vec![id]);
        assert_eq!(eraser.missing(&store), 0);
        let painted = painted(&mut painter, &mut store);
        // Until there is much between the first and the last one, all from the one to the other is
        // painted each time
        assert!(i < 10 || painted < 8, "{painted} shapes at the line {i}");
    }
    let patches = eraser.end(&store, &painter);
    store.apply(&patches).unwrap();
    painter.set_draft(Vec::new(), Vec::new());
    store.release();
    // It is shown already
    assert_eq!(painted(&mut painter, &mut store), 0);
}
