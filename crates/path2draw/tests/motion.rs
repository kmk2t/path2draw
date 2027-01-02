//! That the frames are those of the JavaScript is checked in `check-wasm-motions.mjs`. Here is what
//! an app without JavaScript relies on.

use path2draw::motion::frame::{Live, Node, Now, Play};
use path2draw::paint::Painter;
use path2draw::scene::history::Store;
use path2draw::scene::value::{Key, Object, Text, Value};

fn object(properties: Vec<(&str, Value)>) -> Value {
    let properties = properties.into_iter();
    let properties = properties.map(|(name, value)| (Key::new(name.as_bytes()), value));
    Value::Object(Object::new(properties.collect()))
}

fn text(text: &str) -> Value {
    Value::Text(Text::from(text))
}

fn square(id: &str, more: Vec<(&str, Value)>) -> Value {
    let mut all = vec![
        ("type", text("path")),
        ("id", text(id)),
        ("z", text(&format!("{id}V"))),
        ("d", text("M0 0H10V10H0Z")),
        ("style", object(vec![("fillStyle", text("rebeccapurple"))])),
    ];
    all.extend(more);
    object(all)
}

fn motion(kind: &str, more: Vec<(&str, Value)>) -> Value {
    let mut all = vec![
        ("type", text(kind)),
        ("duration", Value::Number(2.0)),
        ("easing", text("linear")),
    ];
    all.extend(more);
    object(all)
}

fn store(shapes: Vec<Value>) -> Store {
    let data = object(vec![
        ("schema", Value::Number(2.0)),
        ("width", Value::Number(100.0)),
        ("height", Value::Number(100.0)),
        ("shapes", object(vec![])),
    ]);
    let mut store = Store::new(&data, 10).unwrap();
    let put = |shape| object(vec![("op", text("put")), ("shape", shape)]);
    let patches: Vec<Value> = shapes.into_iter().map(put).collect();
    store.apply(&patches).unwrap();
    store
}

fn play(painter: &mut Painter, store: &mut Store, seconds: f64) -> Vec<Node> {
    painter.motions(store, true);
    let play = Play {
        seconds,
        is_loop: false,
        only: None,
    };
    painter.frame(Now {
        play: Some(&play),
        live: None,
    })
}

fn place(node: &Node) -> [f64; 2] {
    match node {
        Node::Shape(drawn) => [drawn.matrix[4], drawn.matrix[5]],
        _ => panic!("no shape of its own"),
    }
}

#[test]
fn a_shape_is_halfway_at_half_the_time_and_stays_at_the_end() {
    let to = vec![("x", Value::Number(40.0)), ("y", Value::Number(-6.0))];
    let mut store = store(vec![
        square("a", vec![("motion", motion("move", to))]),
        square("b", vec![]),
    ]);
    let mut painter = Painter::default();
    let places = [0.0, 1.0, 9.0].map(|seconds| {
        let nodes = play(&mut painter, &mut store, seconds);
        assert_eq!(place(&nodes[1]), [0.0, 0.0]);
        place(&nodes[0])
    });
    assert_eq!(places, [[0.0, 0.0], [20.0, -3.0], [40.0, -6.0]]);
    assert_eq!(painter.motions(&mut store, false).length(), (2.0, false));
}

#[test]
fn a_group_that_fades_is_one_picture_and_gone_at_the_end() {
    let of_group = || {
        let fade = motion("fade", vec![("to", text("out"))]);
        vec![
            ("groups", Value::List([text("g")].into())),
            ("groupMotions", object(vec![("g", fade)])),
        ]
    };
    let mut store = store(vec![square("a", of_group()), square("b", of_group())]);
    let mut painter = Painter::default();
    match &play(&mut painter, &mut store, 0.5)[..] {
        [
            Node::Faded {
                opacity, inside, ..
            },
        ] => {
            assert_eq!((*opacity, inside.len()), (0.75, 2));
        }
        _ => panic!("a picture of both"),
    }
    assert!(play(&mut painter, &mut store, 2.0).is_empty());
}

#[test]
fn a_morph_asks_for_the_colors_that_only_the_app_reads() {
    let morph = || {
        vec![
            ("groups", Value::List([text("g")].into())),
            ("groupMotions", object(vec![("g", motion("morph", vec![]))])),
        ]
    };
    let mut store = store(vec![square("a", morph()), square("b", morph())]);
    let mut painter = Painter::default();
    painter.motions(&mut store, true);
    let missing = painter.missing_colors().to_vec();
    assert_eq!(missing, [Text::from("rebeccapurple")]);
    painter.learn(vec![(missing[0].clone(), [0.4, 0.2, 0.6, 1.0])]);
    let nodes = play(&mut painter, &mut store, 1.0);
    assert!(painter.missing_colors().is_empty());
    let [Node::Shape(drawn)] = &nodes[..] else {
        panic!("one shape plays for both");
    };
    let style = drawn.form.as_ref().unwrap().style.as_ref().unwrap();
    let fill = style.get(&Key::new(b"fillStyle")).text().unwrap();
    assert_eq!(fill.bytes(), b"rgba(102,51,153,1)");
}

#[test]
fn a_selected_shape_rests_while_the_others_move() {
    let moves = || {
        let to = vec![("x", Value::Number(40.0)), ("y", Value::Number(0.0))];
        vec![("motion", motion("move", to))]
    };
    let mut store = store(vec![square("a", moves()), square("b", moves())]);
    let mut painter = Painter::default();
    painter.motions(&mut store, true);
    let live = Live {
        seconds: 1.0,
        held: vec![Text::from("a")],
    };
    let nodes = painter.frame(Now {
        play: None,
        live: Some(&live),
    });
    assert_eq!(
        [place(&nodes[0]), place(&nodes[1])],
        [[0.0, 0.0], [20.0, 0.0]]
    );
}
